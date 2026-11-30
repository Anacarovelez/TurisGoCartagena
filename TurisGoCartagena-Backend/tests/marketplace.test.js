// T13: reservas desde el Marketplace con la lógica central de cupos.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');

let backend, api, db, tokAdmin;
const tok = {};
const CLAVE = 'PruebaSegura2026';
let futura, pasada, agotable, otraExperiencia;

before(async () => {
    await h.prepararBD();
    backend = await h.iniciarBackend(3110);
    api = h.crearCliente(backend.url);
    db = await h.conectar();
    const [[admin]] = await db.query("SELECT * FROM usuario WHERE rol='admin' LIMIT 1");
    tokAdmin = h.token(admin, 'admin');
    for (const nombre of ['ana', 'luis']) {
        const r = await api.llamar('POST', '/api/auth/registro', { body: { acepta_tratamiento_datos: true, acepta_terminos: true, nombres: 'PRUEBA', apellidos: nombre, email: `prueba.${nombre}@turisgo.test`, password: CLAVE } });
        tok[nombre] = r.datos.token;
    }
    const crearDisp = async (body) => (await api.llamar('POST', '/api/disponibilidades', { token: tokAdmin, body })).datos.id_disponibilidad;
    futura = await crearDisp({ id_experiencia: 1, fecha: '2027-07-01', hora_inicio: '09:00', cupos_totales: 10 });
    // La API ya no permite crear horarios pasados: se simula uno histórico directamente en la copia de prueba
    [{ insertId: pasada }] = await db.query("INSERT INTO disponibilidad_experiencia (id_experiencia, fecha, hora_inicio, cupos_totales) VALUES (1, '2025-01-10', '09:00', 10)");
    agotable = await crearDisp({ id_experiencia: 1, fecha: '2027-07-02', hora_inicio: '09:00', cupos_totales: 4 });
    otraExperiencia = await crearDisp({ id_experiencia: 2, fecha: '2027-07-03', hora_inicio: '09:00', cupos_totales: 5 });
});
after(async () => { backend?.detener(); await db?.end(); });

const reservar = (t, body) => api.llamar('POST', '/api/reservas', { token: t, body });

test('detalle: experiencia y solo horarios reservables', async () => {
    const exp = await api.llamar('GET', '/api/tours/1');
    assert.equal(exp.status, 200);
    assert.ok(exp.datos.nombre_agencia && exp.datos.precio_por_persona !== undefined);
    const horarios = await api.llamar('GET', '/api/disponibilidades?id_experiencia=1&futuras=1');
    const ids = horarios.datos.map((d) => d.id_disponibilidad);
    assert.ok(ids.includes(futura) && ids.includes(agotable), 'muestra los futuros con cupo');
    assert.ok(!ids.includes(pasada) && !ids.includes(1), 'oculta los horarios pasados');
    assert.ok(horarios.datos.every((d) => d.id_experiencia === 1), 'solo de esa experiencia');
    assert.equal((await api.llamar('GET', '/api/disponibilidades?id_experiencia=abc')).status, 400);
});

test('validaciones de la reserva', async () => {
    assert.equal((await api.llamar('POST', '/api/reservas', { body: { id_disponibilidad: futura, cantidad_personas: 1 } })).status, 401, 'sin sesión');
    for (const cantidad of [0, -1, 1.5, 'dos']) {
        assert.equal((await reservar(tok.ana, { id_disponibilidad: futura, cantidad_personas: cantidad })).status, 400, `personas: ${cantidad}`);
    }
    const vencida = await reservar(tok.ana, { id_disponibilidad: pasada, cantidad_personas: 1 });
    assert.deepEqual([vencida.status, vencida.datos.motivo], [409, 'HORARIO_VENCIDO'], 'fecha pasada, rechazada en el backend');
    assert.equal((await reservar(tok.ana, { id_disponibilidad: 1, cantidad_personas: 1 })).status, 409, 'la disponibilidad histórica también ya pasó');
    assert.equal((await reservar(tok.ana, { id_disponibilidad: futura, cantidad_personas: 11 })).status, 409, 'más personas que cupos');
    assert.equal((await reservar(tok.ana, { id_disponibilidad: otraExperiencia, id_experiencia: 1, cantidad_personas: 1 })).status, 400, 'horario de otra experiencia');
    assert.equal((await reservar(tok.ana, { id_disponibilidad: 99999, cantidad_personas: 1 })).status, 404);
});

