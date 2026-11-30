// Etapa 5 (migración 004): autorizaciones del titular con versión y fecha, perfil del turista,
// cambio y recuperación de contraseña (tokens temporales, sin enumerar cuentas) y solicitudes.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');

let backend, api, db, hay004 = false, idTurista;
const tok = {};
const CLAVE = 'PruebaSegura2026';
const EMAIL = 'prueba.priv@turisgo.test';

before(async () => {
    await h.prepararBD();
    db = await h.conectar();
    hay004 = await h.con004(db);
    backend = await h.iniciarBackend(3135);
    api = h.crearCliente(backend.url);
    const [[admin]] = await db.query("SELECT * FROM usuario WHERE rol='admin' LIMIT 1");
    tok.admin = h.token(admin, 'admin');
    tok.empresa = h.token(await h.crearCuentaEmpresa(db, { email: 'prueba.adm.priv@turisgo.test', rolEmpresa: 'administrador' }), 'empresa');
});
after(async () => { backend?.detener(); await db?.end(); });

const como = (t) => (m, ruta, body) => api.llamar(m, ruta, { token: t, body });
const registro = (extra) => api.llamar('POST', '/api/auth/registro', { body: { nombres: 'PRUEBA', apellidos: 'Privacidad', email: EMAIL, password: CLAVE, ...extra } });
const login = async (email, password) => api.llamar('POST', '/api/auth/login', { body: { email, password } });

test('registro: exige autorización de datos y términos, y la registra con versión y fecha', async (t) => {
    if (!hay004) return t.skip('sin la migración 004');
    const sin = await registro({});
    assert.equal(sin.status, 400);
    assert.ok(sin.datos.errores.some((e) => /tratamiento de tus datos/.test(e)));
    assert.equal((await registro({ acepta_tratamiento_datos: true })).status, 400, 'los términos también son obligatorios');
    const ok = await registro({ acepta_tratamiento_datos: true, acepta_terminos: true });
    assert.equal(ok.status, 201);
    tok.turista = ok.datos.token;
    idTurista = ok.datos.usuario.id_usuario;
    const [filas] = await db.query('SELECT tipo, version, aceptada, canal, registrada_en FROM autorizacion_titular WHERE id_usuario = ? ORDER BY tipo', [idTurista]);
    assert.deepEqual(filas.map((f) => [f.tipo, f.aceptada]), [['tratamiento_datos', 1], ['terminos_uso', 1], ['comunicaciones', 0]]);
    assert.ok(filas.every((f) => f.version && f.registrada_en && f.canal === 'web'));
});

test('mi cuenta: el turista consulta y actualiza sus datos; el correo no cambia aquí', async (t) => {
    if (!hay004) return t.skip('sin la migración 004');
    const cuenta = await como(tok.turista)('GET', '/api/mi-cuenta');
    assert.equal(cuenta.status, 200);
    assert.equal(cuenta.datos.email, EMAIL);
    assert.ok(!('password_hash' in cuenta.datos));
    assert.equal(cuenta.datos.autorizaciones.length, 3);
    assert.equal((await como(tok.turista)('PUT', '/api/mi-cuenta', { nombres: '', apellidos: 'X' })).status, 400);
    assert.equal((await como(tok.turista)('PUT', '/api/mi-cuenta', { nombres: 'PRUEBA', apellidos: 'X', email: 'otro@turisgo.test' })).status, 400);
    assert.equal((await como(tok.turista)('PUT', '/api/mi-cuenta', { nombres: 'PRUEBA Ana', apellidos: 'Privacidad', telefono: '3001112233', nacionalidad: 'Colombiana' })).status, 200);
    const [[c]] = await db.query('SELECT c.nombres, c.telefono, u.nombre FROM usuario u JOIN cliente c ON c.id_cliente = u.id_cliente WHERE u.id_usuario = ?', [idTurista]);
    assert.deepEqual([c.nombres, c.telefono, c.nombre], ['PRUEBA Ana', '3001112233', 'PRUEBA Ana Privacidad']);
    // Comunicaciones: se autorizan y se revocan dejando historial
    assert.equal((await como(tok.turista)('PUT', '/api/mi-cuenta/autorizaciones/comunicaciones', { aceptada: true })).status, 200);
    const rev = await como(tok.turista)('PUT', '/api/mi-cuenta/autorizaciones/comunicaciones', { aceptada: false });
    assert.equal(rev.datos.autorizaciones.find((a) => a.tipo === 'comunicaciones').aceptada, 0);
    const [[{ n }]] = await db.query("SELECT COUNT(*) n FROM autorizacion_titular WHERE id_usuario = ? AND tipo = 'comunicaciones'", [idTurista]);
    assert.equal(n, 3, 'cada cambio queda registrado');
});

