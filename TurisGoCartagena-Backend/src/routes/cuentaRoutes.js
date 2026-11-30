// Cuenta propia y solicitudes del titular (migración 004).
const express = require('express');
const { verificarToken, permitirRoles } = require('../middlewares/authMiddleware');
const { requiere004 } = require('../utils/esquema');
const c = require('../controllers/cuentaController');

const miCuenta = express.Router();
miCuenta.use(verificarToken, requiere004);
miCuenta.get('/', c.verCuenta);
miCuenta.put('/', c.actualizarCuenta);
miCuenta.put('/autorizaciones/comunicaciones', c.cambiarComunicaciones);
miCuenta.get('/solicitudes', c.misSolicitudes);
miCuenta.post('/solicitudes', c.crearSolicitud);

// El administrador de la plataforma atiende las solicitudes
const solicitudes = express.Router();
solicitudes.use(verificarToken, permitirRoles('admin'), requiere004);
solicitudes.get('/', c.listarSolicitudes);
solicitudes.patch('/:id', c.resolverSolicitud);

module.exports = { miCuenta, solicitudes };
