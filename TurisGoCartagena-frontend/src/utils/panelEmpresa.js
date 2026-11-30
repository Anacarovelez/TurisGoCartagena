import { puede } from './permisos.js';

// Secciones del panel de empresa que ve cada rol, según los permisos del backend
// (src/config/permisos.js). No hay permisos nuevos: el catálogo se muestra a quien
// ve reservas (lo necesita para vender) o gestiona el catálogo.
export function seccionesPanel(usuario) {
  const reservas = puede(usuario, 'reservas.ver');
  return {
    reservas,
    catalogo: reservas || puede(usuario, 'catalogo.gestionar'),
    clientes: puede(usuario, 'clientes.ver'),
    flota: puede(usuario, 'flota.ver'),
    equipo: puede(usuario, 'empleados.ver'),
  };
}

// Consultas que hace el panel al cargar: solo las que el rol puede hacer.
// (Antes se pedía /api/reservas a todos y el 403 del conductor dejaba la página en error.)
export function consultasPanel(usuario) {
  const s = seccionesPanel(usuario);
  return [
    s.reservas && '/api/reservas',
    s.catalogo && '/api/tours/gestion',  // catálogo completo de la empresa (incluye inactivas)
    s.catalogo && '/api/disponibilidades',
    '/api/agencias',                       // agencia.ver: todos los roles de empresa
    s.clientes && '/api/clientes',
  ].filter(Boolean);
}
