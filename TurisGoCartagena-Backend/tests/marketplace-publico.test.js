// Etapa 4: Marketplace público filtrado en el backend, catálogo de gestión de la empresa,
// información de la experiencia y RNT declarado del operador (sin afirmar verificación).
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');

let backend, api, db, hay004 = false;
const tok = {};

before(async () => {
    await h.prepararBD();
    db = await h.conectar();
    hay004 = await h.con004(db);
    backend = await h.iniciarBackend(3134);
    api = h.crearCliente(backend.url);
    tok.empresa = h.token(await h.crearCuentaEmpresa(db, { email: 'prueba.adm.mkt@turisgo.test', rolEmpresa: 'administrador' }), 'empresa');
    tok.vendedor = h.token(await h.crearCuentaEmpresa(db, { email: 'prueba.vend.mkt@turisgo.test', rolEmpresa: 'vendedor' }), 'empresa');
    tok.conductor = h.token(await h.crearCuentaEmpresa(db, { email: 'prueba.cond.mkt@turisgo.test', rolEmpresa: 'conductor', idConductor: 1 }), 'empresa');
    tok.ag2 = h.token(await h.crearCuentaEmpresa(db, { email: 'prueba.ag2.mkt@turisgo.test', rolEmpresa: 'administrador', idAgencia: 2 }), 'empresa');
    const r = await api.llamar('POST', '/api/auth/registro', { body: { acepta_tratamiento_datos: true, acepta_terminos: true, nombres: 'PRUEBA', apellidos: 'Turista mkt', email: 'prueba.tur.mkt@turisgo.test', password: 'PruebaSegura2026' } });
    tok.turista = r.datos.token;
});
after(async () => { backend?.detener(); await db?.end(); });

const como = (t) => (m, ruta, body) => api.llamar(m, ruta, { token: t, body });
const base = { nombre_experiencia: 'PRUEBA Marketplace', precio_por_persona: 90000, capacidad_maxima: 12 };

test('el Marketplace público solo lista experiencias activas de empresas activas', async () => {
    const activa = await como(tok.empresa)('POST', '/api/tours', { ...base, nombre_experiencia: 'PRUEBA activa' });
    const inactiva = await como(tok.empresa)('POST', '/api/tours', { ...base, nombre_experiencia: 'PRUEBA inactiva', estado_experiencia: 'Inactiva' });
    assert.equal(activa.status, 201);
    assert.equal(inactiva.status, 201);
    const publico = (await api.llamar('GET', '/api/tours')).datos;
    assert.ok(publico.every((t) => t.estado_experiencia === 'Activa' && t.estado_agencia === 'Activa'), 'sin inactivas en el listado público');
    assert.ok(publico.some((t) => t.id_experiencia === activa.datos.id_experiencia));
    assert.ok(!publico.some((t) => t.id_experiencia === inactiva.datos.id_experiencia));
    const nueva = publico.find((t) => t.id_experiencia === activa.datos.id_experiencia);
    assert.equal(Number(nueva.horarios_reservables), 0, 'informa que no tiene horarios');
    assert.equal(nueva.proximo_horario, null);

    // Empresa inactiva: su catálogo sale del Marketplace
    await db.query("UPDATE agencia SET estado_agencia = 'Inactiva' WHERE id_agencia = 2");
    assert.ok(!(await api.llamar('GET', '/api/tours')).datos.some((t) => t.id_agencia === 2));
    await db.query("UPDATE agencia SET estado_agencia = 'Activa' WHERE id_agencia = 2");
});

test('catálogo de gestión: la empresa ve todo lo suyo y nada ajeno', async () => {
    const gestion = await como(tok.empresa)('GET', '/api/tours/gestion');
    assert.equal(gestion.status, 200);
    assert.ok(gestion.datos.every((t) => t.id_agencia === 1));
    assert.ok(gestion.datos.some((t) => t.estado_experiencia === 'Inactiva'), 'incluye las inactivas');
    assert.equal((await como(tok.vendedor)('GET', '/api/tours/gestion')).status, 200, 'el vendedor lo necesita para vender');
    assert.ok((await como(tok.ag2)('GET', '/api/tours/gestion')).datos.every((t) => t.id_agencia === 2));
    assert.equal((await como(tok.conductor)('GET', '/api/tours/gestion')).status, 403);
    assert.equal((await como(tok.turista)('GET', '/api/tours/gestion')).status, 403);
    assert.equal((await api.llamar('GET', '/api/tours/gestion')).status, 401);
});

