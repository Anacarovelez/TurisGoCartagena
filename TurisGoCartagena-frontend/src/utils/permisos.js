// Copia de la matriz de permisos del backend (src/config/permisos.js).
// Aquí solo sirve para mostrar u ocultar acciones: el backend vuelve a verificar
// cada permiso en cada petición.
const PERMISOS_POR_ROL_EMPRESA = {
  administrador: ['*'],
  vendedor: ['reservas.ver', 'reservas.crear', 'reservas.gestionar', 'clientes.ver', 'clientes.gestionar',
    'pagos.ver', 'pagos.registrar', 'servicios.ver', 'flota.ver', 'agencia.ver'],
  coordinador: ['catalogo.gestionar', 'reservas.ver', 'reservas.gestionar', 'clientes.ver', 'servicios.ver',
    'servicios.gestionar', 'flota.ver', 'flota.gestionar', 'asignaciones.ver', 'asignaciones.gestionar',
    'pagos.ver', 'empleados.ver', 'agencia.ver', 'reportes.ver'],
  conductor: ['servicios.ver', 'asignaciones.ver', 'flota.ver', 'agencia.ver'],
};

export function puede(usuario, permiso) {
  if (!usuario) return false;
  if (usuario.rol === 'admin') return true;
  if (usuario.rol !== 'empresa') return false;
  const permisos = PERMISOS_POR_ROL_EMPRESA[usuario.rol_empresa] || [];
  return permisos.includes('*') || permisos.includes(permiso);
}

// Qué puede hacer cada rol (resumen para quien asigna roles)
export const DESCRIPCION_ROL = {
  administrador: 'Todo en la empresa: equipo, pagos (incluso anularlos), catálogo y reservas.',
  vendedor: 'Reservas internas, clientes y registro de pagos.',
  coordinador: 'Catálogo y horarios, transporte, flota y asignaciones. Consulta reservas y equipo.',
  conductor: 'Ve solo sus propias asignaciones: las confirma o rechaza, las inicia, las finaliza y reporta novedades.',
};

export const ROLES_EMPRESA = ['administrador', 'coordinador', 'vendedor', 'conductor'];
export const ROL_POR_CARGO = { Administrador: 'administrador', Vendedor: 'vendedor', Coordinador: 'coordinador', Conductor: 'conductor' };

// Política de contraseñas del backend (validacionesAuth.js), para avisar antes de enviar
export function errorPassword(password) {
  if (!password) return 'Escribe una contraseña';
  if (password.length < 8) return 'La contraseña debe tener al menos 8 caracteres';
  if (!/[A-Za-zÁÉÍÓÚáéíóúÑñ]/.test(password) || !/\d/.test(password)) return 'La contraseña debe contener al menos una letra y un número';
  return null;
}

// Datos del acceso de un empleado: correo, contraseña y rol
export function validarAcceso(a) {
  const errores = [];
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(a.email.trim())) errores.push('Escribe un correo válido para el acceso');
  const p = errorPassword(a.password);
  if (p) errores.push(p);
  if (!a.rol_empresa) errores.push('Elige el rol del empleado');
  return errores;
}

export const NOMBRE_ROL_EMPRESA = {
  administrador: 'Administrador',
  vendedor: 'Vendedor',
  coordinador: 'Coordinador',
  conductor: 'Conductor',
};
