// T8–T10: permisos por rol dentro de la empresa, aislamiento entre empresas y empleados.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');

let backend, api, db, tokAdmin;
const tok = {};          // sesiones de la agencia 1 por rol, y de la agencia 2
const empleados = {};    // id_empleado por rol (agencia 1)
const CLAVE = 'PruebaSegura2026';

before(async () => {
    await h.prepararBD();
    backend = await h.iniciarBackend(3105);
    api = h.crearCliente(backend.url);
    db = await h.conectar();
    const [[admin]] = await db.query("SELECT * FROM usuario WHERE rol='admin' LIMIT 1");
    tokAdmin = h.token(admin, 'admin');
    const login = async (email) => (await api.llamar('POST', '/api/auth/login', { body: { email, password: CLAVE } })).datos.token;

    // Agencia 1: un empleado por cargo, con acceso creado por la API
    for (const [rol, cargo] of [['administrador', 'Administrador'], ['vendedor', 'Vendedor'], ['coordinador', 'Coordinador'], ['conductor', 'Conductor']]) {
        const e = await api.llamar('POST', '/api/empleados', { token: tokAdmin, body: { id_agencia: 1, nombres: 'PRUEBA', apellidos: cargo, cargo } });
        assert.equal(e.status, 201, JSON.stringify(e.datos));
        empleados[rol] = e.datos.id_empleado;
        const acceso = await api.llamar('POST', `/api/empleados/${e.datos.id_empleado}/acceso`, { token: tokAdmin, body: { email: `prueba.${rol}@turisgo.test`, password: CLAVE } });
        assert.equal(acceso.status, 201, JSON.stringify(acceso.datos));
        assert.equal(acceso.datos.rol_empresa, rol, 'el rol se deduce del cargo');
        tok[rol] = await login(`prueba.${rol}@turisgo.test`);
    }

    // Agencia 2: su administrador
    const u2 = await api.llamar('POST', '/api/usuarios', { token: tokAdmin, body: { nombre: 'PRUEBA Agencia 2', email: 'prueba.agencia2@turisgo.test', password: CLAVE, rol: 'empresa', id_agencia: 2 } });
    assert.equal(u2.status, 201);
    tok.agencia2 = await login('prueba.agencia2@turisgo.test');
});
after(async () => { backend?.detener(); await db?.end(); });

const pedir = (rol, metodo, ruta, body) => api.llamar(metodo, ruta, { token: tok[rol] ?? rol, body });

test('permisos según el rol dentro de la empresa', async () => {
    // Vendedor: ventas y pagos; no flota ni empleados; no anula pagos
    assert.equal((await pedir('vendedor', 'GET', '/api/reservas')).status, 200);
    assert.equal((await pedir('vendedor', 'POST', '/api/vehiculos', { placa: 'PRB-V01', capacidad_pasajeros: 10 })).status, 403);
    const pago = await pedir('vendedor', 'POST', '/api/pagos', { id_servicio: 7, monto_pago: 1000, metodo_pago: 'Efectivo' });
    assert.equal(pago.status, 201);
    assert.equal((await pedir('vendedor', 'POST', `/api/pagos/${pago.datos.id_pago}/anular`, { motivo: 'Prueba de permisos de anulación' })).status, 403);
    assert.equal((await pedir('vendedor', 'GET', '/api/empleados')).status, 403);

    // Coordinador: flota y empleados (solo ver); no pagos
    const v = await pedir('coordinador', 'POST', '/api/vehiculos', { placa: 'PRB-C01', capacidad_pasajeros: 10, id_agencia: 2 });
    assert.equal(v.status, 201);
    const [[veh]] = await db.query('SELECT id_agencia FROM vehiculo WHERE id_vehiculo = ?', [v.datos.id_vehiculo]);
    assert.equal(veh.id_agencia, 1, 'la empresa crea en su agencia aunque envíe otra');
    assert.equal((await pedir('coordinador', 'POST', '/api/pagos', { id_servicio: 7, monto_pago: 1000, metodo_pago: 'Efectivo' })).status, 403);
    assert.equal((await pedir('coordinador', 'GET', '/api/empleados')).status, 200);
    assert.equal((await pedir('coordinador', 'POST', '/api/empleados', { nombres: 'X', apellidos: 'Y', cargo: 'Otro' })).status, 403);

    // Conductor: solo consulta su operación
    assert.equal((await pedir('conductor', 'GET', '/api/asignaciones')).status, 200);
    assert.equal((await pedir('conductor', 'POST', '/api/asignaciones', { id_servicio: 7, id_vehiculo: 4, id_conductor: 1 })).status, 403);
    assert.equal((await pedir('conductor', 'GET', '/api/clientes')).status, 403);
    assert.equal((await pedir('conductor', 'GET', '/api/pagos')).status, 403);

    // Administrador de la empresa: puede anular
    assert.equal((await pedir('administrador', 'POST', `/api/pagos/${pago.datos.id_pago}/anular`, { motivo: 'Prueba de permisos de anulación' })).status, 200);
});

