const db = require('../config/db');
const { esEmpresa } = require('../utils/empresa');
const { tiene004 } = require('../utils/esquema');
const { registrarEvento } = require('../utils/auditoria');
const { notificar, usuarioDeCliente } = require('../utils/notificaciones');

// =====================================================
// Pagos: movimientos de dinero con historial inmodificable.
// - Un pago pertenece a UNA reserva o a UN servicio.
// - No puede superar el saldo pendiente del destino.
// - Monto, fecha y destino no se modifican; un error se corrige
//   ANULANDO el pago (quién, cuándo y por qué) y registrando otro.
// - Los pagos no se eliminan.
// La base de datos refuerza estas reglas (migración 002).
// =====================================================

const METODOS_PAGO = ['Efectivo', 'Transferencia', 'Tarjeta', 'Nequi', 'Daviplata', 'Otro'];
const MONTO_MAXIMO = 99999999.99; // DECIMAL(10,2)
const CAMPOS_EDITABLES = ['metodo_pago', 'referencia_pago', 'observaciones_pago'];
const CAMPOS_PROTEGIDOS = [
    'id_pago', 'monto_pago', 'fecha_pago', 'id_servicio', 'id_reserva',
    'estado_pago', 'registrado_por', 'registrado_en',
    'anulado_por', 'anulado_en', 'motivo_anulacion'
];

// Empresa dueña del pago: la de la experiencia reservada o la del servicio
const AGENCIA_DEL_PAGO = 'COALESCE(ev.id_agencia, sv.id_agencia)';

const consultaPagos = `
    SELECT
        p.*,
        ${AGENCIA_DEL_PAGO} AS id_agencia,
        ur.nombre AS registrado_por_nombre,
        ua.nombre AS anulado_por_nombre
    FROM pago p
    LEFT JOIN reserva rv ON rv.id_reserva = p.id_reserva
    LEFT JOIN disponibilidad_experiencia dv ON dv.id_disponibilidad = rv.id_disponibilidad
    LEFT JOIN experiencia ev ON ev.id_experiencia = dv.id_experiencia
    LEFT JOIN servicio sv ON sv.id_servicio = p.id_servicio
    LEFT JOIN usuario ur ON ur.id_usuario = p.registrado_por
    LEFT JOIN usuario ua ON ua.id_usuario = p.anulado_por
`;

// Para el usuario empresa, lo que pertenece a otra agencia "no existe"
const esAjeno = (req, idAgencia) => esEmpresa(req) && idAgencia !== req.usuario.id_agencia;

async function agenciaDelPago(conexion, idPago) {
    const [[fila]] = await conexion.query(
        `SELECT ${AGENCIA_DEL_PAGO} AS id_agencia FROM pago p
         LEFT JOIN reserva rv ON rv.id_reserva = p.id_reserva
         LEFT JOIN disponibilidad_experiencia dv ON dv.id_disponibilidad = rv.id_disponibilidad
         LEFT JOIN experiencia ev ON ev.id_experiencia = dv.id_experiencia
         LEFT JOIN servicio sv ON sv.id_servicio = p.id_servicio
         WHERE p.id_pago = ?`, [idPago]);
    return fila ? fila.id_agencia : undefined;
}

// ---------- utilidades ----------
const { aCentavos, dePesos, resumenFinanciero } = require('../utils/finanzas');

function idPositivo(valor) {
    const n = Number(valor);
    return Number.isInteger(n) && n > 0 ? n : null;
}

