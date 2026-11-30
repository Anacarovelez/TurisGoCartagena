// T11: reservas internas de la empresa con la MISMA lógica de cupos del Marketplace.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');

let backend, api, db, tokAdmin, tokTurista, idVendedor;
const tok = {};
const CLAVE = 'PruebaSegura2026';
let dispAgencia1;   // disponibilidad futura de la agencia 1 con 3 cupos
let dispAgencia2;   // disponibilidad de la agencia 2

before(async () => {
    await h.prepararBD();
    backend = await h.iniciarBackend(3106);
    api = h.crearCliente(backend.url);
    db = await h.conectar();
    const [[admin]] = await db.query("SELECT * FROM usuario WHERE rol='admin' LIMIT 1");
    const [[turista]] = await db.query("SELECT * FROM usuario WHERE rol='turista' LIMIT 1");
    tokAdmin = h.token(admin, 'admin');
    tokTurista = h.token(turista, 'turista');
    const login = async (email) => (await api.llamar('POST', '/api/auth/login', { body: { email, password: CLAVE } })).datos.token;

    for (const [rol, cargo] of [['vendedor', 'Vendedor'], ['coordinador', 'Coordinador']]) {
        const e = await api.llamar('POST', '/api/empleados', { token: tokAdmin, body: { id_agencia: 1, nombres: 'PRUEBA', apellidos: cargo, cargo } });
        const acc = await api.llamar('POST', `/api/empleados/${e.datos.id_empleado}/acceso`, { token: tokAdmin, body: { email: `prueba.${rol}@turisgo.test`, password: CLAVE } });
        if (rol === 'vendedor') idVendedor = acc.datos.id_usuario;
        tok[rol] = await login(`prueba.${rol}@turisgo.test`);
    }
    await api.llamar('POST', '/api/usuarios', { token: tokAdmin, body: { nombre: 'PRUEBA Agencia 2', email: 'prueba.agencia2@turisgo.test', password: CLAVE, rol: 'empresa', id_agencia: 2 } });
    tok.agencia2 = await login('prueba.agencia2@turisgo.test');

    dispAgencia1 = (await api.llamar('POST', '/api/disponibilidades', { token: tokAdmin, body: { id_experiencia: 1, fecha: '2027-06-15', hora_inicio: '09:00', cupos_totales: 3 } })).datos.id_disponibilidad;
    const exp2 = await api.llamar('POST', '/api/tours', { token: tok.agencia2, body: { nombre_experiencia: 'PRUEBA tour agencia 2', precio_por_persona: 50000 } });
    dispAgencia2 = (await api.llamar('POST', '/api/disponibilidades', { token: tok.agencia2, body: { id_experiencia: exp2.datos.id_experiencia, fecha: '2027-06-15', hora_inicio: '10:00', cupos_totales: 5 } })).datos.id_disponibilidad;
    assert.ok(dispAgencia1 && dispAgencia2, 'disponibilidades de prueba creadas');
});
after(async () => { backend?.detener(); await db?.end(); });

const reservar = (t, body) => api.llamar('POST', '/api/reservas', { token: t, body });

test('validaciones de la reserva interna', async () => {
    const base = { id_disponibilidad: dispAgencia1, cantidad_personas: 1, canal: 'WhatsApp' };
    assert.equal((await reservar(tok.vendedor, { ...base, id_cliente: 1, cliente_nuevo: { nombres: 'A', apellidos: 'B' } })).status, 400, 'ambos clientes');
    assert.equal((await reservar(tok.vendedor, base)).status, 400, 'sin cliente');
    assert.equal((await reservar(tok.vendedor, { ...base, id_cliente: 1, canal: 'Marketplace' })).status, 400, 'la empresa no registra canal Marketplace');
    assert.equal((await reservar(tok.vendedor, { ...base, id_cliente: 1, canal: undefined })).status, 400, 'sin canal');
    assert.equal((await reservar(tok.vendedor, { ...base, cliente_nuevo: { nombres: 'Solo nombre' } })).status, 400, 'cliente nuevo incompleto');
    assert.equal((await reservar(tok.vendedor, { ...base, id_cliente: 5 })).status, 404, 'cliente fuera de su cartera');
    assert.equal((await reservar(tok.vendedor, { ...base, id_disponibilidad: dispAgencia2, id_cliente: 1 })).status, 404, 'experiencia de otra empresa');
    assert.equal((await reservar(tok.coordinador, { ...base, id_cliente: 1 })).status, 403, 'el coordinador no registra reservas');
});

