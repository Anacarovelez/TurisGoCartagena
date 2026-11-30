// Equipo del panel de empresa: empleados, roles y accesos.
// Permisos, escalada de privilegios, aislamiento, último administrador e historial.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');

let backend, api, db, tokAdmin;
const tok = {};
const CLAVE = 'PruebaSegura2026';
let vendedor;          // { id_empleado, id_usuario, email }
let reservaDelVendedor;

before(async () => {
    await h.prepararBD();
    backend = await h.iniciarBackend(3122);
    api = h.crearCliente(backend.url);
    db = await h.conectar();
    const [[admin]] = await db.query("SELECT * FROM usuario WHERE rol='admin' LIMIT 1");
    tokAdmin = h.token(admin, 'admin');
    for (const [ag, n] of [[1, 'agencia1'], [2, 'agencia2']]) {
        await api.llamar('POST', '/api/usuarios', { token: tokAdmin, body: { nombre: `PRUEBA ${n}`, email: `prueba.${n}@turisgo.test`, password: CLAVE, rol: 'empresa', id_agencia: ag } });
        tok[n] = await login(`prueba.${n}@turisgo.test`);
    }
    assert.ok(tok.agencia1 && tok.agencia2);
});
after(async () => { backend?.detener(); await db?.end(); });

async function login(email, clave = CLAVE) {
    return (await api.llamar('POST', '/api/auth/login', { body: { email, password: clave } })).datos.token;
}
const crear = (t, body) => api.llamar('POST', '/api/empleados', { token: t, body });
const acceso = (t, id, body) => api.llamar('POST', `/api/empleados/${id}/acceso`, { token: t, body });
const rol = (t, id, rol_empresa) => api.llamar('PATCH', `/api/empleados/${id}/rol`, { token: t, body: { rol_empresa } });
const estado = (t, id, estado_empleado) => api.llamar('PATCH', `/api/empleados/${id}/estado`, { token: t, body: { estado_empleado } });
const listar = (t) => api.llamar('GET', '/api/empleados', { token: t });

test('crear empleado: queda en la agencia del token y solo ella lo ve', async () => {
    const e = await crear(tok.agencia1, { id_agencia: 2, nombres: 'PRUEBA Sofía', apellidos: 'Ventas', cargo: 'Vendedor', telefono: '3005550101', numero_documento: 'EQ-1001' });
    assert.equal(e.status, 201, JSON.stringify(e.datos));
    assert.equal(e.datos.id_agencia, 1, 'la agencia sale del token, no del formulario');
    vendedor = { id_empleado: e.datos.id_empleado, email: 'prueba.sofia@turisgo.test' };

    assert.ok((await listar(tok.agencia1)).datos.some((x) => x.id_empleado === vendedor.id_empleado));
    assert.ok(!(await listar(tok.agencia2)).datos.some((x) => x.id_empleado === vendedor.id_empleado), 'la agencia 2 no lo lista');
    assert.equal((await api.llamar('GET', `/api/empleados/${vendedor.id_empleado}`, { token: tok.agencia2 })).status, 404);
    assert.equal((await crear(tok.agencia1, { nombres: 'X', apellidos: 'Y', cargo: 'Gerente' })).status, 400, 'cargo no permitido');
});

