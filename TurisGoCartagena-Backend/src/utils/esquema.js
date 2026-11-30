// ¿La base tiene la migración 004 (procesos de negocio)?
// La base real puede no tenerla: en ese caso el backend conserva el comportamiento
// anterior y las funciones nuevas responden 503 explicando que falta la migración.
// El resultado se guarda en memoria (si se aplica la 004 hay que reiniciar el servidor).
const db = require('../config/db');

let con004 = null;

async function tiene004() {
    if (con004 === null) {
        try {
            const [[fila]] = await db.query("SELECT COUNT(*) AS n FROM schema_migracion WHERE version = '004'");
            con004 = Number(fila.n) > 0;
        } catch {
            con004 = false;
        }
    }
    return con004;
}

// Middleware para las rutas que solo existen con la 004
function requiere004(req, res, next) {
    tiene004().then((ok) => {
        if (ok) return next();
        return res.status(503).json({
            mensaje: 'Esta función requiere la migración 004 de la base de datos, que no está aplicada en esta base',
            motivo: 'MIGRACION_004_PENDIENTE'
        });
    }).catch(next);
}

module.exports = { tiene004, requiere004 };
