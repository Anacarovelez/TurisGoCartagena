const db = require('../config/db');
const { esEmpresa, filtroEmpresa } = require('../utils/empresa');
const { choqueDeHorario, mensajeChoque } = require('../utils/flota');
const { tienePermiso } = require('../config/permisos');
const { tiene004 } = require('../utils/esquema');
const { registrarEvento, historial } = require('../utils/auditoria');
const { notificar, usuariosDeEmpresa, usuarioDeConductor } = require('../utils/notificaciones');
const { conductorDelUsuario, esConductor } = require('../utils/conductor');
const { ESTADOS_SERVICIO_CERRADOS, ASIGNACION_ACTIVAS, ACCIONES_ASIGNACION, normalizarEstadoServicio } = require('../utils/estados');

// Filtro adicional para el conductor: solo SUS asignaciones (resuelto en el servidor).
// Un conductor sin ficha vinculada no ve ninguna.
async function filtroConductor(conexion, req, alias = 'a') {
    if (!esConductor(req)) return { sql: '', params: [] };
    const idConductor = await conductorDelUsuario(conexion, req);
    return { sql: ` AND ${alias}.id_conductor = ?`, params: [idConductor || 0] };
}

const sqlActivas = () => ASIGNACION_ACTIVAS.map((e) => `'${e}'`).join(', ');

// =====================================================
// Asignaciones: vehículo + conductor para un servicio.
// Reglas de negocio (se validan en una transacción con bloqueo de filas):
//   1. El servicio existe y no está Realizado ni Cancelado.
//   2. El vehículo existe, está Activo y su capacidad alcanza para los pasajeros.
//   3. El conductor existe, está Activo y su licencia está vigente en la fecha del servicio.
//   4. Un servicio tiene una sola asignación (para cambiarla se usa PUT).
//   5. El vehículo y el conductor no tienen otra asignación a la misma fecha y hora.
//   6. El vehículo y el conductor pertenecen a la misma empresa que el servicio.
//      Un usuario empresa solo ve y usa servicios y recursos de su agencia (lo ajeno es 404).
//      (El servicio no registra duración: solo se detectan choques a la misma hora exacta.)
// Las asignaciones existentes no se re-validan al leerlas: solo al crear o cambiar recursos.
// =====================================================

const ESTADOS_CERRADOS = ESTADOS_SERVICIO_CERRADOS;

const consultaAsignaciones = `
    SELECT
        a.*,
        s.id_agencia, s.fecha_servicio, s.hora_servicio, s.origen_ruta, s.destino_ruta,
        s.cantidad_pasajeros, s.estado_servicio,
        v.placa, v.tipo_vehiculo, v.capacidad_pasajeros,
        CONCAT(c.nombres, ' ', c.apellidos) AS nombre_conductor
    FROM asignacion_servicio a
    LEFT JOIN servicio s  ON s.id_servicio  = a.id_servicio
    LEFT JOIN vehiculo v  ON v.id_vehiculo  = a.id_vehiculo
    LEFT JOIN conductor c ON c.id_conductor = a.id_conductor
`;

function idPositivo(valor) {
    const n = Number(valor);
    return Number.isInteger(n) && n > 0 ? n : null;
}

const formatoFecha = (v) => (v instanceof Date
    ? `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, '0')}-${String(v.getDate()).padStart(2, '0')}`
    : v);

function conflicto(motivo, mensaje, extra = {}) {
    return { status: 409, cuerpo: { mensaje, motivo, ...extra } };
}

