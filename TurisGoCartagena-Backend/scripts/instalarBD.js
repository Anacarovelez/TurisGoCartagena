// Instala desde cero una base de TurisGo con el esquema completo (000–004) y DATOS FICTICIOS
// de demostración (2 empresas, 7 cuentas demo, catálogo, horarios futuros, flota y reservas).
//
// Uso (desde la carpeta del backend, con el .env configurado: DB_HOST, DB_PORT, DB_USER, DB_PASSWORD):
//   npm run instalar-bd -- --base turisgo_cartagena_demo
//   npm run instalar-bd -- --base turisgo_cartagena --sin-datos-demo      (esquema 000–004 y catálogos, SIN
//                                                                       datos ni cuentas demo: producción)
//   npm run instalar-bd -- --base turisgo_cartagena_demo --reinstalar   (borra y vuelve a crear SOLO
//                                                                       una base instalada con este script)
//
// Protecciones:
//   - Nunca actúa sobre sistema_turismo_cartagena, turisgo_entrega_prueba ni turisgo_prueba_restauracion.
//   - Si la base ya existe, se detiene. --reinstalar solo borra una base que este instalador creó
//     (marca en schema_migracion) y que no esté protegida.
//   - Los archivos SQL fijan su base con USE; el instalador los redirige a la base indicada.
//   - Al final verifica migraciones, tablas, usuarios demo e inicio de sesión (bcrypt).
//
// Los scripts SQL se buscan en:  ../TurisGoCartagena-database/sql/   (paquete de distribución)
//                           o en:  ../TurisGoCartagena-database/entrega + migraciones  (proyecto original)
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');

const RAIZ = path.join(__dirname, '..');
const PROTEGIDAS = ['sistema_turismo_cartagena', 'turisgo_entrega_prueba', 'turisgo_prueba_restauracion'];
const MARCA = 'instalacion_distribucion';
const CUENTAS_DEMO = ['admin.demo@example.com', 'empresa1.demo@example.com', 'vendedor.demo@example.com', 'coordinador.demo@example.com',
    'conductor.demo@example.com', 'empresa2.demo@example.com', 'turista.demo@example.com'];

// Archivos en orden de ejecución
function archivosSql() {
    const dist = path.join(RAIZ, '..', 'TurisGoCartagena-database', 'sql');
    if (fs.existsSync(path.join(dist, '01_esquema.sql'))) {
        return ['01_esquema.sql', '02_datos_base.sql', '03_datos_demo.sql', '04_migracion_004.sql'].map((f) => path.join(dist, f));
    }
    const bd = path.join(RAIZ, '..', 'TurisGoCartagena-database');
    return [path.join(bd, 'entrega', '01_esquema.sql'), path.join(bd, 'entrega', '02_datos_base.sql'),
        path.join(bd, 'entrega', '03_datos_ejemplo.sql'), path.join(bd, 'migraciones', '004_procesos_negocio.sql')];
}

// Cliente mysql: MYSQL_BIN_DIR, PATH o instalación estándar de Windows
function clienteMysql() {
    const exe = process.platform === 'win32' ? 'mysql.exe' : 'mysql';
    const candidatos = [];
    if (process.env.MYSQL_BIN_DIR) candidatos.push(path.join(process.env.MYSQL_BIN_DIR, exe));
    const enPath = spawnSync(process.platform === 'win32' ? 'where' : 'which', ['mysql'], { encoding: 'utf8' });
    if (enPath.status === 0) candidatos.push(...enPath.stdout.split(/\r?\n/).filter(Boolean));
    if (process.platform === 'win32') {
        for (const raiz of ['C:\\Program Files\\MySQL', 'C:\\Program Files (x86)\\MySQL']) {
            if (!fs.existsSync(raiz)) continue;
            for (const d of fs.readdirSync(raiz).filter((x) => /^MySQL Server/i.test(x)).sort().reverse()) candidatos.push(path.join(raiz, d, 'bin', exe));
        }
    }
    candidatos.push('/usr/bin/mysql', '/usr/local/bin/mysql', '/opt/homebrew/bin/mysql');
    const ok = candidatos.find((c) => fs.existsSync(c));
    if (!ok) throw new Error('No se encontró el cliente "mysql". Defina MYSQL_BIN_DIR con la carpeta bin de MySQL (o instale la base con Workbench: ver database/README.md).');
    return ok;
}

function credenciales() {
    return { host: process.env.DB_HOST || 'localhost', port: Number(process.env.DB_PORT || 3306), user: process.env.DB_USER || 'root', password: process.env.DB_PASSWORD || '' };
}

function validarNombre(base) {
    if (typeof base !== 'string' || !/^[a-z0-9_]{3,64}$/.test(base)) throw new Error('Indique --base con un nombre en minúsculas, números o guion bajo (3 a 64 caracteres).');
    if (PROTEGIDAS.includes(base)) throw new Error(`"${base}" es una base protegida del entorno de desarrollo; el instalador no la usa.`);
}

