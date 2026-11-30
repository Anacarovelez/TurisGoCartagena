import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, onSesionExpirada, tokenStorage } from '../services/api';
import { AuthContext } from './auth';

export function AuthProvider({ children }) {
  const [usuario, setUsuario] = useState(null);
  // Si hay un token guardado, hay que validarlo antes de mostrar rutas protegidas
  const [cargando, setCargando] = useState(() => Boolean(tokenStorage.get()));

  useEffect(() => {
    onSesionExpirada(() => setUsuario(null));

    if (!tokenStorage.get()) return;

    // Valida el token guardado y obtiene los datos actuales del usuario
    api('/api/auth/perfil')
      .then(setUsuario)
      .catch(() => {
        tokenStorage.remove();
        setUsuario(null);
      })
      .finally(() => setCargando(false));
  }, []);

  const login = useCallback(async (email, password) => {
    const datos = await api('/api/auth/login', {
      method: 'POST',
      body: { email, password },
      auth: false,
    });
    tokenStorage.set(datos.token);
    setUsuario(datos.usuario);
    return datos.usuario;
  }, []);

  const registro = useCallback(async (formulario) => {
    const datos = await api('/api/auth/registro', {
      method: 'POST',
      body: formulario,
      auth: false,
    });
    tokenStorage.set(datos.token);
    setUsuario(datos.usuario);
    return datos.usuario;
  }, []);

  const logout = useCallback(() => {
    tokenStorage.remove();
    setUsuario(null);
  }, []);

  const valor = useMemo(
    () => ({ usuario, cargando, login, registro, logout }),
    [usuario, cargando, login, registro, logout]
  );

  return <AuthContext.Provider value={valor}>{children}</AuthContext.Provider>;
}
