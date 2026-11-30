
const pool = require('../config/db');
const { ESTADOS_SERVICIO_CERRADOS, choqueDeHorario, mensajeChoque, formatoFecha } = require('../utils/flota');
const { condicionCartera } = require('../utils/empresa');
const { tiene004 } = require('../utils/esquema');
const { registrarEvento } = require('../utils/auditoria');
const { notificar, usuarioDeConductor } = require('../utils/notificaciones');
const { conductorDelUsuario, esConductor } = require('../utils/conductor');
const { ESTADOS_SERVICIO, TRANSICIONES_SERVICIO, ASIGNACION_ACTIVAS, normalizarEstadoServicio } = require('../utils/estados');

// El conductor solo ve los servicios que tiene asignados (resuelto en el servidor)
async function filtroConductorServicio(req) {
    if (!esConductor(req)) return { sql: '', params: [] };
    const idConductor = await conductorDelUsuario(pool, req);
    return { sql: ' AND s.id_servicio IN (SELECT id_servicio FROM asignacion_servicio WHERE id_conductor = ?)', params: [idConductor || 0] };
}

// Filtro por agencia para la empresa (alias s = servicio)
function filtroPropietario(req, alias = 's.') {
    if (req.usuario.rol === 'empresa') {
        return { sql: ` AND ${alias}id_agencia = ?`, params: [req.usuario.id_agencia] };
    }
    return { sql: '', params: [] };
}

// Devuelve el problema (cuerpo del 409) si los nuevos pasajeros, fecha u hora no son
// compatibles con el vehículo y el conductor ya asignados al servicio; si no, null.
async function revisarAsignacionExistente(req, idServicio, datos, propietario) {
    const [filas] = await pool.query(
        `SELECT a.id_vehiculo, a.id_conductor, s.fecha_servicio, s.hora_servicio, s.cantidad_pasajeros, s.estado_servicio,
                v.placa, v.capacidad_pasajeros, c.fecha_vencimiento_licencia, CONCAT(c.nombres, ' ', c.apellidos) AS conductor
         FROM asignacion_servicio a
         JOIN servicio s ON s.id_servicio = a.id_servicio
         LEFT JOIN vehiculo v ON v.id_vehiculo = a.id_vehiculo
         LEFT JOIN conductor c ON c.id_conductor = a.id_conductor
         WHERE a.id_servicio = ?${propietario.sql.replace('id_agencia', 's.id_agencia')}`,
        [idServicio, ...propietario.params]);
    if (filas.length === 0) return null;
    const a = filas[0];
    if (ESTADOS_SERVICIO_CERRADOS.includes(a.estado_servicio)) return null;

    const pasajeros = datos.cantidad_pasajeros !== undefined ? Number(datos.cantidad_pasajeros) : a.cantidad_pasajeros;
    if (a.capacidad_pasajeros !== null && pasajeros !== null && Number.isFinite(pasajeros) && pasajeros > a.capacidad_pasajeros) {
        return { mensaje: `El vehículo asignado (${a.placa}) tiene capacidad para ${a.capacidad_pasajeros} pasajeros; cambia la asignación antes de aumentar los pasajeros`, motivo: 'CAPACIDAD_INSUFICIENTE' };
    }
    const fecha = datos.fecha_servicio !== undefined ? datos.fecha_servicio : formatoFecha(a.fecha_servicio);
    const hora = datos.hora_servicio !== undefined ? datos.hora_servicio : a.hora_servicio;
    if (fecha && a.fecha_vencimiento_licencia && formatoFecha(a.fecha_vencimiento_licencia) < String(fecha).slice(0, 10)) {
        return { mensaje: `La licencia de ${a.conductor} vence antes de esa fecha; cambia la asignación primero`, motivo: 'LICENCIA_VENCIDA' };
    }
    const ch = await choqueDeHorario(pool, { idVehiculo: a.id_vehiculo, idConductor: a.id_conductor, fecha, hora, excluirServicio: idServicio });
    if (ch) return { mensaje: mensajeChoque(ch), motivo: 'RECURSO_OCUPADO' };
    return null;
}

