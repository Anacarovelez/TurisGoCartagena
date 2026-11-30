import { useState } from 'react';
import TablaDatos from '../ui/TablaDatos';
import PanelFormulario from '../ui/PanelFormulario';
import Campo from '../ui/Campo';
import { api } from '../../services/api';
import { errorPassword } from '../../utils/permisos';
import { cantidad } from '../../utils/formato';

// rnt_numero y rnt_vigente_hasta existen con la migración 004 (dato declarado por la empresa, no verificado)
const CAMPOS = ['nombre_agencia', 'nit', 'telefono', 'email', 'direccion', 'contacto_principal', 'estado_agencia', 'rnt_numero', 'rnt_vigente_hasta'];
const VACIA = { nombre_agencia: '', nit: '', telefono: '', email: '', direccion: '', contacto_principal: '', estado_agencia: 'Activa', rnt_numero: '', rnt_vigente_hasta: '' };
const aValores = (a) => Object.fromEntries(CAMPOS.map((k) => [k, a[k] == null ? '' : (k === 'rnt_vigente_hasta' ? String(a[k]).slice(0, 10) : String(a[k]))]));
const limpio = (v) => Object.fromEntries(Object.entries(v).map(([k, x]) => [k, typeof x === 'string' ? (x.trim() || null) : x]));

