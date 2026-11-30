// Reglas compartidas de la flota (vehículos, conductores, servicios y asignaciones).
//
// La tabla servicio no guarda duración. Para evitar cruces de horario se considera
// que dos servicios del mismo vehículo o conductor, el mismo día, chocan si empiezan
// con menos de VENTANA_CRUCE_MIN minutos de diferencia.
const VENTANA_CRUCE_MIN = 120;
const { ESTADOS_SERVICIO_CERRADOS, ASIGNACION_ACTIVAS } = require('./estados');
const { tiene004 } = require('./esquema');

// Con la 004, las asignaciones rechazadas, finalizadas o canceladas ya no ocupan el vehículo ni el conductor
const soloActivas = async () => ((await tiene004()) ? ` AND a.estado_asignacion IN (${ASIGNACION_ACTIVAS.map((e) => "'" + e + "'").join(', ')})` : '');

const formatoFecha = (v) => (v instanceof Date
    ? `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, '0')}-${String(v.getDate()).padStart(2, '0')}`
    : v);

const COLUMNAS_RECURSO = { vehiculo: 'id_vehiculo', conductor: 'id_conductor' };

// Asignaciones del recurso en servicios abiertos de hoy en adelante
// (los cerrados o pasados son historial y no se re-validan).
async function serviciosPendientes(conexion, recurso, id) {
    const columna = COLUMNAS_RECURSO[recurso];
    const activas = await soloActivas();
    const [filas] = await conexion.query(
        `SELECT a.id_asignacion, s.id_servicio, s.fecha_servicio, s.hora_servicio, s.cantidad_pasajeros
         FROM asignacion_servicio a
         JOIN servicio s ON s.id_servicio = a.id_servicio
         WHERE a.${columna} = ?
           AND (s.estado_servicio IS NULL OR s.estado_servicio NOT IN ('Realizado', 'Cancelado'))
           AND (s.fecha_servicio IS NULL OR s.fecha_servicio >= CURDATE())${activas}
         ORDER BY s.fecha_servicio, s.hora_servicio`,
        [id]);
    return filas.map((f) => ({ ...f, fecha_servicio: formatoFecha(f.fecha_servicio) }));
}

// ¿El vehículo o el conductor ya tienen otro servicio a menos de la ventana, ese día?
// Devuelve la primera asignación en conflicto o null.
async function choqueDeHorario(conexion, { idVehiculo, idConductor, fecha, hora, excluirServicio, revisarVehiculo = true, revisarConductor = true }) {
    if (!fecha || !hora || (!revisarVehiculo && !revisarConductor)) return null;
    const activas = await soloActivas();
    const [choques] = await conexion.query(
        `SELECT a.id_asignacion, a.id_servicio, s.hora_servicio,
                (a.id_vehiculo = ?) AS choca_vehiculo, (a.id_conductor = ?) AS choca_conductor
         FROM asignacion_servicio a
         JOIN servicio s ON s.id_servicio = a.id_servicio
         WHERE a.id_servicio <> ?
           AND s.fecha_servicio = ?
           AND ABS(TIME_TO_SEC(s.hora_servicio) - TIME_TO_SEC(?)) < ?
           AND (s.estado_servicio IS NULL OR s.estado_servicio <> 'Cancelado')${activas}
           AND ((? AND a.id_vehiculo = ?) OR (? AND a.id_conductor = ?))
         ORDER BY ABS(TIME_TO_SEC(s.hora_servicio) - TIME_TO_SEC(?))
         LIMIT 1`,
        [idVehiculo || 0, idConductor || 0, excluirServicio || 0, formatoFecha(fecha), hora, VENTANA_CRUCE_MIN * 60,
         revisarVehiculo ? 1 : 0, idVehiculo || 0, revisarConductor ? 1 : 0, idConductor || 0, hora]);
    return choques[0] || null;
}

function mensajeChoque(ch) {
    const quien = ch.choca_vehiculo ? 'El vehículo' : 'El conductor';
    return `${quien} ya tiene el servicio ${ch.id_servicio} a las ${String(ch.hora_servicio).slice(0, 5)}; ` +
        `entre servicios del mismo día debe haber al menos ${VENTANA_CRUCE_MIN / 60} horas`;
}

const listaServicios = (filas) => filas.map((f) => `#${f.id_servicio} (${f.fecha_servicio} ${String(f.hora_servicio || '').slice(0, 5)})`).join(', ');

module.exports = { VENTANA_CRUCE_MIN, ESTADOS_SERVICIO_CERRADOS, formatoFecha, serviciosPendientes, choqueDeHorario, mensajeChoque, listaServicios };
