import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import SiteHeader from '../components/SiteHeader';
import { useAuth } from '../context/auth';
import { api } from '../services/api';
import { cantidad, dinero, fecha, hora } from '../utils/formato';
import { imagenExperiencia, usarImagenRespaldo } from '../utils/imagenesCartagena';
const duracionTexto = (h) => (Number(h) ? `${Number(h) % 1 === 0 ? Number(h) : Number(h).toFixed(1)} ${Number(h) === 1 ? 'hora' : 'horas'}` : 'Por confirmar');
const claveFecha = (valor) => String(valor).slice(0, 10);

export default function Experiencia() {
  const { id } = useParams();
  const { usuario } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [experiencia, setExperiencia] = useState(null);
  const [horarios, setHorarios] = useState([]);
  const [error, setError] = useState('');
  const [cargando, setCargando] = useState(true);
  const [version, setVersion] = useState(0);
  const [fechaElegida, setFechaElegida] = useState('');
  const [idHorario, setIdHorario] = useState('');
  const [personas, setPersonas] = useState(1);
  const [enviando, setEnviando] = useState(false);
  const [aviso, setAviso] = useState('');
  const [confirmacion, setConfirmacion] = useState(null);
  const [aceptaCondiciones, setAceptaCondiciones] = useState(false);

  useEffect(() => {
    Promise.all([
      api(`/api/tours/${id}`, { auth: false }),
      // Solo horarios reservables: futuros, activos y con cupo (filtrado en el backend)
      api(`/api/disponibilidades?id_experiencia=${id}&futuras=1`, { auth: false }),
    ])
      .then(([exp, disp]) => { setExperiencia(exp); setHorarios(disp); setError(''); })
      .catch((err) => setError(err.status === 404 ? 'No encontramos esta experiencia.' : err.message))
      .finally(() => setCargando(false));
  }, [id, version]);

  const fechas = useMemo(() => [...new Set(horarios.map((h) => claveFecha(h.fecha)))], [horarios]);
  const fechaActiva = fechas.includes(fechaElegida) ? fechaElegida : fechas[0] || '';
  const horariosDelDia = horarios.filter((h) => claveFecha(h.fecha) === fechaActiva);
  const horario = horariosDelDia.find((h) => h.id_disponibilidad === Number(idHorario)) || (horariosDelDia.length === 1 ? horariosDelDia[0] : null);
  const maxPersonas = horario ? Number(horario.cupos_disponibles) : 1;
  const personasValidas = Math.min(Math.max(1, personas), maxPersonas);
  const total = experiencia ? Number(experiencia.precio_por_persona) * personasValidas : 0;
  const activa = experiencia?.estado_experiencia === 'Activa' && experiencia?.estado_agencia === 'Activa';
  // Con la migración 004 el backend publica las condiciones de cancelación de la empresa
  const politica = experiencia?.politica_cancelacion;

  const reservar = async () => {
    if (!usuario) {
      navigate('/login', { state: { desde: location.pathname } });
      return;
    }
    if (!horario) { setAviso('Elige un horario'); return; }
    if (politica && !aceptaCondiciones) { setAviso('Lee y acepta las condiciones de cancelación para reservar'); return; }
    setAviso('');
    setEnviando(true);
    try {
      const r = await api('/api/reservas', {
        method: 'POST',
        body: { id_disponibilidad: horario.id_disponibilidad, id_experiencia: experiencia.id_experiencia, cantidad_personas: personasValidas, acepta_condiciones: politica ? aceptaCondiciones : undefined },
      });
      setConfirmacion({ ...r, fecha: horario.fecha, hora: horario.hora_inicio });
    } catch (err) {
      setAviso(err.message);
      // Si se agotaron cupos o el horario cambió, se recargan los horarios reales
      if (err.status === 409) { setIdHorario(''); setVersion((v) => v + 1); }
    } finally {
      setEnviando(false);
    }
  };

  if (cargando) return <div className="public-page"><SiteHeader /><p className="loading-inline section-wrap">Cargando experiencia…</p></div>;
  if (error) {
    return (
      <div className="public-page"><SiteHeader />
        <main className="section-wrap page-section"><div className="empty-state"><h3>{error}</h3><Link className="button" to="/#experiencias">Ver experiencias</Link></div></main>
      </div>
    );
  }

  return (
    <div className="public-page">
      <SiteHeader />
      <main className="section-wrap detalle">
        <Link className="volver" to="/#experiencias">← Todas las experiencias</Link>

        <div className="detalle-grid">
          {/* C6: cabecera, tarjeta de reserva e información, en ese orden. En escritorio la grilla
              las ubica en dos columnas como antes; en móvil la reserva queda justo después del título. */}
          <section className="detalle-cabecera">
            <div className="detalle-imagen"><img src={imagenExperiencia(experiencia)} alt={experiencia.nombre_experiencia} onError={usarImagenRespaldo} /></div>
            <span className="eyebrow">{experiencia.nombre_agencia?.toUpperCase()}</span>
            <h1 className="detalle-titulo">{experiencia.nombre_experiencia}</h1>
            <div className="detalle-datos">
              <span>⌖ {experiencia.ubicacion || 'Cartagena de Indias'}</span>
              <span>◷ {duracionTexto(experiencia.duracion_horas)}</span>
              {experiencia.capacidad_maxima && <span>☺ Hasta {cantidad(experiencia.capacidad_maxima, 'persona', 'personas')}</span>}
            </div>
          </section>

          <aside className="reserva-card">
            {confirmacion ? (
              <div className="confirmacion">
                <span className="confirmacion-icono">✓</span>
                <h2>{confirmacion.duplicada ? 'Tu reserva ya estaba registrada' : '¡Reserva registrada!'}</h2>
                <p>Reserva <b>#{confirmacion.id_reserva}</b> · {fecha(confirmacion.fecha)} · {hora(confirmacion.hora)}</p>
                <p>{cantidad(confirmacion.cantidad_personas, 'persona', 'personas')} · <b>{dinero(confirmacion.total)}</b></p>
                <p className="confirmacion-nota">Estado: Pendiente. {experiencia.nombre_agencia} te contactará para confirmar y coordinar el pago.</p>
                <Link className="button auth-submit" to="/mis-reservas">Ver en Mis reservas →</Link>
              </div>
            ) : (
              <>
                <div className="reserva-precio"><strong>{dinero(experiencia.precio_por_persona)}</strong><small> / persona</small></div>

                {!activa ? (
                  <p className="form-alert">Esta experiencia no está disponible por ahora.</p>
                ) : horarios.length === 0 ? (
                  <p className="form-alert">No hay horarios disponibles en este momento. Vuelve pronto.</p>
                ) : (
                  <>
                    <span className="reserva-label">Fecha</span>
                    <div className="chips">
                      {fechas.map((f) => (
                        <button key={f} type="button" className={f === fechaActiva ? 'chip activo' : 'chip'} onClick={() => { setFechaElegida(f); setIdHorario(''); setPersonas(1); }}>
                          {fecha(`${f}T12:00:00`)}
                        </button>
                      ))}
                    </div>

                    <span className="reserva-label">Horario</span>
                    <div className="chips">
                      {horariosDelDia.map((h) => (
                        <button key={h.id_disponibilidad} type="button" className={horario?.id_disponibilidad === h.id_disponibilidad ? 'chip activo' : 'chip'}
                          onClick={() => { setIdHorario(String(h.id_disponibilidad)); setPersonas(1); }}>
                          {hora(h.hora_inicio)}{h.hora_fin ? ` – ${hora(h.hora_fin)}` : ''} <small>{cantidad(h.cupos_disponibles, 'cupo', 'cupos')}</small>
                        </button>
                      ))}
                    </div>

                    <span className="reserva-label">Personas</span>
                    <div className="contador">
                      <button type="button" onClick={() => setPersonas(personasValidas - 1)} disabled={!horario || personasValidas <= 1} aria-label="Menos personas">−</button>
                      <b>{personasValidas}</b>
                      <button type="button" onClick={() => setPersonas(personasValidas + 1)} disabled={!horario || personasValidas >= maxPersonas} aria-label="Más personas">+</button>
                      {horario && <small>máx. {maxPersonas}</small>}
                    </div>

                    <div className="reserva-total">
                      <span>{personasValidas} × {dinero(experiencia.precio_por_persona)}</span>
                      <strong>{dinero(total)}</strong>
                    </div>

                    {politica && usuario?.rol === 'turista' && (
                      <label className="acepta-condiciones">
                        <input type="checkbox" checked={aceptaCondiciones} onChange={(e) => setAceptaCondiciones(e.target.checked)} />
                        <span>Leí y acepto las <a href="#condiciones">condiciones de cancelación</a> de {experiencia.nombre_agencia}.</span>
                      </label>
                    )}

                    {aviso && <div className="form-alert" role="alert">{aviso}</div>}

                    {usuario && usuario.rol !== 'turista' ? (
                      <p className="auth-note">Estás con una cuenta de {usuario.rol === 'empresa' ? 'empresa' : 'administrador'}. Las reservas del Marketplace se hacen con una cuenta de viajero; las empresas registran reservas internas desde su panel.</p>
                    ) : (
                      <button className="button auth-submit" onClick={reservar} disabled={enviando || (usuario && !horario) || (usuario && politica && !aceptaCondiciones)}>
                        {!usuario ? 'Inicia sesión para reservar' : enviando ? 'Reservando…' : 'Reservar'} <span>→</span>
                      </button>
                    )}
                    {!usuario && <p className="auth-footer">¿No tienes cuenta? <Link to="/registro">Regístrate</Link></p>}
                  </>
                )}
              </>
            )}
          </aside>

          <section className="detalle-info">
            <p className="detalle-descripcion">{experiencia.descripcion || 'El operador pronto agregará más detalles de esta experiencia.'}</p>

            <h2 className="detalle-subtitulo" id="condiciones">Condiciones</h2>
            <ul className="detalle-condiciones">
              <li><b>Operador:</b> {experiencia.nombre_agencia}.
                {(experiencia.telefono_agencia || experiencia.email_agencia) && <> Contacto: {[experiencia.telefono_agencia, experiencia.email_agencia].filter(Boolean).join(' · ')}.</>}</li>
              {experiencia.rnt_numero && (
                <li><b>RNT informado por el operador:</b> {experiencia.rnt_numero}{experiencia.rnt_vigente_hasta ? ` · vigencia declarada hasta ${fecha(`${String(experiencia.rnt_vigente_hasta).slice(0, 10)}T12:00:00`)}` : ''}.
                  {experiencia.rnt_vigente_hasta && !Number(experiencia.rnt_declarado_vigente) && ' La fecha declarada ya pasó.'} <small>Dato declarado por la empresa; TurisGo no lo ha verificado.</small></li>
              )}
              {experiencia.punto_encuentro && <li><b>Punto de encuentro:</b> {experiencia.punto_encuentro}</li>}
              {experiencia.incluye && <li><b>Incluye:</b> {experiencia.incluye}</li>}
              {experiencia.no_incluye && <li><b>No incluye:</b> {experiencia.no_incluye}</li>}
              {experiencia.restricciones && <li><b>Restricciones y recomendaciones:</b> {experiencia.restricciones}</li>}
              <li><b>Pago:</b> la reserva queda <i>Pendiente</i>; el operador registra tus pagos y verás el saldo en Mis reservas.</li>
              {politica ? (
                <>
                  <li><b>Cancelación{politica.configurada ? '' : ' (la empresa aún no publicó su política)'}:</b> {politica.texto}</li>
                  <li><b>Reservas sin confirmar:</b> si la empresa no la confirma ni registra un pago, la reserva vence a las {cantidad(politica.horas_vencimiento_pendiente, 'hora', 'horas')} y los cupos se liberan.</li>
                </>
              ) : (
                <li><b>Cancelación:</b> puedes cancelarla desde Mis reservas mientras esté pendiente o confirmada; los cupos se liberan.</li>
              )}
            </ul>
          </section>
        </div>
      </main>
    </div>
  );
}
