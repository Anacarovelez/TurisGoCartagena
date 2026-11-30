const db = require('../config/db');

const { ESTADOS_RESERVA, TRANSICIONES_RESERVA } = require('../utils/estados');
const { tiene004 } = require('../utils/esquema');
const { registrarEvento } = require('../utils/auditoria');
const { notificar, usuariosDeEmpresa, usuarioDeCliente } = require('../utils/notificaciones');
const { obtenerPolitica, textoCondiciones, HORAS_VENCIMIENTO_DEFECTO } = require('../utils/politicas');

// Estados que no ocupan cupos
const INACTIVAS = ['Cancelada', 'Vencida'];
const leerMotivo = (cuerpo) => (typeof cuerpo?.motivo === 'string' ? cuerpo.motivo.trim() : '');
const motivoValido = (m) => m.length >= 5 && m.length <= 500;
// Columnas de la 004 en los listados (vencimiento, cancelación y devoluciones procesadas)
const columnas004 = async () => ((await tiene004())
    ? `, r.vence_en, r.cancelado_en, r.motivo_cancelacion, r.condiciones_cancelacion, uca.nombre AS cancelado_por_nombre,
       (SELECT COALESCE(SUM(dv.monto), 0) FROM devolucion dv WHERE dv.id_reserva = r.id_reserva AND dv.estado = 'Procesada') AS devuelto`
    : '');
const union004 = async () => ((await tiene004()) ? ' LEFT JOIN usuario uca ON uca.id_usuario = r.cancelado_por' : '');

const { condicionCartera } = require('../utils/empresa');
const { resumenFinanciero, SQL_PAGADO_RESERVA } = require('../utils/finanzas');

// Agrega total pagado, saldo pendiente, excedente y estado financiero a cada reserva
const conFinanzas = (r) => {
    const { pagado_vigente: pagado, ...resto } = r;
    const f = resumenFinanciero(r.total, pagado);
    return { ...resto, total: f.total, pagado: f.pagado, saldo_pendiente: f.saldo_pendiente, excedente: f.excedente, estado_financiero: f.estado_financiero };
};

// Origen de la reserva. 'No registrado' solo existe para reservas anteriores a la migración 003.
const CANALES_RESERVA = ['Marketplace', 'WhatsApp', 'Llamada', 'Venta directa', 'Otro'];
// Canales con los que una empresa registra reservas internas
const CANALES_INTERNOS = ['WhatsApp', 'Llamada', 'Venta directa', 'Otro'];

// Filtro por propietario (alias r = reserva, e = experiencia):
//   turista -> solo sus reservas
//   empresa -> solo reservas de experiencias de su agencia
//   admin   -> sin filtro
function filtroPropietario(req) {
    if (req.usuario.rol === 'turista') {
        return { sql: ' AND r.id_cliente = ?', params: [req.usuario.id_cliente] };
    }
    if (req.usuario.rol === 'empresa') {
        return { sql: ' AND e.id_agencia = ?', params: [req.usuario.id_agencia] };
    }
    return { sql: '', params: [] };
}

// Bloquea la reserva (FOR UPDATE) solo si pertenece al usuario
async function bloquearReservaPropia(connection, req, id) {
    const propietario = filtroPropietario(req);

    const [filas] = await connection.query(
        `SELECT r.* FROM reserva r
         INNER JOIN disponibilidad_experiencia d
            ON d.id_disponibilidad = r.id_disponibilidad
         INNER JOIN experiencia e
            ON e.id_experiencia = d.id_experiencia
         WHERE r.id_reserva = ?${propietario.sql}
         FOR UPDATE`,
        [id, ...propietario.params]
    );

    return filas;
}

