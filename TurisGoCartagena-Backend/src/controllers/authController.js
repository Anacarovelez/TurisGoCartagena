const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const pool = require('../config/db');
const {
    JWT_SECRET,
    JWT_EXPIRES_IN,
    JWT_ALGORITHM,
    JWT_ISSUER,
    BCRYPT_ROUNDS
} = require('../config/auth');
const {
    normalizarEmail,
    validarEmail,
    validarPassword,
    validarTextoObligatorio,
    normalizarTextoOpcional
} = require('../utils/validacionesAuth');
const { tiene004 } = require('../utils/esquema');
const { registrarAutorizacion } = require('../utils/privacidad');
const { registrarEvento } = require('../utils/auditoria');

// Hash ficticio para comparar cuando el correo no existe.
// Así el login tarda lo mismo exista o no el usuario, y no se puede
// averiguar qué correos están registrados midiendo el tiempo de respuesta.
const HASH_FICTICIO = bcrypt.hashSync('turisgo-hash-ficticio', BCRYPT_ROUNDS);

// Consulta del usuario sin password_hash, con el nombre de su agencia
const consultaUsuarioPublico = `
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

function generarToken(usuario) {
    return jwt.sign(
        {
            rol: usuario.rol,
            rol_empresa: usuario.rol_empresa ?? null,
            id_agencia: usuario.id_agencia ?? null,
            id_cliente: usuario.id_cliente ?? null
        },
        JWT_SECRET,
        {
            subject: String(usuario.id_usuario),
            expiresIn: JWT_EXPIRES_IN,
            algorithm: JWT_ALGORITHM,
            issuer: JWT_ISSUER
        }
    );
}

// Datos del usuario que se pueden devolver al frontend
function usuarioPublico(usuario) {
    return {
        id_usuario: usuario.id_usuario,
        nombre: usuario.nombre,
        email: usuario.email,
        rol: usuario.rol,
        rol_empresa: usuario.rol_empresa ?? null,
        id_cliente: usuario.id_cliente ?? null,
        id_agencia: usuario.id_agencia ?? null
    };
}

// POST /api/auth/registro
// Registro público: SIEMPRE crea un turista (el rol enviado se ignora).
// En una transacción crea el registro en `cliente` y el `usuario` enlazado.
async function registro(req, res) {
    const datos = req.body || {};

    const email = normalizarEmail(datos.email);
    const errores = [
        validarTextoObligatorio(datos.nombres, 'nombres', 100),
        validarTextoObligatorio(datos.apellidos, 'apellidos', 100),
        validarEmail(email),
        validarPassword(datos.password)
    ].filter(Boolean);

    const telefono = normalizarTextoOpcional(datos.telefono, 30);
    const tipoDocumento = normalizarTextoOpcional(datos.tipo_documento, 20);
    const numeroDocumento = normalizarTextoOpcional(datos.numero_documento, 50);
    const nacionalidad = normalizarTextoOpcional(datos.nacionalidad, 50);

    if (
        telefono === undefined ||
        tipoDocumento === undefined ||
        numeroDocumento === undefined ||
        nacionalidad === undefined
    ) {
        errores.push('Teléfono, tipo de documento, número de documento o nacionalidad no son válidos');
    }

    // Con la 004: autorización de tratamiento de datos y aceptación de términos (obligatorias)
    // y comunicaciones (opcional). Se registran con la versión del texto y la fecha.
    const con004 = await tiene004();
    if (con004) {
        if (datos.acepta_tratamiento_datos !== true) errores.push('Debes autorizar el tratamiento de tus datos personales para crear la cuenta');
        if (datos.acepta_terminos !== true) errores.push('Debes aceptar los términos de uso para crear la cuenta');
    }

    if (errores.length > 0) {
        return res.status(400).json({
            mensaje: 'Datos de registro inválidos',
            errores
        });
    }

    const nombres = datos.nombres.trim();
    const apellidos = datos.apellidos.trim();

    let conexion;

    try {
        // El hash se calcula antes de abrir la transacción para no
        // mantener la conexión ocupada mientras bcrypt trabaja
        const passwordHash = await bcrypt.hash(datos.password, BCRYPT_ROUNDS);

        conexion = await pool.getConnection();
        await conexion.beginTransaction();

        const [existentes] = await conexion.query(
            'SELECT id_usuario FROM usuario WHERE email = ?',
            [email]
        );

        if (existentes.length > 0) {
            await conexion.rollback();
            return res.status(409).json({
                mensaje: 'Ya existe una cuenta registrada con ese correo'
            });
        }

        const [resultadoCliente] = await conexion.query(
            `INSERT INTO cliente (
                tipo_documento,
                numero_documento,
                nombres,
                apellidos,
                telefono,
                email,
                nacionalidad,
                observaciones
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                tipoDocumento,
                numeroDocumento,
                nombres,
                apellidos,
                telefono,
                email,
                nacionalidad,
                'Registrado desde la plataforma web'
            ]
        );

        const idCliente = resultadoCliente.insertId;

        const [resultadoUsuario] = await conexion.query(
            `INSERT INTO usuario (
                nombre,
                email,
                password_hash,
                rol,
                id_cliente
            ) VALUES (?, ?, ?, 'turista', ?)`,
            [
                `${nombres} ${apellidos}`.slice(0, 100),
                email,
                passwordHash,
                idCliente
            ]
        );

        if (con004) {
            const titular = { idUsuario: resultadoUsuario.insertId, idCliente, canal: 'web' };
            await registrarAutorizacion(conexion, { ...titular, tipo: 'tratamiento_datos', aceptada: true });
            await registrarAutorizacion(conexion, { ...titular, tipo: 'terminos_uso', aceptada: true });
            await registrarAutorizacion(conexion, { ...titular, tipo: 'comunicaciones', aceptada: datos.acepta_comunicaciones === true });
            await registrarEvento(conexion, { idUsuario: resultadoUsuario.insertId, entidad: 'usuario', idEntidad: resultadoUsuario.insertId, accion: 'registro_turista',
                despues: { rol: 'turista', comunicaciones: datos.acepta_comunicaciones === true } });
        }

        await conexion.commit();

        const usuario = {
            id_usuario: resultadoUsuario.insertId,
            nombre: `${nombres} ${apellidos}`.slice(0, 100),
            email,
            rol: 'turista',
            id_cliente: idCliente,
            id_agencia: null
        };

        // Se devuelve el token para que quede con la sesión iniciada
        return res.status(201).json({
            mensaje: 'Cuenta creada correctamente',
            token: generarToken(usuario),
            usuario: usuarioPublico(usuario)
        });
    } catch (error) {
        if (conexion) {
            await conexion.rollback().catch(() => {});
        }

        console.error('Error en el registro:', error.message);

        // Dos registros simultáneos con el mismo correo
        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({
                mensaje: 'Ya existe una cuenta registrada con ese correo'
            });
        }

        return res.status(500).json({
            mensaje: 'Error al registrar la cuenta'
        });
    } finally {
        if (conexion) conexion.release();
    }
}

