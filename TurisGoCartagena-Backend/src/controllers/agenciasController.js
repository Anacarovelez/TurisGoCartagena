const db = require('../config/db');
const { tiene004 } = require('../utils/esquema');
const { camposAgencia004 } = require('../utils/marketplace');
const { registrarEvento } = require('../utils/auditoria');

// Con la 004: RNT declarado (número y vigencia). Valida antes de escribir y aplica después.
async function rnt004(cuerpo) {
    if (!(await tiene004())) return { sets: [], valores: [] };
    return camposAgencia004(cuerpo || {});
}

// La empresa solo puede ver y editar su propia agencia
function esAgenciaAjena(req, idAgencia) {
    return req.usuario.rol === 'empresa' && req.usuario.id_agencia !== idAgencia;
}

// Estados de una empresa. Inactiva: sus cuentas no inician sesión y su catálogo
// deja de ser reservable en el Marketplace (los datos e historial se conservan).
const ESTADOS_AGENCIA = ['Activa', 'Inactiva'];
const estadoInvalido = (estado) => estado !== undefined && estado !== null && estado !== '' && !ESTADOS_AGENCIA.includes(estado);

// Longitudes de la tabla agencia (evita errores 500 por textos demasiado largos)
const LONGITUDES = { nombre_agencia: 100, nit: 50, telefono: 20, email: 100, direccion: 150, contacto_principal: 100 };
function errorDeLongitud(cuerpo) {
    for (const [campo, maximo] of Object.entries(LONGITUDES)) {
        const v = cuerpo[campo];
        if (v !== undefined && v !== null && (typeof v !== 'string' || v.trim().length > maximo)) {
            return `El campo ${campo} debe ser texto de máximo ${maximo} caracteres`;
        }
    }
    if (cuerpo.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cuerpo.email)) return 'El correo de la agencia no tiene un formato válido';
    return null;
}

// Conteos para el panel del administrador de la plataforma
const RESUMEN_ADMIN = `,
    (SELECT COUNT(*) FROM usuario u WHERE u.id_agencia = ag.id_agencia) AS cuentas,
    (SELECT COUNT(*) FROM usuario u WHERE u.id_agencia = ag.id_agencia AND u.estado_usuario = 'Activo') AS cuentas_activas,
    (SELECT COUNT(*) FROM experiencia e WHERE e.id_agencia = ag.id_agencia) AS experiencias,
    (SELECT COUNT(*) FROM reserva r JOIN disponibilidad_experiencia d ON d.id_disponibilidad = r.id_disponibilidad
       JOIN experiencia e ON e.id_experiencia = d.id_experiencia WHERE e.id_agencia = ag.id_agencia) AS reservas,
    (SELECT COUNT(*) FROM vehiculo v WHERE v.id_agencia = ag.id_agencia) AS vehiculos`;

// GET /api/agencias
const obtenerAgencias = async (req, res) => {
    try {
        const esEmpresa = req.usuario.rol === 'empresa';

        const [agencias] = await db.query(
            `SELECT ag.*${esEmpresa ? '' : RESUMEN_ADMIN} FROM agencia ag
             ${esEmpresa ? 'WHERE ag.id_agencia = ?' : ''}
             ORDER BY ag.id_agencia DESC`,
            esEmpresa ? [req.usuario.id_agencia] : []
        );

        return res.status(200).json(agencias);
    } catch (error) {
        console.error('Error al listar agencias:', error);
        return res.status(500).json({
            mensaje: 'Error al consultar las agencias',
            error: error.message
        });
    }
};

// GET /api/agencias/:id
const obtenerAgenciaPorId = async (req, res) => {
    try {
        const id = Number(req.params.id);

        if (!Number.isInteger(id) || id <= 0) {
            return res.status(400).json({
                mensaje: 'El ID de la agencia no es válido'
            });
        }

        if (esAgenciaAjena(req, id)) {
            return res.status(404).json({
                mensaje: 'Agencia no encontrada'
            });
        }

        const [agencias] = await db.query(
            'SELECT * FROM agencia WHERE id_agencia = ?',
            [id]
        );

        if (agencias.length === 0) {
            return res.status(404).json({
                mensaje: 'Agencia no encontrada'
            });
        }

        return res.status(200).json(agencias[0]);
    } catch (error) {
        console.error('Error al consultar agencia:', error);
        return res.status(500).json({
            mensaje: 'Error al consultar la agencia',
            error: error.message
        });
    }
};