test('cambio de contraseña: exige la actual y una nueva válida', async (t) => {
    if (!hay004) return t.skip('sin la migración 004');
    assert.equal((await como(tok.turista)('PUT', '/api/auth/password', { actual: 'Equivocada123', nueva: 'NuevaClave2026' })).status, 400);
    assert.equal((await como(tok.turista)('PUT', '/api/auth/password', { actual: CLAVE, nueva: 'corta' })).status, 400);
    assert.equal((await como(tok.turista)('PUT', '/api/auth/password', { actual: CLAVE, nueva: CLAVE })).status, 400);
    assert.equal((await como(tok.turista)('PUT', '/api/auth/password', { actual: CLAVE, nueva: 'NuevaClave2026' })).status, 200);
    assert.equal((await login(EMAIL, CLAVE)).status, 401);
    assert.equal((await login(EMAIL, 'NuevaClave2026')).status, 200);
    const [[ev]] = await db.query("SELECT valor_nuevo FROM evento_auditoria WHERE entidad = 'usuario' AND id_entidad = ? AND accion = 'cambiar_password'", [idTurista]);
    assert.ok(ev, 'queda auditado');
    assert.ok(!/NuevaClave|hash/i.test(JSON.stringify(ev.valor_nuevo)), 'sin contraseñas ni hashes en la auditoría');
});

test('recuperación: misma respuesta exista o no la cuenta, token de un solo uso y con vencimiento', async (t) => {
    if (!hay004) return t.skip('sin la migración 004');
    const existe = await api.llamar('POST', '/api/auth/recuperar', { body: { email: EMAIL } });
    const noExiste = await api.llamar('POST', '/api/auth/recuperar', { body: { email: 'nadie.aqui@turisgo.test' } });
    assert.equal(existe.status, 200);
    assert.deepEqual(existe.datos, noExiste.datos, 'no revela si el correo tiene cuenta');
    assert.match(existe.datos.mensaje, /aún no está habilitado/, 'no afirma haber enviado un correo');
    const [tokens] = await db.query('SELECT token_hash FROM token_recuperacion WHERE id_usuario = ?', [idTurista]);
    assert.equal(tokens.length, 1);
    assert.match(tokens[0].token_hash, /^[0-9a-f]{64}$/, 'solo se guarda el hash');

    // El administrador de la plataforma genera el enlace para entregarlo al titular
    assert.equal((await como(tok.empresa)('POST', `/api/usuarios/${idTurista}/enlace-recuperacion`)).status, 403);
    const enlace = await como(tok.admin)('POST', `/api/usuarios/${idTurista}/enlace-recuperacion`);
    assert.equal(enlace.status, 201);
    const token = new URL(enlace.datos.enlace).searchParams.get('token');
    const [[{ vigentes }]] = await db.query('SELECT COUNT(*) vigentes FROM token_recuperacion WHERE id_usuario = ? AND usado_en IS NULL', [idTurista]);
    assert.equal(vigentes, 1, 'un enlace nuevo invalida los anteriores');

    assert.equal((await api.llamar('POST', '/api/auth/restablecer', { body: { token, password: 'debil' } })).status, 400);
    assert.equal((await api.llamar('POST', '/api/auth/restablecer', { body: { token: 'inventado', password: 'Restablecida2026' } })).datos.motivo, 'TOKEN_INVALIDO');
    assert.equal((await api.llamar('POST', '/api/auth/restablecer', { body: { token, password: 'Restablecida2026' } })).status, 200);
    assert.equal((await api.llamar('POST', '/api/auth/restablecer', { body: { token, password: 'OtraVez2026x' } })).datos.motivo, 'TOKEN_INVALIDO', 'un solo uso');
    assert.equal((await login(EMAIL, 'Restablecida2026')).status, 200);

    // Un token vencido no sirve
    const otro = await como(tok.admin)('POST', `/api/usuarios/${idTurista}/enlace-recuperacion`);
    await db.query('UPDATE token_recuperacion SET expira_en = NOW() - INTERVAL 1 MINUTE WHERE id_usuario = ? AND usado_en IS NULL', [idTurista]);
    const vencido = new URL(otro.datos.enlace).searchParams.get('token');
    assert.equal((await api.llamar('POST', '/api/auth/restablecer', { body: { token: vencido, password: 'Vencida2026x' } })).status, 400);
    const [[n]] = await db.query("SELECT COUNT(*) n FROM notificacion WHERE id_usuario = ? AND envio_correo = 'Enviado'", [idTurista]);
    assert.equal(n.n, 0, 'nada figura como enviado por correo');
});

