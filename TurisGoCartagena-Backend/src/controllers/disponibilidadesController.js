const db = require('../config/db');

// La empresa solo puede gestionar disponibilidades de experiencias de su agencia.
// El admin puede gestionar todas. Devuelve la experiencia (con su capacidad) o null.
async function experienciaGestionable(conexion, req, idExperiencia) {
    const propio = req.usuario.rol === 'empresa';
    const [filas] = await conexion.query(
        `SELECT id_experiencia, capacidad_maxima FROM experiencia
         WHERE id_experiencia = ?${propio ? ' AND id_agencia = ?' : ''}`,
        propio ? [idExperiencia, req.usuario.id_agencia] : [idExperiencia]
    );
    return filas[0] || null;
}

// Horas válidas 00:00 a 23:59 (TIME de MySQL aceptaría 25:00 y lo pasaría al día siguiente)
const HORA = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/;
const conSegundos = (h) => (h.length === 5 ? `${h}:00` : h);

// El horario debe ser una fecha real, futura, y terminar después de empezar.
// "Futuro" se mide con NOW() de MySQL, igual que al reservar.
async function errorDeMomento(conexion, fecha, horaInicio, horaFin) {
    if (horaFin && conSegundos(horaFin) <= conSegundos(horaInicio)) {
        return 'La hora de fin debe ser posterior a la hora de inicio';
    }
    const [[r]] = await conexion.query(
        'SELECT TIMESTAMP(?, ?) AS momento, TIMESTAMP(?, ?) > NOW() AS futuro',
        [fecha, horaInicio, fecha, horaInicio]
    );
    if (r.momento === null) return 'La fecha no es válida';
    if (!r.futuro) return 'No se pueden programar horarios en fechas u horas pasadas';
    return null;
}

const mensajeCapacidad = (capacidad) =>
    `Los cupos no pueden superar la capacidad máxima de la experiencia (${capacidad})`;

// Filtro por agencia (sobre el alias e = experiencia) para la empresa
function filtroPropietario(req) {
    if (req.usuario.rol === 'empresa') {
        return { sql: ' AND e.id_agencia = ?', params: [req.usuario.id_agencia] };
    }
    return { sql: '', params: [] };
}

// GET /api/disponibilidades
//   ?id_experiencia=1   solo los horarios de esa experiencia
//   ?futuras=1          solo reservables: futuros, activos, con cupo y de experiencias activas
const obtenerDisponibilidades = async (req, res) => {
    try {
        const condiciones = [];
        const parametros = [];
        if (req.query.id_experiencia !== undefined) {
            const id = Number(req.query.id_experiencia);
            if (!Number.isInteger(id) || id <= 0) {
                return res.status(400).json({ mensaje: 'El id_experiencia no es válido' });
            }
            condiciones.push('d.id_experiencia = ?');
            parametros.push(id);
        }
        if (req.query.futuras === '1' || req.query.futuras === 'true') {
            condiciones.push(`TIMESTAMP(d.fecha, d.hora_inicio) > NOW()
                AND d.estado_disponibilidad = 'Activa'
                AND e.estado_experiencia = 'Activa'
                AND a.estado_agencia = 'Activa'
                AND d.cupos_totales > d.cupos_reservados`);
        }

        const [filas] = await db.query(`
            SELECT
                d.id_disponibilidad,
                d.id_experiencia,
                e.nombre_experiencia,
                e.id_agencia,
                e.precio_por_persona,
                e.estado_experiencia,
                a.nombre_agencia,
                d.fecha,
                d.hora_inicio,
                d.hora_fin,
                d.cupos_totales,
                d.cupos_reservados,
                (d.cupos_totales - d.cupos_reservados)
                    AS cupos_disponibles,
                d.estado_disponibilidad,
                d.creado_en
            FROM disponibilidad_experiencia d
            INNER JOIN experiencia e
                ON e.id_experiencia = d.id_experiencia
            INNER JOIN agencia a
                ON a.id_agencia = e.id_agencia
            ${condiciones.length ? 'WHERE ' + condiciones.join(' AND ') : ''}
            ORDER BY d.fecha, d.hora_inicio
        `, parametros);

        return res.status(200).json(filas);
    } catch (error) {
        console.error('Error al listar disponibilidades:', error);
        return res.status(500).json({
            mensaje: 'Error al consultar disponibilidades',
            error: error.message
        });
    }
};


