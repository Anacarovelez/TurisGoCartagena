import { Navigate, useLocation } from 'react-router-dom';
import { rutaInicio, useAuth } from '../context/auth';

// Protege una página según la sesión y el rol.
// Importante: esto solo mejora la experiencia de uso. La seguridad real
// la aplica el backend, que valida el token y el rol en cada petición.
export default function RutaProtegida({ roles, children }) {
  const { usuario, cargando } = useAuth();
  const location = useLocation();

  if (cargando) {
    return <div className="loading-screen">Cargando sesión…</div>;
  }

  if (!usuario) {
    return <Navigate to="/login" replace state={{ desde: location.pathname }} />;
  }

  if (roles && !roles.includes(usuario.rol)) {
    return <Navigate to={rutaInicio(usuario.rol)} replace />;
  }

  return children;
}
