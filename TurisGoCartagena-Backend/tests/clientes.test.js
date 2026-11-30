// Clientes del panel de empresa: cartera, búsqueda, paginación, reservas por cliente
// y aislamiento entre agencias.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');

let backend, api, db, tokAdmin;
const tok = {};
const CLAVE = 'PruebaSegura2026';
let propio, ajeno, compartido, dispA1, dispA2;   // clientes y horarios de prueba

before(async () => {
    await h.prepararBD();
    backend = await h.iniciarBackend(3121);
    api = h.crearCliente(backend.url);
    db = await h.conectar();
    const [[admin]] = await db.query("SELECT * FROM usuario WHERE rol='admin' LIMIT 1");
    tokAdmin = h.token(admin, 'admin');
    const login = async (email) => (await api.llamar('POST', '/api/auth/login', { body: { email, password: CLAVE } })).datos.token;

    for (const [ag, n] of [[1, 'agencia1'], [2, 'agencia2']]) {
        await api.llamar('POST', '/api/usuarios', { token: tokAdmin, body: { nombre: `PRUEBA ${n}`, email: `prueba.${n}@turisgo.test`, password: CLAVE, rol: 'empresa', id_agencia: ag } });
        tok[n] = await login(`prueba.${n}@turisgo.test`);
    }
    for (const cargo of ['Vendedor', 'Coordinador', 'Conductor']) {
        const e = await api.llamar('POST', '/api/empleados', { token: tokAdmin, body: { id_agencia: 1, nombres: 'PRUEBA', apellidos: cargo, cargo } });
        const email = `prueba.${cargo.toLowerCase()}@turisgo.test`;
        await api.llamar('POST', `/api/empleados/${e.datos.id_empleado}/acceso`, { token: tokAdmin, body: { email, password: CLAVE } });
        tok[cargo.toLowerCase()] = await login(email);
    }
    // Una turista del Marketplace que reservará con las dos agencias
    tok.turista = (await api.llamar('POST', '/api/auth/registro', { body: { acepta_tratamiento_datos: true, acepta_terminos: true, nombres: 'PRUEBA Valentina', apellidos: 'Compartida', email: 'prueba.compartida@turisgo.test', password: CLAVE } })).datos.token;
    compartido = (await api.llamar('GET', '/api/auth/perfil', { token: tok.turista })).datos.id_cliente;

    const exp2 = (await api.llamar('POST', '/api/tours', { token: tok.agencia2, body: { nombre_experiencia: 'PRUEBA tour agencia 2', precio_por_persona: 50000 } })).datos.id_experiencia;
    dispA1 = (await api.llamar('POST', '/api/disponibilidades', { token: tok.agencia1, body: { id_experiencia: 1, fecha: '2027-11-02', hora_inicio: '09:00', cupos_totales: 10 } })).datos.id_disponibilidad;
    dispA2 = (await api.llamar('POST', '/api/disponibilidades', { token: tok.agencia2, body: { id_experiencia: exp2, fecha: '2027-11-02', hora_inicio: '10:00', cupos_totales: 10 } })).datos.id_disponibilidad;

    // Clientes registrados por cada agencia
    propio = (await api.llamar('POST', '/api/clientes', { token: tok.agencia1, body: { nombres: 'PRUEBA Mariana', apellidos: 'Propia Uno', numero_documento: '7731900442', telefono: '3001112233', email: 'mariana.propia@turisgo.test' } })).datos.id_cliente;
    ajeno = (await api.llamar('POST', '/api/clientes', { token: tok.agencia2, body: { nombres: 'PRUEBA Ernesto', apellidos: 'Ajeno Dos', numero_documento: '5550001', email: 'ernesto.ajeno@turisgo.test' } })).datos.id_cliente;

    // La turista reserva con ambas agencias; Mariana reserva con la agencia 1
    assert.equal((await api.llamar('POST', '/api/reservas', { token: tok.turista, body: { id_disponibilidad: dispA1, cantidad_personas: 2 } })).status, 201);
    assert.equal((await api.llamar('POST', '/api/reservas', { token: tok.turista, body: { id_disponibilidad: dispA2, cantidad_personas: 1 } })).status, 201);
    assert.equal((await api.llamar('POST', '/api/reservas', { token: tok.vendedor, body: { id_disponibilidad: dispA1, cantidad_personas: 3, canal: 'WhatsApp', id_cliente: propio } })).status, 201);
    assert.ok(propio && ajeno && compartido && dispA1 && dispA2);
});
after(async () => { backend?.detener(); await db?.end(); });

const listar = (t, query = '') => api.llamar('GET', `/api/clientes${query}`, { token: t });
const ids = (r) => r.datos.clientes.map((c) => c.id_cliente);

test('cartera: cada agencia ve sus clientes y los que le reservaron, nunca los de otra', async () => {
    const a1 = await listar(tok.agencia1);
    assert.equal(a1.status, 200);
    assert.ok(ids(a1).includes(propio), 'registrado por la agencia 1');
    assert.ok(ids(a1).includes(compartido), 'turista del Marketplace que le reservó');
    assert.ok(!ids(a1).includes(ajeno), 'no ve clientes registrados por la agencia 2');

    const a2 = await listar(tok.agencia2);
    assert.ok(ids(a2).includes(ajeno) && ids(a2).includes(compartido));
    assert.ok(!ids(a2).includes(propio), 'la agencia 2 no ve a Mariana');

    assert.equal((await api.llamar('GET', `/api/clientes/${ajeno}`, { token: tok.agencia1 })).status, 404, 'detalle ajeno -> 404');
    assert.equal((await api.llamar('GET', `/api/clientes/${propio}`, { token: tok.agencia2 })).status, 404);
    assert.equal((await api.llamar('GET', `/api/clientes/${compartido}`, { token: tok.agencia2 })).status, 200, 'compartido: ambas lo consultan');
});

