
const pool = require('../config/db');
const { condicionCartera } = require('../utils/empresa');

const consultaClientes = `
    SELECT
        c.id_cliente,
        c.tipo_documento,
        c.numero_documento,
        c.nombres,
        c.apellidos,
        c.telefono,
        c.email,
        c.nacionalidad,
        c.observaciones,
        c.id_origen_cliente,
        oc.tipo_origen,
        oc.descripcion AS descripcion_origen,
        c.id_agencia,
        a.nombre_agencia,
        c.id_vendedor,
        v.nombres AS nombres_vendedor,
        v.apellidos AS apellidos_vendedor
    FROM cliente c
    LEFT JOIN origen_cliente oc
        ON c.id_origen_cliente = oc.id_origen_cliente
    LEFT JOIN agencia a
        ON c.id_agencia = a.id_agencia
    LEFT JOIN vendedor v
        ON c.id_vendedor = v.id_vendedor
`;

// Cartera visible para una empresa: clientes que registró ella, o que le hicieron
// reservas o le contrataron servicios (por ejemplo, turistas del Marketplace).
function filtroCartera(req) {
    if (req.usuario?.rol !== 'empresa') return { sql: '', params: [] };
    const k = condicionCartera('c', req.usuario.id_agencia);
    return { sql: ` AND ${k.sql}`, params: k.params };
}

// Clientes que la empresa puede MODIFICAR: solo los que ella registró
function filtroPropios(req, alias = '') {
    if (req.usuario?.rol !== 'empresa') return { sql: '', params: [] };
    return { sql: ` AND ${alias}id_agencia = ?`, params: [req.usuario.id_agencia] };
}

// Validar IDs opcionales de las relaciones
function normalizarIdOpcional(valor) {
    if (valor === undefined || valor === null || valor === '') {
        return null;
    }

    const id = Number(valor);

    if (!Number.isInteger(id) || id <= 0) {
        return NaN;
    }

    return id;
}

function esIdValido(id) {
    return Number.isInteger(Number(id)) && Number(id) > 0;
}

// Búsqueda libre: nombre completo, documento, correo o teléfono.
// Se escapan los comodines de LIKE para que "%" o "_" se busquen literalmente.
function filtroBusqueda(q) {
    if (typeof q !== 'string' || !q.trim()) return { sql: '', params: [] };
    const patron = `%${q.trim().slice(0, 100).replace(/[\\%_]/g, '\\$&')}%`;
    return {
        sql: ` AND (CONCAT_WS(' ', c.nombres, c.apellidos) LIKE ? OR c.numero_documento LIKE ?
                    OR c.email LIKE ? OR c.telefono LIKE ?)`,
        params: [patron, patron, patron, patron]
    };
}

// GET: consultar los clientes (cartera de la empresa; todos para el admin)
//   ?q=texto            búsqueda por nombre, documento, correo o teléfono
//   ?pagina=1&por_pagina=50   paginación (máximo 200 por página)
async function obtenerClientes(req, res) {
    try {
        const pagina = req.query.pagina === undefined ? 1 : Number(req.query.pagina);
        const porPagina = req.query.por_pagina === undefined ? 200 : Number(req.query.por_pagina);
        if (!Number.isInteger(pagina) || pagina < 1 || !Number.isInteger(porPagina) || porPagina < 1 || porPagina > 200) {
            return res.status(400).json({
                mensaje: 'La página debe ser un entero positivo y por_pagina un entero entre 1 y 200'
            });
        }

        const f = filtroCartera(req);
        const b = filtroBusqueda(req.query.q);
        const esEmpresa = req.usuario?.rol === 'empresa';
        const idAgencia = esEmpresa ? req.usuario.id_agencia : null;

        const [[{ total }]] = await pool.query(
            `SELECT COUNT(*) AS total FROM cliente c WHERE 1 = 1${f.sql}${b.sql}`,
            [...f.params, ...b.params]
        );

        // Reservas del cliente CON ESTA EMPRESA (el admin ve todas) y si lo registró ella
        const [clientes] = await pool.query(`
            SELECT x.*,
                (SELECT COUNT(*) FROM reserva r
                 JOIN disponibilidad_experiencia d ON d.id_disponibilidad = r.id_disponibilidad
                 JOIN experiencia e ON e.id_experiencia = d.id_experiencia
                 WHERE r.id_cliente = x.id_cliente${esEmpresa ? ' AND e.id_agencia = ?' : ''}) AS reservas_agencia,
                ${esEmpresa ? '(x.id_agencia <=> ?)' : 'TRUE'} AS registrado_por_agencia
            FROM (
                ${consultaClientes}
                WHERE 1 = 1${f.sql}${b.sql}
                ORDER BY c.id_cliente DESC
                LIMIT ? OFFSET ?
            ) x
            ORDER BY x.id_cliente DESC
        `, [...(esEmpresa ? [idAgencia, idAgencia] : []), ...f.params, ...b.params, porPagina, (pagina - 1) * porPagina]);

        return res.status(200).json({
            total,
            pagina,
            por_pagina: porPagina,
            clientes: clientes.map((c) => ({ ...c, registrado_por_agencia: Boolean(c.registrado_por_agencia) }))
        });
    } catch (error) {
        console.error('Error al consultar clientes:', error.message);

        return res.status(500).json({
            mensaje: 'Error al consultar los clientes'
        });
    }
}