// Ejecuta un archivo SQL con el cliente mysql, redirigiendo cualquier USE a la base destino
function ejecutarArchivo(mysqlExe, base, archivo) {
    const sql = fs.readFileSync(archivo, 'utf8')
        .replace(/^\s*CREATE DATABASE[^;]*;/gim, '')
        .replace(/^\s*USE\s+`?[A-Za-z0-9_]+`?\s*;/gim, `USE \`${base}\`;`);
    const c = credenciales();
    const escapar = (v) => String(v).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
    const opciones = path.join(os.tmpdir(), `turisgo-instalar-${crypto.randomBytes(6).toString('hex')}.cnf`);
    fs.writeFileSync(opciones, `[client]\nhost="${escapar(c.host)}"\nport=${c.port}\nuser="${escapar(c.user)}"\npassword="${escapar(c.password)}"\ndefault-character-set=utf8mb4\n`, { mode: 0o600 });
    try {
        const r = spawnSync(mysqlExe, [`--defaults-extra-file=${opciones}`, base], { input: sql, encoding: 'utf8', windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
        if (r.status !== 0) throw new Error(`${path.basename(archivo)}: ${(r.stderr || '').trim().slice(0, 800)}`);
    } finally {
        fs.rmSync(opciones, { force: true });
    }
}

// Instala la base. "creada: true" indica que el llamador ya creó la base vacía (pruebas).
async function instalar({ base, reinstalar = false, creada = false, silencioso = false, sinDatosDemo = false } = {}) {
    const mysql = require('mysql2/promise');
    const log = (...a) => { if (!silencioso) console.log(...a); };
    if (!creada) validarNombre(base);
    const archivos = archivosSql().filter((a) => !(sinDatosDemo && /03_datos_(demo|ejemplo).sql$/.test(a)));
    for (const a of archivos) if (!fs.existsSync(a)) throw new Error(`Falta el archivo ${a}`);
    const mysqlExe = clienteMysql();
    const c = await mysql.createConnection(credenciales());
    try {
        if (!creada) {
            const [[existe]] = await c.query('SELECT COUNT(*) n FROM information_schema.SCHEMATA WHERE SCHEMA_NAME = ?', [base]);
            if (existe.n) {
                if (!reinstalar) throw new Error(`La base "${base}" ya existe. Use otro nombre o --reinstalar (solo si la creó este instalador).`);
                const [[marca]] = await c.query(
                    `SELECT COUNT(*) n FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'schema_migracion'`, [base]);
                const [filas] = marca.n ? await c.query(`SELECT COUNT(*) n FROM \`${base}\`.schema_migracion WHERE aplicada_por = ?`, [MARCA]) : [[{ n: 0 }]];
                if (!filas[0].n) throw new Error(`"${base}" no fue creada por este instalador; no se borra.`);
                log(`Reinstalando: se borra "${base}" (creada por este instalador)…`);
                await c.query(`DROP DATABASE \`${base}\``);
            }
            await c.query(`CREATE DATABASE \`${base}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci`);
        }
        await c.changeUser({ database: base });
        const [[{ actual }]] = await c.query('SELECT DATABASE() AS actual');
        if (actual !== base) throw new Error(`La conexión apunta a "${actual}", no a "${base}"`);
        for (const a of archivos) {
            log(`  · ${path.basename(a)}`);
            ejecutarArchivo(mysqlExe, base, a);
        }
        await c.query("UPDATE schema_migracion SET aplicada_por = ? WHERE version IN ('000','001','002','003')", [MARCA]);

        // Verificación
        const [[{ tablas }]] = await c.query("SELECT COUNT(*) tablas FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? AND TABLE_TYPE = 'BASE TABLE'", [base]);
        const [mig] = await c.query('SELECT version FROM schema_migracion ORDER BY version');
        const [usuarios] = await c.query('SELECT email, password_hash, estado_usuario FROM usuario');
        const bcrypt = require('bcryptjs');
        const clave = process.env.CLAVE_DEMO_VERIFICACION;   // opcional: verificación de inicio de sesión
        let verificadas = null;
        if (clave) { verificadas = 0; for (const u of usuarios) if (CUENTAS_DEMO.includes(u.email) && await bcrypt.compare(clave, u.password_hash)) verificadas++; }
        const resultado = {
            base, tablas: Number(tablas), migraciones: mig.map((m) => m.version).join(','),
            cuentas_demo: usuarios.filter((u) => CUENTAS_DEMO.includes(u.email) && u.estado_usuario === 'Activo').length,
            otras_cuentas: usuarios.filter((u) => !CUENTAS_DEMO.includes(u.email)).length,
            contrasenas_verificadas: verificadas
        };
        if (resultado.tablas !== 24 || resultado.migraciones !== '000,001,002,003,004' || resultado.cuentas_demo !== (sinDatosDemo ? 0 : 7) || resultado.otras_cuentas !== 0) {
            throw new Error(`Verificación fallida: ${JSON.stringify(resultado)}`);
        }
        return resultado;
    } finally {
        await c.end();
    }
}

module.exports = { instalar, PROTEGIDAS, archivosSql };

if (require.main === module) {
    require('dotenv').config({ path: path.join(RAIZ, '.env'), quiet: true });
    const i = process.argv.indexOf('--base');
    const base = i > -1 ? process.argv[i + 1] : undefined;
    console.log(`Instalando la base "${base}" ${process.argv.includes('--sin-datos-demo') ? '(esquema y catálogos, sin datos de demostración)' : 'con datos de demostración'}…`);
    instalar({ base, reinstalar: process.argv.includes('--reinstalar'), sinDatosDemo: process.argv.includes('--sin-datos-demo') })
        .then((r) => {
            console.log(`\nInstalación correcta: ${r.tablas} tablas · migraciones ${r.migraciones} · ${r.cuentas_demo} cuentas demo activas`);
            if (r.contrasenas_verificadas !== null) console.log(`Contraseñas demo verificadas con bcrypt: ${r.contrasenas_verificadas} de 7`);
            console.log(`Configure DB_NAME=${base} en el .env y ejecute npm run dev.`);
        })
        .catch((e) => { console.error(`\nINSTALACIÓN DETENIDA: ${e.message}`); process.exitCode = 1; });
}
