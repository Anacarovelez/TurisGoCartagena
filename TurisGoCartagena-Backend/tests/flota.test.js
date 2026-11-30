// Flota: asignaciones (reglas de negocio), vehículos y CORS.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');

let backend, api, db, tok;

before(async () => {
    await h.prepararBD();
    backend = await h.iniciarBackend(3102);
    api = h.crearCliente(backend.url);
    db = await h.conectar();
    const [[admin]] = await db.query("SELECT * FROM usuario WHERE rol='admin' LIMIT 1");
    tok = h.token(admin, 'admin');
});
after(async () => { backend?.detener(); await db?.end(); });

const asignar = (body) => api.llamar('POST', '/api/asignaciones', { token: tok, body });
const servicio = async (fecha, hora, pax) => (await api.llamar('POST', '/api/servicios', { token: tok, body: {
    fecha_servicio: fecha, hora_servicio: hora, origen_ruta: 'Prueba', destino_ruta: 'Prueba', cantidad_pasajeros: pax,
    valor_total: 100000, id_cliente: 1, id_tipo_servicio: 2, id_agencia: 1, estado_servicio: 'Programado' } })).datos.id_servicio;

test('reglas de asignación', async () => {
    const a = await asignar({ id_servicio: 7, id_vehiculo: 4, id_conductor: 1 });
    assert.equal(a.status, 201);
    const motivo = async (body) => (await asignar(body)).datos.motivo;
    assert.equal(await motivo({ id_servicio: 7, id_vehiculo: 2, id_conductor: 3 }), 'SERVICIO_YA_ASIGNADO');
    assert.equal(await motivo({ id_servicio: 1, id_vehiculo: 2, id_conductor: 3 }), 'SERVICIO_CERRADO');
    const grande = await servicio('2026-12-20', '07:00:00', 15);
    assert.equal(await motivo({ id_servicio: grande, id_vehiculo: 5, id_conductor: 3 }), 'CAPACIDAD_INSUFICIENTE');
    assert.equal(await motivo({ id_servicio: grande, id_vehiculo: 2, id_conductor: 5 }), 'CONDUCTOR_INACTIVO');
    // El servicio 5 es de la agencia 4 y los vehículos de la agencia 1
    assert.equal(await motivo({ id_servicio: 5, id_vehiculo: 2, id_conductor: 3 }), 'RECURSO_DE_OTRA_EMPRESA');
    const futuro = await servicio('2027-01-10', '10:00:00', 4);
    assert.equal(await motivo({ id_servicio: futuro, id_vehiculo: 3, id_conductor: 2 }), 'LICENCIA_VENCIDA');
    const mismaHora = await servicio('2026-11-15', '09:00:00', 2);
    assert.equal(await motivo({ id_servicio: mismaHora, id_vehiculo: 4, id_conductor: 3 }), 'RECURSO_OCUPADO');
    assert.equal(await motivo({ id_servicio: mismaHora, id_vehiculo: 2, id_conductor: 1 }), 'RECURSO_OCUPADO');
    assert.equal((await asignar({ id_servicio: mismaHora, id_vehiculo: 2, id_conductor: 3 })).status, 201);
    assert.equal((await asignar({ id_servicio: futuro, id_vehiculo: 999, id_conductor: 1 })).status, 404);
    assert.equal((await asignar({ id_servicio: 7 })).status, 400);

    // Editar una asignación antigua no exige reglas nuevas; cambiar recursos sí
    assert.equal((await api.llamar('PUT', '/api/asignaciones/5', { token: tok, body: { observaciones_asignacion: 'nota' } })).status, 200);
    assert.equal((await api.llamar('PUT', '/api/asignaciones/5', { token: tok, body: { id_vehiculo: 2 } })).datos.motivo, 'RECURSO_DE_OTRA_EMPRESA');
    const aGrande = await asignar({ id_servicio: grande, id_vehiculo: 3, id_conductor: 3 });
    assert.equal(aGrande.status, 201);
    assert.equal((await api.llamar('PUT', `/api/asignaciones/${aGrande.datos.id_asignacion}`, { token: tok, body: { id_vehiculo: 4 } })).status, 409, 'capacidad 10 < 15');
    assert.equal((await api.llamar('PUT', `/api/asignaciones/${aGrande.datos.id_asignacion}`, { token: tok, body: { id_vehiculo: 1 } })).status, 200);
    assert.equal((await api.llamar('PUT', `/api/asignaciones/${a.datos.id_asignacion}`, { token: tok, body: { id_servicio: 5 } })).status, 400);
});

test('vehículos: campos explícitos y validaciones', async () => {
    const nuevo = await api.llamar('POST', '/api/vehiculos', { token: tok, body: { placa: 'tgc-777', capacidad_pasajeros: 12, id_agencia: 1, id_vehiculo: 999 } });
    assert.equal(nuevo.status, 201);
    assert.notEqual(nuevo.datos.id_vehiculo, 999, 'no acepta un ID impuesto');
    const [[v]] = await db.query('SELECT placa, estado_vehiculo FROM vehiculo WHERE id_vehiculo = ?', [nuevo.datos.id_vehiculo]);
    assert.deepEqual([v.placa, v.estado_vehiculo], ['TGC-777', 'Activo']);
    assert.equal((await api.llamar('POST', '/api/vehiculos', { token: tok, body: { placa: 'ABC123', capacidad_pasajeros: 10, id_agencia: 1 } })).status, 409);
    assert.equal((await api.llamar('POST', '/api/vehiculos', { token: tok, body: { placa: 'XYZ999', id_agencia: 1 } })).status, 400);
    assert.equal((await api.llamar('POST', '/api/vehiculos', { token: tok, body: { placa: 'XYZ998', capacidad_pasajeros: 10, anio: 1800, id_agencia: 1 } })).status, 400);
    assert.equal((await api.llamar('PUT', '/api/vehiculos/6', { token: tok, body: { estado_vehiculo: 'En mantenimiento' } })).status, 200);
    assert.equal((await api.llamar('PUT', '/api/vehiculos/6', { token: tok, body: {} })).status, 400);
    assert.equal((await api.llamar('DELETE', '/api/vehiculos/2', { token: tok })).status, 409);
    const fut = await servicio('2027-02-01', '08:00:00', 2);
    assert.equal((await asignar({ id_servicio: fut, id_vehiculo: 6, id_conductor: 1 })).datos.motivo, 'VEHICULO_INACTIVO');
});

test('CORS solo para el frontend autorizado', async () => {
    const pre = (origen) => fetch(`${backend.url}/api/tours`, { method: 'OPTIONS', headers: { Origin: origen, 'Access-Control-Request-Method': 'GET' } });
    assert.equal((await pre('http://localhost:5173')).headers.get('access-control-allow-origin'), 'http://localhost:5173');
    assert.equal((await pre('http://sitio-malicioso.example')).headers.get('access-control-allow-origin'), null);
});

test('ninguna respuesta 500', () => assert.deepEqual(api.errores500(), []));
