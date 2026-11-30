// Política de cancelación de la empresa y devoluciones (migración 004).
// Las devoluciones son registros independientes: NO modifican ni eliminan el pago original.
// La plataforma no mueve dinero: "Procesada" significa que la empresa informa que ya la realizó
// por su cuenta (con una referencia opcional del comprobante).
const db = require('../config/db');
const { esEmpresa } = require('../utils/empresa');
const { registrarEvento } = require('../utils/auditoria');
const { notificar, usuariosDeEmpresa, usuarioDeCliente } = require('../utils/notificaciones');
const { obtenerPolitica, resumenPublico } = require('../utils/politicas');
const { ACCIONES_DEVOLUCION, ESTADOS_DEVOLUCION } = require('../utils/estados');
const { aCentavos, dePesos } = require('../utils/finanzas');

const entero = (v) => (Number.isInteger(Number(v)) && String(v).trim() !== '' ? Number(v) : NaN);
const texto = (v) => (typeof v === 'string' ? v.trim() : '');

// Empresa: la suya. Administrador de plataforma: ?id_agencia=
function agenciaObjetivo(req) {
    if (esEmpresa(req)) return req.usuario.id_agencia;
    const id = entero(req.query.id_agencia ?? req.body?.id_agencia);
    return Number.isInteger(id) && id > 0 ? id : null;
}

// GET /api/mi-empresa/politica-cancelacion
async function verPolitica(req, res) {
    const idAgencia = agenciaObjetivo(req);
    if (!idAgencia) return res.status(400).json({ mensaje: 'Indica id_agencia' });
    try {
        const p = await obtenerPolitica(db, idAgencia);
        return res.status(200).json({ id_agencia: idAgencia, ...resumenPublico(p), texto_condiciones: p ? p.texto_condiciones : '', actualizado_en: p ? p.actualizado_en : null });
    } catch (error) {
        console.error('verPolitica:', error.message);
        return res.status(500).json({ mensaje: 'Error al consultar la política de cancelación' });
    }
}

// PUT /api/mi-empresa/politica-cancelacion
async function guardarPolitica(req, res) {
    const idAgencia = agenciaObjetivo(req);
    if (!idAgencia) return res.status(400).json({ mensaje: 'Indica id_agencia' });
    const c = req.body || {};
    const errores = [];
    const horas = entero(c.horas_minimas_cancelacion);
    const vence = entero(c.horas_vencimiento_pendiente);
    const admite = c.admite_devolucion === true || c.admite_devolucion === 1;
    const porcentaje = c.porcentaje_devolucion === null || c.porcentaje_devolucion === undefined || c.porcentaje_devolucion === '' ? null : Number(c.porcentaje_devolucion);
    const condiciones = texto(c.texto_condiciones);
    if (!Number.isInteger(horas) || horas < 0 || horas > 720) errores.push('horas_minimas_cancelacion debe ser un entero entre 0 y 720');
    if (!Number.isInteger(vence) || vence < 1 || vence > 168) errores.push('horas_vencimiento_pendiente debe ser un entero entre 1 y 168');
    if (typeof c.admite_devolucion !== 'boolean' && c.admite_devolucion !== 0 && c.admite_devolucion !== 1) errores.push('admite_devolucion debe ser verdadero o falso');
    if (porcentaje !== null && (!Number.isFinite(porcentaje) || porcentaje < 0 || porcentaje > 100)) errores.push('porcentaje_devolucion debe estar entre 0 y 100');
    if (!admite && porcentaje !== null) errores.push('Si no admite devoluciones, deja vacío el porcentaje');
    if (condiciones.length < 10 || condiciones.length > 2000) errores.push('texto_condiciones debe tener entre 10 y 2000 caracteres');
    if (errores.length) return res.status(400).json({ mensaje: 'Datos de la política inválidos', errores });

    const conexion = await db.getConnection();
    try {
        await conexion.beginTransaction();
        const [[agencia]] = await conexion.query('SELECT id_agencia FROM agencia WHERE id_agencia = ?', [idAgencia]);
        if (!agencia) { await conexion.rollback(); return res.status(404).json({ mensaje: 'Empresa no encontrada' }); }
        const anterior = await obtenerPolitica(conexion, idAgencia);
        await conexion.query(
            `INSERT INTO politica_cancelacion (id_agencia, horas_minimas_cancelacion, admite_devolucion, porcentaje_devolucion,
                                               horas_vencimiento_pendiente, texto_condiciones, vigente_desde, actualizado_por, actualizado_en)
             VALUES (?, ?, ?, ?, ?, ?, NOW(), ?, NOW())
             ON DUPLICATE KEY UPDATE horas_minimas_cancelacion = VALUES(horas_minimas_cancelacion), admite_devolucion = VALUES(admite_devolucion),
                porcentaje_devolucion = VALUES(porcentaje_devolucion), horas_vencimiento_pendiente = VALUES(horas_vencimiento_pendiente),
                texto_condiciones = VALUES(texto_condiciones), vigente_desde = NOW(), actualizado_por = VALUES(actualizado_por), actualizado_en = NOW()`,
            [idAgencia, horas, admite ? 1 : 0, porcentaje, vence, condiciones, req.usuario.id_usuario]);
        const nueva = await obtenerPolitica(conexion, idAgencia);
        await registrarEvento(conexion, { req, idAgencia, entidad: 'politica_cancelacion', idEntidad: idAgencia, accion: anterior ? 'editar' : 'crear',
            antes: anterior, despues: nueva });
        await conexion.commit();
        return res.status(200).json({ mensaje: 'Política de cancelación guardada. Aplica a las reservas nuevas; las existentes conservan las condiciones aceptadas.', id_agencia: idAgencia, ...resumenPublico(nueva), texto_condiciones: nueva.texto_condiciones });
    } catch (error) {
        await conexion.rollback().catch(() => {});
        console.error('guardarPolitica:', error.message);
        return res.status(500).json({ mensaje: 'Error al guardar la política de cancelación' });
    } finally {
        conexion.release();
    }
}

