const express = require('express');
const router = express.Router();
const { verificarToken, autorizar } = require('../middlewares/authMiddleware');

const {
    obtenerPagos,
    obtenerEstadoCuenta,
    obtenerPagoPorId,
    crearPago,
    actualizarPago,
    anularPago,
    eliminarPago
} = require('../controllers/pagosController');

// Admin: todos. Empresa: pagos de sus reservas y servicios (filtro en el controlador)
router.use(verificarToken);

// Listar pagos (filtros opcionales: estado, id_reserva, id_servicio)
router.get('/', autorizar('pagos.ver'), obtenerPagos);

// Estado de cuenta (va antes de /:id para que "estado-cuenta" no se lea como un ID)
router.get('/estado-cuenta', autorizar('pagos.ver'), obtenerEstadoCuenta);

router.get('/:id', autorizar('pagos.ver'), obtenerPagoPorId);

// Registrar un pago (no puede superar el saldo pendiente)
router.post('/', autorizar('pagos.registrar'), crearPago);

// Anular un pago conservando quién, cuándo y por qué
router.post('/:id/anular', autorizar('pagos.anular'), anularPago);

// Actualizar solo datos no monetarios (método, referencia, observaciones)
router.put('/:id', autorizar('pagos.registrar'), actualizarPago);

// Los pagos no se eliminan: responde 405
router.delete('/:id', autorizar('pagos.ver'), eliminarPago);

module.exports = router;
