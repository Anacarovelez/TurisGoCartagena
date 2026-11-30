const db = require('../config/db');
const { agenciaParaCrear, esAgenciaInexistente } = require('../utils/agencia');
const { filtroEmpresa } = require('../utils/empresa');
const { serviciosPendientes, listaServicios } = require('../utils/flota');

// =====================================================
// Vehículos. Antes este controlador aceptaba cualquier columna de la tabla
// (leída con SHOW COLUMNS); ahora solo acepta los campos de esta lista y
// valida cada uno. Las respuestas conservan la misma forma.
// =====================================================

const CAMPOS = ['placa', 'tipo_vehiculo', 'marca', 'modelo', 'capacidad_pasajeros', 'color', 'anio', 'estado_vehiculo', 'disponibilidad'];
const ESTADOS = ['Activo', 'Inactivo', 'En mantenimiento'];
const DISPONIBILIDADES = ['Disponible', 'No disponible'];
const ANIO_MINIMO = 1950;

function idPositivo(valor) {
    const n = Number(valor);
    return Number.isInteger(n) && n > 0 ? n : null;
}

// Valida y normaliza los campos recibidos. Devuelve { valores } o { errores }.
function validar(cuerpo, { esCreacion }) {
    const valores = {};
    const errores = [];
    const textos = { tipo_vehiculo: 50, marca: 50, modelo: 50, color: 30 };

    if (cuerpo.placa !== undefined || esCreacion) {
        if (typeof cuerpo.placa !== 'string' || !/^[A-Za-z0-9-]{3,20}$/.test(cuerpo.placa.trim())) {
            errores.push('La placa es obligatoria: de 3 a 20 letras, números o guiones');
        } else {
            valores.placa = cuerpo.placa.trim().toUpperCase();
        }
    }

    for (const [campo, maximo] of Object.entries(textos)) {
        if (cuerpo[campo] === undefined) continue;
        if (cuerpo[campo] === null || cuerpo[campo] === '') { valores[campo] = null; continue; }
        if (typeof cuerpo[campo] !== 'string' || cuerpo[campo].trim().length > maximo) {
            errores.push(`El campo ${campo} debe ser texto de máximo ${maximo} caracteres`);
        } else {
            valores[campo] = cuerpo[campo].trim();
        }
    }

    if (cuerpo.capacidad_pasajeros !== undefined || esCreacion) {
        const n = Number(cuerpo.capacidad_pasajeros);
        if (!Number.isInteger(n) || n < 1 || n > 100) errores.push('La capacidad_pasajeros es obligatoria y debe ser un entero entre 1 y 100');
        else valores.capacidad_pasajeros = n;
    }

    if (cuerpo.anio !== undefined && cuerpo.anio !== null && cuerpo.anio !== '') {
        const n = Number(cuerpo.anio);
        const maximo = new Date().getFullYear() + 1;
        if (!Number.isInteger(n) || n < ANIO_MINIMO || n > maximo) errores.push(`El anio debe ser un entero entre ${ANIO_MINIMO} y ${maximo}`);
        else valores.anio = n;
    } else if (cuerpo.anio !== undefined) {
        valores.anio = null;
    }

    if (cuerpo.estado_vehiculo !== undefined) {
        if (!ESTADOS.includes(cuerpo.estado_vehiculo)) errores.push(`El estado_vehiculo debe ser uno de: ${ESTADOS.join(', ')}`);
        else valores.estado_vehiculo = cuerpo.estado_vehiculo;
    } else if (esCreacion) {
        valores.estado_vehiculo = 'Activo';
    }

    if (cuerpo.disponibilidad !== undefined) {
        if (!DISPONIBILIDADES.includes(cuerpo.disponibilidad)) errores.push(`La disponibilidad debe ser una de: ${DISPONIBILIDADES.join(', ')}`);
        else valores.disponibilidad = cuerpo.disponibilidad;
    }

    return errores.length ? { errores } : { valores };
}