// Valida las reglas y bloquea las filas involucradas. Devuelve null si todo está bien,
// o { status, cuerpo } con el problema. idsRevisar indica qué recursos se evalúan.
async function validarAsignacion(conexion, req, { idServicio, idVehiculo, idConductor, excluirAsignacion, revisarVehiculo, revisarConductor }) {
    const agenciaUsuario = esEmpresa(req) ? req.usuario.id_agencia : null;
    const [servicios] = await conexion.query(
        `SELECT id_servicio, id_agencia, fecha_servicio, hora_servicio, cantidad_pasajeros, estado_servicio
         FROM servicio WHERE id_servicio = ? FOR UPDATE`, [idServicio]);
    if (servicios.length === 0 || (agenciaUsuario && servicios[0].id_agencia !== agenciaUsuario)) {
        return { status: 404, cuerpo: { mensaje: 'El servicio indicado no existe' } };
    }
    const servicio = servicios[0];

    // Un recurso de otra empresa: para el usuario empresa no existe (404);
    // para el admin es un conflicto explícito (409).
    const recursoAjeno = (idAgenciaRecurso, nombre) => {
        if (agenciaUsuario && idAgenciaRecurso !== agenciaUsuario) {
            return { status: 404, cuerpo: { mensaje: `El ${nombre} indicado no existe` } };
        }
        if (idAgenciaRecurso !== servicio.id_agencia) {
            return conflicto('RECURSO_DE_OTRA_EMPRESA', `El ${nombre} pertenece a una empresa distinta de la del servicio`);
        }
        return null;
    };

    if (ESTADOS_CERRADOS.includes(servicio.estado_servicio)) {
        return conflicto('SERVICIO_CERRADO', `El servicio está ${servicio.estado_servicio}; no admite cambios de asignación`);
    }

    if (revisarVehiculo) {
        const [vehiculos] = await conexion.query(
            'SELECT id_vehiculo, id_agencia, placa, estado_vehiculo, disponibilidad, capacidad_pasajeros FROM vehiculo WHERE id_vehiculo = ? FOR UPDATE', [idVehiculo]);
        if (vehiculos.length === 0) return { status: 404, cuerpo: { mensaje: 'El vehículo indicado no existe' } };
        const v = vehiculos[0];
        const ajenoV = recursoAjeno(v.id_agencia, 'vehículo');
        if (ajenoV) return ajenoV;
        if (v.estado_vehiculo !== 'Activo') {
            return conflicto('VEHICULO_INACTIVO', `El vehículo ${v.placa} no está activo (${v.estado_vehiculo || 'sin estado'})`);
        }
        if (v.disponibilidad === 'No disponible') {
            return conflicto('VEHICULO_NO_DISPONIBLE', `El vehículo ${v.placa} está marcado como No disponible`);
        }
        if (servicio.cantidad_pasajeros !== null && v.capacidad_pasajeros !== null &&
            Number(v.capacidad_pasajeros) < Number(servicio.cantidad_pasajeros)) {
            return conflicto('CAPACIDAD_INSUFICIENTE',
                `El vehículo ${v.placa} tiene capacidad para ${v.capacidad_pasajeros} pasajeros y el servicio requiere ${servicio.cantidad_pasajeros}`);
        }
    }

    if (revisarConductor) {
        const [conductores] = await conexion.query(
            `SELECT id_conductor, id_agencia, CONCAT(nombres, ' ', apellidos) AS nombre, estado_conductor, fecha_vencimiento_licencia
             FROM conductor WHERE id_conductor = ? FOR UPDATE`, [idConductor]);
        if (conductores.length === 0) return { status: 404, cuerpo: { mensaje: 'El conductor indicado no existe' } };
        const k = conductores[0];
        const ajenoK = recursoAjeno(k.id_agencia, 'conductor');
        if (ajenoK) return ajenoK;
        if (k.estado_conductor !== 'Activo') {
            return conflicto('CONDUCTOR_INACTIVO', `El conductor ${k.nombre} no está activo (${k.estado_conductor || 'sin estado'})`);
        }
        if (!k.fecha_vencimiento_licencia) {
            return conflicto('LICENCIA_SIN_FECHA', `El conductor ${k.nombre} no tiene registrada la fecha de vencimiento de su licencia`);
        }
        const fechaReferencia = servicio.fecha_servicio || new Date();
        if (formatoFecha(k.fecha_vencimiento_licencia) < formatoFecha(fechaReferencia)) {
            return conflicto('LICENCIA_VENCIDA',
                `La licencia de ${k.nombre} vence el ${formatoFecha(k.fecha_vencimiento_licencia)}, antes del servicio (${formatoFecha(fechaReferencia)})`);
        }
    }

    // Con la 004, una asignación rechazada, finalizada o cancelada no impide asignar de nuevo
    const [existentes] = await conexion.query(
        `SELECT id_asignacion FROM asignacion_servicio WHERE id_servicio = ? AND id_asignacion <> ?${(await tiene004()) ? ` AND estado_asignacion IN (${sqlActivas()})` : ''}`,
        [idServicio, excluirAsignacion || 0]);
    if (existentes.length > 0) {
        return conflicto('SERVICIO_YA_ASIGNADO', 'El servicio ya tiene una asignación; modifícala con PUT /api/asignaciones/:id',
            { id_asignacion_existente: existentes[0].id_asignacion });
    }

    // Cruces de horario: mismo vehículo o conductor con otro servicio el mismo día
    // a menos de VENTANA_CRUCE_MIN minutos (el servicio no registra duración).
    const ch = await choqueDeHorario(conexion, {
        idVehiculo, idConductor, fecha: servicio.fecha_servicio, hora: servicio.hora_servicio,
        excluirServicio: idServicio, revisarVehiculo, revisarConductor
    });
    if (ch) return conflicto('RECURSO_OCUPADO', mensajeChoque(ch), { id_asignacion_en_conflicto: ch.id_asignacion });

    return null;
}

