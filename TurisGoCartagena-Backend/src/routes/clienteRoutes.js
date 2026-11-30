const express = require('express');
const router = express.Router();
const { verificarToken, autorizar } = require('../middlewares/authMiddleware');

const {
    obtenerClientes,
    obtenerClientePorId,
    crearCliente,
    actualizarCliente,
    eliminarCliente
} = require('../controllers/clienteController');

// Admin: todos. Empresa: su cartera (clientes propios y los que le han reservado o
// contratado servicios); solo modifica los clientes registrados por ella.
router.use(verificarToken);

router.get('/', autorizar('clientes.ver'), obtenerClientes);
router.get('/:id', autorizar('clientes.ver'), obtenerClientePorId);
router.post('/', autorizar('clientes.gestionar'), crearCliente);
router.put('/:id', autorizar('clientes.gestionar'), actualizarCliente);
router.delete('/:id', autorizar('clientes.gestionar'), eliminarCliente);

module.exports = router;