// GET /api/vehiculos
const obtenerVehiculos = async (req, res) => {
    try {
        const f = filtroEmpresa(req, 'v.id_agencia');
        // Incluye cuántos servicios pendientes tiene asignados (para el panel)
        const [vehiculos] = await db.query(
            `SELECT v.*,
                (SELECT COUNT(*) FROM asignacion_servicio a JOIN servicio s ON s.id_servicio = a.id_servicio
                 WHERE a.id_vehiculo = v.id_vehiculo
                   AND (s.estado_servicio IS NULL OR s.estado_servicio NOT IN ('Realizado', 'Cancelado'))
                   AND (s.fecha_servicio IS NULL OR s.fecha_servicio >= CURDATE())) AS servicios_pendientes
             FROM vehiculo v WHERE 1 = 1${f.sql} ORDER BY v.id_vehiculo DESC`, f.params);
        return res.status(200).json(vehiculos);
    } catch (error) {
        console.error('Error al consultar vehículos:', error);
        return res.status(500).json({ mensaje: 'Error al consultar los vehículos', error: error.message });
    }
};

// GET /api/vehiculos/:id
const obtenerVehiculoPorId = async (req, res) => {
    try {
        const id = idPositivo(req.params.id);
        if (!id) return res.status(400).json({ mensaje: 'El ID del vehículo no es válido' });

        const f = filtroEmpresa(req, 'id_agencia');
        const [vehiculos] = await db.query(`SELECT * FROM vehiculo WHERE id_vehiculo = ?${f.sql}`, [id, ...f.params]);
        if (vehiculos.length === 0) return res.status(404).json({ mensaje: 'Vehículo no encontrado' });

        return res.status(200).json(vehiculos[0]);
    } catch (error) {
        console.error('Error al consultar vehículo:', error);
        return res.status(500).json({ mensaje: 'Error al consultar el vehículo', error: error.message });
    }
};

