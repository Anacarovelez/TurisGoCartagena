// Notificaciones dentro de la aplicación (tabla notificacion, migración 004).
// El canal implementado es la propia aplicación. No hay proveedor de correo configurado:
// envio_correo queda 'No aplica' y nunca se marca 'Enviado' sin confirmación de un proveedor.
const { tiene004 } = require('./esquema');

async function notificar(conexion, destinatarios, { idAgencia = null, tipo, titulo, mensaje, entidad = null, idEntidad = null }) {
    if (!(await tiene004())) return 0;
    const ids = [...new Set((destinatarios || []).filter(Boolean))];
    for (const idUsuario of ids) {
        await conexion.query(
            `INSERT INTO notificacion (id_usuario, id_agencia, tipo, titulo, mensaje, entidad, id_entidad)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [idUsuario, idAgencia, tipo, titulo.slice(0, 150), mensaje.slice(0, 500), entidad, idEntidad]);
    }
    return ids.length;
}

// Cuentas activas de una empresa con ciertos roles (p. ej. coordinadores y administradores)
async function usuariosDeEmpresa(conexion, idAgencia, roles) {
    const [filas] = await conexion.query(
        `SELECT id_usuario FROM usuario WHERE rol = 'empresa' AND id_agencia = ? AND estado_usuario = 'Activo' AND rol_empresa IN (?)`,
        [idAgencia, roles]);
    return filas.map((f) => f.id_usuario);
}

// Cuenta del turista dueño de un cliente (si tiene cuenta)
async function usuarioDeCliente(conexion, idCliente) {
    const [[f]] = await conexion.query("SELECT id_usuario FROM usuario WHERE id_cliente = ? AND estado_usuario = 'Activo'", [idCliente]);
    return f ? f.id_usuario : null;
}

// Cuenta del conductor (usuario → empleado → conductor)
async function usuarioDeConductor(conexion, idConductor) {
    const [[f]] = await conexion.query(
        `SELECT u.id_usuario FROM empleado e JOIN usuario u ON u.id_usuario = e.id_usuario
         WHERE e.id_conductor = ? AND e.estado_empleado = 'Activo' AND u.estado_usuario = 'Activo'`, [idConductor]);
    return f ? f.id_usuario : null;
}

module.exports = { notificar, usuariosDeEmpresa, usuarioDeCliente, usuarioDeConductor };