const obtenerDisponibilidadPorId = async (req, res) => {
    try {
        const id = Number(req.params.id);

        if (!Number.isInteger(id) || id <= 0) {
            return res.status(400).json({
                mensaje: 'ID de disponibilidad no válido'
            });
        }

        const [filas] = await db.query(`
            SELECT
                d.*,
                e.nombre_experiencia,
                e.precio_por_persona,
                a.nombre_agencia,
                (d.cupos_totales - d.cupos_reservados)
                    AS cupos_disponibles
            FROM disponibilidad_experiencia d
            INNER JOIN experiencia e
                ON e.id_experiencia = d.id_experiencia
            INNER JOIN agencia a
                ON a.id_agencia = e.id_agencia
            WHERE d.id_disponibilidad = ?
        `, [id]);

        if (filas.length === 0) {
            return res.status(404).json({
                mensaje: 'Disponibilidad no encontrada'
            });
        }

        return res.status(200).json(filas[0]);
    } catch (error) {
        console.error('Error al consultar disponibilidad:', error);
        return res.status(500).json({
            mensaje: 'Error al consultar la disponibilidad',
            error: error.message
        });
    }
};


const crearDisponibilidad = async (req, res) => {
    try {
        const {
            id_experiencia,
            fecha,
            hora_inicio,
            hora_fin,
            cupos_totales,
            estado_disponibilidad
        } = req.body || {};

        const experienciaId = Number(id_experiencia);
        const cupos = Number(cupos_totales);

        if (!Number.isInteger(experienciaId) || experienciaId <= 0) {
            return res.status(400).json({
                mensaje: 'Debes indicar un ID de experiencia válido'
            });
        }

        if (
            typeof fecha !== 'string' ||
            !/^\d{4}-\d{2}-\d{2}$/.test(fecha)
        ) {
            return res.status(400).json({
                mensaje: 'La fecha debe tener el formato YYYY-MM-DD'
            });
        }

        if (
            typeof hora_inicio !== 'string' ||
            !HORA.test(hora_inicio)
        ) {
            return res.status(400).json({
                mensaje: 'La hora de inicio debe tener formato HH:mm o HH:mm:ss'
            });
        }

        if (
            hora_fin &&
            (typeof hora_fin !== 'string' ||
                !HORA.test(hora_fin))
        ) {
            return res.status(400).json({
                mensaje: 'La hora de fin debe tener formato HH:mm o HH:mm:ss'
            });
        }

        if (!Number.isInteger(cupos) || cupos <= 0) {
            return res.status(400).json({
                mensaje: 'Los cupos totales deben ser un entero positivo'
            });
        }

        const estado = estado_disponibilidad || 'Activa';

        if (!['Activa', 'Inactiva'].includes(estado)) {
            return res.status(400).json({
                mensaje: 'El estado debe ser Activa o Inactiva'
            });
        }

        const experiencia = await experienciaGestionable(db, req, experienciaId);
        if (!experiencia) {
            return res.status(404).json({
                mensaje: 'La experiencia indicada no existe'
            });
        }

        const errorMomento = await errorDeMomento(db, fecha, hora_inicio, hora_fin || null);
        if (errorMomento) {
            return res.status(400).json({ mensaje: errorMomento });
        }

        if (experiencia.capacidad_maxima !== null && cupos > experiencia.capacidad_maxima) {
            return res.status(400).json({ mensaje: mensajeCapacidad(experiencia.capacidad_maxima) });
        }

        const [resultado] = await db.query(`
            INSERT INTO disponibilidad_experiencia (
                id_experiencia,
                fecha,
                hora_inicio,
                hora_fin,
                cupos_totales,
                estado_disponibilidad
            ) VALUES (?, ?, ?, ?, ?, ?)
        `, [
            experienciaId,
            fecha,
            hora_inicio,
            hora_fin || null,
            cupos,
            estado
        ]);

        return res.status(201).json({
            mensaje: 'Disponibilidad creada correctamente',
            id_disponibilidad: resultado.insertId
        });
    } catch (error) {
        console.error('Error al crear disponibilidad:', error);

        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({
                mensaje: 'Ya existe un horario para esa experiencia, fecha y hora'
            });
        }

        if (
            error.code === 'ER_NO_REFERENCED_ROW_2' ||
            error.code === 'ER_NO_REFERENCED_ROW'
        ) {
            return res.status(400).json({
                mensaje: 'La experiencia indicada no existe'
            });
        }

        return res.status(500).json({
            mensaje: 'Error al crear la disponibilidad',
            error: error.message
        });
    }
};


