// COPIA de la fuente única del backend (TurisGoCartagena-Backend/src/utils/estados.js).
// La prueba estados-procesos.test.js del backend comprueba que ambas sean idénticas.

export const ESTADOS_SERVICIO = ['Programado', 'En curso', 'Realizado', 'Cancelado'];
export const ESTADOS_SERVICIO_CERRADOS = ['Realizado', 'Cancelado'];
export const ALIAS_SERVICIO = { Disponible: 'Programado', Activo: 'Programado' };
export const TRANSICIONES_SERVICIO = {
  Programado: ['En curso', 'Cancelado'],
  'En curso': ['Realizado', 'Cancelado'],
  Realizado: [],
  Cancelado: [],
};

export const ESTADOS_ASIGNACION = ['Asignada', 'Confirmada', 'Rechazada', 'En curso', 'Finalizada', 'Con novedad', 'Cancelada'];
export const ASIGNACION_ACTIVAS = ['Asignada', 'Confirmada', 'En curso', 'Con novedad'];
export const ACCIONES_ASIGNACION = {
  confirmar: { quien: 'conductor', desde: ['Asignada'], hacia: 'Confirmada' },
  rechazar: { quien: 'conductor', desde: ['Asignada'], hacia: 'Rechazada', motivo: true },
  iniciar: { quien: 'conductor', desde: ['Confirmada'], hacia: 'En curso' },
  finalizar: { quien: 'conductor', desde: ['En curso'], hacia: 'Finalizada' },
  novedad: { quien: 'conductor', desde: ['Confirmada', 'En curso'], hacia: 'Con novedad', motivo: true },
  resolver_novedad: { quien: 'coordinador', desde: ['Con novedad'], hacia: 'En curso', motivo: true },
  cancelar: { quien: 'coordinador', desde: ['Asignada', 'Confirmada', 'Con novedad'], hacia: 'Cancelada', motivo: true },
};

export const ESTADOS_RESERVA = ['Pendiente', 'Confirmada', 'Cancelada', 'Completada', 'Vencida'];
export const TRANSICIONES_RESERVA = {
  Pendiente: ['Confirmada', 'Cancelada'],
  Confirmada: ['Completada', 'Cancelada', 'Pendiente'],
  Cancelada: ['Pendiente', 'Confirmada'],
  Vencida: ['Pendiente', 'Confirmada'],
  Completada: [],
};

export const ESTADOS_DEVOLUCION = ['Solicitada', 'Aprobada', 'Procesada', 'Rechazada'];
export const ACCIONES_DEVOLUCION = {
  aprobar: { desde: ['Solicitada'], hacia: 'Aprobada' },
  rechazar: { desde: ['Solicitada', 'Aprobada'], hacia: 'Rechazada' },
  procesar: { desde: ['Aprobada'], hacia: 'Procesada' },
};

export const normalizarEstadoServicio = (estado) => ALIAS_SERVICIO[estado] || estado;
export const servicioCerrado = (estado) => ESTADOS_SERVICIO_CERRADOS.includes(normalizarEstadoServicio(estado));

// Texto de cada acción en la interfaz
export const TEXTO_ACCION = {
  confirmar: 'Confirmar', rechazar: 'Rechazar', iniciar: 'Iniciar', finalizar: 'Finalizar',
  novedad: 'Reportar novedad', resolver_novedad: 'Atender novedad', cancelar: 'Cancelar asignación',
};
