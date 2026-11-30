const express = require('express');
const router = express.Router();
const { verificarToken, autorizar } = require('../middlewares/authMiddleware');

const {
    obtenerConductores,
    obtenerConductorPorId,
    crearConductor,
    actualizarConductor,
    eliminarConductor
} = require('../controllers/conductoresController');

// Admin: todos. Empresa: solo los conductores de su agencia (filtro en el controlador)
router.use(verificarToken);

router.get('/', autorizar('flota.ver'), obtenerConductores);
router.get('/:id', autorizar('flota.ver'), obtenerConductorPorId);
router.post('/', autorizar('flota.gestionar'), crearConductor);
router.put('/:id', autorizar('flota.gestionar'), actualizarConductor);
router.delete('/:id', autorizar('flota.gestionar'), eliminarConductor);

module.exports = router;