// GET: consultar un cliente por ID
async function obtenerClientePorId(req, res) {
    try {
        const { id } = req.params;

        if (!esIdValido(id)) {
            return res.status(400).json({
                mensaje: 'El ID del cliente debe ser un entero positivo'
            });
        }

        const f = filtroCartera(req);
        const [clientes] = await pool.query(`
            ${consultaClientes}
            WHERE c.id_cliente = ?${f.sql}
        `, [Number(id), ...f.params]);

        if (clientes.length === 0) {
            return res.status(404).json({
                mensaje: 'Cliente no encontrado'
            });
        }

        return res.status(200).json(clientes[0]);
    } catch (error) {
        console.error('Error al consultar cliente:', error.message);

        return res.status(500).json({
            mensaje: 'Error al consultar el cliente'
        });
    }
}

// POST: registrar un cliente
async function crearCliente(req, res) {
    try {
        const datos = req.body || {};

        const {
            tipo_documento,
            numero_documento,
            nombres,
            apellidos,
            telefono,
            email,
            nacionalidad,
            observaciones
        } = datos;

        if (
            typeof nombres !== 'string' ||
            !nombres.trim() ||
            typeof apellidos !== 'string' ||
            !apellidos.trim()
        ) {
            return res.status(400).json({
                mensaje: 'Los nombres y apellidos son obligatorios'
            });
        }

        if (
            email &&
            !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
        ) {
            return res.status(400).json({
                mensaje: 'El correo electrónico no tiene un formato válido'
            });
        }

        const idOrigen = normalizarIdOpcional(datos.id_origen_cliente);
        // La empresa registra clientes siempre en su propia cartera
        const idAgencia = req.usuario?.rol === 'empresa'
            ? req.usuario.id_agencia
            : normalizarIdOpcional(datos.id_agencia);
        const idVendedor = normalizarIdOpcional(datos.id_vendedor);

        if (
            Number.isNaN(idOrigen) ||
            Number.isNaN(idAgencia) ||
            Number.isNaN(idVendedor)
        ) {
            return res.status(400).json({
                mensaje: 'Los IDs de origen, agencia y vendedor deben ser válidos'
            });
        }

        if (idVendedor && req.usuario?.rol === 'empresa') {
            const [v] = await pool.query('SELECT id_vendedor FROM vendedor WHERE id_vendedor = ? AND id_agencia = ?', [idVendedor, idAgencia]);
            if (v.length === 0) {
                return res.status(400).json({ mensaje: 'El vendedor indicado no existe' });
            }
        }

        const [resultado] = await pool.query(`
            INSERT INTO cliente (
                tipo_documento,
                numero_documento,
                nombres,
                apellidos,
                telefono,
                email,
                nacionalidad,
                observaciones,
                id_origen_cliente,
                id_agencia,
                id_vendedor
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `, [
            tipo_documento || null,
            numero_documento || null,
            nombres.trim(),
            apellidos.trim(),
            telefono || null,
            email || null,
            nacionalidad || null,
            observaciones || null,
            idOrigen,
            idAgencia,
            idVendedor
        ]);

        return res.status(201).json({
            mensaje: 'Cliente registrado correctamente',
            id_cliente: resultado.insertId
        });
    } catch (error) {
        console.error('Error al registrar cliente:', error.message);

        if (error.code === 'ER_NO_REFERENCED_ROW_2') {
            return res.status(400).json({
                mensaje: 'El origen, la agencia o el vendedor indicado no existe'
            });
        }

        return res.status(500).json({
            mensaje: 'Error al registrar el cliente'
        });
    }
}

