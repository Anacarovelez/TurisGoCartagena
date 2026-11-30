const jwt = require('jsonwebtoken');
const db = require('../config/db');
const {
    JWT_SECRET,
    JWT_ALGORITHM,
    JWT_ISSUER
} = require('../config/auth');
const { tienePermiso } = require('../config/permisos');

// Verifica el token JWT (Authorization: Bearer <token>) y carga la sesión
// DESDE LA BASE DE DATOS: si la cuenta fue desactivada, o cambió su rol o su
// empresa, el cambio se aplica en la siguiente petición, sin esperar a que el
// token expire. Deja los datos del usuario en req.usuario.
async function verificarToken(req, res, next) {
    const cabecera = req.headers.authorization || '';
    const [tipo, token] = cabecera.split(' ');

    if (tipo !== 'Bearer' || !token) {
        return res.status(401).json({
            mensaje: 'Debes iniciar sesión para acceder a este recurso'
        });
    }

    let datos;
    try {
        datos = jwt.verify(token, JWT_SECRET, {
            algorithms: [JWT_ALGORITHM],
            issuer: JWT_ISSUER
        });
    } catch (error) {
        if (error.name === 'TokenExpiredError') {
            return res.status(401).json({
                mensaje: 'La sesión expiró, inicia sesión nuevamente'
            });
        }

        return res.status(401).json({
            mensaje: 'Token inválido'
        });
    }

    try {
        const [usuarios] = await db.query(
            `SELECT u.id_usuario, u.rol, u.rol_empresa, u.id_agencia, u.id_cliente, u.estado_usuario, a.estado_agencia
             FROM usuario u LEFT JOIN agencia a ON a.id_agencia = u.id_agencia
             WHERE u.id_usuario = ?`,
            [Number(datos.sub)]
        );
        const usuario = usuarios[0];

        if (!usuario || usuario.estado_usuario !== 'Activo') {
            return res.status(401).json({
                mensaje: 'La cuenta no existe o está inactiva'
            });
        }

        // Si el administrador de la plataforma desactivó la empresa, sus cuentas dejan de operar
        if (usuario.rol === 'empresa' && usuario.estado_agencia !== 'Activa') {
            return res.status(401).json({
                mensaje: 'La empresa está inactiva. Contacta al administrador de TurisGo'
            });
        }

        req.usuario = {
            id_usuario: usuario.id_usuario,
            rol: usuario.rol,
            rol_empresa: usuario.rol_empresa ?? null,
            id_agencia: usuario.id_agencia ?? null,
            id_cliente: usuario.id_cliente ?? null
        };

        return next();
    } catch (error) {
        console.error('Error al validar la sesión:', error.message);
        return res.status(500).json({
            mensaje: 'Error al validar la sesión'
        });
    }
}

// Autorización por rol de plataforma. Se usa después de verificarToken:
//   router.post('/', verificarToken, permitirRoles('admin', 'empresa'), crear)
function permitirRoles(...rolesPermitidos) {
    return (req, res, next) => {
        if (!req.usuario) {
            return res.status(401).json({
                mensaje: 'Debes iniciar sesión para acceder a este recurso'
            });
        }

        if (!rolesPermitidos.includes(req.usuario.rol)) {
            return res.status(403).json({
                mensaje: 'No tienes permisos para realizar esta acción'
            });
        }

        return next();
    };
}

// Autorización por permiso (matriz de src/config/permisos.js):
//   - admin de plataforma: siempre
//   - empresa: según su rol_empresa
//   - turista: solo si la ruta lo admite ({ turista: true })
//   router.get('/', verificarToken, autorizar('reservas.ver', { turista: true }), listar)
function autorizar(permiso, { turista = false } = {}) {
    return (req, res, next) => {
        if (!req.usuario) {
            return res.status(401).json({
                mensaje: 'Debes iniciar sesión para acceder a este recurso'
            });
        }

        const permitido = req.usuario.rol === 'turista'
            ? turista
            : tienePermiso(req.usuario, permiso);

        if (!permitido) {
            return res.status(403).json({
                mensaje: 'No tienes permisos para realizar esta acción'
            });
        }

        return next();
    };
}

module.exports = {
    verificarToken,
    permitirRoles,
    autorizar
};
