// Correcciones de la revisión final del backend (26-nov):
//  - Servicios: validación de datos y cliente dentro de la cartera de la empresa.
//  - Clientes: al editar, la empresa solo asigna vendedores propios.
//  - Reservas: una completada no se cancela; reactivar o aumentar no aparta cupos en
//    horarios vencidos o inactivos; observaciones inválidas no producen un error 500.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');

let backend, api, db, tokAdmin, tokEmpresa;

before(async () => {
    await h.prepararBD();
    backend = await h.iniciarBackend(3130);
    api = h.crearCliente(backend.url);
    db = await h.conectar();
    const [[admin]] = await db.query("SELECT * FROM usuario WHERE rol='admin' LIMIT 1");
    // Administrador de la empresa 1 (cuenta existente en la copia de prueba)
    const [[empresa]] = await db.query("SELECT * FROM usuario WHERE rol='empresa' AND id_agencia = 1 AND rol_empresa = 'administrador' LIMIT 1");
    tokAdmin = h.token(admin, 'admin');
    tokEmpresa = h.token(empresa, 'empresa');
});
after(async () => { backend?.detener(); await db?.end(); });

const como = (tok) => (metodo, ruta, body) => api.llamar(metodo, ruta, { token: tok, body });
const admin = () => como(tokAdmin);
const empresa = () => como(tokEmpresa);

const SERVICIO = { fecha_servicio: '2026-12-21', hora_servicio: '10:00', origen_ruta: 'Aeropuerto', destino_ruta: 'Bocagrande',
    cantidad_pasajeros: 3, valor_total: 120000, id_cliente: 3, id_tipo_servicio: 2, estado_servicio: 'Programado' };

test('servicios: la empresa solo usa clientes de su cartera', async () => {
    // El cliente 5 no tiene relación con la empresa 1 (sin registro, reservas ni servicios con ella)
    const ajeno = await empresa()('POST', '/api/servicios', { ...SERVICIO, id_cliente: 5 });
    assert.equal(ajeno.status, 404);

    const propio = await empresa()('POST', '/api/servicios', SERVICIO);
    assert.equal(propio.status, 201);
    const id = propio.datos.id_servicio;
    const [[guardado]] = await db.query('SELECT id_agencia, id_cliente FROM servicio WHERE id_servicio = ?', [id]);
    assert.deepEqual({ ...guardado }, { id_agencia: 1, id_cliente: 3 });

    assert.equal((await empresa()('PUT', `/api/servicios/${id}`, { id_cliente: 5 })).status, 404);
    assert.equal((await empresa()('PUT', `/api/servicios/${id}`, { id_cliente: 1 })).status, 200);
    // La empresa no puede mover el servicio a otra agencia (el campo se ignora)
    assert.equal((await empresa()('PUT', `/api/servicios/${id}`, { id_agencia: 2, observaciones: 'nota' })).status, 200);
    const [[despues]] = await db.query('SELECT id_agencia, id_cliente FROM servicio WHERE id_servicio = ?', [id]);
    assert.deepEqual({ ...despues }, { id_agencia: 1, id_cliente: 1 });

    // El administrador de la plataforma no tiene filtro de cartera
    assert.equal((await admin()('POST', '/api/servicios', { ...SERVICIO, id_cliente: 5, id_agencia: 4 })).status, 201);
});

test('servicios: datos inválidos responden 400, no 500', async () => {
    const casos = [
        { fecha_servicio: '2026-02-30' }, { fecha_servicio: '21/12/2026' }, { hora_servicio: '25:00' },
        { cantidad_pasajeros: 0 }, { cantidad_pasajeros: 2.5 }, { valor_total: 'abc' }, { valor_total: -1 },
        { origen_ruta: 'x'.repeat(101) }, { id_tipo_servicio: 'dos' }, { estado_servicio: 'x'.repeat(60) }
    ];
    for (const caso of casos) {
        const r = await empresa()('POST', '/api/servicios', { ...SERVICIO, ...caso });
        assert.equal(r.status, 400, JSON.stringify(caso));
        assert.equal((await empresa()('PUT', '/api/servicios/7', caso)).status, 400, `PUT ${JSON.stringify(caso)}`);
    }
    // Referencias inexistentes (llave foránea): 400
    assert.equal((await empresa()('POST', '/api/servicios', { ...SERVICIO, id_tipo_servicio: 999 })).status, 400);
    assert.equal((await admin()('POST', '/api/servicios', { ...SERVICIO, id_cliente: 9999, id_agencia: 1 })).status, 400);
    assert.equal(api.errores500().length, 0, JSON.stringify(api.errores500()));
});

test('clientes: al editar, la empresa solo asigna vendedores propios', async () => {
    const [v] = await db.query("INSERT INTO vendedor (id_agencia, nombres, apellidos, estado_vendedor) VALUES (2, 'PRUEBA', 'Vendedor ajeno', 'Activo')");
    assert.equal((await empresa()('PUT', '/api/clientes/3', { id_vendedor: v.insertId })).status, 400);
    assert.equal((await empresa()('PUT', '/api/clientes/3', { id_vendedor: 2 })).status, 200);
    assert.equal((await empresa()('PUT', '/api/clientes/3', { id_vendedor: null })).status, 200);
    const [[c]] = await db.query('SELECT id_vendedor FROM cliente WHERE id_cliente = 3');
    assert.equal(c.id_vendedor, null);
});