// PUT: actualizar un cliente
async function actualizarCliente(req, res) {
    try {
        const { id } = req.params;
        const datos = req.body || {};

        if (!esIdValido(id)) {
            return res.status(400).json({
                mensaje: 'El ID del cliente debe ser un entero positivo'
            });
        }

        const camposPermitidos = [
            'tipo_documento',
            'numero_documento',
            'nombres',
            'apellidos',
            'telefono',
            'email',
            'nacionalidad',
            'observaciones',
            'id_origen_cliente',
            'id_agencia',
            'id_vendedor'
        ];

        // La empresa no puede pasar un cliente a otra cartera
        const campos = Object.keys(datos).filter(
            campo => camposPermitidos.includes(campo) &&
                !(campo === 'id_agencia' && req.usuario?.rol === 'empresa')
        );

        if (campos.length === 0) {
            return res.status(400).json({
                mensaje: 'Debes enviar al menos un campo válido para actualizar'
            });
        }

        for (const campo of ['nombres', 'apellidos']) {
            if (
                Object.prototype.hasOwnProperty.call(datos, campo) &&
                (typeof datos[campo] !== 'string' || !datos[campo].trim())
            ) {
                return res.status(400).json({
                    mensaje: `${campo} no puede estar vacío`
                });
            }
        }

        if (
            datos.email &&
            !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(datos.email)
        ) {
            return res.status(400).json({
                mensaje: 'El correo electrónico no tiene un formato válido'
            });
        }

        const valores = [];

        for (const campo of campos) {
            let valor = datos[campo];

            if (
                ['id_origen_cliente', 'id_agencia', 'id_vendedor']
                    .includes(campo)
            ) {
                valor = normalizarIdOpcional(valor);

                if (Number.isNaN(valor)) {
                    return res.status(400).json({
                        mensaje: `El campo ${campo} debe contener un ID válido o null`
                    });
                }
            } else if (campo === 'nombres' || campo === 'apellidos') {
                valor = valor.trim();
            } else if (valor === '') {
                valor = null;
            }

            valores.push(valor);
        }

        const propios = filtroPropios(req);
        const [existentes] = await pool.query(
            `SELECT id_cliente FROM cliente WHERE id_cliente = ?${propios.sql}`,
            [Number(id), ...propios.params]
        );

        if (existentes.length === 0) {
            return res.status(404).json({
                mensaje: 'Cliente no encontrado'
            });
        }

        // Igual que al crear: la empresa solo asigna vendedores de su propia agencia
        const idVendedorNuevo = valores[campos.indexOf('id_vendedor')];
        if (campos.includes('id_vendedor') && idVendedorNuevo && req.usuario?.rol === 'empresa') {
            const [v] = await pool.query('SELECT id_vendedor FROM vendedor WHERE id_vendedor = ? AND id_agencia = ?', [idVendedorNuevo, req.usuario.id_agencia]);
            if (v.length === 0) {
                return res.status(400).json({ mensaje: 'El vendedor indicado no existe' });
            }
        }

        const asignaciones = campos
            .map(campo => `\`${campo}\` = ?`)
            .join(', ');

        await pool.query(
            `UPDATE cliente SET ${asignaciones} WHERE id_cliente = ?`,
            [...valores, Number(id)]
        );

        return res.status(200).json({
            mensaje: 'Cliente actualizado correctamente',
            id_cliente: Number(id),
            campos_actualizados: campos
        });
    } catch (error) {
        console.error('Error al actualizar cliente:', error.message);

        if (error.code === 'ER_NO_REFERENCED_ROW_2') {
            return res.status(400).json({
                mensaje: 'El origen, la agencia o el vendedor indicado no existe'
            });
        }

        return res.status(500).json({
            mensaje: 'Error al actualizar el cliente'
        });
    }
}

// DELETE: eliminar un cliente
async function eliminarCliente(req, res) {
    try {
        const { id } = req.params;

        if (!esIdValido(id)) {
            return res.status(400).json({
                mensaje: 'El ID del cliente debe ser un entero positivo'
            });
        }

        const propios = filtroPropios(req);
        const [resultado] = await pool.query(
            `DELETE FROM cliente WHERE id_cliente = ?${propios.sql}`,
            [Number(id), ...propios.params]
        );

        if (resultado.affectedRows === 0) {
            return res.status(404).json({
                mensaje: 'Cliente no encontrado'
            });
        }

        return res.status(200).json({
            mensaje: 'Cliente eliminado correctamente',
            id_cliente: Number(id)
        });
    } catch (error) {
        console.error('Error al eliminar cliente:', error.message);

        if (error.code === 'ER_ROW_IS_REFERENCED_2') {
            return res.status(409).json({
                mensaje: 'No se puede eliminar el cliente porque tiene servicios asociados'
            });
        }

        return res.status(500).json({
            mensaje: 'Error al eliminar el cliente'
        });
    }
}

module.exports = {
    obtenerClientes,
    obtenerClientePorId,
    crearCliente,
    actualizarCliente,
    eliminarCliente
};
