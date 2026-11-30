// Conductor del usuario autenticado, resuelto SIEMPRE en el servidor:
// usuario (token) → empleado activo de su empresa → conductor de la misma empresa.
// Nunca se confía en un id_conductor enviado por el cliente.
async function conductorDelUsuario(conexion, req) {
    if (req.usuario?.rol !== 'empresa' || req.usuario.rol_empresa !== 'conductor') return null;
    const [[f]] = await conexion.query(
        `SELECT e.id_conductor FROM empleado e
         JOIN conductor c ON c.id_conductor = e.id_conductor AND c.id_agencia = e.id_agencia
         WHERE e.id_usuario = ? AND e.id_agencia = ? AND e.estado_empleado = 'Activo'`,
        [req.usuario.id_usuario, req.usuario.id_agencia]);
    return f ? f.id_conductor : null;
}

const esConductor = (req) => req.usuario?.rol === 'empresa' && req.usuario.rol_empresa === 'conductor';

module.exports = { conductorDelUsuario, esConductor };
