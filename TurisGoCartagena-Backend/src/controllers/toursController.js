const db = require('../config/db');
const { tiene004 } = require('../utils/esquema');
const { obtenerPolitica, resumenPublico } = require('../utils/politicas');
const { camposExperiencia004, SQL_OPERADOR_004, SQL_HORARIOS_RESERVABLES } = require('../utils/marketplace');

// Con la 004: guarda punto de encuentro, incluye, no incluye y restricciones (solo los enviados)
async function guardarCampos004(id, cuerpo) {
    if (!(await tiene004())) return;
    const { sets, valores } = camposExperiencia004(cuerpo);
    if (sets.length) await db.query(`UPDATE experiencia SET ${sets.join(', ')} WHERE id_experiencia = ?`, [...valores, id]);
}

// La empresa siempre trabaja sobre su propia agencia (tomada del token),
// sin importar el id_agencia que envíe en el body.
function agenciaDeLaPeticion(req, idAgenciaBody) {
    return req.usuario.rol === 'empresa'
        ? req.usuario.id_agencia
        : Number(idAgenciaBody);
}

// Filtro adicional para que la empresa solo afecte experiencias de su agencia
function filtroPropietario(req) {
    if (req.usuario.rol === 'empresa') {
        return { sql: ' AND id_agencia = ?', params: [req.usuario.id_agencia] };
    }
    return { sql: '', params: [] };
}

// =====================================================
// GET: Listar experiencias turísticas
// GET /api/tours
// =====================================================
// Marketplace público: solo experiencias activas de empresas activas, con sus horarios
// reservables. El catálogo completo de la empresa (incluidas las inactivas) está en /gestion.
const obtenerTours = async (req, res) => {
    try {
        const operador = (await tiene004()) ? SQL_OPERADOR_004 : '';
        const [tours] = await db.query(`
            SELECT
                e.*,
                a.nombre_agencia,
                a.estado_agencia${operador}${SQL_HORARIOS_RESERVABLES}
            FROM experiencia e
            INNER JOIN agencia a
                ON e.id_agencia = a.id_agencia
            WHERE e.estado_experiencia = 'Activa' AND a.estado_agencia = 'Activa'
            ORDER BY e.id_experiencia DESC
        `);

        return res.status(200).json(tours);
    } catch (error) {
        console.error('Error al consultar tours:', error);

        return res.status(500).json({
            mensaje: 'Error al consultar las experiencias turísticas',
            error: error.message
        });
    }
};


// =====================================================
// GET: Catálogo de gestión (panel)
// GET /api/tours/gestion
// Empresa: todas sus experiencias (activas e inactivas). Administrador: todas.
// =====================================================
const obtenerToursGestion = async (req, res) => {
    try {
        const propio = req.usuario.rol === 'empresa';
        const [tours] = await db.query(`
            SELECT e.*, a.nombre_agencia, a.estado_agencia${SQL_HORARIOS_RESERVABLES}
            FROM experiencia e
            INNER JOIN agencia a ON e.id_agencia = a.id_agencia
            ${propio ? 'WHERE e.id_agencia = ?' : ''}
            ORDER BY e.id_experiencia DESC
        `, propio ? [req.usuario.id_agencia] : []);
        return res.status(200).json(tours);
    } catch (error) {
        console.error('Error al consultar el catálogo de gestión:', error);
        return res.status(500).json({ mensaje: 'Error al consultar el catálogo', error: error.message });
    }
};


// =====================================================
// GET: Consultar un tour por ID
// GET /api/tours/:id
// =====================================================
const obtenerTourPorId = async (req, res) => {
    try {
        const id = Number(req.params.id);

        if (!Number.isInteger(id) || id <= 0) {
            return res.status(400).json({
                mensaje: 'El ID del tour no es válido'
            });
        }

        const operador = (await tiene004()) ? SQL_OPERADOR_004 : '';
        const [tours] = await db.query(`
            SELECT
                e.*,
                a.nombre_agencia,
                a.estado_agencia${operador}${SQL_HORARIOS_RESERVABLES}
            FROM experiencia e
            INNER JOIN agencia a
                ON e.id_agencia = a.id_agencia
            WHERE e.id_experiencia = ?
        `, [id]);

        if (tours.length === 0) {
            return res.status(404).json({
                mensaje: 'Tour no encontrado'
            });
        }

        // Con la 004: condiciones de cancelación de la empresa, visibles antes de reservar
        if (await tiene004()) {
            tours[0].politica_cancelacion = resumenPublico(await obtenerPolitica(db, tours[0].id_agencia));
        }
        return res.status(200).json(tours[0]);
    } catch (error) {
        console.error('Error al consultar tour:', error);

        return res.status(500).json({
            mensaje: 'Error al consultar el tour',
            error: error.message
        });
    }
};


