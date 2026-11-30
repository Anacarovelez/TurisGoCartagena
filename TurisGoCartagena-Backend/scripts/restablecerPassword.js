// Restablece la contraseña de UNA cuenta, de forma segura.
//
// Uso (desde TurisGoCartagena-Backend):
//   npm run restablecer-password                                  -> base del .env (real)
//   npm run restablecer-password -- --base turisgo_prueba_restauracion   -> copia de prueba
//
// Protecciones:
//   - La cuenta se identifica con id_usuario Y email; ambos deben coincidir.
//   - Se muestra la cuenta y hay que escribir RESTABLECER para continuar.
//   - La contraseña se pide oculta y dos veces (no queda en el historial ni en archivos).
//   - Misma política y mismo bcrypt (12 rondas) que el login.
//   - Solo cambia password_hash de esa fila: si el UPDATE no afecta exactamente 1 fila,
//     se revierte. Antes de confirmar se verifica la nueva contraseña con bcrypt.compare.
//   - Solo acepta la base del .env o bases de prueba (turisgo_prueba_*).

const path = require('path');
const readline = require('readline');
const bcrypt = require('bcryptjs');
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });
const mysql = require('mysql2/promise');
const { validarPassword, normalizarEmail } = require('../src/utils/validacionesAuth');

const BCRYPT_ROUNDS = 12; // igual que src/config/auth.js
// Nombres fijos (src/config/bases.js). Base: --base o DB_NAME del .env (sin valor por defecto).
// La base real solo con --confirmo-base-real; cualquier base no reconocida se rechaza.
const { BASE_REAL, clasificar } = require('../src/config/bases');
const i = process.argv.indexOf('--base');
const BASE = i > -1 ? process.argv[i + 1] : process.env.DB_NAME;
const TIPO = clasificar(BASE);

if (!BASE || !['entrega', 'prueba', 'real'].includes(TIPO)) {
    console.error(`Base no permitida: "${BASE}". Solo turisgo_entrega_prueba, bases turisgo_prueba_* o ${BASE_REAL} (con --confirmo-base-real).`);
    process.exit(1);
}
if (TIPO === 'real' && !process.argv.includes('--confirmo-base-real')) {
    console.error(`"${BASE}" es la base REAL. Requiere --confirmo-base-real y una autorización expresa.`);
    process.exit(1);
}

// Una sola interfaz de lectura para toda la sesión (funciona en terminal y con entrada redirigida)
const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: Boolean(process.stdin.isTTY) });
let ocultar = false;
const escribirOriginal = rl._writeToOutput?.bind(rl);
if (escribirOriginal) {
    rl._writeToOutput = (texto) => {
        // Los textos de las preguntas se escriben aparte; aquí solo pasa lo que se teclea
        if (!ocultar || /^[\r\n]+$/.test(texto)) escribirOriginal(texto);
        else escribirOriginal('*'.repeat(texto.length));
    };
}
const lineas = [];
let esperando = null;
rl.on('line', (l) => { if (esperando) { const r = esperando; esperando = null; r(l); } else lineas.push(l); });
function preguntar(texto, oculto = false) {
    ocultar = oculto;
    process.stdout.write(texto);
    return new Promise((resolve) => {
        const fin = (v) => { ocultar = false; if (oculto) process.stdout.write('\n'); resolve(v); };
        if (lineas.length) fin(lineas.shift()); else esperando = fin;
    });
}

async function main() {
    console.log(`=== Restablecer contraseña · base: ${BASE}${BASE === BASE_REAL ? ' (REAL)' : ' (prueba)'} ===\n`);
    const conexion = await mysql.createConnection({
        host: process.env.DB_HOST || 'localhost',
        port: Number(process.env.DB_PORT || 3306),
        user: process.env.DB_USER || 'root',
        password: process.env.DB_PASSWORD || '',
        database: BASE
    });

    try {
        const id = Number((await preguntar('id_usuario: ')).trim());
        const email = normalizarEmail(await preguntar('email: '));
        if (!Number.isInteger(id) || id <= 0 || !email) throw new Error('Debes indicar un id_usuario válido y el email');

        const [cuentas] = await conexion.query(
            'SELECT id_usuario, nombre, email, rol, estado_usuario FROM usuario WHERE id_usuario = ? AND email = ?', [id, email]);
        if (cuentas.length !== 1) throw new Error('No existe una cuenta con ese id_usuario y ese email (deben coincidir ambos)');
        const c = cuentas[0];
        console.log(`\nCuenta encontrada: #${c.id_usuario} · ${c.nombre} · ${c.email} · rol ${c.rol} · ${c.estado_usuario}`);
        if (c.estado_usuario !== 'Activo') console.log('Aviso: la cuenta está inactiva; este script solo cambia la contraseña, no la activa.');

        if ((await preguntar('\nEscribe RESTABLECER para continuar: ')).trim() !== 'RESTABLECER') {
            throw new Error('Cancelado por el usuario');
        }

        const nueva = await preguntar('Nueva contraseña (mín. 8, con letra y número): ', true);
        const error = validarPassword(nueva);
        if (error) throw new Error(error);
        if (await preguntar('Repite la nueva contraseña: ', true) !== nueva) throw new Error('Las contraseñas no coinciden');

        const hash = await bcrypt.hash(nueva, BCRYPT_ROUNDS);

        await conexion.beginTransaction();
        const [r] = await conexion.query('UPDATE usuario SET password_hash = ? WHERE id_usuario = ? AND email = ?', [hash, id, email]);
        if (r.affectedRows !== 1) {
            await conexion.rollback();
            throw new Error(`Se esperaba modificar 1 fila y se habrían modificado ${r.affectedRows}; no se cambió nada`);
        }
        const [[guardado]] = await conexion.query('SELECT password_hash FROM usuario WHERE id_usuario = ? AND email = ?', [id, email]);
        if (!(await bcrypt.compare(nueva, guardado.password_hash))) {
            await conexion.rollback();
            throw new Error('La verificación con bcrypt.compare falló; no se cambió nada');
        }
        await conexion.commit();
        console.log(`\nListo: contraseña de la cuenta #${id} (${email}) restablecida y verificada con bcrypt.compare.`);
        console.log('Las sesiones ya abiertas siguen vigentes hasta que expire su token (máx. 8 h).');
    } catch (e) {
        await conexion.rollback().catch(() => {});
        throw e;
    } finally {
        await conexion.end();
    }
}

main()
    .catch((e) => { console.error(`\nNo se restableció la contraseña: ${e.message}`); process.exitCode = 1; })
    .finally(() => rl.close());