function hoy() {
    // Fecha local del servidor en formato YYYY-MM-DD
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function fechaValida(texto) {
    if (typeof texto !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(texto)) return false;
    const [a, m, d] = texto.split('-').map(Number);
    const f = new Date(a, m - 1, d);
    return f.getFullYear() === a && f.getMonth() === m - 1 && f.getDate() === d;
}

function textoOpcional(valor, maximo) {
    if (valor === undefined || valor === null || valor === '') return { valor: null };
    if (typeof valor !== 'string') return { error: true };
    const limpio = valor.trim();
    if (limpio.length > maximo) return { error: true };
    return { valor: limpio || null };
}

// Determina el destino del pago: exactamente uno de id_reserva / id_servicio
function leerDestino(cuerpo) {
    const tieneReserva = cuerpo.id_reserva !== undefined && cuerpo.id_reserva !== null && cuerpo.id_reserva !== '';
    const tieneServicio = cuerpo.id_servicio !== undefined && cuerpo.id_servicio !== null && cuerpo.id_servicio !== '';

    if (tieneReserva === tieneServicio) {
        return { error: 'El pago debe asociarse a una reserva (id_reserva) o a un servicio (id_servicio), no a ambos ni a ninguno' };
    }

    const id = idPositivo(tieneReserva ? cuerpo.id_reserva : cuerpo.id_servicio);
    if (!id) return { error: `El ${tieneReserva ? 'id_reserva' : 'id_servicio'} debe ser un entero positivo` };

    return { tipo: tieneReserva ? 'reserva' : 'servicio', id };
}

// Total, pagado (solo pagos vigentes) y saldo de una reserva o servicio.
// Con bloquear=true, bloquea la fila del destino para serializar pagos simultáneos.
async function estadoDeCuenta(conexion, destino, bloquear = false) {
    const sqlDestino = destino.tipo === 'reserva'
        ? `SELECT r.total, r.estado_reserva AS estado, e.id_agencia FROM reserva r
           JOIN disponibilidad_experiencia d ON d.id_disponibilidad = r.id_disponibilidad
           JOIN experiencia e ON e.id_experiencia = d.id_experiencia
           WHERE r.id_reserva = ?`
        : 'SELECT valor_total AS total, estado_servicio AS estado, id_agencia FROM servicio WHERE id_servicio = ?';

    const [filas] = await conexion.query(sqlDestino + (bloquear ? ' FOR UPDATE' : ''), [destino.id]);
    if (filas.length === 0) return null;

    const columna = destino.tipo === 'reserva' ? 'id_reserva' : 'id_servicio';
    const [[{ pagado }]] = await conexion.query(
        `SELECT COALESCE(SUM(monto_pago), 0) AS pagado
         FROM pago WHERE ${columna} = ? AND estado_pago = 'Vigente'`,
        [destino.id]
    );

    return {
        tipo: destino.tipo,
        [columna]: destino.id,
        id_agencia: filas[0].id_agencia,
        estado: filas[0].estado,
        ...resumenFinanciero(filas[0].total, pagado)
    };
}

// Errores de la base que corresponden a reglas de negocio (no son errores del servidor)
function responderErrorBD(res, error, mensaje500) {
    if (error.errno === 1644) { // SIGNAL de los triggers de protección
        return res.status(409).json({ mensaje: error.sqlMessage });
    }
    if (error.errno === 3819) { // restricción CHECK
        return res.status(400).json({ mensaje: 'Los datos del pago no cumplen las reglas de la base de datos', detalle: error.sqlMessage });
    }
    if (error.errno === 1452) { // llave foránea
        return res.status(400).json({ mensaje: 'El usuario, la reserva o el servicio indicado no existe' });
    }
    return res.status(500).json({ mensaje: mensaje500, error: error.message });
}

// =====================================================
// GET /api/pagos?estado=Vigente|Anulado&id_reserva=&id_servicio=
// =====================================================
const obtenerPagos = async (req, res) => {
    try {
        const condiciones = [];
        const parametros = [];

        if (req.query.estado !== undefined) {
            if (!['Vigente', 'Anulado'].includes(req.query.estado)) {
                return res.status(400).json({ mensaje: 'El filtro estado debe ser Vigente o Anulado' });
            }
            condiciones.push('p.estado_pago = ?');
            parametros.push(req.query.estado);
        }

        for (const campo of ['id_reserva', 'id_servicio']) {
            if (req.query[campo] !== undefined) {
                const id = idPositivo(req.query[campo]);
                if (!id) return res.status(400).json({ mensaje: `El filtro ${campo} debe ser un entero positivo` });
                condiciones.push(`p.${campo} = ?`);
                parametros.push(id);
            }
        }

        if (esEmpresa(req)) {
            condiciones.push(`${AGENCIA_DEL_PAGO} = ?`);
            parametros.push(req.usuario.id_agencia);
        }

        const [pagos] = await db.query(
            `${consultaPagos}
             ${condiciones.length ? 'WHERE ' + condiciones.join(' AND ') : ''}
             ORDER BY p.id_pago DESC`,
            parametros
        );

        return res.status(200).json(pagos);
    } catch (error) {
        console.error('Error al consultar pagos:', error);
        return res.status(500).json({ mensaje: 'Error al consultar los pagos', error: error.message });
    }
};

// =====================================================
// GET /api/pagos/estado-cuenta?id_reserva=1  (o ?id_servicio=1)
// =====================================================
const obtenerEstadoCuenta = async (req, res) => {
    try {
        const destino = leerDestino(req.query);
        if (destino.error) return res.status(400).json({ mensaje: destino.error });

        const cuenta = await estadoDeCuenta(db, destino);
        if (!cuenta || esAjeno(req, cuenta.id_agencia)) return res.status(404).json({ mensaje: destino.tipo === 'reserva' ? 'La reserva indicada no existe' : 'El servicio indicado no existe' });

        const columna = destino.tipo === 'reserva' ? 'id_reserva' : 'id_servicio';
        const [pagos] = await db.query(`${consultaPagos} WHERE p.${columna} = ? ORDER BY p.id_pago`, [destino.id]);
        // Con la 004: devoluciones registradas para esos pagos (no modifican el pago original)
        let devoluciones;
        if (await tiene004()) {
            [devoluciones] = await db.query(
                `SELECT d.*, us.nombre AS solicitado_por_nombre, ur.nombre AS resuelto_por_nombre FROM devolucion d
                 JOIN pago p ON p.id_pago = d.id_pago
                 LEFT JOIN usuario us ON us.id_usuario = d.solicitado_por LEFT JOIN usuario ur ON ur.id_usuario = d.resuelto_por
                 WHERE p.${columna} = ? ORDER BY d.id_devolucion`, [destino.id]);
        }
        const devuelto = devoluciones ? dePesos(devoluciones.filter((d) => d.estado === 'Procesada').reduce((t, d) => t + aCentavos(d.monto), 0)) : undefined;

        return res.status(200).json({ ...cuenta, pagos, ...(devoluciones ? { devoluciones, devuelto, neto_recibido: dePesos(aCentavos(cuenta.pagado) - aCentavos(devuelto)) } : {}) });
    } catch (error) {
        console.error('Error al consultar estado de cuenta:', error);
        return res.status(500).json({ mensaje: 'Error al consultar el estado de cuenta', error: error.message });
    }
};

// =====================================================
// GET /api/pagos/:id
// =====================================================
const obtenerPagoPorId = async (req, res) => {
    try {
        const id = idPositivo(req.params.id);
        if (!id) return res.status(400).json({ mensaje: 'El ID del pago no es válido' });

        const [pagos] = await db.query(`${consultaPagos} WHERE p.id_pago = ?`, [id]);
        if (pagos.length === 0 || esAjeno(req, pagos[0].id_agencia)) return res.status(404).json({ mensaje: 'Pago no encontrado' });

        return res.status(200).json(pagos[0]);
    } catch (error) {
        console.error('Error al consultar el pago:', error);
        return res.status(500).json({ mensaje: 'Error al consultar el pago', error: error.message });
    }
};

// =====================================================
// POST /api/pagos
// { id_reserva | id_servicio, monto_pago, metodo_pago, fecha_pago?, referencia_pago?, observaciones_pago? }
// =====================================================
const crearPago = async (req, res) => {
    const cuerpo = req.body;
    if (!cuerpo || typeof cuerpo !== 'object' || Array.isArray(cuerpo)) {
        return res.status(400).json({ mensaje: 'Debes enviar los datos del pago en formato JSON' });
    }

    const errores = [];
    const destino = leerDestino(cuerpo);
    if (destino.error) errores.push(destino.error);

    const monto = Number(cuerpo.monto_pago);
    if (cuerpo.monto_pago === undefined || cuerpo.monto_pago === null || cuerpo.monto_pago === '' ||
        !Number.isFinite(monto) || monto <= 0) {
        errores.push('El monto_pago es obligatorio y debe ser mayor que cero');
    } else if (monto > MONTO_MAXIMO) {
        errores.push(`El monto_pago no puede superar ${MONTO_MAXIMO}`);
    } else if (Math.abs(aCentavos(monto) - monto * 100) > 1e-6) {
        errores.push('El monto_pago admite como máximo dos decimales');
    }

    if (!METODOS_PAGO.includes(cuerpo.metodo_pago)) {
        errores.push(`El metodo_pago es obligatorio y debe ser uno de: ${METODOS_PAGO.join(', ')}`);
    }

    const fecha = cuerpo.fecha_pago === undefined || cuerpo.fecha_pago === null || cuerpo.fecha_pago === ''
        ? hoy()
        : cuerpo.fecha_pago;
    if (!fechaValida(fecha)) errores.push('La fecha_pago debe ser una fecha válida con formato YYYY-MM-DD');
    else if (fecha > hoy()) errores.push('La fecha_pago no puede ser posterior a hoy');

    const referencia = textoOpcional(cuerpo.referencia_pago, 100);
    const observaciones = textoOpcional(cuerpo.observaciones_pago, 1000);
    if (referencia.error) errores.push('La referencia_pago debe ser texto de máximo 100 caracteres');
    if (observaciones.error) errores.push('Las observaciones_pago deben ser texto de máximo 1000 caracteres');

    if (errores.length) return res.status(400).json({ mensaje: 'Datos del pago inválidos', errores });

    let conexion;
    try {
        conexion = await db.getConnection();
        await conexion.beginTransaction();

        // Bloquea la reserva o el servicio: dos pagos simultáneos no pueden superar el saldo
        const cuenta = await estadoDeCuenta(conexion, destino, true);
        const nombreDestino = destino.tipo === 'reserva' ? 'La reserva' : 'El servicio';

        if (!cuenta || esAjeno(req, cuenta.id_agencia)) {
            await conexion.rollback();
            return res.status(404).json({ mensaje: destino.tipo === 'reserva' ? 'La reserva indicada no existe' : 'El servicio indicado no existe' });
        }
        if (['Cancelada', 'Cancelado', 'Vencida'].includes(cuenta.estado)) {
            await conexion.rollback();
            return res.status(409).json({ mensaje: `${nombreDestino} está ${cuenta.estado === 'Vencida' ? 'vencida' : `cancelad${destino.tipo === 'reserva' ? 'a' : 'o'}`}; no admite pagos`, estado_cuenta: cuenta });
        }
        if (cuenta.total === null || cuenta.total <= 0) {
            await conexion.rollback();
            return res.status(409).json({ mensaje: `${nombreDestino} no tiene un valor total definido; no se puede calcular el saldo`, estado_cuenta: cuenta });
        }
        if (aCentavos(monto) > aCentavos(cuenta.saldo_pendiente)) {
            await conexion.rollback();
            return res.status(409).json({
                mensaje: cuenta.saldo_pendiente <= 0
                    ? `${nombreDestino} no tiene saldo pendiente`
                    : `El monto supera el saldo pendiente (${cuenta.saldo_pendiente})`,
                estado_cuenta: cuenta
            });
        }

        // Pagos duplicados (doble clic o reintento): si el pago cabe en el saldo pero es idéntico a uno del mismo usuario de los
        // últimos 2 minutos, se devuelve en lugar de registrar otro. El destino está bloqueado
        // (FOR UPDATE), así que los envíos simultáneos también se detectan aquí.
        {
            const columnaDestino = destino.tipo === 'reserva' ? 'id_reserva' : 'id_servicio';
            const [repetidos] = await conexion.query(
                `SELECT id_pago FROM pago
                 WHERE ${columnaDestino} = ? AND monto_pago = ? AND metodo_pago = ? AND referencia_pago <=> ? AND fecha_pago = ?
                   AND registrado_por = ? AND estado_pago = 'Vigente' AND registrado_en >= NOW() - INTERVAL 2 MINUTE
                 ORDER BY id_pago DESC LIMIT 1`,
                [destino.id, dePesos(aCentavos(monto)), cuerpo.metodo_pago, referencia.valor, fecha, req.usuario.id_usuario]);
            if (repetidos.length) {
                await conexion.rollback();
                return res.status(200).json({
                    mensaje: 'Este pago ya había sido registrado hace un momento; no se registró otro',
                    duplicado: true, id_pago: repetidos[0].id_pago, estado_cuenta: cuenta
                });
            }
        }
        const [resultado] = await conexion.query(
            `INSERT INTO pago (fecha_pago, monto_pago, metodo_pago, referencia_pago, observaciones_pago,
                               id_servicio, id_reserva, registrado_por)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                fecha, dePesos(aCentavos(monto)), cuerpo.metodo_pago, referencia.valor, observaciones.valor,
                destino.tipo === 'servicio' ? destino.id : null,
                destino.tipo === 'reserva' ? destino.id : null,
                req.usuario.id_usuario
            ]
        );

        const cuentaFinal = await estadoDeCuenta(conexion, destino);
        await registrarEvento(conexion, { req, idAgencia: cuenta.id_agencia, entidad: 'pago', idEntidad: resultado.insertId, accion: 'registrar',
            despues: { [destino.tipo === 'reserva' ? 'id_reserva' : 'id_servicio']: destino.id, monto_pago: dePesos(aCentavos(monto)), metodo_pago: cuerpo.metodo_pago, fecha_pago: fecha } });
        if (destino.tipo === 'reserva') {
            const [[r]] = await conexion.query('SELECT id_cliente FROM reserva WHERE id_reserva = ?', [destino.id]);
            await notificar(conexion, [await usuarioDeCliente(conexion, r.id_cliente)], {
                idAgencia: cuenta.id_agencia, tipo: 'pago_registrado', titulo: 'Pago registrado',
                mensaje: `La empresa registró un pago de ${dePesos(aCentavos(monto))} en tu reserva #${destino.id}. Saldo pendiente: ${cuentaFinal.saldo_pendiente}.`,
                entidad: 'reserva', idEntidad: destino.id });
        }
        await conexion.commit();

        return res.status(201).json({
            mensaje: 'Pago registrado correctamente',
            id_pago: resultado.insertId,
            registrado_por: req.usuario.id_usuario,
            estado_cuenta: cuentaFinal
        });
    } catch (error) {
        if (conexion) await conexion.rollback().catch(() => {});
        console.error('Error al registrar pago:', error);
        return responderErrorBD(res, error, 'Error al registrar el pago');
    } finally {
        if (conexion) conexion.release();
    }
};

