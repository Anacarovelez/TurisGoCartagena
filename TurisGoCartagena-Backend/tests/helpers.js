// Utilidades de las pruebas de integración (npm test).
//
// - Trabajan SIEMPRE sobre una base de prueba (TEST_DB_NAME, por defecto
//   turisgo_prueba_restauracion). Se niegan a usar la base real.
// - prepararBD(): restaura el respaldo VÁLIDO más reciente en la base de prueba y
//   aplica, en orden, las migraciones que esa copia todavía no tiene.
// - iniciarBackend(): levanta el backend real (src/app.js) contra la base de prueba.
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawn, spawnSync } = require('child_process');

const RAIZ = path.join(__dirname, '..');
require('dotenv').config({ path: path.join(RAIZ, '.env'), quiet: true });
const mysql = require('mysql2/promise');
const jwt = require('jsonwebtoken');

// Nombres fijos (src/config/bases.js): no dependen del DB_NAME del .env
const { BASE_REAL, BASE_ENTREGA, clasificar, respaldosValidos, CARPETA_RESPALDOS } = require('../src/config/bases');
const BASE_PRUEBA = process.env.TEST_DB_NAME || 'turisgo_prueba_restauracion';
if (clasificar(BASE_PRUEBA) !== 'prueba' || [BASE_REAL, BASE_ENTREGA].includes(BASE_PRUEBA)) {
    throw new Error(`Las pruebas solo corren sobre bases "turisgo_prueba_*" (recibido: ${BASE_PRUEBA})`);
}

// Punto de partida de las pruebas:
//   'historico' (por defecto si hay respaldos VÁLIDOS de la base real): restaura ese respaldo + migraciones.
//   'demo' (TEST_FIXTURE=demo, o si no hay respaldos, como en el paquete de distribución): instala la
//          base de demostración con datos ficticios. Las pruebas que dependen de datos históricos se omiten.
const FIXTURE = process.env.TEST_FIXTURE || (respaldosValidos(BASE_REAL, CARPETA_RESPALDOS.real).length ? 'historico' : 'demo');
if (!['historico', 'demo'].includes(FIXTURE)) throw new Error(`TEST_FIXTURE debe ser "historico" o "demo" (recibido: ${FIXTURE})`);
// En pruebas que usan datos de la base histórica: if (h.requiereHistorico(t)) return;
const requiereHistorico = (t) => (FIXTURE === 'demo' ? (t.skip('requiere la base histórica (no se distribuye)'), true) : false);

const CARPETA_BD = path.join(RAIZ, '..', 'TurisGoCartagena-database');
const MIGRACIONES = path.join(CARPETA_BD, 'migraciones');
const BIN_MYSQL = process.env.MYSQL_BIN_DIR || 'C:\\Program Files\\MySQL\\MySQL Server 9.6\\bin';
const credenciales = {
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || ''
};

// Respaldo que se restaura en la base de prueba: SIEMPRE uno de la base real (base_de_datos del
// manifiesto), nunca uno de la base de entrega. TEST_RESPALDO=<archivo.sql> fija uno concreto.
function respaldoMasReciente() {
    const validos = respaldosValidos(BASE_REAL, CARPETA_RESPALDOS.real);
    if (process.env.TEST_RESPALDO) {
        const fijo = validos.find((m) => m.archivo === process.env.TEST_RESPALDO);
        if (!fijo) throw new Error(`TEST_RESPALDO=${process.env.TEST_RESPALDO} no es un respaldo VÁLIDO de ${BASE_REAL}`);
        return fijo.ruta;
    }
    if (!validos.length) throw new Error(`No hay ningún respaldo VÁLIDO de ${BASE_REAL} en respaldos/`);
    return validos[validos.length - 1].ruta;
}

function restaurar(archivoSql) {
    const escapar = (v) => String(v).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
    const opciones = path.join(os.tmpdir(), `turisgo-test-${crypto.randomBytes(6).toString('hex')}.cnf`);
    fs.writeFileSync(opciones, `[client]\nhost="${escapar(credenciales.host)}"\nport=${credenciales.port}\n` +
        `user="${escapar(credenciales.user)}"\npassword="${escapar(credenciales.password)}"\ndefault-character-set=utf8mb4\n`, { mode: 0o600 });
    try {
        const r = spawnSync(path.join(BIN_MYSQL, process.platform === 'win32' ? 'mysql.exe' : 'mysql'),
            [`--defaults-extra-file=${opciones}`, BASE_PRUEBA], { input: fs.readFileSync(archivoSql), windowsHide: true });
        if (r.status !== 0) throw new Error(`La restauración falló: ${r.stderr}`);
    } finally {
        fs.rmSync(opciones, { force: true });
    }
}

