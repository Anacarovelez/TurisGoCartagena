const express = require('express');
const router = express.Router();
const { verificarToken, autorizar } = require('../middlewares/authMiddleware');

const {
    obtenerEmpleados,
    obtenerEmpleadoPorId,
    crearEmpleado,
    actualizarEmpleado,
    cambiarEstadoEmpleado,
    cambiarRol,
    darAcceso
} = require('../controllers/empleadosController');

// Admin: todos los empleados (al crear indica id_agencia).
// Empresa: solo los de su agencia, según su rol (empleados.ver / empleados.gestionar).
router.use(verificarToken);

router.get('/', autorizar('empleados.ver'), obtenerEmpleados);
router.get('/:id', autorizar('empleados.ver'), obtenerEmpleadoPorId);
router.post('/', autorizar('empleados.gestionar'), crearEmpleado);
router.put('/:id', autorizar('empleados.gestionar'), actualizarEmpleado);
router.patch('/:id/estado', autorizar('empleados.gestionar'), cambiarEstadoEmpleado);
router.patch('/:id/rol', autorizar('empleados.gestionar'), cambiarRol);
router.post('/:id/acceso', autorizar('empleados.gestionar'), darAcceso);

module.exports = router;