// Valida los campos de un servicio que vengan en `datos` (los ausentes no se revisan).
// Devuelve la lista de errores (vacía si todo está bien) y normaliza los valores en `datos`.
const VALOR_MAXIMO = 99999999.99; // DECIMAL(10,2)
function validarCamposServicio(datos) {
    const errores = [];
    const presente = (c) => datos[c] !== undefined;
    if (presente('fecha_servicio')) {
        const f = datos.fecha_servicio;
        const real = typeof f === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(f) &&
            new Date(`${f}T12:00:00Z`).toISOString().slice(0, 10) === f;
        if (!real) errores.push('La fecha_servicio debe ser una fecha válida con formato YYYY-MM-DD');
    }
    if (presente('hora_servicio') &&
        (typeof datos.hora_servicio !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(datos.hora_servicio))) {
        errores.push('La hora_servicio debe tener formato HH:mm o HH:mm:ss');
    }
    for (const campo of ['origen_ruta', 'destino_ruta']) {
        if (presente(campo)) {
            if (typeof datos[campo] !== 'string' || !datos[campo].trim() || datos[campo].trim().length > 100) {
                errores.push(`El campo ${campo} debe ser texto de máximo 100 caracteres`);
            } else datos[campo] = datos[campo].trim();
        }
    }
    if (presente('cantidad_pasajeros')) {
        const n = Number(datos.cantidad_pasajeros);
        if (datos.cantidad_pasajeros === null || datos.cantidad_pasajeros === '' || !Number.isInteger(n) || n <= 0 || n > 10000) {
            errores.push('La cantidad_pasajeros debe ser un entero positivo');
        } else datos.cantidad_pasajeros = n;
    }
    if (presente('valor_total')) {
        const v = Number(datos.valor_total);
        if (datos.valor_total === null || datos.valor_total === '' || !Number.isFinite(v) || v < 0 || v > VALOR_MAXIMO) {
            errores.push('El valor_total debe ser un número mayor o igual a cero');
        } else datos.valor_total = v;
    }
    if (presente('estado_servicio') && datos.estado_servicio !== null &&
        (typeof datos.estado_servicio !== 'string' || !datos.estado_servicio.trim() || datos.estado_servicio.length > 50)) {
        errores.push('El estado_servicio debe ser texto de máximo 50 caracteres');
    }
    if (presente('observaciones') && datos.observaciones !== null && typeof datos.observaciones !== 'string') {
        errores.push('Las observaciones deben ser texto');
    }
    for (const campo of ['id_cliente', 'id_tipo_servicio', 'id_agencia']) {
        if (presente(campo)) {
            const n = Number(datos[campo]);
            if (!Number.isInteger(n) || n <= 0) errores.push(`El campo ${campo} debe ser un ID válido`);
            else datos[campo] = n;
        }
    }
    return errores;
}

// La empresa solo atiende clientes de su cartera (lo ajeno no existe para ella)
async function clienteFueraDeCartera(req, idCliente) {
    if (req.usuario.rol !== 'empresa' || idCliente === undefined) return false;
    const k = condicionCartera('c', req.usuario.id_agencia);
    const [filas] = await pool.query(`SELECT c.id_cliente FROM cliente c WHERE c.id_cliente = ? AND ${k.sql}`, [idCliente, ...k.params]);
    return filas.length === 0;
}

// Errores de datos de MySQL que corresponden a peticiones inválidas, no a fallas del servidor
function errorDeDatos(error) {
    if (error.errno === 1452) return 'El cliente, el tipo de servicio o la agencia indicada no existe';
    if ([1292, 1366, 1406, 1264].includes(error.errno)) return 'Alguno de los datos del servicio no tiene un formato válido';
    return null;
}

// Consultar todos los servicios
async function obtenerServicios(req, res) {
    try {
        const propietario = filtroPropietario(req);
        const k = await filtroConductorServicio(req);

        const [servicios] = await pool.query(`
            SELECT
                s.*,
                ts.nombre_servicio,
                ts.descripcion AS descripcion_servicio,
                a.nombre_agencia
            FROM servicio s
            LEFT JOIN tipo_servicio ts
                ON s.id_tipo_servicio = ts.id_tipo_servicio
            LEFT JOIN agencia a
                ON s.id_agencia = a.id_agencia
            WHERE 1 = 1${propietario.sql}${k.sql}
            ORDER BY s.id_servicio DESC
        `, [...propietario.params, ...k.params]);

        res.status(200).json({
            total: servicios.length,
            servicios
        });
    } catch (error) {
        console.error('Error al consultar servicios:', error.message);
        res.status(500).json({
            mensaje: 'Error al consultar los servicios'
        });
    }
}

