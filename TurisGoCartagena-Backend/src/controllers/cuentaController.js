// Cuenta propia y privacidad (migración 004): perfil del turista, cambio y recuperación de
// contraseña, autorizaciones y solicitudes del titular.
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const db = require('../config/db');
const { BCRYPT_ROUNDS } = require('../config/auth');
const { normalizarEmail, validarEmail, validarPassword, validarTextoObligatorio, normalizarTextoOpcional } = require('../utils/validacionesAuth');
const { registrarEvento } = require('../utils/auditoria');
const { notificar } = require('../utils/notificaciones');
const { enviarCorreo } = require('../utils/correo');
const { TIPOS_SOLICITUD, ESTADOS_SOLICITUD, registrarAutorizacion, autorizacionesVigentes, VERSION_AVISO_PRIVACIDAD, VERSION_TERMINOS } = require('../utils/privacidad');

const MINUTOS_TOKEN = 30;
const MENSAJE_RECUPERAR = 'Si el correo corresponde a una cuenta activa, se generó un enlace de recuperación válido por 30 minutos. ' +
    'El envío por correo aún no está habilitado en esta instalación: solicita el enlace al administrador de la plataforma.';
const hashToken = (t) => crypto.createHash('sha256').update(t).digest('hex');
const texto = (v) => (typeof v === 'string' ? v.trim() : '');

// GET /api/mi-cuenta
async function verCuenta(req, res) {
    try {
        const [[u]] = await db.query(
            `SELECT u.id_usuario, u.nombre, u.email, u.rol, u.rol_empresa, u.id_agencia, u.fecha_creacion, u.ultimo_acceso,
                    c.id_cliente, c.nombres, c.apellidos, c.telefono, c.tipo_documento, c.numero_documento, c.nacionalidad
             FROM usuario u LEFT JOIN cliente c ON c.id_cliente = u.id_cliente WHERE u.id_usuario = ?`, [req.usuario.id_usuario]);
        const autorizaciones = await autorizacionesVigentes(db, req.usuario.id_usuario);
        return res.status(200).json({ ...u, autorizaciones, versiones: { aviso_privacidad: VERSION_AVISO_PRIVACIDAD, terminos: VERSION_TERMINOS } });
    } catch (error) {
        console.error('verCuenta:', error.message);
        return res.status(500).json({ mensaje: 'Error al consultar la cuenta' });
    }
}

// PUT /api/mi-cuenta   Turista: nombres, apellidos, teléfono, documento, nacionalidad. Otros: nombre.
// El correo no se cambia aquí (requiere verificación por correo, aún no habilitada).
async function actualizarCuenta(req, res) {
    const c = req.body || {};
    if (c.email !== undefined) return res.status(400).json({ mensaje: 'El correo no se cambia desde aquí. Presenta una solicitud de actualización de datos.' });
    const conexion = await db.getConnection();
    try {
        await conexion.beginTransaction();
        const [[antes]] = await conexion.query(
            `SELECT u.nombre, c.nombres, c.apellidos, c.telefono, c.tipo_documento, c.numero_documento, c.nacionalidad, u.id_cliente
             FROM usuario u LEFT JOIN cliente c ON c.id_cliente = u.id_cliente WHERE u.id_usuario = ? FOR UPDATE`, [req.usuario.id_usuario]);
        let despues;
        if (req.usuario.rol === 'turista' && antes.id_cliente) {
            const errores = [validarTextoObligatorio(c.nombres, 'nombres', 100), validarTextoObligatorio(c.apellidos, 'apellidos', 100)].filter(Boolean);
            const opcionales = { telefono: normalizarTextoOpcional(c.telefono, 30), tipo_documento: normalizarTextoOpcional(c.tipo_documento, 20),
                numero_documento: normalizarTextoOpcional(c.numero_documento, 50), nacionalidad: normalizarTextoOpcional(c.nacionalidad, 50) };
            if (Object.values(opcionales).some((v) => v === undefined)) errores.push('Teléfono, documento o nacionalidad no son válidos');
            if (errores.length) { await conexion.rollback(); return res.status(400).json({ mensaje: 'Datos inválidos', errores }); }
            despues = { nombres: c.nombres.trim(), apellidos: c.apellidos.trim(), ...opcionales };
            await conexion.query('UPDATE cliente SET nombres = ?, apellidos = ?, telefono = ?, tipo_documento = ?, numero_documento = ?, nacionalidad = ? WHERE id_cliente = ?',
                [despues.nombres, despues.apellidos, despues.telefono, despues.tipo_documento, despues.numero_documento, despues.nacionalidad, antes.id_cliente]);
            await conexion.query('UPDATE usuario SET nombre = ? WHERE id_usuario = ?', [`${despues.nombres} ${despues.apellidos}`.slice(0, 100), req.usuario.id_usuario]);
        } else {
            const error = validarTextoObligatorio(c.nombre, 'nombre', 100);
            if (error) { await conexion.rollback(); return res.status(400).json({ mensaje: error }); }
            despues = { nombre: c.nombre.trim() };
            await conexion.query('UPDATE usuario SET nombre = ? WHERE id_usuario = ?', [despues.nombre, req.usuario.id_usuario]);
        }
        await registrarEvento(conexion, { req, idAgencia: req.usuario.id_agencia || null, entidad: 'usuario', idEntidad: req.usuario.id_usuario, accion: 'actualizar_perfil', antes, despues });
        await conexion.commit();
        return res.status(200).json({ mensaje: 'Datos actualizados' });
    } catch (error) {
        await conexion.rollback().catch(() => {});
        console.error('actualizarCuenta:', error.message);
        return res.status(500).json({ mensaje: 'Error al actualizar la cuenta' });
    } finally {
        conexion.release();
    }
}

