// Crea un usuario administrador con la contraseña cifrada con bcrypt.
// Uso (desde la carpeta TurisGoCartagena-Backend):
//   npm run crear-admin
//
// La contraseña se pide de forma interactiva y no se muestra en pantalla,
// para que no quede guardada en el historial de la terminal.

const readline = require('readline');
const bcrypt = require('bcryptjs');
const pool = require('../src/config/db');
const {
    normalizarEmail,
    validarEmail,
    validarPassword,
    validarTextoObligatorio
} = require('../src/utils/validacionesAuth');

const BCRYPT_ROUNDS = 12;

function preguntar(texto, oculto = false) {
    return new Promise(resolve => {
        const rl = readline.createInterface({
            input: process.stdin,
            output: process.stdout,
            terminal: true
        });

        if (oculto) {
            // Reemplaza cada carácter escrito por '*'
            rl._writeToOutput = function (cadena) {
                if (cadena.includes(texto)) {
                    rl.output.write(texto);
                } else if (cadena === '\r\n' || cadena === '\n' || cadena === '\r') {
                    rl.output.write(cadena);
                } else {
                    rl.output.write('*'.repeat(cadena.length));
                }
            };
        }

        rl.question(texto, respuesta => {
            rl.close();
            if (oculto) process.stdout.write('\n');
            resolve(respuesta);
        });
    });
}

async function main() {
    console.log('=== Crear administrador de TurisGo Cartagena ===\n');

    const nombre = (await preguntar('Nombre completo: ')).trim();
    const errorNombre = validarTextoObligatorio(nombre, 'nombre', 100);
    if (errorNombre) throw new Error(errorNombre);

    const email = normalizarEmail(await preguntar('Correo: '));
    const errorEmail = validarEmail(email);
    if (errorEmail) throw new Error(errorEmail);

    const password = await preguntar('Contraseña (mín. 8, con letra y número): ', true);
    const errorPassword = validarPassword(password);
    if (errorPassword) throw new Error(errorPassword);

    const confirmacion = await preguntar('Repite la contraseña: ', true);
    if (password !== confirmacion) throw new Error('Las contraseñas no coinciden');

    const [existentes] = await pool.query(
        'SELECT id_usuario FROM usuario WHERE email = ?',
        [email]
    );

    if (existentes.length > 0) {
        throw new Error(`Ya existe un usuario con el correo ${email}`);
    }

    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

    const [resultado] = await pool.query(
        `INSERT INTO usuario (nombre, email, password_hash, rol)
         VALUES (?, ?, ?, 'admin')`,
        [nombre, email, passwordHash]
    );

    console.log(`\nAdministrador creado correctamente (id_usuario = ${resultado.insertId}).`);
}

main()
    .catch(error => {
        console.error(`\nNo se creó el administrador: ${error.message}`);
        process.exitCode = 1;
    })
    .finally(() => pool.end());
