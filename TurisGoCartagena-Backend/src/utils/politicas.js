// Política de cancelación de cada empresa (tabla politica_cancelacion, migración 004).
// No existen porcentajes ni condiciones universales: cada empresa configura la suya.
// Si una empresa no tiene política, se aplica una regla explícita y segura que NO promete
// devoluciones automáticas.
const HORAS_VENCIMIENTO_DEFECTO = 24;

const TEXTO_SIN_POLITICA =
    'Esta empresa aún no ha publicado una política de cancelación. Puedes cancelar tu reserva antes del inicio ' +
    'del servicio y los cupos se liberan. La cancelación no implica una devolución automática: cualquier devolución ' +
    'de dinero la decide y la realiza directamente la empresa.';

async function obtenerPolitica(conexion, idAgencia) {
    const [[p]] = await conexion.query('SELECT * FROM politica_cancelacion WHERE id_agencia = ?', [idAgencia]);
    return p || null;
}

// Texto que ve el turista antes de reservar (y que se guarda con la reserva)
function textoCondiciones(p) {
    if (!p) return TEXTO_SIN_POLITICA;
    const plazo = p.horas_minimas_cancelacion > 0
        ? `Puedes cancelar desde Mis reservas hasta ${p.horas_minimas_cancelacion} horas antes del inicio.`
        : 'Puedes cancelar desde Mis reservas antes del inicio del servicio.';
    const devolucion = p.admite_devolucion
        ? `La empresa contempla devoluciones${p.porcentaje_devolucion !== null ? ` de hasta el ${Number(p.porcentaje_devolucion)} % de lo pagado` : ''}, que gestiona y realiza ella misma.`
        : 'La empresa no contempla devoluciones por cancelación.';
    return `${plazo} ${devolucion} ${p.texto_condiciones}`.trim();
}

const resumenPublico = (p) => ({
    configurada: Boolean(p),
    horas_minimas_cancelacion: p ? p.horas_minimas_cancelacion : 0,
    admite_devolucion: p ? Boolean(p.admite_devolucion) : false,
    porcentaje_devolucion: p && p.porcentaje_devolucion !== null ? Number(p.porcentaje_devolucion) : null,
    horas_vencimiento_pendiente: p ? p.horas_vencimiento_pendiente : HORAS_VENCIMIENTO_DEFECTO,
    texto: textoCondiciones(p),
    vigente_desde: p ? p.vigente_desde : null
});

module.exports = { HORAS_VENCIMIENTO_DEFECTO, TEXTO_SIN_POLITICA, obtenerPolitica, textoCondiciones, resumenPublico };
