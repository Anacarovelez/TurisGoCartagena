// Autorizaciones del titular de datos (tabla autorizacion_titular, migración 004).
// La versión identifica el texto del aviso de privacidad y de los términos vigentes al aceptar.
// Los textos son un BORRADOR pendiente de validación profesional: la plataforma registra
// qué versión aceptó cada persona y cuándo, pero no afirma cumplimiento legal.
const VERSION_AVISO_PRIVACIDAD = '2026-11-borrador-1';
const VERSION_TERMINOS = '2026-11-borrador-1';
const TIPOS_AUTORIZACION = ['tratamiento_datos', 'terminos_uso', 'comunicaciones'];
const TIPOS_SOLICITUD = ['consulta', 'actualizacion', 'rectificacion', 'supresion', 'revocacion', 'reclamo'];
const ESTADOS_SOLICITUD = ['Recibida', 'En trámite', 'Resuelta', 'Rechazada'];

const versionDe = (tipo) => (tipo === 'terminos_uso' ? VERSION_TERMINOS : VERSION_AVISO_PRIVACIDAD);

async function registrarAutorizacion(conexion, { idUsuario, idCliente = null, tipo, aceptada, canal = 'web' }) {
    await conexion.query(
        `INSERT INTO autorizacion_titular (id_usuario, id_cliente, tipo, version, aceptada, canal)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [idUsuario, idCliente, tipo, versionDe(tipo), aceptada ? 1 : 0, canal]);
}

// Estado vigente de cada autorización: el último registro de cada tipo
async function autorizacionesVigentes(conexion, idUsuario) {
    const [filas] = await conexion.query(
        `SELECT a.* FROM autorizacion_titular a
         WHERE a.id_usuario = ? AND a.id_autorizacion = (
             SELECT MAX(b.id_autorizacion) FROM autorizacion_titular b WHERE b.id_usuario = a.id_usuario AND b.tipo = a.tipo)
         ORDER BY a.tipo`, [idUsuario]);
    return filas;
}

module.exports = {
    VERSION_AVISO_PRIVACIDAD, VERSION_TERMINOS, TIPOS_AUTORIZACION, TIPOS_SOLICITUD, ESTADOS_SOLICITUD,
    registrarAutorizacion, autorizacionesVigentes
};
