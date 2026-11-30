const rateLimit = require('express-rate-limit');

// Protección contra fuerza bruta en el login:
// máximo 10 intentos FALLIDOS por IP cada 15 minutos.
// Los inicios de sesión exitosos no cuentan, así que un usuario
// legítimo no queda bloqueado por entrar varias veces.
const limitarLogin = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    skipSuccessfulRequests: true,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: {
        mensaje: 'Demasiados intentos fallidos de inicio de sesión. Intenta de nuevo en 15 minutos'
    }
});

// Registro y recuperación: limitan cuántos correos puede probar una misma IP (dificulta
// averiguar qué correos tienen cuenta y la creación masiva de cuentas).
const limitarRegistro = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 20,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { mensaje: 'Demasiados intentos de registro desde esta conexión. Intenta de nuevo en 15 minutos' }
});
const limitarRecuperacion = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { mensaje: 'Demasiadas solicitudes de recuperación. Intenta de nuevo en 15 minutos' }
});

module.exports = {
    limitarLogin,
    limitarRegistro,
    limitarRecuperacion
};
