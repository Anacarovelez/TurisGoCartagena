import { useState } from 'react';
import ExperienciaForm from './ExperienciaForm';
import HorariosExperiencia from './HorariosExperiencia';
import { api } from '../services/api';
import { cantidad, dinero, horarioVencido } from '../utils/formato';

// Lleva la vista al panel recién abierto (útil en móvil)
const mostrarPanel = (id) => requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }));

// Catálogo de la agencia: experiencias (crear, editar, activar/desactivar).
// Nunca se eliminan: desactivar las retira del Marketplace y conserva el historial.
export default function CatalogoEmpresa({ experiencias, disponibilidades, puedeGestionar, onCambio }) {
  const [formulario, setFormulario] = useState(null); // null | 'nueva' | experiencia a editar
  const [mensaje, setMensaje] = useState('');
  const [error, setError] = useState('');
  const [procesando, setProcesando] = useState(null);
  const [filtro, setFiltro] = useState('Todas');
  const [horariosDe, setHorariosDe] = useState(null); // id de la experiencia cuyos horarios se gestionan

  const abrir = (valor) => { setFormulario(valor); setHorariosDe(null); setMensaje(''); setError(''); mostrarPanel('experiencias'); };
  const abrirHorarios = (id) => { setHorariosDe(id); setFormulario(null); setMensaje(''); setError(''); mostrarPanel('horarios'); };
  const experienciaHorarios = experiencias.find((e) => e.id_experiencia === horariosDe);

  const guardada = ({ nombre, editando }) => {
    setFormulario(null);
    setMensaje(editando ? `Cambios guardados en "${nombre}".` : `Experiencia "${nombre}" creada. Ahora prográmale horarios para que se pueda reservar.`);
    onCambio();
  };

  // Activar / desactivar: el PUT necesita la experiencia completa
  const cambiarEstado = async (e) => {
    const nuevo = e.estado_experiencia === 'Activa' ? 'Inactiva' : 'Activa';
    if (nuevo === 'Inactiva' && !window.confirm(`¿Desactivar "${e.nombre_experiencia}"?\n\nDejará de aparecer en el Marketplace y no se podrán hacer reservas nuevas. Las reservas y pagos existentes no cambian.`)) return;
    setProcesando(e.id_experiencia);
    setMensaje('');
    setError('');
    try {
      await api(`/api/tours/${e.id_experiencia}`, {
        method: 'PUT',
        body: {
          id_agencia: e.id_agencia,
          nombre_experiencia: e.nombre_experiencia,
          descripcion: e.descripcion,
          ubicacion: e.ubicacion,
          duracion_horas: e.duracion_horas,
          precio_por_persona: e.precio_por_persona,
          capacidad_maxima: e.capacidad_maxima,
          estado_experiencia: nuevo,
          imagen_url: e.imagen_url,
        },
      });
      setMensaje(`"${e.nombre_experiencia}" ahora está ${nuevo.toLowerCase()}.`);
      onCambio();
    } catch (err) {
      setError(err.message);
    } finally {
      setProcesando(null);
    }
  };

  const conteo = {
    Todas: experiencias.length,
    Activa: experiencias.filter((e) => e.estado_experiencia === 'Activa').length,
    Inactiva: experiencias.filter((e) => e.estado_experiencia !== 'Activa').length,
  };
  const visibles = experiencias.filter((e) => filtro === 'Todas' || (filtro === 'Activa' ? e.estado_experiencia === 'Activa' : e.estado_experiencia !== 'Activa'));

  return (
    <section className="dashboard-section" id="experiencias">
      <div className="dashboard-section-heading">
        <div><h2>Catálogo de experiencias</h2><p>{puedeGestionar ? 'Crea, edita y activa o desactiva las experiencias de tu agencia.' : 'Experiencias publicadas por tu agencia (solo consulta).'}</p></div>
        {puedeGestionar && !formulario && <button className="button button-small" onClick={() => abrir('nueva')}>＋ Nueva experiencia</button>}
      </div>

      {mensaje && <div className="form-success" role="status">{mensaje}</div>}
      {error && <div className="form-alert" role="alert">{error}</div>}

      {formulario && (
        <ExperienciaForm
          key={formulario === 'nueva' ? 'nueva' : formulario.id_experiencia}
          experiencia={formulario === 'nueva' ? null : formulario}
          onGuardada={guardada}
          onCancelar={() => setFormulario(null)}
        />
      )}

      {experienciaHorarios && (
        <HorariosExperiencia
          experiencia={experienciaHorarios}
          horarios={disponibilidades.filter((d) => d.id_experiencia === experienciaHorarios.id_experiencia)}
          puedeGestionar={puedeGestionar}
          onCambio={onCambio}
          onCerrar={() => setHorariosDe(null)}
        />
      )}

      {experiencias.length > 0 && (
        <div className="category-pills">
          {[['Todas', 'Todas'], ['Activa', 'Activas'], ['Inactiva', 'Inactivas']].map(([valor, texto]) => (
            <button key={valor} className={filtro === valor ? 'pill active' : 'pill'} onClick={() => setFiltro(valor)}>{texto} <small>{conteo[valor]}</small></button>
          ))}
        </div>
      )}

      {visibles.length === 0 ? (
        <div className="empty-state">
          <h3>{experiencias.length === 0 ? 'Aún no tienes experiencias' : 'No hay experiencias en este filtro'}</h3>
          <p>{experiencias.length === 0 && puedeGestionar ? 'Crea la primera con el botón "Nueva experiencia".' : 'Prueba con otro filtro.'}</p>
        </div>
      ) : (
        <div className="catalogo-grid">
          {visibles.map((e) => {
            const proximos = disponibilidades.filter((d) => d.id_experiencia === e.id_experiencia && d.estado_disponibilidad === 'Activa' && !horarioVencido(d));
            const activa = e.estado_experiencia === 'Activa';
            return (
              <article className={`catalogo-card${activa ? '' : ' inactiva'}`} key={e.id_experiencia}>
                <div className="catalogo-imagen">
                  {e.imagen_url ? <img src={e.imagen_url} alt={e.nombre_experiencia} loading="lazy" /> : <span>✦</span>}
                  <span className={`status-badge status-${activa ? 'confirmada' : 'cancelada'}`}>{e.estado_experiencia}</span>
                </div>
                <div className="catalogo-cuerpo">
                  <h3>{e.nombre_experiencia}</h3>
                  <p className="catalogo-meta">{[e.ubicacion, e.duracion_horas && `${Number(e.duracion_horas)} h`, e.capacidad_maxima && `Máx. ${cantidad(e.capacidad_maxima, 'persona', 'personas')}`].filter(Boolean).join(' · ') || 'Sin detalles'}</p>
                  <div className="catalogo-datos">
                    <div><small>Por persona</small><strong>{dinero(e.precio_por_persona)}</strong></div>
                    <div><small>Próximos horarios</small><strong>{proximos.length ? `${proximos.length} · ${cantidad(proximos.reduce((s, d) => s + Number(d.cupos_disponibles), 0), 'cupo', 'cupos')}` : '—'}</strong></div>
                  </div>
                  {activa && proximos.length === 0 && <small className="catalogo-aviso">Sin horarios futuros: no se puede reservar todavía.</small>}
                  <div className="catalogo-acciones">
                    <button className="link-accion" onClick={() => abrirHorarios(e.id_experiencia)}>Horarios</button>
                    {puedeGestionar && (
                      <>
                        <button className="link-accion" onClick={() => abrir(e)} disabled={procesando === e.id_experiencia}>Editar</button>
                        <button className={activa ? 'link-danger' : 'link-accion'} onClick={() => cambiarEstado(e)} disabled={procesando === e.id_experiencia}>
                          {procesando === e.id_experiencia ? 'Guardando…' : activa ? 'Desactivar' : 'Activar'}
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
