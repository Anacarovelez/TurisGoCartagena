// Respaldo completo y VERIFICADO de la base de datos de TurisGo Cartagena.
//
// Uso (desde TurisGoCartagena-Backend):
//   npm run respaldo-bd -- --base turisgo_entrega_prueba     -> respalda, verifica y borra la copia temporal
//   npm run respaldo-bd -- --base sistema_turismo_cartagena  -> respaldo de la base real (solo lectura sobre ella)
//   npm run respaldo-bd -- --base <base> --conservar-copia   -> deja la copia restaurada para inspeccionarla
//   Sin --base se usa DB_NAME del .env. Solo se respaldan la base real y la de entrega,
//   y cada una en su propia carpeta (src/config/bases.js):
//     sistema_turismo_cartagena -> TurisGoCartagena-database/respaldos/        (la que restauran las pruebas)
//     turisgo_entrega_prueba    -> TurisGoCartagena-database/respaldos-entrega/
//
// Qué hace:
//   1. mysqldump de toda la base (estructura, datos, vistas, rutinas, triggers)
//      en una transacción consistente.
//   2. Toma una "foto" de la base original: filas y CHECKSUM de cada tabla.
//   3. Restaura el respaldo en una base temporal y compara tabla por tabla.
//      Si algo no coincide, el respaldo se marca como NO VÁLIDO (código de salida 1).
//   4. Escribe un manifiesto JSON (fecha, SHA-256, filas y checksums) junto al respaldo.
//
// Las credenciales se leen de .env y se pasan a mysqldump/mysql mediante un
// archivo de opciones temporal (no aparecen en la línea de comandos ni en pantalla).

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });
const mysql = require('mysql2/promise');
const { BASE_VERIFICACION, carpetaRespaldos } = require('../src/config/bases');

const BIN_MYSQL = process.env.MYSQL_BIN_DIR || 'C:\\Program Files\\MySQL\\MySQL Server 9.6\\bin';
const MYSQLDUMP = path.join(BIN_MYSQL, process.platform === 'win32' ? 'mysqldump.exe' : 'mysqldump');
const MYSQL = path.join(BIN_MYSQL, process.platform === 'win32' ? 'mysql.exe' : 'mysql');

const iBase = process.argv.indexOf('--base');
const DB = iBase > -1 ? process.argv[iBase + 1] : process.env.DB_NAME;
if (!DB) {
    console.error('Indica la base con --base <nombre> (o DB_NAME en el .env).');
    process.exit(1);
}
let CARPETA;
try {
    CARPETA = carpetaRespaldos(DB);   // rechaza cualquier base que no sea la real o la de entrega
} catch (error) {
    console.error(error.message);
    process.exit(1);
}
const DB_VERIFICACION = BASE_VERIFICACION;
const CONSERVAR_COPIA = process.argv.includes('--conservar-copia');

const conexionBase = {
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || ''
};

function crearArchivoOpciones() {
    const escapar = (v) => String(v).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
    const archivo = path.join(os.tmpdir(), `turisgo-mysql-${crypto.randomBytes(6).toString('hex')}.cnf`);
    fs.writeFileSync(
        archivo,
        `[client]\nhost="${escapar(conexionBase.host)}"\nport=${conexionBase.port}\n` +
        `user="${escapar(conexionBase.user)}"\npassword="${escapar(conexionBase.password)}"\n` +
        'default-character-set=utf8mb4\n',
        { mode: 0o600 }
    );
    return archivo;
}

function ejecutar(comando, args, { entrada } = {}) {
    return new Promise((resolve, reject) => {
        const proceso = spawn(comando, args, { windowsHide: true });
        let errores = '';
        proceso.stderr.on('data', (d) => { errores += d.toString(); });
        proceso.on('error', reject);
        if (entrada) fs.createReadStream(entrada).pipe(proceso.stdin);
        proceso.on('close', (codigo) => {
            if (codigo === 0) resolve(errores);
            else reject(new Error(`${path.basename(comando)} terminó con código ${codigo}: ${errores.trim()}`));
        });
    });
}

// Filas y CHECKSUM de cada tabla, y lista de vistas, rutinas y triggers
async function fotografiar(conexion, base) {
    const [objetos] = await conexion.query(
        `SELECT table_name AS nombre, table_type AS tipo
         FROM information_schema.tables WHERE table_schema = ? ORDER BY table_name`,
        [base]
    );
    const tablas = {};
    const vistas = [];
    for (const { nombre, tipo } of objetos) {
        if (tipo === 'VIEW') { vistas.push(nombre); continue; }
        const [[{ filas }]] = await conexion.query(`SELECT COUNT(*) AS filas FROM \`${base}\`.\`${nombre}\``);
        const [[{ Checksum }]] = await conexion.query(`CHECKSUM TABLE \`${base}\`.\`${nombre}\``);
        tablas[nombre] = { filas: Number(filas), checksum: String(Checksum) };
    }
    const [triggers] = await conexion.query(
        'SELECT trigger_name AS nombre FROM information_schema.triggers WHERE trigger_schema = ? ORDER BY trigger_name', [base]);
    const [rutinas] = await conexion.query(
        'SELECT routine_name AS nombre FROM information_schema.routines WHERE routine_schema = ? ORDER BY routine_name', [base]);
    return { tablas, vistas, triggers: triggers.map((t) => t.nombre), rutinas: rutinas.map((r) => r.nombre) };
}

