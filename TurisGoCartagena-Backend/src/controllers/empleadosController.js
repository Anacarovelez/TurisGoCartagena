const bcrypt = require('bcryptjs');
const db = require('../config/db');
const { BCRYPT_ROUNDS } = require('../config/auth');
const { agenciaParaCrear, esAgenciaInexistente } = require('../utils/agencia');
const { filtroEmpresa, quedariaSinAdministrador, MENSAJE_ULTIMO_ADMIN } = require('../utils/empresa');
const { normalizarEmail, validarEmail, validarPassword } = require('../utils/validacionesAuth');

// =====================================================
// Empleados de cada empresa.
// - La empresa solo ve y gestiona a sus empleados (lo ajeno es 404).
// - Un empleado no se elimina: se desactiva (conserva su historial).
//   Al desactivarlo también se desactiva su acceso al sistema.
// - "Dar acceso" crea su usuario (rol empresa) con un rol dentro de la empresa.
// =====================================================

const CARGOS = ['Administrador', 'Vendedor', 'Coordinador', 'Conductor', 'Guía', 'Otro'];
const ROLES_EMPRESA = ['administrador', 'vendedor', 'coordinador', 'conductor'];
// Rol sugerido según el cargo (Guía y Otro deben indicarlo expresamente)
const ROL_POR_CARGO = { Administrador: 'administrador', Vendedor: 'vendedor', Coordinador: 'coordinador', Conductor: 'conductor' };
const CAMPOS_TEXTO = { tipo_documento: 20, numero_documento: 50, nombres: 100, apellidos: 100, telefono: 30, tipo_vinculo: 50 };

const consultaEmpleados = `
    SELECT
        e.*,
        a.nombre_agencia,
        u.email AS email_acceso,
        u.rol_empresa,
        u.estado_usuario AS estado_acceso,
        u.ultimo_acceso,
        CONCAT(c.nombres, ' ', c.apellidos) AS nombre_conductor
    FROM empleado e
    JOIN agencia a ON a.id_agencia = e.id_agencia
    LEFT JOIN usuario u ON u.id_usuario = e.id_usuario
    LEFT JOIN conductor c ON c.id_conductor = e.id_conductor
`;

function idPositivo(valor) {
    const n = Number(valor);
    return Number.isInteger(n) && n > 0 ? n : null;
}

function hoy() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// Valida los campos recibidos. esCreacion exige nombres, apellidos y cargo.
function validar(cuerpo, esCreacion) {
    const valores = {};
    const errores = [];

    for (const [campo, maximo] of Object.entries(CAMPOS_TEXTO)) {
        const obligatorio = esCreacion && (campo === 'nombres' || campo === 'apellidos');
        const v = cuerpo[campo];
        if (v === undefined) {
            if (obligatorio) errores.push(`El campo ${campo} es obligatorio`);
            continue;
        }
        if (v === null || v === '') {
            if (campo === 'nombres' || campo === 'apellidos') errores.push(`El campo ${campo} no puede quedar vacío`);
            else valores[campo] = null;
            continue;
        }
        if (typeof v !== 'string' || !v.trim() || v.trim().length > maximo) {
            errores.push(`El campo ${campo} debe ser texto de máximo ${maximo} caracteres`);
        } else {
            valores[campo] = v.trim();
        }
    }

    if (cuerpo.email !== undefined) {
        if (cuerpo.email === null || cuerpo.email === '') valores.email = null;
        else {
            const email = normalizarEmail(cuerpo.email);
            const error = validarEmail(email);
            if (error) errores.push(error); else valores.email = email;
        }
    }

    if (cuerpo.cargo !== undefined || esCreacion) {
        if (!CARGOS.includes(cuerpo.cargo)) errores.push(`El cargo debe ser uno de: ${CARGOS.join(', ')}`);
        else valores.cargo = cuerpo.cargo;
    }

    if (cuerpo.comision_porcentaje !== undefined) {
        if (cuerpo.comision_porcentaje === null || cuerpo.comision_porcentaje === '') valores.comision_porcentaje = null;
        else {
            const n = Number(cuerpo.comision_porcentaje);
            if (!Number.isFinite(n) || n < 0 || n > 100) errores.push('La comision_porcentaje debe estar entre 0 y 100');
            else valores.comision_porcentaje = n;
        }
    }

    if (cuerpo.fecha_vinculacion !== undefined) {
        const f = cuerpo.fecha_vinculacion;
        if (f === null || f === '') valores.fecha_vinculacion = null;
        else if (typeof f !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(f) || Number.isNaN(new Date(f).getTime())) {
            errores.push('La fecha_vinculacion debe tener formato YYYY-MM-DD');
        } else if (f > hoy()) errores.push('La fecha_vinculacion no puede ser futura');
        else valores.fecha_vinculacion = f;
    }

    if (cuerpo.id_conductor !== undefined) {
        if (cuerpo.id_conductor === null || cuerpo.id_conductor === '') valores.id_conductor = null;
        else {
            const id = idPositivo(cuerpo.id_conductor);
            if (!id) errores.push('El id_conductor debe ser un entero positivo'); else valores.id_conductor = id;
        }
    }

    return { valores, errores };
}

