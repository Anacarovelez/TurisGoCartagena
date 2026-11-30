import { useState } from 'react';
import NuevoServicioForm from './NuevoServicioForm';
import TablaDatos from '../ui/TablaDatos';
import PanelFormulario from '../ui/PanelFormulario';
import Campo from '../ui/Campo';
import { api } from '../../services/api';
import { cantidad, fecha, fechaHora, hora } from '../../utils/formato';
import { servicioProximo } from '../../utils/flota';
import { ASIGNACION_ACTIVAS, ACCIONES_ASIGNACION, TEXTO_ACCION, TRANSICIONES_SERVICIO, normalizarEstadoServicio } from '../../utils/estados';

const VENTANA_MIN = 120;   // igual que VENTANA_CRUCE_MIN del backend
const dia = (v) => (v ? String(v).slice(0, 10) : '');
const minutos = (h) => { const [a, b] = String(h || '00:00').split(':'); return Number(a) * 60 + Number(b); };
const CLASE_ESTADO = {
  Programado: 'pendiente', 'En curso': 'confirmada', Realizado: 'completada', Cancelado: 'cancelada',
  Asignada: 'pendiente', Confirmada: 'confirmada', 'Con novedad': 'cancelada', Finalizada: 'completada', Rechazada: 'cancelada', Cancelada: 'cancelada',
};
const insignia = (estado) => <span className={`status-badge status-${CLASE_ESTADO[estado] || 'pendiente'}`}>{estado || 'Sin estado'}</span>;

