import { useEffect, useRef, useState } from 'react';
import { api } from '../services/api';
import { fechaHora } from '../utils/formato';

const INTERVALO_MS = 60000;

// Notificaciones dentro de la aplicación (migración 004). Se consultan al abrir la página y
// cada minuto. Sin la 004 el backend responde 503 y el botón no se muestra.
// El canal es la propia aplicación: no se envían correos (no hay proveedor configurado).
export default function Notificaciones() {
  const [datos, setDatos] = useState(null);
  const [abierto, setAbierto] = useState(false);
  const [version, setVersion] = useState(0);
  const caja = useRef(null);

  useEffect(() => {
    let vigente = true;
    const cargar = () => api('/api/notificaciones')
      .then((d) => { if (vigente) setDatos(d); })
      .catch(() => { if (vigente) setDatos(null); });
    cargar();
    const id = setInterval(cargar, INTERVALO_MS);
    return () => { vigente = false; clearInterval(id); };
  }, [version]);

  // Cierra al hacer clic fuera
  useEffect(() => {
    if (!abierto) return undefined;
    const fuera = (e) => { if (caja.current && !caja.current.contains(e.target)) setAbierto(false); };
    document.addEventListener('mousedown', fuera);
    return () => document.removeEventListener('mousedown', fuera);
  }, [abierto]);

  if (!datos) return null;

  const leer = async (n) => {
    if (n.leida_en) return;
    try { await api(`/api/notificaciones/${n.id_notificacion}/leida`, { method: 'PATCH' }); setVersion((v) => v + 1); } catch { /* se reintenta en la próxima carga */ }
  };
  const leerTodas = async () => {
    try { await api('/api/notificaciones/leidas', { method: 'PATCH' }); setVersion((v) => v + 1); } catch { /* idem */ }
  };

  return (
    <div className="notificaciones" ref={caja}>
      <button type="button" className="notif-boton" aria-expanded={abierto} aria-label={`Notificaciones: ${datos.no_leidas} sin leer`} onClick={() => setAbierto(!abierto)}>
        🔔{datos.no_leidas > 0 && <span className="notif-contador">{datos.no_leidas > 99 ? '99+' : datos.no_leidas}</span>}
      </button>
      {abierto && (
        <div className="notif-panel" role="dialog" aria-label="Notificaciones">
          <div className="notif-cabecera">
            <b>Notificaciones</b>
            {datos.no_leidas > 0 && <button type="button" className="link-accion" onClick={leerTodas}>Marcar todas como leídas</button>}
          </div>
          {datos.notificaciones.length === 0 ? <p className="demo-note">No tienes notificaciones.</p> : (
            <ul>
              {datos.notificaciones.map((n) => (
                <li key={n.id_notificacion} className={n.leida_en ? '' : 'no-leida'}>
                  <button type="button" onClick={() => leer(n)}>
                    <b>{n.titulo}</b>
                    <span>{n.mensaje}</span>
                    <small>{fechaHora(n.creada_en)}{n.leida_en ? '' : ' · sin leer'}</small>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
