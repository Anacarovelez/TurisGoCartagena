// T14: flujo integral Marketplace -> panel de la empresa -> pagos -> el turista ve el estado.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');

let backend, api, db, tokAdmin, idReserva, idDisp;
const tok = {};
const CLAVE = 'PruebaSegura2026';

before(async () => {
    await h.prepararBD();
    backend = await h.iniciarBackend(3112);
    api = h.crearCliente(backend.url);
    db = await h.conectar();
    const [[admin]] = await db.query("SELECT * FROM usuario WHERE rol='admin' LIMIT 1");
    tokAdmin = h.token(admin, 'admin');
    const login = async (email) => (await api.llamar('POST', '/api/auth/login', { body: { email, password: CLAVE } })).datos.token;
    for (const [rol, cargo] of [['vendedor', 'Vendedor'], ['administrador', 'Administrador']]) {
        const e = await api.llamar('POST', '/api/empleados', { token: tokAdmin, body: { id_agencia: 1, nombres: 'PRUEBA', apellidos: cargo, cargo } });
        await api.llamar('POST', `/api/empleados/${e.datos.id_empleado}/acceso`, { token: tokAdmin, body: { email: `prueba.${rol}@turisgo.test`, password: CLAVE } });
        tok[rol] = await login(`prueba.${rol}@turisgo.test`);
    }
    await api.llamar('POST', '/api/usuarios', { token: tokAdmin, body: { nombre: 'PRUEBA Agencia 2', email: 'prueba.agencia2@turisgo.test', password: CLAVE, rol: 'empresa', id_agencia: 2 } });
    tok.agencia2 = await login('prueba.agencia2@turisgo.test');
    tok.turista = (await api.llamar('POST', '/api/auth/registro', { body: { acepta_tratamiento_datos: true, acepta_terminos: true, nombres: 'PRUEBA', apellidos: 'Viajero Demo', email: 'prueba.demo@turisgo.test', password: CLAVE } })).datos.token;
    idDisp = (await api.llamar('POST', '/api/disponibilidades', { token: tokAdmin, body: { id_experiencia: 1, fecha: '2027-01-20', hora_inicio: '08:00', cupos_totales: 12 } })).datos.id_disponibilidad;
});
after(async () => { backend?.detener(); await db?.end(); });

const vistaTurista = async () => (await api.llamar('GET', '/api/reservas', { token: tok.turista })).datos.find((r) => r.id_reserva === idReserva);
const vistaEmpresa = async () => (await api.llamar('GET', '/api/reservas', { token: tok.vendedor })).datos.find((r) => r.id_reserva === idReserva);

test('1. el turista reserva en el Marketplace', async () => {
    const horarios = await api.llamar('GET', '/api/disponibilidades?id_experiencia=1&futuras=1');
    assert.ok(horarios.datos.some((d) => d.id_disponibilidad === idDisp));
    const r = await api.llamar('POST', '/api/reservas', { token: tok.turista, body: { id_disponibilidad: idDisp, id_experiencia: 1, cantidad_personas: 3 } });
    assert.equal(r.status, 201);
    idReserva = r.datos.id_reserva;  // 3 × 90.000 = 270.000
    const v = await vistaTurista();
    assert.deepEqual([v.estado_reserva, v.estado_financiero, v.saldo_pendiente], ['Pendiente', 'Pendiente', 270000]);
});

test('2. la reserva aparece en el panel de la empresa dueña, no en el de otra', async () => {
    const e = await vistaEmpresa();
    assert.ok(e, 'visible para la agencia 1');
    assert.deepEqual([e.canal, e.estado_reserva], ['Marketplace', 'Pendiente']);
    const otra = await api.llamar('GET', '/api/reservas', { token: tok.agencia2 });
    assert.ok(!otra.datos.some((r) => r.id_reserva === idReserva), 'invisible para la agencia 2');
    assert.equal((await api.llamar('PUT', `/api/reservas/${idReserva}`, { token: tok.agencia2, body: { estado_reserva: 'Confirmada' } })).status, 404);
});

test('3. la empresa confirma y registra un anticipo; el turista lo ve', async () => {
    assert.equal((await api.llamar('PUT', `/api/reservas/${idReserva}`, { token: tok.vendedor, body: { estado_reserva: 'Completada' } })).status, 409, 'no se completa sin confirmar');
    assert.equal((await api.llamar('PUT', `/api/reservas/${idReserva}`, { token: tok.vendedor, body: { estado_reserva: 'Confirmada' } })).status, 200);
    const anticipo = await api.llamar('POST', '/api/pagos', { token: tok.vendedor, body: { id_reserva: idReserva, monto_pago: 100000, metodo_pago: 'Transferencia', referencia_pago: 'ANT-DEMO' } });
    assert.equal(anticipo.status, 201);
    const v = await vistaTurista();
    assert.deepEqual([v.estado_reserva, v.estado_financiero, v.pagado, v.saldo_pendiente], ['Confirmada', 'Abonada', 100000, 170000]);
});

test('4. pago del saldo y cierre del servicio', async () => {
    assert.equal((await api.llamar('POST', '/api/pagos', { token: tok.vendedor, body: { id_reserva: idReserva, monto_pago: 170000.5, metodo_pago: 'Efectivo' } })).status, 409, 'no supera el saldo');
    assert.equal((await api.llamar('POST', '/api/pagos', { token: tok.vendedor, body: { id_reserva: idReserva, monto_pago: 170000, metodo_pago: 'Efectivo' } })).status, 201);
    assert.equal((await api.llamar('PUT', `/api/reservas/${idReserva}`, { token: tok.vendedor, body: { estado_reserva: 'Completada' } })).status, 200);
    const v = await vistaTurista();
    assert.deepEqual([v.estado_reserva, v.estado_financiero, v.saldo_pendiente], ['Completada', 'Pagada', 0]);
    assert.equal((await api.llamar('PUT', `/api/reservas/${idReserva}`, { token: tok.administrador, body: { estado_reserva: 'Cancelada' } })).status, 409, 'una reserva completada es final');
});

test('5. trazabilidad: quién registró cada pago y cupos coherentes', async () => {
    const cuenta = await api.llamar('GET', `/api/pagos/estado-cuenta?id_reserva=${idReserva}`, { token: tok.administrador });
    assert.equal(cuenta.datos.pagos.length, 2);
    assert.ok(cuenta.datos.pagos.every((p) => p.registrado_por_nombre === 'PRUEBA Vendedor'));
    const [[d]] = await db.query('SELECT cupos_reservados FROM disponibilidad_experiencia WHERE id_disponibilidad = ?', [idDisp]);
    assert.equal(d.cupos_reservados, 3);
});

test('ninguna respuesta 500', () => assert.deepEqual(api.errores500(), []));
