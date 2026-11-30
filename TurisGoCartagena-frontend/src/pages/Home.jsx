import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import SiteHeader from '../components/SiteHeader';
import { api } from '../services/api';
import { dinero, fecha } from '../utils/formato';
import { imagenExperiencia, usarImagenRespaldo } from '../utils/imagenesCartagena';

const ANIO_ACTUAL = new Date().getFullYear();

const duracionTexto = (horas) => {
  const h = Number(horas);
  if (!h) return 'Duración por confirmar';
  return `${h % 1 === 0 ? h : h.toFixed(1)} ${h === 1 ? 'hora' : 'horas'}`;
};

export default function Home() {
  const location = useLocation();
  const [tours, setTours] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');

  const [intento, setIntento] = useState(0);

  useEffect(() => {
    api('/api/tours', { auth: false })
      // El backend ya entrega solo experiencias activas de empresas activas; el filtro se conserva por seguridad
      .then((datos) => setTours(datos.filter((t) => t.estado_experiencia === 'Activa' && t.estado_agencia === 'Activa')))
      .catch((err) => setError(err.message))
      .finally(() => setCargando(false));
  }, [intento]);

  const reintentar = () => {
    setCargando(true);
    setError('');
    setIntento((n) => n + 1);
  };

  // Permite enlazar a /#experiencias desde otras páginas
  useEffect(() => {
    if (!cargando && location.hash) {
      document.getElementById(location.hash.slice(1))?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [cargando, location.hash]);

  const filtered = useMemo(() => {
    const texto = search.toLowerCase();
    return tours.filter((t) =>
      `${t.nombre_experiencia} ${t.descripcion || ''} ${t.ubicacion || ''} ${t.nombre_agencia}`
        .toLowerCase()
        .includes(texto)
    );
  }, [tours, search]);

  return (
    <div className="public-page">
      <SiteHeader conNavegacion />

      <main>
        <section className="hero">
          <div className="hero-photo" />
          <div className="hero-content">
            <span className="eyebrow"><span className="eyebrow-dot" /> TU PRÓXIMA HISTORIA COMIENZA AQUÍ</span>
            <h1>Cartagena se vive<br /><em>a tu manera.</em></h1>
            <p>Encuentra experiencias auténticas, descubre el Caribe y reserva directamente con operadores locales.</p>
            <a className="button hero-button" href="#experiencias">Descubrir experiencias <span>→</span></a>
            <div className="hero-proof"><div className="avatar-stack"><span>V</span><span>C</span><span>M</span></div><span><b>Experiencias locales</b><small>Conoce Cartagena más allá de lo típico</small></span></div>
          </div>
          <div className="hero-note"><span className="note-icon">✦</span><span><b>El Caribe te espera</b><small>Sol, mar y cultura en un solo lugar</small></span></div>
        </section>

        <section className="search-section" aria-label="Buscar experiencias">
          <div className="search-intro"><span className="search-icon">⌕</span><div><b>¿Qué te gustaría hacer?</b><small>Busca por tour, lugar u operador</small></div></div>
          <input aria-label="Buscar experiencias" value={search} onChange={e => setSearch(e.target.value)} placeholder="Ej. Islas del Rosario, paseo en lancha..." />
          <button className="button" onClick={() => document.getElementById('experiencias')?.scrollIntoView({ behavior: 'smooth' })}>Buscar tours <span>→</span></button>
        </section>

        <section className="experiences section-wrap" id="experiencias">
          <div className="section-heading">
            <div><span className="eyebrow">ESCOGE TU PLAN</span><h2>Experiencias que <em>enamoran</em></h2><p>Planes de operadores locales para que disfrutes Cartagena a tu ritmo.</p></div>
            {!cargando && !error && <span className="section-count">{String(filtered.length).padStart(2, '0')} {filtered.length === 1 ? 'experiencia' : 'experiencias'}</span>}
          </div>

          <div className="tour-grid-spacer" />

          {cargando && <p className="loading-inline">Cargando experiencias…</p>}

          {error && (
            <div className="empty-state">
              <h3>No pudimos cargar las experiencias</h3>
              <p>{error}</p>
              <button className="button" onClick={reintentar}>Reintentar</button>
            </div>
          )}

          {!cargando && !error && (
            <>
              <div className="tour-grid">{filtered.map(t => (
                <article className="tour-card" key={t.id_experiencia}>
                  <Link className="tour-image" to={`/experiencias/${t.id_experiencia}`}>
                    <img src={imagenExperiencia(t)} alt={t.nombre_experiencia} loading="lazy" onError={usarImagenRespaldo} />
                    <span className="tour-tag">{t.nombre_agencia}</span>
                  </Link>
                  <div className="tour-body">
                    <div className="tour-location">⌖ {t.ubicacion || 'Cartagena de Indias'}</div>
                    <h3><Link className="tour-link" to={`/experiencias/${t.id_experiencia}`}>{t.nombre_experiencia}</Link></h3>
                    <p>{t.descripcion || 'Pronto tendremos más detalles de esta experiencia.'}</p>
                    <div className="tour-meta"><span>◷ {duracionTexto(t.duracion_horas)}</span>
                      {t.horarios_reservables === undefined ? <span>Desde</span>
                        : Number(t.horarios_reservables) === 0 ? <span className="tour-sin-horarios">Sin horarios disponibles</span>
                          : <span>Próximo: {fecha(t.proximo_horario)}</span>}</div>
                    <div className="tour-bottom">
                      <strong>{dinero(t.precio_por_persona)} <small>/ persona</small></strong>
                      <Link aria-label={`Ver y reservar ${t.nombre_experiencia}`} to={`/experiencias/${t.id_experiencia}`} className="arrow-button">↗</Link>
                    </div>
                  </div>
                </article>
              ))}</div>

              {filtered.length === 0 && (
                <div className="empty-state">
                  {tours.length === 0 ? (
                    <><h3>Aún no hay experiencias publicadas</h3><p>Vuelve pronto: los operadores están preparando sus planes.</p></>
                  ) : (
                    <><h3>No encontramos ese plan</h3><p>Prueba con otra búsqueda.</p><button className="button" onClick={() => setSearch('')}>Ver todas las experiencias</button></>
                  )}
                </div>
              )}
            </>
          )}
        </section>

        <section className="how-section section-wrap" id="como-funciona"><div><span className="eyebrow">FÁCIL, DIRECTO Y LOCAL</span><h2>Tu aventura, en <em>tres pasos.</em></h2></div><div className="steps-grid"><article><span>01</span><h3>Explora</h3><p>Encuentra planes que se adapten a tu viaje.</p></article><article><span>02</span><h3>Elige</h3><p>Compara experiencias y conoce sus detalles.</p></article><article><span>03</span><h3>Reserva</h3><p>Elige fecha, horario y personas, y reserva con el operador.</p></article></div></section>
      </main>

      <footer className="site-footer"><a className="logo" href="/"><span className="logo-mark">T</span><span>TurisGo <b>Cartagena</b></span></a><p>Conectamos viajeros con experiencias locales auténticas.</p><span>© {ANIO_ACTUAL} TurisGo Cartagena</span></footer>
    </div>
  );
}