// PUT /api/auth/password  { actual, nueva }
async function cambiarPassword(req, res) {
    const { actual, nueva } = req.body || {};
    const error = validarPassword(nueva);
    if (typeof actual !== 'string' || !actual) return res.status(400).json({ mensaje: 'Escribe tu contraseña actual' });
    if (error) return res.status(400).json({ mensaje: error });
    if (actual === nueva) return res.status(400).json({ mensaje: 'La nueva contraseña debe ser distinta de la actual' });
    try {
        const [[u]] = await db.query('SELECT password_hash FROM usuario WHERE id_usuario = ?', [req.usuario.id_usuario]);
        if (!u || !(await bcrypt.compare(actual, u.password_hash))) return res.status(400).json({ mensaje: 'La contraseña actual no es correcta' });
        const hash = await bcrypt.hash(nueva, BCRYPT_ROUNDS);
        await db.query('UPDATE usuario SET password_hash = ? WHERE id_usuario = ?', [hash, req.usuario.id_usuario]);
        await db.query('UPDATE token_recuperacion SET usado_en = NOW() WHERE id_usuario = ? AND usado_en IS NULL', [req.usuario.id_usuario]);
        await registrarEvento(db, { req, idAgencia: req.usuario.id_agencia || null, entidad: 'usuario', idEntidad: req.usuario.id_usuario, accion: 'cambiar_password' });
        await notificar(db, [req.usuario.id_usuario], { tipo: 'seguridad', titulo: 'Contraseña cambiada', mensaje: 'Tu contraseña se cambió. Si no fuiste tú, comunícate con el administrador de la plataforma.' });
        return res.status(200).json({ mensaje: 'Contraseña actualizada' });
    } catch (e) {
        console.error('cambiarPassword:', e.message);
        return res.status(500).json({ mensaje: 'Error al cambiar la contraseña' });
    }
}

// Crea un token de recuperación. Devuelve el token en claro (solo para quien lo deba entregar).
async function crearToken(conexion, idUsuario) {
    const token = crypto.randomBytes(32).toString('base64url');
    await conexion.query('UPDATE token_recuperacion SET usado_en = NOW() WHERE id_usuario = ? AND usado_en IS NULL', [idUsuario]);
    await conexion.query('INSERT INTO token_recuperacion (id_usuario, token_hash, expira_en) VALUES (?, ?, NOW() + INTERVAL ? MINUTE)', [idUsuario, hashToken(token), MINUTOS_TOKEN]);
    return token;
}
const enlaceDe = (token) => `${(process.env.FRONTEND_URL || 'http://localhost:5173').replace(/\/$/, '')}/restablecer?token=${token}`;