const obtenerReservas = async (req, res) => {
    try {
        const propietario = filtroPropietario(req);

        // Filtro opcional por canal (?canal=WhatsApp)
        let filtroCanal = { sql: '', params: [] };
        if (req.query.canal !== undefined) {
            if (![...CANALES_RESERVA, 'No registrado'].includes(req.query.canal)) {
                return res.status(400).json({ mensaje: 'Canal no válido' });
            }
            filtroCanal = { sql: ' AND r.canal = ?', params: [req.query.canal] };
        }

        // Filtro opcional por cliente (?id_cliente=5). Se suma al filtro de la empresa:
        // una agencia solo ve las reservas que ese cliente hizo CON ELLA.
        if (req.query.id_cliente !== undefined) {
            const idCliente = Number(req.query.id_cliente);
            if (!Number.isInteger(idCliente) || idCliente <= 0) {
                return res.status(400).json({ mensaje: 'El id_cliente no es válido' });
            }
            filtroCanal = { sql: `${filtroCanal.sql} AND r.id_cliente = ?`, params: [...filtroCanal.params, idCliente] };
        }

        const [reservas] = await db.query(`
            SELECT
                r.id_reserva,
                r.id_cliente,
                CONCAT(c.nombres, ' ', c.apellidos) AS nombre_cliente,
                r.id_disponibilidad,
                d.id_experiencia,
                e.nombre_experiencia,
                a.nombre_agencia,
                d.fecha AS fecha_experiencia,
                d.hora_inicio,
                r.fecha_reserva,
                r.cantidad_personas,
                r.precio_unitario,
                r.total,
                r.estado_reserva,
                r.canal,
                r.creado_por,
                uc.nombre AS creado_por_nombre,
                e.id_agencia,
                r.observaciones,
                ${SQL_PAGADO_RESERVA} AS pagado_vigente${await columnas004()}
            FROM reserva r
            INNER JOIN cliente c ON c.id_cliente = r.id_cliente
            INNER JOIN disponibilidad_experiencia d
                ON d.id_disponibilidad = r.id_disponibilidad
            INNER JOIN experiencia e ON e.id_experiencia = d.id_experiencia
            INNER JOIN agencia a ON a.id_agencia = e.id_agencia
            LEFT JOIN usuario uc ON uc.id_usuario = r.creado_por${await union004()}
            WHERE 1 = 1${propietario.sql}${filtroCanal.sql}
            ORDER BY r.id_reserva DESC
        `, [...propietario.params, ...filtroCanal.params]);

        return res.status(200).json(reservas.map(conFinanzas));
    } catch (error) {
        console.error('Error al listar reservas:', error);
        return res.status(500).json({
            mensaje: 'Error al consultar las reservas',
            error: error.message
        });
    }
};


const obtenerReservaPorId = async (req, res) => {
    try {
        const id = Number(req.params.id);

        if (!Number.isInteger(id) || id <= 0) {
            return res.status(400).json({
                mensaje: 'ID de reserva no válido'
            });
        }

        const propietario = filtroPropietario(req);

        const [reservas] = await db.query(`
            SELECT
                r.*,
                CONCAT(c.nombres, ' ', c.apellidos) AS nombre_cliente,
                d.id_experiencia,
                e.nombre_experiencia,
                a.nombre_agencia,
                d.fecha AS fecha_experiencia,
                d.hora_inicio,
                uc.nombre AS creado_por_nombre,
                e.id_agencia,
                ${SQL_PAGADO_RESERVA} AS pagado_vigente${await columnas004()}
            FROM reserva r
            INNER JOIN cliente c ON c.id_cliente = r.id_cliente
            INNER JOIN disponibilidad_experiencia d
                ON d.id_disponibilidad = r.id_disponibilidad
            INNER JOIN experiencia e ON e.id_experiencia = d.id_experiencia
            INNER JOIN agencia a ON a.id_agencia = e.id_agencia
            LEFT JOIN usuario uc ON uc.id_usuario = r.creado_por${await union004()}
            WHERE r.id_reserva = ?${propietario.sql}
        `, [id, ...propietario.params]);

        if (reservas.length === 0) {
            return res.status(404).json({
                mensaje: 'Reserva no encontrada'
            });
        }

        return res.status(200).json(conFinanzas(reservas[0]));
    } catch (error) {
        console.error('Error al consultar reserva:', error);
        return res.status(500).json({
            mensaje: 'Error al consultar la reserva',
            error: error.message
        });
    }
};


// Valida los datos de un cliente nuevo registrado al crear una reserva interna
function validarClienteNuevo(d) {
    if (!d || typeof d !== 'object' || Array.isArray(d)) return { errores: ['cliente_nuevo debe ser un objeto'] };
    const errores = [];
    const valores = {};
    const textos = { nombres: 100, apellidos: 100, tipo_documento: 20, numero_documento: 50, telefono: 30, nacionalidad: 50 };
    for (const [campo, maximo] of Object.entries(textos)) {
        const v = d[campo];
        const obligatorio = campo === 'nombres' || campo === 'apellidos';
        if (v === undefined || v === null || v === '') {
            if (obligatorio) errores.push(`cliente_nuevo.${campo} es obligatorio`);
            else valores[campo] = null;
        } else if (typeof v !== 'string' || !v.trim() || v.trim().length > maximo) {
            errores.push(`cliente_nuevo.${campo} debe ser texto de máximo ${maximo} caracteres`);
        } else {
            valores[campo] = v.trim();
        }
    }
    if (d.email === undefined || d.email === null || d.email === '') valores.email = null;
    else if (typeof d.email !== 'string' || d.email.length > 100 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email.trim())) {
        errores.push('cliente_nuevo.email no tiene un formato válido');
    } else valores.email = d.email.trim().toLowerCase();
    return errores.length ? { errores } : { valores };
}

