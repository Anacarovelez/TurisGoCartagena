import { createContext, useContext } from 'react';

export const AuthContext = createContext(null);

// Hook para usar la sesión desde cualquier componente
export function useAuth() {
  const contexto = useContext(AuthContext);
  if (!contexto) throw new Error('useAuth debe usarse dentro de <AuthProvider>');
  return contexto;
}

// Página de inicio de cada rol después de iniciar sesión
export function rutaInicio(rol) {
  if (rol === 'admin') return '/admin';
  if (rol === 'empresa') return '/empresa';
  if (rol === 'turista') return '/mis-reservas';
  return '/';
}
