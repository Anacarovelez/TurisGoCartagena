// Protecciones de las bases de datos (src/config/bases.js y su uso en migrar.js, respaldarBD.js,
// restablecerPassword.js, src/config/db.js y tests/helpers.js).
// NO se conecta a ninguna base: todos los casos negativos se rechazan antes de conectar.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const b = require('../src/config/bases');

const RAIZ = path.join(__dirname, '..');
const correr = (args, env = {}) => spawnSync(process.execPath, args, { cwd: RAIZ, env: { ...process.env, ...env }, encoding: 'utf8', timeout: 20000 });

test('clasificación fija de las bases (no depende del .env)', () => {
    assert.equal(b.clasificar('sistema_turismo_cartagena'), 'real');
    assert.equal(b.clasificar('turisgo_entrega_prueba'), 'entrega');
    assert.equal(b.clasificar('turisgo_prueba_restauracion'), 'prueba');
    assert.equal(b.clasificar('turisgo_verificacion_respaldo'), 'verificacion');
    for (const x of ['otra_base', 'mysql', '', undefined, 'sistema_turismo_cartagena;DROP', 'turisgo_prueba_']) assert.equal(b.clasificar(x), 'no_permitida', String(x));
});

test('migraciones: reglas por tipo de base', () => {
    const conRespaldo = { buscarRespaldo: () => ({ archivo: 'x.sql' }) };
    const sinRespaldo = { buscarRespaldo: () => null };
    const real = 'sistema_turismo_cartagena';
    assert.equal(b.validarDestinoMigracion(real, [], conRespaldo).ok, false, 'sin confirmaciones');
    assert.equal(b.validarDestinoMigracion(real, ['--confirmo-base-real'], conRespaldo).ok, false, 'falta el nombre');
    assert.equal(b.validarDestinoMigracion(real, ['--confirmo-base-real', '--confirmo-nombre', 'otra'], conRespaldo).ok, false, 'nombre distinto');
    assert.equal(b.validarDestinoMigracion(real, ['--confirmo-base-real', '--confirmo-nombre', real], sinRespaldo).ok, false, 'sin respaldo reciente');
    assert.equal(b.validarDestinoMigracion(real, ['--confirmo-base-real', '--confirmo-nombre', real], conRespaldo).ok, true);
    assert.equal(b.validarDestinoMigracion('turisgo_entrega_prueba', [], sinRespaldo).ok, false, 'entrega sin respaldo');
    assert.equal(b.validarDestinoMigracion('turisgo_entrega_prueba', [], conRespaldo).ok, true);
    assert.equal(b.validarDestinoMigracion('turisgo_prueba_restauracion', [], sinRespaldo).ok, true, 'pruebas sin requisitos');
    assert.equal(b.validarDestinoMigracion('turisgo_verificacion_respaldo', [], conRespaldo).ok, false);
    assert.equal(b.validarDestinoMigracion('otra_base', [], conRespaldo).ok, false);
});

