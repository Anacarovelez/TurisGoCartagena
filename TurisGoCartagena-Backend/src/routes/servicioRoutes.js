const express = require('express');
const router = express.Router();
const { requiere004 } = require('../utils/esquema');
const { verificarToken, autorizar } = require('../middlewares/authMiddleware');

const {
    obtenerServicios,
    obtenerServicioPorId,
    crearServicio,
    actualizarServicio,
    eliminarServicio,
    cambiarEstadoServicio
} = require('../controllers/servicioController');

// Admin: todos los servicios. Empresa: solo los de su agencia
// (el filtro por agencia se aplica en el controlador)
router.use(verificarToken);

router.get('/', autorizar('servicios.ver'), obtenerServicios);
router.get('/:id', autorizar('servicios.ver'), obtenerServicioPorId);
router.post('/', autorizar('servicios.gestionar'), crearServicio);
router.put('/:id', autorizar('servicios.gestionar'), actualizarServicio);
router.patch('/:id/estado', autorizar('servicios.gestionar'), requiere004, cambiarEstadoServicio);
router.delete('/:id', autorizar('servicios.gestionar'), eliminarServicio);

module.exports = router;
