// Aislamiento por empresa (multiempresa).
// Un usuario con rol 'empresa' solo ve y modifica registros de su agencia.
// El administrador de la plataforma no tiene filtro.

const esEmpresa = (req) => req.usuario?.rol === 'empresa';

// Condición SQL adicional para limitar una consulta a la empresa del usuario.
//   const f = filtroEmpresa(req, 'e.id_agencia');
//   db.query(`... WHERE x.id = ?${f.sql}`, [id, ...f.params]);
function filtroEmpresa(req, columna) {
    if (esEmpresa(req)) {
        return { sql: ` AND ${columna} = ?`, params: [req.usuario.id_agencia] };
    }
    return { sql: '', params: [] };
}

// Cartera de clientes de una empresa: los que registró ella, o que le hicieron
// reservas o le contrataron servicios (por ejemplo, turistas del Marketplace).
//   const k = condicionCartera('c', idAgencia);  ->  `... WHERE ${k.sql}`, k.params
function condicionCartera(aliasCliente, idAgencia) {
    const c = aliasCliente;
    return {
        sql: `(${c}.id_agencia = ?
               OR EXISTS (SELECT 1 FROM reserva rc
                          JOIN disponibilidad_experiencia dc ON dc.id_disponibilidad = rc.id_disponibilidad
                          JOIN experiencia ec ON ec.id_experiencia = dc.id_experiencia
                          WHERE rc.id_cliente = ${c}.id_cliente AND ec.id_agencia = ?)
               OR EXISTS (SELECT 1 FROM servicio sc WHERE sc.id_cliente = ${c}.id_cliente AND sc.id_agencia = ?))`,
        params: [idAgencia, idAgencia, idAgencia]
    };
}

// ¿La empresa se quedaría sin ningún administrador activo si este usuario deja de serlo?
// Bloquea (FOR UPDATE) las cuentas administradoras para que dos cambios simultáneos
// no dejen a la empresa sin administrador. Usar dentro de una transacción.
async function quedariaSinAdministrador(conexion, idAgencia, idUsuario) {
    const [[r]] = await conexion.query(
        `SELECT COUNT(*) AS otros FROM usuario
         WHERE rol = 'empresa' AND rol_empresa = 'administrador' AND estado_usuario = 'Activo'
           AND id_agencia = ? AND id_usuario <> ? FOR UPDATE`,
        [idAgencia, idUsuario]);
    return Number(r.otros) === 0;
}

const MENSAJE_ULTIMO_ADMIN = 'La empresa debe conservar al menos un administrador activo';

module.exports = { esEmpresa, filtroEmpresa, condicionCartera, quedariaSinAdministrador, MENSAJE_ULTIMO_ADMIN };
