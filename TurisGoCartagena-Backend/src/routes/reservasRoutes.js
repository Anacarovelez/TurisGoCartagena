const express = require('express');
const router = express.Router();
const { verificarToken, autorizar } = require('../middlewares/authMiddleware');

const {
    obtenerReservas,
    obtenerReservaPorId,
    crearReserva,
    actualizarReserva,
    eliminarReserva
} = require('../controllers/reservasController');

// Todas requieren sesión. El controlador filtra por propietario:
//   turista -> solo sus reservas; empresa -> solo las de su agencia
router.use(verificarToken);

router.get('/', autorizar('reservas.ver', { turista: true }), obtenerReservas);
router.get('/:id', autorizar('reservas.ver', { turista: true }), obtenerReservaPorId);

// Crear (misma lógica de cupos para todos):
//   turista -> a su nombre, canal Marketplace
//   empresa -> reservas internas (WhatsApp, llamada, venta directa), con permiso reservas.crear
//   admin   -> por cualquier cliente
router.post('/', autorizar('reservas.crear', { turista: true }), crearReserva);

// Confirmar, cambiar cantidad: admin o empresa con permiso
router.put('/:id', autorizar('reservas.gestionar'), actualizarReserva);

// Cancelar (libera cupos): admin, empresa con permiso o el turista dueño
router.delete('/:id', autorizar('reservas.gestionar', { turista: true }), eliminarReserva);

module.exports = router;
