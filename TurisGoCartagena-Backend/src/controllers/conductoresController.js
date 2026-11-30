const db = require('../config/db');
const { agenciaParaCrear, esAgenciaInexistente } = require('../utils/agencia');
const { filtroEmpresa } = require('../utils/empresa');
const { serviciosPendientes, listaServicios, formatoFecha } = require('../utils/flota');

// =====================================================
// Conductores de cada empresa.
// - La empresa solo ve y gestiona los suyos (lo ajeno es 404).
// - No se eliminan desde el panel: se desactivan (conservan su historial).
// - Con servicios futuros asignados no se desactivan ni se les acorta la
//   licencia por debajo de la fecha de esos servicios.
// =====================================================

const ESTADOS = ['Activo', 'Inactivo'];
const TEXTOS = { tipo_documento: 20, numero_documento: 50, telefono: 20, numero_licencia: 50, categoria_licencia: 10 };

const consultaConductores = `
    SELECT
        c.id_conductor, c.id_agencia, c.tipo_documento, c.numero_documento, c.nombres, c.apellidos,
        c.telefono, c.numero_licencia, c.categoria_licencia, c.fecha_vencimiento_licencia, c.estado_conductor,
        e.id_empleado, u.estado_usuario AS estado_acceso,
        (SELECT COUNT(*) FROM asignacion_servicio a JOIN servicio s ON s.id_servicio = a.id_servicio
         WHERE a.id_conductor = c.id_conductor
           AND (s.estado_servicio IS NULL OR s.estado_servicio NOT IN ('Realizado', 'Cancelado'))
           AND (s.fecha_servicio IS NULL OR s.fecha_servicio >= CURDATE())) AS servicios_pendientes
    FROM conductor c
    LEFT JOIN empleado e ON e.id_conductor = c.id_conductor
    LEFT JOIN usuario u ON u.id_usuario = e.id_usuario
`;

function idValido(valor) {
    const n = Number(valor);
    return Number.isInteger(n) && n > 0 ? n : null;
}

// Valida el cuerpo completo (crear y editar usan los mismos campos)
function validar(cuerpo) {
    const errores = [];
    const valores = {};
    for (const campo of ['nombres', 'apellidos']) {
        const v = cuerpo[campo];
        if (typeof v !== 'string' || !v.trim()) return { obligatorio: true };
        if (v.trim().length > 100) errores.push(`El campo ${campo} admite máximo 100 caracteres`);
        valores[campo] = v.trim();
    }
    for (const [campo, maximo] of Object.entries(TEXTOS)) {
        const v = cuerpo[campo];
        if (v === undefined || v === null || v === '') { valores[campo] = null; continue; }
        if (typeof v !== 'string' || v.trim().length > maximo) errores.push(`El campo ${campo} debe ser texto de máximo ${maximo} caracteres`);
        else valores[campo] = v.trim() || null;
    }
    const f = cuerpo.fecha_vencimiento_licencia;
    if (f === undefined || f === null || f === '') valores.fecha_vencimiento_licencia = null;
    else if (typeof f !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(f) || Number.isNaN(new Date(`${f}T00:00:00`).getTime())) {
        errores.push('La fecha_vencimiento_licencia debe tener formato YYYY-MM-DD');
    } else valores.fecha_vencimiento_licencia = f;
    const estado = cuerpo.estado_conductor || 'Activo';
    if (!ESTADOS.includes(estado)) errores.push(`El estado_conductor debe ser uno de: ${ESTADOS.join(', ')}`);
    valores.estado_conductor = estado;
    return { valores, errores };
}

function responderValidacion(res, v) {
    if (v.obligatorio) return res.status(400).json({ mensaje: 'Los nombres y apellidos del conductor son obligatorios' });
    if (v.errores.length) return res.status(400).json({ mensaje: 'Datos del conductor inválidos', errores: v.errores });
    return null;
}

// GET /api/conductores
const obtenerConductores = async (req, res) => {
    try {
        const f = filtroEmpresa(req, 'c.id_agencia');
        const [conductores] = await db.query(`${consultaConductores} WHERE 1 = 1${f.sql} ORDER BY c.id_conductor DESC`, f.params);
        return res.status(200).json(conductores);
    } catch (error) {
        console.error('Error al consultar conductores:', error);
        return res.status(500).json({ mensaje: 'Error al consultar los conductores', error: error.message });
    }
};

// GET /api/conductores/:id
const obtenerConductorPorId = async (req, res) => {
    try {
        const id = idValido(req.params.id);
        if (!id) return res.status(400).json({ mensaje: 'El ID del conductor no es válido' });
        const f = filtroEmpresa(req, 'c.id_agencia');
        const [conductores] = await db.query(`${consultaConductores} WHERE c.id_conductor = ?${f.sql}`, [id, ...f.params]);
        if (conductores.length === 0) return res.status(404).json({ mensaje: 'Conductor no encontrado' });
        return res.status(200).json(conductores[0]);
    } catch (error) {
        console.error('Error al consultar conductor:', error);
        return res.status(500).json({ mensaje: 'Error al consultar el conductor', error: error.message });
    }
};

