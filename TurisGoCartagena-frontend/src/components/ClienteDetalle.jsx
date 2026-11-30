import { useEffect, useState } from 'react';
import { useAuth } from '../context/auth';
import { api } from '../services/api';
import { registradoPorAgencia } from '../utils/clientes';
import { claseFinanciera, dinero, fecha, hora } from '../utils/formato';

// Ficha del cliente y sus reservas CON ESTA AGENCIA (el backend filtra por empresa).
export default function ClienteDetalle({ idCliente, onCerrar }) {
  const { usuario } = useAuth();
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let vigente = true;
    Promise.all([api(`/api/clientes/${idCliente}`), api(`/api/reservas?id_cliente=${idCliente}`)])
      .then(([cliente, reservas]) => { if (vigente) setDatos({ id: idCliente, cliente, reservas }); })
      .catch((err) => { if (vigente) setError(err.message); });
    return () => { vigente = false; };
  }, [idCliente]);

  const cargado = datos?.id === idCliente ? datos : null;
  const c = cargado?.cliente;
  // Mismo criterio que registrado_por_agencia del listado (ver utils/clientes.js)
  const propio = registradoPorAgencia(c, usuario);
  const vigentes = cargado ? cargado.reservas.filter((r) => r.estado_reserva !== 'Cancelada') : [];
  const suma = (campo) => vigentes.reduce((s, r) => s + Number(r[campo] || 0), 0);

  return (
    <div className="panel-card" id="cliente-detalle">
      <div className="panel-card-heading">
        <div>
          <h2>{c ? `${c.nombres} ${c.apellidos}` : 'Cliente'}</h2>
          <p>Datos de contacto y reservas con tu agencia.</p>
        </div>
        <button type="button" className="link-danger" onClick={onCerrar}>Cerrar</button>
      </div>

      {error && <div className="form-alert" role="alert">{error}</div>}
      {!cargado && !error && <p className="loading-inline">Cargando cliente…</p>}

      {c && (
        <>
          <dl className="ficha-cliente">
            <div><dt>Documento</dt><dd>{c.numero_documento ? `${c.tipo_documento || ''} ${c.numero_documento}`.trim() : '—'}</dd></div>
            <div><dt>Teléfono</dt><dd>{c.telefono ? <a href={`tel:${c.telefono}`}>{c.telefono}</a> : '—'}</dd></div>
            <div><dt>Correo</dt><dd>{c.email ? <a href={`mailto:${c.email}`}>{c.email}</a> : '—'}</dd></div>
            <div><dt>Nacionalidad</dt><dd>{c.nacionalidad || '—'}</dd></div>
            {/* B6: mismo dato y misma regla que la lista (registrado_por_agencia del backend):
                lo registró tu equipo, o llegó por el Marketplace / otra vía */}
            <div><dt>Origen</dt><dd><span className={`canal-badge ${propio ? 'canal-venta-directa' : 'canal-marketplace'}`}>{propio ? 'Tu equipo' : 'Marketplace'}</span></dd></div>
            {/* Canal de captación (catálogo origen_cliente): solo si está registrado */}
            {c.tipo_origen && <div><dt>Canal de captación</dt><dd>{c.tipo_origen}</dd></div>}
            {c.observaciones && <div className="ficha-ancha"><dt>Observaciones</dt><dd>{c.observaciones}</dd></div>}
          </dl>

          <div className="cuenta-resumen">
            <div><small>Reservas vigentes</small><strong>{vigentes.length}</strong></div>
            <div><small>Total</small><strong>{dinero(suma('total'))}</strong></div>
            <div><small>Pagado</small><strong>{dinero(suma('pagado'))}</strong></div>
            <div><small>Saldo</small><strong>{dinero(suma('saldo_pendiente'))}</strong></div>
          </div>

          <h3 className="horarios-subtitulo">Reservas con tu agencia <small>{cargado.reservas.length}</small></h3>
          {cargado.reservas.length === 0 ? (
            <div className="empty-state empty-compacto"><p>Este cliente aún no tiene reservas con tu agencia.</p></div>
          ) : (
            <div className="table-wrap">
              <table className="data-table tabla-movil">
                <thead><tr><th>#</th><th>Experiencia</th><th>Fecha</th><th>Personas</th><th>Total</th><th>Saldo</th><th>Pago</th><th>Canal</th><th>Estado</th></tr></thead>
                <tbody>
                  {cargado.reservas.map((r) => (
                    <tr key={r.id_reserva}>
                      <td data-label="Reserva">#{r.id_reserva}</td>
                      <td data-label="Experiencia"><b>{r.nombre_experiencia}</b></td>
                      <td data-label="Fecha">{fecha(r.fecha_experiencia)}<small>{hora(r.hora_inicio)}</small></td>
                      <td data-label="Personas">{r.cantidad_personas}</td>
                      <td data-label="Total">{dinero(r.total)}</td>
                      <td data-label="Saldo">{dinero(r.saldo_pendiente)}</td>
                      <td data-label="Pago"><span className={claseFinanciera(r.estado_financiero)}>{r.estado_financiero}</span></td>
                      <td data-label="Canal">{r.canal}</td>
                      <td data-label="Estado"><span className={`status-badge status-${r.estado_reserva.toLowerCase()}`}>{r.estado_reserva}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