const CONSULTA_DEVOLUCIONES = `
    SELECT d.*, us.nombre AS solicitado_por_nombre, ur.nombre AS resuelto_por_nombre, up.nombre AS procesado_por_nombre,
           p.monto_pago, p.metodo_pago, p.fecha_pago, e.id_agencia, e.nombre_experiencia,
           CONCAT(c.nombres, ' ', c.apellidos) AS cliente
    FROM devolucion d
    JOIN pago p ON p.id_pago = d.id_pago
    JOIN reserva r ON r.id_reserva = d.id_reserva
    JOIN cliente c ON c.id_cliente = r.id_cliente
    JOIN disponibilidad_experiencia de ON de.id_disponibilidad = r.id_disponibilidad
    JOIN experiencia e ON e.id_experiencia = de.id_experiencia
    LEFT JOIN usuario us ON us.id_usuario = d.solicitado_por
    LEFT JOIN usuario ur ON ur.id_usuario = d.resuelto_por
    LEFT JOIN usuario up ON up.id_usuario = d.procesado_por`;

// GET /api/devoluciones?estado=&id_reserva=
async function listarDevoluciones(req, res) {
    const condiciones = [];
    const parametros = [];
    if (esEmpresa(req)) { condiciones.push('e.id_agencia = ?'); parametros.push(req.usuario.id_agencia); }
    if (req.query.estado) {
        if (!ESTADOS_DEVOLUCION.includes(req.query.estado)) return res.status(400).json({ mensaje: `estado debe ser uno de: ${ESTADOS_DEVOLUCION.join(', ')}` });
        condiciones.push('d.estado = ?'); parametros.push(req.query.estado);
    }
    if (req.query.id_reserva) {
        const id = entero(req.query.id_reserva);
        if (!Number.isInteger(id)) return res.status(400).json({ mensaje: 'id_reserva inválido' });
        condiciones.push('d.id_reserva = ?'); parametros.push(id);
    }
    try {
        const [filas] = await db.query(`${CONSULTA_DEVOLUCIONES}${condiciones.length ? ` WHERE ${condiciones.join(' AND ')}` : ''} ORDER BY d.id_devolucion DESC`, parametros);
        return res.status(200).json(filas);
    } catch (error) {
        console.error('listarDevoluciones:', error.message);
        return res.status(500).json({ mensaje: 'Error al consultar las devoluciones' });
    }
}

