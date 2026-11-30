// T20: administración global de la plataforma. Empresas y su estado, cuentas,
// separación entre administrador de plataforma y administrador de empresa.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');

let backend, api, db, tokAdmin, admin;
const tok = {};
const CLAVE = 'PruebaSegura2026';
let usuarioA2, expA2, dispA2;

before(async () => {
    await h.prepararBD();
    backend = await h.iniciarBackend(3124);
    api = h.crearCliente(backend.url);
    db = await h.conectar();
    [[admin]] = await db.query("SELECT * FROM usuario WHERE rol='admin' LIMIT 1");
    tokAdmin = h.token(admin, 'admin');
    for (const [ag, n] of [[1, 'agencia1'], [2, 'agencia2']]) {
        const u = await api.llamar('POST', '/api/usuarios', { token: tokAdmin, body: { nombre: `PRUEBA ${n}`, email: `prueba.${n}@turisgo.test`, password: CLAVE, rol: 'empresa', id_agencia: ag } });
        if (ag === 2) usuarioA2 = u.datos.id_usuario;
        tok[n] = await login(`prueba.${n}@turisgo.test`);
    }
    tok.turista = (await api.llamar('POST', '/api/auth/registro', { body: { acepta_tratamiento_datos: true, acepta_terminos: true, nombres: 'PRUEBA', apellidos: 'Viajera', email: 'prueba.viajera@turisgo.test', password: CLAVE } })).datos.token;
    expA2 = (await api.llamar('POST', '/api/tours', { token: tok.agencia2, body: { nombre_experiencia: 'PRUEBA tour agencia 2', precio_por_persona: 50000 } })).datos.id_experiencia;
    dispA2 = (await api.llamar('POST', '/api/disponibilidades', { token: tok.agencia2, body: { id_experiencia: expA2, fecha: '2027-12-12', hora_inicio: '10:00', cupos_totales: 5 } })).datos.id_disponibilidad;
    assert.ok(tok.agencia1 && tok.agencia2 && tok.turista && dispA2);
});
after(async () => { backend?.detener(); await db?.end(); });

async function login(email) {
    return (await api.llamar('POST', '/api/auth/login', { body: { email, password: CLAVE } })).datos.token;
}
const agencia2 = async () => (await db.query('SELECT * FROM agencia WHERE id_agencia = 2'))[0][0];
const datosAgencia2 = async (estado) => { const a = await agencia2(); return { nombre_agencia: a.nombre_agencia, nit: a.nit, telefono: a.telefono, email: a.email, direccion: a.direccion, contacto_principal: a.contacto_principal, estado_agencia: estado }; };

test('el administrador ve todas las empresas con su resumen; la empresa solo la suya', async () => {
    const todas = await api.llamar('GET', '/api/agencias', { token: tokAdmin });
    assert.equal(todas.status, 200);
    assert.ok(todas.datos.length >= 6);
    const a1 = todas.datos.find((a) => a.id_agencia === 1);
    assert.ok(['cuentas', 'cuentas_activas', 'experiencias', 'reservas', 'vehiculos'].every((k) => typeof a1[k] === 'number'), 'trae los conteos');
    assert.ok(a1.experiencias >= 2 && a1.vehiculos >= 6);
    const propia = await api.llamar('GET', '/api/agencias', { token: tok.agencia1 });
    assert.deepEqual(propia.datos.map((a) => a.id_agencia), [1]);
    assert.equal(propia.datos[0].cuentas, undefined, 'sin el resumen global');
});

test('separación de roles: la empresa no crea empresas ni cambia su estado, ni ve cuentas', async () => {
    assert.equal((await api.llamar('POST', '/api/agencias', { token: tok.agencia1, body: { nombre_agencia: 'X' } })).status, 403);
    assert.equal((await api.llamar('DELETE', '/api/agencias/2', { token: tok.agencia1 })).status, 403);
    const intento = await api.llamar('PUT', '/api/agencias/1', { token: tok.agencia1, body: { nombre_agencia: 'Cartagena Tours', estado_agencia: 'Inactiva' } });
    assert.equal(intento.status, 200);
    assert.equal((await db.query('SELECT estado_agencia FROM agencia WHERE id_agencia = 1'))[0][0].estado_agencia, 'Activa', 'el estado lo cambia solo el admin');
    assert.equal((await api.llamar('PUT', '/api/agencias/2', { token: tok.agencia1, body: { nombre_agencia: 'Robada' } })).status, 404);
    for (const t of [tok.agencia1, tok.turista]) {
        assert.equal((await api.llamar('GET', '/api/usuarios', { token: t })).status, 403);
        assert.equal((await api.llamar('PATCH', `/api/usuarios/${admin.id_usuario}/estado`, { token: t, body: { estado_usuario: 'Inactivo' } })).status, 403);
    }
    assert.equal((await api.llamar('POST', '/api/usuarios', { token: tok.agencia1, body: { nombre: 'X', email: 'x@turisgo.test', password: CLAVE, rol: 'admin' } })).status, 403, 'una empresa no crea administradores de plataforma');
});

