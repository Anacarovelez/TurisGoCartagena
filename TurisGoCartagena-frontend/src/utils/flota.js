import { fechaLocalHoy } from './formato';
import { servicioCerrado } from './estados';

// Un servicio es "próximo" si no está Realizado ni Cancelado y su fecha es hoy o posterior.
// Es el criterio de la tabla "Próximos servicios" y del contador de la pestaña Asignaciones;
// el resto va al historial (solo consulta).

export function servicioProximo(servicio) {
  return !servicioCerrado(servicio.estado_servicio) &&
    (!servicio.fecha_servicio || String(servicio.fecha_servicio).slice(0, 10) >= fechaLocalHoy());
}