// Servicios de transporte y su vehículo + conductor. El backend valida capacidad, cruces (2 h),
// licencia, disponibilidad, pertenencia a la empresa y cada cambio de estado.
// Con la migración 004 las asignaciones tienen estado: el conductor opera las suyas y el
// coordinador supervisa (cancela, atiende novedades, inicia o cierra el servicio).
export default function AsignacionesFlota({ datos, permisos, onCambio }) {
  const { servicios, asignaciones, vehiculos, conductores } = datos;
  const [form, setForm] = useState(null);       // { servicio, asignacion, id_vehiculo, id_conductor }
  const [errores, setErrores] = useState([]);
  const [enviando, setEnviando] = useState(false);
  const [mensaje, setMensaje] = useState('');
  const [error, setError] = useState('');
  const [nuevoServicio, setNuevoServicio] = useState(false);
  const [verHistorial, setVerHistorial] = useState(false);
  const [historial, setHistorial] = useState(null);   // { asignacion, eventos, novedades }
  const [procesando, setProcesando] = useState(null);

  const conEstados = asignaciones.some((a) => a.estado_asignacion);
  // Asignación vigente de cada servicio: la activa más reciente (o la última, si ninguna está activa)
  const porServicio = {};
  for (const a of [...asignaciones].sort((x, y) => x.id_asignacion - y.id_asignacion)) {
    const previa = porServicio[a.id_servicio];
    if (!previa || !conEstados || ASIGNACION_ACTIVAS.includes(a.estado_asignacion) || !ASIGNACION_ACTIVAS.includes(previa.estado_asignacion)) porServicio[a.id_servicio] = a;
  }
  const activa = (a) => a && (!conEstados || ASIGNACION_ACTIVAS.includes(a.estado_asignacion));
  const propios = new Set(vehiculos.map((v) => v.id_vehiculo));
  const conductoresPropios = new Set(conductores.map((c) => c.id_conductor));
  const ordenar = (a, b) => `${dia(a.fecha_servicio)}${a.hora_servicio}`.localeCompare(`${dia(b.fecha_servicio)}${b.hora_servicio}`);
  const proximos = servicios.filter(servicioProximo).sort(ordenar);
  const pasados = servicios.filter((s) => !servicioProximo(s)).sort(ordenar).reverse();
  const sinAsignar = proximos.filter((x) => !activa(porServicio[x.id_servicio])).length;

  // ¿El recurso tiene otro servicio ese día a menos de 2 h? (aviso previo; el backend decide)
  const ocupado = (servicio, campo, id) => asignaciones.find((a) => a[campo] === id && a.id_servicio !== servicio.id_servicio && activa(a) &&
    a.estado_servicio !== 'Cancelado' && dia(a.fecha_servicio) === dia(servicio.fecha_servicio) &&
    Math.abs(minutos(a.hora_servicio) - minutos(servicio.hora_servicio)) < VENTANA_MIN);

  const limpiar = () => { setMensaje(''); setError(''); };

  const abrir = (s) => {
    const a = porServicio[s.id_servicio];
    const vigente = activa(a) ? a : null;
    setErrores([]); limpiar(); setNuevoServicio(false); setHistorial(null);
    setForm({ servicio: s, asignacion: vigente, id_vehiculo: vigente ? String(vigente.id_vehiculo) : '', id_conductor: vigente ? String(vigente.id_conductor) : '' });
    requestAnimationFrame(() => document.getElementById('form-asignacion')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };

  const guardar = async (e) => {
    e.preventDefault();
    if (!form.id_vehiculo || !form.id_conductor) { setErrores(['Elige el vehículo y el conductor']); return; }
    setEnviando(true);
    const { servicio, asignacion } = form;
    try {
      if (asignacion) {
        const cambios = {};
        if (Number(form.id_vehiculo) !== asignacion.id_vehiculo) cambios.id_vehiculo = Number(form.id_vehiculo);
        if (Number(form.id_conductor) !== asignacion.id_conductor) cambios.id_conductor = Number(form.id_conductor);
        if (!Object.keys(cambios).length) { setForm(null); setEnviando(false); return; }
        await api(`/api/asignaciones/${asignacion.id_asignacion}`, { method: 'PUT', body: cambios });
      } else {
        await api('/api/asignaciones', { method: 'POST', body: { id_servicio: servicio.id_servicio, id_vehiculo: Number(form.id_vehiculo), id_conductor: Number(form.id_conductor) } });
      }
      const v = vehiculos.find((x) => x.id_vehiculo === Number(form.id_vehiculo));
      setMensaje(`Servicio #${servicio.id_servicio}: asignado ${v?.placa || 'el vehículo'}${conEstados ? '. El conductor debe confirmarlo.' : ' con su conductor.'}`);
      setForm(null);
      onCambio();
    } catch (err) {
      setErrores([err.message]);
    } finally {
      setEnviando(false);
    }
  };

  // Sin la 004 (base sin estados) se conserva "Quitar"
  const quitar = async (s) => {
    const a = porServicio[s.id_servicio];
    if (!window.confirm(`¿Quitar la asignación del servicio #${s.id_servicio}? El servicio quedará sin vehículo ni conductor.`)) return;
    limpiar();
    try {
      await api(`/api/asignaciones/${a.id_asignacion}`, { method: 'DELETE' });
      setMensaje(`Servicio #${s.id_servicio}: asignación retirada.`);
      onCambio();
    } catch (err) {
      setError(err.message);
    }
  };

  // Acción de estado sobre una asignación (conductor o coordinador)
  const accionAsignacion = async (a, accion) => {
    const def = ACCIONES_ASIGNACION[accion];
    let motivo;
    if (def.motivo) {
      const pregunta = { rechazar: 'Motivo del rechazo:', novedad: 'Describe la novedad:', resolver_novedad: 'Cómo se atendió la novedad:', cancelar: 'Motivo de la cancelación:' }[accion];
      motivo = window.prompt(`${pregunta} (mínimo 5 caracteres)`);
      if (motivo === null) return;
    } else if (!window.confirm(`¿${TEXTO_ACCION[accion]} la asignación del servicio #${a.id_servicio}?`)) return;
    limpiar(); setProcesando(a.id_asignacion);
    try {
      const r = await api(`/api/asignaciones/${a.id_asignacion}/estado`, { method: 'PATCH', body: { accion, motivo } });
      setMensaje(`Servicio #${a.id_servicio}: asignación ${r.estado_asignacion.toLowerCase()}${r.estado_servicio ? ` · servicio ${r.estado_servicio.toLowerCase()}` : ''}.`);
      onCambio();
    } catch (err) {
      setError(err.message);
    } finally {
      setProcesando(null);
    }
  };

  // Cambio de estado del servicio (coordinador)
  const estadoServicio = async (s, estado) => {
    let motivo;
    if (estado === 'Cancelado') {
      motivo = window.prompt(`Motivo de la cancelación del servicio #${s.id_servicio} (mínimo 5 caracteres):`);
      if (motivo === null) return;
    } else if (!window.confirm(`¿Marcar el servicio #${s.id_servicio} como ${estado}?`)) return;
    limpiar(); setProcesando(`s${s.id_servicio}`);
    try {
      const r = await api(`/api/servicios/${s.id_servicio}/estado`, { method: 'PATCH', body: { estado, motivo } });
      setMensaje(`Servicio #${s.id_servicio}: ${r.estado_servicio}.${r.aviso ? ` ${r.aviso}.` : ''}`);
      onCambio();
    } catch (err) {
      setError(err.message);
    } finally {
      setProcesando(null);
    }
  };

  const abrirHistorial = async (a) => {
    limpiar(); setForm(null);
    try {
      setHistorial(await api(`/api/asignaciones/${a.id_asignacion}/historial`));
      requestAnimationFrame(() => document.getElementById('historial-asignacion')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    } catch (err) {
      setError(err.message);
    }
  };

  // Avisos sobre asignaciones existentes (p. ej. incidencias históricas): solo se informan
  const avisos = (s, a) => {
    if (!a) return null;
    const lista = [];
    if (a.capacidad_pasajeros !== null && s.cantidad_pasajeros !== null && a.capacidad_pasajeros < s.cantidad_pasajeros) lista.push('Excede la capacidad');
    if (!permisos.operar && (!propios.has(a.id_vehiculo) || !conductoresPropios.has(a.id_conductor))) lista.push('Recurso de otra empresa');
    return lista.length ? <small className="aviso-texto">⚠ {lista.join(' · ')}</small> : null;
  };

  const columnas = [
    { clave: 'servicio', titulo: 'Servicio', render: (s) => <><b>#{s.id_servicio} {s.origen_ruta} → {s.destino_ruta}</b><small>{s.nombre_servicio || 'Transporte'}</small></> },
    { clave: 'fecha', titulo: 'Fecha', render: (s) => <>{fecha(s.fecha_servicio)}<small>{hora(s.hora_servicio)}</small></> },
    { clave: 'pasajeros', titulo: 'Pasajeros', render: (s) => s.cantidad_pasajeros ?? '—' },
    { clave: 'estado', titulo: 'Servicio', render: (s) => insignia(normalizarEstadoServicio(s.estado_servicio)) },
    { clave: 'vehiculo', titulo: 'Vehículo', render: (s) => { const a = porServicio[s.id_servicio]; return a ? <><b>{a.placa}</b><small>{cantidad(a.capacidad_pasajeros, 'pasajero', 'pasajeros')}</small>{avisos(s, a)}</> : <span className="canal-badge">Sin asignar</span>; } },
    { clave: 'conductor', titulo: 'Conductor', render: (s) => { const a = porServicio[s.id_servicio]; return a ? <>{a.nombre_conductor}{conEstados && <small>{insignia(a.estado_asignacion)}</small>}{a.motivo_estado && <small>{a.motivo_estado}</small>}</> : '—'; } },
  ];

  const acciones = (x) => {
    const a = porServicio[x.id_servicio];
    const estadoSrv = normalizarEstadoServicio(x.estado_servicio);
    const botones = [];
    if (permisos.operar && a && conEstados) {
      for (const [acc, def] of Object.entries(ACCIONES_ASIGNACION)) {
        if (def.quien === 'conductor' && def.desde.includes(a.estado_asignacion)) {
          botones.push(<button key={acc} className={acc === 'rechazar' || acc === 'novedad' ? 'link-danger' : 'link-accion'} disabled={procesando === a.id_asignacion} onClick={() => accionAsignacion(a, acc)}>{TEXTO_ACCION[acc]}</button>);
        }
      }
    }
    if (permisos.asignaciones) {
      if (!activa(a) || !conEstados || a.estado_asignacion === 'Asignada' || a.estado_asignacion === 'Confirmada') {
        botones.push(<button key="asignar" className="link-accion" onClick={() => abrir(x)}>{activa(a) ? 'Cambiar' : 'Asignar'}</button>);
      }
      if (a && !conEstados) botones.push(<button key="quitar" className="link-danger" onClick={() => quitar(x)}>Quitar</button>);
      if (a && conEstados) {
        for (const acc of ['resolver_novedad', 'cancelar']) {
          if (ACCIONES_ASIGNACION[acc].desde.includes(a.estado_asignacion)) botones.push(<button key={acc} className={acc === 'cancelar' ? 'link-danger' : 'link-accion'} disabled={procesando === a.id_asignacion} onClick={() => accionAsignacion(a, acc)}>{TEXTO_ACCION[acc]}</button>);
        }
      }
    }
    if (permisos.servicios && conEstados) {
      const siguientes = TRANSICIONES_SERVICIO[estadoSrv] || [];
      const textos = { 'En curso': 'Iniciar servicio', Realizado: 'Marcar realizado', Cancelado: 'Cancelar servicio' };
      for (const est of siguientes) {
        botones.push(<button key={est} className={est === 'Cancelado' ? 'link-danger' : 'link-accion'} disabled={procesando === `s${x.id_servicio}`} onClick={() => estadoServicio(x, est)}>{textos[est]}</button>);
      }
    }
    if (a && conEstados) botones.push(<button key="historial" className="link-accion" onClick={() => abrirHistorial(a)}>Historial</button>);
    return botones.length ? <>{botones}</> : null;
  };

  const s = form?.servicio;
  const opcionesVehiculo = s ? vehiculos.filter((v) => v.estado_vehiculo === 'Activo' && v.disponibilidad !== 'No disponible' && (s.cantidad_pasajeros == null || v.capacidad_pasajeros >= s.cantidad_pasajeros)) : [];
  const opcionesConductor = s ? conductores.filter((c) => c.estado_conductor === 'Activo' && c.fecha_vencimiento_licencia && (!s.fecha_servicio || dia(c.fecha_vencimiento_licencia) >= dia(s.fecha_servicio))) : [];
  const hayAcciones = permisos.asignaciones || permisos.servicios || permisos.operar;

  return (
    <>
      <div className="flota-barra">
        <small>{permisos.operar
          ? 'Tus asignaciones: confírmalas o recházalas, inícialas, finalízalas y reporta novedades.'
          : `${cantidad(sinAsignar, 'servicio próximo', 'servicios próximos')} sin asignar · ventana mínima entre servicios: 2 horas`}</small>
        {permisos.servicios && !nuevoServicio && <button className="button button-small" onClick={() => { setForm(null); setNuevoServicio(true); }}>＋ Nuevo servicio</button>}
      </div>
      {mensaje && <div className="form-success" role="status">{mensaje}</div>}
      {error && <div className="form-alert" role="alert">{error}</div>}

      {nuevoServicio && <NuevoServicioForm onCreado={(texto) => { setNuevoServicio(false); setMensaje(texto); onCambio(); }} onCancelar={() => setNuevoServicio(false)} />}

      {form && (
        <PanelFormulario id="form-asignacion" titulo={`${form.asignacion ? 'Cambiar asignación' : 'Asignar'}: servicio #${s.id_servicio}`}
          descripcion={`${s.origen_ruta} → ${s.destino_ruta} · ${fecha(s.fecha_servicio)} ${hora(s.hora_servicio)} · ${s.cantidad_pasajeros == null ? '? pasajeros' : cantidad(s.cantidad_pasajeros, 'pasajero', 'pasajeros')}`}
          errores={errores} onSubmit={guardar} onCerrar={() => setForm(null)} enviando={enviando} textoBoton={form.asignacion ? 'Guardar cambio' : 'Asignar'}
          nota={`Solo se listan vehículos activos con capacidad suficiente y conductores activos con licencia vigente.${conEstados ? ' Si cambias el conductor, el nuevo debe confirmar.' : ''}`}>
          <div className="form-row">
            <Campo etiqueta={`Vehículo (${opcionesVehiculo.length} aptos)`}>
              <select value={form.id_vehiculo} onChange={(e) => setForm({ ...form, id_vehiculo: e.target.value })}>
                <option value="">Selecciona…</option>
                {opcionesVehiculo.map((v) => { const o = ocupado(s, 'id_vehiculo', v.id_vehiculo); return <option key={v.id_vehiculo} value={v.id_vehiculo} disabled={Boolean(o)}>{v.placa} · {cantidad(v.capacidad_pasajeros, 'pasajero', 'pasajeros')}{o ? ` — ocupado ${hora(o.hora_servicio)}` : ''}</option>; })}
              </select>
            </Campo>
            <Campo etiqueta={`Conductor (${opcionesConductor.length} aptos)`}>
              <select value={form.id_conductor} onChange={(e) => setForm({ ...form, id_conductor: e.target.value })}>
                <option value="">Selecciona…</option>
                {opcionesConductor.map((c) => { const o = ocupado(s, 'id_conductor', c.id_conductor); return <option key={c.id_conductor} value={c.id_conductor} disabled={Boolean(o)}>{c.nombres} {c.apellidos}{o ? ` — ocupado ${hora(o.hora_servicio)}` : ''}</option>; })}
              </select>
            </Campo>
          </div>
        </PanelFormulario>
      )}

      {historial && (
        <section className="panel-card" id="historial-asignacion">
          <div className="panel-card-heading">
            <div>
              <h2>Historial de la asignación #{historial.asignacion.id_asignacion}</h2>
              <p>Servicio #{historial.asignacion.id_servicio} · {historial.asignacion.origen_ruta} → {historial.asignacion.destino_ruta} · {historial.asignacion.placa} · {historial.asignacion.nombre_conductor}</p>
            </div>
            <button type="button" className="link-danger" onClick={() => setHistorial(null)}>Cerrar</button>
          </div>
          {historial.novedades.length > 0 && (
            <>
              <h3 className="horarios-subtitulo">Novedades <small>{historial.novedades.length}</small></h3>
              <ul className="lista-historial">
                {historial.novedades.map((n) => (
                  <li key={n.id_novedad}><b>{fechaHora(n.fecha)}</b> · {n.reportada_por || 'Conductor'}: {n.descripcion}
                    <small>{n.atendida_en ? `Atendida por ${n.atendida_por_nombre || 'coordinación'}: ${n.respuesta}` : 'Sin atender'}</small></li>
                ))}
              </ul>
            </>
          )}
          <h3 className="horarios-subtitulo">Cambios <small>{historial.eventos.length}</small></h3>
          <ul className="lista-historial">
            {historial.eventos.map((ev) => (
              <li key={ev.id_evento}><b>{fechaHora(ev.fecha)}</b> · {ev.usuario || 'Sistema'} · {TEXTO_ACCION[ev.accion] || ev.accion.replace('_', ' ')}
                {ev.valor_nuevo?.estado_asignacion && ` → ${ev.valor_nuevo.estado_asignacion}`}{ev.motivo && <small>{ev.motivo}</small>}</li>
            ))}
          </ul>
        </section>
      )}

      <h3 className="horarios-subtitulo">Próximos servicios <small>{proximos.length}</small></h3>
      <TablaDatos
        columnas={columnas}
        filas={proximos}
        claveFila="id_servicio"
        vacio={{ titulo: permisos.operar ? 'No tienes servicios próximos asignados' : 'No hay servicios próximos', texto: permisos.servicios ? 'Registra uno con "Nuevo servicio".' : '' }}
        acciones={hayAcciones ? acciones : undefined}
      />

      {pasados.length > 0 && (
        <>
          <button type="button" className="link-accion horarios-toggle" onClick={() => setVerHistorial(!verHistorial)}>
            {verHistorial ? '▾' : '▸'} Historial ({pasados.length}): realizados, cancelados o pasados — solo consulta
          </button>
          {verHistorial && <TablaDatos columnas={columnas} filas={pasados} claveFila="id_servicio" claseFila={() => 'fila-inactiva'}
            acciones={conEstados ? (x) => (porServicio[x.id_servicio] ? <button className="link-accion" onClick={() => abrirHistorial(porServicio[x.id_servicio])}>Historial</button> : null) : undefined} />}
        </>
      )}
    </>
  );
}