// POST /api/devoluciones  { id_pago, monto, motivo }
async function solicitarDevolucion(req, res) {
    const c = req.body || {};
    const idPago = entero(c.id_pago);
    const monto = Number(c.monto);
    const motivo = texto(c.motivo);
    const errores = [];
    if (!Number.isInteger(idPago) || idPago <= 0) errores.push('id_pago es obligatorio');
    if (!Number.isFinite(monto) || monto <= 0) errores.push('El monto debe ser mayor que cero');
    else if (Math.abs(aCentavos(monto) - monto * 100) > 1e-6) errores.push('El monto admite como máximo dos decimales');
    if (motivo.length < 5 || motivo.length > 500) errores.push('El motivo debe tener entre 5 y 500 caracteres');
    if (errores.length) return res.status(400).json({ mensaje: 'Datos de la devolución inválidos', errores });

    const conexion = await db.getConnection();
    try {
        await conexion.beginTransaction();
        const [[pago]] = await conexion.query(
            `SELECT p.*, e.id_agencia, r.id_cliente FROM pago p
             JOIN reserva r ON r.id_reserva = p.id_reserva
             JOIN disponibilidad_experiencia d ON d.id_disponibilidad = r.id_disponibilidad
             JOIN experiencia e ON e.id_experiencia = d.id_experiencia
             WHERE p.id_pago = ? FOR UPDATE`, [idPago]);
        if (!pago || (esEmpresa(req) && pago.id_agencia !== req.usuario.id_agencia)) {
            await conexion.rollback();
            return res.status(404).json({ mensaje: 'Pago de reserva no encontrado' });
        }
        if (pago.estado_pago !== 'Vigente') {
            await conexion.rollback();
            return res.status(409).json({ mensaje: 'Solo se registran devoluciones sobre pagos vigentes', motivo: 'PAGO_NO_VIGENTE' });
        }
        // Lo comprometido (todas las devoluciones no rechazadas) no puede superar el pago
        const [[{ comprometido }]] = await conexion.query(
            "SELECT COALESCE(SUM(monto), 0) AS comprometido FROM devolucion WHERE id_pago = ? AND estado <> 'Rechazada'", [idPago]);
        const disponible = aCentavos(pago.monto_pago) - aCentavos(comprometido);
        if (aCentavos(monto) > disponible) {
            await conexion.rollback();
            return res.status(409).json({ mensaje: `El monto supera lo disponible para devolver de este pago (${dePesos(Math.max(disponible, 0))})`, motivo: 'MONTO_SUPERA_PAGO', disponible: dePesos(Math.max(disponible, 0)) });
        }
        const [r] = await conexion.query(
            `INSERT INTO devolucion (id_pago, id_reserva, monto, motivo, estado, solicitado_por, solicitado_en)
             VALUES (?, ?, ?, ?, 'Solicitada', ?, NOW())`, [idPago, pago.id_reserva, dePesos(aCentavos(monto)), motivo, req.usuario.id_usuario]);
        await registrarEvento(conexion, { req, idAgencia: pago.id_agencia, entidad: 'devolucion', idEntidad: r.insertId, accion: 'solicitar',
            despues: { id_pago: idPago, id_reserva: pago.id_reserva, monto: dePesos(aCentavos(monto)), estado: 'Solicitada' }, motivo });
        await notificar(conexion, await usuariosDeEmpresa(conexion, pago.id_agencia, ['administrador']), {
            idAgencia: pago.id_agencia, tipo: 'devolucion_solicitada', titulo: 'Devolución por aprobar',
            mensaje: `Devolución #${r.insertId} de ${dePesos(aCentavos(monto))} sobre el pago #${idPago} (reserva #${pago.id_reserva}): ${motivo}`,
            entidad: 'devolucion', idEntidad: r.insertId });
        await conexion.commit();
        const [[creada]] = await db.query(`${CONSULTA_DEVOLUCIONES} WHERE d.id_devolucion = ?`, [r.insertId]);
        return res.status(201).json({ mensaje: 'Devolución registrada como Solicitada. El pago original no se modifica.', devolucion: creada });
    } catch (error) {
        await conexion.rollback().catch(() => {});
        console.error('solicitarDevolucion:', error.message);
        return res.status(500).json({ mensaje: 'Error al registrar la devolución' });
    } finally {
        conexion.release();
    }
}