test('cada cliente indica sus reservas con ESTA agencia y si lo registró ella', async () => {
    const buscar = (r, id) => r.datos.clientes.find((c) => c.id_cliente === id);
    const a1 = await listar(tok.agencia1);
    assert.deepEqual([buscar(a1, compartido).reservas_agencia, buscar(a1, compartido).registrado_por_agencia], [1, false], 'Marketplace: 1 reserva con la agencia 1');
    assert.deepEqual([buscar(a1, propio).reservas_agencia, buscar(a1, propio).registrado_por_agencia], [1, true]);
    const a2 = await listar(tok.agencia2);
    assert.equal(buscar(a2, compartido).reservas_agencia, 1, 'la agencia 2 cuenta solo la suya');
    const admin = await listar(tokAdmin, `?q=Compartida`);
    assert.equal(buscar(admin, compartido).reservas_agencia, 2, 'el admin ve las dos');
});

test('búsqueda por nombre, apellido, documento, correo y teléfono, sin salir de la cartera', async () => {
    for (const q of ['Mariana', 'propia uno', 'Mariana Propia', '773190', 'mariana.propia@', '3001112']) {
        const r = await listar(tok.agencia1, `?q=${encodeURIComponent(q)}`);
        assert.deepEqual(ids(r), [propio], `buscar "${q}"`);
        assert.equal(r.datos.total, 1);
    }
    assert.deepEqual(ids(await listar(tok.agencia1, '?q=Ernesto')), [], 'el cliente de otra agencia no aparece ni buscándolo');
    assert.deepEqual(ids(await listar(tok.agencia1, '?q=5550001')), []);
    assert.deepEqual(ids(await listar(tok.agencia1, '?q=%25')), [], '"%" se busca literalmente, no devuelve todo');
    assert.deepEqual(ids(await listar(tok.agencia1, `?q=${encodeURIComponent("' OR 1=1 -- ")}`)), [], 'texto con comillas: sin inyección');
});

test('paginación con total real', async () => {
    const todo = await listar(tok.agencia1);
    const total = todo.datos.total;
    assert.ok(total >= 2);
    assert.equal(todo.datos.clientes.length, total);
    const p1 = await listar(tok.agencia1, '?por_pagina=1&pagina=1');
    const p2 = await listar(tok.agencia1, '?por_pagina=1&pagina=2');
    assert.deepEqual([p1.datos.total, p1.datos.clientes.length, p2.datos.clientes.length], [total, 1, 1]);
    assert.notEqual(p1.datos.clientes[0].id_cliente, p2.datos.clientes[0].id_cliente);
    for (const q of ['?pagina=0', '?por_pagina=201', '?por_pagina=abc']) {
        assert.equal((await listar(tok.agencia1, q)).status, 400, q);
    }
});

test('reservas de un cliente: solo las hechas con la propia agencia', async () => {
    const r1 = await api.llamar('GET', `/api/reservas?id_cliente=${compartido}`, { token: tok.agencia1 });
    assert.equal(r1.status, 200);
    assert.deepEqual(r1.datos.map((r) => r.id_disponibilidad), [dispA1], 'la agencia 1 no ve la reserva con la agencia 2');
    assert.ok(['estado_financiero', 'saldo_pendiente', 'pagado'].every((k) => k in r1.datos[0]), 'incluye el estado financiero');
    const r2 = await api.llamar('GET', `/api/reservas?id_cliente=${compartido}`, { token: tok.agencia2 });
    assert.deepEqual(r2.datos.map((r) => r.id_disponibilidad), [dispA2]);
    assert.deepEqual((await api.llamar('GET', `/api/reservas?id_cliente=${ajeno}`, { token: tok.agencia1 })).datos, [], 'cliente ajeno: nada');
    assert.equal((await api.llamar('GET', '/api/reservas?id_cliente=abc', { token: tok.agencia1 })).status, 400);
    const turista = await api.llamar('GET', `/api/reservas?id_cliente=${propio}`, { token: tok.turista });
    assert.deepEqual(turista.datos, [], 'un turista no ve reservas de otro cliente');
});

test('permisos: vendedor y coordinador consultan; el conductor no', async () => {
    assert.equal((await listar(tok.vendedor, '?q=Mariana')).status, 200);
    assert.equal((await listar(tok.coordinador)).status, 200);
    assert.equal((await listar(tok.conductor)).status, 403);
    assert.equal((await api.llamar('GET', `/api/clientes/${propio}`, { token: tok.conductor })).status, 403);
    assert.equal((await listar(tok.turista)).status, 403);
    assert.equal((await api.llamar('GET', '/api/clientes')).status, 401);
});

test('ninguna respuesta 500', () => assert.deepEqual(api.errores500(), []));