// POST /api/auth/recuperar  { email }   Respuesta idéntica exista o no la cuenta.
async function recuperar(req, res) {
    const email = normalizarEmail(req.body?.email);
    if (validarEmail(email)) return res.status(400).json({ mensaje: 'Escribe un correo válido' });
    try {
        const [[u]] = await db.query("SELECT id_usuario FROM usuario WHERE email = ? AND estado_usuario = 'Activo'", [email]);
        if (u) {
            const token = await crearToken(db, u.id_usuario);
            const envio = await enviarCorreo({ para: email, asunto: 'Recupera tu contraseña de TurisGo', enlace: enlaceDe(token) });
            await registrarEvento(db, { idUsuario: null, entidad: 'usuario', idEntidad: u.id_usuario, accion: 'solicitar_recuperacion', despues: { correo_enviado: envio.enviado, motivo: envio.motivo || null } });
            // Solo en desarrollo y si se pide expresamente: el enlace se escribe en la consola del servidor
            if (process.env.NODE_ENV !== 'production' && process.env.RECUPERACION_ENLACE_EN_CONSOLA === '1' && !envio.enviado) {
                console.log(`[desarrollo] Enlace de recuperación para el usuario ${u.id_usuario}: ${enlaceDe(token)}`);
            }
        } else {
            await bcrypt.hash('equilibrar-tiempo', 4);   // tiempo de respuesta similar
        }
        return res.status(200).json({ mensaje: MENSAJE_RECUPERAR });
    } catch (e) {
        console.error('recuperar:', e.message);
        return res.status(500).json({ mensaje: 'Error al procesar la solicitud' });
    }
}

// POST /api/usuarios/:id/enlace-recuperacion   Administrador de la plataforma (soporte): genera un
// enlace temporal para entregarlo al titular por un canal verificado. No revela ni fija contraseñas.
async function enlaceRecuperacionAdmin(req, res) {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ mensaje: 'ID inválido' });
    try {
        const [[u]] = await db.query("SELECT id_usuario FROM usuario WHERE id_usuario = ? AND estado_usuario = 'Activo'", [id]);
        if (!u) return res.status(404).json({ mensaje: 'Usuario no encontrado o inactivo' });
        const token = await crearToken(db, id);
        await registrarEvento(db, { req, entidad: 'usuario', idEntidad: id, accion: 'generar_enlace_recuperacion' });
        return res.status(201).json({ mensaje: `Enlace generado. Vence en ${MINUTOS_TOKEN} minutos y sirve una sola vez. Entrégalo solo al titular.`, enlace: enlaceDe(token), minutos: MINUTOS_TOKEN });
    } catch (e) {
        console.error('enlaceRecuperacionAdmin:', e.message);
        return res.status(500).json({ mensaje: 'Error al generar el enlace' });
    }
}

// POST /api/auth/restablecer  { token, password }
async function restablecer(req, res) {
    const token = texto(req.body?.token);
    const error = validarPassword(req.body?.password);
    if (!token) return res.status(400).json({ mensaje: 'El enlace de recuperación no es válido' });
    if (error) return res.status(400).json({ mensaje: error });
    const conexion = await db.getConnection();
    try {
        await conexion.beginTransaction();
        const [[t]] = await conexion.query(
            `SELECT t.id_token, t.id_usuario FROM token_recuperacion t JOIN usuario u ON u.id_usuario = t.id_usuario
             WHERE t.token_hash = ? AND t.usado_en IS NULL AND t.expira_en > NOW() AND u.estado_usuario = 'Activo' FOR UPDATE`, [hashToken(token)]);
        if (!t) { await conexion.rollback(); return res.status(400).json({ mensaje: 'El enlace de recuperación no es válido o ya venció. Solicita uno nuevo.', motivo: 'TOKEN_INVALIDO' }); }
        const hash = await bcrypt.hash(req.body.password, BCRYPT_ROUNDS);
        await conexion.query('UPDATE usuario SET password_hash = ? WHERE id_usuario = ?', [hash, t.id_usuario]);
        await conexion.query('UPDATE token_recuperacion SET usado_en = NOW() WHERE id_usuario = ? AND usado_en IS NULL', [t.id_usuario]);
        await registrarEvento(conexion, { idUsuario: t.id_usuario, entidad: 'usuario', idEntidad: t.id_usuario, accion: 'restablecer_password' });
        await notificar(conexion, [t.id_usuario], { tipo: 'seguridad', titulo: 'Contraseña restablecida', mensaje: 'Tu contraseña se restableció con un enlace de recuperación.' });
        await conexion.commit();
        return res.status(200).json({ mensaje: 'Contraseña restablecida. Ya puedes iniciar sesión.' });
    } catch (e) {
        await conexion.rollback().catch(() => {});
        console.error('restablecer:', e.message);
        return res.status(500).json({ mensaje: 'Error al restablecer la contraseña' });
    } finally {
        conexion.release();
    }
}