function sha256(archivo) {
    return crypto.createHash('sha256').update(fs.readFileSync(archivo)).digest('hex');
}

async function main() {
    fs.mkdirSync(CARPETA, { recursive: true });
    const marca = new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
    const archivoSql = path.join(CARPETA, `${marca}_${DB}.sql`);
    const archivoManifiesto = archivoSql.replace(/\.sql$/, '.manifiesto.json');
    const opciones = crearArchivoOpciones();
    const conexion = await mysql.createConnection(conexionBase);

    try {
        console.log(`1/4 Generando respaldo de "${DB}"…`);
        await ejecutar(MYSQLDUMP, [
            `--defaults-extra-file=${opciones}`,
            '--single-transaction', '--routines', '--triggers', '--no-tablespaces',
            '--set-gtid-purged=OFF', '--hex-blob',
            `--result-file=${archivoSql}`,
            DB
        ]);

        const contenido = fs.readFileSync(archivoSql, 'utf8');
        if (!/-- Dump completed/.test(contenido.slice(-300))) {
            throw new Error('El archivo de respaldo está incompleto (no termina con "Dump completed")');
        }

        console.log('2/4 Fotografiando la base original…');
        const original = await fotografiar(conexion, DB);

        console.log(`3/4 Restaurando en la base temporal "${DB_VERIFICACION}"…`);
        await conexion.query(`DROP DATABASE IF EXISTS \`${DB_VERIFICACION}\``);
        await conexion.query(`CREATE DATABASE \`${DB_VERIFICACION}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci`);
        await ejecutar(MYSQL, [`--defaults-extra-file=${opciones}`, DB_VERIFICACION], { entrada: archivoSql });

        console.log('4/4 Comparando tabla por tabla…');
        const restaurada = await fotografiar(conexion, DB_VERIFICACION);
        const diferencias = [];
        const nombres = new Set([...Object.keys(original.tablas), ...Object.keys(restaurada.tablas)]);
        for (const t of nombres) {
            const a = original.tablas[t];
            const b = restaurada.tablas[t];
            if (!a || !b) diferencias.push(`${t}: falta en ${a ? 'la copia' : 'el original'}`);
            else if (a.filas !== b.filas) diferencias.push(`${t}: filas ${a.filas} ≠ ${b.filas}`);
            else if (a.checksum !== b.checksum) diferencias.push(`${t}: checksum ${a.checksum} ≠ ${b.checksum}`);
        }
        for (const tipo of ['vistas', 'triggers', 'rutinas']) {
            if (original[tipo].join() !== restaurada[tipo].join()) {
                diferencias.push(`${tipo}: [${original[tipo]}] ≠ [${restaurada[tipo]}]`);
            }
        }

        const manifiesto = {
            base_de_datos: DB,
            generado_en: new Date().toISOString(),
            archivo: path.basename(archivoSql),
            tamano_bytes: fs.statSync(archivoSql).size,
            sha256: sha256(archivoSql),
            verificacion: diferencias.length === 0 ? 'VÁLIDO' : 'NO VÁLIDO',
            diferencias,
            tablas: original.tablas,
            vistas: original.vistas,
            triggers: original.triggers,
            rutinas: original.rutinas
        };
        fs.writeFileSync(archivoManifiesto, JSON.stringify(manifiesto, null, 2));

        if (!CONSERVAR_COPIA) {
            await conexion.query(`DROP DATABASE IF EXISTS \`${DB_VERIFICACION}\``);
        }

        console.log('');
        console.table(Object.fromEntries(Object.entries(original.tablas).map(([t, v]) => [t, {
            filas: v.filas,
            checksum: v.checksum,
            copia_coincide: restaurada.tablas[t]?.checksum === v.checksum && restaurada.tablas[t]?.filas === v.filas ? 'sí' : 'NO'
        }])));
        console.log(`Vistas: ${original.vistas.join(', ') || '—'} | Triggers: ${original.triggers.join(', ') || '—'} | Rutinas: ${original.rutinas.join(', ') || '—'}`);
        console.log(`\nRespaldo:    ${archivoSql}`);
        console.log(`Manifiesto:  ${archivoManifiesto}`);
        console.log(`SHA-256:     ${manifiesto.sha256}`);
        console.log(`Verificación: ${manifiesto.verificacion}${diferencias.length ? '\n - ' + diferencias.join('\n - ') : ''}`);
        if (CONSERVAR_COPIA) console.log(`Copia restaurada conservada en la base "${DB_VERIFICACION}".`);

        if (diferencias.length) process.exitCode = 1;
    } finally {
        fs.rmSync(opciones, { force: true });
        await conexion.end();
    }
}

main().catch((error) => {
    console.error(`\nEL RESPALDO FALLÓ: ${error.message}`);
    process.exitCode = 1;
});
