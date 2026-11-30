// T12: estado financiero por reserva (Pendiente / Abonada / Pagada) usando los pagos existentes.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');

let backend, api, db, tokAdmin, tokTurista, idReserva, idPagoFinal;
const tok = {};
const CLAVE = 'PruebaSegura2026';

before(async () => {
    await h.prepararBD();
    backend = await h.iniciarBackend(3108);
    api = h.crearCliente(backend.url);
    db = await h.conectar();
    const [[admin]] = await db.query("SELECT * FROM usuario WHERE rol='admin' LIMIT 1");
    const [[turista]] = await db.query("SELECT * FROM usuario WHERE rol='turista' LIMIT 1");
    tokAdmin = h.token(admin, 'admin');
    tokTurista = h.token(turista, 'turista');
    const login = async (email) => (await api.llamar('POST', '/api/auth/login', { body: { email, password: CLAVE } })).datos.token;
    for (const [rol, cargo] of [['administrador', 'Administrador'], ['vendedor', 'Vendedor'], ['coordinador', 'Coordinador']]) {
        const e = await api.llamar('POST', '/api/empleados', { token: tokAdmin, body: { id_agencia: 1, nombres: 'PRUEBA', apellidos: cargo, cargo } });
        await api.llamar('POST', `/api/empleados/${e.datos.id_empleado}/acceso`, { token: tokAdmin, body: { email: `prueba.${rol}@turisgo.test`, password: CLAVE } });
        tok[rol] = await login(`prueba.${rol}@turisgo.test`);
    }
    await api.llamar('POST', '/api/usuarios', { token: tokAdmin, body: { nombre: 'PRUEBA Agencia 2', email: 'prueba.agencia2@turisgo.test', password: CLAVE, rol: 'empresa', id_agencia: 2 } });
    tok.agencia2 = await login('prueba.agencia2@turisgo.test');

    const disp = await api.llamar('POST', '/api/disponibilidades', { token: tokAdmin, body: { id_experiencia: 1, fecha: '2027-05-10', hora_inicio: '09:00', cupos_totales: 10 } });
    const r = await api.llamar('POST', '/api/reservas', { token: tok.vendedor, body: { id_disponibilidad: disp.datos.id_disponibilidad, cantidad_personas: 2, canal: 'WhatsApp', id_cliente: 1 } });
    assert.equal(r.status, 201);
    idReserva = r.datos.id_reserva;   // 2 × 90.000 = 180.000
});
after(async () => { backend?.detener(); await db?.end(); });

const reserva = async (t = tok.vendedor) => (await api.llamar('GET', `/api/reservas/${idReserva}`, { token: t })).datos;
const pagar = (monto, t = tok.vendedor) => api.llamar('POST', '/api/pagos', { token: t, body: { id_reserva: idReserva, monto_pago: monto, metodo_pago: 'Nequi' } });

test('Pendiente -> Abonada -> Pagada, sin pagos superiores al saldo', async () => {
    let r = await reserva();
    assert.deepEqual([r.estado_financiero, r.total, r.pagado, r.saldo_pendiente], ['Pendiente', 180000, 0, 180000]);

    assert.equal((await pagar(50000)).status, 201, 'anticipo');
    r = await reserva();
    assert.deepEqual([r.estado_financiero, r.pagado, r.saldo_pendiente], ['Abonada', 50000, 130000]);

    assert.equal((await pagar(130000.01)).status, 409, 'supera el saldo por un centavo');
    const final = await pagar(130000);
    assert.equal(final.status, 201, 'pago del saldo');
    idPagoFinal = final.datos.id_pago;
    r = await reserva();
    assert.deepEqual([r.estado_financiero, r.pagado, r.saldo_pendiente, r.excedente], ['Pagada', 180000, 0, 0]);
    assert.equal((await pagar(1)).status, 409, 'ya no tiene saldo');
});

test('anular un pago devuelve la reserva a Abonada y conserva el historial', async () => {
    assert.equal((await api.llamar('POST', `/api/pagos/${idPagoFinal}/anular`, { token: tok.vendedor, body: { motivo: 'El vendedor no puede anular' } })).status, 403);
    const anulado = await api.llamar('POST', `/api/pagos/${idPagoFinal}/anular`, { token: tok.administrador, body: { motivo: 'Transferencia rechazada por el banco' } });
    assert.equal(anulado.status, 200);
    assert.equal(anulado.datos.estado_cuenta.estado_financiero, 'Abonada');
    const r = await reserva();
    assert.deepEqual([r.estado_financiero, r.saldo_pendiente], ['Abonada', 130000]);
    const cuenta = await api.llamar('GET', `/api/pagos/estado-cuenta?id_reserva=${idReserva}`, { token: tok.vendedor });
    assert.equal(cuenta.datos.pagos.length, 2, 'el pago anulado sigue en el historial');
    assert.ok(cuenta.datos.pagos.some((p) => p.estado_pago === 'Anulado' && p.motivo_anulacion));
});

test('permisos y aislamiento', async () => {
    assert.equal((await pagar(1000, tok.coordinador)).status, 403, 'el coordinador no registra pagos');
    assert.equal((await reserva(tok.coordinador)).estado_financiero, 'Abonada', 'pero sí ve el estado');
    assert.equal((await pagar(1000, tok.agencia2)).status, 404, 'otra empresa');
    assert.equal((await api.llamar('GET', `/api/pagos/estado-cuenta?id_reserva=${idReserva}`, { token: tok.agencia2 })).status, 404);
    assert.equal((await pagar(1000, tokTurista)).status, 403, 'el turista no registra pagos');
});

test('el turista ve el estado financiero en Mis reservas', async () => {
    const mias = await api.llamar('GET', '/api/reservas', { token: tokTurista });
    assert.equal(mias.status, 200);
    assert.ok(mias.datos.every((r) => ['Pendiente', 'Abonada', 'Pagada'].includes(r.estado_financiero) && 'saldo_pendiente' in r));
});

test('histórico: sobrepago sin saldo negativo y pagos intactos', async () => {
    const r1 = (await api.llamar('GET', '/api/reservas/1', { token: tokAdmin })).datos;
    assert.deepEqual([r1.estado_financiero, r1.saldo_pendiente, r1.excedente], ['Pagada', 0, 5000], 'INC-002 se informa como excedente');
    const [[p8]] = await db.query('SELECT monto_pago, estado_pago FROM pago WHERE id_pago = 8');
    assert.deepEqual([Number(p8.monto_pago), p8.estado_pago], [175000, 'Vigente']);
    const cuenta = await api.llamar('GET', '/api/pagos/estado-cuenta?id_reserva=1', { token: tokAdmin });
    assert.ok(cuenta.datos.saldo_pendiente >= 0, 'nunca negativo');
});

test('ninguna respuesta 500', () => assert.deepEqual(api.errores500(), []));