async function prepararBD() {
    const c = await mysql.createConnection(credenciales);
    try {
        await c.query(`DROP DATABASE IF EXISTS \`${BASE_PRUEBA}\``);
        await c.query(`CREATE DATABASE \`${BASE_PRUEBA}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci`);
    } finally {
        await c.end();
    }
    // Punto de partida "demo": base limpia con datos ficticios (scripts/instalarBD.js), sin la base histórica
    if (FIXTURE === 'demo') {
        await require('../scripts/instalarBD').instalar({ base: BASE_PRUEBA, creada: true, silencioso: true });
        return;
    }
    restaurar(respaldoMasReciente());

    const conexion = await conectar();
    let aplicadas = [];
    try {
        const [t] = await conexion.query("SHOW TABLES LIKE 'schema_migracion'");
        if (t.length) aplicadas = (await conexion.query('SELECT version FROM schema_migracion'))[0].map((r) => r.version);
    } finally {
        await conexion.end();
    }

    // TEST_HASTA_MIGRACION=003 permite probar el comportamiento con una base SIN la 004
    // (como la base real), para verificar que el backend la sigue soportando.
    const hasta = process.env.TEST_HASTA_MIGRACION || '999';
    const pendientes = fs.readdirSync(MIGRACIONES)
        .filter((f) => /^\d{3}_.+\.sql$/.test(f) && !f.endsWith('.revertir.sql'))
        .sort()
        .filter((f) => !aplicadas.includes(f.slice(0, 3)) && f.slice(0, 3) <= hasta);
    for (const archivo of pendientes) {
        const r = spawnSync(process.execPath, [path.join(RAIZ, 'scripts', 'migrar.js'), path.join(MIGRACIONES, archivo),
            '--base', BASE_PRUEBA, '--sin-registro'], { cwd: RAIZ, windowsHide: true, encoding: 'utf8' });
        if (r.status !== 0) throw new Error(`La migración ${archivo} falló en la base de prueba:\n${r.stdout}\n${r.stderr}`);
    }
}

function conectar() {
    return mysql.createConnection({ ...credenciales, database: BASE_PRUEBA });
}

async function iniciarBackend(puerto) {
    const proceso = spawn(process.execPath, ['src/app.js'], {
        cwd: RAIZ,
        env: { ...process.env, DB_NAME: BASE_PRUEBA, PORT: String(puerto), CORS_ORIGIN: 'http://localhost:5173', PROCESOS_INTERVALO_MIN: '0' },
        windowsHide: true
    });
    let log = '';
    proceso.stdout.on('data', (d) => { log += d; });
    proceso.stderr.on('data', (d) => { log += d; });
    const url = `http://127.0.0.1:${puerto}`;
    for (let i = 0; i < 75; i++) {
        try { if ((await fetch(`${url}/api/health`)).ok) return { url, detener: () => proceso.kill() }; } catch { /* arrancando */ }
        await new Promise((r) => setTimeout(r, 200));
    }
    proceso.kill();
    throw new Error(`El backend no arrancó:\n${log}`);
}

// Token firmado como lo haría el login (para usuarios que ya existen en la base de prueba)
function token(usuario, rol) {
    return jwt.sign(
        { rol, id_agencia: usuario.id_agencia ?? null, id_cliente: usuario.id_cliente ?? null, rol_empresa: usuario.rol_empresa ?? null },
        process.env.JWT_SECRET,
        { subject: String(usuario.id_usuario), algorithm: 'HS256', issuer: 'turisgo-cartagena-api', expiresIn: '15m' }
    );
}

// Cliente HTTP: devuelve { status, datos } y registra cada respuesta para detectar errores 500
function crearCliente(url) {
    const respuestas = [];
    async function llamar(metodo, ruta, { token: t, body, headers = {} } = {}) {
        const r = await fetch(url + ruta, {
            method: metodo,
            headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: `Bearer ${t}` } : {}), ...headers },
            body: body !== undefined ? JSON.stringify(body) : undefined
        });
        const datos = await r.json().catch(() => ({}));
        respuestas.push({ metodo, ruta, status: r.status });
        return { status: r.status, datos, headers: r.headers };
    }
    return { llamar, errores500: () => respuestas.filter((x) => x.status >= 500) };
}

// ¿La copia de prueba tiene la migración 004? (las pruebas de la 004 se omiten si no)
async function con004(conexion) {
    const [[f]] = await conexion.query("SELECT COUNT(*) AS n FROM schema_migracion WHERE version = '004'");
    return Number(f.n) > 0;
}

// Crea en la COPIA de prueba una cuenta de empresa con su empleado (y conductor vinculado si se indica)
async function crearCuentaEmpresa(conexion, { email, rolEmpresa, idAgencia = 1, idConductor = null }) {
    const bcrypt = require('bcryptjs');
    const [u] = await conexion.query(
        "INSERT INTO usuario (nombre, email, password_hash, rol, rol_empresa, id_agencia) VALUES (?, ?, ?, 'empresa', ?, ?)",
        [`PRUEBA ${rolEmpresa}`, email, bcrypt.hashSync('PruebaSegura2026', 4), rolEmpresa, idAgencia]);
    const cargo = { administrador: 'Administrador', vendedor: 'Vendedor', coordinador: 'Coordinador', conductor: 'Conductor' }[rolEmpresa];
    await conexion.query(
        "INSERT INTO empleado (id_agencia, nombres, apellidos, cargo, estado_empleado, id_usuario, id_conductor) VALUES (?, 'PRUEBA', ?, ?, 'Activo', ?, ?)",
        [idAgencia, rolEmpresa, cargo, u.insertId, idConductor]);
    return { id_usuario: u.insertId, id_agencia: idAgencia, rol_empresa: rolEmpresa };
}

module.exports = { BASE_PRUEBA, FIXTURE, requiereHistorico, prepararBD, conectar, iniciarBackend, token, crearCliente, con004, crearCuentaEmpresa };
