const express = require('express');
const router = express.Router();
const { verificarToken, permitirRoles } = require('../middlewares/authMiddleware');

const {
    obtenerOrigenesClientes,
    obtenerOrigenClientePorId,
    crearOrigenCliente,
    actualizarOrigenCliente,
    eliminarOrigenCliente
} = require('../controllers/origenes_clientesController');

router.use(verificarToken);

// Catálogo de la plataforma: lo consultan admin y empresas (al registrar clientes);
// solo el admin lo modifica
router.get('/', permitirRoles('admin', 'empresa'), obtenerOrigenesClientes);
router.get('/:id', permitirRoles('admin', 'empresa'), obtenerOrigenClientePorId);
router.post('/', permitirRoles('admin'), crearOrigenCliente);
router.put('/:id', permitirRoles('admin'), actualizarOrigenCliente);
router.delete('/:id', permitirRoles('admin'), eliminarOrigenCliente);

module.exports = router;
