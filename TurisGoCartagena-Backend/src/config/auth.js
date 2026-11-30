const path = require('path');
// Siempre el .env de la raíz del backend, sin importar desde qué carpeta se ejecute
require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env') });

// Configuración central de autenticación.
// Si falta JWT_SECRET el servidor no arranca: es preferible fallar al inicio
// que firmar tokens con un secreto vacío o predecible.
const JWT_SECRET = process.env.JWT_SECRET;

if (!JWT_SECRET || JWT_SECRET.length < 32) {
    throw new Error(
        'JWT_SECRET no está definido en .env o tiene menos de 32 caracteres. ' +
        'Genera uno con: node -e "console.log(require(\'crypto\').randomBytes(48).toString(\'hex\'))"'
    );
}

module.exports = {
    JWT_SECRET,
    JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || '8h',
    JWT_ALGORITHM: 'HS256',
    JWT_ISSUER: 'turisgo-cartagena-api',
    // Costo de bcrypt: 12 rondas es un buen equilibrio entre seguridad y tiempo
    BCRYPT_ROUNDS: 12,
    ROLES: ['turista', 'empresa', 'admin']
};