// POST /api/agencias
const crearAgencia = async (req, res) => {
    try {
        const {
            nombre_agencia,
            nit,
            telefono,
            email,
            direccion,
            contacto_principal,
            estado_agencia
        } = req.body || {};

        if (
            typeof nombre_agencia !== 'string' ||
            nombre_agencia.trim() === ''
        ) {
            return res.status(400).json({
                mensaje: 'El nombre de la agencia es obligatorio'
            });
        }

        if (estadoInvalido(estado_agencia)) {
            return res.status(400).json({ mensaje: `El estado_agencia debe ser uno de: ${ESTADOS_AGENCIA.join(', ')}` });
        }
        const longitud = errorDeLongitud(req.body);
        if (longitud) return res.status(400).json({ mensaje: longitud });
        const rnt = await rnt004(req.body);
        if (rnt.error) return res.status(400).json({ mensaje: rnt.error });

        const [resultado] = await db.query(
            `INSERT INTO agencia (
                nombre_agencia,
                nit,
                telefono,
                email,
                direccion,
                contacto_principal,
                estado_agencia
            ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [
                nombre_agencia.trim(),
                nit || null,
                telefono || null,
                email || null,
                direccion || null,
                contacto_principal || null,
                estado_agencia || 'Activa'
            ]
        );

        if (rnt.sets.length) await db.query(`UPDATE agencia SET ${rnt.sets.join(', ')} WHERE id_agencia = ?`, [...rnt.valores, resultado.insertId]);

        return res.status(201).json({
            mensaje: 'Agencia creada correctamente',
            id_agencia: resultado.insertId
        });
    } catch (error) {
        console.error('Error al crear agencia:', error);
        return res.status(500).json({
            mensaje: 'Error al crear la agencia',
            error: error.message
        });
    }
};

// PUT /api/agencias/:id
const actualizarAgencia = async (req, res) => {
    try {
        const id = Number(req.params.id);

        if (!Number.isInteger(id) || id <= 0) {
            return res.status(400).json({
                mensaje: 'El ID de la agencia no es válido'
            });
        }

        if (esAgenciaAjena(req, id)) {
            return res.status(404).json({
                mensaje: 'Agencia no encontrada'
            });
        }

        const {
            nombre_agencia,
            nit,
            telefono,
            email,
            direccion,
            contacto_principal,
            estado_agencia
        } = req.body || {};

        if (
            typeof nombre_agencia !== 'string' ||
            nombre_agencia.trim() === ''
        ) {
            return res.status(400).json({
                mensaje: 'El nombre de la agencia es obligatorio'
            });
        }

        if (estadoInvalido(estado_agencia)) {
            return res.status(400).json({ mensaje: `El estado_agencia debe ser uno de: ${ESTADOS_AGENCIA.join(', ')}` });
        }
        const longitud = errorDeLongitud(req.body);
        if (longitud) return res.status(400).json({ mensaje: longitud });
        const rnt = await rnt004(req.body);
        if (rnt.error) return res.status(400).json({ mensaje: rnt.error });

        // Solo el admin cambia el estado; para la empresa se conserva el actual
        const nuevoEstado = req.usuario.rol === 'admin'
            ? (estado_agencia || 'Activa')
            : null;

        const [resultado] = await db.query(
            `UPDATE agencia SET
                nombre_agencia = ?,
                nit = ?,
                telefono = ?,
                email = ?,
                direccion = ?,
                contacto_principal = ?,
                estado_agencia = COALESCE(?, estado_agencia)
             WHERE id_agencia = ?`,
            [
                nombre_agencia.trim(),
                nit || null,
                telefono || null,
                email || null,
                direccion || null,
                contacto_principal || null,
                nuevoEstado,
                id
            ]
        );

        if (resultado.affectedRows === 0) {
            const [agencias] = await db.query(
                'SELECT id_agencia FROM agencia WHERE id_agencia = ?',
                [id]
            );

            if (agencias.length === 0) {
                return res.status(404).json({
                    mensaje: 'Agencia no encontrada'
                });
            }
        }

        if (rnt.sets.length) {
            await db.query(`UPDATE agencia SET ${rnt.sets.join(', ')} WHERE id_agencia = ?`, [...rnt.valores, id]);
            await registrarEvento(db, { req, idAgencia: id, entidad: 'agencia', idEntidad: id, accion: 'editar_rnt',
                despues: Object.fromEntries(rnt.sets.map((c, i) => [c.split(' ')[0], rnt.valores[i]])) });
        }

        return res.status(200).json({
            mensaje: 'Agencia actualizada correctamente',
            id_agencia: id
        });
    } catch (error) {
        console.error('Error al actualizar agencia:', error);
        return res.status(500).json({
            mensaje: 'Error al actualizar la agencia',
            error: error.message
        });
    }
};

// DELETE /api/agencias/:id
const eliminarAgencia = async (req, res) => {
    try {
        const id = Number(req.params.id);

        if (!Number.isInteger(id) || id <= 0) {
            return res.status(400).json({
                mensaje: 'El ID de la agencia no es válido'
            });
        }

        const [resultado] = await db.query(
            'DELETE FROM agencia WHERE id_agencia = ?',
            [id]
        );

        if (resultado.affectedRows === 0) {
            return res.status(404).json({
                mensaje: 'Agencia no encontrada'
            });
        }

        return res.status(200).json({
            mensaje: 'Agencia eliminada correctamente'
        });
    } catch (error) {
        console.error('Error al eliminar agencia:', error);

        if (
            error.code === 'ER_ROW_IS_REFERENCED_2' ||
            error.code === 'ER_ROW_IS_REFERENCED'
        ) {
            return res.status(409).json({
                mensaje: 'No se puede eliminar la agencia porque tiene registros relacionados'
            });
        }

        return res.status(500).json({
            mensaje: 'Error al eliminar la agencia',
            error: error.message
        });
    }
};

module.exports = {
    obtenerAgencias,
    obtenerAgenciaPorId,
    crearAgencia,
    actualizarAgencia,
    eliminarAgencia
};