// Consultar un servicio por ID
async function obtenerServicioPorId(req, res) {
    try {
        const { id } = req.params;

        if (!Number.isInteger(Number(id)) || Number(id) <= 0) {
            return res.status(400).json({
                mensaje: 'El ID del servicio no es válido'
            });
        }

        const kc = await filtroConductorServicio(req);
        const [servicios] = await pool.query(`
            SELECT
                s.*,
                ts.nombre_servicio,
                ts.descripcion AS descripcion_servicio,
                a.nombre_agencia
            FROM servicio s
            LEFT JOIN tipo_servicio ts
                ON s.id_tipo_servicio = ts.id_tipo_servicio
            LEFT JOIN agencia a
                ON s.id_agencia = a.id_agencia
            WHERE s.id_servicio = ?${filtroPropietario(req).sql}${kc.sql}
        `, [id, ...filtroPropietario(req).params, ...kc.params]);

        if (servicios.length === 0) {
            return res.status(404).json({
                mensaje: 'Servicio no encontrado'
            });
        }

        res.status(200).json(servicios[0]);
    } catch (error) {
        console.error('Error al consultar servicio:', error.message);
        res.status(500).json({
            mensaje: 'Error al consultar el servicio'
        });
    }
}

// Registrar un servicio
async function crearServicio(req, res) {
    try {
        const {
            fecha_servicio,
            hora_servicio,
            origen_ruta,
            destino_ruta,
            cantidad_pasajeros,
            valor_total,
            estado_servicio,
            observaciones,
            id_cliente,
            id_tipo_servicio
        } = req.body || {};

        // La empresa siempre registra servicios para su propia agencia
        const id_agencia = req.usuario.rol === 'empresa'
            ? req.usuario.id_agencia
            : req.body?.id_agencia;

        if (
            !fecha_servicio ||
            !hora_servicio ||
            !origen_ruta ||
            !destino_ruta ||
            cantidad_pasajeros == null ||
            valor_total == null ||
            id_cliente == null ||
            id_tipo_servicio == null ||
            id_agencia == null
        ) {
            return res.status(400).json({
                mensaje: 'Faltan campos obligatorios para registrar el servicio'
            });
        }

        const datos = { ...req.body, id_agencia };
        const errores = validarCamposServicio(datos);
        if (errores.length) {
            return res.status(400).json({ mensaje: 'Datos del servicio inválidos', errores });
        }
        if (await clienteFueraDeCartera(req, datos.id_cliente)) {
            return res.status(404).json({ mensaje: 'El cliente indicado no existe' });
        }
        // Con la 004 los estados son controlados (los valores heredados equivalen a Programado)
        const con004 = await tiene004();
        const estadoInicial = con004 ? normalizarEstadoServicio(estado_servicio || 'Programado') : (estado_servicio || 'Disponible');
        if (con004 && !ESTADOS_SERVICIO.includes(estadoInicial)) {
            return res.status(400).json({ mensaje: `El estado_servicio debe ser uno de: ${ESTADOS_SERVICIO.join(', ')}` });
        }

        const [resultado] = await pool.query(`
            INSERT INTO servicio (
                fecha_servicio,
                hora_servicio,
                origen_ruta,
                destino_ruta,
                cantidad_pasajeros,
                valor_total,
                estado_servicio,
                observaciones,
                id_cliente,
                id_tipo_servicio,
                id_agencia
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `, [
            fecha_servicio,
            hora_servicio,
            datos.origen_ruta,
            datos.destino_ruta,
            datos.cantidad_pasajeros,
            datos.valor_total,
            estadoInicial,
            observaciones || null,
            datos.id_cliente,
            datos.id_tipo_servicio,
            datos.id_agencia
        ]);
        await registrarEvento(pool, { req, idAgencia: datos.id_agencia, entidad: 'servicio', idEntidad: resultado.insertId, accion: 'crear',
            despues: { estado_servicio: estadoInicial, fecha_servicio, hora_servicio, cantidad_pasajeros: datos.cantidad_pasajeros, valor_total: datos.valor_total } });

        res.status(201).json({
            mensaje: 'Servicio creado correctamente',
            id_servicio: resultado.insertId
        });
    } catch (error) {
        console.error('Error al crear servicio:', error.message);
        const mensajeDatos = errorDeDatos(error);
        if (mensajeDatos) return res.status(400).json({ mensaje: mensajeDatos });
        res.status(500).json({
            mensaje: 'Error al crear el servicio'
        });
    }
}