// POST /api/auth/login
async function login(req, res) {
    const datos = req.body || {};
    const email = normalizarEmail(datos.email);
    const password = datos.password;

    if (!email || typeof password !== 'string' || password.length === 0) {
        return res.status(400).json({
            mensaje: 'El correo y la contraseña son obligatorios'
        });
    }

    try {
        const [usuarios] = await pool.query(
            `SELECT
                u.id_usuario,
                u.nombre,
                u.email,
                u.password_hash,
                u.rol,
                u.rol_empresa,
                u.id_cliente,
                u.id_agencia,
                u.estado_usuario,
                a.estado_agencia
             FROM usuario u
             LEFT JOIN agencia a ON a.id_agencia = u.id_agencia
             WHERE u.email = ?`,
            [email]
        );

        const usuario = usuarios[0];

        // Siempre se ejecuta bcrypt.compare, exista o no el usuario
        const passwordCorrecta = await bcrypt.compare(
            password,
            usuario ? usuario.password_hash : HASH_FICTICIO
        );

        // Mismo mensaje para correo inexistente y contraseña incorrecta
        if (!usuario || !passwordCorrecta) {
            return res.status(401).json({
                mensaje: 'Credenciales inválidas'
            });
        }

        if (usuario.estado_usuario !== 'Activo') {
            return res.status(403).json({
                mensaje: 'La cuenta está inactiva. Contacta al administrador'
            });
        }

        if (usuario.rol === 'empresa' && usuario.estado_agencia !== 'Activa') {
            return res.status(403).json({
                mensaje: 'La empresa está inactiva. Contacta al administrador de TurisGo'
            });
        }

        await pool.query(
            'UPDATE usuario SET ultimo_acceso = CURRENT_TIMESTAMP WHERE id_usuario = ?',
            [usuario.id_usuario]
        );

        return res.status(200).json({
            mensaje: 'Inicio de sesión exitoso',
            token: generarToken(usuario),
            usuario: usuarioPublico(usuario)
        });
    } catch (error) {
        console.error('Error en el login:', error.message);

        return res.status(500).json({
            mensaje: 'Error al iniciar sesión'
        });
    }
}

// GET /api/auth/perfil  (requiere token)
// Consulta los datos actuales en la base de datos, no solo los del token
async function perfil(req, res) {
    try {
        const [usuarios] = await pool.query(
            `${consultaUsuarioPublico} WHERE u.id_usuario = ?`,
            [req.usuario.id_usuario]
        );

        const usuario = usuarios[0];

        if (!usuario || usuario.estado_usuario !== 'Activo') {
            return res.status(401).json({
                mensaje: 'La cuenta no existe o está inactiva'
            });
        }

        return res.status(200).json(usuario);
    } catch (error) {
        console.error('Error al consultar perfil:', error.message);

        return res.status(500).json({
            mensaje: 'Error al consultar el perfil'
        });
    }
}

module.exports = {
    registro,
    login,
    perfil
};
