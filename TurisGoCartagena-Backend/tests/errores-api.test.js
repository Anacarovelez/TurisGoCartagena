// Manejo de errores de la API (auditoría integral, 26-nov):
//  - JSON malformado → 400 y cuerpo demasiado grande → 413 (antes respondían 500).
//  - Las respuestas 5xx no exponen detalles internos (campo "error" con mensajes de MySQL).
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');

let backend, db, tokAdmin;

before(async () => {
    await h.prepararBD();
    backend = await h.iniciarBackend(3131);
    db = await h.conectar();
    const [[admin]] = await db.query("SELECT * FROM usuario WHERE rol='admin' LIMIT 1");
    tokAdmin = h.token(admin, 'admin');
});
after(async () => { backend?.detener(); await db?.end(); });

const enviar = (ruta, cuerpo, extra = {}) => fetch(backend.url + ruta, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...extra }, body: cuerpo
});

test('JSON malformado responde 400 con un mensaje claro', async () => {
    const r = await enviar('/api/auth/login', '{"email": ');
    assert.equal(r.status, 400);
    const datos = await r.json();
    assert.match(datos.mensaje, /JSON válido/);
});

test('un cuerpo mayor a 2 MB responde 413', async () => {
    const r = await enviar('/api/auth/login', JSON.stringify({ email: 'a'.repeat(3 * 1024 * 1024) }));
    assert.equal(r.status, 413);
});

test('una respuesta 500 no incluye el detalle interno del error', async () => {
    // Provoca un error real de MySQL en la copia de prueba: se renombra temporalmente una tabla
    await db.query('RENAME TABLE origen_cliente TO origen_cliente_tmp');
    try {
        const r = await fetch(`${backend.url}/api/origenes-clientes`, { headers: { Authorization: `Bearer ${tokAdmin}` } });
        assert.equal(r.status, 500);
        const datos = await r.json();
        assert.ok(datos.mensaje, 'conserva el mensaje para el usuario');
        assert.equal(datos.error, undefined, 'no expone el mensaje de MySQL');
        assert.doesNotMatch(JSON.stringify(datos), /origen_cliente|doesn't exist|ER_/i);
    } finally {
        await db.query('RENAME TABLE origen_cliente_tmp TO origen_cliente');
    }
});

test('las respuestas que no son 5xx no cambian', async () => {
    const r = await fetch(`${backend.url}/api/tours/999999`);
    assert.equal(r.status, 404);
    assert.ok((await r.json()).mensaje);
});
