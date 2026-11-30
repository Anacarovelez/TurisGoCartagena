// Reportes por empresa y período (permiso reportes.ver) y notificaciones propias.
const express = require('express');
const { verificarToken, autorizar } = require('../middlewares/authMiddleware');
const { requiere004 } = require('../utils/esquema');
const c = require('../controllers/reportesController');

const reportes = express.Router();
reportes.get('/resumen', verificarToken, autorizar('reportes.ver'), c.resumen);

// Cualquier usuario autenticado ve y marca solo SUS notificaciones
const notificaciones = express.Router();
notificaciones.use(verificarToken, requiere004);
notificaciones.get('/', c.misNotificaciones);
notificaciones.patch('/leidas', c.marcarTodas);
notificaciones.patch('/:id/leida', c.marcarLeida);

module.exports = { reportes, notificaciones };