// Empresas de la plataforma (solo administrador de TurisGo): crear, editar, activar/desactivar
// y crear la cuenta administradora de cada una. Las empresas no se eliminan desde aquí.
export default function EmpresasAdmin({ agencias, onCambio }) {
  const [form, setForm] = useState(null);          // { id?, valores }
  const [cuentaPara, setCuentaPara] = useState(null);
  const [cuenta, setCuenta] = useState({ nombre: '', email: '', password: '' });
  const [errores, setErrores] = useState([]);
  const [enviando, setEnviando] = useState(false);
  const [mensaje, setMensaje] = useState('');
  const [error, setError] = useState('');
  const [busqueda, setBusqueda] = useState('');
  const conRnt = agencias.some((a) => 'rnt_numero' in a);

  const limpiar = () => { setErrores([]); setMensaje(''); setError(''); };
  const abrir = (a) => { limpiar(); setCuentaPara(null); setForm(a ? { id: a.id_agencia, valores: aValores(a) } : { valores: VACIA }); };
  const cambiar = (campo) => (e) => setForm({ ...form, valores: { ...form.valores, [campo]: e.target.value } });

  const guardar = async (e) => {
    e.preventDefault();
    const v = form.valores;
    const locales = [];
    if (!v.nombre_agencia.trim()) locales.push('Escribe el nombre de la empresa');
    if (v.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email.trim())) locales.push('El correo no es válido');
    if (locales.length) { setErrores(locales); return; }
    setEnviando(true);
    try {
      await api(form.id ? `/api/agencias/${form.id}` : '/api/agencias', { method: form.id ? 'PUT' : 'POST', body: limpio(v) });
      setMensaje(form.id ? `${v.nombre_agencia}: datos actualizados.` : `Empresa "${v.nombre_agencia}" creada. Créale su cuenta administradora.`);
      setForm(null);
      onCambio();
    } catch (err) {
      setErrores([err.message]);
    } finally {
      setEnviando(false);
    }
  };

  const cambiarEstado = async (a) => {
    const nuevo = a.estado_agencia === 'Activa' ? 'Inactiva' : 'Activa';
    const cuentasTexto = a.cuentas_activas === 0 ? 'No tiene cuentas activas;' : a.cuentas_activas === 1 ? 'Su cuenta activa no podrá iniciar sesión y' : `Sus ${a.cuentas_activas} cuentas activas no podrán iniciar sesión y`;
    if (nuevo === 'Inactiva' && !window.confirm(`¿Desactivar "${a.nombre_agencia}"?\n\n${cuentasTexto} su catálogo dejará de venderse en el Marketplace. Sus datos, reservas y pagos se conservan.`)) return;
    limpiar();
    try {
      await api(`/api/agencias/${a.id_agencia}`, { method: 'PUT', body: limpio({ ...aValores(a), estado_agencia: nuevo }) });
      setMensaje(`${a.nombre_agencia} ahora está ${nuevo.toLowerCase()}.`);
      onCambio();
    } catch (err) {
      setError(err.message);
    }
  };

  const crearCuenta = async (e) => {
    e.preventDefault();
    const locales = [];
    if (!cuenta.nombre.trim()) locales.push('Escribe el nombre de la persona');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cuenta.email.trim())) locales.push('Escribe un correo válido');
    const p = errorPassword(cuenta.password);
    if (p) locales.push(p);
    if (locales.length) { setErrores(locales); return; }
    setEnviando(true);
    try {
      await api('/api/usuarios', { method: 'POST', body: { nombre: cuenta.nombre.trim(), email: cuenta.email.trim(), password: cuenta.password, rol: 'empresa', rol_empresa: 'administrador', id_agencia: cuentaPara.id_agencia } });
      setMensaje(`Cuenta administradora creada para ${cuentaPara.nombre_agencia}: ${cuenta.email.trim()}.`);
      setCuentaPara(null);
      onCambio();
    } catch (err) {
      setErrores(err.datos?.errores?.length ? err.datos.errores : [err.message]);
    } finally {
      setEnviando(false);
    }
  };

  const t = busqueda.trim().toLowerCase();
  const visibles = agencias.filter((a) => !t || `${a.nombre_agencia} ${a.nit || ''} ${a.email || ''}`.toLowerCase().includes(t));

  const columnas = [
    { clave: 'nombre', titulo: 'Empresa', render: (a) => <><b>{a.nombre_agencia}</b><small>{a.nit ? `NIT ${a.nit}` : 'Sin NIT'}</small></> },
    { clave: 'contacto', titulo: 'Contacto', render: (a) => <>{a.contacto_principal || '—'}<small>{[a.telefono, a.email].filter(Boolean).join(' · ')}</small></> },
    { clave: 'cuentas', titulo: 'Cuentas', render: (a) => `${cantidad(a.cuentas_activas, 'activa', 'activas')} de ${a.cuentas}` },
    { clave: 'operacion', titulo: 'Operación', render: (a) => <>{cantidad(a.experiencias, 'experiencia', 'experiencias')}<small>{cantidad(a.reservas, 'reserva', 'reservas')} · {cantidad(a.vehiculos, 'vehículo', 'vehículos')}</small></> },
    { clave: 'estado', titulo: 'Estado', render: (a) => <span className={`status-badge status-${a.estado_agencia === 'Activa' ? 'confirmada' : 'cancelada'}`}>{a.estado_agencia}</span> },
  ];

  return (
    <>
      <div className="admin-filtros">
        <input type="search" placeholder="Buscar empresa por nombre, NIT o correo" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} aria-label="Buscar empresas" />
        {!form && <button className="button button-small" onClick={() => abrir(null)}>＋ Nueva empresa</button>}
      </div>
      {mensaje && <div className="form-success" role="status">{mensaje}</div>}
      {error && <div className="form-alert" role="alert">{error}</div>}

      {form && (
        <PanelFormulario titulo={form.id ? `Editar: ${form.valores.nombre_agencia}` : 'Nueva empresa'} descripcion="Empresa operadora que vende en el Marketplace y usa el panel de empresa."
          errores={errores} onSubmit={guardar} onCerrar={() => setForm(null)} enviando={enviando} textoBoton={form.id ? 'Guardar cambios' : 'Crear empresa'}
          nota="Inactiva: sus cuentas no inician sesión y su catálogo no se vende. No se borra nada.">
          <div className="form-row">
            <Campo etiqueta="Nombre"><input value={form.valores.nombre_agencia} onChange={cambiar('nombre_agencia')} maxLength={100} /></Campo>
            <Campo etiqueta="NIT" opcional ancho="medio"><input value={form.valores.nit} onChange={cambiar('nit')} maxLength={50} /></Campo>
            <Campo etiqueta="Estado" ancho="corto"><select value={form.valores.estado_agencia} onChange={cambiar('estado_agencia')}><option>Activa</option><option>Inactiva</option></select></Campo>
          </div>
          <div className="form-row">
            <Campo etiqueta="Contacto principal" opcional><input value={form.valores.contacto_principal} onChange={cambiar('contacto_principal')} maxLength={100} /></Campo>
            <Campo etiqueta="Teléfono" opcional ancho="medio"><input type="tel" value={form.valores.telefono} onChange={cambiar('telefono')} maxLength={20} /></Campo>
            <Campo etiqueta="Correo" opcional><input type="email" value={form.valores.email} onChange={cambiar('email')} maxLength={100} /></Campo>
          </div>
          <Campo etiqueta="Dirección" opcional><input value={form.valores.direccion} onChange={cambiar('direccion')} maxLength={150} /></Campo>
          {conRnt && (
            <div className="form-row">
              <Campo etiqueta="N.º de RNT declarado" opcional ancho="medio"><input value={form.valores.rnt_numero} onChange={cambiar('rnt_numero')} maxLength={30} /></Campo>
              <Campo etiqueta="Vigencia declarada hasta" opcional ancho="medio"><input type="date" value={form.valores.rnt_vigente_hasta} onChange={cambiar('rnt_vigente_hasta')} /></Campo>
            </div>
          )}
        </PanelFormulario>
      )}

      {cuentaPara && (
        <PanelFormulario titulo={`Cuenta administradora: ${cuentaPara.nombre_agencia}`} descripcion="Administrará la empresa desde su panel (equipo, catálogo, reservas, pagos y flota)."
          errores={errores} onSubmit={crearCuenta} onCerrar={() => setCuentaPara(null)} enviando={enviando} textoBoton="Crear cuenta"
          nota="Solo cuentas de empresa: desde aquí nunca se crean administradores de la plataforma.">
          <div className="form-row">
            <Campo etiqueta="Nombre de la persona"><input value={cuenta.nombre} onChange={(e) => setCuenta({ ...cuenta, nombre: e.target.value })} maxLength={100} /></Campo>
            <Campo etiqueta="Correo"><input type="email" value={cuenta.email} onChange={(e) => setCuenta({ ...cuenta, email: e.target.value })} maxLength={100} autoComplete="off" /></Campo>
            <Campo etiqueta="Contraseña inicial" ayuda="(mín. 8, letras y números)"><input type="password" value={cuenta.password} onChange={(e) => setCuenta({ ...cuenta, password: e.target.value })} maxLength={72} autoComplete="new-password" /></Campo>
          </div>
        </PanelFormulario>
      )}

      <TablaDatos
        columnas={columnas}
        filas={visibles}
        claveFila="id_agencia"
        claseFila={(a) => (a.estado_agencia === 'Activa' ? '' : 'fila-inactiva')}
        vacio={{ titulo: 'Sin empresas', texto: t ? 'Ninguna coincide con la búsqueda.' : '' }}
        acciones={(a) => (
          <>
            <button className="link-accion" onClick={() => abrir(a)}>Editar</button>
            {a.estado_agencia === 'Activa' && <button className="link-accion" onClick={() => { limpiar(); setForm(null); setCuentaPara(a); setCuenta({ nombre: '', email: '', password: '' }); }}>Crear cuenta</button>}
            <button className={a.estado_agencia === 'Activa' ? 'link-danger' : 'link-accion'} onClick={() => cambiarEstado(a)}>{a.estado_agencia === 'Activa' ? 'Desactivar' : 'Activar'}</button>
          </>
        )}
      />
    </>
  );
}
