import { useState } from 'react';
import TablaDatos from '../ui/TablaDatos';
import PanelFormulario from '../ui/PanelFormulario';
import Campo from '../ui/Campo';
import { api } from '../../services/api';
import { cantidad } from '../../utils/formato';

const ESTADOS = ['Activo', 'Inactivo', 'En mantenimiento'];
const VACIO = { placa: '', tipo_vehiculo: '', marca: '', modelo: '', capacidad_pasajeros: '', color: '', anio: '', estado_vehiculo: 'Activo', disponibilidad: 'Disponible' };
const claseEstado = (e) => (e === 'Activo' ? 'status-confirmada' : e === 'En mantenimiento' ? 'status-pendiente' : 'status-cancelada');

function validar(f) {
  const errores = [];
  if (!/^[A-Za-z0-9-]{3,20}$/.test(f.placa.trim())) errores.push('La placa debe tener de 3 a 20 letras, números o guiones');
  const cap = Number(f.capacidad_pasajeros);
  if (!Number.isInteger(cap) || cap < 1 || cap > 100) errores.push('La capacidad debe ser un entero entre 1 y 100');
  if (f.anio !== '' && (!Number.isInteger(Number(f.anio)) || Number(f.anio) < 1950)) errores.push('El año no es válido');
  return errores;
}

