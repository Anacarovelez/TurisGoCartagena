// Procesos automáticos ejecutados a demanda por el administrador de la plataforma.
const express = require('express');
const { verificarToken, permitirRoles } = require('../middlewares/authMiddleware');
const { requiere004 } = require('../utils/esquema');
const { ejecutarProcesos } = require('../utils/procesos');

const router = express.Router();
router.post('/ejecutar', verificarToken, permitirRoles('admin'), requiere004, async (req, res) => {
    try {
        return res.status(200).json({ mensaje: 'Procesos ejecutados', ...(await ejecutarProcesos()) });
    } catch (error) {
        console.error('procesos:', error.message);
        return res.status(500).json({ mensaje: 'Error al ejecutar los procesos' });
    }
});
module.exports = router;
