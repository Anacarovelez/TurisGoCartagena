const express = require('express');
const router = express.Router();
const { verificarToken, permitirRoles } = require('../middlewares/authMiddleware');

// Todas las rutas de vendedores: solo administrador
router.use(verificarToken, permitirRoles('admin'));

const {
    obtenerVendedores,
    obtenerVendedorPorId,
    crearVendedor,
    actualizarVendedor,
    eliminarVendedor
} = require('../controllers/vendedoresController');

router.get('/', obtenerVendedores);
router.get('/:id', obtenerVendedorPorId);
router.post('/', crearVendedor);
router.put('/:id', actualizarVendedor);
router.delete('/:id', eliminarVendedor);

module.exports = router;