// =====================================================
// POST: Crear una experiencia turística
// POST /api/tours
// =====================================================
const crearTour = async (req, res) => {
    try {
        const {
            id_agencia,
            nombre_experiencia,
            descripcion,
            ubicacion,
            duracion_horas,
            precio_por_persona,
            capacidad_maxima,
            estado_experiencia,
            imagen_url
        } = req.body || {};

        const agenciaId = agenciaDeLaPeticion(req, id_agencia);
        const v = validarExperiencia(req.body || {}, agenciaId);
        if (v.error) {
            return res.status(400).json({ mensaje: v.error });
        }
        const extra004 = camposExperiencia004(req.body || {});
        if (extra004.error) return res.status(400).json({ mensaje: extra004.error });
        const { precio, duracion, capacidad, estado, imagen } = v;

        const [resultado] = await db.query(`
            INSERT INTO experiencia (
                id_agencia,
                nombre_experiencia,
                descripcion,
                ubicacion,
                duracion_horas,
                precio_por_persona,
                capacidad_maxima,
                estado_experiencia,
                imagen_url
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `, [
            agenciaId,
            nombre_experiencia.trim(),
            descripcion || null,
            ubicacion || null,
            duracion.valor,
            precio,
            capacidad.valor,
            estado,
            imagen
        ]);

        await guardarCampos004(resultado.insertId, req.body || {});

        return res.status(201).json({
            mensaje: 'Experiencia turística creada correctamente',
            id_experiencia: resultado.insertId
        });
    } catch (error) {
        console.error('Error al crear tour:', error);

        if (
            error.code === 'ER_NO_REFERENCED_ROW_2' ||
            error.code === 'ER_NO_REFERENCED'
        ) {
            return res.status(400).json({
                mensaje: 'La agencia indicada no existe'
            });
        }

        return res.status(500).json({
            mensaje: 'Error al crear la experiencia turística',
            error: error.message
        });
    }
};


// =====================================================
// PUT: Actualizar una experiencia
// PUT /api/tours/:id
// =====================================================
const actualizarTour = async (req, res) => {
    try {
        const id = Number(req.params.id);

        if (!Number.isInteger(id) || id <= 0) {
            return res.status(400).json({
                mensaje: 'El ID del tour no es válido'
            });
        }

        const {
            id_agencia,
            nombre_experiencia,
            descripcion,
            ubicacion,
            duracion_horas,
            precio_por_persona,
            capacidad_maxima,
            estado_experiencia,
            imagen_url
        } = req.body || {};

        const agenciaId = agenciaDeLaPeticion(req, id_agencia);
        const propietario = filtroPropietario(req);
        const v = validarExperiencia(req.body || {}, agenciaId);
        if (v.error) {
            return res.status(400).json({ mensaje: v.error });
        }
        const extra004 = camposExperiencia004(req.body || {});
        if (extra004.error) return res.status(400).json({ mensaje: extra004.error });
        const { precio, duracion, capacidad, estado, imagen } = v;

        // La capacidad no puede quedar por debajo de los cupos de sus horarios futuros
        if (capacidad.valor !== null) {
            const [[maximo]] = await db.query(
                `SELECT MAX(cupos_totales) AS cupos FROM disponibilidad_experiencia
                 WHERE TIMESTAMP(fecha, hora_inicio) > NOW()
                   AND id_experiencia IN (SELECT id_experiencia FROM experiencia WHERE id_experiencia = ?${propietario.sql})`,
                [id, ...propietario.params]
            );
            if (maximo.cupos !== null && capacidad.valor < maximo.cupos) {
                return res.status(409).json({
                    mensaje: `La capacidad no puede ser menor que los cupos de sus horarios futuros (${maximo.cupos})`
                });
            }
        }

        const [resultado] = await db.query(`
            UPDATE experiencia SET
                id_agencia = ?,
                nombre_experiencia = ?,
                descripcion = ?,
                ubicacion = ?,
                duracion_horas = ?,
                precio_por_persona = ?,
                capacidad_maxima = ?,
                estado_experiencia = ?,
                imagen_url = ?
            WHERE id_experiencia = ?${propietario.sql}
        `, [
            agenciaId,
            nombre_experiencia.trim(),
            descripcion || null,
            ubicacion || null,
            duracion.valor,
            precio,
            capacidad.valor,
            estado,
            imagen,
            id,
            ...propietario.params
        ]);

        if (resultado.affectedRows === 0) {
            const [existentes] = await db.query(
                `SELECT id_experiencia FROM experiencia
                 WHERE id_experiencia = ?${propietario.sql}`,
                [id, ...propietario.params]
            );

            if (existentes.length === 0) {
                return res.status(404).json({
                    mensaje: 'Tour no encontrado'
                });
            }
        }

        await guardarCampos004(id, req.body || {});

        return res.status(200).json({
            mensaje: 'Experiencia turística actualizada correctamente',
            id_experiencia: id
        });
    } catch (error) {
        console.error('Error al actualizar tour:', error);

        if (
            error.code === 'ER_NO_REFERENCED_ROW_2' ||
            error.code === 'ER_NO_REFERENCED'
        ) {
            return res.status(400).json({
                mensaje: 'La agencia indicada no existe'
            });
        }

        return res.status(500).json({
            mensaje: 'Error al actualizar la experiencia turística',
            error: error.message
        });
    }
};


