import { Fragment, useEffect, useState } from 'react';
import { useAuth } from '../context/auth';
import { api } from '../services/api';
import { claseFinanciera, dinero, fecha, fechaHora } from '../utils/formato';
import { ACCIONES_DEVOLUCION } from '../utils/estados';

const TEXTO_DEVOLUCION = { aprobar: 'Aprobar', rechazar: 'Rechazar', procesar: 'Marcar procesada' };
import { puede } from '../utils/permisos';

const METODOS = ['Efectivo', 'Transferencia', 'Tarjeta', 'Nequi', 'Daviplata', 'Otro'];

// Estado de cuenta de una reserva: total, pagado, saldo y pagos.
// Registra y anula con los endpoints de pagos existentes (misma lógica financiera).
export default function ReservaPagos({ reserva, onCambio, onCerrar }) {
  const { usuario } = useAuth();
  const [cuenta, setCuenta] = useState(null);
  const [error, setError] = useState('');
  const [mensaje, setMensaje] = useState('');
  const [version, setVersion] = useState(0);
  const [monto, setMonto] = useState('');
  const [metodo, setMetodo] = useState('Efectivo');
  const [referencia, setReferencia] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [anulando, setAnulando] = useState(null);
  const [motivo, setMotivo] = useState('');

  const puedeRegistrar = puede(usuario, 'pagos.registrar');
  const puedeAnular = puede(usuario, 'pagos.anular');

  useEffect(() => {
    api(`/api/pagos/estado-cuenta?id_reserva=${reserva.id_reserva}`)
      .then(setCuenta)
      .catch((err) => setError(err.message));
  }, [reserva.id_reserva, version]);

  const refrescar = (texto) => {
    setMensaje(texto);
    setError('');
    setVersion((v) => v + 1);
    onCambio();
  };

  // B4: cada acción empieza sin avisos anteriores, y un error nunca convive con un éxito viejo
  const limpiar = () => { setError(''); setMensaje(''); };
  const fallar = (texto) => { setMensaje(''); setError(texto); };

  const registrar = async (e) => {
    e.preventDefault();
    limpiar();
    const valor = Number(monto);
    if (!valor || valor <= 0) { fallar('Escribe un monto mayor que cero'); return; }
    if (valor > cuenta.saldo_pendiente) { fallar(`El monto supera el saldo pendiente (${dinero(cuenta.saldo_pendiente)})`); return; }
    setEnviando(true);
    try {
      const r = await api('/api/pagos', { method: 'POST', body: { id_reserva: reserva.id_reserva, monto_pago: valor, metodo_pago: metodo, referencia_pago: referencia.trim() || undefined } });
      setMonto('');
      setReferencia('');
      refrescar(r.duplicado ? r.mensaje : `Pago registrado. Estado: ${r.estado_cuenta.estado_financiero}, saldo ${dinero(r.estado_cuenta.saldo_pendiente)}.`);
    } catch (err) {
      fallar(err.message);
    } finally {
      setEnviando(false);
    }
  };

  const anular = async (idPago) => {
    limpiar();
    if (motivo.trim().length < 10) { fallar('El motivo debe tener al menos 10 caracteres'); return; }
    setEnviando(true);   // evita un segundo envío mientras la anulación está en curso
    try {
      await api(`/api/pagos/${idPago}/anular`, { method: 'POST', body: { motivo: motivo.trim() } });
      setAnulando(null);
      setMotivo('');
      refrescar('Pago anulado. Se conserva en el historial y ya no cuenta en el saldo.');
    } catch (err) {
      fallar(err.message);
    } finally {
      setEnviando(false);
    }
  };

  const admitePagos = cuenta && puedeRegistrar && cuenta.saldo_pendiente > 0 && !['Cancelada', 'Vencida'].includes(reserva.estado_reserva);

  // Devoluciones (migración 004): registros aparte; el pago original no cambia. La plataforma no
  // mueve dinero: 'Procesada' significa que la empresa informa que ya la realizó.
  const solicitarDevolucion = async (p) => {
    limpiar();
    const valor = window.prompt(`Monto a devolver del pago #${p.id_pago} (${dinero(p.monto_pago)}):`, String(p.monto_pago));
    if (valor === null) return;
    const motivoDev = window.prompt('Motivo de la devolución (mínimo 5 caracteres):');
    if (motivoDev === null) return;
    setEnviando(true);
    try {
      await api('/api/devoluciones', { method: 'POST', body: { id_pago: p.id_pago, monto: Number(valor), motivo: motivoDev } });
      refrescar('Devolución registrada como Solicitada. El pago original no cambia; debe aprobarla el administrador de la empresa.');
    } catch (err) {
      fallar(err.message);
    } finally {
      setEnviando(false);
    }
  };

  const resolverDevolucion = async (d, accion) => {
    limpiar();
    let body = { accion };
    if (accion === 'rechazar') {
      const obs = window.prompt('Motivo del rechazo (mínimo 5 caracteres):');
      if (obs === null) return;
      body.observaciones = obs;
    } else if (accion === 'procesar') {
      const ref = window.prompt('Confirma que la empresa ya realizó la devolución por su cuenta. Referencia del comprobante (opcional):', '');
      if (ref === null) return;
      body.referencia = ref;
    } else if (!window.confirm(`¿Aprobar la devolución #${d.id_devolucion} de ${dinero(d.monto)}?`)) return;
    setEnviando(true);
    try {
      const r = await api(`/api/devoluciones/${d.id_devolucion}`, { method: 'PATCH', body });
      refrescar(`Devolución #${d.id_devolucion}: ${r.devolucion.estado.toLowerCase()}.`);
    } catch (err) {
      fallar(err.message);
    } finally {
      setEnviando(false);
    }
  };

  return (
    <section className="panel-card">
      <div className="panel-card-heading">
        <div>
          <h2>Pagos de la reserva #{reserva.id_reserva}</h2>
          <p>{reserva.nombre_cliente} · {reserva.nombre_experiencia} · {fecha(reserva.fecha_experiencia)}</p>
        </div>
        <button type="button" className="link-danger" onClick={onCerrar}>Cerrar</button>
      </div>

      {error && <div className="form-alert" role="alert">{error}</div>}
      {mensaje && <div className="form-success">{mensaje}</div>}
      {!cuenta && !error && <p className="loading-inline">Cargando estado de cuenta…</p>}

      {cuenta && (
        <>
          <div className="cuenta-resumen">
            <div><small>Total</small><strong>{dinero(cuenta.total)}</strong></div>
            <div><small>Pagado</small><strong>{dinero(cuenta.pagado)}</strong></div>
            <div><small>Saldo pendiente</small><strong>{dinero(cuenta.saldo_pendiente)}</strong></div>
            <div><small>Estado</small><span className={claseFinanciera(cuenta.estado_financiero)}>{cuenta.estado_financiero}</span></div>
          </div>
          {cuenta.excedente > 0 && (
            <div className="form-alert">Lo pagado supera el total en {dinero(cuenta.excedente)}. Es un dato anterior a las reglas de pagos y está documentado como incidencia.</div>
          )}

          {cuenta.pagos.length > 0 && (
            <div className="table-wrap">
              <table className="data-table">
                <thead><tr><th>#</th><th>Fecha</th><th>Monto</th><th>Método</th><th>Referencia</th><th>Registrado por</th><th>Estado</th><th aria-label="Acciones" /></tr></thead>
                <tbody>
                  {cuenta.pagos.map((p) => (
                    <Fragment key={p.id_pago}>
                      <tr className={p.estado_pago === 'Anulado' ? 'fila-anulada' : ''}>
                        <td>{p.id_pago}</td>
                        <td>{fecha(p.fecha_pago)}</td>
                        <td>{dinero(p.monto_pago)}</td>
                        <td>{p.metodo_pago}</td>
                        <td>{p.referencia_pago || '—'}</td>
                        <td>{p.registrado_por_nombre || <small>Antes del registro</small>}</td>
                        <td>
                          <span className={`status-badge status-${p.estado_pago === 'Anulado' ? 'cancelada' : 'confirmada'}`}>{p.estado_pago}</span>
                          {p.estado_pago === 'Anulado' && <small>{p.anulado_por_nombre}: {p.motivo_anulacion}</small>}
                        </td>
                        <td className="cell-actions">
                          {cuenta.devoluciones && puedeRegistrar && p.estado_pago === 'Vigente' && anulando !== p.id_pago && (
                            <button type="button" className="link-accion" disabled={enviando} onClick={() => solicitarDevolucion(p)}>Devolución</button>
                          )}
                          {puedeAnular && p.estado_pago === 'Vigente' && (anulando === p.id_pago
                            ? <small>Anulando…</small>
                            : <button type="button" className="link-danger" onClick={() => { setAnulando(p.id_pago); setMotivo(''); limpiar(); }}>Anular</button>)}
                        </td>
                      </tr>
                      {/* B5: el motivo va en su propia fila, así no ensancha la tabla */}
                      {anulando === p.id_pago && (
                        <tr className="fila-anulacion">
                          <td colSpan={8}>
                            <div className="anular-fila">
                              <span>Anular el pago #{p.id_pago} de {dinero(p.monto_pago)}. Quedará en el historial con este motivo:</span>
                              <input placeholder="Motivo (mín. 10 caracteres)" value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={255} aria-label={`Motivo para anular el pago ${p.id_pago}`} autoFocus />
                              <button type="button" className="link-danger" onClick={() => anular(p.id_pago)} disabled={enviando}>{enviando ? 'Anulando…' : 'Confirmar anulación'}</button>
                              <button type="button" className="link-accion" onClick={() => { setAnulando(null); setMotivo(''); limpiar(); }}>No anular</button>
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {cuenta.devoluciones?.length > 0 && (
            <>
              <h3 className="horarios-subtitulo">Devoluciones <small>devuelto {dinero(cuenta.devuelto)} · neto recibido {dinero(cuenta.neto_recibido)}</small></h3>
              <div className="table-wrap">
                <table className="data-table">
                  <thead><tr><th>#</th><th>Pago</th><th>Monto</th><th>Motivo</th><th>Solicitada</th><th>Estado</th><th aria-label="Acciones" /></tr></thead>
                  <tbody>
                    {cuenta.devoluciones.map((d) => (
                      <tr key={d.id_devolucion}>
                        <td>{d.id_devolucion}</td>
                        <td>#{d.id_pago}</td>
                        <td>{dinero(d.monto)}</td>
                        <td>{d.motivo}{d.observaciones && <small>{d.observaciones}</small>}</td>
                        <td>{fechaHora(d.solicitado_en)}<small>{d.solicitado_por_nombre}</small></td>
                        <td><span className={`status-badge status-${{ Solicitada: 'pendiente', Aprobada: 'confirmada', Procesada: 'completada', Rechazada: 'cancelada' }[d.estado]}`}>{d.estado}</span>
                          {d.referencia && <small>Ref. {d.referencia}</small>}</td>
                        <td className="cell-actions">
                          {puedeAnular && Object.entries(ACCIONES_DEVOLUCION).filter(([, def]) => def.desde.includes(d.estado)).map(([acc]) => (
                            <button key={acc} type="button" className={acc === 'rechazar' ? 'link-danger' : 'link-accion'} disabled={enviando} onClick={() => resolverDevolucion(d, acc)}>{TEXTO_DEVOLUCION[acc]}</button>
                          ))}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {admitePagos && (
            <form className="pago-form" onSubmit={registrar} noValidate>
              <label className="form-field form-field-corto">
                <span>Monto</span>
                <input type="number" min="1" step="0.01" max={cuenta.saldo_pendiente} value={monto} onChange={(e) => setMonto(e.target.value)} placeholder={String(cuenta.saldo_pendiente)} />
              </label>
              <label className="form-field form-field-corto">
                <span>Método</span>
                <select value={metodo} onChange={(e) => setMetodo(e.target.value)}>{METODOS.map((m) => <option key={m}>{m}</option>)}</select>
              </label>
              <label className="form-field">
                <span>Referencia <small>(opcional)</small></span>
                <input value={referencia} onChange={(e) => setReferencia(e.target.value)} maxLength={100} placeholder="N.º de transacción o recibo" />
              </label>
              <div className="pago-acciones">
                <button type="button" className="button button-small button-light" onClick={() => setMonto(String(cuenta.saldo_pendiente))}>Saldo completo</button>
                <button className="button button-small" disabled={enviando}>{enviando ? 'Registrando…' : 'Registrar pago'}</button>
              </div>
            </form>
          )}
          {cuenta && puedeRegistrar && !admitePagos && (
            <p className="demo-note">{['Cancelada', 'Vencida'].includes(reserva.estado_reserva) ? `La reserva está ${reserva.estado_reserva.toLowerCase()}: no admite pagos.` : 'La reserva no tiene saldo pendiente.'}</p>
          )}
        </>
      )}
    </section>
  );
}