// =====================================================
// PUT /api/pagos/:id  — solo datos no monetarios
// { metodo_pago?, referencia_pago?, observaciones_pago? }
// =====================================================
const actualizarPago = async (req, res) => {
    const id = idPositivo(req.params.id);
    if (!id) return res.status(400).json({ mensaje: 'El ID del pago no es válido' });

    const cuerpo = req.body;
    if (!cuerpo || typeof cuerpo !== 'object' || Array.isArray(cuerpo)) {
        return res.status(400).json({ mensaje: 'Debes enviar los datos en formato JSON' });
    }

    const protegidos = Object.keys(cuerpo).filter((c) => CAMPOS_PROTEGIDOS.includes(c));
    if (protegidos.length) {
        return res.status(400).json({
            mensaje: 'Estos campos de un pago no se modifican. Si el pago tiene un error, anúlalo (POST /api/pagos/:id/anular) y registra uno nuevo.',
            campos: protegidos
        });
    }

    const campos = Object.keys(cuerpo).filter((c) => CAMPOS_EDITABLES.includes(c));
    if (campos.length === 0) {
        return res.status(400).json({ mensaje: `Envía al menos uno de: ${CAMPOS_EDITABLES.join(', ')}` });
    }

    const valores = {};
    if (campos.includes('metodo_pago')) {
        if (!METODOS_PAGO.includes(cuerpo.metodo_pago)) {
            return res.status(400).json({ mensaje: `El metodo_pago debe ser uno de: ${METODOS_PAGO.join(', ')}` });
        }
        valores.metodo_pago = cuerpo.metodo_pago;
    }
    if (campos.includes('referencia_pago')) {
        const r = textoOpcional(cuerpo.referencia_pago, 100);
        if (r.error) return res.status(400).json({ mensaje: 'La referencia_pago debe ser texto de máximo 100 caracteres' });
        valores.referencia_pago = r.valor;
    }
    if (campos.includes('observaciones_pago')) {
        const o = textoOpcional(cuerpo.observaciones_pago, 1000);
        if (o.error) return res.status(400).json({ mensaje: 'Las observaciones_pago deben ser texto de máximo 1000 caracteres' });
        valores.observaciones_pago = o.valor;
    }

    let conexion;
    try {
        conexion = await db.getConnection();
        await conexion.beginTransaction();

        const [filas] = await conexion.query('SELECT estado_pago FROM pago WHERE id_pago = ? FOR UPDATE', [id]);
        if (filas.length === 0 || esAjeno(req, await agenciaDelPago(conexion, id))) {
            await conexion.rollback();
            return res.status(404).json({ mensaje: 'Pago no encontrado' });
        }
        if (filas[0].estado_pago === 'Anulado') {
            await conexion.rollback();
            return res.status(409).json({ mensaje: 'Un pago anulado no se puede modificar' });
        }

        const columnas = Object.keys(valores);
        await conexion.query(
            `UPDATE pago SET ${columnas.map((c) => `\`${c}\` = ?`).join(', ')} WHERE id_pago = ?`,
            [...columnas.map((c) => valores[c]), id]
        );
        await conexion.commit();

        return res.status(200).json({ mensaje: 'Pago actualizado correctamente', id_pago: id, campos_actualizados: columnas });
    } catch (error) {
        if (conexion) await conexion.rollback().catch(() => {});
        console.error('Error al actualizar pago:', error);
        return responderErrorBD(res, error, 'Error al actualizar el pago');
    } finally {
        if (conexion) conexion.release();
    }
};

// =====================================================
// POST /api/pagos/:id/anular   { motivo }
// =====================================================
const anularPago = async (req, res) => {
    const id = idPositivo(req.params.id);
    if (!id) return res.status(400).json({ mensaje: 'El ID del pago no es válido' });

    const motivo = typeof req.body?.motivo === 'string' ? req.body.motivo.trim() : '';
    if (motivo.length < 10 || motivo.length > 255) {
        return res.status(400).json({ mensaje: 'Indica el motivo de la anulación (entre 10 y 255 caracteres)' });
    }

    let conexion;
    try {
        conexion = await db.getConnection();
        await conexion.beginTransaction();

        const [filas] = await conexion.query(
            'SELECT id_pago, estado_pago, id_reserva, id_servicio, anulado_en, motivo_anulacion FROM pago WHERE id_pago = ? FOR UPDATE',
            [id]
        );
        if (filas.length === 0 || esAjeno(req, await agenciaDelPago(conexion, id))) {
            await conexion.rollback();
            return res.status(404).json({ mensaje: 'Pago no encontrado' });
        }
        const pago = filas[0];
        if (pago.estado_pago === 'Anulado') {
            await conexion.rollback();
            return res.status(409).json({
                mensaje: 'El pago ya está anulado',
                anulado_en: pago.anulado_en,
                motivo_anulacion: pago.motivo_anulacion
            });
        }

        await conexion.query(
            `UPDATE pago
             SET estado_pago = 'Anulado', anulado_por = ?, anulado_en = NOW(), motivo_anulacion = ?
             WHERE id_pago = ?`,
            [req.usuario.id_usuario, motivo, id]
        );

        const destino = pago.id_reserva
            ? { tipo: 'reserva', id: pago.id_reserva }
            : { tipo: 'servicio', id: pago.id_servicio };
        const cuenta = await estadoDeCuenta(conexion, destino);
        const [[anulado]] = await conexion.query('SELECT anulado_en FROM pago WHERE id_pago = ?', [id]);
        await registrarEvento(conexion, { req, idAgencia: cuenta.id_agencia, entidad: 'pago', idEntidad: id, accion: 'anular',
            antes: { estado_pago: 'Vigente' }, despues: { estado_pago: 'Anulado' }, motivo });

        await conexion.commit();

        return res.status(200).json({
            mensaje: 'Pago anulado. El registro se conserva y ya no cuenta en el saldo.',
            id_pago: id,
            anulado_por: req.usuario.id_usuario,
            anulado_en: anulado.anulado_en,
            motivo_anulacion: motivo,
            estado_cuenta: cuenta
        });
    } catch (error) {
        if (conexion) await conexion.rollback().catch(() => {});
        console.error('Error al anular pago:', error);
        return responderErrorBD(res, error, 'Error al anular el pago');
    } finally {
        if (conexion) conexion.release();
    }
};

// =====================================================
// DELETE /api/pagos/:id  — no permitido
// =====================================================
const eliminarPago = (req, res) => {
    res.set('Allow', 'GET, PUT');
    return res.status(405).json({
        mensaje: 'Los pagos no se eliminan. Para invalidar un pago usa POST /api/pagos/:id/anular indicando el motivo.'
    });
};

module.exports = {
    obtenerPagos,
    obtenerEstadoCuenta,
    obtenerPagoPorId,
    crearPago,
    actualizarPago,
    anularPago,
    eliminarPago
};
