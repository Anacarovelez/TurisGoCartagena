const express = require('express');
const router = express.Router();
const { verificarToken, permitirRoles } = require('../middlewares/authMiddleware');

const {
    obtenerUsuarios,
    obtenerUsuarioPorId,
    crearUsuario,
    cambiarEstadoUsuario
} = require('../controllers/usuariosController');

// Gestión de cuentas: solo administrador
router.use(verificarToken, permitirRoles('admin'));

// GET: listar usuarios
router.get('/', obtenerUsuarios);

// GET: consultar un usuario
router.get('/:id', obtenerUsuarioPorId);

// POST: crear usuario empresa o admin
router.post('/', crearUsuario);

// PATCH: activar o desactivar una cuenta
router.patch('/:id/estado', cambiarEstadoUsuario);

// Soporte: enlace temporal de recuperación para entregar al titular (migración 004)
router.post('/:id/enlace-recuperacion', require('../utils/esquema').requiere004, require('../controllers/cuentaController').enlaceRecuperacionAdmin);

module.exports = router;