test('respaldos: cada base en su carpeta y solo manifiestos VÁLIDOS de esa base', () => {
    assert.equal(b.carpetaRespaldos('sistema_turismo_cartagena'), b.CARPETA_RESPALDOS.real);
    assert.equal(b.carpetaRespaldos('turisgo_entrega_prueba'), b.CARPETA_RESPALDOS.entrega);
    assert.notEqual(b.CARPETA_RESPALDOS.real, b.CARPETA_RESPALDOS.entrega);
    assert.throws(() => b.carpetaRespaldos('turisgo_prueba_restauracion'));
    assert.throws(() => b.carpetaRespaldos('otra_base'));

    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'turisgo-manifiestos-'));
    try {
        const hace = (h) => new Date(Date.now() - h * 3600000).toISOString();
        const escribir = (nombre, m) => { fs.writeFileSync(path.join(tmp, `${nombre}.sql`), '--'); fs.writeFileSync(path.join(tmp, `${nombre}.manifiesto.json`), JSON.stringify({ archivo: `${nombre}.sql`, ...m })); };
        escribir('a_real_viejo', { base_de_datos: 'sistema_turismo_cartagena', verificacion: 'VÁLIDO', generado_en: hace(48) });
        escribir('b_real_nuevo', { base_de_datos: 'sistema_turismo_cartagena', verificacion: 'VÁLIDO', generado_en: hace(2) });
        escribir('c_entrega_mas_nuevo', { base_de_datos: 'turisgo_entrega_prueba', verificacion: 'VÁLIDO', generado_en: hace(1) });
        escribir('d_real_invalido', { base_de_datos: 'sistema_turismo_cartagena', verificacion: 'NO VÁLIDO', generado_en: hace(0) });
        const reales = b.respaldosValidos('sistema_turismo_cartagena', tmp);
        assert.deepEqual(reales.map((m) => m.archivo), ['a_real_viejo.sql', 'b_real_nuevo.sql'], 'ignora el de entrega y el no válido');
        assert.equal(b.respaldoValidoReciente('sistema_turismo_cartagena', 24, tmp).archivo, 'b_real_nuevo.sql');
        assert.equal(b.respaldoValidoReciente('sistema_turismo_cartagena', 1, tmp), null, 'fuera de la ventana');
    } finally {
        fs.rmSync(tmp, { recursive: true, force: true });
    }
});

test('las pruebas restauran siempre un respaldo de la base real', () => {
    const reales = b.respaldosValidos(b.BASE_REAL, b.CARPETA_RESPALDOS.real);
    assert.ok(reales.length > 0);
    assert.ok(reales.every((m) => m.base_de_datos === b.BASE_REAL));
    // helpers.js se niega a usar una base que no sea turisgo_prueba_*
    for (const base of ['sistema_turismo_cartagena', 'turisgo_entrega_prueba', 'otra']) {
        const r = correr(['-e', "require('./tests/helpers')"], { TEST_DB_NAME: base });
        assert.notEqual(r.status, 0, `helpers aceptó ${base}`);
        assert.match(r.stderr, /solo corren sobre bases/);
    }
});

test('los scripts rechazan destinos no permitidos ANTES de conectarse', () => {
    const migracion = path.join(RAIZ, '..', 'TurisGoCartagena-database', 'migraciones', '004_procesos_negocio.sql');
    let r = correr(['scripts/migrar.js', migracion, '--base', 'otra_base']);
    assert.equal(r.status, 1); assert.match(r.stderr, /no está permitida/);
    r = correr(['scripts/migrar.js', migracion, '--base', 'sistema_turismo_cartagena']);
    assert.equal(r.status, 1); assert.match(r.stderr, /base REAL/);
    r = correr(['scripts/migrar.js', migracion, '--base', 'sistema_turismo_cartagena', '--confirmo-base-real']);
    assert.equal(r.status, 1, 'sin --confirmo-nombre');
    r = correr(['scripts/respaldarBD.js', '--base', 'turisgo_prueba_restauracion']);
    assert.equal(r.status, 1); assert.match(r.stderr, /No se respalda/);
    r = correr(['scripts/restablecerPassword.js', '--base', 'otra_base']);
    assert.equal(r.status, 1); assert.match(r.stderr, /no permitida/);
    r = correr(['scripts/restablecerPassword.js', '--base', 'sistema_turismo_cartagena']);
    assert.equal(r.status, 1); assert.match(r.stderr, /base REAL/);
});

test('el backend no arranca sin DB_NAME ni contra la base real sin PERMITIR_BASE_REAL=1', () => {
    let r = correr(['-e', "require('./src/config/db')"], { DB_NAME: 'sistema_turismo_cartagena', PERMITIR_BASE_REAL: '' });
    assert.notEqual(r.status, 0); assert.match(r.stderr, /base real/);
    r = correr(['-e', "require('./src/config/db')"], { DB_NAME: '' });
    assert.notEqual(r.status, 0); assert.match(r.stderr, /DB_NAME no está definido/);
    // Con una base permitida carga (el pool no se conecta hasta la primera consulta)
    r = correr(['-e', "require('./src/config/db').end()"], { DB_NAME: 'turisgo_prueba_restauracion' });
    assert.equal(r.status, 0, r.stderr);
});
