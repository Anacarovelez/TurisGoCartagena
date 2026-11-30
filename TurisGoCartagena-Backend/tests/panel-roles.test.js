// A1: el panel de empresa solo pide lo que cada rol puede ver.
// Usa la MISMA función del frontend (src/utils/panelEmpresa.js) para obtener las
// consultas del panel y comprueba que ninguna responda 403. Detecta la regresión del
// conductor: si el panel vuelve a pedir /api/reservas a quien no tiene reservas.ver, falla.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { pathToFileURL } = require('url');
const h = require('./helpers');

const CLAVE = 'PruebaSegura2026';
let backend, api, db, panel;
const sesion = {};   // rol -> { token, usuario }

before(async () => {
    panel = await import(pathToFileURL(path.join(__dirname, '..', '..', 'TurisGoCartagena-frontend', 'src', 'utils', 'panelEmpresa.js')).href);
    await h.prepararBD();
    backend = await h.iniciarBackend(3125);
    api = h.crearCliente(backend.url);
    db = await h.conectar();
    const [[admin]] = await db.query("SELECT * FROM usuario WHERE rol='admin' LIMIT 1");
    const tokAdmin = h.token(admin, 'admin');
    const entrar = async (rol, email) => {
        const r = await api.llamar('POST', '/api/auth/login', { body: { email, password: CLAVE } });
        assert.equal(r.status, 200, `${rol}: ${JSON.stringify(r.datos)}`);
        sesion[rol] = { token: r.datos.token, usuario: r.datos.usuario };
    };
    await api.llamar('POST', '/api/usuarios', { token: tokAdmin, body: { nombre: 'PRUEBA Admin panel', email: 'prueba.panel.admin@turisgo.test', password: CLAVE, rol: 'empresa', id_agencia: 1 } });
    await entrar('administrador', 'prueba.panel.admin@turisgo.test');
    for (const cargo of ['Vendedor', 'Coordinador', 'Conductor']) {
        const e = await api.llamar('POST', '/api/empleados', { token: tokAdmin, body: { id_agencia: 1, nombres: 'PRUEBA', apellidos: cargo, cargo } });
        await api.llamar('POST', `/api/empleados/${e.datos.id_empleado}/acceso`, { token: tokAdmin, body: { email: `prueba.panel.${cargo.toLowerCase()}@turisgo.test`, password: CLAVE } });
        await entrar(cargo.toLowerCase(), `prueba.panel.${cargo.toLowerCase()}@turisgo.test`);
    }
});
after(async () => { backend?.detener(); await db?.end(); });

const ESPERADO = {
    administrador: { reservas: true, catalogo: true, clientes: true, flota: true, equipo: true },
    vendedor: { reservas: true, catalogo: true, clientes: true, flota: true, equipo: false },
    coordinador: { reservas: true, catalogo: true, clientes: true, flota: true, equipo: true },
    conductor: { reservas: false, catalogo: false, clientes: false, flota: true, equipo: false },
};

for (const rol of Object.keys(ESPERADO)) {
    test(`panel del ${rol}: secciones según sus permisos y ninguna consulta rechazada`, async () => {
        const { token, usuario } = sesion[rol];
        assert.equal(usuario.rol_empresa, rol);
        assert.deepEqual(panel.seccionesPanel(usuario), ESPERADO[rol]);
        for (const ruta of panel.consultasPanel(usuario)) {
            const r = await api.llamar('GET', ruta, { token });
            assert.equal(r.status, 200, `${rol} → GET ${ruta} respondió ${r.status}`);
        }
    });
}

test('el conductor no pide reservas (que le darían 403) y sí consulta su flota y asignaciones', async () => {
    const { token, usuario } = sesion.conductor;
    const consultas = panel.consultasPanel(usuario);
    assert.ok(!consultas.includes('/api/reservas'), 'el panel no debe pedir reservas al conductor');
    assert.equal((await api.llamar('GET', '/api/reservas', { token })).status, 403, 'confirmación: el backend se las niega');
    for (const ruta of ['/api/vehiculos', '/api/conductores', '/api/asignaciones', '/api/servicios']) {
        assert.equal((await api.llamar('GET', ruta, { token })).status, 200, `conductor → GET ${ruta}`);
    }
});

test('ninguna respuesta 500', () => assert.deepEqual(api.errores500(), []));