test('dar acceso con rol: el empleado inicia sesión con los permisos de ese rol', async () => {
    assert.equal((await acceso(tok.agencia2, vendedor.id_empleado, { email: vendedor.email, password: CLAVE })).status, 404, 'otra agencia no le da acceso');
    assert.equal((await acceso(tok.agencia1, vendedor.id_empleado, { email: vendedor.email, password: CLAVE, rol_empresa: 'admin' })).status, 400, 'rol inexistente');
    const a = await acceso(tok.agencia1, vendedor.id_empleado, { email: vendedor.email, password: CLAVE });
    assert.equal(a.status, 201, JSON.stringify(a.datos));
    assert.equal(a.datos.rol_empresa, 'vendedor', 'rol según el cargo');
    vendedor.id_usuario = a.datos.id_usuario;
    tok.vendedor = await login(vendedor.email);
    assert.ok(tok.vendedor);
    const [[u]] = await db.query('SELECT rol, rol_empresa, id_agencia FROM usuario WHERE id_usuario = ?', [vendedor.id_usuario]);
    assert.deepEqual([u.rol, u.rol_empresa, u.id_agencia], ['empresa', 'vendedor', 1]);
    assert.equal((await listar(tok.vendedor)).status, 403, 'el vendedor no ve el equipo');
    assert.equal((await acceso(tok.agencia1, vendedor.id_empleado, { email: 'otro@turisgo.test', password: CLAVE })).status, 409, 'ya tiene acceso');

    // Deja una reserva registrada por el vendedor (historial)
    const disp = (await api.llamar('POST', '/api/disponibilidades', { token: tok.agencia1, body: { id_experiencia: 1, fecha: '2027-12-05', hora_inicio: '09:00', cupos_totales: 10 } })).datos.id_disponibilidad;
    const r = await api.llamar('POST', '/api/reservas', { token: tok.vendedor, body: { id_disponibilidad: disp, cantidad_personas: 2, canal: 'WhatsApp', id_cliente: 1 } });
    assert.equal(r.status, 201);
    reservaDelVendedor = r.datos.id_reserva;
});

test('cambiar rol: aplica de inmediato, incluso con la sesión ya abierta', async () => {
    const r = await rol(tok.agencia1, vendedor.id_empleado, 'coordinador');
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    assert.deepEqual([r.datos.rol_anterior, r.datos.rol_empresa], ['vendedor', 'coordinador']);
    assert.equal((await listar(tok.vendedor)).status, 200, 'con el mismo token ya tiene permisos de coordinador');
    assert.equal((await api.llamar('POST', '/api/reservas', { token: tok.vendedor, body: { id_disponibilidad: 1, cantidad_personas: 1, canal: 'Llamada', id_cliente: 1 } })).status, 403, 'y pierde los de vendedor');
    const fila = (await listar(tok.agencia1)).datos.find((x) => x.id_empleado === vendedor.id_empleado);
    assert.deepEqual([fila.rol_empresa, fila.estado_acceso, fila.email_acceso], ['coordinador', 'Activo', vendedor.email]);
});

test('sin escalada de privilegios: solo el administrador de la empresa asigna roles', async () => {
    // El ahora coordinador intenta hacerse administrador o tocar a otros
    assert.equal((await rol(tok.vendedor, vendedor.id_empleado, 'administrador')).status, 403, 'coordinador no se asciende');
    assert.equal((await crear(tok.vendedor, { nombres: 'X', apellidos: 'Y', cargo: 'Administrador' })).status, 403, 'coordinador no crea empleados');
    assert.equal((await estado(tok.vendedor, vendedor.id_empleado, 'Inactivo')).status, 403);
    for (const valor of ['admin', 'superadmin', 'turista', '', null]) {
        assert.equal((await rol(tok.agencia1, vendedor.id_empleado, valor)).status, 400, `rol "${valor}"`);
    }
    assert.equal((await rol(tok.agencia2, vendedor.id_empleado, 'conductor')).status, 404, 'otra agencia -> 404');
    const [[u]] = await db.query('SELECT rol, rol_empresa FROM usuario WHERE id_usuario = ?', [vendedor.id_usuario]);
    assert.deepEqual([u.rol, u.rol_empresa], ['empresa', 'coordinador'], 'nada cambió');
    const sinAcceso = await crear(tok.agencia1, { nombres: 'PRUEBA', apellidos: 'Sin acceso', cargo: 'Guía' });
    assert.equal((await rol(tok.agencia1, sinAcceso.datos.id_empleado, 'vendedor')).status, 409, 'sin acceso no hay rol que cambiar');
});

