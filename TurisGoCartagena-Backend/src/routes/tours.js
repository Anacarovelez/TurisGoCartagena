const express = require('express');
const router = express.Router();
const { verificarToken, autorizar } = require('../middlewares/authMiddleware');
const { tienePermiso } = require('../config/permisos');

const {
    obtenerTours,
    obtenerToursGestion,
    obtenerTourPorId,
    crearTour,
    actualizarTour,
    eliminarTour
} = require('../controllers/toursController');

// Públicas: cualquier visitante puede explorar las experiencias
router.get('/', obtenerTours);

// Catálogo completo para el panel (va antes de /:id): quien vende o gestiona el catálogo
router.get('/gestion', verificarToken, (req, res, next) => (
    tienePermiso(req.usuario, 'reservas.ver') || tienePermiso(req.usuario, 'catalogo.gestionar')
        ? next() : res.status(403).json({ mensaje: 'No tienes permiso para ver el catálogo de gestión' })
), obtenerToursGestion);
router.get('/:id', obtenerTourPorId);

// Gestión del catálogo: admin o empresa con permiso (solo sobre su agencia)
const gestion = [verificarToken, autorizar('catalogo.gestionar')];

router.post('/', gestion, crearTour);
router.put('/:id', gestion, actualizarTour);
router.delete('/:id', gestion, eliminarTour);

module.exports = router;