function leerTexto(valor) {
    if (valor === undefined) return { omitido: true };
    if (valor === null || valor === '') return { valor: null };
    if (typeof valor !== 'string' || valor.length > 2000) return { error: true };
    return { valor: valor.trim() || null };
}

function validarFechaHora(cuerpo) {
    if (cuerpo.fecha_asignacion !== undefined && cuerpo.fecha_asignacion !== null &&
        !/^\d{4}-\d{2}-\d{2}$/.test(cuerpo.fecha_asignacion)) return 'La fecha_asignacion debe tener formato YYYY-MM-DD';
    if (cuerpo.hora_asignacion !== undefined && cuerpo.hora_asignacion !== null &&
        !/^\d{2}:\d{2}(:\d{2})?$/.test(cuerpo.hora_asignacion)) return 'La hora_asignacion debe tener formato HH:mm o HH:mm:ss';
    return null;
}

// GET /api/asignaciones
const obtenerAsignaciones = async (req, res) => {
    try {
        const f = filtroEmpresa(req, 's.id_agencia');
        const k = await filtroConductor(db, req);
        const [asignaciones] = await db.query(`${consultaAsignaciones} WHERE 1 = 1${f.sql}${k.sql} ORDER BY a.id_asignacion DESC`, [...f.params, ...k.params]);
        return res.status(200).json(asignaciones);
    } catch (error) {
        console.error('Error al consultar asignaciones:', error);
        return res.status(500).json({ mensaje: 'Error al consultar las asignaciones', error: error.message });
    }
};

// GET /api/asignaciones/:id
const obtenerAsignacionPorId = async (req, res) => {
    try {
        const id = idPositivo(req.params.id);
        if (!id) return res.status(400).json({ mensaje: 'El ID de la asignación no es válido' });

        const f = filtroEmpresa(req, 's.id_agencia');
        const k = await filtroConductor(db, req);
        const [asignaciones] = await db.query(`${consultaAsignaciones} WHERE a.id_asignacion = ?${f.sql}${k.sql}`, [id, ...f.params, ...k.params]);
        if (asignaciones.length === 0) return res.status(404).json({ mensaje: 'Asignación no encontrada' });

        return res.status(200).json(asignaciones[0]);
    } catch (error) {
        console.error('Error al consultar asignación:', error);
        return res.status(500).json({ mensaje: 'Error al consultar la asignación', error: error.message });
    }
};