// Actualizar un servicio por ID
async function actualizarServicio(req, res) {
    try {
        const { id } = req.params;
        const datos = req.body;

        if (!Number.isInteger(Number(id)) || Number(id) <= 0) {
            return res.status(400).json({
                mensaje: 'El ID del servicio no es válido'
            });
        }

        if (
            !datos ||
            typeof datos !== 'object' ||
            Array.isArray(datos)
        ) {
            return res.status(400).json({
                mensaje: 'Debes enviar los datos del servicio en formato JSON'
            });
        }

        const camposPermitidos = [
            'fecha_servicio',
            'hora_servicio',
            'origen_ruta',
            'destino_ruta',
            'cantidad_pasajeros',
            'valor_total',
            'estado_servicio',
            'observaciones',
            'id_cliente',
            'id_tipo_servicio',
            'id_agencia'
        ];

        // La empresa no puede reasignar el servicio a otra agencia
        const campos = Object.keys(datos).filter(campo =>
            camposPermitidos.includes(campo) &&
            !(campo === 'id_agencia' && req.usuario.rol === 'empresa')
        );

        const propietario = filtroPropietario(req, '');

        if (campos.length === 0) {
            return res.status(400).json({
                mensaje: 'No se enviaron campos válidos para actualizar'
            });
        }

        // La empresa no cambia la agencia: ese campo se ignora y no se valida
        if (req.usuario.rol === 'empresa') delete datos.id_agencia;
        const errores = validarCamposServicio(datos);
        if (errores.length) {
            return res.status(400).json({ mensaje: 'Datos del servicio inválidos', errores });
        }
        if (campos.includes('id_cliente') && await clienteFueraDeCartera(req, datos.id_cliente)) {
            return res.status(404).json({ mensaje: 'El cliente indicado no existe' });
        }

        // Si el servicio ya tiene vehículo y conductor asignados, los cambios de pasajeros,
        // fecha u hora deben seguir siendo compatibles con esa asignación.
        if (['cantidad_pasajeros', 'fecha_servicio', 'hora_servicio'].some((c) => campos.includes(c))) {
            const problema = await revisarAsignacionExistente(req, Number(id), datos, propietario);
            if (problema) return res.status(409).json(problema);
        }

        // Con la 004 el estado solo cambia por PATCH /api/servicios/:id/estado (transiciones controladas)
        const con004 = await tiene004();
        const [[anterior]] = await pool.query(`SELECT * FROM servicio WHERE id_servicio = ?${propietario.sql}`, [id, ...propietario.params]);
        if (con004 && anterior && campos.includes('estado_servicio')) {
            const pedido = normalizarEstadoServicio(datos.estado_servicio);
            if (pedido !== normalizarEstadoServicio(anterior.estado_servicio)) {
                return res.status(409).json({ mensaje: 'El estado del servicio se cambia con PATCH /api/servicios/:id/estado', motivo: 'USAR_CAMBIO_DE_ESTADO' });
            }
            campos.splice(campos.indexOf('estado_servicio'), 1);
            if (campos.length === 0) return res.status(200).json({ mensaje: 'Servicio actualizado correctamente', id_servicio: Number(id) });
        }

        const valores = campos.map(campo => datos[campo]);
        const actualizaciones = campos
            .map(campo => `\`${campo}\` = ?`)
            .join(', ');

        const [resultado] = await pool.query(
            `UPDATE servicio SET ${actualizaciones} WHERE id_servicio = ?${propietario.sql}`,
            [...valores, id, ...propietario.params]
        );
        if (anterior && resultado.affectedRows > 0) {
            await registrarEvento(pool, { req, idAgencia: anterior.id_agencia, entidad: 'servicio', idEntidad: Number(id),
                accion: campos.includes('valor_total') ? 'cambiar_precio' : 'editar',
                antes: Object.fromEntries(campos.map((c) => [c, anterior[c]])), despues: Object.fromEntries(campos.map((c) => [c, datos[c]])) });
        }

        if (resultado.affectedRows === 0) {
            const [existentes] = await pool.query(
                `SELECT id_servicio FROM servicio WHERE id_servicio = ?${propietario.sql}`,
                [id, ...propietario.params]
            );

            if (existentes.length === 0) {
                return res.status(404).json({
                    mensaje: 'Servicio no encontrado'
                });
            }
        }

        res.status(200).json({
            mensaje: 'Servicio actualizado correctamente',
            id_servicio: Number(id)
        });
    } catch (error) {
        console.error('Error al actualizar servicio:', error.message);
        const mensajeDatos = errorDeDatos(error);
        if (mensajeDatos) return res.status(400).json({ mensaje: mensajeDatos });
        res.status(500).json({
            mensaje: 'Error al actualizar el servicio'
        });
    }
}

