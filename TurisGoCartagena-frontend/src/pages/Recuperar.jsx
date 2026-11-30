import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import SiteHeader from '../components/SiteHeader';
import { api } from '../services/api';

// /recuperar: pide el enlace (respuesta idéntica exista o no la cuenta).
// /restablecer?token=…: fija la nueva contraseña con el token temporal de un solo uso.
export default function Recuperar() {
  const [params] = useSearchParams();
  const token = params.get('token');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmacion, setConfirmacion] = useState('');
  const [mensaje, setMensaje] = useState('');
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [listo, setListo] = useState(false);

  const pedir = async (e) => {
    e.preventDefault();
    setError(''); setMensaje('');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) { setError('Escribe un correo válido'); return; }
    setEnviando(true);
    try {
      const r = await api('/api/auth/recuperar', { method: 'POST', body: { email: email.trim() }, auth: false });
      setMensaje(r.mensaje);
    } catch (err) {
      setError(err.message);
    } finally {
      setEnviando(false);
    }
  };

  const restablecer = async (e) => {
    e.preventDefault();
    setError(''); setMensaje('');
    if (password.length < 8 || !/[A-Za-zÁÉÍÓÚáéíóúÑñ]/.test(password) || !/\d/.test(password)) { setError('Mínimo 8 caracteres, con al menos una letra y un número'); return; }
    if (password !== confirmacion) { setError('Las contraseñas no coinciden'); return; }
    setEnviando(true);
    try {
      const r = await api('/api/auth/restablecer', { method: 'POST', body: { token, password }, auth: false });
      setMensaje(r.mensaje); setListo(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div className="public-page">
      <SiteHeader />
      <main className="auth-page">
        {token ? (
          <form className="auth-card" onSubmit={restablecer} noValidate>
            <span className="eyebrow"><span className="eyebrow-dot" /> RECUPERAR ACCESO</span>
            <h1>Nueva contraseña</h1>
            {error && <div className="form-alert" role="alert">{error}</div>}
            {mensaje && <div className="form-success" role="status">{mensaje}</div>}
            {!listo && (
              <>
                <label className="form-field"><span>Nueva contraseña</span><input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
                <label className="form-field"><span>Repite la contraseña</span><input type="password" autoComplete="new-password" value={confirmacion} onChange={(e) => setConfirmacion(e.target.value)} /></label>
                <p className="form-hint">El enlace vence a los 30 minutos y sirve una sola vez.</p>
                <button className="button auth-submit" disabled={enviando}>{enviando ? 'Guardando…' : 'Guardar contraseña'} <span>→</span></button>
              </>
            )}
            <p className="auth-footer"><Link to="/login">Ir a iniciar sesión</Link></p>
          </form>
        ) : (
          <form className="auth-card" onSubmit={pedir} noValidate>
            <span className="eyebrow"><span className="eyebrow-dot" /> RECUPERAR ACCESO</span>
            <h1>¿Olvidaste tu contraseña?</h1>
            <p className="auth-intro">Escribe el correo de tu cuenta. Por seguridad, la respuesta es la misma tenga o no cuenta ese correo.</p>
            {error && <div className="form-alert" role="alert">{error}</div>}
            {mensaje && <div className="form-success" role="status">{mensaje}</div>}
            <label className="form-field"><span>Correo electrónico</span><input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={100} /></label>
            <button className="button auth-submit" disabled={enviando}>{enviando ? 'Enviando…' : 'Solicitar enlace'} <span>→</span></button>
            <p className="auth-footer"><Link to="/login">Volver a iniciar sesión</Link></p>
          </form>
        )}
      </main>
    </div>
  );
}
