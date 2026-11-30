import { Link, useNavigate } from 'react-router-dom';
import Notificaciones from './Notificaciones';
import { rutaInicio, useAuth } from '../context/auth';
import { iniciales } from '../utils/formato';

// Encabezado del portal público. Cambia según haya o no sesión iniciada.
export default function SiteHeader({ conNavegacion = false }) {
  const { usuario, logout } = useAuth();
  const navigate = useNavigate();

  const salir = () => {
    logout();
    navigate('/');
  };

  return (
    <header className="site-header">
      <Link className="logo" to="/" aria-label="TurisGo Cartagena">
        <span className="logo-mark">T</span><span>TurisGo <b>Cartagena</b></span>
      </Link>

      {conNavegacion && (
        <nav className="main-nav">
          <a href="#experiencias">Experiencias</a>
          <a href="#como-funciona">Cómo funciona</a>
        </nav>
      )}

      <div className="header-actions">
        {usuario ? (
          <>
            <Link className="nav-subtle nav-keep" to={rutaInicio(usuario.rol)}>
              {usuario.rol === 'turista' ? 'Mis reservas' : 'Mi panel'}
            </Link>
            <Link className="nav-subtle" to="/mi-cuenta">Mi cuenta</Link>
            <Notificaciones />
            <span className="user-chip" title={usuario.email}>
              <span className="user-avatar">{iniciales(usuario.nombre)}</span>
              <span className="user-name">{usuario.nombre}</span>
            </span>
            <button className="button button-small button-light" onClick={salir}>Cerrar sesión</button>
          </>
        ) : (
          <>
            <Link className="nav-subtle nav-keep" to="/login">Iniciar sesión</Link>
            <Link className="button button-small" to="/registro">Registrarse <span>↗</span></Link>
          </>
        )}
      </div>
    </header>
  );
}