async function conductorDeLaAgencia(conexion, idConductor, idAgencia) {
    const [filas] = await conexion.query('SELECT id_conductor FROM conductor WHERE id_conductor = ? AND id_agencia = ?', [idConductor, idAgencia]);
    return filas.length > 0;
}

function responderError(res, error, mensaje) {
    if (error.errno === 1062) {
        if (/uq_empleado_documento/.test(error.sqlMessage)) return res.status(409).json({ mensaje: 'Ya existe un empleado con ese número de documento en la empresa' });
        if (/uq_empleado_conductor/.test(error.sqlMessage)) return res.status(409).json({ mensaje: 'Ese conductor ya está vinculado a otro empleado' });
        if (/email/.test(error.sqlMessage)) return res.status(409).json({ mensaje: 'Ya existe una cuenta registrada con ese correo' });
        return res.status(409).json({ mensaje: 'Registro duplicado' });
    }
    if (esAgenciaInexistente(error)) return res.status(400).json({ mensaje: 'La agencia indicada no existe' });
    return res.status(500).json({ mensaje, error: error.message });
}

// GET /api/empleados?estado=Activo|Inactivo
const obtenerEmpleados = async (req, res) => {
    try {
        const f = filtroEmpresa(req, 'e.id_agencia');
        const condiciones = [];
        const params = [];
        if (req.query.estado !== undefined) {
            if (!['Activo', 'Inactivo'].includes(req.query.estado)) return res.status(400).json({ mensaje: 'El filtro estado debe ser Activo o Inactivo' });
            condiciones.push(' AND e.estado_empleado = ?');
            params.push(req.query.estado);
        }
        const [empleados] = await db.query(
            `${consultaEmpleados} WHERE 1 = 1${f.sql}${condiciones.join('')} ORDER BY e.estado_empleado, e.apellidos, e.nombres`,
            [...f.params, ...params]);
        return res.status(200).json(empleados);
    } catch (error) {
        console.error('Error al consultar empleados:', error);
        return res.status(500).json({ mensaje: 'Error al consultar los empleados', error: error.message });
    }
};

// GET /api/empleados/:id
const obtenerEmpleadoPorId = async (req, res) => {
    try {
        const id = idPositivo(req.params.id);
        if (!id) return res.status(400).json({ mensaje: 'El ID del empleado no es válido' });
        const f = filtroEmpresa(req, 'e.id_agencia');
        const [empleados] = await db.query(`${consultaEmpleados} WHERE e.id_empleado = ?${f.sql}`, [id, ...f.params]);
        if (empleados.length === 0) return res.status(404).json({ mensaje: 'Empleado no encontrado' });
        return res.status(200).json(empleados[0]);
    } catch (error) {
        console.error('Error al consultar empleado:', error);
        return res.status(500).json({ mensaje: 'Error al consultar el empleado', error: error.message });
    }
};