// POST /api/conductores
const crearConductor = async (req, res) => {
    try {
        const v = validar(req.body || {});
        const invalido = responderValidacion(res, v);
        if (invalido) return invalido;

        const agencia = agenciaParaCrear(req);
        if (agencia.error) return res.status(400).json({ mensaje: agencia.error });

        const valores = { id_agencia: agencia.id, ...v.valores };
        const columnas = Object.keys(valores);
        const [resultado] = await db.query(
            `INSERT INTO conductor (${columnas.map((c) => `\`${c}\``).join(', ')}) VALUES (${columnas.map(() => '?').join(', ')})`,
            columnas.map((c) => valores[c]));
        return res.status(201).json({ mensaje: 'Conductor registrado correctamente', id_conductor: resultado.insertId });
    } catch (error) {
        console.error('Error al registrar conductor:', error);
        if (esAgenciaInexistente(error)) return res.status(400).json({ mensaje: 'La agencia indicada no existe' });
        if (error.errno === 1062) return res.status(409).json({ mensaje: 'Ya existe un conductor con ese número de documento' });
        return res.status(500).json({ mensaje: 'Error al registrar el conductor', error: error.message });
    }
};

// PUT /api/conductores/:id  (cuerpo completo)
const actualizarConductor = async (req, res) => {
    let conexion;
    try {
        const id = idValido(req.params.id);
        if (!id) return res.status(400).json({ mensaje: 'El ID del conductor no es válido' });
        const v = validar(req.body || {});
        const invalido = responderValidacion(res, v);
        if (invalido) return invalido;

        conexion = await db.getConnection();
        await conexion.beginTransaction();
        const f = filtroEmpresa(req, 'id_agencia');
        // Bloquea al conductor: las asignaciones también lo bloquean
        const [existentes] = await conexion.query(`SELECT id_conductor FROM conductor WHERE id_conductor = ?${f.sql} FOR UPDATE`, [id, ...f.params]);
        if (existentes.length === 0) {
            await conexion.rollback();
            return res.status(404).json({ mensaje: 'Conductor no encontrado' });
        }

        const pendientes = await serviciosPendientes(conexion, 'conductor', id);
        if (v.valores.estado_conductor !== 'Activo' && pendientes.length) {
            await conexion.rollback();
            return res.status(409).json({
                mensaje: `El conductor tiene servicios asignados pendientes: ${listaServicios(pendientes)}. Reasígnalos antes de desactivarlo`,
                motivo: 'CONDUCTOR_CON_SERVICIOS', servicios: pendientes.map((p) => p.id_servicio)
            });
        }
        const licencia = v.valores.fecha_vencimiento_licencia;
        const fuera = pendientes.filter((p) => p.fecha_servicio && (!licencia || licencia < formatoFecha(p.fecha_servicio)));
        if (fuera.length) {
            await conexion.rollback();
            return res.status(409).json({
                mensaje: `La licencia debe estar vigente para sus servicios asignados: ${listaServicios(fuera)}`,
                motivo: 'LICENCIA_VENCIDA', servicios: fuera.map((p) => p.id_servicio)
            });
        }

        const columnas = Object.keys(v.valores);
        await conexion.query(`UPDATE conductor SET ${columnas.map((c) => `\`${c}\` = ?`).join(', ')} WHERE id_conductor = ?`,
            [...columnas.map((c) => v.valores[c]), id]);
        await conexion.commit();
        return res.status(200).json({ mensaje: 'Conductor actualizado correctamente', id_conductor: id });
    } catch (error) {
        if (conexion) await conexion.rollback().catch(() => {});
        console.error('Error al actualizar conductor:', error);
        if (error.errno === 1062) return res.status(409).json({ mensaje: 'Ya existe un conductor con ese número de documento' });
        return res.status(500).json({ mensaje: 'Error al actualizar el conductor', error: error.message });
    } finally {
        if (conexion) conexion.release();
    }
};

// DELETE /api/conductores/:id  (solo sin historial: la llave foránea lo impide si tiene asignaciones)
const eliminarConductor = async (req, res) => {
    try {
        const id = idValido(req.params.id);
        if (!id) return res.status(400).json({ mensaje: 'El ID del conductor no es válido' });
        const f = filtroEmpresa(req, 'id_agencia');
        const [resultado] = await db.query(`DELETE FROM conductor WHERE id_conductor = ?${f.sql}`, [id, ...f.params]);
        if (resultado.affectedRows === 0) return res.status(404).json({ mensaje: 'Conductor no encontrado' });
        return res.status(200).json({ mensaje: 'Conductor eliminado correctamente', id_conductor: id });
    } catch (error) {
        console.error('Error al eliminar conductor:', error);
        if (error.errno === 1451) {
            return res.status(409).json({ mensaje: 'No se puede eliminar el conductor porque tiene asignaciones de servicio u otros registros relacionados' });
        }
        return res.status(500).json({ mensaje: 'Error al eliminar el conductor', error: error.message });
    }
};

module.exports = {
    obtenerConductores,
    obtenerConductorPorId,
    crearConductor,
    actualizarConductor,
    eliminarConductor
};
