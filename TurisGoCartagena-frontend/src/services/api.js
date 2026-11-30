// Cliente único para hablar con la API de TurisGo Cartagena.
// - Agrega el token JWT en la cabecera Authorization.
// - Convierte las respuestas de error en ApiError con el mensaje del backend.
// - Si la API responde 401 a una petición autenticada (token vencido o
//   inválido), borra la sesión y avisa a la aplicación.

// En desarrollo se usa el proxy de Vite (ruta relativa).
// En producción se puede definir VITE_API_URL=https://mi-api.com
const BASE_URL = import.meta.env.VITE_API_URL || '';
const CLAVE_TOKEN = 'turisgo_token';

// Acceso seguro a localStorage (puede fallar en modo privado o bloqueado)
export const tokenStorage = {
  get() {
    try { return localStorage.getItem(CLAVE_TOKEN); } catch { return null; }
  },
  set(token) {
    try { localStorage.setItem(CLAVE_TOKEN, token); } catch { /* sin almacenamiento */ }
  },
  remove() {
    try { localStorage.removeItem(CLAVE_TOKEN); } catch { /* sin almacenamiento */ }
  },
};

let alExpirarSesion = null;

// El AuthProvider registra aquí qué hacer cuando la sesión expira
export function onSesionExpirada(callback) {
  alExpirarSesion = callback;
}

export class ApiError extends Error {
  constructor(mensaje, status, datos) {
    super(mensaje);
    this.status = status;
    this.datos = datos;
  }
}

export async function api(ruta, { method = 'GET', body, auth = true } = {}) {
  const headers = {};
  const token = auth ? tokenStorage.get() : null;

  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;

  let respuesta;
  try {
    respuesta = await fetch(BASE_URL + ruta, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError('No se pudo conectar con el servidor. Verifica que el backend esté encendido.', 0);
  }

  const datos = await respuesta.json().catch(() => null);

  if (respuesta.status === 401 && token) {
    tokenStorage.remove();
    if (alExpirarSesion) alExpirarSesion();
  }

  if (!respuesta.ok) {
    throw new ApiError(datos?.mensaje || 'Ocurrió un error inesperado', respuesta.status, datos);
  }

  return datos;
}
