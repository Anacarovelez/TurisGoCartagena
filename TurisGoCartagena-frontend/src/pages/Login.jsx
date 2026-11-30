import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import SiteHeader from '../components/SiteHeader';
import { rutaInicio, useAuth } from '../context/auth';

export default function Login() {
  const { usuario, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);

  // Si venía de una página protegida, vuelve a ella; si no, a la de su rol
  const destino = (rol) => location.state?.desde || rutaInicio(rol);

  if (usuario) return <Navigate to={destino(usuario.rol)} replace />;

  const enviar = async (e) => {
    e.preventDefault();
    setError('');
    setEnviando(true);
    try {
      const u = await login(email.trim(), password);
      navigate(destino(u.rol), { replace: true });
    } catch (err) {
      setError(err.message);
      setEnviando(false);
    }
  };

  return (
    <div className="public-page">
      <SiteHeader />
      <main className="auth-page">
        <form className="auth-card" onSubmit={enviar} noValidate>
          <span className="eyebrow"><span className="eyebrow-dot" /> BIENVENIDO DE NUEVO</span>
          <h1>Inicia sesión</h1>
          <p className="auth-intro">Accede a tus reservas o al panel de tu empresa.</p>

          {error && <div className="form-alert" role="alert">{error}</div>}

          <label className="form-field">
            <span>Correo electrónico</span>
            <input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </label>

          <label className="form-field">
            <span>Contraseña</span>
            <input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </label>

          <button className="button auth-submit" disabled={enviando || !email || !password}>
            {enviando ? 'Ingresando…' : 'Ingresar'} <span>→</span>
          </button>

          <p className="auth-footer"><Link to="/recuperar">¿Olvidaste tu contraseña?</Link></p>
          <p className="auth-footer">¿Aún no tienes cuenta? <Link to="/registro">Regístrate como viajero</Link></p>
          <p className="auth-note">¿Eres operador turístico? El administrador de TurisGo crea la cuenta de tu empresa.</p>
        </form>
      </main>
    </div>
  );
}