// PATCH /api/devoluciones/:id  { accion: aprobar|rechazar|procesar, observaciones, referencia }
async function resolverDevolucion(req, res) {
    const id = entero(req.params.id);
    const { accion } = req.body || {};
    const def = ACCIONES_DEVOLUCION[accion];
    const observaciones = texto(req.body?.observaciones);
    const referencia = texto(req.body?.referencia);
    if (!Number.isInteger(id)) return res.status(400).json({ mensaje: 'ID inválido' });
    if (!def) return res.status(400).json({ mensaje: `accion debe ser una de: ${Object.keys(ACCIONES_DEVOLUCION).join(', ')}` });
    if (accion === 'rechazar' && (observaciones.length < 5 || observaciones.length > 500)) return res.status(400).json({ mensaje: 'Indica el motivo del rechazo en observaciones (entre 5 y 500 caracteres)' });
    if (observaciones.length > 500) return res.status(400).json({ mensaje: 'Las observaciones admiten máximo 500 caracteres' });
    if (referencia.length > 100) return res.status(400).json({ mensaje: 'La referencia admite máximo 100 caracteres' });

    const conexion = await db.getConnection();
    try {
        await conexion.beginTransaction();
        const [[d]] = await conexion.query(
            `SELECT dv.*, e.id_agencia, r.id_cliente FROM devolucion dv
             JOIN reserva r ON r.id_reserva = dv.id_reserva
             JOIN disponibilidad_experiencia de ON de.id_disponibilidad = r.id_disponibilidad
             JOIN experiencia e ON e.id_experiencia = de.id_experiencia
             WHERE dv.id_devolucion = ? FOR UPDATE`, [id]);
        if (!d || (esEmpresa(req) && d.id_agencia !== req.usuario.id_agencia)) {
            await conexion.rollback();
            return res.status(404).json({ mensaje: 'Devolución no encontrada' });
        }
        if (!def.desde.includes(d.estado)) {
            await conexion.rollback();
            return res.status(409).json({ mensaje: `Una devolución ${d.estado.toLowerCase()} no se puede ${accion}`, motivo: 'TRANSICION_NO_VALIDA' });
        }
        const sets = ['estado = ?', 'observaciones = COALESCE(NULLIF(?, \'\'), observaciones)'];
        const valores = [def.hacia, observaciones];
        if (accion === 'procesar') { sets.push('procesado_por = ?', 'procesado_en = NOW()', 'referencia = NULLIF(?, \'\')'); valores.push(req.usuario.id_usuario, referencia); }
        else { sets.push('resuelto_por = ?', 'resuelto_en = NOW()'); valores.push(req.usuario.id_usuario); }
        await conexion.query(`UPDATE devolucion SET ${sets.join(', ')} WHERE id_devolucion = ?`, [...valores, id]);
        await registrarEvento(conexion, { req, idAgencia: d.id_agencia, entidad: 'devolucion', idEntidad: id, accion,
            antes: { estado: d.estado }, despues: { estado: def.hacia, ...(referencia ? { referencia } : {}) }, motivo: observaciones || null });
        if (accion !== 'aprobar') {
            await notificar(conexion, [await usuarioDeCliente(conexion, d.id_cliente)], {
                idAgencia: d.id_agencia, tipo: `devolucion_${def.hacia.toLowerCase()}`, titulo: `Devolución ${def.hacia.toLowerCase()}`,
                mensaje: accion === 'procesar'
                    ? `La empresa informa que realizó la devolución de ${d.monto} de tu reserva #${d.id_reserva}.`
                    : `La empresa rechazó la devolución de ${d.monto} de tu reserva #${d.id_reserva}: ${observaciones}`,
                entidad: 'reserva', idEntidad: d.id_reserva });
        }
        await conexion.commit();
        const [[actual]] = await db.query(`${CONSULTA_DEVOLUCIONES} WHERE d.id_devolucion = ?`, [id]);
        return res.status(200).json({ mensaje: `Devolución ${def.hacia.toLowerCase()}`, devolucion: actual });
    } catch (error) {
        await conexion.rollback().catch(() => {});
        console.error('resolverDevolucion:', error.message);
        return res.status(500).json({ mensaje: 'Error al actualizar la devolución' });
    } finally {
        conexion.release();
    }
}

module.exports = { verPolitica, guardarPolitica, listarDevoluciones, solicitarDevolucion, resolverDevolucion };