// Vehículos de la agencia: registrar, editar y cambiar su estado (nunca se eliminan desde aquí).
export default function VehiculosFlota({ vehiculos, puedeGestionar, onCambio }) {
  const [form, setForm] = useState(null);       // null | { id?, valores }
  const [errores, setErrores] = useState([]);
  const [enviando, setEnviando] = useState(false);
  const [mensaje, setMensaje] = useState('');
  const [error, setError] = useState('');
  const [procesando, setProcesando] = useState(null);

  const abrir = (v) => {
    setErrores([]); setMensaje(''); setError('');
    setForm(v ? { id: v.id_vehiculo, valores: Object.fromEntries(Object.keys(VACIO).map((k) => [k, v[k] == null ? '' : String(v[k])])) } : { valores: VACIO });
  };
  const cambiar = (campo) => (e) => setForm({ ...form, valores: { ...form.valores, [campo]: e.target.value } });

  const guardar = async (e) => {
    e.preventDefault();
    const locales = validar(form.valores);
    if (locales.length) { setErrores(locales); return; }
    setEnviando(true);
    const cuerpo = { ...form.valores, capacidad_pasajeros: Number(form.valores.capacidad_pasajeros), anio: form.valores.anio === '' ? null : Number(form.valores.anio) };
    try {
      await api(form.id ? `/api/vehiculos/${form.id}` : '/api/vehiculos', { method: form.id ? 'PUT' : 'POST', body: cuerpo });
      setMensaje(form.id ? `Vehículo ${cuerpo.placa.toUpperCase()} actualizado.` : `Vehículo ${cuerpo.placa.toUpperCase()} registrado.`);
      setForm(null);
      onCambio();
    } catch (err) {
      setErrores(err.datos?.errores?.length ? err.datos.errores : [err.message]);
    } finally {
      setEnviando(false);
    }
  };

  const cambiarEstado = async (v, estado) => {
    if (estado !== 'Activo' && !window.confirm(`¿Cambiar ${v.placa} a "${estado}"?\n\nNo se podrá asignar a servicios nuevos. Su historial se conserva.`)) return;
    setProcesando(v.id_vehiculo); setMensaje(''); setError('');
    try {
      await api(`/api/vehiculos/${v.id_vehiculo}`, { method: 'PUT', body: { estado_vehiculo: estado } });
      setMensaje(`${v.placa}: ${estado}.`);
      onCambio();
    } catch (err) {
      setError(err.message);
    } finally {
      setProcesando(null);
    }
  };

  const columnas = [
    { clave: 'placa', titulo: 'Vehículo', render: (v) => <><b>{v.placa}</b><small>{[v.tipo_vehiculo, v.marca, v.modelo, v.anio].filter(Boolean).join(' · ') || '—'}</small></> },
    { clave: 'capacidad_pasajeros', titulo: 'Capacidad', render: (v) => (v.capacidad_pasajeros == null ? '—' : cantidad(v.capacidad_pasajeros, 'pasajero', 'pasajeros')) },
    { clave: 'estado_vehiculo', titulo: 'Estado', render: (v) => <span className={`status-badge ${claseEstado(v.estado_vehiculo)}`}>{v.estado_vehiculo || '—'}</span> },
    { clave: 'disponibilidad', titulo: 'Disponibilidad', render: (v) => v.disponibilidad || '—' },
    { clave: 'servicios_pendientes', titulo: 'Servicios pendientes', render: (v) => (v.servicios_pendientes ? <b>{v.servicios_pendientes}</b> : '0') },
  ];

  return (
    <>
      <div className="flota-barra">
        <small>{cantidad(vehiculos.filter((v) => v.estado_vehiculo === 'Activo').length, 'activo', 'activos')} de {vehiculos.length}</small>
        {puedeGestionar && !form && <button className="button button-small" onClick={() => abrir(null)}>＋ Nuevo vehículo</button>}
      </div>
      {mensaje && <div className="form-success" role="status">{mensaje}</div>}
      {error && <div className="form-alert" role="alert">{error}</div>}

      {form && (
        <PanelFormulario titulo={form.id ? `Editar ${form.valores.placa}` : 'Nuevo vehículo'} descripcion="Se registra en tu agencia. La placa no se puede repetir."
          errores={errores} onSubmit={guardar} onCerrar={() => setForm(null)} enviando={enviando} textoBoton={form.id ? 'Guardar cambios' : 'Registrar vehículo'}
          nota="Con servicios pendientes no se puede retirar de operación ni bajar su capacidad.">
          <div className="form-row">
            <Campo etiqueta="Placa" ancho="medio"><input value={form.valores.placa} onChange={cambiar('placa')} maxLength={20} placeholder="ABC-123" /></Campo>
            <Campo etiqueta="Tipo" opcional><input value={form.valores.tipo_vehiculo} onChange={cambiar('tipo_vehiculo')} maxLength={50} placeholder="Van, buseta, bus…" /></Campo>
            <Campo etiqueta="Capacidad" ancho="corto"><input type="number" min="1" max="100" value={form.valores.capacidad_pasajeros} onChange={cambiar('capacidad_pasajeros')} /></Campo>
          </div>
          <div className="form-row">
            <Campo etiqueta="Marca" opcional><input value={form.valores.marca} onChange={cambiar('marca')} maxLength={50} /></Campo>
            <Campo etiqueta="Modelo" opcional><input value={form.valores.modelo} onChange={cambiar('modelo')} maxLength={50} /></Campo>
            <Campo etiqueta="Año" opcional ancho="corto"><input type="number" min="1950" value={form.valores.anio} onChange={cambiar('anio')} /></Campo>
            <Campo etiqueta="Color" opcional ancho="corto"><input value={form.valores.color} onChange={cambiar('color')} maxLength={30} /></Campo>
          </div>
          <div className="form-row">
            <Campo etiqueta="Estado" ancho="medio"><select value={form.valores.estado_vehiculo} onChange={cambiar('estado_vehiculo')}>{ESTADOS.map((x) => <option key={x}>{x}</option>)}</select></Campo>
            <Campo etiqueta="Disponibilidad" ancho="medio"><select value={form.valores.disponibilidad} onChange={cambiar('disponibilidad')}><option>Disponible</option><option>No disponible</option></select></Campo>
          </div>
        </PanelFormulario>
      )}

      <TablaDatos
        columnas={columnas}
        filas={vehiculos}
        claveFila="id_vehiculo"
        claseFila={(v) => (v.estado_vehiculo === 'Activo' ? '' : 'fila-inactiva')}
        vacio={{ titulo: 'Aún no hay vehículos', texto: puedeGestionar ? 'Registra el primero con "Nuevo vehículo".' : '' }}
        acciones={puedeGestionar ? (v) => (
          <>
            <button className="link-accion" onClick={() => abrir(v)}>Editar</button>
            {v.estado_vehiculo === 'Activo' ? (
              <>
                <button className="link-accion" disabled={procesando === v.id_vehiculo} onClick={() => cambiarEstado(v, 'En mantenimiento')}>Mantenimiento</button>
                <button className="link-danger" disabled={procesando === v.id_vehiculo} onClick={() => cambiarEstado(v, 'Inactivo')}>Desactivar</button>
              </>
            ) : <button className="link-accion" disabled={procesando === v.id_vehiculo} onClick={() => cambiarEstado(v, 'Activo')}>Activar</button>}
          </>
        ) : undefined}
      />
    </>
  );
}