test('información de la experiencia: punto de encuentro, incluye, no incluye y restricciones', async (t) => {
    if (!hay004) return t.skip('sin la migración 004');
    const info = { punto_encuentro: 'Muelle de la Bodeguita', incluye: 'Guía y bebida', no_incluye: 'Transporte', restricciones: 'No apto para menores de 5 años' };
    const r = await como(tok.empresa)('POST', '/api/tours', { ...base, nombre_experiencia: 'PRUEBA con información', ...info });
    assert.equal(r.status, 201);
    const id = r.datos.id_experiencia;
    const detalle = (await api.llamar('GET', `/api/tours/${id}`)).datos;
    for (const [k, v] of Object.entries(info)) assert.equal(detalle[k], v);
    // Un PUT que no envía estos campos los conserva (clientes anteriores)
    assert.equal((await como(tok.empresa)('PUT', `/api/tours/${id}`, { ...base, nombre_experiencia: 'PRUEBA con información 2' })).status, 200);
    assert.equal((await api.llamar('GET', `/api/tours/${id}`)).datos.punto_encuentro, info.punto_encuentro);
    assert.equal((await como(tok.empresa)('PUT', `/api/tours/${id}`, { ...base, punto_encuentro: 'x'.repeat(256) })).status, 400);
    // Otra empresa no puede editarla
    assert.equal((await como(tok.ag2)('PUT', `/api/tours/${id}`, { ...base, incluye: 'Hackeo' })).status, 404);
    assert.equal((await api.llamar('GET', `/api/tours/${id}`)).datos.incluye, info.incluye);
});

test('RNT declarado por el operador: se publica sin afirmar verificación', async (t) => {
    if (!hay004) return t.skip('sin la migración 004');
    const [[ag]] = await db.query('SELECT * FROM agencia WHERE id_agencia = 1');
    const cuerpo = { nombre_agencia: ag.nombre_agencia, nit: ag.nit, telefono: '3000000000', email: ag.email, direccion: ag.direccion, contacto_principal: ag.contacto_principal };
    assert.equal((await como(tok.empresa)('PUT', '/api/agencias/1', { ...cuerpo, rnt_numero: 'RNT con espacios!' })).status, 400);
    assert.equal((await como(tok.empresa)('PUT', '/api/agencias/1', { ...cuerpo, rnt_vigente_hasta: '31/12/2030' })).status, 400);
    assert.equal((await como(tok.empresa)('PUT', '/api/agencias/1', { ...cuerpo, rnt_numero: '12345', rnt_vigente_hasta: '2030-12-31' })).status, 200);
    assert.equal((await como(tok.ag2)('PUT', '/api/agencias/1', { ...cuerpo, rnt_numero: '99999' })).status, 404, 'otra empresa no la edita');
    const [[exp]] = await db.query("SELECT id_experiencia FROM experiencia WHERE id_agencia = 1 AND estado_experiencia = 'Activa' LIMIT 1");
    const detalle = (await api.llamar('GET', `/api/tours/${exp.id_experiencia}`)).datos;
    assert.equal(detalle.rnt_numero, '12345');
    assert.equal(Number(detalle.rnt_declarado_vigente), 1);
    assert.equal(detalle.telefono_agencia, '3000000000');
    assert.ok(!Object.keys(detalle).some((k) => /verificad|certificad/i.test(k)), 'no hay campos que afirmen verificación');
    const [[evento]] = await db.query("SELECT COUNT(*) n FROM evento_auditoria WHERE entidad = 'agencia' AND id_entidad = 1 AND accion = 'editar_rnt'");
    assert.equal(evento.n, 1);
});

test('ninguna respuesta 500', () => assert.deepEqual(api.errores500(), []));
