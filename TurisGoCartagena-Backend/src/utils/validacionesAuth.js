// Validaciones compartidas por el registro, el login y el script de admin.

const REGEX_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function normalizarEmail(email) {
    return typeof email === 'string' ? email.trim().toLowerCase() : '';
}

// Devuelve un mensaje de error o null si el email es válido
function validarEmail(email) {
    if (!email) return 'El correo electrónico es obligatorio';
    if (email.length > 100) return 'El correo electrónico no puede superar 100 caracteres';
    if (!REGEX_EMAIL.test(email)) return 'El correo electrónico no tiene un formato válido';
    return null;
}

// Política de contraseñas:
// - mínimo 8 caracteres
// - máximo 72 bytes (bcrypt ignora lo que pase de 72 bytes)
// - al menos una letra y un número
function validarPassword(password) {
    if (typeof password !== 'string' || password.length === 0) {
        return 'La contraseña es obligatoria';
    }
    if (password.length < 8) {
        return 'La contraseña debe tener al menos 8 caracteres';
    }
    if (Buffer.byteLength(password, 'utf8') > 72) {
        return 'La contraseña es demasiado larga (máximo 72 bytes)';
    }
    if (!/[A-Za-zÁÉÍÓÚáéíóúÑñ]/.test(password) || !/\d/.test(password)) {
        return 'La contraseña debe contener al menos una letra y un número';
    }
    return null;
}

// Texto obligatorio con longitud máxima; devuelve mensaje de error o null
function validarTextoObligatorio(valor, campo, maximo) {
    if (typeof valor !== 'string' || !valor.trim()) {
        return `El campo ${campo} es obligatorio`;
    }
    if (valor.trim().length > maximo) {
        return `El campo ${campo} no puede superar ${maximo} caracteres`;
    }
    return null;
}

// Texto opcional: devuelve el texto limpio, null si viene vacío,
// o undefined si no es un texto válido
function normalizarTextoOpcional(valor, maximo) {
    if (valor === undefined || valor === null || valor === '') return null;
    if (typeof valor !== 'string') return undefined;
    const limpio = valor.trim();
    if (limpio.length > maximo) return undefined;
    return limpio || null;
}

module.exports = {
    normalizarEmail,
    validarEmail,
    validarPassword,
    validarTextoObligatorio,
    normalizarTextoOpcional
};
