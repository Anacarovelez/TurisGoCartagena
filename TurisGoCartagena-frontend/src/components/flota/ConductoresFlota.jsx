import { useState } from 'react';
import TablaDatos from '../ui/TablaDatos';
import PanelFormulario from '../ui/PanelFormulario';
import Campo from '../ui/Campo';
import { api } from '../../services/api';
import { cantidad, diasHasta, fecha } from '../../utils/formato';

const CAMPOS = ['nombres', 'apellidos', 'tipo_documento', 'numero_documento', 'telefono', 'numero_licencia', 'categoria_licencia', 'fecha_vencimiento_licencia', 'estado_conductor'];
const VACIO = { nombres: '', apellidos: '', tipo_documento: 'CC', numero_documento: '', telefono: '', numero_licencia: '', categoria_licencia: '', fecha_vencimiento_licencia: '', estado_conductor: 'Activo' };

// Fila del backend -> valores del formulario (la fecha llega en ISO)
const aValores = (c) => Object.fromEntries(CAMPOS.map((k) => [k, c[k] == null ? '' : k === 'fecha_vencimiento_licencia' ? String(c[k]).slice(0, 10) : String(c[k])]));

function Licencia({ conductor }) {
  if (!conductor.fecha_vencimiento_licencia) return <small className="aviso-texto">Sin fecha de vencimiento</small>;
  const dias = diasHasta(conductor.fecha_vencimiento_licencia);
  return (
    <>
      {conductor.numero_licencia || '—'}{conductor.categoria_licencia ? ` · ${conductor.categoria_licencia}` : ''}
      <small className={dias < 0 ? 'aviso-texto' : dias <= 30 ? 'aviso-suave' : ''}>
        {dias < 0 ? `Vencida (${fecha(conductor.fecha_vencimiento_licencia)})` : dias <= 30 ? `Vence en ${dias} día${dias === 1 ? '' : 's'}` : `Vence ${fecha(conductor.fecha_vencimiento_licencia)}`}
      </small>
    </>
  );
}

