// Migración 003: recursos por agencia, empleados, rol en la empresa y canal de reservas.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');

let backend, api, db, tokAdmin, turista;
const CLAVE = 'PruebaSegura2026';

before(async () => {
    await h.prepararBD();
    backend = await h.iniciarBackend(3104);
    api = h.crearCliente(backend.url);
    db = await h.conectar();
    const [[admin]] = await db.query("SELECT * FROM usuario WHERE rol='admin' LIMIT 1");
    tokAdmin = h.token(admin, 'admin');
    [[turista]] = await db.query("SELECT * FROM usuario WHERE rol='turista' LIMIT 1");
});
after(async () => { backend?.detener(); await db?.end(); });

test('datos existentes tras la migración', async () => {
    const [[r]] = await db.query(`SELECT
        (SELECT COUNT(*) FROM vehiculo WHERE id_agencia <> 1) + (SELECT COUNT(*) FROM conductor WHERE id_agencia <> 1)
          + (SELECT COUNT(*) FROM vendedor WHERE id_agencia <> 1) AS fuera_de_agencia_1,
        (SELECT COUNT(*) FROM vendedor) AS vendedores,
        (SELECT COUNT(*) FROM empleado WHERE cargo = 'Vendedor' AND id_vendedor_origen IS NOT NULL) AS empleados_vendedores,
        (SELECT COUNT(*) FROM reserva WHERE canal = 'No registrado' AND creado_por IS NULL) AS reservas_historicas,
        (SELECT COUNT(*) FROM reserva WHERE canal = 'No registrado' AND creado_por IS NOT NULL) AS no_registrado_con_autor,
        (SELECT COUNT(*) FROM reserva WHERE canal IS NULL) AS sin_canal`);
    assert.equal(Number(r.fuera_de_agencia_1), 0);
    assert.equal(Number(r.empleados_vendedores), Number(r.vendedores));
    // Las reservas anteriores a la 003 quedaron como "No registrado" y sin autor; las nuevas
    // (creadas después en la base real) tienen su canal. Ninguna mezcla ambas cosas.
    assert.ok(Number(r.reservas_historicas) >= 1, 'existen reservas históricas');
    assert.equal(Number(r.no_registrado_con_autor), 0);
    assert.equal(Number(r.sin_canal), 0);
});

test('vehículos, conductores y vendedores exigen su agencia', async () => {
    const post = (ruta, body) => api.llamar('POST', ruta, { token: tokAdmin, body });
    assert.equal((await post('/api/vehiculos', { placa: 'PRB-001', capacidad_pasajeros: 10 })).status, 400, 'vehículo sin agencia');
    assert.equal((await post('/api/vehiculos', { placa: 'PRB-002', capacidad_pasajeros: 10, id_agencia: 999 })).status, 400, 'agencia inexistente');
    const v = await post('/api/vehiculos', { placa: 'PRB-003', capacidad_pasajeros: 10, id_agencia: 2 });
    assert.equal(v.status, 201);
    const [[fila]] = await db.query('SELECT id_agencia FROM vehiculo WHERE id_vehiculo = ?', [v.datos.id_vehiculo]);
    assert.equal(fila.id_agencia, 2);

    assert.equal((await post('/api/conductores', { nombres: 'PRUEBA', apellidos: 'Conductor' })).status, 400);
    assert.equal((await post('/api/conductores', { nombres: 'PRUEBA', apellidos: 'Conductor', id_agencia: 1 })).status, 201);
    assert.equal((await post('/api/vendedores', { nombres: 'PRUEBA', apellidos: 'Vendedor' })).status, 400);
    assert.equal((await post('/api/vendedores', { nombres: 'PRUEBA', apellidos: 'Vendedor', id_agencia: 1 })).status, 201);
});

test('rol dentro de la empresa: creación, login, token y perfil', async () => {
    const crear = (email, extra) => api.llamar('POST', '/api/usuarios', { token: tokAdmin, body: {
        nombre: 'PRUEBA Empresa', email, password: CLAVE, rol: 'empresa', id_agencia: 1, ...extra } });
    const adminEmpresa = await crear('prueba.admin.emp@turisgo.test');
    assert.equal(adminEmpresa.datos.rol_empresa, 'administrador', 'por defecto, administrador');
    const vendedor = await crear('prueba.vendedor@turisgo.test', { rol_empresa: 'vendedor' });
    assert.equal(vendedor.status, 201);
    assert.equal((await crear('prueba.invalido@turisgo.test', { rol_empresa: 'gerente' })).status, 400);

    const login = await api.llamar('POST', '/api/auth/login', { body: { email: 'prueba.vendedor@turisgo.test', password: CLAVE } });
    assert.equal(login.datos.usuario.rol_empresa, 'vendedor');
    const carga = JSON.parse(Buffer.from(login.datos.token.split('.')[1], 'base64url').toString());
    assert.equal(carga.rol_empresa, 'vendedor', 'el token lleva el rol en la empresa');
    const perfil = await api.llamar('GET', '/api/auth/perfil', { token: login.datos.token });
    assert.equal(perfil.datos.rol_empresa, 'vendedor');
});

test('canal y creador de las reservas', async () => {
    const tokTurista = h.token(turista, 'turista');
    const disp = (await api.llamar('POST', '/api/disponibilidades', { token: tokAdmin, body: { id_experiencia: 1, fecha: '2027-08-02', hora_inicio: '09:00', cupos_totales: 10 } })).datos.id_disponibilidad;
    const t = await api.llamar('POST', '/api/reservas', { token: tokTurista, body: { id_disponibilidad: disp, cantidad_personas: 1, canal: 'WhatsApp' } });
    assert.equal(t.status, 201);
    assert.equal(t.datos.canal, 'Marketplace', 'el turista siempre reserva por el Marketplace');

    assert.equal((await api.llamar('POST', '/api/reservas', { token: tokAdmin, body: { id_cliente: 1, id_disponibilidad: disp, cantidad_personas: 1 } })).status, 400, 'el personal debe indicar el canal');
    assert.equal((await api.llamar('POST', '/api/reservas', { token: tokAdmin, body: { id_cliente: 1, id_disponibilidad: disp, cantidad_personas: 1, canal: 'No registrado' } })).status, 400);
    const w = await api.llamar('POST', '/api/reservas', { token: tokAdmin, body: { id_cliente: 1, id_disponibilidad: disp, cantidad_personas: 1, canal: 'WhatsApp' } });
    assert.equal(w.status, 201);

    const [filas] = await db.query('SELECT id_reserva, canal, creado_por FROM reserva WHERE id_reserva IN (?, ?) ORDER BY id_reserva', [t.datos.id_reserva, w.datos.id_reserva]);
    assert.deepEqual(filas.map((f) => [f.canal, f.creado_por]), [['Marketplace', turista.id_usuario], ['WhatsApp', Number(JSON.parse(Buffer.from(tokAdmin.split('.')[1], 'base64url')).sub)]]);
    const lista = await api.llamar('GET', '/api/reservas', { token: tokAdmin });
    assert.ok(lista.datos.every((r) => 'canal' in r));
});

test('ninguna respuesta 500', () => assert.deepEqual(api.errores500(), []));
