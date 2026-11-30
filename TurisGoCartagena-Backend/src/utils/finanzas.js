// Única regla del estado financiero de una reserva o servicio.
// La usan el estado de cuenta de pagos y el listado de reservas: no hay otra.
//
//   Pendiente: no tiene pagos vigentes
//   Abonada:   tiene pagos vigentes y aún queda saldo
//   Pagada:    el saldo llegó a cero
//
// El saldo nunca es negativo. Si lo pagado supera el total (solo puede ocurrir
// con datos anteriores a las reglas de pagos), la diferencia se informa como
// "excedente" y el estado es Pagada.

const aCentavos = (valor) => Math.round(Number(valor || 0) * 100);
const dePesos = (centavos) => Number((centavos / 100).toFixed(2));

function resumenFinanciero(total, pagado) {
    if (total === null || total === undefined) {
        return { total: null, pagado: dePesos(aCentavos(pagado)), saldo_pendiente: null, excedente: 0, estado_financiero: 'Sin valor' };
    }
    const t = aCentavos(total);
    const p = aCentavos(pagado);
    const saldo = Math.max(t - p, 0);
    return {
        total: dePesos(t),
        pagado: dePesos(p),
        saldo_pendiente: dePesos(saldo),
        excedente: dePesos(Math.max(p - t, 0)),
        estado_financiero: p === 0 ? 'Pendiente' : (saldo === 0 ? 'Pagada' : 'Abonada')
    };
}

// Subconsulta SQL: total pagado (solo pagos vigentes) de la reserva con alias r
const SQL_PAGADO_RESERVA = `(SELECT COALESCE(SUM(pf.monto_pago), 0) FROM pago pf
                             WHERE pf.id_reserva = r.id_reserva AND pf.estado_pago = 'Vigente')`;

module.exports = { aCentavos, dePesos, resumenFinanciero, SQL_PAGADO_RESERVA };
