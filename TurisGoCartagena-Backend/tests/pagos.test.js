// Pagos: historial inmodificable, anulación trazable, saldos y concurrencia.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');

let backend, api, db, admin, tokAdmin, tokTurista;

before(async () => {
    await h.prepararBD();
    backend = await h.iniciarBackend(3101);
    api = h.crearCliente(backend.url);
    db = await h.conectar();
    [[admin]] = await db.query("SELECT * FROM usuario WHERE rol='admin' LIMIT 1");
    const [[turista]] = await db.query("SELECT * FROM usuario WHERE rol='turista' LIMIT 1");
    tokAdmin = h.token(admin, 'admin');
    tokTurista = h.token(turista, 'turista');
});
after(async () => { backend?.detener(); await db?.end(); });

const pagar = (body, t = tokAdmin) => api.llamar('POST', '/api/pagos', { token: t, body });

test('consultas y estado de cuenta', async () => {
    const lista = await api.llamar('GET', '/api/pagos', { token: tokAdmin });
    assert.equal(lista.status, 200);
    assert.ok(lista.datos.every((p) => 'estado_pago' in p));
    assert.equal((await api.llamar('GET', '/api/pagos?estado=Borrado', { token: tokAdmin })).status, 400);
    const cuenta = await api.llamar('GET', '/api/pagos/estado-cuenta?id_servicio=3', { token: tokAdmin });
    assert.equal(cuenta.status, 200);
    assert.equal(cuenta.datos.saldo_pendiente, 625000);
    assert.equal((await api.llamar('GET', '/api/pagos/estado-cuenta', { token: tokAdmin })).status, 400);
    assert.equal((await api.llamar('GET', '/api/pagos/estado-cuenta?id_reserva=999', { token: tokAdmin })).status, 404);
});

test('validaciones al registrar', async () => {
    const base = { id_servicio: 3, metodo_pago: 'Efectivo' };
    for (const [caso, body, esperado] of [
        ['dos destinos', { ...base, id_reserva: 1, monto_pago: 1000 }, 400],
        ['sin destino', { monto_pago: 1000, metodo_pago: 'Efectivo' }, 400],
        ['monto 0', { ...base, monto_pago: 0 }, 400],
        ['monto negativo', { ...base, monto_pago: -5 }, 400],
        ['tres decimales', { ...base, monto_pago: 10.123 }, 400],
        ['monto no numérico', { ...base, monto_pago: 'mil' }, 400],
        ['método no permitido', { ...base, monto_pago: 1000, metodo_pago: 'Bitcoin' }, 400],
        ['fecha inexistente', { ...base, monto_pago: 1000, fecha_pago: '2026-02-30' }, 400],
        ['fecha futura', { ...base, monto_pago: 1000, fecha_pago: '2999-01-01' }, 400],
        ['servicio inexistente', { ...base, id_servicio: 999, monto_pago: 1000 }, 404],
        ['supera el saldo', { ...base, monto_pago: 700000 }, 409],
        ['reserva cancelada', { id_reserva: 2, monto_pago: 1000, metodo_pago: 'Efectivo' }, 409]
    ]) {
        assert.equal((await pagar(body)).status, esperado, caso);
    }
    assert.equal((await pagar({ ...base, monto_pago: 1000 }, tokTurista)).status, 403, 'turista');
});

test('registrar, editar datos no monetarios, anular y conservar', async () => {
    const r = await pagar({ id_servicio: 3, monto_pago: 100000, metodo_pago: 'Nequi', registrado_por: 999, estado_pago: 'Anulado' });
    assert.equal(r.status, 201);
    assert.equal(r.datos.registrado_por, admin.id_usuario, 'registrado_por sale del token');
    assert.equal(r.datos.estado_cuenta.saldo_pendiente, 525000);
    const id = r.datos.id_pago;

    assert.equal((await api.llamar('PUT', `/api/pagos/${id}`, { token: tokAdmin, body: { referencia_pago: 'REF-B', observaciones_pago: 'ok' } })).status, 200);
    assert.equal((await api.llamar('PUT', `/api/pagos/${id}`, { token: tokAdmin, body: { monto_pago: 1 } })).status, 400);
    assert.equal((await api.llamar('PUT', `/api/pagos/${id}`, { token: tokAdmin, body: { metodo_pago: 'Cheque' } })).status, 400);
    assert.equal((await api.llamar('POST', `/api/pagos/${id}/anular`, { token: tokAdmin, body: { motivo: 'corto' } })).status, 400);

    const anulado = await api.llamar('POST', `/api/pagos/${id}/anular`, { token: tokAdmin, body: { motivo: 'Abono registrado dos veces por error' } });
    assert.equal(anulado.status, 200);
    assert.equal(anulado.datos.anulado_por, admin.id_usuario);
    assert.equal(anulado.datos.estado_cuenta.saldo_pendiente, 625000, 'el anulado no cuenta en el saldo');

    assert.equal((await api.llamar('POST', `/api/pagos/${id}/anular`, { token: tokAdmin, body: { motivo: 'Segundo intento de anular' } })).status, 409);
    assert.equal((await api.llamar('PUT', `/api/pagos/${id}`, { token: tokAdmin, body: { observaciones_pago: 'x' } })).status, 409);
    assert.equal((await api.llamar('DELETE', `/api/pagos/${id}`, { token: tokAdmin })).status, 405);
    const [[fila]] = await db.query('SELECT estado_pago, motivo_anulacion FROM pago WHERE id_pago = ?', [id]);
    assert.equal(fila.estado_pago, 'Anulado', 'el pago se conserva');
});

test('dos pagos simultáneos no superan el saldo', async () => {
    const [a, b] = await Promise.all([
        pagar({ id_servicio: 3, monto_pago: 400000, metodo_pago: 'Transferencia' }),
        pagar({ id_servicio: 3, monto_pago: 400000, metodo_pago: 'Transferencia' })
    ]);
    assert.deepEqual([a.status, b.status].sort(), [201, 409]);
});

test('la base de datos impide borrar o alterar pagos aunque se salte la API', async () => {
    await assert.rejects(db.query('DELETE FROM pago WHERE id_pago = 1'), (e) => e.errno === 1644);
    await assert.rejects(db.query('UPDATE pago SET monto_pago = 1 WHERE id_pago = 1'), (e) => e.errno === 1644);
});

test('ninguna respuesta 500', () => assert.deepEqual(api.errores500(), []));