// Conductores de la agencia: registrar, editar, activar y desactivar (no se eliminan desde aquí).
export default function ConductoresFlota({ conductores, puedeGestionar, onCambio }) {
  const [form, setForm] = useState(null);
  const [errores, setErrores] = useState([]);
  const [enviando, setEnviando] = useState(false);
  const [mensaje, setMensaje] = useState('');
  const [error, setError] = useState('');
  const [procesando, setProcesando] = useState(null);

  const abrir = (c) => { setErrores([]); setMensaje(''); setError(''); setForm(c ? { id: c.id_conductor, valores: aValores(c) } : { valores: VACIO }); };
  const cambiar = (campo) => (e) => setForm({ ...form, valores: { ...form.valores, [campo]: e.target.value } });

  const guardar = async (e) => {
    e.preventDefault();
    const v = form.valores;
    const locales = [];
    if (!v.nombres.trim() || !v.apellidos.trim()) locales.push('Escribe los nombres y apellidos');
    if (!v.fecha_vencimiento_licencia) locales.push('Indica el vencimiento de la licencia (se exige para asignarlo a servicios)');
    if (locales.length) { setErrores(locales); return; }
    setEnviando(true);
    try {
      await api(form.id ? `/api/conductores/${form.id}` : '/api/conductores', { method: form.id ? 'PUT' : 'POST', body: v });
      setMensaje(`${v.nombres} ${v.apellidos}: ${form.id ? 'datos actualizados' : 'conductor registrado'}.`);
      setForm(null);
      onCambio();
    } catch (err) {
      setErrores(err.datos?.errores?.length ? err.datos.errores : [err.message]);
    } finally {
      setEnviando(false);
    }
  };

  const cambiarEstado = async (c) => {
    const nuevo = c.estado_conductor === 'Activo' ? 'Inactivo' : 'Activo';
    if (nuevo === 'Inactivo' && !window.confirm(`¿Desactivar a ${c.nombres} ${c.apellidos}?\n\nNo se podrá asignar a servicios nuevos. Su historial se conserva.`)) return;
    setProcesando(c.id_conductor); setMensaje(''); setError('');
    try {
      await api(`/api/conductores/${c.id_conductor}`, { method: 'PUT', body: { ...aValores(c), estado_conductor: nuevo } });
      setMensaje(`${c.nombres} ${c.apellidos}: ${nuevo === 'Activo' ? 'activado' : 'desactivado'}.`);
      onCambio();
    } catch (err) {
      setError(err.message);
    } finally {
      setProcesando(null);
    }
  };

  const columnas = [
    { clave: 'nombre', titulo: 'Conductor', render: (c) => <><b>{c.nombres} {c.apellidos}</b><small>{c.numero_documento ? `${c.tipo_documento || ''} ${c.numero_documento}`.trim() : 'Sin documento'}</small></> },
    { clave: 'telefono', titulo: 'Teléfono', render: (c) => c.telefono || '—' },
    { clave: 'licencia', titulo: 'Licencia', render: (c) => <Licencia conductor={c} /> },
    { clave: 'estado_conductor', titulo: 'Estado', render: (c) => <><span className={`status-badge status-${c.estado_conductor === 'Activo' ? 'confirmada' : 'cancelada'}`}>{c.estado_conductor || '—'}</span>{c.id_empleado && <small>{c.estado_acceso ? `Acceso al sistema ${c.estado_acceso === 'Activo' ? 'habilitado' : 'bloqueado'}` : 'En Equipo, sin acceso'}</small>}</> },
    { clave: 'servicios_pendientes', titulo: 'Servicios pendientes', render: (c) => (c.servicios_pendientes ? <b>{c.servicios_pendientes}</b> : '0') },
  ];

  return (
    <>
      <div className="flota-barra">
        <small>{cantidad(conductores.filter((c) => c.estado_conductor === 'Activo').length, 'activo', 'activos')} de {conductores.length}</small>
        {puedeGestionar && !form && <button className="button button-small" onClick={() => abrir(null)}>＋ Nuevo conductor</button>}
      </div>
      {mensaje && <div className="form-success" role="status">{mensaje}</div>}
      {error && <div className="form-alert" role="alert">{error}</div>}

      {form && (
        <PanelFormulario titulo={form.id ? `Editar: ${form.valores.nombres} ${form.valores.apellidos}` : 'Nuevo conductor'} descripcion="Se registra en tu agencia."
          errores={errores} onSubmit={guardar} onCerrar={() => setForm(null)} enviando={enviando} textoBoton={form.id ? 'Guardar cambios' : 'Registrar conductor'}
          nota="Con servicios pendientes no se puede desactivar ni acortar su licencia.">
          <div className="form-row">
            <Campo etiqueta="Nombres"><input value={form.valores.nombres} onChange={cambiar('nombres')} maxLength={100} /></Campo>
            <Campo etiqueta="Apellidos"><input value={form.valores.apellidos} onChange={cambiar('apellidos')} maxLength={100} /></Campo>
          </div>
          <div className="form-row">
            <Campo etiqueta="Tipo doc." ancho="corto"><select value={form.valores.tipo_documento} onChange={cambiar('tipo_documento')}>{['CC', 'CE', 'Pasaporte'].map((t) => <option key={t}>{t}</option>)}</select></Campo>
            <Campo etiqueta="Documento" opcional><input value={form.valores.numero_documento} onChange={cambiar('numero_documento')} maxLength={50} /></Campo>
            <Campo etiqueta="Teléfono" opcional><input type="tel" value={form.valores.telefono} onChange={cambiar('telefono')} maxLength={20} /></Campo>
          </div>
          <div className="form-row">
            <Campo etiqueta="N.º de licencia" opcional><input value={form.valores.numero_licencia} onChange={cambiar('numero_licencia')} maxLength={50} /></Campo>
            <Campo etiqueta="Categoría" opcional ancho="corto"><input value={form.valores.categoria_licencia} onChange={cambiar('categoria_licencia')} maxLength={10} placeholder="C1" /></Campo>
            <Campo etiqueta="Vence" ancho="medio"><input type="date" value={form.valores.fecha_vencimiento_licencia} onChange={cambiar('fecha_vencimiento_licencia')} /></Campo>
            <Campo etiqueta="Estado" ancho="corto"><select value={form.valores.estado_conductor} onChange={cambiar('estado_conductor')}><option>Activo</option><option>Inactivo</option></select></Campo>
          </div>
        </PanelFormulario>
      )}

      <TablaDatos
        columnas={columnas}
        filas={conductores}
        claveFila="id_conductor"
        claseFila={(c) => (c.estado_conductor === 'Activo' ? '' : 'fila-inactiva')}
        vacio={{ titulo: 'Aún no hay conductores', texto: puedeGestionar ? 'Registra el primero con "Nuevo conductor".' : '' }}
        acciones={puedeGestionar ? (c) => (
          <>
            <button className="link-accion" onClick={() => abrir(c)}>Editar</button>
            <button className={c.estado_conductor === 'Activo' ? 'link-danger' : 'link-accion'} disabled={procesando === c.id_conductor} onClick={() => cambiarEstado(c)}>
              {c.estado_conductor === 'Activo' ? 'Desactivar' : 'Activar'}
            </button>
          </>
        ) : undefined}
      />
    </>
  );
}