test('estado de empresa: valores permitidos', async () => {
    assert.equal((await api.llamar('PUT', '/api/agencias/2', { token: tokAdmin, body: await datosAgencia2('Suspendida') })).status, 400);
    assert.equal((await api.llamar('POST', '/api/agencias', { token: tokAdmin, body: { nombre_agencia: 'PRUEBA X', estado_agencia: 'Borrada' } })).status, 400);
});

test('desactivar una empresa: sus cuentas no operan y su catálogo deja de venderse; todo se conserva', async () => {
    const d = await api.llamar('PUT', '/api/agencias/2', { token: tokAdmin, body: await datosAgencia2('Inactiva') });
    assert.equal(d.status, 200);
    assert.equal((await api.llamar('GET', '/api/reservas', { token: tok.agencia2 })).status, 401, 'su sesión abierta deja de funcionar');
    const l = await api.llamar('POST', '/api/auth/login', { body: { email: 'prueba.agencia2@turisgo.test', password: CLAVE } });
    assert.equal(l.status, 403, 'no puede iniciar sesión');
    assert.match(l.datos.mensaje, /empresa está inactiva/);
    const futuras = await api.llamar('GET', `/api/disponibilidades?id_experiencia=${expA2}&futuras=1`);
    assert.equal(futuras.datos.length, 0, 'sus horarios no son reservables');
    const r = await api.llamar('POST', '/api/reservas', { token: tok.turista, body: { id_disponibilidad: dispA2, cantidad_personas: 1 } });
    assert.equal(r.status, 409, 'no se reserva');
    const tour = (await api.llamar('GET', `/api/tours/${expA2}`)).datos;
    assert.equal(tour.estado_agencia, 'Inactiva', 'el catálogo informa el estado para ocultarla');
    const [[n]] = await db.query('SELECT (SELECT COUNT(*) FROM experiencia WHERE id_agencia = 2) e, (SELECT COUNT(*) FROM usuario WHERE id_agencia = 2) u', []);
    assert.ok(n.e >= 1 && n.u >= 1, 'nada se borró');
    assert.equal((await api.llamar('GET', '/api/reservas', { token: tok.agencia1 })).status, 200, 'las demás empresas siguen operando');

    assert.equal((await api.llamar('PUT', '/api/agencias/2', { token: tokAdmin, body: await datosAgencia2('Activa') })).status, 200);
    tok.agencia2 = await login('prueba.agencia2@turisgo.test');
    assert.ok(tok.agencia2, 'reactivada: vuelve a entrar');
    assert.equal((await api.llamar('POST', '/api/reservas', { token: tok.turista, body: { id_disponibilidad: dispA2, cantidad_personas: 1 } })).status, 201, 'y vuelve a vender');
});

test('cuentas: el último administrador de una empresa no se desactiva; el admin no se desactiva a sí mismo', async () => {
    const r = await api.llamar('PATCH', `/api/usuarios/${usuarioA2}/estado`, { token: tokAdmin, body: { estado_usuario: 'Inactivo' } });
    assert.equal(r.status, 409);
    assert.match(r.datos.mensaje, /administrador activo/);
    const otro = await api.llamar('POST', '/api/usuarios', { token: tokAdmin, body: { nombre: 'PRUEBA Admin 2b', email: 'prueba.a2b@turisgo.test', password: CLAVE, rol: 'empresa', id_agencia: 2 } });
    assert.equal(otro.status, 201);
    assert.equal((await api.llamar('PATCH', `/api/usuarios/${usuarioA2}/estado`, { token: tokAdmin, body: { estado_usuario: 'Inactivo' } })).status, 200, 'con otro administrador sí');
    assert.equal((await api.llamar('PATCH', `/api/usuarios/${admin.id_usuario}/estado`, { token: tokAdmin, body: { estado_usuario: 'Inactivo' } })).status, 409);
    // Un empleado desactivado desde el panel de la plataforma queda inactivo también en Equipo
    const e = await api.llamar('POST', '/api/empleados', { token: tokAdmin, body: { id_agencia: 1, nombres: 'PRUEBA', apellidos: 'Vendedor', cargo: 'Vendedor' } });
    const acc = await api.llamar('POST', `/api/empleados/${e.datos.id_empleado}/acceso`, { token: tokAdmin, body: { email: 'prueba.vend@turisgo.test', password: CLAVE } });
    assert.equal((await api.llamar('PATCH', `/api/usuarios/${acc.datos.id_usuario}/estado`, { token: tokAdmin, body: { estado_usuario: 'Inactivo' } })).status, 200);
    const [[emp]] = await db.query('SELECT estado_empleado FROM empleado WHERE id_empleado = ?', [e.datos.id_empleado]);
    assert.equal(emp.estado_empleado, 'Inactivo');
    const lista = await api.llamar('GET', '/api/usuarios', { token: tokAdmin });
    assert.ok(lista.datos.usuarios.every((u) => !('password_hash' in u)), 'nunca expone contraseñas');
});

test('ninguna respuesta 500', () => assert.deepEqual(api.errores500(), []));
