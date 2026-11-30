import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import SiteHeader from '../components/SiteHeader';
import { rutaInicio, useAuth } from '../context/auth';

const VACIO = {
  nombres: '',
  apellidos: '',
  email: '',
  telefono: '',
  nacionalidad: '',
  password: '',
  confirmacion: '',
  acepta_tratamiento_datos: false,
  acepta_terminos: false,
  acepta_comunicaciones: false,
};

// Misma política que el backend. Aquí solo sirve para avisar antes de enviar;
// el backend vuelve a validar todo.
function validar(f) {
  const errores = [];
  if (!f.nombres.trim()) errores.push('Escribe tus nombres');
  if (!f.apellidos.trim()) errores.push('Escribe tus apellidos');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim())) errores.push('El correo no tiene un formato válido');
  if (f.password.length < 8) errores.push('La contraseña debe tener al menos 8 caracteres');
  if (!/[A-Za-zÁÉÍÓÚáéíóúÑñ]/.test(f.password) || !/\d/.test(f.password)) {
    errores.push('La contraseña debe contener al menos una letra y un número');
  }
  if (f.password !== f.confirmacion) errores.push('Las contraseñas no coinciden');
  if (!f.acepta_tratamiento_datos) errores.push('Debes autorizar el tratamiento de tus datos personales');
  if (!f.acepta_terminos) errores.push('Debes aceptar los términos de uso');
  return errores;
}

export default function Registro() {
  const { usuario, registro } = useAuth();
  const navigate = useNavigate();

  const [form, setForm] = useState(VACIO);
  const [errores, setErrores] = useState([]);
  const [enviando, setEnviando] = useState(false);

  if (usuario) return <Navigate to={rutaInicio(usuario.rol)} replace />;

  const cambiar = (campo) => (e) => setForm({ ...form, [campo]: e.target.value });

  const enviar = async (e) => {
    e.preventDefault();
    const locales = validar(form);
    if (locales.length) {
      setErrores(locales);
      return;
    }

    setErrores([]);
    setEnviando(true);
    try {
      await registro({
        nombres: form.nombres.trim(),
        apellidos: form.apellidos.trim(),
        email: form.email.trim(),
        password: form.password,
        telefono: form.telefono.trim() || undefined,
        nacionalidad: form.nacionalidad.trim() || undefined,
        acepta_tratamiento_datos: form.acepta_tratamiento_datos,
        acepta_terminos: form.acepta_terminos,
        acepta_comunicaciones: form.acepta_comunicaciones,
      });
      navigate('/mis-reservas', { replace: true });
    } catch (err) {
      setErrores(err.datos?.errores?.length ? err.datos.errores : [err.message]);
      setEnviando(false);
    }
  };

  return (
    <div className="public-page">
      <SiteHeader />
      <main className="auth-page">
        <form className="auth-card auth-card-wide" onSubmit={enviar} noValidate>
          <span className="eyebrow"><span className="eyebrow-dot" /> CREA TU CUENTA DE VIAJERO</span>
          <h1>Regístrate</h1>
          <p className="auth-intro">Guarda tus reservas y consúltalas cuando quieras.</p>

          {errores.length > 0 && (
            <div className="form-alert" role="alert">
              {errores.length === 1 ? errores[0] : <ul>{errores.map((er) => <li key={er}>{er}</li>)}</ul>}
            </div>
          )}

          <div className="form-row">
            <label className="form-field">
              <span>Nombres</span>
              <input autoComplete="given-name" value={form.nombres} onChange={cambiar('nombres')} maxLength={100} required />
            </label>
            <label className="form-field">
              <span>Apellidos</span>
              <input autoComplete="family-name" value={form.apellidos} onChange={cambiar('apellidos')} maxLength={100} required />
            </label>
          </div>

          <label className="form-field">
            <span>Correo electrónico</span>
            <input type="email" autoComplete="email" value={form.email} onChange={cambiar('email')} maxLength={100} required />
          </label>

          <div className="form-row">
            <label className="form-field">
              <span>Teléfono <small>(opcional)</small></span>
              <input type="tel" autoComplete="tel" value={form.telefono} onChange={cambiar('telefono')} maxLength={30} />
            </label>
            <label className="form-field">
              <span>Nacionalidad <small>(opcional)</small></span>
              <input value={form.nacionalidad} onChange={cambiar('nacionalidad')} maxLength={50} />
            </label>
          </div>

          <div className="form-row">
            <label className="form-field">
              <span>Contraseña</span>
              <input type="password" autoComplete="new-password" value={form.password} onChange={cambiar('password')} required />
            </label>
            <label className="form-field">
              <span>Repite la contraseña</span>
              <input type="password" autoComplete="new-password" value={form.confirmacion} onChange={cambiar('confirmacion')} required />
            </label>
          </div>
          <p className="form-hint">Mínimo 8 caracteres, con al menos una letra y un número.</p>

          <label className="acepta-condiciones">
            <input type="checkbox" checked={form.acepta_tratamiento_datos} onChange={(e) => setForm({ ...form, acepta_tratamiento_datos: e.target.checked })} />
            <span>Autorizo el tratamiento de mis datos personales según el <Link to="/privacidad" target="_blank">aviso de privacidad</Link>.</span>
          </label>
          <label className="acepta-condiciones">
            <input type="checkbox" checked={form.acepta_terminos} onChange={(e) => setForm({ ...form, acepta_terminos: e.target.checked })} />
            <span>Acepto los <Link to="/privacidad#terminos" target="_blank">términos de uso</Link>.</span>
          </label>
          <label className="acepta-condiciones">
            <input type="checkbox" checked={form.acepta_comunicaciones} onChange={(e) => setForm({ ...form, acepta_comunicaciones: e.target.checked })} />
            <span>Quiero recibir comunicaciones comerciales <small>(opcional)</small>.</span>
          </label>

          <button className="button auth-submit" disabled={enviando}>
            {enviando ? 'Creando cuenta…' : 'Crear cuenta'} <span>→</span>
          </button>

          <p className="auth-footer">¿Ya tienes cuenta? <Link to="/login">Inicia sesión</Link></p>
        </form>
      </main>
    </div>
  );
}