// POST /api/asignaciones
// { id_servicio, id_vehiculo, id_conductor, fecha_asignacion?, hora_asignacion?, observaciones_asignacion? }
const crearAsignacion = async (req, res) => {
    const cuerpo = req.body;
    if (!cuerpo || typeof cuerpo !== 'object' || Array.isArray(cuerpo)) {
        return res.status(400).json({ mensaje: 'Debes enviar los datos en formato JSON' });
    }

    const idServicio = idPositivo(cuerpo.id_servicio);
    const idVehiculo = idPositivo(cuerpo.id_vehiculo);
    const idConductor = idPositivo(cuerpo.id_conductor);
    if (!idServicio || !idVehiculo || !idConductor) {
        return res.status(400).json({ mensaje: 'id_servicio, id_vehiculo e id_conductor son obligatorios y deben ser enteros positivos' });
    }
    const errorFecha = validarFechaHora(cuerpo);
    if (errorFecha) return res.status(400).json({ mensaje: errorFecha });
    const observaciones = leerTexto(cuerpo.observaciones_asignacion);
    if (observaciones.error) return res.status(400).json({ mensaje: 'Las observaciones deben ser texto (máximo 2000 caracteres)' });

    let conexion;
    try {
        conexion = await db.getConnection();
        await conexion.beginTransaction();

        const problema = await validarAsignacion(conexion, req, {
            idServicio, idVehiculo, idConductor, revisarVehiculo: true, revisarConductor: true
        });
        if (problema) {
            await conexion.rollback();
            return res.status(problema.status).json(problema.cuerpo);
        }

        const [resultado] = await conexion.query(
            `INSERT INTO asignacion_servicio
                (id_servicio, id_vehiculo, id_conductor, fecha_asignacion, hora_asignacion, observaciones_asignacion)
             VALUES (?, ?, ?, COALESCE(?, CURDATE()), COALESCE(?, CURTIME()), ?)`,
            [idServicio, idVehiculo, idConductor, cuerpo.fecha_asignacion || null, cuerpo.hora_asignacion || null,
             observaciones.omitido ? null : observaciones.valor]
        );
        const [[srv]] = await conexion.query('SELECT id_agencia, fecha_servicio, hora_servicio, origen_ruta, destino_ruta FROM servicio WHERE id_servicio = ?', [idServicio]);
        await registrarEvento(conexion, { req, idAgencia: srv.id_agencia, entidad: 'asignacion', idEntidad: resultado.insertId, accion: 'crear',
            despues: { id_servicio: idServicio, id_vehiculo: idVehiculo, id_conductor: idConductor, estado_asignacion: 'Asignada' } });
        await notificar(conexion, [await usuarioDeConductor(conexion, idConductor)], {
            idAgencia: srv.id_agencia, tipo: 'asignacion_creada', titulo: 'Nueva asignación',
            mensaje: `Tienes un servicio asignado: ${srv.origen_ruta} → ${srv.destino_ruta} (${formatoFecha(srv.fecha_servicio)} ${String(srv.hora_servicio || '').slice(0, 5)}). Confírmalo o recházalo.`,
            entidad: 'asignacion', idEntidad: resultado.insertId });
        await conexion.commit();

        return res.status(201).json({
            mensaje: 'Asignación creada correctamente',
            id_asignacion: resultado.insertId,
            id: resultado.insertId
        });
    } catch (error) {
        if (conexion) await conexion.rollback().catch(() => {});
        console.error('Error al crear asignación:', error);
        if (error.errno === 1452) return res.status(400).json({ mensaje: 'Una de las referencias enviadas no existe' });
        return res.status(500).json({ mensaje: 'Error al crear la asignación', error: error.message });
    } finally {
        if (conexion) conexion.release();
    }
};

