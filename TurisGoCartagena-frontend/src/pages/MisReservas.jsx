import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import SiteHeader from '../components/SiteHeader';
import { useAuth } from '../context/auth';
import { api } from '../services/api';
import { claseFinanciera, dinero, fecha, fechaHora, hora } from '../utils/formato';

const ESTADOS_CANCELABLES = ['Pendiente', 'Confirmada'];

export default function MisReservas() {
  const { usuario } = useAuth();
  const [reservas, setReservas] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [mensaje, setMensaje] = useState('');
  const [cancelando, setCancelando] = useState(null);

  const [version, setVersion] = useState(0);

  useEffect(() => {
    // El backend devuelve solo las reservas de este turista
    api('/api/reservas')
      .then(setReservas)
      .catch((err) => setError(err.message))
      .finally(() => setCargando(false));
  }, [version]);

  const cancelar = async (reserva) => {
    const condiciones = reserva.condiciones_cancelacion ? `

Condiciones aceptadas: ${reserva.condiciones_cancelacion}` : '';
    const motivo = window.prompt(`¿Cancelar tu reserva de "${reserva.nombre_experiencia}"? Puedes indicar el motivo (opcional).${condiciones}`, '');
    if (motivo === null) return;
    setCancelando(reserva.id_reserva);
    setMensaje('');
    setError('');
    try {
      const r = await api(`/api/reservas/${reserva.id_reserva}`, { method: 'DELETE', body: motivo.trim() ? { motivo: motivo.trim() } : {} });
      setMensaje(`Reserva cancelada. Los cupos quedaron liberados.${r.aviso ? ' Tenías pagos registrados: la devolución, si corresponde según las condiciones, la gestiona directamente la empresa.' : ''}`);
      setVersion((v) => v + 1);
    } catch (err) {
      setMensaje('');
      setError(err.message);
    } finally {
      setCancelando(null);
    }
  };

  return (
    <div className="public-page">
      <SiteHeader />
      <main className="section-wrap page-section">
        <div className="section-heading">
          <div>
            <span className="eyebrow">TU VIAJE</span>
            <h2>Hola, <em>{usuario.nombre.split(' ')[0]}</em></h2>
            <p>Aquí están todas tus reservas en TurisGo Cartagena.</p>
          </div>
          <Link className="button" to="/#experiencias">Explorar experiencias <span>→</span></Link>
        </div>

        {mensaje && <div className="form-success">{mensaje}</div>}
        {error && <div className="form-alert" role="alert">{error}</div>}

        {cargando ? (
          <p className="loading-inline">Cargando tus reservas…</p>
        ) : reservas.length === 0 && !error ? (
          <div className="empty-state">
            <h3>Todavía no tienes reservas</h3>
            <p>Explora las experiencias disponibles y vive Cartagena a tu manera.</p>
            <Link className="button" to="/#experiencias">Ver experiencias</Link>
          </div>
        ) : (
          <div className="table-wrap">
            {/* En móvil cada reserva es una tarjeta (tabla-movil): saldo, pago y Cancelar siempre visibles */}
            <table className="data-table tabla-movil">
              <thead>
                <tr>
                  <th>Experiencia</th>
                  <th>Fecha</th>
                  <th>Total</th>
                  <th>Saldo</th>
                  <th>Estado</th>
                  <th aria-label="Acciones" />
                </tr>
              </thead>
              <tbody>
                {reservas.map((r) => (
                  <tr key={r.id_reserva}>
                    <td data-label="Experiencia"><b>{r.nombre_experiencia}</b><small>{r.nombre_agencia}</small></td>
                    <td data-label="Fecha">{fecha(r.fecha_experiencia)}<small>{hora(r.hora_inicio)} · {r.cantidad_personas} persona{r.cantidad_personas === 1 ? '' : 's'}</small></td>
                    <td data-label="Total">{dinero(r.total)}<small>Pagado {dinero(r.pagado)}</small></td>
                    <td data-label="Saldo"><b>{dinero(r.saldo_pendiente)}</b><span className={claseFinanciera(r.estado_financiero)}>{r.estado_financiero}</span></td>
                    <td data-label="Estado"><span className={`status-badge status-${r.estado_reserva.toLowerCase()}`}>{r.estado_reserva}</span>
                      {r.estado_reserva === 'Pendiente' && r.vence_en && <small>Si no se confirma ni se paga, vence el {fechaHora(r.vence_en)}</small>}
                      {r.motivo_cancelacion && <small>{r.motivo_cancelacion}</small>}
                      {Number(r.devuelto) > 0 && <small>Devolución informada por la empresa: {dinero(r.devuelto)}</small>}
                      {r.condiciones_cancelacion && <details className="condiciones-reserva"><summary>Condiciones de cancelación</summary>{r.condiciones_cancelacion}</details>}</td>
                    <td className="cell-actions">
                      {ESTADOS_CANCELABLES.includes(r.estado_reserva) && (
                        <button className="link-danger" onClick={() => cancelar(r)} disabled={cancelando === r.id_reserva}>
                          {cancelando === r.id_reserva ? 'Cancelando…' : 'Cancelar'}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </main>
    </div>
  );
}