// POST: crea la reserva y aparta los cupos en una transacción.
// Es la ÚNICA lógica de reserva y de control de cupos: la usan el turista
// (Marketplace), la empresa (reservas internas) y el admin. Solo cambia quién es
// el cliente y el canal; la disponibilidad se bloquea siempre de la misma forma.
const crearReserva = async (req, res) => {
    const connection = await db.getConnection();

    try {
        const rol = req.usuario.rol;
        const cuerpo = req.body || {};

        // El turista siempre reserva a su nombre (id_cliente del token)
        if (rol === 'turista' && !req.usuario.id_cliente) {
            return res.status(403).json({
                mensaje: 'Tu cuenta no tiene un perfil de cliente asociado'
            });
        }

        const idDisponibilidad = Number(cuerpo.id_disponibilidad);
        const cantidad = Number(cuerpo.cantidad_personas);
        const idExperiencia = cuerpo.id_experiencia === undefined || cuerpo.id_experiencia === null || cuerpo.id_experiencia === ''
            ? null
            : Number(cuerpo.id_experiencia);
        if (idExperiencia !== null && (!Number.isInteger(idExperiencia) || idExperiencia <= 0)) {
            return res.status(400).json({ mensaje: 'El id_experiencia no es válido' });
        }
        const observaciones = typeof cuerpo.observaciones === 'string' && cuerpo.observaciones.trim()
            ? cuerpo.observaciones.trim().slice(0, 2000)
            : null;

        // Canal: el turista siempre por el Marketplace; la empresa registra canales
        // internos (lo del Marketplace llega solo por el Marketplace); el admin, cualquiera
        const canalesPermitidos = rol === 'empresa' ? CANALES_INTERNOS : CANALES_RESERVA;
        const canal = rol === 'turista' ? 'Marketplace' : cuerpo.canal;
        if (!canalesPermitidos.includes(canal)) {
            return res.status(400).json({
                mensaje: `Indica el canal de la reserva: ${canalesPermitidos.join(', ')}`
            });
        }

        // Cliente: turista -> el suyo; personal -> id_cliente existente O cliente_nuevo
        let idCliente = null;
        let clienteNuevo = null;
        if (rol === 'turista') {
            idCliente = req.usuario.id_cliente;
        } else {
            const tieneId = cuerpo.id_cliente !== undefined && cuerpo.id_cliente !== null && cuerpo.id_cliente !== '';
            if (tieneId === Boolean(cuerpo.cliente_nuevo)) {
                return res.status(400).json({
                    mensaje: 'Indica un cliente existente (id_cliente) o uno nuevo (cliente_nuevo), uno de los dos'
                });
            }
            if (tieneId) {
                idCliente = Number(cuerpo.id_cliente);
                if (!Number.isInteger(idCliente) || idCliente <= 0) {
                    return res.status(400).json({ mensaje: 'Debes indicar un ID de cliente válido' });
                }
            } else {
                const validado = validarClienteNuevo(cuerpo.cliente_nuevo);
                if (validado.errores) {
                    return res.status(400).json({ mensaje: 'Datos del cliente nuevo inválidos', errores: validado.errores });
                }
                clienteNuevo = validado.valores;
            }
        }

        if (!Number.isInteger(idDisponibilidad) || idDisponibilidad <= 0) {
            return res.status(400).json({
                mensaje: 'Debes indicar un ID de disponibilidad válido'
            });
        }

        if (!Number.isInteger(cantidad) || cantidad <= 0) {
            return res.status(400).json({
                mensaje: 'La cantidad de personas debe ser un entero positivo'
            });
        }

        await connection.beginTransaction();

        const [disponibilidades] = await connection.query(`
            SELECT
                d.id_disponibilidad,
                d.cupos_totales,
                d.cupos_reservados,
                d.estado_disponibilidad,
                d.id_experiencia,
                e.precio_por_persona,
                e.id_agencia,
                e.estado_experiencia,
                ag.estado_agencia,
                (TIMESTAMP(d.fecha, d.hora_inicio) <= NOW()) AS horario_vencido
            FROM disponibilidad_experiencia d
            INNER JOIN experiencia e
                ON e.id_experiencia = d.id_experiencia
            INNER JOIN agencia ag
                ON ag.id_agencia = e.id_agencia
            WHERE d.id_disponibilidad = ?
            FOR UPDATE
        `, [idDisponibilidad]);

        // La empresa solo reserva sus propias experiencias (lo ajeno no existe para ella)
        if (disponibilidades.length === 0 ||
            (rol === 'empresa' && disponibilidades[0].id_agencia !== req.usuario.id_agencia)) {
            await connection.rollback();

            return res.status(404).json({
                mensaje: 'Disponibilidad no encontrada'
            });
        }

        const disponibilidad = disponibilidades[0];

        // Si el cliente indica la experiencia, el horario debe pertenecer a ella
        if (idExperiencia && disponibilidad.id_experiencia !== idExperiencia) {
            await connection.rollback();

            return res.status(400).json({
                mensaje: 'El horario elegido no corresponde a la experiencia'
            });
        }

        // No se reservan horarios que ya comenzaron o pasaron (para todos los canales)
        if (Number(disponibilidad.horario_vencido) === 1) {
            await connection.rollback();

            return res.status(409).json({
                mensaje: 'Ese horario ya pasó; elige una fecha futura',
                motivo: 'HORARIO_VENCIDO'
            });
        }

        if (disponibilidad.estado_experiencia !== 'Activa') {
            await connection.rollback();

            return res.status(409).json({
                mensaje: 'La experiencia no está activa'
            });
        }

        if (disponibilidad.estado_agencia !== 'Activa') {
            await connection.rollback();

            return res.status(409).json({
                mensaje: 'La empresa que ofrece esta experiencia no está activa'
            });
        }

        if (disponibilidad.estado_disponibilidad !== 'Activa') {
            await connection.rollback();

            return res.status(409).json({
                mensaje: 'Esta disponibilidad no está activa'
            });
        }

        // Envíos repetidos (doble clic, reintento de red): si el mismo usuario ya creó
        // una reserva idéntica hace menos de 2 minutos, se devuelve esa en vez de otra.
        // La disponibilidad está bloqueada (FOR UPDATE), así que los envíos simultáneos
        // también se detectan aquí, uno detrás de otro.
        {
            // Cliente existente: mismo id. Cliente nuevo: mismo nombre y apellidos.
            const porCliente = idCliente
                ? { sql: 'r.id_cliente = ?', params: [idCliente] }
                : { sql: 'c.nombres = ? AND c.apellidos = ?', params: [clienteNuevo.nombres, clienteNuevo.apellidos] };
            const [recientes] = await connection.query(
                `SELECT r.id_reserva, r.id_cliente, r.cantidad_personas, r.precio_unitario, r.total, r.estado_reserva, r.canal
                 FROM reserva r JOIN cliente c ON c.id_cliente = r.id_cliente
                 WHERE ${porCliente.sql} AND r.id_disponibilidad = ? AND r.cantidad_personas = ? AND r.creado_por = ?
                   AND r.canal = ? AND r.estado_reserva <> 'Cancelada' AND r.fecha_reserva >= NOW() - INTERVAL 2 MINUTE
                 ORDER BY r.id_reserva DESC LIMIT 1
                 FOR SHARE`,
                [...porCliente.params, idDisponibilidad, cantidad, req.usuario.id_usuario, canal]);
            if (recientes.length) {
                await connection.rollback();
                const r = recientes[0];
                return res.status(200).json({
                    mensaje: 'Esta reserva ya había sido registrada hace un momento; no se creó otra',
                    duplicada: true,
                    id_reserva: r.id_reserva,
                    cantidad_personas: r.cantidad_personas,
                    precio_unitario: Number(r.precio_unitario),
                    total: Number(r.total),
                    estado_reserva: r.estado_reserva,
                    canal: r.canal,
                    id_cliente: r.id_cliente
                });
            }
        }

        const disponibles =
            Number(disponibilidad.cupos_totales) -
            Number(disponibilidad.cupos_reservados);

        if (cantidad > disponibles) {
            await connection.rollback();

            return res.status(409).json({
                mensaje: 'No hay suficientes cupos disponibles',
                cupos_disponibles: disponibles
            });
        }

        // Cliente existente: para la empresa debe estar en su cartera
        if (rol === 'empresa' && idCliente) {
            const k = condicionCartera('c', req.usuario.id_agencia);
            const [enCartera] = await connection.query(
                `SELECT c.id_cliente FROM cliente c WHERE c.id_cliente = ? AND ${k.sql}`, [idCliente, ...k.params]);
            if (enCartera.length === 0) {
                await connection.rollback();
                return res.status(404).json({ mensaje: 'El cliente indicado no existe' });
            }
        }

        // Cliente nuevo: se registra en la cartera de la empresa, en la misma transacción
        if (clienteNuevo) {
            const agenciaCliente = rol === 'empresa' ? req.usuario.id_agencia : disponibilidad.id_agencia;
            if (clienteNuevo.numero_documento) {
                const k = condicionCartera('c', agenciaCliente);
                const [repetidos] = await connection.query(
                    `SELECT c.id_cliente FROM cliente c WHERE c.numero_documento = ? AND ${k.sql} LIMIT 1`,
                    [clienteNuevo.numero_documento, ...k.params]);
                if (repetidos.length) {
                    await connection.rollback();
                    return res.status(409).json({
                        mensaje: 'Ya existe un cliente con ese número de documento en la cartera; selecciónalo como cliente existente',
                        id_cliente_existente: repetidos[0].id_cliente
                    });
                }
            }
            const [nuevo] = await connection.query(
                `INSERT INTO cliente (tipo_documento, numero_documento, nombres, apellidos, telefono, email,
                                      nacionalidad, observaciones, id_agencia)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [clienteNuevo.tipo_documento, clienteNuevo.numero_documento, clienteNuevo.nombres, clienteNuevo.apellidos,
                 clienteNuevo.telefono, clienteNuevo.email, clienteNuevo.nacionalidad,
                 `Registrado al crear una reserva (${canal})`, agenciaCliente]);
            idCliente = nuevo.insertId;
        }

        const precioUnitario = Number(disponibilidad.precio_por_persona);
        const total = Number((precioUnitario * cantidad).toFixed(2));

        await connection.query(`
            UPDATE disponibilidad_experiencia
            SET cupos_reservados = cupos_reservados + ?
            WHERE id_disponibilidad = ?
        `, [cantidad, idDisponibilidad]);

        const columnas = ['id_cliente', 'id_disponibilidad', 'cantidad_personas', 'precio_unitario', 'total', 'estado_reserva', 'canal', 'creado_por', 'observaciones'];
        const marcadores = ['?', '?', '?', '?', '?', "'Pendiente'", '?', '?', '?'];
        const valores = [idCliente, idDisponibilidad, cantidad, precioUnitario, total, canal, req.usuario.id_usuario, observaciones];
        // Con la 004: plazo de vencimiento (política de la empresa, sin pasar del inicio del horario)
        // y copia de las condiciones de cancelación vigentes al reservar
        const con004 = await tiene004();
        let politica = null;
        if (con004) {
            politica = await obtenerPolitica(connection, disponibilidad.id_agencia);
            columnas.push('vence_en', 'condiciones_cancelacion', 'condiciones_aceptadas_en');
            marcadores.push('LEAST(DATE_ADD(NOW(), INTERVAL ? HOUR), (SELECT TIMESTAMP(fecha, hora_inicio) FROM disponibilidad_experiencia WHERE id_disponibilidad = ?))', '?', '?');
            valores.push(politica ? politica.horas_vencimiento_pendiente : HORAS_VENCIMIENTO_DEFECTO, idDisponibilidad, textoCondiciones(politica),
                cuerpo.acepta_condiciones === true ? new Date() : null);
        }
        const [resultado] = await connection.query(
            `INSERT INTO reserva (${columnas.join(', ')}) VALUES (${marcadores.join(', ')})`, valores);

        await registrarEvento(connection, { req, idAgencia: disponibilidad.id_agencia, entidad: 'reserva', idEntidad: resultado.insertId, accion: 'crear',
            despues: { estado_reserva: 'Pendiente', canal, cantidad_personas: cantidad, total, id_disponibilidad: idDisponibilidad } });
        await notificar(connection, await usuariosDeEmpresa(connection, disponibilidad.id_agencia, ['administrador', 'vendedor']), {
            idAgencia: disponibilidad.id_agencia, tipo: 'reserva_nueva', titulo: `Nueva reserva (${canal})`,
            mensaje: `Reserva #${resultado.insertId}: ${cantidad} ${cantidad === 1 ? 'persona' : 'personas'}, total ${total}. Queda pendiente de confirmación.`,
            entidad: 'reserva', idEntidad: resultado.insertId });
        const [[creada]] = con004 ? await connection.query('SELECT vence_en FROM reserva WHERE id_reserva = ?', [resultado.insertId]) : [[{}]];

        await connection.commit();

        return res.status(201).json({
            mensaje: 'Reserva creada correctamente',
            id_reserva: resultado.insertId,
            cantidad_personas: cantidad,
            precio_unitario: precioUnitario,
            total,
            estado_reserva: 'Pendiente',
            canal,
            id_cliente: idCliente,
            cliente_nuevo: Boolean(clienteNuevo),
            creado_por: req.usuario.id_usuario,
            ...(con004 ? { vence_en: creada.vence_en, condiciones_cancelacion: textoCondiciones(politica) } : {})
        });
    } catch (error) {
        await connection.rollback();
        console.error('Error al crear reserva:', error);

        if (
            error.code === 'ER_NO_REFERENCED_ROW_2' ||
            error.code === 'ER_NO_REFERENCED_ROW'
        ) {
            return res.status(400).json({
                mensaje: 'El cliente indicado no existe'
            });
        }

        return res.status(500).json({
            mensaje: 'Error al crear la reserva',
            error: error.message
        });
    } finally {
        connection.release();
    }
};


