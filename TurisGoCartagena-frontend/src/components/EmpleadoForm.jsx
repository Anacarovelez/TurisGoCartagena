import { useState } from 'react';
import AccesoCampos from './AccesoCampos';
import { api } from '../services/api';
import { ROL_POR_CARGO, validarAcceso } from '../utils/permisos';
import { fechaLocalHoy } from '../utils/formato';

const CARGOS = ['Administrador', 'Vendedor', 'Coordinador', 'Conductor', 'Guía', 'Otro'];
const VACIO = { nombres: '', apellidos: '', cargo: 'Vendedor', tipo_documento: 'CC', numero_documento: '', telefono: '', email: '', fecha_vinculacion: '' };

// Registrar un empleado de la agencia y, opcionalmente, crear su acceso al sistema.
export default function EmpleadoForm({ onGuardado, onCancelar }) {
  const [f, setF] = useState(VACIO);
  const [conAcceso, setConAcceso] = useState(true);
  const [acc, setAcc] = useState({ email: '', password: '', rol_empresa: 'vendedor' });
  const [errores, setErrores] = useState([]);
  const [enviando, setEnviando] = useState(false);

  const cambiar = (campo) => (e) => {
    const valor = e.target.value;
    setF({ ...f, [campo]: valor });
    // El rol sugerido sigue al cargo (Guía y Otro lo eligen a mano)
    if (campo === 'cargo') setAcc((a) => ({ ...a, rol_empresa: ROL_POR_CARGO[valor] || '' }));
    if (campo === 'email') setAcc((a) => (a.email && a.email !== f.email ? a : { ...a, email: valor }));
  };

  const enviar = async (e) => {
    e.preventDefault();
    const locales = [];
    if (!f.nombres.trim() || !f.apellidos.trim()) locales.push('Escribe los nombres y apellidos');
    if (f.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim())) locales.push('El correo de contacto no es válido');
    if (conAcceso) locales.push(...validarAcceso(acc));
    if (locales.length) { setErrores(locales); return; }
    setErrores([]);
    setEnviando(true);

    const cuerpo = Object.fromEntries(Object.entries(f).map(([k, v]) => [k, String(v).trim()]).filter(([, v]) => v));
    let empleado;
    try {
      empleado = await api('/api/empleados', { method: 'POST', body: cuerpo });
    } catch (err) {
      setErrores(err.datos?.errores?.length ? err.datos.errores : [err.message]);
      setEnviando(false);
      return;
    }
    const nombre = `${cuerpo.nombres} ${cuerpo.apellidos}`;
    if (!conAcceso) return onGuardado({ texto: `${nombre} quedó registrado en el equipo (sin acceso al sistema).` });
    try {
      await api(`/api/empleados/${empleado.id_empleado}/acceso`, { method: 'POST', body: { email: acc.email.trim(), password: acc.password, rol_empresa: acc.rol_empresa } });
      onGuardado({ texto: `${nombre} quedó registrado y ya puede iniciar sesión con ${acc.email.trim()}.` });
    } catch (err) {
      // El empleado ya existe: se avisa y el acceso se puede crear después desde la lista
      onGuardado({ aviso: `${nombre} quedó registrado, pero no se pudo crear su acceso: ${err.datos?.errores?.join('; ') || err.message} Puedes dárselo desde la lista con "Dar acceso".` });
    }
  };

  return (
    <form className="panel-card" onSubmit={enviar} noValidate>
      <div className="panel-card-heading">
        <div><h2>Nuevo empleado</h2><p>Se registra en tu agencia. El acceso al sistema es opcional.</p></div>
        <button type="button" className="link-danger" onClick={onCancelar}>Cerrar</button>
      </div>

      {errores.length > 0 && (
        <div className="form-alert" role="alert">{errores.length === 1 ? errores[0] : <ul>{errores.map((x) => <li key={x}>{x}</li>)}</ul>}</div>
      )}

      <div className="form-row">
        <label className="form-field"><span>Nombres</span><input value={f.nombres} onChange={cambiar('nombres')} maxLength={100} /></label>
        <label className="form-field"><span>Apellidos</span><input value={f.apellidos} onChange={cambiar('apellidos')} maxLength={100} /></label>
        <label className="form-field form-field-medio">
          <span>Cargo</span>
          <select value={f.cargo} onChange={cambiar('cargo')}>{CARGOS.map((c) => <option key={c}>{c}</option>)}</select>
        </label>
      </div>
      <div className="form-row">
        <label className="form-field form-field-corto">
          <span>Tipo doc.</span>
          <select value={f.tipo_documento} onChange={cambiar('tipo_documento')}>{['CC', 'CE', 'Pasaporte', 'TI'].map((t) => <option key={t}>{t}</option>)}</select>
        </label>
        <label className="form-field"><span>Documento <small>(opcional)</small></span><input value={f.numero_documento} onChange={cambiar('numero_documento')} maxLength={50} /></label>
        <label className="form-field"><span>Teléfono <small>(opcional)</small></span><input type="tel" value={f.telefono} onChange={cambiar('telefono')} maxLength={30} /></label>
      </div>
      <div className="form-row">
        <label className="form-field"><span>Correo de contacto <small>(opcional)</small></span><input type="email" value={f.email} onChange={cambiar('email')} maxLength={100} /></label>
        <label className="form-field form-field-medio"><span>Fecha de vinculación <small>(opcional)</small></span><input type="date" max={fechaLocalHoy()} value={f.fecha_vinculacion} onChange={cambiar('fecha_vinculacion')} /></label>
      </div>

      <label className="check-linea">
        <input type="checkbox" checked={conAcceso} onChange={(e) => setConAcceso(e.target.checked)} />
        <span>Darle acceso al sistema ahora</span>
      </label>
      {conAcceso && <div className="bloque-acceso"><AccesoCampos valores={acc} onCambio={setAcc} /></div>}

      <div className="panel-card-footer">
        <small className="nota-form">Un empleado nunca se elimina: se desactiva y conserva su historial.</small>
        <button className="button" disabled={enviando}>{enviando ? 'Guardando…' : 'Registrar empleado'} <span>→</span></button>
      </div>
    </form>
  );
}
