const express = require('express');
const router = express.Router();
const { verificarToken, permitirRoles } = require('../middlewares/authMiddleware');

const {
    obtenerTiposServicio,
    obtenerTipoServicioPorId,
    crearTipoServicio,
    actualizarTipoServicio,
    eliminarTipoServicio
} = require('../controllers/tipos_servicioController');

router.use(verificarToken);

// Catálogo de la plataforma: lo consultan admin y empresas; solo el admin lo modifica
router.get('/', permitirRoles('admin', 'empresa'), obtenerTiposServicio);
router.get('/:id', permitirRoles('admin', 'empresa'), obtenerTipoServicioPorId);
router.post('/', permitirRoles('admin'), crearTipoServicio);
router.put('/:id', permitirRoles('admin'), actualizarTipoServicio);
router.delete('/:id', permitirRoles('admin'), eliminarTipoServicio);

module.exports = router;