test('reserva interna con cliente existente y con cliente nuevo', async () => {
    const r1 = await reservar(tok.vendedor, { id_disponibilidad: dispAgencia1, cantidad_personas: 1, canal: 'WhatsApp', id_cliente: 1, observaciones: 'Pidió por WhatsApp' });
    assert.equal(r1.status, 201, JSON.stringify(r1.datos));
    assert.equal(r1.datos.canal, 'WhatsApp');
    assert.equal(r1.datos.creado_por, idVendedor, 'queda registrado el empleado que la creó');

    const r2 = await reservar(tok.vendedor, { id_disponibilidad: dispAgencia1, cantidad_personas: 1, canal: 'Llamada',
        cliente_nuevo: { nombres: 'PRUEBA', apellidos: 'Cliente Llamada', numero_documento: 'PRB-9001', telefono: '3001112233', email: 'Prueba.Llamada@Turisgo.test' } });
    assert.equal(r2.status, 201, JSON.stringify(r2.datos));
    assert.equal(r2.datos.cliente_nuevo, true);
    const [[cli]] = await db.query('SELECT id_agencia, email FROM cliente WHERE id_cliente = ?', [r2.datos.id_cliente]);
    assert.deepEqual([cli.id_agencia, cli.email], [1, 'prueba.llamada@turisgo.test'], 'queda en la cartera de la empresa');
    const cartera = await api.llamar('GET', '/api/clientes', { token: tok.vendedor });
    assert.ok(cartera.datos.clientes.some((c) => c.id_cliente === r2.datos.id_cliente));

    const repetido = await reservar(tok.vendedor, { id_disponibilidad: dispAgencia1, cantidad_personas: 1, canal: 'Otro',
        cliente_nuevo: { nombres: 'Otra', apellidos: 'Persona', numero_documento: 'PRB-9001' } });
    assert.equal(repetido.status, 409, 'documento ya registrado en la cartera');
    assert.equal(repetido.datos.id_cliente_existente, r2.datos.id_cliente);
});

test('misma lógica de cupos para Marketplace y empresa: sin sobreventa', async () => {
    // Quedó 1 cupo (3 - 2). Turista y vendedor compiten por él al mismo tiempo.
    const [a, b] = await Promise.all([
        reservar(tokTurista, { id_disponibilidad: dispAgencia1, cantidad_personas: 1 }),
        reservar(tok.vendedor, { id_disponibilidad: dispAgencia1, cantidad_personas: 1, canal: 'Venta directa', id_cliente: 1 })
    ]);
    assert.deepEqual([a.status, b.status].sort(), [201, 409]);
    const [[d]] = await db.query('SELECT cupos_totales, cupos_reservados FROM disponibilidad_experiencia WHERE id_disponibilidad = ?', [dispAgencia1]);
    assert.equal(d.cupos_reservados, d.cupos_totales, 'lleno, nunca por encima');
    // Otro cliente sobre el horario lleno: sin cupo
    assert.equal((await reservar(tok.vendedor, { id_disponibilidad: dispAgencia1, cantidad_personas: 1, canal: 'Otro', id_cliente: 3 })).status, 409);
    const [[d2]] = await db.query('SELECT cupos_reservados FROM disponibilidad_experiencia WHERE id_disponibilidad = ?', [dispAgencia1]);
    assert.equal(d2.cupos_reservados, d.cupos_reservados, 'los cupos no cambian');
});

test('el panel ve las reservas por canal y quién las registró; otra empresa no', async () => {
    const todas = await api.llamar('GET', '/api/reservas', { token: tok.vendedor });
    assert.ok(todas.datos.every((r) => r.id_agencia === 1));
    const internas = todas.datos.filter((r) => r.id_disponibilidad === dispAgencia1);
    assert.ok(internas.some((r) => r.canal === 'Marketplace') && internas.some((r) => r.canal === 'WhatsApp'), 'Marketplace e internas juntas en el panel');
    assert.ok(internas.filter((r) => r.canal !== 'Marketplace').every((r) => r.creado_por_nombre === 'PRUEBA Vendedor'));
    const whatsapp = await api.llamar('GET', '/api/reservas?canal=WhatsApp', { token: tok.vendedor });
    assert.ok(whatsapp.datos.length > 0 && whatsapp.datos.every((r) => r.canal === 'WhatsApp'));
    assert.equal((await api.llamar('GET', '/api/reservas?canal=Fax', { token: tok.vendedor })).status, 400);
    const ajenas = await api.llamar('GET', '/api/reservas', { token: tok.agencia2 });
    assert.ok(!ajenas.datos.some((r) => r.id_disponibilidad === dispAgencia1));
});

test('las reservas históricas no cambian', async () => {
    const [h1] = await db.query("SELECT id_reserva, canal, creado_por, estado_reserva, total FROM reserva WHERE id_reserva IN (1, 2) ORDER BY id_reserva");
    assert.deepEqual(h1.map((r) => [r.canal, r.creado_por]), [['No registrado', null], ['No registrado', null]]);
});

test('ninguna respuesta 500', () => assert.deepEqual(api.errores500(), []));
