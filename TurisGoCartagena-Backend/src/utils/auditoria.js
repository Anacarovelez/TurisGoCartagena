// Registro de auditoría reutilizable (tabla evento_auditoria, migración 004).
// Guarda quién, qué empresa, qué entidad, qué acción, valores anterior y nuevo, y motivo.
// No guarda contraseñas, hashes, tokens ni datos personales innecesarios: los campos
// sensibles se eliminan antes de guardar. Sin la 004 no hace nada.
const { tiene004 } = require('./esquema');

const SENSIBLES = /password|hash|token|clave|secret/i;

function limpiar(valor) {
    if (valor === undefined || valor === null) return null;
    if (typeof valor !== 'object') return { valor };
    const limpio = {};
    for (const [k, v] of Object.entries(valor)) {
        if (!SENSIBLES.test(k) && v !== undefined) limpio[k] = v instanceof Date ? v.toISOString() : v;
    }
    return limpio;
}

// conexion: la misma conexión de la transacción (si falla, se deshace todo junto)
async function registrarEvento(conexion, { req, idUsuario, idAgencia, entidad, idEntidad, accion, antes, despues, motivo }) {
    if (!(await tiene004())) return;
    const usuario = idUsuario !== undefined ? idUsuario : (req?.usuario?.id_usuario ?? null);
    const agencia = idAgencia !== undefined ? idAgencia : (req?.usuario?.id_agencia ?? null);
    const a = limpiar(antes), d = limpiar(despues);
    await conexion.query(
        `INSERT INTO evento_auditoria (id_usuario, id_agencia, entidad, id_entidad, accion, valor_anterior, valor_nuevo, motivo)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [usuario, agencia, entidad, idEntidad, accion, a ? JSON.stringify(a) : null, d ? JSON.stringify(d) : null,
         motivo ? String(motivo).slice(0, 500) : null]);
}

// Historial de una entidad, más reciente primero
async function historial(conexion, entidad, idEntidad) {
    if (!(await tiene004())) return [];
    const [filas] = await conexion.query(
        `SELECT e.id_evento, e.fecha, e.accion, e.valor_anterior, e.valor_nuevo, e.motivo, e.id_usuario, u.nombre AS usuario
         FROM evento_auditoria e LEFT JOIN usuario u ON u.id_usuario = e.id_usuario
         WHERE e.entidad = ? AND e.id_entidad = ? ORDER BY e.id_evento DESC`, [entidad, idEntidad]);
    return filas;
}

module.exports = { registrarEvento, historial };
