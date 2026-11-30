// Rutas de la migración 004: política de cancelación de la empresa y devoluciones.
const express = require('express');
const { verificarToken, autorizar } = require('../middlewares/authMiddleware');
const { requiere004 } = require('../utils/esquema');
const c = require('../controllers/finanzasEmpresaController');

const politica = express.Router();
politica.use(verificarToken, requiere004);
politica.get('/politica-cancelacion', autorizar('agencia.ver'), c.verPolitica);
politica.put('/politica-cancelacion', autorizar('agencia.editar'), c.guardarPolitica);

// Devoluciones: las solicita quien registra pagos; las aprueba, rechaza o marca procesadas quien puede anular pagos
const devoluciones = express.Router();
devoluciones.use(verificarToken, requiere004);
devoluciones.get('/', autorizar('pagos.ver'), c.listarDevoluciones);
devoluciones.post('/', autorizar('pagos.registrar'), c.solicitarDevolucion);
devoluciones.patch('/:id', autorizar('pagos.anular'), c.resolverDevolucion);

module.exports = { politica, devoluciones };