test('nadie cambia su propio rol ni se desactiva', async () => {
    const e = await crear(tok.agencia1, { nombres: 'PRUEBA Andrés', apellidos: 'Admin', cargo: 'Administrador' });
    await acceso(tok.agencia1, e.datos.id_empleado, { email: 'prueba.andres@turisgo.test', password: CLAVE });
    const t = await login('prueba.andres@turisgo.test');
    assert.equal((await rol(t, e.datos.id_empleado, 'vendedor')).status, 409);
    assert.equal((await estado(t, e.datos.id_empleado, 'Inactivo')).status, 409);
});

test('la empresa siempre conserva un administrador activo', async () => {
    // Agencia 3: un único administrador
    const x = await crear(tokAdmin, { id_agencia: 3, nombres: 'PRUEBA', apellidos: 'Admin único', cargo: 'Administrador' });
    await acceso(tokAdmin, x.datos.id_empleado, { email: 'prueba.unico3@turisgo.test', password: CLAVE });
    const ultimo = await rol(tokAdmin, x.datos.id_empleado, 'vendedor');
    assert.deepEqual([ultimo.status, ultimo.datos.mensaje], [409, 'La empresa debe conservar al menos un administrador activo']);
    assert.equal((await estado(tokAdmin, x.datos.id_empleado, 'Inactivo')).status, 409, 'tampoco desactivarlo');
    // Con un segundo administrador ya se puede
    const y = await crear(tokAdmin, { id_agencia: 3, nombres: 'PRUEBA', apellidos: 'Admin dos', cargo: 'Administrador' });
    await acceso(tokAdmin, y.datos.id_empleado, { email: 'prueba.dos3@turisgo.test', password: CLAVE });
    assert.equal((await rol(tokAdmin, x.datos.id_empleado, 'vendedor')).status, 200);
    assert.equal((await estado(tokAdmin, y.datos.id_empleado, 'Inactivo')).status, 409, 'ahora el último es el segundo');
});

test('desactivar el acceso: bloquea al instante, no borra nada y se puede reactivar', async () => {
    assert.equal((await estado(tok.agencia2, vendedor.id_empleado, 'Inactivo')).status, 404, 'otra agencia -> 404');
    const d = await estado(tok.agencia1, vendedor.id_empleado, 'Inactivo');
    assert.equal(d.status, 200, JSON.stringify(d.datos));
    assert.equal((await listar(tok.vendedor)).status, 401, 'su sesión abierta deja de funcionar');
    assert.equal(await login(vendedor.email), undefined, 'no puede iniciar sesión');

    const [[u]] = await db.query('SELECT estado_usuario FROM usuario WHERE id_usuario = ?', [vendedor.id_usuario]);
    const [[e]] = await db.query('SELECT estado_empleado, id_usuario FROM empleado WHERE id_empleado = ?', [vendedor.id_empleado]);
    assert.deepEqual([u.estado_usuario, e.estado_empleado, e.id_usuario], ['Inactivo', 'Inactivo', vendedor.id_usuario], 'usuario y empleado se conservan');
    const [[r]] = await db.query('SELECT creado_por, estado_reserva FROM reserva WHERE id_reserva = ?', [reservaDelVendedor]);
    assert.deepEqual([r.creado_por, r.estado_reserva], [vendedor.id_usuario, 'Pendiente'], 'su reserva sigue igual y atribuida a él');

    assert.equal((await estado(tok.agencia1, vendedor.id_empleado, 'Activo')).status, 200);
    assert.ok(await login(vendedor.email), 'reactivado: vuelve a entrar con el mismo rol');
    const fila = (await listar(tok.agencia1)).datos.find((x) => x.id_empleado === vendedor.id_empleado);
    assert.deepEqual([fila.estado_empleado, fila.estado_acceso, fila.rol_empresa], ['Activo', 'Activo', 'coordinador']);
});

test('ninguna respuesta 500', () => assert.deepEqual(api.errores500(), []));
