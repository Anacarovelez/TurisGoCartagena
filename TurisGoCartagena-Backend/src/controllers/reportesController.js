// Reportes por empresa y período, y notificaciones en la aplicación.
// Los reportes leen los datos operativos (no hay tablas de reportes): reservas, ingresos,
// pagos, devoluciones, servicios, ocupación y flota. Las secciones que dependen de la
// migración 004 (devoluciones, estados de asignación) solo aparecen si está aplicada.
const db = require('../config/db');
const { esEmpresa } = require('../utils/empresa');
const { tiene004 } = require('../utils/esquema');
const { aCentavos, dePesos } = require('../utils/finanzas');

const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const valida = (f) => FECHA.test(f) && !Number.isNaN(new Date(`${f}T00:00:00`).getTime());
const num = (v) => Number(v || 0);
const pesos = (v) => dePesos(aCentavos(num(v)));

function periodo(req) {
    const hoy = new Date();
    const ini = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}-01`;
    const fin = new Date(hoy.getFullYear(), hoy.getMonth() + 1, 0);
    const finTxt = `${fin.getFullYear()}-${String(fin.getMonth() + 1).padStart(2, '0')}-${String(fin.getDate()).padStart(2, '0')}`;
    const desde = req.query.desde || ini;
    const hasta = req.query.hasta || finTxt;
    if (!valida(desde) || !valida(hasta)) return { error: 'desde y hasta deben tener formato YYYY-MM-DD' };
    if (desde > hasta) return { error: 'desde no puede ser posterior a hasta' };
    if ((new Date(hasta) - new Date(desde)) / 86400000 > 366) return { error: 'El período máximo es de un año' };
    return { desde, hasta };
}

// GET /api/reportes/resumen?desde=YYYY-MM-DD&hasta=YYYY-MM-DD[&id_agencia=]
async function resumen(req, res) {
    const p = periodo(req);
    if (p.error) return res.status(400).json({ mensaje: p.error });
    let idAgencia = null;
    if (esEmpresa(req)) idAgencia = req.usuario.id_agencia;
    else if (req.query.id_agencia !== undefined && req.query.id_agencia !== '') {
        idAgencia = Number(req.query.id_agencia);
        if (!Number.isInteger(idAgencia) || idAgencia <= 0) return res.status(400).json({ mensaje: 'id_agencia inválido' });
    }
    // Filtro de empresa para cada consulta (null = todas, solo administrador de la plataforma)
    const ag = (col) => (idAgencia ? ` AND ${col} = ${db.escape(idAgencia)}` : '');
    const { desde, hasta } = p;
    const rango = [desde, hasta];
    try {
        const con004 = await tiene004();
        const JOIN_RES = `FROM reserva r JOIN disponibilidad_experiencia d ON d.id_disponibilidad = r.id_disponibilidad JOIN experiencia e ON e.id_experiencia = d.id_experiencia`;

        // Reservas creadas en el período
        const [porEstado] = await db.query(
            `SELECT r.estado_reserva AS estado, COUNT(*) AS cantidad, SUM(r.cantidad_personas) AS personas, SUM(r.total) AS total
             ${JOIN_RES} WHERE DATE(r.fecha_reserva) BETWEEN ? AND ?${ag('e.id_agencia')} GROUP BY r.estado_reserva`, rango);
        const [porCanal] = await db.query(
            `SELECT r.canal, COUNT(*) AS cantidad, SUM(CASE WHEN r.estado_reserva NOT IN ('Cancelada', 'Vencida') THEN r.total ELSE 0 END) AS vendido
             ${JOIN_RES} WHERE DATE(r.fecha_reserva) BETWEEN ? AND ?${ag('e.id_agencia')} GROUP BY r.canal ORDER BY cantidad DESC`, rango);
        const activas = porEstado.filter((f) => !['Cancelada', 'Vencida'].includes(f.estado));
        const reservas = {
            total: porEstado.reduce((t, f) => t + num(f.cantidad), 0),
            por_estado: porEstado.map((f) => ({ estado: f.estado, cantidad: num(f.cantidad), personas: num(f.personas), total: pesos(f.total) })),
            por_canal: porCanal.map((f) => ({ canal: f.canal, cantidad: num(f.cantidad), vendido: pesos(f.vendido) })),
            vendido: pesos(activas.reduce((t, f) => t + num(f.total), 0)),
            personas: activas.reduce((t, f) => t + num(f.personas), 0),
            canceladas: num(porEstado.find((f) => f.estado === 'Cancelada')?.cantidad),
            vencidas: num(porEstado.find((f) => f.estado === 'Vencida')?.cantidad)
        };

        // Pagos registrados en el período (de reservas y de servicios)
        const AG_PAGO = 'COALESCE(ev.id_agencia, sv.id_agencia)';
        const JOIN_PAGO = `FROM pago p
            LEFT JOIN reserva rv ON rv.id_reserva = p.id_reserva
            LEFT JOIN disponibilidad_experiencia dv ON dv.id_disponibilidad = rv.id_disponibilidad
            LEFT JOIN experiencia ev ON ev.id_experiencia = dv.id_experiencia
            LEFT JOIN servicio sv ON sv.id_servicio = p.id_servicio`;
        const [pagosMetodo] = await db.query(
            `SELECT p.metodo_pago AS metodo, p.estado_pago AS estado, COUNT(*) AS cantidad, SUM(p.monto_pago) AS monto,
                    SUM(p.id_reserva IS NOT NULL) AS de_reservas
             ${JOIN_PAGO} WHERE p.fecha_pago BETWEEN ? AND ?${ag(AG_PAGO)} GROUP BY p.metodo_pago, p.estado_pago`, rango);
        const vigentes = pagosMetodo.filter((f) => f.estado === 'Vigente');
        const recaudado = vigentes.reduce((t, f) => t + aCentavos(num(f.monto)), 0);
        const pagos = {
            cantidad: vigentes.reduce((t, f) => t + num(f.cantidad), 0),
            recaudado: dePesos(recaudado),
            por_metodo: vigentes.map((f) => ({ metodo: f.metodo || 'Sin método', cantidad: num(f.cantidad), monto: pesos(f.monto) })),
            anulados: { cantidad: pagosMetodo.filter((f) => f.estado === 'Anulado').reduce((t, f) => t + num(f.cantidad), 0),
                monto: pesos(pagosMetodo.filter((f) => f.estado === 'Anulado').reduce((t, f) => t + num(f.monto), 0)) }
        };

        // Devoluciones (004): procesadas en el período y pendientes
        let devoluciones = null;
        if (con004) {
            const [dev] = await db.query(
                `SELECT dv.estado, COUNT(*) AS cantidad, SUM(dv.monto) AS monto
                 FROM devolucion dv JOIN reserva r ON r.id_reserva = dv.id_reserva
                 JOIN disponibilidad_experiencia d ON d.id_disponibilidad = r.id_disponibilidad JOIN experiencia e ON e.id_experiencia = d.id_experiencia
                 WHERE DATE(COALESCE(dv.procesado_en, dv.resuelto_en, dv.solicitado_en)) BETWEEN ? AND ?${ag('e.id_agencia')} GROUP BY dv.estado`, rango);
            const procesadas = dev.find((f) => f.estado === 'Procesada');
            devoluciones = {
                por_estado: dev.map((f) => ({ estado: f.estado, cantidad: num(f.cantidad), monto: pesos(f.monto) })),
                procesado: pesos(procesadas?.monto),
                pendientes: dev.filter((f) => ['Solicitada', 'Aprobada'].includes(f.estado)).reduce((t, f) => t + num(f.cantidad), 0)
            };
        }
        const neto = dePesos(recaudado - aCentavos(devoluciones ? devoluciones.procesado : 0));

        // Servicios de transporte con fecha en el período
        const [srv] = await db.query(
            `SELECT s.estado_servicio AS estado, COUNT(*) AS cantidad, SUM(s.valor_total) AS valor
             FROM servicio s WHERE s.fecha_servicio BETWEEN ? AND ?${ag('s.id_agencia')} GROUP BY s.estado_servicio`, rango);
        const [[sinAsignar]] = await db.query(
            `SELECT COUNT(*) AS n FROM servicio s
             WHERE s.fecha_servicio BETWEEN ? AND ? AND s.estado_servicio NOT IN ('Realizado', 'Cancelado')${ag('s.id_agencia')}
               AND NOT EXISTS (SELECT 1 FROM asignacion_servicio a WHERE a.id_servicio = s.id_servicio${con004 ? " AND a.estado_asignacion IN ('Asignada','Confirmada','En curso','Con novedad')" : ''})`, rango);
        const servicios = {
            total: srv.reduce((t, f) => t + num(f.cantidad), 0),
            por_estado: srv.map((f) => ({ estado: f.estado || 'Sin estado', cantidad: num(f.cantidad), valor: pesos(f.valor) })),
            sin_asignar: num(sinAsignar.n)
        };

        // Ocupación de horarios con fecha en el período
        const [ocu] = await db.query(
            `SELECT e.id_experiencia, e.nombre_experiencia, COUNT(*) AS horarios, SUM(d.cupos_totales) AS cupos, SUM(d.cupos_reservados) AS reservados
             FROM disponibilidad_experiencia d JOIN experiencia e ON e.id_experiencia = d.id_experiencia
             WHERE d.fecha BETWEEN ? AND ? AND d.estado_disponibilidad = 'Activa'${ag('e.id_agencia')}
             GROUP BY e.id_experiencia, e.nombre_experiencia ORDER BY reservados DESC`, rango);
        const cupos = ocu.reduce((t, f) => t + num(f.cupos), 0);
        const reservados = ocu.reduce((t, f) => t + num(f.reservados), 0);
        const ocupacion = {
            horarios: ocu.reduce((t, f) => t + num(f.horarios), 0), cupos, reservados,
            porcentaje: cupos ? Math.round((reservados / cupos) * 1000) / 10 : null,
            por_experiencia: ocu.map((f) => ({ id_experiencia: f.id_experiencia, experiencia: f.nombre_experiencia, horarios: num(f.horarios), cupos: num(f.cupos), reservados: num(f.reservados),
                porcentaje: num(f.cupos) ? Math.round((num(f.reservados) / num(f.cupos)) * 1000) / 10 : null }))
        };

        // Flota: recursos actuales y asignaciones de servicios del período
        const [[veh]] = await db.query(`SELECT COUNT(*) AS total, SUM(estado_vehiculo = 'Activo') AS activos FROM vehiculo WHERE 1 = 1${ag('id_agencia')}`);
        const [[cond]] = await db.query(`SELECT COUNT(*) AS total, SUM(estado_conductor = 'Activo') AS activos, SUM(estado_conductor = 'Activo' AND fecha_vencimiento_licencia < CURDATE() + INTERVAL 30 DAY) AS licencias_por_vencer FROM conductor WHERE 1 = 1${ag('id_agencia')}`);
        let asignaciones = null;
        if (con004) {
            const [asg] = await db.query(
                `SELECT a.estado_asignacion AS estado, COUNT(*) AS cantidad FROM asignacion_servicio a JOIN servicio s ON s.id_servicio = a.id_servicio
                 WHERE s.fecha_servicio BETWEEN ? AND ?${ag('s.id_agencia')} GROUP BY a.estado_asignacion`, rango);
            const [[nov]] = await db.query(
                `SELECT COUNT(*) AS total, SUM(n.atendida_en IS NULL) AS sin_atender FROM novedad_asignacion n
                 JOIN asignacion_servicio a ON a.id_asignacion = n.id_asignacion JOIN servicio s ON s.id_servicio = a.id_servicio
                 WHERE DATE(n.fecha) BETWEEN ? AND ?${ag('s.id_agencia')}`, rango);
            asignaciones = { por_estado: asg.map((f) => ({ estado: f.estado, cantidad: num(f.cantidad) })), novedades: num(nov.total), novedades_sin_atender: num(nov.sin_atender) };
        }
        const flota = { vehiculos: num(veh.total), vehiculos_activos: num(veh.activos), conductores: num(cond.total), conductores_activos: num(cond.activos),
            licencias_por_vencer_30_dias: num(cond.licencias_por_vencer), asignaciones };

        return res.status(200).json({
            periodo: { desde, hasta }, id_agencia: idAgencia,
            reservas, ingresos: { vendido: reservas.vendido, recaudado: pagos.recaudado, devuelto: devoluciones ? devoluciones.procesado : null, neto_recibido: neto },
            pagos, devoluciones, servicios, ocupacion, flota,
            notas: [
                'Reservas: creadas en el período. Vendido: total de las reservas no canceladas ni vencidas.',
                'Pagos: registrados por la empresa con fecha en el período (la plataforma no procesa pagos).',
                'Ocupación: horarios activos con fecha en el período.'
            ]
        });
    } catch (error) {
        console.error('reportes.resumen:', error.message);
        return res.status(500).json({ mensaje: 'Error al generar el reporte' });
    }
}

// ----- Notificaciones del usuario autenticado -----
// GET /api/notificaciones?no_leidas=1
async function misNotificaciones(req, res) {
    try {
        const soloNoLeidas = req.query.no_leidas === '1';
        const [filas] = await db.query(
            `SELECT id_notificacion, tipo, titulo, mensaje, entidad, id_entidad, creada_en, leida_en, envio_correo
             FROM notificacion WHERE id_usuario = ?${soloNoLeidas ? ' AND leida_en IS NULL' : ''} ORDER BY id_notificacion DESC LIMIT 50`, [req.usuario.id_usuario]);
        const [[{ n }]] = await db.query('SELECT COUNT(*) AS n FROM notificacion WHERE id_usuario = ? AND leida_en IS NULL', [req.usuario.id_usuario]);
        return res.status(200).json({ no_leidas: num(n), notificaciones: filas });
    } catch (error) {
        console.error('misNotificaciones:', error.message);
        return res.status(500).json({ mensaje: 'Error al consultar las notificaciones' });
    }
}

// PATCH /api/notificaciones/:id/leida
async function marcarLeida(req, res) {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ mensaje: 'ID inválido' });
    try {
        const [r] = await db.query('UPDATE notificacion SET leida_en = COALESCE(leida_en, NOW()) WHERE id_notificacion = ? AND id_usuario = ?', [id, req.usuario.id_usuario]);
        if (r.affectedRows === 0) return res.status(404).json({ mensaje: 'Notificación no encontrada' });
        return res.status(200).json({ mensaje: 'Notificación leída' });
    } catch (error) {
        console.error('marcarLeida:', error.message);
        return res.status(500).json({ mensaje: 'Error al actualizar la notificación' });
    }
}

// PATCH /api/notificaciones/leidas
async function marcarTodas(req, res) {
    try {
        const [r] = await db.query('UPDATE notificacion SET leida_en = NOW() WHERE id_usuario = ? AND leida_en IS NULL', [req.usuario.id_usuario]);
        return res.status(200).json({ mensaje: 'Notificaciones marcadas como leídas', actualizadas: r.affectedRows });
    } catch (error) {
        console.error('marcarTodas:', error.message);
        return res.status(500).json({ mensaje: 'Error al actualizar las notificaciones' });
    }
}

module.exports = { resumen, misNotificaciones, marcarLeida, marcarTodas };
