import { useMemo, useState } from 'react';
import { api } from '../services/api';
// "cantidad" ya es el estado de personas de este formulario: la función se importa con otro nombre
import { cantidad as conNumero, dinero, fecha, hora } from '../utils/formato';

const CANALES = ['WhatsApp', 'Llamada', 'Venta directa', 'Otro'];
const CLIENTE_VACIO = { nombres: '', apellidos: '', tipo_documento: 'CC', numero_documento: '', telefono: '', email: '' };
const hoy = () => new Date().toISOString().slice(0, 10);

// Reserva interna de la empresa (WhatsApp, llamada, venta directa).
// Usa el mismo endpoint y la misma lógica de cupos que el Marketplace.
export default function NuevaReservaForm({ experiencias, disponibilidades, clientes, onCreada, onCancelar }) {
  const [idExperiencia, setIdExperiencia] = useState('');
  const [idDisponibilidad, setIdDisponibilidad] = useState('');
  const [cantidad, setCantidad] = useState(1);
  const [modoCliente, setModoCliente] = useState(clientes.length ? 'existente' : 'nuevo');
  const [busqueda, setBusqueda] = useState('');
  const [idCliente, setIdCliente] = useState('');
  const [nuevo, setNuevo] = useState(CLIENTE_VACIO);
  const [canal, setCanal] = useState('WhatsApp');
  const [observaciones, setObservaciones] = useState('');
  const [errores, setErrores] = useState([]);
  const [sugerido, setSugerido] = useState(null);
  const [enviando, setEnviando] = useState(false);

  const experiencia = experiencias.find((e) => e.id_experiencia === Number(idExperiencia));

  // Solo horarios activos, futuros y con cupo
  const horarios = useMemo(() => disponibilidades.filter((d) =>
    d.id_experiencia === Number(idExperiencia) &&
    d.estado_disponibilidad === 'Activa' &&
    Number(d.cupos_disponibles) > 0 &&
    String(d.fecha).slice(0, 10) >= hoy()
  ), [disponibilidades, idExperiencia]);

  const horario = horarios.find((d) => d.id_disponibilidad === Number(idDisponibilidad));
  const maxPersonas = horario ? Number(horario.cupos_disponibles) : 1;
  const total = experiencia ? Number(experiencia.precio_por_persona) * Number(cantidad || 0) : 0;

  const clientesFiltrados = useMemo(() => {
    const t = busqueda.trim().toLowerCase();
    return clientes.filter((c) => !t || `${c.nombres} ${c.apellidos} ${c.numero_documento || ''} ${c.email || ''} ${c.telefono || ''}`
      .toLowerCase().includes(t)).slice(0, 50);
  }, [clientes, busqueda]);

  const cambiarNuevo = (campo) => (e) => setNuevo({ ...nuevo, [campo]: e.target.value });

  const enviar = async (e) => {
    e.preventDefault();
    const locales = [];
    if (!horario) locales.push('Elige la experiencia y un horario con cupos');
    if (!Number.isInteger(Number(cantidad)) || cantidad < 1 || cantidad > maxPersonas) locales.push(`La cantidad de personas debe estar entre 1 y ${maxPersonas}`);
    if (modoCliente === 'existente' && !idCliente) locales.push('Selecciona el cliente');
    if (modoCliente === 'nuevo' && (!nuevo.nombres.trim() || !nuevo.apellidos.trim())) locales.push('Escribe los nombres y apellidos del cliente');
    if (locales.length) { setErrores(locales); return; }

    setErrores([]);
    setSugerido(null);
    setEnviando(true);
    try {
      const cuerpo = {
        id_disponibilidad: horario.id_disponibilidad,
        cantidad_personas: Number(cantidad),
        canal,
        observaciones: observaciones.trim() || undefined,
        ...(modoCliente === 'existente'
          ? { id_cliente: Number(idCliente) }
          : { cliente_nuevo: Object.fromEntries(Object.entries(nuevo).filter(([, v]) => String(v).trim()).map(([k, v]) => [k, String(v).trim()])) }),
      };
      const creada = await api('/api/reservas', { method: 'POST', body: cuerpo });
      onCreada(creada);
    } catch (err) {
      setErrores(err.datos?.errores?.length ? err.datos.errores : [err.message]);
      if (err.datos?.id_cliente_existente) setSugerido(err.datos.id_cliente_existente);
      setEnviando(false);
    }
  };

  const usarSugerido = () => {
    setModoCliente('existente');
    setIdCliente(String(sugerido));
    setBusqueda('');
    setSugerido(null);
    setErrores([]);
  };

  return (
    <form className="panel-card" onSubmit={enviar} noValidate>
      <div className="panel-card-heading">
        <div>
          <h2>Nueva reserva interna</h2>
          <p>Para ventas por WhatsApp, llamada o en persona. Comparte los cupos con el Marketplace.</p>
        </div>
        <button type="button" className="link-danger" onClick={onCancelar}>Cerrar</button>
      </div>

      {errores.length > 0 && (
        <div className="form-alert" role="alert">
          {errores.length === 1 ? errores[0] : <ul>{errores.map((x) => <li key={x}>{x}</li>)}</ul>}
          {sugerido && <div><button type="button" className="link-accion" onClick={usarSugerido}>Usar el cliente existente</button></div>}
        </div>
      )}

      <div className="form-row">
        <label className="form-field">
          <span>Experiencia</span>
          <select value={idExperiencia} onChange={(e) => { setIdExperiencia(e.target.value); setIdDisponibilidad(''); setCantidad(1); }}>
            <option value="">Selecciona…</option>
            {experiencias.map((x) => <option key={x.id_experiencia} value={x.id_experiencia}>{x.nombre_experiencia} · {dinero(x.precio_por_persona)}</option>)}
          </select>
        </label>
        <label className="form-field">
          <span>Horario</span>
          <select value={idDisponibilidad} onChange={(e) => { setIdDisponibilidad(e.target.value); setCantidad(1); }} disabled={!idExperiencia}>
            <option value="">{idExperiencia && horarios.length === 0 ? 'Sin horarios con cupo' : 'Selecciona…'}</option>
            {horarios.map((d) => <option key={d.id_disponibilidad} value={d.id_disponibilidad}>{fecha(d.fecha)} · {hora(d.hora_inicio)} — {conNumero(d.cupos_disponibles, 'cupo', 'cupos')}</option>)}
          </select>
        </label>
        <label className="form-field form-field-corto">
          <span>Personas</span>
          <input type="number" min="1" max={maxPersonas} value={cantidad} onChange={(e) => setCantidad(e.target.value === '' ? '' : Number(e.target.value))} disabled={!horario} />
        </label>
      </div>

      <div className="form-field">
        <span>Cliente</span>
        <div className="segmentado">
          <button type="button" className={modoCliente === 'existente' ? 'activo' : ''} onClick={() => setModoCliente('existente')} disabled={!clientes.length}>De mi cartera</button>
          <button type="button" className={modoCliente === 'nuevo' ? 'activo' : ''} onClick={() => setModoCliente('nuevo')}>Cliente nuevo</button>
        </div>
      </div>

      {modoCliente === 'existente' ? (
        <div className="form-row">
          <label className="form-field">
            <span>Buscar</span>
            <input placeholder="Nombre, documento, correo o teléfono" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
          </label>
          <label className="form-field">
            <span>Seleccionar ({clientesFiltrados.length})</span>
            <select value={idCliente} onChange={(e) => setIdCliente(e.target.value)}>
              <option value="">Selecciona…</option>
              {clientesFiltrados.map((c) => <option key={c.id_cliente} value={c.id_cliente}>{c.nombres} {c.apellidos}{c.numero_documento ? ` · ${c.numero_documento}` : ''}</option>)}
            </select>
          </label>
        </div>
      ) : (
        <>
          <div className="form-row">
            <label className="form-field"><span>Nombres</span><input value={nuevo.nombres} onChange={cambiarNuevo('nombres')} maxLength={100} /></label>
            <label className="form-field"><span>Apellidos</span><input value={nuevo.apellidos} onChange={cambiarNuevo('apellidos')} maxLength={100} /></label>
          </div>
          <div className="form-row">
            <label className="form-field form-field-corto">
              <span>Tipo doc.</span>
              <select value={nuevo.tipo_documento} onChange={cambiarNuevo('tipo_documento')}>
                {['CC', 'CE', 'Pasaporte', 'TI', 'NIT'].map((t) => <option key={t}>{t}</option>)}
              </select>
            </label>
            <label className="form-field"><span>Número de documento <small>(opcional)</small></span><input value={nuevo.numero_documento} onChange={cambiarNuevo('numero_documento')} maxLength={50} /></label>
            <label className="form-field"><span>Teléfono <small>(opcional)</small></span><input type="tel" value={nuevo.telefono} onChange={cambiarNuevo('telefono')} maxLength={30} /></label>
            <label className="form-field"><span>Correo <small>(opcional)</small></span><input type="email" value={nuevo.email} onChange={cambiarNuevo('email')} maxLength={100} /></label>
          </div>
        </>
      )}

      <div className="form-row">
        <label className="form-field form-field-corto">
          <span>Canal</span>
          <select value={canal} onChange={(e) => setCanal(e.target.value)}>
            {CANALES.map((c) => <option key={c}>{c}</option>)}
          </select>
        </label>
        <label className="form-field">
          <span>Observaciones <small>(opcional)</small></span>
          <input value={observaciones} onChange={(e) => setObservaciones(e.target.value)} maxLength={2000} placeholder="Ej. recoger en el hotel, pidió factura…" />
        </label>
      </div>

      <div className="panel-card-footer">
        <div className="total-preview">
          <small>Total</small>
          <strong>{dinero(total)}</strong>
          {experiencia && <small>{cantidad || 0} × {dinero(experiencia.precio_por_persona)}</small>}
        </div>
        <button className="button" disabled={enviando}>{enviando ? 'Registrando…' : 'Registrar reserva'} <span>→</span></button>
      </div>
    </form>
  );
}