// PUT /api/mi-cuenta/autorizaciones/comunicaciones  { aceptada }
// Tratamiento de datos y términos se revocan mediante una solicitud (revocación o supresión),
// porque sin ellos la cuenta no puede operar.
async function cambiarComunicaciones(req, res) {
    if (typeof req.body?.aceptada !== 'boolean') return res.status(400).json({ mensaje: 'aceptada debe ser verdadero o falso' });
    try {
        await registrarAutorizacion(db, { idUsuario: req.usuario.id_usuario, idCliente: req.usuario.id_cliente || null, tipo: 'comunicaciones', aceptada: req.body.aceptada });
        await registrarEvento(db, { req, entidad: 'usuario', idEntidad: req.usuario.id_usuario, accion: req.body.aceptada ? 'autorizar_comunicaciones' : 'revocar_comunicaciones' });
        return res.status(200).json({ mensaje: req.body.aceptada ? 'Autorizaste recibir comunicaciones' : 'Ya no recibirás comunicaciones comerciales', autorizaciones: await autorizacionesVigentes(db, req.usuario.id_usuario) });
    } catch (e) {
        console.error('cambiarComunicaciones:', e.message);
        return res.status(500).json({ mensaje: 'Error al registrar la autorización' });
    }
}

// POST /api/mi-cuenta/solicitudes  { tipo, descripcion }
async function crearSolicitud(req, res) {
    const tipo = req.body?.tipo;
    const descripcion = texto(req.body?.descripcion);
    if (!TIPOS_SOLICITUD.includes(tipo)) return res.status(400).json({ mensaje: `tipo debe ser uno de: ${TIPOS_SOLICITUD.join(', ')}` });
    if (descripcion.length < 10 || descripcion.length > 2000) return res.status(400).json({ mensaje: 'Describe tu solicitud (entre 10 y 2000 caracteres)' });
    try {
        const [r] = await db.query('INSERT INTO solicitud_titular (id_usuario, tipo, descripcion) VALUES (?, ?, ?)', [req.usuario.id_usuario, tipo, descripcion]);
        await registrarEvento(db, { req, entidad: 'solicitud_titular', idEntidad: r.insertId, accion: 'crear', despues: { tipo, estado: 'Recibida' } });
        const [admins] = await db.query("SELECT id_usuario FROM usuario WHERE rol = 'admin' AND estado_usuario = 'Activo'");
        await notificar(db, admins.map((a) => a.id_usuario), { tipo: 'solicitud_titular', titulo: 'Nueva solicitud de datos personales', mensaje: `Solicitud #${r.insertId} (${tipo}) por atender.`, entidad: 'solicitud_titular', idEntidad: r.insertId });
        return res.status(201).json({ mensaje: 'Solicitud registrada. Podrás consultar su estado en Mi cuenta.', id_solicitud: r.insertId });
    } catch (e) {
        console.error('crearSolicitud:', e.message);
        return res.status(500).json({ mensaje: 'Error al registrar la solicitud' });
    }
}