// PUT: cambia estado, observaciones o número de personas,
// ajustando los cupos de forma transaccional.
const actualizarReserva = async (req, res) => {
    const connection = await db.getConnection();

    try {
        const id = Number(req.params.id);
        const cuerpo = req.body || {};

        if (!Number.isInteger(id) || id <= 0) {
            return res.status(400).json({
                mensaje: 'ID de reserva no válido'
            });
        }

        const camposPermitidos = [
            'estado_reserva',
            'cantidad_personas',
            'observaciones'
        ];

        const camposRecibidos = Object.keys(cuerpo).filter(
            campo => camposPermitidos.includes(campo)
        );

        if (camposRecibidos.length === 0) {
            return res.status(400).json({
                mensaje: 'Envía estado_reserva, cantidad_personas u observaciones'
            });
        }

        if (
            cuerpo.estado_reserva !== undefined &&
            !ESTADOS_RESERVA.includes(cuerpo.estado_reserva)
        ) {
            return res.status(400).json({
                mensaje: `El estado debe ser uno de: ${ESTADOS_RESERVA.join(', ')}`
            });
        }

        if (cuerpo.cantidad_personas !== undefined) {
            cuerpo.cantidad_personas = Number(cuerpo.cantidad_personas);

            if (
                !Number.isInteger(cuerpo.cantidad_personas) ||
                cuerpo.cantidad_personas <= 0
            ) {
                return res.status(400).json({
                    mensaje: 'La cantidad de personas debe ser un entero positivo'
                });
            }
        }

        if (
            cuerpo.observaciones !== undefined && cuerpo.observaciones !== null &&
            (typeof cuerpo.observaciones !== 'string' || cuerpo.observaciones.length > 2000)
        ) {
            return res.status(400).json({
                mensaje: 'Las observaciones deben ser texto de máximo 2000 caracteres'
            });
        }

        await connection.beginTransaction();

        const filasReserva = await bloquearReservaPropia(connection, req, id);

        if (filasReserva.length === 0) {
            await connection.rollback();

            return res.status(404).json({
                mensaje: 'Reserva no encontrada'
            });
        }

        const reserva = filasReserva[0];

        const [filasDisponibilidad] = await connection.query(
            `SELECT *, (TIMESTAMP(fecha, hora_inicio) <= NOW()) AS horario_vencido
             FROM disponibilidad_experiencia
             WHERE id_disponibilidad = ?
             FOR UPDATE`,
            [reserva.id_disponibilidad]
        );

        if (filasDisponibilidad.length === 0) {
            await connection.rollback();

            return res.status(409).json({
                mensaje: 'No se encontró la disponibilidad de esta reserva'
            });
        }

        const disponibilidad = filasDisponibilidad[0];

        const estadoAnterior = reserva.estado_reserva;
        const nuevoEstado =
            cuerpo.estado_reserva === undefined
                ? estadoAnterior
                : cuerpo.estado_reserva;

        const cantidadAnterior = Number(reserva.cantidad_personas);
        const nuevaCantidad =
            cuerpo.cantidad_personas === undefined
                ? cantidadAnterior
                : cuerpo.cantidad_personas;

        // Transiciones permitidas del estado de una reserva
        const TRANSICIONES = TRANSICIONES_RESERVA;
        if (nuevoEstado !== estadoAnterior && !(TRANSICIONES[estadoAnterior] || []).includes(nuevoEstado)) {
            await connection.rollback();
            return res.status(409).json({
                mensaje: `Una reserva ${estadoAnterior.toLowerCase()} no puede pasar a ${nuevoEstado.toLowerCase()}`,
                transiciones_validas: TRANSICIONES[estadoAnterior] || []
            });
        }
        // Con la 004, cancelar exige motivo (se guardan motivo, responsable y fecha)
        const con004 = await tiene004();
        const cancela = nuevoEstado === 'Cancelada' && estadoAnterior !== 'Cancelada';
        const motivo = leerMotivo(cuerpo);
        if (con004 && cancela && !motivoValido(motivo)) {
            await connection.rollback();
            return res.status(400).json({ mensaje: 'Indica el motivo de la cancelación (entre 5 y 500 caracteres)' });
        }
        if (estadoAnterior === 'Completada' && cuerpo.cantidad_personas !== undefined) {
            await connection.rollback();
            return res.status(409).json({ mensaje: 'Una reserva completada no cambia de cantidad' });
        }

        const reservaAnteriorActiva = !INACTIVAS.includes(estadoAnterior);
        const reservaNuevaActiva = !INACTIVAS.includes(nuevoEstado);

        // Reactivar o aumentar personas aparta cupos nuevos: igual que al reservar,
        // solo en horarios activos que todavía no han comenzado.
        const apartaCupos = (!reservaAnteriorActiva && reservaNuevaActiva) ||
            (reservaAnteriorActiva && reservaNuevaActiva && nuevaCantidad > cantidadAnterior);
        if (apartaCupos && Number(disponibilidad.horario_vencido) === 1) {
            await connection.rollback();
            return res.status(409).json({
                mensaje: 'Ese horario ya pasó: no se pueden apartar cupos nuevos en él',
                motivo: 'HORARIO_VENCIDO'
            });
        }
        if (apartaCupos && disponibilidad.estado_disponibilidad !== 'Activa') {
            await connection.rollback();
            return res.status(409).json({ mensaje: 'Esta disponibilidad no está activa: no se pueden apartar cupos nuevos' });
        }

        let cuposReservados = Number(disponibilidad.cupos_reservados);
        const cuposTotales = Number(disponibilidad.cupos_totales);

        if (reservaAnteriorActiva && !reservaNuevaActiva) {
            cuposReservados -= cantidadAnterior;
        } else if (!reservaAnteriorActiva && reservaNuevaActiva) {
            const disponibles = cuposTotales - cuposReservados;

            if (nuevaCantidad > disponibles) {
                await connection.rollback();

                return res.status(409).json({
                    mensaje: 'No hay suficientes cupos para reactivar esta reserva',
                    cupos_disponibles: disponibles
                });
            }

            cuposReservados += nuevaCantidad;
        } else if (reservaAnteriorActiva && reservaNuevaActiva) {
            const diferencia = nuevaCantidad - cantidadAnterior;

            if (diferencia > cuposTotales - cuposReservados) {
                await connection.rollback();

                return res.status(409).json({
                    mensaje: 'No hay suficientes cupos para aumentar esta reserva',
                    cupos_disponibles: cuposTotales - cuposReservados
                });
            }

            cuposReservados += diferencia;
        }

        await connection.query(
            `UPDATE disponibilidad_experiencia
             SET cupos_reservados = ?
             WHERE id_disponibilidad = ?`,
            [cuposReservados, reserva.id_disponibilidad]
        );

        const precio = Number(reserva.precio_unitario);
        const total = Number((precio * nuevaCantidad).toFixed(2));
        const observaciones =
            cuerpo.observaciones === undefined
                ? reserva.observaciones
                : cuerpo.observaciones;

        // Con la 004: datos de la cancelación, o se limpian al reactivar
        const extra = !con004 ? ''
            : cancela ? ', cancelado_por = ?, cancelado_en = NOW(), motivo_cancelacion = ?'
                : (INACTIVAS.includes(estadoAnterior) && reservaNuevaActiva ? ', cancelado_por = NULL, cancelado_en = NULL, motivo_cancelacion = NULL' : '');
        await connection.query(`
            UPDATE reserva
            SET cantidad_personas = ?,
                total = ?,
                estado_reserva = ?,
                observaciones = ?${extra}
            WHERE id_reserva = ?
        `, [
            nuevaCantidad,
            total,
            nuevoEstado,
            observaciones,
            ...(con004 && cancela ? [req.usuario.id_usuario, motivo] : []),
            id
        ]);

        const [[info]] = await connection.query(
            `SELECT e.id_agencia, e.nombre_experiencia FROM disponibilidad_experiencia d JOIN experiencia e ON e.id_experiencia = d.id_experiencia
             WHERE d.id_disponibilidad = ?`, [reserva.id_disponibilidad]);
        if (nuevoEstado !== estadoAnterior || nuevaCantidad !== cantidadAnterior) {
            await registrarEvento(connection, { req, idAgencia: info.id_agencia, entidad: 'reserva', idEntidad: id,
                accion: cancela ? 'cancelar' : (nuevoEstado !== estadoAnterior ? 'cambiar_estado' : 'cambiar_cantidad'),
                antes: { estado_reserva: estadoAnterior, cantidad_personas: cantidadAnterior }, despues: { estado_reserva: nuevoEstado, cantidad_personas: nuevaCantidad },
                motivo: cancela ? motivo : null });
        }
        if (nuevoEstado !== estadoAnterior && ['Confirmada', 'Cancelada', 'Completada'].includes(nuevoEstado)) {
            await notificar(connection, [await usuarioDeCliente(connection, reserva.id_cliente)], {
                idAgencia: info.id_agencia, tipo: `reserva_${nuevoEstado.toLowerCase()}`, titulo: `Reserva ${nuevoEstado.toLowerCase()}`,
                mensaje: `Tu reserva #${id} de "${info.nombre_experiencia}" está ${nuevoEstado.toLowerCase()}${cancela && motivo ? `: ${motivo}` : '.'}`,
                entidad: 'reserva', idEntidad: id });
        }

        await connection.commit();

        return res.status(200).json({
            mensaje: 'Reserva actualizada correctamente',
            id_reserva: id,
            cantidad_personas: nuevaCantidad,
            total,
            estado_reserva: nuevoEstado
        });
    } catch (error) {
        await connection.rollback();
        console.error('Error al actualizar reserva:', error);

        return res.status(500).json({
            mensaje: 'Error al actualizar la reserva',
            error: error.message
        });
    } finally {
        connection.release();
    }
};


