const express = require('express');
const router = express.Router();
const { verificarToken, autorizar } = require('../middlewares/authMiddleware');

const {
    obtenerDisponibilidades,
    obtenerDisponibilidadPorId,
    crearDisponibilidad,
    actualizarDisponibilidad,
    eliminarDisponibilidad
} = require('../controllers/disponibilidadesController');

// Públicas: cualquier visitante puede consultar horarios y cupos
router.get('/', obtenerDisponibilidades);
router.get('/:id', obtenerDisponibilidadPorId);

// Gestión: admin o empresa con permiso (solo sobre sus experiencias)
const gestion = [verificarToken, autorizar('catalogo.gestionar')];

router.post('/', gestion, crearDisponibilidad);
router.put('/:id', gestion, actualizarDisponibilidad);
router.delete('/:id', gestion, eliminarDisponibilidad);

module.exports = router;