test('reserva con distintos números de personas, canal Marketplace y total correcto', async () => {
    const [[exp]] = await db.query('SELECT precio_por_persona FROM experiencia WHERE id_experiencia = 1');
    for (const personas of [1, 3]) {
        const r = await reservar(tok.ana, { id_disponibilidad: futura, id_experiencia: 1, cantidad_personas: personas, canal: 'WhatsApp' });
        assert.equal(r.status, 201, JSON.stringify(r.datos));
        assert.equal(r.datos.canal, 'Marketplace');
        assert.equal(r.datos.total, Number(exp.precio_por_persona) * personas);
    }
    const mias = await api.llamar('GET', '/api/reservas', { token: tok.ana });
    assert.equal(mias.datos.filter((r) => r.id_disponibilidad === futura).length, 2, 'aparecen en Mis reservas');
});

test('envíos repetidos no duplican la reserva', async () => {
    const cuerpo = { id_disponibilidad: futura, cantidad_personas: 2 };
    const [a, b] = await Promise.all([reservar(tok.luis, cuerpo), reservar(tok.luis, cuerpo)]);
    assert.deepEqual([a.status, b.status].sort(), [200, 201], 'uno crea y el otro devuelve la misma');
    assert.equal(a.datos.id_reserva, b.datos.id_reserva);
    assert.ok([a, b].some((x) => x.datos.duplicada === true));
    const tercero = await reservar(tok.luis, cuerpo);
    assert.equal(tercero.datos.id_reserva, a.datos.id_reserva, 'un reintento posterior tampoco duplica');
    const [[n]] = await db.query('SELECT COUNT(*) n FROM reserva WHERE id_disponibilidad = ? AND cantidad_personas = 2', [futura]);
    assert.equal(n.n, 1);
});

test('competencia por los últimos cupos y disponibilidad agotada', async () => {
    // 4 cupos: Ana pide 3 y Luis pide 2 al mismo tiempo -> solo uno entra
    const [a, b] = await Promise.all([
        reservar(tok.ana, { id_disponibilidad: agotable, cantidad_personas: 3 }),
        reservar(tok.luis, { id_disponibilidad: agotable, cantidad_personas: 2 })
    ]);
    assert.deepEqual([a.status, b.status].sort(), [201, 409]);
    const [[d]] = await db.query('SELECT cupos_totales, cupos_reservados FROM disponibilidad_experiencia WHERE id_disponibilidad = ?', [agotable]);
    assert.ok(d.cupos_reservados <= d.cupos_totales, 'nunca hay sobreventa');
    const restante = d.cupos_totales - d.cupos_reservados;
    const quien = a.status === 201 ? tok.luis : tok.ana;
    assert.equal((await reservar(quien, { id_disponibilidad: agotable, cantidad_personas: restante })).status, 201, 'toma el resto');
    assert.equal((await reservar(tok.ana, { id_disponibilidad: agotable, cantidad_personas: 1 })).status, 409, 'agotada');
    const horarios = await api.llamar('GET', '/api/disponibilidades?id_experiencia=1&futuras=1');
    assert.ok(!horarios.datos.some((x) => x.id_disponibilidad === agotable), 'la agotada desaparece del Marketplace');
});

test('la empresa tampoco reserva horarios pasados (misma lógica central)', async () => {
    const r = await reservar(tokAdmin, { id_disponibilidad: pasada, cantidad_personas: 1, canal: 'Llamada', id_cliente: 1 });
    assert.equal(r.datos.motivo, 'HORARIO_VENCIDO');
});

test('históricos intactos', async () => {
    const [filas] = await db.query("SELECT canal, estado_reserva FROM reserva WHERE id_reserva IN (1, 2) ORDER BY id_reserva");
    assert.deepEqual(filas.map((f) => f.canal), ['No registrado', 'No registrado']);
});

test('ninguna respuesta 500', () => assert.deepEqual(api.errores500(), []));
