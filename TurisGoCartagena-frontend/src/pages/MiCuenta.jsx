import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import SiteHeader from '../components/SiteHeader';
import { useAuth } from '../context/auth';
import { api } from '../services/api';
import { fechaHora } from '../utils/formato';

const TIPOS = [['consulta', 'Consultar mis datos'], ['actualizacion', 'Actualizar datos'], ['rectificacion', 'Rectificar datos'],
  ['supresion', 'Suprimir mis datos'], ['revocacion', 'Revocar la autorización'], ['reclamo', 'Reclamo']];
const NOMBRE_AUT = { tratamiento_datos: 'Tratamiento de datos personales', terminos_uso: 'Términos de uso', comunicaciones: 'Comunicaciones comerciales' };
const CLASE_SOL = { Recibida: 'pendiente', 'En trámite': 'confirmada', Resuelta: 'completada', Rechazada: 'cancelada' };

// Mi cuenta (migración 004): datos personales, contraseña, autorizaciones y solicitudes del titular.
export default function MiCuenta() {
  const { usuario } = useAuth();
  const [cuenta, setCuenta] = useState(null);
  const [solicitudes, setSolicitudes] = useState([]);
  const [noDisponible, setNoDisponible] = useState(false);
  const [version, setVersion] = useState(0);
  const [aviso, setAviso] = useState({ tipo: '', texto: '' });
  const [perfil, setPerfil] = useState(null);
  const [clave, setClave] = useState({ actual: '', nueva: '', confirmacion: '' });
  const [solicitud, setSolicitud] = useState({ tipo: 'consulta', descripcion: '' });
  const [enviando, setEnviando] = useState(false);
  const esTurista = usuario.rol === 'turista';

  useEffect(() => {
    let vigente = true;
    Promise.all([api('/api/mi-cuenta'), api('/api/mi-cuenta/solicitudes')])
      .then(([c, s]) => {
        if (!vigente) return;
        setCuenta(c); setSolicitudes(s);
        setPerfil(esTurista
          ? { nombres: c.nombres || '', apellidos: c.apellidos || '', telefono: c.telefono || '', tipo_documento: c.tipo_documento || '', numero_documento: c.numero_documento || '', nacionalidad: c.nacionalidad || '' }
          : { nombre: c.nombre || '' });
      })
      .catch((err) => { if (vigente) { if (err.status === 503) setNoDisponible(true); else setAviso({ tipo: 'error', texto: err.message }); } });
    return () => { vigente = false; };
  }, [version, esTurista]);

  const ejecutar = async (accion, exito) => {
    setAviso({ tipo: '', texto: '' }); setEnviando(true);
    try {
      const r = await accion();
      setAviso({ tipo: 'ok', texto: exito || r.mensaje });
      setVersion((v) => v + 1);
      return true;
    } catch (err) {
      setAviso({ tipo: 'error', texto: err.datos?.errores?.length ? err.datos.errores.join(' · ') : err.message });
      return false;
    } finally {
      setEnviando(false);
    }
  };

  const guardarPerfil = (e) => { e.preventDefault(); ejecutar(() => api('/api/mi-cuenta', { method: 'PUT', body: perfil }), 'Tus datos se actualizaron.'); };
  const cambiarClave = async (e) => {
    e.preventDefault();
    if (clave.nueva !== clave.confirmacion) { setAviso({ tipo: 'error', texto: 'Las contraseñas nuevas no coinciden' }); return; }
    if (await ejecutar(() => api('/api/auth/password', { method: 'PUT', body: { actual: clave.actual, nueva: clave.nueva } }))) setClave({ actual: '', nueva: '', confirmacion: '' });
  };
  const comunicaciones = (aceptada) => ejecutar(() => api('/api/mi-cuenta/autorizaciones/comunicaciones', { method: 'PUT', body: { aceptada } }));
  const enviarSolicitud = async (e) => {
    e.preventDefault();
    if (solicitud.descripcion.trim().length < 10) { setAviso({ tipo: 'error', texto: 'Describe tu solicitud (mínimo 10 caracteres)' }); return; }
    if (await ejecutar(() => api('/api/mi-cuenta/solicitudes', { method: 'POST', body: { tipo: solicitud.tipo, descripcion: solicitud.descripcion.trim() } }))) setSolicitud({ tipo: 'consulta', descripcion: '' });
  };

  const campo = (k, etiqueta, props = {}) => (
    <label className="form-field"><span>{etiqueta}</span><input value={perfil[k]} onChange={(e) => setPerfil({ ...perfil, [k]: e.target.value })} {...props} /></label>
  );
  const comAut = cuenta?.autorizaciones.find((a) => a.tipo === 'comunicaciones');

  return (
    <div className="public-page">
      <SiteHeader />
      <main className="section-wrap page-section">
        <div className="section-heading">
          <div>
            <span className="eyebrow">TU CUENTA</span>
            <h2>Mi cuenta</h2>
            <p>Tus datos, tu contraseña, tus autorizaciones y tus solicitudes sobre datos personales.</p>
          </div>
        </div>
        {noDisponible && <div className="form-alert">Esta función aún no está habilitada en esta instalación.</div>}
        {aviso.texto && <div className={aviso.tipo === 'ok' ? 'form-success' : 'form-alert'} role={aviso.tipo === 'ok' ? 'status' : 'alert'}>{aviso.texto}</div>}

        {cuenta && perfil && (
          <div className="cuenta-grid">
            <form className="panel-card" onSubmit={guardarPerfil} noValidate>
              <div className="panel-card-heading"><div><h2>Datos personales</h2><p>{cuenta.email} · el correo se cambia mediante una solicitud.</p></div></div>
              {esTurista ? (
                <>
                  <div className="form-row">{campo('nombres', 'Nombres', { maxLength: 100 })}{campo('apellidos', 'Apellidos', { maxLength: 100 })}</div>
                  <div className="form-row">{campo('telefono', 'Teléfono', { maxLength: 30, type: 'tel' })}{campo('nacionalidad', 'Nacionalidad', { maxLength: 50 })}</div>
                  <div className="form-row">{campo('tipo_documento', 'Tipo de documento', { maxLength: 20 })}{campo('numero_documento', 'Número de documento', { maxLength: 50 })}</div>
                </>
              ) : campo('nombre', 'Nombre', { maxLength: 100 })}
              <div className="panel-card-footer"><small className="nota-form">Cuenta creada el {fechaHora(cuenta.fecha_creacion)}</small><button className="button" disabled={enviando}>Guardar datos <span>→</span></button></div>
            </form>

            <form className="panel-card" onSubmit={cambiarClave} noValidate>
              <div className="panel-card-heading"><div><h2>Contraseña</h2><p>Mínimo 8 caracteres, con al menos una letra y un número.</p></div></div>
              <label className="form-field"><span>Contraseña actual</span><input type="password" autoComplete="current-password" value={clave.actual} onChange={(e) => setClave({ ...clave, actual: e.target.value })} /></label>
              <div className="form-row">
                <label className="form-field"><span>Nueva contraseña</span><input type="password" autoComplete="new-password" value={clave.nueva} onChange={(e) => setClave({ ...clave, nueva: e.target.value })} /></label>
                <label className="form-field"><span>Repite la nueva</span><input type="password" autoComplete="new-password" value={clave.confirmacion} onChange={(e) => setClave({ ...clave, confirmacion: e.target.value })} /></label>
              </div>
              <div className="panel-card-footer"><small className="nota-form" /><button className="button" disabled={enviando}>Cambiar contraseña <span>→</span></button></div>
            </form>

            <section className="panel-card">
              <div className="panel-card-heading"><div><h2>Autorizaciones</h2><p>Versión vigente del <Link to="/privacidad">aviso de privacidad</Link>: {cuenta.versiones.aviso_privacidad}</p></div></div>
              {cuenta.autorizaciones.length === 0 ? <p className="demo-note">No hay autorizaciones registradas para esta cuenta.</p> : (
                <ul className="lista-historial">
                  {cuenta.autorizaciones.map((a) => (
                    <li key={a.tipo}><b>{NOMBRE_AUT[a.tipo]}</b>: {a.aceptada ? 'otorgada' : 'no otorgada'}<small>Versión {a.version} · {fechaHora(a.registrada_en)}</small></li>
                  ))}
                </ul>
              )}
              {esTurista && <button type="button" className="button button-small button-light" disabled={enviando} onClick={() => comunicaciones(!comAut?.aceptada)}>{comAut?.aceptada ? 'Dejar de recibir comunicaciones' : 'Autorizar comunicaciones'}</button>}
              <p className="demo-note">Para revocar la autorización de tratamiento de datos o pedir la supresión, presenta una solicitud.</p>
            </section>

            <form className="panel-card" onSubmit={enviarSolicitud} noValidate>
              <div className="panel-card-heading"><div><h2>Solicitudes sobre tus datos</h2><p>Quedan registradas con fecha y estado; te avisamos cuando cambian.</p></div></div>
              <div className="form-row">
                <label className="form-field form-field-medio"><span>Tipo</span><select value={solicitud.tipo} onChange={(e) => setSolicitud({ ...solicitud, tipo: e.target.value })}>{TIPOS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label>
                <label className="form-field"><span>Descripción</span><textarea rows={2} maxLength={2000} value={solicitud.descripcion} onChange={(e) => setSolicitud({ ...solicitud, descripcion: e.target.value })} /></label>
              </div>
              <div className="panel-card-footer"><small className="nota-form" /><button className="button" disabled={enviando}>Enviar solicitud <span>→</span></button></div>
              {solicitudes.length > 0 && (
                <ul className="lista-historial">
                  {solicitudes.map((s) => (
                    <li key={s.id_solicitud}><b>#{s.id_solicitud} · {TIPOS.find(([v]) => v === s.tipo)?.[1]}</b> <span className={`status-badge status-${CLASE_SOL[s.estado]}`}>{s.estado}</span>
                      <small>{fechaHora(s.creada_en)} · {s.descripcion}</small>{s.respuesta && <small>Respuesta: {s.respuesta}</small>}</li>
                  ))}
                </ul>
              )}
            </form>
          </div>
        )}
      </main>
    </div>
  );
}
