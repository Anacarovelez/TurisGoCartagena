import { useEffect, useState } from 'react';
import TablaDatos from './ui/TablaDatos';
import { api } from '../services/api';
import { cantidad, dinero } from '../utils/formato';

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const inicioMes = () => { const d = new Date(); return iso(new Date(d.getFullYear(), d.getMonth(), 1)); };
const finMes = () => { const d = new Date(); return iso(new Date(d.getFullYear(), d.getMonth() + 1, 0)); };
const pct = (v) => (v === null || v === undefined ? '—' : `${v} %`);

// Reportes de la empresa por período (permiso reportes.ver: administrador y coordinador).
export default function ReportesEmpresa() {
  const [desde, setDesde] = useState(inicioMes);
  const [hasta, setHasta] = useState(finMes);
  const [consulta, setConsulta] = useState({ desde: inicioMes(), hasta: finMes() });
  const [r, setR] = useState(null);
  const [error, setError] = useState('');
  const [cargando, setCargando] = useState(true);

  useEffect(() => {
    let vigente = true;
    api(`/api/reportes/resumen?desde=${consulta.desde}&hasta=${consulta.hasta}`)
      .then((d) => { if (vigente) { setR(d); setError(''); } })
      .catch((err) => { if (vigente) setError(err.message); })
      .finally(() => { if (vigente) setCargando(false); });
    return () => { vigente = false; };
  }, [consulta]);

  const aplicar = (e) => { e.preventDefault(); setCargando(true); setConsulta({ desde, hasta }); };

  const tarjetas = r ? [
    { t: 'Reservas', v: r.reservas.total, n: `${cantidad(r.reservas.personas, 'persona', 'personas')} · ${r.reservas.canceladas} canceladas · ${r.reservas.vencidas} vencidas` },
    { t: 'Vendido', v: dinero(r.ingresos.vendido), n: 'Reservas no canceladas ni vencidas' },
    { t: 'Recaudado', v: dinero(r.ingresos.recaudado), n: `${cantidad(r.pagos.cantidad, 'pago vigente', 'pagos vigentes')}${r.pagos.anulados.cantidad ? ` · ${r.pagos.anulados.cantidad} anulados` : ''}` },
    { t: 'Neto recibido', v: dinero(r.ingresos.neto_recibido), n: r.ingresos.devuelto === null ? 'Sin módulo de devoluciones' : `Devuelto ${dinero(r.ingresos.devuelto)}${r.devoluciones.pendientes ? ` · ${r.devoluciones.pendientes} por resolver` : ''}` },
    { t: 'Ocupación', v: pct(r.ocupacion.porcentaje), n: `${r.ocupacion.reservados} de ${cantidad(r.ocupacion.cupos, 'cupo', 'cupos')} · ${cantidad(r.ocupacion.horarios, 'horario', 'horarios')}` },
    { t: 'Servicios', v: r.servicios.total, n: `${r.servicios.sin_asignar} sin asignar` },
  ] : [];

  return (
    <section className="dashboard-section" id="reportes">
      <div className="dashboard-section-heading">
        <div><h2>Reportes</h2><p>Resumen de la operación de tu empresa en el período elegido.</p></div>
        <form className="reporte-filtros" onSubmit={aplicar}>
          <label className="form-field form-field-medio"><span>Desde</span><input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} /></label>
          <label className="form-field form-field-medio"><span>Hasta</span><input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} /></label>
          <button className="button button-small" disabled={cargando}>{cargando ? 'Consultando…' : 'Consultar'}</button>
        </form>
      </div>
      {error && <div className="form-alert" role="alert">{error}</div>}
      {r && (
        <>
          <div className="metric-grid">
            {tarjetas.map((x) => <article className="metric-card" key={x.t}><div className="metric-top"><span>{x.t}</span></div><strong>{x.v}</strong><small>{x.n}</small></article>)}
          </div>
          <div className="reporte-grid">
            <div>
              <h3 className="horarios-subtitulo">Reservas por canal</h3>
              <TablaDatos columnas={[{ clave: 'c', titulo: 'Canal', render: (f) => f.canal }, { clave: 'n', titulo: 'Reservas', render: (f) => f.cantidad }, { clave: 'v', titulo: 'Vendido', render: (f) => dinero(f.vendido) }]}
                filas={r.reservas.por_canal} claveFila="canal" vacio={{ titulo: 'Sin reservas en el período' }} />
            </div>
            <div>
              <h3 className="horarios-subtitulo">Pagos por método</h3>
              <TablaDatos columnas={[{ clave: 'm', titulo: 'Método', render: (f) => f.metodo }, { clave: 'n', titulo: 'Pagos', render: (f) => f.cantidad }, { clave: 'v', titulo: 'Monto', render: (f) => dinero(f.monto) }]}
                filas={r.pagos.por_metodo} claveFila="metodo" vacio={{ titulo: 'Sin pagos en el período' }} />
            </div>
            <div>
              <h3 className="horarios-subtitulo">Ocupación por experiencia</h3>
              <TablaDatos columnas={[{ clave: 'e', titulo: 'Experiencia', render: (f) => <>{f.experiencia}<small>{cantidad(f.horarios, 'horario', 'horarios')}</small></> }, { clave: 'o', titulo: 'Reservados', render: (f) => `${f.reservados} / ${f.cupos}` }, { clave: 'p', titulo: '%', render: (f) => pct(f.porcentaje) }]}
                filas={r.ocupacion.por_experiencia} claveFila="id_experiencia" vacio={{ titulo: 'Sin horarios en el período' }} />
            </div>
            <div>
              <h3 className="horarios-subtitulo">Servicios y flota</h3>
              <ul className="lista-historial">
                {r.servicios.por_estado.map((s) => <li key={s.estado}><b>{s.estado}</b>: {s.cantidad}<small>Valor {dinero(s.valor)}</small></li>)}
                <li><b>Vehículos activos</b>: {r.flota.vehiculos_activos} de {r.flota.vehiculos}</li>
                <li><b>Conductores activos</b>: {r.flota.conductores_activos} de {r.flota.conductores}{r.flota.licencias_por_vencer_30_dias > 0 && <small>{cantidad(r.flota.licencias_por_vencer_30_dias, 'licencia vence', 'licencias vencen')} en 30 días o menos</small>}</li>
                {r.flota.asignaciones && <li><b>Asignaciones</b>: {r.flota.asignaciones.por_estado.map((a) => `${a.estado} ${a.cantidad}`).join(' · ') || 'ninguna'}<small>{cantidad(r.flota.asignaciones.novedades, 'novedad', 'novedades')}{r.flota.asignaciones.novedades_sin_atender ? `, ${r.flota.asignaciones.novedades_sin_atender} sin atender` : ''}</small></li>}
              </ul>
            </div>
          </div>
          <p className="demo-note">{r.notas.join(' ')}</p>
        </>
      )}
    </section>
  );
}