// DELETE: cancela la reserva y devuelve los cupos.
// Se conserva el historial, en lugar de borrar físicamente la reserva.
const eliminarReserva = async (req, res) => {
    const connection = await db.getConnection();

    try {
        const id = Number(req.params.id);

        if (!Number.isInteger(id) || id <= 0) {
            return res.status(400).json({
                mensaje: 'ID de reserva no válido'
            });
        }

        await connection.beginTransaction();

        const filas = await bloquearReservaPropia(connection, req, id);

        if (filas.length === 0) {
            await connection.rollback();

            return res.status(404).json({
                mensaje: 'Reserva no encontrada'
            });
        }

        const reserva = filas[0];

        // Una reserva completada es un estado final (mismas transiciones que el PUT)
        if (reserva.estado_reserva === 'Completada') {
            await connection.rollback();
            return res.status(409).json({
                mensaje: 'Una reserva completada no se puede cancelar',
                transiciones_validas: []
            });
        }

        // Una reserva vencida ya liberó sus cupos
        if (reserva.estado_reserva === 'Vencida') {
            await connection.rollback();
            return res.status(409).json({ mensaje: 'La reserva ya venció y sus cupos se liberaron', motivo: 'RESERVA_VENCIDA' });
        }

        const con004 = await tiene004();
        const esTurista = req.usuario.rol === 'turista';
        const motivo = leerMotivo(req.body);
        const [[info]] = await connection.query(
            `SELECT e.id_agencia, e.nombre_experiencia, TIMESTAMP(d.fecha, d.hora_inicio) AS inicio,
                    TIMESTAMPDIFF(MINUTE, NOW(), TIMESTAMP(d.fecha, d.hora_inicio)) AS minutos_para_inicio,
                    (SELECT COALESCE(SUM(p.monto_pago), 0) FROM pago p WHERE p.id_reserva = ? AND p.estado_pago = 'Vigente') AS pagado
             FROM disponibilidad_experiencia d JOIN experiencia e ON e.id_experiencia = d.id_experiencia
             WHERE d.id_disponibilidad = ?`, [id, reserva.id_disponibilidad]);

        if (con004 && reserva.estado_reserva !== 'Cancelada') {
            if (!esTurista && !motivoValido(motivo)) {
                await connection.rollback();
                return res.status(400).json({ mensaje: 'Indica el motivo de la cancelación (entre 5 y 500 caracteres)' });
            }
            // El turista cancela según la política de la empresa (sin política: antes del inicio)
            if (esTurista) {
                const politica = await obtenerPolitica(connection, info.id_agencia);
                const minimoMin = (politica ? politica.horas_minimas_cancelacion : 0) * 60;
                if (Number(info.minutos_para_inicio) <= minimoMin) {
                    await connection.rollback();
                    return res.status(409).json({
                        mensaje: politica && politica.horas_minimas_cancelacion > 0
                            ? `Según la política de la empresa, la cancelación desde la plataforma es posible hasta ${politica.horas_minimas_cancelacion} horas antes del inicio. Comunícate con la empresa.`
                            : 'El servicio ya comenzó; la reserva no se puede cancelar desde la plataforma. Comunícate con la empresa.',
                        motivo: 'FUERA_DE_PLAZO'
                    });
                }
            }
        }

        if (reserva.estado_reserva !== 'Cancelada') {
            await connection.query(`
                UPDATE disponibilidad_experiencia
                SET cupos_reservados =
                    cupos_reservados - ?
                WHERE id_disponibilidad = ?
            `, [
                reserva.cantidad_personas,
                reserva.id_disponibilidad
            ]);

            if (con004) {
                await connection.query(
                    "UPDATE reserva SET estado_reserva = 'Cancelada', cancelado_por = ?, cancelado_en = NOW(), motivo_cancelacion = ? WHERE id_reserva = ?",
                    [req.usuario.id_usuario, motivo || (esTurista ? 'Cancelada por el turista desde Mis reservas' : null), id]);
                await registrarEvento(connection, { req, idAgencia: info.id_agencia, entidad: 'reserva', idEntidad: id, accion: 'cancelar',
                    antes: { estado_reserva: reserva.estado_reserva }, despues: { estado_reserva: 'Cancelada', cupos_liberados: reserva.cantidad_personas },
                    motivo: motivo || (esTurista ? 'Cancelada por el turista desde Mis reservas' : null) });
                const aviso = Number(info.pagado) > 0 ? ` Tiene pagos vigentes por ${Number(info.pagado)}: registra una devolución si corresponde.` : '';
                if (esTurista) {
                    await notificar(connection, await usuariosDeEmpresa(connection, info.id_agencia, ['administrador', 'vendedor']), {
                        idAgencia: info.id_agencia, tipo: 'reserva_cancelada', titulo: 'Reserva cancelada por el turista',
                        mensaje: `El turista canceló la reserva #${id} de "${info.nombre_experiencia}".${aviso}`, entidad: 'reserva', idEntidad: id });
                } else {
                    await notificar(connection, [await usuarioDeCliente(connection, reserva.id_cliente)], {
                        idAgencia: info.id_agencia, tipo: 'reserva_cancelada', titulo: 'Reserva cancelada',
                        mensaje: `La empresa canceló tu reserva #${id} de "${info.nombre_experiencia}": ${motivo}`, entidad: 'reserva', idEntidad: id });
                }
            } else {
                await connection.query(`
                    UPDATE reserva
                    SET estado_reserva = 'Cancelada'
                    WHERE id_reserva = ?
                `, [id]);
            }
        }

        await connection.commit();

        return res.status(200).json({
            mensaje: 'Reserva cancelada y cupos liberados',
            id_reserva: id,
            ...(con004 && Number(info.pagado) > 0 ? { pagado: Number(info.pagado), aviso: 'La reserva tiene pagos vigentes: la devolución, si corresponde, la registra y realiza la empresa' } : {})
        });
    } catch (error) {
        await connection.rollback();
        console.error('Error al cancelar reserva:', error);

        return res.status(500).json({
            mensaje: 'Error al cancelar la reserva',
            error: error.message
        });
    } finally {
        connection.release();
    }
};


module.exports = {
    obtenerReservas,
    obtenerReservaPorId,
    crearReserva,
    actualizarReserva,
    eliminarReserva
};