test('solicitudes del titular: el turista las presenta y el administrador las atiende', async (t) => {
    if (!hay004) return t.skip('sin la migración 004');
    assert.equal((await como(tok.turista)('POST', '/api/mi-cuenta/solicitudes', { tipo: 'inventada', descripcion: 'Quiero algo distinto' })).status, 400);
    assert.equal((await como(tok.turista)('POST', '/api/mi-cuenta/solicitudes', { tipo: 'consulta', descripcion: 'corta' })).status, 400);
    const s = await como(tok.turista)('POST', '/api/mi-cuenta/solicitudes', { tipo: 'consulta', descripcion: 'Quiero saber qué datos personales tienen registrados' });
    assert.equal(s.status, 201);
    const id = s.datos.id_solicitud;
    assert.equal((await como(tok.empresa)('GET', '/api/solicitudes-titular')).status, 403, 'una empresa no ve solicitudes de titulares');
    assert.ok((await como(tok.admin)('GET', '/api/solicitudes-titular')).datos.some((x) => x.id_solicitud === id));
    assert.equal((await como(tok.admin)('PATCH', `/api/solicitudes-titular/${id}`, { estado: 'Resuelta' })).status, 400, 'resolver exige respuesta');
    assert.equal((await como(tok.admin)('PATCH', `/api/solicitudes-titular/${id}`, { estado: 'En trámite' })).status, 200);
    assert.equal((await como(tok.admin)('PATCH', `/api/solicitudes-titular/${id}`, { estado: 'Resuelta', respuesta: 'Te enviamos el detalle de tus datos registrados.' })).status, 200);
    assert.equal((await como(tok.admin)('PATCH', `/api/solicitudes-titular/${id}`, { estado: 'Rechazada', respuesta: 'Intento de reabrir la solicitud' })).datos.motivo, 'SOLICITUD_CERRADA');
    const mias = await como(tok.turista)('GET', '/api/mi-cuenta/solicitudes');
    assert.equal(mias.datos.find((x) => x.id_solicitud === id).estado, 'Resuelta');
    const [[nota]] = await db.query("SELECT COUNT(*) n FROM notificacion WHERE id_usuario = ? AND tipo = 'solicitud_titular'", [idTurista]);
    assert.ok(nota.n >= 2, 'el titular es notificado');
});

test('ninguna respuesta 500', () => assert.deepEqual(api.errores500(), []));