// PUT /api/asignaciones/:id
// { id_vehiculo?, id_conductor?, fecha_asignacion?, hora_asignacion?, observaciones_asignacion? }
// El servicio no se cambia: para moverla, eliminar y crear de nuevo.
const actualizarAsignacion = async (req, res) => {
    const id = idPositivo(req.params.id);
    if (!id) return res.status(400).json({ mensaje: 'El ID de la asignación no es válido' });

    const cuerpo = req.body;
    if (!cuerpo || typeof cuerpo !== 'object' || Array.isArray(cuerpo)) {
        return res.status(400).json({ mensaje: 'Debes enviar los datos en formato JSON' });
    }
    if (cuerpo.id_servicio !== undefined) {
        return res.status(400).json({ mensaje: 'El servicio de una asignación no se cambia. Elimina la asignación y crea una nueva.' });
    }

    const cambios = {};
    if (cuerpo.id_vehiculo !== undefined) {
        cambios.id_vehiculo = idPositivo(cuerpo.id_vehiculo);
        if (!cambios.id_vehiculo) return res.status(400).json({ mensaje: 'El id_vehiculo debe ser un entero positivo' });
    }
    if (cuerpo.id_conductor !== undefined) {
        cambios.id_conductor = idPositivo(cuerpo.id_conductor);
        if (!cambios.id_conductor) return res.status(400).json({ mensaje: 'El id_conductor debe ser un entero positivo' });
    }
    const errorFecha = validarFechaHora(cuerpo);
    if (errorFecha) return res.status(400).json({ mensaje: errorFecha });
    if (cuerpo.fecha_asignacion !== undefined) cambios.fecha_asignacion = cuerpo.fecha_asignacion;
    if (cuerpo.hora_asignacion !== undefined) cambios.hora_asignacion = cuerpo.hora_asignacion;
    const observaciones = leerTexto(cuerpo.observaciones_asignacion);
    if (observaciones.error) return res.status(400).json({ mensaje: 'Las observaciones deben ser texto (máximo 2000 caracteres)' });
    if (!observaciones.omitido) cambios.observaciones_asignacion = observaciones.valor;

    if (Object.keys(cambios).length === 0) {
        return res.status(400).json({ mensaje: 'Envía al menos uno de: id_vehiculo, id_conductor, fecha_asignacion, hora_asignacion, observaciones_asignacion' });
    }

    let conexion;
    try {
        conexion = await db.getConnection();
        await conexion.beginTransaction();

        const f = filtroEmpresa(req, 's.id_agencia');
        const [actuales] = await conexion.query(
            `SELECT a.* FROM asignacion_servicio a JOIN servicio s ON s.id_servicio = a.id_servicio
             WHERE a.id_asignacion = ?${f.sql} FOR UPDATE`, [id, ...f.params]);
        if (actuales.length === 0) {
            await conexion.rollback();
            return res.status(404).json({ mensaje: 'Asignación no encontrada' });
        }
        const actual = actuales[0];

        const cambiaVehiculo = cambios.id_vehiculo !== undefined && cambios.id_vehiculo !== actual.id_vehiculo;
        const cambiaConductor = cambios.id_conductor !== undefined && cambios.id_conductor !== actual.id_conductor;
        const con004 = await tiene004();
        // Con la 004: una asignación rechazada, finalizada o cancelada es historial (se crea otra)
        if (con004 && (cambiaVehiculo || cambiaConductor) && !ASIGNACION_ACTIVAS.includes(actual.estado_asignacion)) {
            await conexion.rollback();
            return res.status(409).json({ mensaje: `La asignación está ${actual.estado_asignacion}: crea una nueva asignación para el servicio`, motivo: 'ASIGNACION_CERRADA' });
        }

        // Solo se validan las reglas de los recursos que cambian; editar observaciones
        // de una asignación antigua no exige que cumpla reglas creadas después.
        if (cambiaVehiculo || cambiaConductor) {
            const problema = await validarAsignacion(conexion, req, {
                idServicio: actual.id_servicio,
                idVehiculo: cambios.id_vehiculo ?? actual.id_vehiculo,
                idConductor: cambios.id_conductor ?? actual.id_conductor,
                excluirAsignacion: id,
                revisarVehiculo: cambiaVehiculo,
                revisarConductor: cambiaConductor
            });
            if (problema) {
                await conexion.rollback();
                return res.status(problema.status).json(problema.cuerpo);
            }
        }

        const columnas = Object.keys(cambios);
        const asignacionesSql = columnas.map((c) => `\`${c}\` = ?`);
        // Un conductor nuevo debe volver a confirmar
        if (con004 && cambiaConductor) asignacionesSql.push("estado_asignacion = 'Asignada'", 'motivo_estado = NULL', 'estado_actualizado_en = NOW()');
        await conexion.query(
            `UPDATE asignacion_servicio SET ${asignacionesSql.join(', ')} WHERE id_asignacion = ?`,
            [...columnas.map((c) => cambios[c]), id]
        );
        const [[srv]] = await conexion.query('SELECT id_agencia FROM servicio WHERE id_servicio = ?', [actual.id_servicio]);
        await registrarEvento(conexion, { req, idAgencia: srv?.id_agencia, entidad: 'asignacion', idEntidad: id,
            accion: cambiaVehiculo || cambiaConductor ? 'reasignar' : 'editar',
            antes: Object.fromEntries(columnas.map((c) => [c, actual[c]])), despues: cambios });
        if (cambiaConductor) {
            await notificar(conexion, [await usuarioDeConductor(conexion, cambios.id_conductor)], {
                idAgencia: srv?.id_agencia, tipo: 'asignacion_creada', titulo: 'Nueva asignación',
                mensaje: `Te reasignaron el servicio #${actual.id_servicio}. Confírmalo o recházalo.`, entidad: 'asignacion', idEntidad: id });
        }
        await conexion.commit();

        return res.status(200).json({ mensaje: 'Asignación actualizada correctamente', id, campos_actualizados: columnas });
    } catch (error) {
        if (conexion) await conexion.rollback().catch(() => {});
        console.error('Error al actualizar asignación:', error);
        if (error.errno === 1452) return res.status(400).json({ mensaje: 'Una de las referencias enviadas no existe' });
        return res.status(500).json({ mensaje: 'Error al actualizar la asignación', error: error.message });
    } finally {
        if (conexion) conexion.release();
    }
};

