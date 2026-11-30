const express = require('express');
const router = express.Router();
const { verificarToken, permitirRoles, autorizar } = require('../middlewares/authMiddleware');

const {
    obtenerAgencias,
    obtenerAgenciaPorId,
    crearAgencia,
    actualizarAgencia,
    eliminarAgencia
} = require('../controllers/agenciasController');

router.use(verificarToken);

// GET: admin ve todas; la empresa solo la suya
router.get('/', autorizar('agencia.ver'), obtenerAgencias);
router.get('/:id', autorizar('agencia.ver'), obtenerAgenciaPorId);

// POST/DELETE: solo el administrador de la plataforma
router.post('/', permitirRoles('admin'), crearAgencia);
router.delete('/:id', permitirRoles('admin'), eliminarAgencia);

// PUT: admin o el administrador de la propia empresa
router.put('/:id', autorizar('agencia.editar'), actualizarAgencia);

module.exports = router;