// Eliminar un servicio por ID
async function eliminarServicio(req, res) {
    try {
        const { id } = req.params;

        if (!Number.isInteger(Number(id)) || Number(id) <= 0) {
            return res.status(400).json({
                mensaje: 'El ID del servicio no es válido'
            });
        }

        const propietario = filtroPropietario(req, '');

        const [resultado] = await pool.query(
            `DELETE FROM servicio WHERE id_servicio = ?${propietario.sql}`,
            [id, ...propietario.params]
        );

        if (resultado.affectedRows === 0) {
            return res.status(404).json({
                mensaje: 'Servicio no encontrado'
            });
        }

        res.status(200).json({
            mensaje: 'Servicio eliminado correctamente',
            id_servicio: Number(id)
        });
    } catch (error) {
        console.error('Error al eliminar servicio:', error.message);

        if (error.code === 'ER_ROW_IS_REFERENCED_2') {
            return res.status(409).json({
                mensaje: 'No se puede eliminar el servicio porque tiene registros relacionados'
            });
        }

        res.status(500).json({
            mensaje: 'Error al eliminar el servicio'
        });
    }
}

// PATCH /api/servicios/:id/estado   { estado, motivo }   (migración 004)
// Programado → En curso | Cancelado · En curso → Realizado | Cancelado. Cancelar exige motivo.
// Iniciar requiere una asignación confirmada; la asignación activa acompaña el cambio.
async function cambiarEstadoServicio(req, res) {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ mensaje: 'El ID del servicio no es válido' });
    const nuevo = req.body?.estado;
    if (!ESTADOS_SERVICIO.includes(nuevo)) return res.status(400).json({ mensaje: `El estado debe ser uno de: ${ESTADOS_SERVICIO.join(', ')}` });
    const motivo = typeof req.body?.motivo === 'string' ? req.body.motivo.trim() : '';
    if (nuevo === 'Cancelado' && (motivo.length < 5 || motivo.length > 500)) {
        return res.status(400).json({ mensaje: 'Indica el motivo de la cancelación (entre 5 y 500 caracteres)' });
    }
    let conexion;
    try {
        conexion = await pool.getConnection();
        await conexion.beginTransaction();
        const propietario = filtroPropietario(req);
        const [filas] = await conexion.query(`SELECT s.* FROM servicio s WHERE s.id_servicio = ?${propietario.sql} FOR UPDATE`, [id, ...propietario.params]);
        if (filas.length === 0) {
            await conexion.rollback();
            return res.status(404).json({ mensaje: 'Servicio no encontrado' });
        }
        const s = filas[0];
        const actual = normalizarEstadoServicio(s.estado_servicio);
        if (!(TRANSICIONES_SERVICIO[actual] || []).includes(nuevo)) {
            await conexion.rollback();
            return res.status(409).json({ mensaje: `Un servicio ${actual} no puede pasar a ${nuevo}`, motivo: 'TRANSICION_NO_VALIDA',
                transiciones_validas: TRANSICIONES_SERVICIO[actual] || [] });
        }
        const [asigs] = await conexion.query(
            `SELECT * FROM asignacion_servicio WHERE id_servicio = ? AND estado_asignacion IN (${ASIGNACION_ACTIVAS.map((e) => `'${e}'`).join(', ')}) FOR UPDATE`, [id]);
        const asig = asigs[0];
        if (nuevo === 'En curso' && (!asig || !['Confirmada', 'En curso'].includes(asig.estado_asignacion))) {
            await conexion.rollback();
            return res.status(409).json({ mensaje: 'Para iniciar el servicio debe tener una asignación confirmada por el conductor', motivo: 'SIN_ASIGNACION_CONFIRMADA' });
        }
        if (nuevo === 'Realizado' && asig && asig.estado_asignacion === 'Con novedad') {
            await conexion.rollback();
            return res.status(409).json({ mensaje: 'La asignación tiene una novedad sin atender; atiéndela antes de cerrar el servicio', motivo: 'NOVEDAD_PENDIENTE' });
        }
        await conexion.query('UPDATE servicio SET estado_servicio = ? WHERE id_servicio = ?', [nuevo, id]);
        await registrarEvento(conexion, { req, idAgencia: s.id_agencia, entidad: 'servicio', idEntidad: id, accion: 'cambiar_estado',
            antes: { estado_servicio: actual }, despues: { estado_servicio: nuevo }, motivo: motivo || null });
        // La asignación activa acompaña al servicio
        const estadoAsig = { 'En curso': 'En curso', Realizado: 'Finalizada', Cancelado: 'Cancelada' }[nuevo];
        if (asig && estadoAsig && asig.estado_asignacion !== estadoAsig) {
            await conexion.query('UPDATE asignacion_servicio SET estado_asignacion = ?, motivo_estado = ?, estado_actualizado_en = NOW() WHERE id_asignacion = ?',
                [estadoAsig, nuevo === 'Cancelado' ? motivo : asig.motivo_estado, asig.id_asignacion]);
            await registrarEvento(conexion, { req, idAgencia: s.id_agencia, entidad: 'asignacion', idEntidad: asig.id_asignacion, accion: 'cambiar_estado',
                antes: { estado_asignacion: asig.estado_asignacion }, despues: { estado_asignacion: estadoAsig }, motivo: `Servicio #${id} ${nuevo}${motivo ? ': ' + motivo : ''}` });
            await notificar(conexion, [await usuarioDeConductor(conexion, asig.id_conductor)], {
                idAgencia: s.id_agencia, tipo: nuevo === 'Cancelado' ? 'asignacion_cancelada' : 'servicio_actualizado',
                titulo: nuevo === 'Cancelado' ? 'Servicio cancelado' : `Servicio ${nuevo.toLowerCase()}`,
                mensaje: `El servicio #${id} (${s.origen_ruta} → ${s.destino_ruta}) pasó a ${nuevo}${motivo ? ': ' + motivo : ''}.`, entidad: 'servicio', idEntidad: id });
        }
        const [[pagos]] = await conexion.query("SELECT COALESCE(SUM(monto_pago), 0) AS pagado FROM pago WHERE id_servicio = ? AND estado_pago = 'Vigente'", [id]);
        await conexion.commit();
        return res.status(200).json({
            mensaje: `Servicio ${nuevo}`, id_servicio: id, estado_servicio: nuevo, estado_asignacion: estadoAsig && asig ? estadoAsig : null,
            ...(nuevo === 'Cancelado' && Number(pagos.pagado) > 0 ? { aviso: `El servicio tiene pagos vigentes por ${Number(pagos.pagado)}; registra una devolución si corresponde` } : {})
        });
    } catch (error) {
        if (conexion) await conexion.rollback().catch(() => {});
        console.error('Error al cambiar el estado del servicio:', error.message);
        return res.status(500).json({ mensaje: 'Error al cambiar el estado del servicio' });
    } finally {
        if (conexion) conexion.release();
    }
}

module.exports = {
    obtenerServicios,
    obtenerServicioPorId,
    crearServicio,
    actualizarServicio,
    eliminarServicio,
    cambiarEstadoServicio
};