// B6: el "Origen" de la ficha del cliente (frontend, utils/clientes.js) debe coincidir con
// el registrado_por_agencia que calcula el backend en el listado (GET /api/clientes),
// cliente por cliente y para cada agencia. Cubre los dos escenarios: registrado por el
// equipo de la agencia ("Tu equipo") y llegado por el Marketplace u otra vía.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { pathToFileURL } = require('url');
const h = require('./helpers');

const CLAVE = 'PruebaSegura2026';
let backend, api, db, origen;
const tok = {};

before(async () => {
    origen = await import(pathToFileURL(path.join(__dirname, '..', '..', 'TurisGoCartagena-frontend', 'src', 'utils', 'clientes.js')).href);
    await h.prepararBD();
    backend = await h.iniciarBackend(3126);
    api = h.crearCliente(backend.url);
    db = await h.conectar();
    const [[admin]] = await db.query("SELECT * FROM usuario WHERE rol='admin' LIMIT 1");
    const tokAdmin = h.token(admin, 'admin');
    for (const [ag, n] of [[1, 'agencia1'], [2, 'agencia2']]) {
        await api.llamar('POST', '/api/usuarios', { token: tokAdmin, body: { nombre: `PRUEBA ${n}`, email: `prueba.origen.${n}@turisgo.test`, password: CLAVE, rol: 'empresa', id_agencia: ag } });
        tok[n] = (await api.llamar('POST', '/api/auth/login', { body: { email: `prueba.origen.${n}@turisgo.test`, password: CLAVE } })).datos.token;
    }
    // Un cliente registrado por cada agencia y una turista del Marketplace que reserva con ambas
    await api.llamar('POST', '/api/clientes', { token: tok.agencia1, body: { nombres: 'PRUEBA Propio', apellidos: 'Agencia Uno' } });
    await api.llamar('POST', '/api/clientes', { token: tok.agencia2, body: { nombres: 'PRUEBA Propio', apellidos: 'Agencia Dos' } });
    const turista = (await api.llamar('POST', '/api/auth/registro', { body: { acepta_tratamiento_datos: true, acepta_terminos: true, nombres: 'PRUEBA', apellidos: 'Marketplace', email: 'prueba.origen.turista@turisgo.test', password: CLAVE } })).datos.token;
    const exp2 = (await api.llamar('POST', '/api/tours', { token: tok.agencia2, body: { nombre_experiencia: 'PRUEBA tour agencia 2', precio_por_persona: 50000 } })).datos.id_experiencia;
    for (const [t, exp] of [[tok.agencia1, 1], [tok.agencia2, exp2]]) {
        const d = (await api.llamar('POST', '/api/disponibilidades', { token: t, body: { id_experiencia: exp, fecha: '2027-11-20', hora_inicio: '09:00', cupos_totales: 10 } })).datos.id_disponibilidad;
        assert.equal((await api.llamar('POST', '/api/reservas', { token: turista, body: { id_disponibilidad: d, cantidad_personas: 1 } })).status, 201);
    }
});
after(async () => { backend?.detener(); await db?.end(); });

for (const agencia of ['agencia1', 'agencia2']) {
    test(`${agencia}: la ficha y el listado dan el mismo origen para cada cliente de la cartera`, async () => {
        const perfil = (await api.llamar('GET', '/api/auth/perfil', { token: tok[agencia] })).datos;
        const lista = (await api.llamar('GET', '/api/clientes', { token: tok[agencia] })).datos.clientes;
        assert.ok(lista.length >= 2);
        for (const c of lista) {
            const ficha = await api.llamar('GET', `/api/clientes/${c.id_cliente}`, { token: tok[agencia] });
            assert.equal(ficha.status, 200);
            assert.equal(origen.registradoPorAgencia(ficha.datos, perfil), c.registrado_por_agencia,
                `${agencia} · cliente ${c.id_cliente} (${c.nombres} ${c.apellidos}): ficha y listado no coinciden`);
        }
        // Los dos escenarios están presentes
        assert.ok(lista.some((c) => c.registrado_por_agencia === true), 'hay clientes "Tu equipo"');
        assert.ok(lista.some((c) => c.registrado_por_agencia === false), 'hay clientes "Marketplace"');
        const turista = lista.find((c) => c.apellidos === 'Marketplace');
        assert.equal(turista.registrado_por_agencia, false, 'la turista del Marketplace no es "Tu equipo" en ninguna agencia');
    });
}

test('casos límite de la función: sin cliente, usuario sin agencia o cliente sin agencia', () => {
    assert.equal(origen.registradoPorAgencia(null, { id_agencia: 1 }), false);
    assert.equal(origen.registradoPorAgencia({ id_agencia: 1 }, { id_agencia: null }), false);
    assert.equal(origen.registradoPorAgencia({ id_agencia: null }, { id_agencia: 1 }), false);
    assert.equal(origen.registradoPorAgencia({ id_agencia: '1' }, { id_agencia: 1 }), true, 'tolera números como texto');
});

test('ninguna respuesta 500', () => assert.deepEqual(api.errores500(), []));
