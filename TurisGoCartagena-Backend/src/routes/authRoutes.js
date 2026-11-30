const express = require('express');
const router = express.Router();

const {
    registro,
    login,
    perfil
} = require('../controllers/authController');

const { verificarToken } = require('../middlewares/authMiddleware');
const { limitarLogin, limitarRegistro, limitarRecuperacion } = require('../middlewares/rateLimitMiddleware');
const { requiere004 } = require('../utils/esquema');
const cuenta = require('../controllers/cuentaController');

// POST: registrar un turista (crea cliente + usuario)
router.post('/registro', limitarRegistro, registro);

// POST: iniciar sesión y obtener el token (con límite de intentos)
router.post('/login', limitarLogin, login);

// GET: datos del usuario autenticado
router.get('/perfil', verificarToken, perfil);

// Contraseña (migración 004): cambio con la actual y recuperación con token temporal de un solo uso
router.put('/password', verificarToken, requiere004, cuenta.cambiarPassword);
router.post('/recuperar', limitarRecuperacion, requiere004, cuenta.recuperar);
router.post('/restablecer', limitarRecuperacion, requiere004, cuenta.restablecer);

module.exports = router;