const actualizarDisponibilidad = async (req, res) => {
    try {
        const id = Number(req.params.id);
        const cuerpo = req.body || {};

        if (!Number.isInteger(id) || id <= 0) {
            return res.status(400).json({
                mensaje: 'ID de disponibilidad no válido'
            });
        }

        const permitidos = [
            'id_experiencia',
            'fecha',
            'hora_inicio',
            'hora_fin',
            'cupos_totales',
            'estado_disponibilidad'
        ];

        const campos = Object.keys(cuerpo).filter(
            campo => permitidos.includes(campo)
        );

        if (campos.length === 0) {
            return res.status(400).json({
                mensaje: 'Envía al menos un campo válido para actualizar'
            });
        }

        if (cuerpo.id_experiencia !== undefined) {
            const valor = Number(cuerpo.id_experiencia);

            if (!Number.isInteger(valor) || valor <= 0) {
                return res.status(400).json({
                    mensaje: 'El ID de experiencia debe ser válido'
                });
            }

            cuerpo.id_experiencia = valor;
        }

        if (cuerpo.fecha !== undefined &&
            (typeof cuerpo.fecha !== 'string' ||
                !/^\d{4}-\d{2}-\d{2}$/.test(cuerpo.fecha))) {
            return res.status(400).json({
                mensaje: 'La fecha debe tener formato YYYY-MM-DD'
            });
        }

        for (const campo of ['hora_inicio', 'hora_fin']) {
            if (
                cuerpo[campo] !== undefined &&
                cuerpo[campo] !== null &&
                cuerpo[campo] !== '' &&
                (typeof cuerpo[campo] !== 'string' ||
                    !HORA.test(cuerpo[campo]))
            ) {
                return res.status(400).json({
                    mensaje: `${campo} debe tener formato HH:mm o HH:mm:ss`
                });
            }
        }

        if (cuerpo.hora_inicio !== undefined && !cuerpo.hora_inicio) {
            return res.status(400).json({
                mensaje: 'La hora de inicio es obligatoria'
            });
        }

        if (cuerpo.cupos_totales !== undefined) {
            cuerpo.cupos_totales = Number(cuerpo.cupos_totales);

            if (!Number.isInteger(cuerpo.cupos_totales) ||
                cuerpo.cupos_totales <= 0) {
                return res.status(400).json({
                    mensaje: 'Los cupos totales deben ser un entero positivo'
                });
            }
        }

        if (
            cuerpo.estado_disponibilidad !== undefined &&
            !['Activa', 'Inactiva'].includes(cuerpo.estado_disponibilidad)
        ) {
            return res.status(400).json({
                mensaje: 'El estado debe ser Activa o Inactiva'
            });
        }

        const connection = await db.getConnection();

        try {
            await connection.beginTransaction();

            const propietario = filtroPropietario(req);

            // FOR UPDATE: bloquea el horario frente a reservas simultáneas, que
            // bloquean esta misma fila; así los cupos nunca quedan por debajo de lo reservado.
            const [actuales] = await connection.query(
                `SELECT d.*,
                        DATE_FORMAT(d.fecha, '%Y-%m-%d') AS fecha_txt,
                        TIME_FORMAT(d.hora_inicio, '%H:%i:%s') AS inicio_txt,
                        TIME_FORMAT(d.hora_fin, '%H:%i:%s') AS fin_txt,
                        TIMESTAMP(d.fecha, d.hora_inicio) <= NOW() AS vencido
                 FROM disponibilidad_experiencia d
                 INNER JOIN experiencia e
                    ON e.id_experiencia = d.id_experiencia
                 WHERE d.id_disponibilidad = ?${propietario.sql}
                 FOR UPDATE`,
                [id, ...propietario.params]
            );

            if (actuales.length === 0) {
                await connection.rollback();

                return res.status(404).json({
                    mensaje: 'Disponibilidad no encontrada'
                });
            }

            const actual = actuales[0];

            // Un horario que ya pasó es histórico: no se edita
            if (actual.vencido) {
                await connection.rollback();
                return res.status(409).json({
                    mensaje: 'Este horario ya pasó y forma parte del historial; no se puede editar',
                    motivo: 'HORARIO_VENCIDO'
                });
            }

            // Valores resultantes del horario tras la edición
            const fechaNueva = cuerpo.fecha ?? actual.fecha_txt;
            const inicioNuevo = cuerpo.hora_inicio !== undefined ? conSegundos(cuerpo.hora_inicio) : actual.inicio_txt;
            const finNuevo = cuerpo.hora_fin !== undefined
                ? (cuerpo.hora_fin ? conSegundos(cuerpo.hora_fin) : null)
                : actual.fin_txt;
            const experienciaNueva = cuerpo.id_experiencia ?? actual.id_experiencia;
            if (cuerpo.hora_fin !== undefined) cuerpo.hora_fin = finNuevo;

            const cambiaMomento =
                fechaNueva !== actual.fecha_txt ||
                inicioNuevo !== actual.inicio_txt ||
                finNuevo !== actual.fin_txt ||
                experienciaNueva !== actual.id_experiencia;

            // Con reservas, el viajero ya cuenta con esa fecha y hora: solo cupos o estado
            if (cambiaMomento && actual.cupos_reservados > 0) {
                await connection.rollback();
                return res.status(409).json({
                    mensaje: 'Este horario ya tiene reservas: solo puedes cambiar sus cupos o su estado',
                    motivo: 'HORARIO_CON_RESERVAS'
                });
            }

            if (cambiaMomento) {
                const errorMomento = await errorDeMomento(connection, fechaNueva, inicioNuevo, finNuevo);
                if (errorMomento) {
                    await connection.rollback();
                    return res.status(400).json({ mensaje: errorMomento });
                }
            }

            // La empresa no puede mover la disponibilidad a una experiencia ajena
            const experiencia = await experienciaGestionable(connection, req, experienciaNueva);
            if (!experiencia) {
                await connection.rollback();

                return res.status(404).json({
                    mensaje: 'La experiencia indicada no existe'
                });
            }

            const cuposNuevo =
                cuerpo.cupos_totales === undefined
                    ? actual.cupos_totales
                    : cuerpo.cupos_totales;

            if (experiencia.capacidad_maxima !== null && cuposNuevo > experiencia.capacidad_maxima) {
                await connection.rollback();
                return res.status(400).json({ mensaje: mensajeCapacidad(experiencia.capacidad_maxima) });
            }

            if (cuposNuevo < actual.cupos_reservados) {
                await connection.rollback();

                return res.status(409).json({
                    mensaje: 'Los cupos totales no pueden ser inferiores a los ya reservados',
                    cupos_reservados: actual.cupos_reservados
                });
            }

            const valores = campos.map(campo => cuerpo[campo]);
            const asignaciones = campos
                .map(campo => `\`${campo}\` = ?`)
                .join(', ');

            await connection.query(
                `UPDATE disponibilidad_experiencia
                 SET ${asignaciones}
                 WHERE id_disponibilidad = ?`,
                [...valores, id]
            );

            await connection.commit();

            return res.status(200).json({
                mensaje: 'Disponibilidad actualizada correctamente',
                id_disponibilidad: id
            });
        } catch (error) {
            await connection.rollback();
            throw error;
        } finally {
            connection.release();
        }
    } catch (error) {
        console.error('Error al actualizar disponibilidad:', error);

        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({
                mensaje: 'Ya existe una disponibilidad para ese horario'
            });
        }

        return res.status(500).json({
            mensaje: 'Error al actualizar la disponibilidad',
            error: error.message
        });
    }
};


