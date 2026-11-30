// Procesos automáticos (migración 004). Son idempotentes: ejecutarlos varias veces no duplica acciones.
//   vencerReservas()        Pendientes con vence_en cumplido y SIN pagos vigentes → 'Vencida', libera cupos.
//   recordarServicios()     Avisa al conductor de sus servicios de las próximas 24 h (una sola vez).
// Se ejecutan con un temporizador del servidor (app.js), con POST /api/procesos/ejecutar
// (administrador de plataforma) o con `npm run procesos`.
const db = require('../config/db');
const { tiene004 } = require('./esquema');
const { registrarEvento } = require('./auditoria');
const { notificar, usuarioDeCliente, usuarioDeConductor } = require('./notificaciones');
const { ASIGNACION_ACTIVAS } = require('./estados');

const SIN_PAGOS = `NOT EXISTS (SELECT 1 FROM pago p WHERE p.id_reserva = r.id_reserva AND p.estado_pago = 'Vigente')`;

async function vencerReservas() {
    if (!(await tiene004())) return 0;
    const [candidatas] = await db.query(
        `SELECT r.id_reserva FROM reserva r
         WHERE r.estado_reserva = 'Pendiente' AND r.vence_en IS NOT NULL AND r.vence_en <= NOW() AND ${SIN_PAGOS}
         ORDER BY r.vence_en LIMIT 500`);
    let vencidas = 0;
    for (const { id_reserva: id } of candidatas) {
        const conexion = await db.getConnection();
        try {
            await conexion.beginTransaction();
            // Se vuelve a comprobar dentro de la transacción (otro proceso pudo atenderla)
            const [[r]] = await conexion.query(
                `SELECT r.*, e.id_agencia, e.nombre_experiencia FROM reserva r
                 JOIN disponibilidad_experiencia d ON d.id_disponibilidad = r.id_disponibilidad
                 JOIN experiencia e ON e.id_experiencia = d.id_experiencia
                 WHERE r.id_reserva = ? AND r.estado_reserva = 'Pendiente' AND r.vence_en <= NOW() AND ${SIN_PAGOS} FOR UPDATE`, [id]);
            if (!r) { await conexion.rollback(); continue; }
            await conexion.query('SELECT id_disponibilidad FROM disponibilidad_experiencia WHERE id_disponibilidad = ? FOR UPDATE', [r.id_disponibilidad]);
            await conexion.query('UPDATE disponibilidad_experiencia SET cupos_reservados = cupos_reservados - ? WHERE id_disponibilidad = ?', [r.cantidad_personas, r.id_disponibilidad]);
            const motivo = 'Vencida automáticamente: no se confirmó ni se registró ningún pago antes del plazo';
            await conexion.query("UPDATE reserva SET estado_reserva = 'Vencida', cancelado_en = NOW(), motivo_cancelacion = ? WHERE id_reserva = ?", [motivo, id]);
            await registrarEvento(conexion, { idUsuario: null, idAgencia: r.id_agencia, entidad: 'reserva', idEntidad: id, accion: 'vencer',
                antes: { estado_reserva: 'Pendiente', vence_en: r.vence_en }, despues: { estado_reserva: 'Vencida', cupos_liberados: r.cantidad_personas }, motivo });
            await notificar(conexion, [await usuarioDeCliente(conexion, r.id_cliente)], {
                idAgencia: r.id_agencia, tipo: 'reserva_vencida', titulo: 'Reserva vencida',
                mensaje: `Tu reserva #${id} de "${r.nombre_experiencia}" venció porque no fue confirmada ni pagada a tiempo. Los cupos se liberaron.`,
                entidad: 'reserva', idEntidad: id });
            await conexion.commit();
            vencidas++;
        } catch (error) {
            await conexion.rollback().catch(() => {});
            console.error(`Proceso de vencimiento: no se pudo vencer la reserva ${id}:`, error.message);
        } finally {
            conexion.release();
        }
    }
    return vencidas;
}

async function recordarServicios() {
    if (!(await tiene004())) return 0;
    const [proximos] = await db.query(
        `SELECT a.id_asignacion, a.id_conductor, s.id_servicio, s.id_agencia, s.fecha_servicio, s.hora_servicio, s.origen_ruta, s.destino_ruta
         FROM asignacion_servicio a JOIN servicio s ON s.id_servicio = a.id_servicio
         WHERE a.estado_asignacion IN (${ASIGNACION_ACTIVAS.map((e) => `'${e}'`).join(', ')})
           AND s.estado_servicio = 'Programado'
           AND TIMESTAMP(s.fecha_servicio, s.hora_servicio) BETWEEN NOW() AND NOW() + INTERVAL 24 HOUR
           AND NOT EXISTS (SELECT 1 FROM notificacion n WHERE n.tipo = 'servicio_proximo' AND n.entidad = 'asignacion' AND n.id_entidad = a.id_asignacion)`);
    let avisos = 0;
    for (const s of proximos) {
        const usuario = await usuarioDeConductor(db, s.id_conductor);
        if (!usuario) continue;
        avisos += await notificar(db, [usuario], {
            idAgencia: s.id_agencia, tipo: 'servicio_proximo', titulo: 'Servicio en las próximas 24 horas',
            mensaje: `Recuerda: servicio #${s.id_servicio} ${s.origen_ruta} → ${s.destino_ruta} a las ${String(s.hora_servicio).slice(0, 5)}.`,
            entidad: 'asignacion', idEntidad: s.id_asignacion });
    }
    return avisos;
}

async function ejecutarProcesos() {
    return { reservas_vencidas: await vencerReservas(), recordatorios_enviados_en_la_aplicacion: await recordarServicios() };
}

module.exports = { vencerReservas, recordarServicios, ejecutarProcesos };