// GET /api/mi-cuenta/solicitudes
async function misSolicitudes(req, res) {
    try {
        const [filas] = await db.query('SELECT id_solicitud, tipo, descripcion, estado, creada_en, respuesta, resuelta_en FROM solicitud_titular WHERE id_usuario = ? ORDER BY id_solicitud DESC', [req.usuario.id_usuario]);
        return res.status(200).json(filas);
    } catch (e) {
        console.error('misSolicitudes:', e.message);
        return res.status(500).json({ mensaje: 'Error al consultar las solicitudes' });
    }
}

// GET /api/solicitudes-titular?estado=   (administrador de la plataforma)
async function listarSolicitudes(req, res) {
    const estado = req.query.estado;
    if (estado && !ESTADOS_SOLICITUD.includes(estado)) return res.status(400).json({ mensaje: `estado debe ser uno de: ${ESTADOS_SOLICITUD.join(', ')}` });
    try {
        const [filas] = await db.query(
            `SELECT s.*, u.nombre, u.email, u.rol, r.nombre AS resuelta_por_nombre FROM solicitud_titular s
             JOIN usuario u ON u.id_usuario = s.id_usuario LEFT JOIN usuario r ON r.id_usuario = s.resuelta_por
             ${estado ? 'WHERE s.estado = ?' : ''} ORDER BY FIELD(s.estado, 'Recibida', 'En trámite', 'Resuelta', 'Rechazada'), s.id_solicitud DESC`, estado ? [estado] : []);
        return res.status(200).json(filas);
    } catch (e) {
        console.error('listarSolicitudes:', e.message);
        return res.status(500).json({ mensaje: 'Error al consultar las solicitudes' });
    }
}

// PATCH /api/solicitudes-titular/:id  { estado, respuesta }
async function resolverSolicitud(req, res) {
    const id = Number(req.params.id);
    const { estado } = req.body || {};
    const respuesta = texto(req.body?.respuesta);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ mensaje: 'ID inválido' });
    if (!['En trámite', 'Resuelta', 'Rechazada'].includes(estado)) return res.status(400).json({ mensaje: 'estado debe ser En trámite, Resuelta o Rechazada' });
    if (estado !== 'En trámite' && (respuesta.length < 10 || respuesta.length > 2000)) return res.status(400).json({ mensaje: 'Escribe la respuesta al titular (entre 10 y 2000 caracteres)' });
    try {
        const [[s]] = await db.query('SELECT * FROM solicitud_titular WHERE id_solicitud = ?', [id]);
        if (!s) return res.status(404).json({ mensaje: 'Solicitud no encontrada' });
        if (['Resuelta', 'Rechazada'].includes(s.estado)) return res.status(409).json({ mensaje: `La solicitud ya está ${s.estado.toLowerCase()}`, motivo: 'SOLICITUD_CERRADA' });
        await db.query(`UPDATE solicitud_titular SET estado = ?, respuesta = COALESCE(NULLIF(?, ''), respuesta)${estado === 'En trámite' ? '' : ', resuelta_por = ?, resuelta_en = NOW()'} WHERE id_solicitud = ?`,
            estado === 'En trámite' ? [estado, respuesta, id] : [estado, respuesta, req.usuario.id_usuario, id]);
        await registrarEvento(db, { req, entidad: 'solicitud_titular', idEntidad: id, accion: 'cambiar_estado', antes: { estado: s.estado }, despues: { estado }, motivo: respuesta || null });
        await notificar(db, [s.id_usuario], { tipo: 'solicitud_titular', titulo: `Tu solicitud #${id}: ${estado.toLowerCase()}`, mensaje: respuesta || 'Tu solicitud está en trámite.', entidad: 'solicitud_titular', idEntidad: id });
        return res.status(200).json({ mensaje: `Solicitud ${estado.toLowerCase()}` });
    } catch (e) {
        console.error('resolverSolicitud:', e.message);
        return res.status(500).json({ mensaje: 'Error al actualizar la solicitud' });
    }
}

module.exports = { verCuenta, actualizarCuenta, cambiarPassword, recuperar, restablecer, enlaceRecuperacionAdmin, cambiarComunicaciones, crearSolicitud, misSolicitudes, listarSolicitudes, resolverSolicitud };