let horariosCreados = 0;
async function horarioFuturo(cupos = 10) {
    horariosCreados += 1;
    const r = await admin()('POST', '/api/disponibilidades', { id_experiencia: 1, fecha: '2027-03-10', hora_inicio: `${String(8 + horariosCreados).padStart(2, '0')}:00`, cupos_totales: cupos });
    assert.equal(r.status, 201, JSON.stringify(r.datos));
    return r.datos.id_disponibilidad;
}
const cupos = async (id) => (await db.query('SELECT cupos_reservados FROM disponibilidad_experiencia WHERE id_disponibilidad = ?', [id]))[0][0].cupos_reservados;

test('reservas: una reserva completada no se cancela', async () => {
    const d = await horarioFuturo();
    const r = await empresa()('POST', '/api/reservas', { id_disponibilidad: d, cantidad_personas: 2, canal: 'WhatsApp', id_cliente: 3 });
    assert.equal(r.status, 201);
    const id = r.datos.id_reserva;
    assert.equal((await empresa()('PUT', `/api/reservas/${id}`, { estado_reserva: 'Confirmada' })).status, 200);
    assert.equal((await empresa()('PUT', `/api/reservas/${id}`, { estado_reserva: 'Completada' })).status, 200);
    const cancelar = await empresa()('DELETE', `/api/reservas/${id}`);
    assert.equal(cancelar.status, 409);
    const [[guardada]] = await db.query('SELECT estado_reserva FROM reserva WHERE id_reserva = ?', [id]);
    assert.equal(guardada.estado_reserva, 'Completada');
    assert.equal(await cupos(d), 2, 'los cupos de una reserva completada no se liberan');
    // Cancelar una pendiente sigue funcionando
    const otra = await empresa()('POST', '/api/reservas', { id_disponibilidad: d, cantidad_personas: 1, canal: 'Llamada', id_cliente: 1 });
    assert.equal((await empresa()('DELETE', `/api/reservas/${otra.datos.id_reserva}`, { motivo: 'Cancelación de prueba' })).status, 200);
    assert.equal(await cupos(d), 2);
});

test('reservas: no se apartan cupos nuevos en horarios vencidos o inactivos', async () => {
    // Reserva 2: cancelada en el horario 1, que ya pasó (15-nov). Reserva 1: pendiente en ese horario.
    const antes = await cupos(1);
    const reactivar = await admin()('PUT', '/api/reservas/2', { estado_reserva: 'Pendiente' });
    assert.equal(reactivar.status, 409);
    assert.equal(reactivar.datos.motivo, 'HORARIO_VENCIDO');
    assert.equal((await admin()('PUT', '/api/reservas/1', { cantidad_personas: 3 })).datos.motivo, 'HORARIO_VENCIDO');
    assert.equal(await cupos(1), antes);
    // Lo que no aparta cupos sigue permitido en un horario vencido
    assert.equal((await admin()('PUT', '/api/reservas/1', { estado_reserva: 'Confirmada' })).status, 200);

    // Horario futuro pero inactivo
    const d = await horarioFuturo();
    const r = await empresa()('POST', '/api/reservas', { id_disponibilidad: d, cantidad_personas: 1, canal: 'Venta directa', id_cliente: 3 });
    const id = r.datos.id_reserva;
    assert.equal((await empresa()('DELETE', `/api/reservas/${id}`, { motivo: 'Cancelación de prueba' })).status, 200);
    assert.equal((await admin()('PUT', `/api/disponibilidades/${d}`, { estado_disponibilidad: 'Inactiva' })).status, 200);
    assert.equal((await empresa()('PUT', `/api/reservas/${id}`, { estado_reserva: 'Pendiente' })).status, 409);
    assert.equal(await cupos(d), 0);
    // Al volver a activarlo, la reactivación funciona
    assert.equal((await admin()('PUT', `/api/disponibilidades/${d}`, { estado_disponibilidad: 'Activa' })).status, 200);
    assert.equal((await empresa()('PUT', `/api/reservas/${id}`, { estado_reserva: 'Pendiente' })).status, 200);
    assert.equal(await cupos(d), 1);
});

test('reservas: observaciones inválidas responden 400', async () => {
    assert.equal((await admin()('PUT', '/api/reservas/1', { observaciones: { a: 1 } })).status, 400);
    assert.equal((await admin()('PUT', '/api/reservas/1', { observaciones: 'x'.repeat(2001) })).status, 400);
    assert.equal((await admin()('PUT', '/api/reservas/1', { observaciones: 'Nota válida' })).status, 200);
    assert.equal(api.errores500().length, 0, JSON.stringify(api.errores500()));
});