// DELETE /api/asignaciones/:id
const eliminarAsignacion = async (req, res) => {
    try {
        const id = idPositivo(req.params.id);
        if (!id) return res.status(400).json({ mensaje: 'El ID de la asignación no es válido' });

        const f = filtroEmpresa(req, 's.id_agencia');
        // La asignación de un servicio Realizado o Cancelado es historial: no se elimina
        const [actuales] = await db.query(
            `SELECT s.estado_servicio FROM asignacion_servicio a JOIN servicio s ON s.id_servicio = a.id_servicio
             WHERE a.id_asignacion = ?${f.sql}`, [id, ...f.params]);
        if (actuales.length === 0) return res.status(404).json({ mensaje: 'Asignación no encontrada' });
        if (ESTADOS_CERRADOS.includes(actuales[0].estado_servicio)) {
            return res.status(409).json({
                mensaje: `El servicio está ${actuales[0].estado_servicio}: su asignación forma parte del historial y no se elimina`,
                motivo: 'SERVICIO_CERRADO'
            });
        }
        const [resultado] = await db.query(
            `DELETE a FROM asignacion_servicio a JOIN servicio s ON s.id_servicio = a.id_servicio
             WHERE a.id_asignacion = ?${f.sql} AND (s.estado_servicio IS NULL OR s.estado_servicio NOT IN ('Realizado', 'Cancelado'))`, [id, ...f.params]);
        if (resultado.affectedRows === 0) return res.status(404).json({ mensaje: 'Asignación no encontrada' });
        await registrarEvento(db, { req, entidad: 'asignacion', idEntidad: id, accion: 'eliminar' });

        return res.status(200).json({ mensaje: 'Asignación eliminada correctamente', id });
    } catch (error) {
        console.error('Error al eliminar asignación:', error);
        if (error.errno === 1451) {
            return res.status(409).json({ mensaje: 'No se puede eliminar la asignación porque tiene registros relacionados' });
        }
        return res.status(500).json({ mensaje: 'Error al eliminar la asignación', error: error.message });
    }
};

