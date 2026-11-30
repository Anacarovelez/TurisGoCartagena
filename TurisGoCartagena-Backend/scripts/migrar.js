// Ejecuta UN archivo de migración (o de reversión) sobre una base indicada.
//
// Uso (desde TurisGoCartagena-Backend):
//   npm run migrar -- <archivo.sql> --base turisgo_entrega_prueba
//   npm run migrar -- <archivo.sql> --base sistema_turismo_cartagena --confirmo-base-real --confirmo-nombre sistema_turismo_cartagena
//
// Protecciones (reglas en src/config/bases.js; los nombres de las bases NO salen del .env):
//   - La base debe indicarse siempre con --base (no hay valor por defecto).
//   - sistema_turismo_cartagena: --confirmo-base-real, --confirmo-nombre con el nombre exacto y un
//     respaldo VÁLIDO de la base real de las últimas 24 h.
//   - turisgo_entrega_prueba: un respaldo VÁLIDO de esa base de las últimas 24 h.
//   - turisgo_prueba_*: permitido (bases temporales de npm test).
//   - Cualquier otra base: rechazada.
//   - Antes de ejecutar se comprueba con SELECT DATABASE() a qué base se conectó.
//   - El script se detiene en el primer error (las migraciones verifican sus
//     condiciones con migracion_verificar y fallan antes de cambiar nada).
//   - Cada ejecución queda registrada en TurisGoCartagena-database/migraciones/registros/.
// Las credenciales se pasan por un archivo de opciones temporal, nunca por pantalla.

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });

const BIN_MYSQL = process.env.MYSQL_BIN_DIR || 'C:\\Program Files\\MySQL\\MySQL Server 9.6\\bin';
const MYSQL = path.join(BIN_MYSQL, process.platform === 'win32' ? 'mysql.exe' : 'mysql');
const { validarDestinoMigracion } = require('../src/config/bases');
const CARPETA_REGISTROS = path.join(__dirname, '..', '..', 'TurisGoCartagena-database', 'migraciones', 'registros');

function argumento(nombre) {
    const i = process.argv.indexOf(nombre);
    return i > -1 ? process.argv[i + 1] : undefined;
}

const archivo = process.argv[2] && !process.argv[2].startsWith('--') ? path.resolve(process.argv[2]) : null;
const base = argumento('--base');

if (!archivo || !fs.existsSync(archivo) || !base) {
    console.error('Uso: npm run migrar -- <archivo.sql> --base <nombre_base> [--confirmo-base-real --confirmo-nombre <nombre>]');
    process.exit(1);
}
// Todas las comprobaciones ocurren ANTES de conectarse a MySQL
const destino = validarDestinoMigracion(base, process.argv);
if (!destino.ok) {
    console.error(`Migración rechazada: ${destino.motivo}`);
    process.exit(1);
}

// Comprueba con SELECT DATABASE() que la conexión apunta exactamente a la base indicada
async function comprobarConexion() {
    const mysql = require('mysql2/promise');
    const c = await mysql.createConnection({
        host: process.env.DB_HOST || 'localhost', port: Number(process.env.DB_PORT || 3306),
        user: process.env.DB_USER || 'root', password: process.env.DB_PASSWORD || '', database: base
    });
    try {
        const [[{ actual }]] = await c.query('SELECT DATABASE() AS actual');
        if (actual !== base) throw new Error(`la conexión apunta a "${actual}" y no a "${base}"`);
        return actual;
    } finally {
        await c.end();
    }
}

function ejecutar(baseConfirmada) {
    const escapar = (v) => String(v).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
    const opciones = path.join(os.tmpdir(), `turisgo-mysql-${crypto.randomBytes(6).toString('hex')}.cnf`);
    fs.writeFileSync(opciones,
        `[client]\nhost="${escapar(process.env.DB_HOST || 'localhost')}"\nport=${Number(process.env.DB_PORT || 3306)}\n` +
        `user="${escapar(process.env.DB_USER || 'root')}"\npassword="${escapar(process.env.DB_PASSWORD || '')}"\n` +
        'default-character-set=utf8mb4\n', { mode: 0o600 });

    // --sin-registro: para las ejecuciones automáticas de las pruebas (npm test); solo en bases turisgo_prueba_*
    const SIN_REGISTRO = process.argv.includes('--sin-registro') && destino.tipo === 'prueba';
    fs.mkdirSync(CARPETA_REGISTROS, { recursive: true });
    const marca = new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
    const registro = SIN_REGISTRO ? null : path.join(CARPETA_REGISTROS, `${marca}_${path.basename(archivo, '.sql')}_${base}.log`);
    const salida = SIN_REGISTRO ? { write() {}, end() {} } : fs.createWriteStream(registro);
    const encabezado = `# Migración: ${path.basename(archivo)}\n# Base: ${base} (confirmada con SELECT DATABASE(): ${baseConfirmada})\n` +
        (destino.respaldo ? `# Respaldo previo VÁLIDO: ${destino.respaldo.archivo}\n` : '') +
        `# Inicio: ${new Date().toISOString()}\n` +
        `# SHA-256 del archivo: ${crypto.createHash('sha256').update(fs.readFileSync(archivo)).digest('hex')}\n\n`;
    salida.write(encabezado);
    process.stdout.write(encabezado);

    const proceso = spawn(MYSQL, [`--defaults-extra-file=${opciones}`, '--table', '--show-warnings', base], { windowsHide: true });
    const eco = (d) => { process.stdout.write(d); salida.write(d); };
    proceso.stdout.on('data', eco);
    proceso.stderr.on('data', eco);
    fs.createReadStream(archivo).pipe(proceso.stdin);

    proceso.on('close', (codigo) => {
        fs.rmSync(opciones, { force: true });
        const fin = `\n# Fin: ${new Date().toISOString()} · Resultado: ${codigo === 0 ? 'ÉXITO' : `ERROR (código ${codigo})`}\n`;
        eco(fin);
        salida.end();
        if (registro) console.log(`Registro guardado en: ${registro}`);
        process.exitCode = codigo === 0 ? 0 : 1;
    });
}

comprobarConexion()
    .then(ejecutar)
    .catch((error) => { console.error(`Migración cancelada antes de ejecutar: ${error.message}`); process.exitCode = 1; });
