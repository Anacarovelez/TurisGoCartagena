const bcrypt = require('bcryptjs');
const pool = require('../config/db');
const { BCRYPT_ROUNDS } = require('../config/auth');
const {
    normalizarEmail,
    validarEmail,
    validarPassword,
    validarTextoObligatorio
} = require('../utils/validacionesAuth');
const { quedariaSinAdministrador, MENSAJE_ULTIMO_ADMIN } = require('../utils/empresa');

// Nunca se selecciona password_hash
const consultaUsuarios = `
    SELECT
        u.id_usuario,
        u.nombre,
        u.email,
        u.rol,
        u.rol_empresa,
        u.id_cliente,
        u.id_agencia,
        a.nombre_agencia,
        u.estado_usuario,
        u.fecha_creacion,
        u.ultimo_acceso
    FROM usuario u
    LEFT JOIN agencia a
        ON u.id_agencia = a.id_agencia
`;

const ROLES_EMPRESA = ['administrador', 'vendedor', 'coordinador', 'conductor'];

function esIdValido(id) {
    return Number.isInteger(id) && id > 0;
}

// GET /api/usuarios
async function obtenerUsuarios(req, res) {
    try {
        const [usuarios] = await pool.query(
            `${consultaUsuarios} ORDER BY u.id_usuario DESC`
        );

        return res.status(200).json({
            total: usuarios.length,
            usuarios
        });
    } catch (error) {
        console.error('Error al consultar usuarios:', error.message);

        return res.status(500).json({
            mensaje: 'Error al consultar los usuarios'
        });
    }
}

// GET /api/usuarios/:id
async function obtenerUsuarioPorId(req, res) {
    try {
        const id = Number(req.params.id);

        if (!esIdValido(id)) {
            return res.status(400).json({
                mensaje: 'El ID del usuario no es válido'
            });
        }

        const [usuarios] = await pool.query(
            `${consultaUsuarios} WHERE u.id_usuario = ?`,
            [id]
        );

        if (usuarios.length === 0) {
            return res.status(404).json({
                mensaje: 'Usuario no encontrado'
            });
        }

        return res.status(200).json(usuarios[0]);
    } catch (error) {
        console.error('Error al consultar usuario:', error.message);

        return res.status(500).json({
            mensaje: 'Error al consultar el usuario'
        });
    }
}

// POST /api/usuarios
// Crea cuentas de empresa o de administrador.
// Los turistas se registran por /api/auth/registro (que crea su cliente).
async function crearUsuario(req, res) {
    const datos = req.body || {};
    const email = normalizarEmail(datos.email);
    const rol = datos.rol;

    const errores = [
        validarTextoObligatorio(datos.nombre, 'nombre', 100),
        validarEmail(email),
        validarPassword(datos.password)
    ].filter(Boolean);

    if (!['empresa', 'admin'].includes(rol)) {
        errores.push('El rol debe ser empresa o admin (los turistas usan /api/auth/registro)');
    }

    let idAgencia = null;
    let rolEmpresa = null;

    if (rol === 'empresa') {
        idAgencia = Number(datos.id_agencia);

        if (!esIdValido(idAgencia)) {
            errores.push('Para el rol empresa debes indicar un id_agencia válido');
        }

        // Rol dentro de la empresa; por defecto, administrador de la empresa
        rolEmpresa = datos.rol_empresa || 'administrador';
        if (!ROLES_EMPRESA.includes(rolEmpresa)) {
            errores.push(`El rol_empresa debe ser uno de: ${ROLES_EMPRESA.join(', ')}`);
        }
    }

    if (errores.length > 0) {
        return res.status(400).json({
            mensaje: 'Datos del usuario inválidos',
            errores
        });
    }

    try {
        const passwordHash = await bcrypt.hash(datos.password, BCRYPT_ROUNDS);

        const [resultado] = await pool.query(
            `INSERT INTO usuario (nombre, email, password_hash, rol, rol_empresa, id_agencia)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [datos.nombre.trim(), email, passwordHash, rol, rolEmpresa, idAgencia]
        );

        return res.status(201).json({
            mensaje: 'Usuario creado correctamente',
            id_usuario: resultado.insertId,
            rol,
            rol_empresa: rolEmpresa,
            id_agencia: idAgencia
        });
    } catch (error) {
        console.error('Error al crear usuario:', error.message);

        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({
                mensaje: 'Ya existe una cuenta registrada con ese correo'
            });
        }

        if (error.code === 'ER_NO_REFERENCED_ROW_2') {
            return res.status(400).json({
                mensaje: 'La agencia indicada no existe'
            });
        }

        return res.status(500).json({
            mensaje: 'Error al crear el usuario'
        });
    }
}

// PATCH /api/usuarios/:id/estado
// Activa o desactiva una cuenta sin borrarla
async function cambiarEstadoUsuario(req, res) {
    let conexion;
    try {
        const id = Number(req.params.id);
        const estado = req.body?.estado_usuario;

        if (!esIdValido(id)) {
            return res.status(400).json({
                mensaje: 'El ID del usuario no es válido'
            });
        }

        if (!['Activo', 'Inactivo'].includes(estado)) {
            return res.status(400).json({
                mensaje: 'estado_usuario debe ser Activo o Inactivo'
            });
        }

        // Evita que el admin se bloquee a sí mismo
        if (id === req.usuario.id_usuario && estado === 'Inactivo') {
            return res.status(409).json({
                mensaje: 'No puedes desactivar tu propia cuenta'
            });
        }

        conexion = await pool.getConnection();
        await conexion.beginTransaction();
        const [filas] = await conexion.query(
            'SELECT id_usuario, rol, rol_empresa, id_agencia, estado_usuario FROM usuario WHERE id_usuario = ? FOR UPDATE', [id]);
        if (filas.length === 0) {
            await conexion.rollback();
            return res.status(404).json({ mensaje: 'Usuario no encontrado' });
        }
        const u = filas[0];
        // La misma regla que en Equipo: la empresa conserva un administrador activo.
        // Para cerrar una empresa completa se desactiva la empresa, no su último administrador.
        if (estado === 'Inactivo' && u.rol === 'empresa' && u.rol_empresa === 'administrador' && u.estado_usuario === 'Activo' &&
            await quedariaSinAdministrador(conexion, u.id_agencia, u.id_usuario)) {
            await conexion.rollback();
            return res.status(409).json({ mensaje: `${MENSAJE_ULTIMO_ADMIN}. Para cerrar la empresa, desactiva la empresa` });
        }
        await conexion.query('UPDATE usuario SET estado_usuario = ? WHERE id_usuario = ?', [estado, id]);
        // Si es un empleado, su ficha sigue el estado del acceso
        await conexion.query('UPDATE empleado SET estado_empleado = ? WHERE id_usuario = ?', [estado, id]);
        await conexion.commit();

        return res.status(200).json({
            mensaje: `Usuario ${estado === 'Activo' ? 'activado' : 'desactivado'} correctamente`,
            id_usuario: id,
            estado_usuario: estado
        });
    } catch (error) {
        if (conexion) await conexion.rollback().catch(() => {});
        console.error('Error al cambiar estado de usuario:', error.message);

        return res.status(500).json({
            mensaje: 'Error al cambiar el estado del usuario'
        });
    } finally {
        if (conexion) conexion.release();
    }
}

module.exports = {
    obtenerUsuarios,
    obtenerUsuarioPorId,
    crearUsuario,
    cambiarEstadoUsuario
};