// POST /api/empleados
const crearEmpleado = async (req, res) => {
    const cuerpo = req.body;
    if (!cuerpo || typeof cuerpo !== 'object' || Array.isArray(cuerpo)) {
        return res.status(400).json({ mensaje: 'Debes enviar los datos del empleado en formato JSON' });
    }
    const { valores, errores } = validar(cuerpo, true);
    if (errores.length) return res.status(400).json({ mensaje: 'Datos del empleado inválidos', errores });

    const agencia = agenciaParaCrear(req);
    if (agencia.error) return res.status(400).json({ mensaje: agencia.error });
    valores.id_agencia = agencia.id;

    try {
        if (valores.id_conductor && !(await conductorDeLaAgencia(db, valores.id_conductor, agencia.id))) {
            return res.status(400).json({ mensaje: 'El conductor indicado no existe en la empresa' });
        }
        const columnas = Object.keys(valores);
        const [resultado] = await db.query(
            `INSERT INTO empleado (${columnas.map((c) => `\`${c}\``).join(', ')}) VALUES (${columnas.map(() => '?').join(', ')})`,
            columnas.map((c) => valores[c]));
        return res.status(201).json({ mensaje: 'Empleado registrado correctamente', id_empleado: resultado.insertId, id_agencia: agencia.id });
    } catch (error) {
        console.error('Error al registrar empleado:', error);
        return responderError(res, error, 'Error al registrar el empleado');
    }
};

// PUT /api/empleados/:id  (no cambia empresa, acceso ni estado)
const actualizarEmpleado = async (req, res) => {
    const id = idPositivo(req.params.id);
    if (!id) return res.status(400).json({ mensaje: 'El ID del empleado no es válido' });
    const cuerpo = req.body;
    if (!cuerpo || typeof cuerpo !== 'object' || Array.isArray(cuerpo)) {
        return res.status(400).json({ mensaje: 'Debes enviar los datos en formato JSON' });
    }
    const prohibidos = ['id_agencia', 'id_usuario', 'estado_empleado', 'id_vendedor_origen'].filter((c) => c in cuerpo);
    if (prohibidos.length) {
        return res.status(400).json({ mensaje: 'Estos campos no se modifican aquí (el estado se cambia con PATCH /:id/estado y el acceso con POST /:id/acceso)', campos: prohibidos });
    }
    const { valores, errores } = validar(cuerpo, false);
    if (errores.length) return res.status(400).json({ mensaje: 'Datos del empleado inválidos', errores });
    const columnas = Object.keys(valores);
    if (columnas.length === 0) return res.status(400).json({ mensaje: 'No se enviaron campos válidos para actualizar' });

    try {
        const f = filtroEmpresa(req, 'id_agencia');
        const [actuales] = await db.query(`SELECT id_agencia FROM empleado WHERE id_empleado = ?${f.sql}`, [id, ...f.params]);
        if (actuales.length === 0) return res.status(404).json({ mensaje: 'Empleado no encontrado' });
        if (valores.id_conductor && !(await conductorDeLaAgencia(db, valores.id_conductor, actuales[0].id_agencia))) {
            return res.status(400).json({ mensaje: 'El conductor indicado no existe en la empresa' });
        }
        await db.query(`UPDATE empleado SET ${columnas.map((c) => `\`${c}\` = ?`).join(', ')} WHERE id_empleado = ?`,
            [...columnas.map((c) => valores[c]), id]);
        return res.status(200).json({ mensaje: 'Empleado actualizado correctamente', id_empleado: id, campos_actualizados: columnas });
    } catch (error) {
        console.error('Error al actualizar empleado:', error);
        return responderError(res, error, 'Error al actualizar el empleado');
    }
};

// PATCH /api/empleados/:id/estado  { estado_empleado: 'Activo' | 'Inactivo' }
const cambiarEstadoEmpleado = async (req, res) => {
    const id = idPositivo(req.params.id);
    if (!id) return res.status(400).json({ mensaje: 'El ID del empleado no es válido' });
    const estado = req.body?.estado_empleado;
    if (!['Activo', 'Inactivo'].includes(estado)) return res.status(400).json({ mensaje: 'estado_empleado debe ser Activo o Inactivo' });

    let conexion;
    try {
        conexion = await db.getConnection();
        await conexion.beginTransaction();
        const f = filtroEmpresa(req, 'id_agencia');
        const [filas] = await conexion.query(
            `SELECT e.id_empleado, e.id_usuario, e.id_agencia, u.rol_empresa, u.estado_usuario
             FROM empleado e LEFT JOIN usuario u ON u.id_usuario = e.id_usuario
             WHERE e.id_empleado = ?${f.sql.replace('id_agencia', 'e.id_agencia')} FOR UPDATE`, [id, ...f.params]);
        if (filas.length === 0) {
            await conexion.rollback();
            return res.status(404).json({ mensaje: 'Empleado no encontrado' });
        }
        const empleado = filas[0];
        if (estado === 'Inactivo' && empleado.id_usuario === req.usuario.id_usuario) {
            await conexion.rollback();
            return res.status(409).json({ mensaje: 'No puedes desactivar tu propia cuenta' });
        }
        if (estado === 'Inactivo' && empleado.rol_empresa === 'administrador' && empleado.estado_usuario === 'Activo' &&
            await quedariaSinAdministrador(conexion, empleado.id_agencia, empleado.id_usuario)) {
            await conexion.rollback();
            return res.status(409).json({ mensaje: MENSAJE_ULTIMO_ADMIN });
        }
        await conexion.query('UPDATE empleado SET estado_empleado = ? WHERE id_empleado = ?', [estado, id]);
        // El acceso al sistema sigue el estado del empleado
        if (empleado.id_usuario) {
            await conexion.query('UPDATE usuario SET estado_usuario = ? WHERE id_usuario = ?', [estado, empleado.id_usuario]);
        }
        await conexion.commit();
        return res.status(200).json({
            mensaje: `Empleado ${estado === 'Activo' ? 'activado' : 'desactivado'} correctamente${empleado.id_usuario ? ' (también su acceso al sistema)' : ''}`,
            id_empleado: id,
            estado_empleado: estado
        });
    } catch (error) {
        if (conexion) await conexion.rollback().catch(() => {});
        console.error('Error al cambiar estado de empleado:', error);
        return res.status(500).json({ mensaje: 'Error al cambiar el estado del empleado', error: error.message });
    } finally {
        if (conexion) conexion.release();
    }
};

// POST /api/empleados/:id/acceso  { email, password, rol_empresa? }
const darAcceso = async (req, res) => {
    const id = idPositivo(req.params.id);
    if (!id) return res.status(400).json({ mensaje: 'El ID del empleado no es válido' });
    const email = normalizarEmail(req.body?.email);
    const errores = [validarEmail(email), validarPassword(req.body?.password)].filter(Boolean);
    if (req.body?.rol_empresa !== undefined && !ROLES_EMPRESA.includes(req.body.rol_empresa)) {
        errores.push(`El rol_empresa debe ser uno de: ${ROLES_EMPRESA.join(', ')}`);
    }
    if (errores.length) return res.status(400).json({ mensaje: 'Datos de acceso inválidos', errores });

    let conexion;
    try {
        const passwordHash = await bcrypt.hash(req.body.password, BCRYPT_ROUNDS);
        conexion = await db.getConnection();
        await conexion.beginTransaction();
        const f = filtroEmpresa(req, 'id_agencia');
        const [filas] = await conexion.query(
            `SELECT id_empleado, id_agencia, nombres, apellidos, cargo, estado_empleado, id_usuario
             FROM empleado WHERE id_empleado = ?${f.sql} FOR UPDATE`, [id, ...f.params]);
        if (filas.length === 0) {
            await conexion.rollback();
            return res.status(404).json({ mensaje: 'Empleado no encontrado' });
        }
        const empleado = filas[0];
        if (empleado.estado_empleado !== 'Activo') {
            await conexion.rollback();
            return res.status(409).json({ mensaje: 'El empleado está inactivo; actívalo antes de darle acceso' });
        }
        if (empleado.id_usuario) {
            await conexion.rollback();
            return res.status(409).json({ mensaje: 'El empleado ya tiene acceso al sistema', id_usuario: empleado.id_usuario });
        }
        const rolEmpresa = req.body.rol_empresa || ROL_POR_CARGO[empleado.cargo];
        if (!rolEmpresa) {
            await conexion.rollback();
            return res.status(400).json({ mensaje: `Para el cargo ${empleado.cargo} indica el rol_empresa: ${ROLES_EMPRESA.join(', ')}` });
        }

        const [usuario] = await conexion.query(
            `INSERT INTO usuario (nombre, email, password_hash, rol, rol_empresa, id_agencia)
             VALUES (?, ?, ?, 'empresa', ?, ?)`,
            [`${empleado.nombres} ${empleado.apellidos}`.slice(0, 100), email, passwordHash, rolEmpresa, empleado.id_agencia]);
        await conexion.query('UPDATE empleado SET id_usuario = ? WHERE id_empleado = ?', [usuario.insertId, id]);
        await conexion.commit();

        return res.status(201).json({
            mensaje: 'Acceso creado: el empleado ya puede iniciar sesión',
            id_empleado: id,
            id_usuario: usuario.insertId,
            email,
            rol_empresa: rolEmpresa
        });
    } catch (error) {
        if (conexion) await conexion.rollback().catch(() => {});
        console.error('Error al dar acceso al empleado:', error);
        return responderError(res, error, 'Error al crear el acceso del empleado');
    } finally {
        if (conexion) conexion.release();
    }
};

// PATCH /api/empleados/:id/rol  { rol_empresa }
// Cambia el rol dentro de la empresa de un empleado que ya tiene acceso.
// - Solo roles de empresa (nunca administrador de la plataforma).
// - Nadie cambia su propio rol.
// - La empresa conserva al menos un administrador activo.
const cambiarRol = async (req, res) => {
    const id = idPositivo(req.params.id);
    if (!id) return res.status(400).json({ mensaje: 'El ID del empleado no es válido' });
    const rol = req.body?.rol_empresa;
    if (!ROLES_EMPRESA.includes(rol)) {
        return res.status(400).json({ mensaje: `El rol_empresa debe ser uno de: ${ROLES_EMPRESA.join(', ')}` });
    }

    let conexion;
    try {
        conexion = await db.getConnection();
        await conexion.beginTransaction();
        const f = filtroEmpresa(req, 'e.id_agencia');
        const [filas] = await conexion.query(
            `SELECT e.id_empleado, e.id_agencia, e.id_usuario, u.rol_empresa, u.estado_usuario
             FROM empleado e LEFT JOIN usuario u ON u.id_usuario = e.id_usuario
             WHERE e.id_empleado = ?${f.sql} FOR UPDATE`, [id, ...f.params]);
        if (filas.length === 0) {
            await conexion.rollback();
            return res.status(404).json({ mensaje: 'Empleado no encontrado' });
        }
        const empleado = filas[0];
        if (!empleado.id_usuario) {
            await conexion.rollback();
            return res.status(409).json({ mensaje: 'El empleado no tiene acceso al sistema; primero dale acceso' });
        }
        if (empleado.id_usuario === req.usuario.id_usuario) {
            await conexion.rollback();
            return res.status(409).json({ mensaje: 'No puedes cambiar tu propio rol' });
        }
        if (empleado.rol_empresa === rol) {
            await conexion.rollback();
            return res.status(200).json({ mensaje: 'El empleado ya tenía ese rol', id_empleado: id, rol_empresa: rol });
        }
        if (empleado.rol_empresa === 'administrador' && empleado.estado_usuario === 'Activo' &&
            await quedariaSinAdministrador(conexion, empleado.id_agencia, empleado.id_usuario)) {
            await conexion.rollback();
            return res.status(409).json({ mensaje: MENSAJE_ULTIMO_ADMIN });
        }
        // rol = 'empresa' y misma agencia: el cambio nunca convierte a nadie en admin de plataforma
        const [r] = await conexion.query(
            "UPDATE usuario SET rol_empresa = ? WHERE id_usuario = ? AND rol = 'empresa' AND id_agencia = ?",
            [rol, empleado.id_usuario, empleado.id_agencia]);
        if (r.affectedRows !== 1) {
            await conexion.rollback();
            return res.status(409).json({ mensaje: 'La cuenta del empleado no pertenece a la empresa' });
        }
        await conexion.commit();
        return res.status(200).json({
            mensaje: 'Rol actualizado: se aplica desde la próxima acción del empleado',
            id_empleado: id,
            rol_anterior: empleado.rol_empresa,
            rol_empresa: rol
        });
    } catch (error) {
        if (conexion) await conexion.rollback().catch(() => {});
        console.error('Error al cambiar el rol del empleado:', error);
        return res.status(500).json({ mensaje: 'Error al cambiar el rol del empleado', error: error.message });
    } finally {
        if (conexion) conexion.release();
    }
};

module.exports = {
    obtenerEmpleados,
    obtenerEmpleadoPorId,
    crearEmpleado,
    actualizarEmpleado,
    cambiarEstadoEmpleado,
    cambiarRol,
    darAcceso
};