test('aislamiento: la agencia 2 no ve ni modifica nada de la agencia 1', async () => {
    const propio = await pedir('agencia2', 'POST', '/api/vehiculos', { placa: 'PRB-A2-1', capacidad_pasajeros: 8 });
    assert.equal(propio.status, 201);
    const lista = await pedir('agencia2', 'GET', '/api/vehiculos');
    assert.ok(lista.datos.length > 0 && lista.datos.every((x) => x.id_agencia === 2), 'solo sus vehículos');
    for (const [metodo, ruta, body] of [
        ['GET', '/api/vehiculos/1'], ['PUT', '/api/vehiculos/1', { color: 'Rojo' }], ['DELETE', '/api/vehiculos/1'],
        ['GET', '/api/conductores/1'], ['DELETE', '/api/conductores/1'],
        ['GET', `/api/empleados/${empleados.vendedor}`], ['PATCH', `/api/empleados/${empleados.vendedor}/estado`, { estado_empleado: 'Inactivo' }],
        ['POST', `/api/empleados/${empleados.vendedor}/acceso`, { email: 'otra@turisgo.test', password: CLAVE }],
        ['GET', '/api/pagos/1'], ['POST', '/api/pagos/1/anular', { motivo: 'Intento desde otra empresa' }],
        ['GET', '/api/pagos/estado-cuenta?id_servicio=7'], ['POST', '/api/pagos', { id_servicio: 7, monto_pago: 1000, metodo_pago: 'Efectivo' }],
        ['GET', '/api/clientes/1'], ['PUT', '/api/clientes/1', { telefono: '1' }],
        ['POST', '/api/asignaciones', { id_servicio: 7, id_vehiculo: propio.datos.id_vehiculo, id_conductor: 1 }]
    ]) {
        assert.equal((await pedir('agencia2', metodo, ruta, body)).status, 404, `${metodo} ${ruta}`);
    }
    for (const ruta of ['/api/conductores', '/api/empleados', '/api/pagos']) {
        const r = await pedir('agencia2', 'GET', ruta);
        assert.equal(r.status, 200, ruta);
        assert.ok(r.datos.every((x) => x.id_agencia === 2), `${ruta}: solo de la agencia 2`);
    }
    const asign = await pedir('agencia2', 'GET', '/api/asignaciones');
    assert.ok(asign.datos.every((x) => x.id_agencia === 2));
    const clientes = await pedir('agencia2', 'GET', '/api/clientes');
    assert.ok(!clientes.datos.clientes.some((c) => c.id_cliente === 1), 'el cliente 1 es de la agencia 1');

    // Un servicio propio no puede usar vehículos de otra empresa
    const s2 = await pedir('agencia2', 'POST', '/api/servicios', { fecha_servicio: '2026-12-24', hora_servicio: '18:00:00', origen_ruta: 'A', destino_ruta: 'B',
        cantidad_pasajeros: 2, valor_total: 50000, id_cliente: 2, id_tipo_servicio: 2 });
    assert.equal(s2.status, 201);
    assert.equal((await pedir('agencia2', 'POST', '/api/asignaciones', { id_servicio: s2.datos.id_servicio, id_vehiculo: 1, id_conductor: 1 })).status, 404);
    const cruzada = await api.llamar('POST', '/api/asignaciones', { token: tokAdmin, body: { id_servicio: s2.datos.id_servicio, id_vehiculo: 1, id_conductor: 1 } });
    assert.equal(cruzada.datos.motivo, 'RECURSO_DE_OTRA_EMPRESA', 'tampoco el admin puede mezclar empresas');
});

test('empleados: reglas de acceso y estado', async () => {
    const otro = await pedir('administrador', 'POST', '/api/empleados', { nombres: 'PRUEBA', apellidos: 'Guía', cargo: 'Guía', id_agencia: 2 });
    assert.equal(otro.status, 201);
    const [[e]] = await db.query('SELECT id_agencia FROM empleado WHERE id_empleado = ?', [otro.datos.id_empleado]);
    assert.equal(e.id_agencia, 1, 'se registra en la agencia del usuario');
    const acceso = (id, body) => pedir('administrador', 'POST', `/api/empleados/${id}/acceso`, body);
    assert.equal((await acceso(otro.datos.id_empleado, { email: 'prueba.guia@turisgo.test', password: CLAVE })).status, 400, 'Guía requiere rol_empresa');
    assert.equal((await acceso(otro.datos.id_empleado, { email: 'prueba.vendedor@turisgo.test', password: CLAVE, rol_empresa: 'vendedor' })).status, 409, 'correo repetido');
    assert.equal((await acceso(empleados.vendedor, { email: 'nuevo@turisgo.test', password: CLAVE })).status, 409, 'ya tiene acceso');
    assert.equal((await pedir('administrador', 'PUT', `/api/empleados/${otro.datos.id_empleado}`, { id_usuario: 1 })).status, 400);
    assert.equal((await pedir('administrador', 'PATCH', `/api/empleados/${empleados.administrador}/estado`, { estado_empleado: 'Inactivo' })).status, 409, 'no se desactiva a sí mismo');
});

test('desactivar un empleado corta su sesión de inmediato', async () => {
    assert.equal((await pedir('vendedor', 'GET', '/api/reservas')).status, 200);
    assert.equal((await pedir('administrador', 'PATCH', `/api/empleados/${empleados.vendedor}/estado`, { estado_empleado: 'Inactivo' })).status, 200);
    assert.equal((await pedir('vendedor', 'GET', '/api/reservas')).status, 401, 'el token sigue vigente pero la cuenta está inactiva');
    assert.equal((await pedir('administrador', 'PATCH', `/api/empleados/${empleados.vendedor}/estado`, { estado_empleado: 'Activo' })).status, 200);
    assert.equal((await pedir('vendedor', 'GET', '/api/reservas')).status, 200);
});

test('ninguna respuesta 500', () => assert.deepEqual(api.errores500(), []));