const eliminarDisponibilidad = async (req, res) => {
    try {
        const id = Number(req.params.id);

        if (!Number.isInteger(id) || id <= 0) {
            return res.status(400).json({
                mensaje: 'ID de disponibilidad no válido'
            });
        }

        const propietario = filtroPropietario(req);

        const [resultado] = await db.query(
            `DELETE d FROM disponibilidad_experiencia d
             INNER JOIN experiencia e
                ON e.id_experiencia = d.id_experiencia
             WHERE d.id_disponibilidad = ?${propietario.sql}`,
            [id, ...propietario.params]
        );

        if (resultado.affectedRows === 0) {
            return res.status(404).json({
                mensaje: 'Disponibilidad no encontrada'
            });
        }

        return res.status(200).json({
            mensaje: 'Disponibilidad eliminada correctamente',
            id_disponibilidad: id
        });
    } catch (error) {
        console.error('Error al eliminar disponibilidad:', error);

        if (
            error.code === 'ER_ROW_IS_REFERENCED_2' ||
            error.code === 'ER_ROW_IS_REFERENCED'
        ) {
            return res.status(409).json({
                mensaje: 'No se puede eliminar una disponibilidad con reservas relacionadas'
            });
        }

        return res.status(500).json({
            mensaje: 'Error al eliminar la disponibilidad',
            error: error.message
        });
    }
};


module.exports = {
    obtenerDisponibilidades,
    obtenerDisponibilidadPorId,
    crearDisponibilidad,
    actualizarDisponibilidad,
    eliminarDisponibilidad
};