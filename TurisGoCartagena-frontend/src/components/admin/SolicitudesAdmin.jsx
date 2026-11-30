import { useEffect, useState } from 'react';
import TablaDatos from '../ui/TablaDatos';
import { api } from '../../services/api';
import { fechaHora } from '../../utils/formato';

const CLASE = { Recibida: 'pendiente', 'En trámite': 'confirmada', Resuelta: 'completada', Rechazada: 'cancelada' };

// Solicitudes de los titulares de datos (migración 004): el administrador de la plataforma
// las pasa a En trámite y las resuelve o rechaza con una respuesta que ve el titular.
export default function SolicitudesAdmin() {
  const [filas, setFilas] = useState(null);
  const [estado, setEstado] = useState('');
  const [version, setVersion] = useState(0);
  const [mensaje, setMensaje] = useState('');
  const [error, setError] = useState('');
  const [procesando, setProcesando] = useState(null);

  useEffect(() => {
    let vigente = true;
    api(`/api/solicitudes-titular${estado ? `?estado=${encodeURIComponent(estado)}` : ''}`)
      .then((d) => { if (vigente) { setFilas(d); setError(''); } })
      .catch((err) => { if (vigente) setError(err.status === 503 ? 'Esta función requiere la migración 004.' : err.message); });
    return () => { vigente = false; };
  }, [estado, version]);

  const cambiar = async (s, nuevo) => {
    let respuesta;
    if (nuevo !== 'En trámite') {
      respuesta = window.prompt(`Respuesta al titular para la solicitud #${s.id_solicitud} (mínimo 10 caracteres):`);
      if (respuesta === null) return;
    }
    setProcesando(s.id_solicitud); setMensaje(''); setError('');
    try {
      await api(`/api/solicitudes-titular/${s.id_solicitud}`, { method: 'PATCH', body: { estado: nuevo, respuesta } });
      setMensaje(`Solicitud #${s.id_solicitud}: ${nuevo.toLowerCase()}. El titular recibe el aviso en la plataforma.`);
      setVersion((v) => v + 1);
    } catch (err) {
      setError(err.message);
    } finally {
      setProcesando(null);
    }
  };

  const columnas = [
    { clave: 'id', titulo: '#', render: (s) => s.id_solicitud },
    { clave: 'titular', titulo: 'Titular', render: (s) => <>{s.nombre}<small>{s.email} · {s.rol}</small></> },
    { clave: 'tipo', titulo: 'Tipo', render: (s) => s.tipo },
    { clave: 'descripcion', titulo: 'Solicitud', render: (s) => <>{s.descripcion}{s.respuesta && <small>Respuesta: {s.respuesta}</small>}</> },
    { clave: 'fecha', titulo: 'Recibida', render: (s) => fechaHora(s.creada_en) },
    { clave: 'estado', titulo: 'Estado', render: (s) => <><span className={`status-badge status-${CLASE[s.estado]}`}>{s.estado}</span>{s.resuelta_por_nombre && <small>{s.resuelta_por_nombre} · {fechaHora(s.resuelta_en)}</small>}</> },
  ];

  return (
    <>
      <div className="flota-barra">
        <label className="form-field form-field-medio"><span>Estado</span>
          <select value={estado} onChange={(e) => setEstado(e.target.value)}><option value="">Todas</option>{Object.keys(CLASE).map((e) => <option key={e}>{e}</option>)}</select>
        </label>
      </div>
      {mensaje && <div className="form-success" role="status">{mensaje}</div>}
      {error && <div className="form-alert" role="alert">{error}</div>}
      {filas && (
        <TablaDatos columnas={columnas} filas={filas} claveFila="id_solicitud" vacio={{ titulo: 'Sin solicitudes' }}
          acciones={(s) => (['Resuelta', 'Rechazada'].includes(s.estado) ? null : (
            <>
              {s.estado === 'Recibida' && <button className="link-accion" disabled={procesando === s.id_solicitud} onClick={() => cambiar(s, 'En trámite')}>En trámite</button>}
              <button className="link-accion" disabled={procesando === s.id_solicitud} onClick={() => cambiar(s, 'Resuelta')}>Resolver</button>
              <button className="link-danger" disabled={procesando === s.id_solicitud} onClick={() => cambiar(s, 'Rechazada')}>Rechazar</button>
            </>
          ))} />
      )}
    </>
  );
}
