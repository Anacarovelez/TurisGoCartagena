const express = require('express');
const router = express.Router();
const { requiere004 } = require('../utils/esquema');
const { verificarToken, autorizar } = require('../middlewares/authMiddleware');

const controlador = require('../controllers/asignacionesController');

// Admin: todas. Empresa: solo las de servicios de su agencia (filtro en el controlador)
router.use(verificarToken);

router.get('/', autorizar('asignaciones.ver'), controlador.listar);
router.get('/:id/historial', autorizar('asignaciones.ver'), requiere004, controlador.historialAsignacion);
router.get('/:id', autorizar('asignaciones.ver'), controlador.obtenerPorId);
// Cambios de estado: el conductor sobre SUS asignaciones; coordinador o administrador para cancelar y atender novedades
router.patch('/:id/estado', autorizar('asignaciones.ver'), requiere004, controlador.cambiarEstadoAsignacion);
router.post('/', autorizar('asignaciones.gestionar'), controlador.crear);
router.put('/:id', autorizar('asignaciones.gestionar'), controlador.actualizar);
router.delete('/:id', autorizar('asignaciones.gestionar'), controlador.eliminar);

module.exports = router;
