// FUENTE ÚNICA de los estados y sus transiciones (servicios, asignaciones, reservas, devoluciones).
// El frontend tiene una copia en src/utils/estados.js; la prueba estados-procesos.test.js
// comprueba que ambas sean idénticas.

const ESTADOS_SERVICIO = ['Programado', 'En curso', 'Realizado', 'Cancelado'];
const ESTADOS_SERVICIO_CERRADOS = ['Realizado', 'Cancelado'];
// Valores heredados de datos anteriores a la 004: se consideran "Programado"
const ALIAS_SERVICIO = { Disponible: 'Programado', Activo: 'Programado' };
const TRANSICIONES_SERVICIO = {
    Programado: ['En curso', 'Cancelado'],
    'En curso': ['Realizado', 'Cancelado'],
    Realizado: [],
    Cancelado: []
};

const ESTADOS_ASIGNACION = ['Asignada', 'Confirmada', 'Rechazada', 'En curso', 'Finalizada', 'Con novedad', 'Cancelada'];
// Asignaciones que ocupan el vehículo y el conductor
const ASIGNACION_ACTIVAS = ['Asignada', 'Confirmada', 'En curso', 'Con novedad'];
// Acciones sobre una asignación: quién puede ejecutarlas, desde qué estado y a cuál pasa
const ACCIONES_ASIGNACION = {
    confirmar:        { quien: 'conductor',   desde: ['Asignada'],                             hacia: 'Confirmada' },
    rechazar:         { quien: 'conductor',   desde: ['Asignada'],                             hacia: 'Rechazada', motivo: true },
    iniciar:          { quien: 'conductor',   desde: ['Confirmada'],                           hacia: 'En curso' },
    finalizar:        { quien: 'conductor',   desde: ['En curso'],                             hacia: 'Finalizada' },
    novedad:          { quien: 'conductor',   desde: ['Confirmada', 'En curso'],               hacia: 'Con novedad', motivo: true },
    resolver_novedad: { quien: 'coordinador', desde: ['Con novedad'],                          hacia: 'En curso', motivo: true },
    cancelar:         { quien: 'coordinador', desde: ['Asignada', 'Confirmada', 'Con novedad'], hacia: 'Cancelada', motivo: true }
};

const ESTADOS_RESERVA = ['Pendiente', 'Confirmada', 'Cancelada', 'Completada', 'Vencida'];
const TRANSICIONES_RESERVA = {
    Pendiente: ['Confirmada', 'Cancelada'],          // 'Vencida' solo la aplica el proceso automático
    Confirmada: ['Completada', 'Cancelada', 'Pendiente'],
    Cancelada: ['Pendiente', 'Confirmada'],          // reactivar (requiere cupos)
    Vencida: ['Pendiente', 'Confirmada'],            // reactivar (requiere cupos)
    Completada: []
};

const ESTADOS_DEVOLUCION = ['Solicitada', 'Aprobada', 'Procesada', 'Rechazada'];
const ACCIONES_DEVOLUCION = {
    aprobar:  { desde: ['Solicitada'], hacia: 'Aprobada' },
    rechazar: { desde: ['Solicitada', 'Aprobada'], hacia: 'Rechazada' },
    procesar: { desde: ['Aprobada'], hacia: 'Procesada' }
};

const normalizarEstadoServicio = (estado) => ALIAS_SERVICIO[estado] || estado;
const servicioCerrado = (estado) => ESTADOS_SERVICIO_CERRADOS.includes(normalizarEstadoServicio(estado));

module.exports = {
    ESTADOS_SERVICIO, ESTADOS_SERVICIO_CERRADOS, ALIAS_SERVICIO, TRANSICIONES_SERVICIO,
    ESTADOS_ASIGNACION, ASIGNACION_ACTIVAS, ACCIONES_ASIGNACION,
    ESTADOS_RESERVA, TRANSICIONES_RESERVA,
    ESTADOS_DEVOLUCION, ACCIONES_DEVOLUCION,
    normalizarEstadoServicio, servicioCerrado
};