// POST /api/vehiculos
const crearVehiculo = async (req, res) => {
    try {
        const cuerpo = req.body;
        if (!cuerpo || typeof cuerpo !== 'object' || Array.isArray(cuerpo)) {
            return res.status(400).json({ mensaje: 'Debes enviar los datos del vehículo en formato JSON' });
        }

        const { valores, errores } = validar(cuerpo, { esCreacion: true });
        if (errores) return res.status(400).json({ mensaje: 'Datos del vehículo inválidos', errores });

        const agencia = agenciaParaCrear(req);
        if (agencia.error) return res.status(400).json({ mensaje: agencia.error });
        valores.id_agencia = agencia.id;

        const columnas = Object.keys(valores);
        const [resultado] = await db.query(
            `INSERT INTO vehiculo (${columnas.map((c) => `\`${c}\``).join(', ')}) VALUES (${columnas.map(() => '?').join(', ')})`,
            columnas.map((c) => valores[c])
        );

        return res.status(201).json({
            mensaje: 'Vehículo registrado correctamente',
            id_vehiculo: resultado.insertId,
            id: resultado.insertId
        });
    } catch (error) {
        console.error('Error al registrar vehículo:', error);
        if (error.errno === 1062) return res.status(409).json({ mensaje: 'Ya existe un vehículo con esa placa' });
        if (esAgenciaInexistente(error)) return res.status(400).json({ mensaje: 'La agencia indicada no existe' });
        return res.status(500).json({ mensaje: 'Error al registrar el vehículo', error: error.message });
    }
};

// PUT /api/vehiculos/:id
const actualizarVehiculo = async (req, res) => {
    let conexion;
    try {
        const id = idPositivo(req.params.id);
        if (!id) return res.status(400).json({ mensaje: 'El ID del vehículo no es válido' });

        const cuerpo = req.body;
        if (!cuerpo || typeof cuerpo !== 'object' || Array.isArray(cuerpo)) {
            return res.status(400).json({ mensaje: 'Debes enviar los datos en formato JSON' });
        }

        const { valores, errores } = validar(cuerpo, { esCreacion: false });
        if (errores) return res.status(400).json({ mensaje: 'Datos del vehículo inválidos', errores });

        const columnas = Object.keys(valores);
        if (columnas.length === 0) {
            return res.status(400).json({ mensaje: `Envía al menos uno de: ${CAMPOS.join(', ')}` });
        }

        const f = filtroEmpresa(req, 'id_agencia');
        conexion = await db.getConnection();
        await conexion.beginTransaction();
        // Bloquea el vehículo: las asignaciones también lo bloquean, así no se cruzan
        const [existentes] = await conexion.query(`SELECT id_vehiculo, placa FROM vehiculo WHERE id_vehiculo = ?${f.sql} FOR UPDATE`, [id, ...f.params]);
        if (existentes.length === 0) {
            await conexion.rollback();
            return res.status(404).json({ mensaje: 'Vehículo no encontrado' });
        }

        // Con servicios futuros asignados: no se retira de operación ni se reduce su capacidad
        const retira = (valores.estado_vehiculo && valores.estado_vehiculo !== 'Activo') || valores.disponibilidad === 'No disponible';
        if (retira || valores.capacidad_pasajeros !== undefined) {
            const pendientes = await serviciosPendientes(conexion, 'vehiculo', id);
            if (retira && pendientes.length) {
                await conexion.rollback();
                return res.status(409).json({
                    mensaje: `El vehículo tiene servicios asignados pendientes: ${listaServicios(pendientes)}. Reasígnalos antes de retirarlo de operación`,
                    motivo: 'VEHICULO_CON_SERVICIOS', servicios: pendientes.map((p) => p.id_servicio)
                });
            }
            const excedidos = pendientes.filter((p) => p.cantidad_pasajeros !== null && Number(p.cantidad_pasajeros) > (valores.capacidad_pasajeros ?? Infinity));
            if (excedidos.length) {
                await conexion.rollback();
                return res.status(409).json({
                    mensaje: `La capacidad no puede ser menor que los pasajeros de sus servicios asignados: ${listaServicios(excedidos)}`,
                    motivo: 'CAPACIDAD_INSUFICIENTE', servicios: excedidos.map((p) => p.id_servicio)
                });
            }
        }

        await conexion.query(
            `UPDATE vehiculo SET ${columnas.map((c) => `\`${c}\` = ?`).join(', ')} WHERE id_vehiculo = ?`,
            [...columnas.map((c) => valores[c]), id]
        );
        await conexion.commit();

        return res.status(200).json({ mensaje: 'Vehículo actualizado correctamente', id_vehiculo: id });
    } catch (error) {
        if (conexion) await conexion.rollback().catch(() => {});
        console.error('Error al actualizar vehículo:', error);
        if (error.errno === 1062) return res.status(409).json({ mensaje: 'Ya existe un vehículo con esa placa' });
        return res.status(500).json({ mensaje: 'Error al actualizar el vehículo', error: error.message });
    } finally {
        if (conexion) conexion.release();
    }
};

// DELETE /api/vehiculos/:id
const eliminarVehiculo = async (req, res) => {
    try {
        const id = idPositivo(req.params.id);
        if (!id) return res.status(400).json({ mensaje: 'El ID del vehículo no es válido' });

        const f = filtroEmpresa(req, 'id_agencia');
        const [resultado] = await db.query(`DELETE FROM vehiculo WHERE id_vehiculo = ?${f.sql}`, [id, ...f.params]);
        if (resultado.affectedRows === 0) return res.status(404).json({ mensaje: 'Vehículo no encontrado' });

        return res.status(200).json({ mensaje: 'Vehículo eliminado correctamente', id_vehiculo: id });
    } catch (error) {
        console.error('Error al eliminar vehículo:', error);
        if (error.errno === 1451) {
            return res.status(409).json({ mensaje: 'No se puede eliminar el vehículo porque tiene asignaciones u otros registros relacionados' });
        }
        return res.status(500).json({ mensaje: 'Error al eliminar el vehículo', error: error.message });
    }
};

module.exports = {
    obtenerVehiculos,
    obtenerVehiculoPorId,
    crearVehiculo,
    actualizarVehiculo,
    eliminarVehiculo
};
