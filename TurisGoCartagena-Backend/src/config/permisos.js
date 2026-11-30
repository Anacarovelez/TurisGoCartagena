// Permisos de cada rol dentro de una empresa (usuario.rol_empresa).
// El administrador de la plataforma (rol 'admin') tiene todos los permisos.
// Los turistas no usan esta matriz: sus rutas los admiten de forma explícita.
//
//   catalogo.gestionar      crear/editar/eliminar experiencias y disponibilidades
//   reservas.ver            ver las reservas de la empresa
//   reservas.crear          registrar reservas internas (WhatsApp, llamada, venta directa)
//   reservas.gestionar      confirmar, cambiar cantidad, cancelar
//   clientes.ver / clientes.gestionar
//   servicios.ver / servicios.gestionar       servicios de transporte
//   flota.ver / flota.gestionar               vehículos y conductores
//   asignaciones.ver / asignaciones.gestionar
//   pagos.ver / pagos.registrar / pagos.anular
//   empleados.ver / empleados.gestionar
//   agencia.ver / agencia.editar              datos de la propia empresa (incluye política de cancelación)
//   reportes.ver                              reportes de la empresa por período
// El conductor, además, opera SUS asignaciones (confirmar, rechazar, iniciar, finalizar,
// novedad): se verifica por pertenencia en asignacionesController, no por esta matriz.

const TODOS = '*';

const PERMISOS_POR_ROL_EMPRESA = {
    administrador: [TODOS],
    vendedor: [
        'reservas.ver', 'reservas.crear', 'reservas.gestionar',
        'clientes.ver', 'clientes.gestionar',
        'pagos.ver', 'pagos.registrar',
        'servicios.ver', 'flota.ver', 'agencia.ver'
    ],
    coordinador: [
        'catalogo.gestionar',
        'reservas.ver', 'reservas.gestionar',
        'clientes.ver',
        'servicios.ver', 'servicios.gestionar',
        'flota.ver', 'flota.gestionar',
        'asignaciones.ver', 'asignaciones.gestionar',
        'pagos.ver', 'empleados.ver', 'agencia.ver', 'reportes.ver'
    ],
    conductor: [
        'servicios.ver', 'asignaciones.ver', 'flota.ver', 'agencia.ver'
    ]
};

function tienePermiso(usuario, permiso) {
    if (!usuario) return false;
    if (usuario.rol === 'admin') return true;
    if (usuario.rol !== 'empresa') return false;
    const permisos = PERMISOS_POR_ROL_EMPRESA[usuario.rol_empresa] || [];
    return permisos.includes(TODOS) || permisos.includes(permiso);
}

module.exports = { PERMISOS_POR_ROL_EMPRESA, tienePermiso };