// =====================================================
// DELETE: Eliminar una experiencia
// DELETE /api/tours/:id
// =====================================================
const eliminarTour = async (req, res) => {
    try {
        const id = Number(req.params.id);

        if (!Number.isInteger(id) || id <= 0) {
            return res.status(400).json({
                mensaje: 'El ID del tour no es válido'
            });
        }

        const propietario = filtroPropietario(req);

        const [resultado] = await db.query(
            `DELETE FROM experiencia WHERE id_experiencia = ?${propietario.sql}`,
            [id, ...propietario.params]
        );

        if (resultado.affectedRows === 0) {
            return res.status(404).json({
                mensaje: 'Tour no encontrado'
            });
        }

        return res.status(200).json({
            mensaje: 'Experiencia turística eliminada correctamente',
            id_experiencia: id
        });
    } catch (error) {
        console.error('Error al eliminar tour:', error);

        if (
            error.code === 'ER_ROW_IS_REFERENCED_2' ||
            error.code === 'ER_ROW_IS_REFERENCED'
        ) {
            return res.status(409).json({
                mensaje: 'No se puede eliminar la experiencia porque tiene registros relacionados'
            });
        }

        return res.status(500).json({
            mensaje: 'Error al eliminar la experiencia turística',
            error: error.message
        });
    }
};


// =====================================================
// Validación común de crear y editar una experiencia
// Devuelve { error } o los valores listos para guardar.
// =====================================================
const ESTADOS_EXPERIENCIA = ['Activa', 'Inactiva'];

function validarExperiencia(cuerpo, agenciaId) {
    const { nombre_experiencia, ubicacion, precio_por_persona, duracion_horas, capacidad_maxima, estado_experiencia, imagen_url } = cuerpo;

    if (!Number.isInteger(agenciaId) || agenciaId <= 0) {
        return { error: 'Debes indicar un ID de agencia válido' };
    }
    if (typeof nombre_experiencia !== 'string' || nombre_experiencia.trim() === '') {
        return { error: 'El nombre de la experiencia es obligatorio' };
    }
    if (nombre_experiencia.trim().length > 150) {
        return { error: 'El nombre de la experiencia admite máximo 150 caracteres' };
    }
    if (ubicacion && (typeof ubicacion !== 'string' || ubicacion.length > 150)) {
        return { error: 'La ubicación admite máximo 150 caracteres' };
    }

    const precio = Number(precio_por_persona);
    if (precio_por_persona === undefined || precio_por_persona === null || precio_por_persona === '' ||
        !Number.isFinite(precio) || precio < 0 || precio > 99999999) {
        return { error: 'El precio por persona debe ser un número entre 0 y 99.999.999' };
    }

    const duracion = validarNumeroOpcional(duracion_horas, 0);
    const capacidad = validarNumeroOpcional(capacidad_maxima, 1);
    if (duracion.error || capacidad.error || (duracion.valor !== null && duracion.valor > 999)) {
        return { error: 'La duración debe ser positiva (máximo 999 horas) y la capacidad debe ser un entero positivo' };
    }

    const estado = estado_experiencia || 'Activa';
    if (!ESTADOS_EXPERIENCIA.includes(estado)) {
        return { error: 'El estado debe ser Activa o Inactiva' };
    }

    // Imagen: solo una URL http(s) (no hay carga de archivos)
    let imagen = null;
    if (imagen_url !== undefined && imagen_url !== null && imagen_url !== '') {
        let url;
        try { url = new URL(String(imagen_url)); } catch { url = null; }
        if (!url || !['http:', 'https:'].includes(url.protocol) || String(imagen_url).length > 500) {
            return { error: 'La imagen debe ser una URL que empiece por http:// o https:// (máximo 500 caracteres)' };
        }
        imagen = String(imagen_url);
    }

    return { precio, duracion, capacidad, estado, imagen };
}


// =====================================================
// Validación de números opcionales
// =====================================================
function validarNumeroOpcional(valor, minimo) {
    if (valor === undefined || valor === null || valor === '') {
        return { valor: null, error: false };
    }

    const numero = Number(valor);

    if (
        !Number.isFinite(numero) ||
        numero < minimo ||
        (minimo === 1 && !Number.isInteger(numero))
    ) {
        return { valor: null, error: true };
    }

    return { valor: numero, error: false };
}


// =====================================================
// Exportar funciones
// =====================================================
module.exports = {
    obtenerTours,
    obtenerToursGestion,
    obtenerTourPorId,
    crearTour,
    actualizarTour,
    eliminarTour
};