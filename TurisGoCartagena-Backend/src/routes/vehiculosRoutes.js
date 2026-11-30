const express = require('express');
const router = express.Router();
const { verificarToken, autorizar } = require('../middlewares/authMiddleware');

const {
    obtenerVehiculos,
    obtenerVehiculoPorId,
    crearVehiculo,
    actualizarVehiculo,
    eliminarVehiculo
} = require('../controllers/vehiculosController');

// Admin: todos. Empresa: solo los vehículos de su agencia (filtro en el controlador)
router.use(verificarToken);

router.get('/', autorizar('flota.ver'), obtenerVehiculos);
router.get('/:id', autorizar('flota.ver'), obtenerVehiculoPorId);
router.post('/', autorizar('flota.gestionar'), crearVehiculo);
router.put('/:id', autorizar('flota.gestionar'), actualizarVehiculo);
router.delete('/:id', autorizar('flota.gestionar'), eliminarVehiculo);

module.exports = router;