// PATCH /api/asignaciones/:id/estado   { accion, motivo }   (migración 004)
// Conductor (solo SUS asignaciones): confirmar, rechazar, iniciar, finalizar, novedad.
// Coordinador o administrador de la empresa: cancelar, resolver_novedad.
const cambiarEstadoAsignacion = async (req, res) => {
    const id = idPositivo(req.params.id);
    if (!id) return res.status(400).json({ mensaje: 'El ID de la asignación no es válido' });
    const accion = req.body?.accion;
    const def = ACCIONES_ASIGNACION[accion];
    if (!def) return res.status(400).json({ mensaje: `La acción debe ser una de: ${Object.keys(ACCIONES_ASIGNACION).join(', ')}` });
    const motivo = typeof req.body?.motivo === 'string' ? req.body.motivo.trim() : '';
    if (def.motivo && (motivo.length < 5 || motivo.length > 500)) {
        return res.status(400).json({ mensaje: 'Indica el motivo o la descripción (entre 5 y 500 caracteres)' });
    }
    if (def.quien === 'conductor' && !esConductor(req)) {
        return res.status(403).json({ mensaje: 'Esta acción la realiza el conductor asignado' });
    }
    if (def.quien === 'coordinador' && !tienePermiso(req.usuario, 'asignaciones.gestionar')) {
        return res.status(403).json({ mensaje: 'No tienes permisos para realizar esta acción' });
    }

    let conexion;
    try {
        conexion = await db.getConnection();
        await conexion.beginTransaction();
        const f = filtroEmpresa(req, 's.id_agencia');
        const k = await filtroConductor(conexion, req);
        const [filas] = await conexion.query(
            `SELECT a.*, s.id_agencia, s.estado_servicio, s.origen_ruta, s.destino_ruta, s.fecha_servicio
             FROM asignacion_servicio a JOIN servicio s ON s.id_servicio = a.id_servicio
             WHERE a.id_asignacion = ?${f.sql}${k.sql} FOR UPDATE`, [id, ...f.params, ...k.params]);
        if (filas.length === 0) {
            await conexion.rollback();
            return res.status(404).json({ mensaje: 'Asignación no encontrada' });
        }
        const a = filas[0];
        if (!def.desde.includes(a.estado_asignacion)) {
            await conexion.rollback();
            return res.status(409).json({ mensaje: `No se puede ${accion.replace('_', ' ')} una asignación en estado ${a.estado_asignacion}`,
                motivo: 'TRANSICION_NO_VALIDA', estado_actual: a.estado_asignacion });
        }
        const estadoServicio = normalizarEstadoServicio(a.estado_servicio);
        if (ESTADOS_SERVICIO_CERRADOS.includes(estadoServicio)) {
            await conexion.rollback();
            return res.status(409).json({ mensaje: `El servicio está ${estadoServicio}`, motivo: 'SERVICIO_CERRADO' });
        }

        await conexion.query(
            'UPDATE asignacion_servicio SET estado_asignacion = ?, motivo_estado = ?, estado_actualizado_en = NOW() WHERE id_asignacion = ?',
            [def.hacia, def.motivo ? motivo : a.motivo_estado, id]);
        // Efectos sobre el servicio
        let servicioNuevo = null;
        if (accion === 'iniciar' && estadoServicio === 'Programado') servicioNuevo = 'En curso';
        if (accion === 'finalizar') servicioNuevo = 'Realizado';
        if (servicioNuevo) {
            await conexion.query('UPDATE servicio SET estado_servicio = ? WHERE id_servicio = ?', [servicioNuevo, a.id_servicio]);
            await registrarEvento(conexion, { req, idAgencia: a.id_agencia, entidad: 'servicio', idEntidad: a.id_servicio, accion: 'cambiar_estado',
                antes: { estado_servicio: estadoServicio }, despues: { estado_servicio: servicioNuevo }, motivo: `Por la asignación #${id} (${accion})` });
        }
        if (accion === 'novedad') {
            await conexion.query('INSERT INTO novedad_asignacion (id_asignacion, id_usuario, descripcion) VALUES (?, ?, ?)', [id, req.usuario.id_usuario, motivo]);
        }
        if (accion === 'resolver_novedad') {
            await conexion.query(
                `UPDATE novedad_asignacion SET atendida_por = ?, atendida_en = NOW(), respuesta = ?
                 WHERE id_asignacion = ? AND atendida_en IS NULL`, [req.usuario.id_usuario, motivo, id]);
        }
        await registrarEvento(conexion, { req, idAgencia: a.id_agencia, entidad: 'asignacion', idEntidad: id, accion,
            antes: { estado_asignacion: a.estado_asignacion }, despues: { estado_asignacion: def.hacia }, motivo: motivo || null });

        // Notificaciones
        const ruta = `${a.origen_ruta} → ${a.destino_ruta}`;
        if (def.quien === 'conductor') {
            const supervisores = await usuariosDeEmpresa(conexion, a.id_agencia, ['coordinador', 'administrador']);
            const textos = {
                confirmar: ['asignacion_confirmada', 'Asignación confirmada', `El conductor confirmó el servicio #${a.id_servicio} (${ruta}).`],
                rechazar: ['asignacion_rechazada', 'Asignación rechazada', `El conductor rechazó el servicio #${a.id_servicio} (${ruta}): ${motivo}. Asigna otro conductor.`],
                iniciar: ['servicio_iniciado', 'Servicio en curso', `El servicio #${a.id_servicio} (${ruta}) está en curso.`],
                finalizar: ['servicio_finalizado', 'Servicio finalizado', `El servicio #${a.id_servicio} (${ruta}) fue finalizado por el conductor.`],
                novedad: ['novedad_reportada', 'Novedad reportada', `Novedad en el servicio #${a.id_servicio} (${ruta}): ${motivo}`]
            }[accion];
            await notificar(conexion, supervisores, { idAgencia: a.id_agencia, tipo: textos[0], titulo: textos[1], mensaje: textos[2], entidad: 'asignacion', idEntidad: id });
        } else {
            await notificar(conexion, [await usuarioDeConductor(conexion, a.id_conductor)], {
                idAgencia: a.id_agencia, tipo: accion === 'cancelar' ? 'asignacion_cancelada' : 'novedad_atendida',
                titulo: accion === 'cancelar' ? 'Asignación cancelada' : 'Novedad atendida',
                mensaje: `${accion === 'cancelar' ? 'Se canceló tu asignación' : 'El coordinador atendió la novedad'} del servicio #${a.id_servicio} (${ruta}): ${motivo}`,
                entidad: 'asignacion', idEntidad: id });
        }
        await conexion.commit();
        return res.status(200).json({ mensaje: 'Estado de la asignación actualizado', id_asignacion: id, estado_asignacion: def.hacia, estado_servicio: servicioNuevo || estadoServicio });
    } catch (error) {
        if (conexion) await conexion.rollback().catch(() => {});
        console.error('Error al cambiar el estado de la asignación:', error);
        return res.status(500).json({ mensaje: 'Error al cambiar el estado de la asignación', error: error.message });
    } finally {
        if (conexion) conexion.release();
    }
};

// GET /api/asignaciones/:id/historial   (migración 004) — eventos y novedades de la asignación
const historialAsignacion = async (req, res) => {
    try {
        const id = idPositivo(req.params.id);
        if (!id) return res.status(400).json({ mensaje: 'El ID de la asignación no es válido' });
        const f = filtroEmpresa(req, 's.id_agencia');
        const k = await filtroConductor(db, req);
        const [filas] = await db.query(`${consultaAsignaciones} WHERE a.id_asignacion = ?${f.sql}${k.sql}`, [id, ...f.params, ...k.params]);
        if (filas.length === 0) return res.status(404).json({ mensaje: 'Asignación no encontrada' });
        const [novedades] = await db.query(
            `SELECT n.*, u.nombre AS reportada_por, ua.nombre AS atendida_por_nombre FROM novedad_asignacion n
             LEFT JOIN usuario u ON u.id_usuario = n.id_usuario LEFT JOIN usuario ua ON ua.id_usuario = n.atendida_por
             WHERE n.id_asignacion = ? ORDER BY n.id_novedad DESC`, [id]);
        return res.status(200).json({ asignacion: filas[0], eventos: await historial(db, 'asignacion', id), novedades });
    } catch (error) {
        console.error('Error al consultar el historial:', error);
        return res.status(500).json({ mensaje: 'Error al consultar el historial de la asignación', error: error.message });
    }
};

// Exportar funciones específicas y genéricas (se conservan los alias existentes)
module.exports = {
    cambiarEstadoAsignacion,
    historialAsignacion,
    obtenerAsignaciones,
    obtenerAsignacionPorId,
    crearAsignacion,
    actualizarAsignacion,
    eliminarAsignacion,

    listar: obtenerAsignaciones,
    obtenerPorId: obtenerAsignacionPorId,
    crear: crearAsignacion,
    actualizar: actualizarAsignacion,
    eliminar: eliminarAsignacion,

    obtenerAsignacionesServicio: obtenerAsignaciones,
    obtenerAsignacionServicioPorId: obtenerAsignacionPorId,
    crearAsignacionServicio: crearAsignacion,
    actualizarAsignacionServicio: actualizarAsignacion,
    eliminarAsignacionServicio: eliminarAsignacion
};
