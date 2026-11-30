import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import CatalogoEmpresa from '../components/CatalogoEmpresa';
import ClientesEmpresa from '../components/ClientesEmpresa';
import EquipoEmpresa from '../components/EquipoEmpresa';
import FlotaEmpresa from '../components/flota/FlotaEmpresa';
import NuevaReservaForm from '../components/NuevaReservaForm';
import ReservaPagos from '../components/ReservaPagos';
import MiEmpresa from '../components/MiEmpresa';
import ReportesEmpresa from '../components/ReportesEmpresa';
import Notificaciones from '../components/Notificaciones';
import { useAuth } from '../context/auth';
import { api } from '../services/api';
import { cantidad, claseFinanciera, dinero, fecha, fechaHora, hora, iniciales } from '../utils/formato';
import { NOMBRE_ROL_EMPRESA, puede } from '../utils/permisos';
import { seccionesPanel } from '../utils/panelEmpresa';

const CANALES = ['Marketplace', 'WhatsApp', 'Llamada', 'Venta directa', 'Otro', 'No registrado'];
const claseCanal = (canal) => `canal-badge canal-${String(canal).toLowerCase().replace(/\s+/g, '-')}`;

export default function Empresa() {
  const { usuario, logout } = useAuth();
  const navigate = useNavigate();
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState('');
  const [version, setVersion] = useState(0);
  const [mostrarForm, setMostrarForm] = useState(false);
  const [mensaje, setMensaje] = useState('');
  const [canalFiltro, setCanalFiltro] = useState('Todos');
  const [reservaPagos, setReservaPagos] = useState(null);

  const puedeCrear = puede(usuario, 'reservas.crear');
  const puedeVerPagos = puede(usuario, 'pagos.ver');
  const puedeGestionar = puede(usuario, 'reservas.gestionar');
  const puedeCatalogo = puede(usuario, 'catalogo.gestionar');
  const puedeVerEquipo = puede(usuario, 'empleados.ver');
  const puedeVerFlota = puede(usuario, 'flota.ver');
  const puedeGestionarEquipo = puede(usuario, 'empleados.gestionar');
  const [procesando, setProcesando] = useState(null);

  // Confirmar / completar / cancelar (cancelar libera los cupos)
  const cambiarEstado = async (r, accion) => {
    // Cancelar exige motivo (se guarda con el responsable y la fecha) y libera los cupos
    let motivo;
    if (accion === 'Cancelada') {
      motivo = window.prompt(`Motivo de la cancelación de la reserva #${r.id_reserva} de ${r.nombre_cliente} (mínimo 5 caracteres). Se liberará${r.cantidad_personas === 1 ? '' : 'n'} ${cantidad(r.cantidad_personas, 'cupo', 'cupos')}.`);
      if (motivo === null) return;
    }
    setProcesando(r.id_reserva);
    setError('');
    setMensaje('');   // B4: el aviso anterior no debe quedar junto al de esta acción
    try {
      let aviso = '';
      if (accion === 'Cancelada') aviso = (await api(`/api/reservas/${r.id_reserva}`, { method: 'DELETE', body: { motivo } })).aviso || '';
      else await api(`/api/reservas/${r.id_reserva}`, { method: 'PUT', body: { estado_reserva: accion } });
      setMensaje(`Reserva #${r.id_reserva}: ${accion.toLowerCase()}.${aviso ? ` ${aviso}.` : ''}`);
      setVersion((v) => v + 1);
    } catch (err) {
      setError(err.message);
    } finally {
      setProcesando(null);
    }
  };
  const puedeVerClientes = puede(usuario, 'clientes.ver');
  // Secciones según el rol: el conductor, por ejemplo, solo ve Flota
  const secciones = seccionesPanel(usuario);
  const verReservas = secciones.reservas;
  const verCatalogo = secciones.catalogo;

  useEffect(() => {
    // El backend filtra reservas, clientes y agencia por la empresa del usuario.
    // Experiencias y disponibilidades son públicas: se filtran aquí por id_agencia.
    // Solo se pide lo que el rol puede ver (un 403 dejaría todo el panel en error).
    Promise.all([
      verReservas ? api('/api/reservas') : Promise.resolve([]),
      // Catálogo completo de la empresa (incluye inactivas): endpoint de gestión
      verCatalogo ? api('/api/tours/gestion') : Promise.resolve([]),
      verCatalogo ? api('/api/disponibilidades', { auth: false }) : Promise.resolve([]),
      api('/api/agencias'),
      puedeVerClientes ? api('/api/clientes') : Promise.resolve({ clientes: [] }),
    ])
      .then(([reservas, tours, disponibilidades, agencias, clientes]) => {
        setDatos({
          reservas,
          experiencias: tours.filter((t) => t.id_agencia === usuario.id_agencia),
          disponibilidades: disponibilidades.filter((d) => d.id_agencia === usuario.id_agencia),
          agencia: agencias[0] || null,
          clientes: clientes.clientes || [],
        });
      })
      .catch((err) => setError(err.message));
  }, [usuario.id_agencia, puedeVerClientes, verReservas, verCatalogo, version]);

  const salir = () => {
    logout();
    navigate('/');
  };

  const reservaCreada = (r) => {
    setMostrarForm(false);
    setMensaje(`Reserva #${r.id_reserva} registrada por ${r.canal}: ${cantidad(r.cantidad_personas, 'persona', 'personas')}, ${dinero(r.total)}.${r.cliente_nuevo ? ' El cliente quedó en tu cartera.' : ''}`);
    setCanalFiltro('Todos');
    setVersion((v) => v + 1);
  };

  const nombreAgencia = datos?.agencia?.nombre_agencia || 'Tu empresa';
  const reservasActivas = datos?.reservas.filter((r) => !['Cancelada', 'Vencida'].includes(r.estado_reserva)) || [];

  const conteoCanales = useMemo(() => {
    const conteo = {};
    for (const r of datos?.reservas || []) conteo[r.canal] = (conteo[r.canal] || 0) + 1;
    return conteo;
  }, [datos]);

  const reservasFiltradas = (datos?.reservas || []).filter((r) => canalFiltro === 'Todos' || r.canal === canalFiltro);

  const metrics = datos ? [
    {
      label: 'Reservas recibidas',
      value: datos.reservas.length,
      change: `${cantidad(datos.reservas.filter((r) => r.estado_reserva === 'Pendiente').length, 'pendiente', 'pendientes')} · ${cantidad(datos.reservas.filter((r) => !['Marketplace', 'No registrado'].includes(r.canal)).length, 'interna', 'internas')}`,
      icon: '↗',
    },
    {
      label: 'Experiencias activas',
      value: datos.experiencias.filter((e) => e.estado_experiencia === 'Activa').length,
      change: `${datos.experiencias.length} en total en tu catálogo`,
      icon: '✦',
    },
    {
      label: 'Recaudado',
      value: dinero(datos.reservas.reduce((suma, r) => suma + Number(r.pagado || 0), 0)),
      change: `Saldo por cobrar ${dinero(reservasActivas.reduce((suma, r) => suma + Number(r.saldo_pendiente || 0), 0))}`,
      icon: '$',
    },
  ] : [];

  return (
    <div className="dashboard-page">
      <aside className="dashboard-sidebar">
        <Link className="logo sidebar-logo" to="/"><span className="logo-mark">T</span><span>TurisGo <b>Cartagena</b></span></Link>
        <span className="sidebar-label">MENÚ PRINCIPAL</span>
        <a className="side-link selected" href="#resumen">▦ <span>Resumen</span></a>
        {verReservas && <a className="side-link" href="#reservas">▤ <span>Reservas</span></a>}
        {puedeVerClientes && <a className="side-link" href="#clientes">♙ <span>Clientes</span></a>}
        {verCatalogo && <a className="side-link" href="#experiencias">✦ <span>Catálogo</span></a>}
        {puedeVerFlota && <a className="side-link" href="#flota">⛟ <span>Flota</span></a>}
        {puedeVerEquipo && <a className="side-link" href="#equipo">☷ <span>Equipo</span></a>}
        {puede(usuario, 'reportes.ver') && <a className="side-link" href="#reportes">◔ <span>Reportes</span></a>}
        <Link className="side-link" to="/mi-cuenta">⚙ <span>Mi cuenta</span></Link>
        <div className="sidebar-bottom">
          <div className="operator-avatar">{iniciales(nombreAgencia)}</div>
          <div><b>{nombreAgencia}</b><small>{usuario.nombre} · {NOMBRE_ROL_EMPRESA[usuario.rol_empresa] || 'Empresa'}</small></div>
        </div>
        <button className="side-logout" onClick={salir}>⏻ Cerrar sesión</button>
      </aside>
      <main className="dashboard-main" id="resumen">
        {/* C1: el texto depende de lo que el rol puede ver; quien no ve reservas (conductor) solo consulta transporte */}
        <div className="dashboard-top"><div><span className="eyebrow">ESPACIO DEL OPERADOR</span><h1>Panel de empresa</h1><p>{verReservas ? `Administra la operación de ${nombreAgencia} desde un solo lugar.` : `Opera tus servicios de transporte en ${nombreAgencia}.`}</p></div><div className="dashboard-top-acciones"><Notificaciones /><Link className="button" to="/">← Volver al portal</Link></div></div>
        <div className="welcome-banner"><div><span>¡Hola, {usuario.nombre.split(' ')[0]}!</span>
          {verReservas
            ? <><h2>Haz crecer tus experiencias.</h2><p>Reservas del Marketplace y de tus canales directos, en un solo lugar.</p></>
            : <><h2>Tus servicios, bien organizados.</h2><p>{usuario.rol_empresa === 'conductor' ? 'Confirma o rechaza tus asignaciones, inícialas, finalízalas y reporta novedades.' : 'Consulta los servicios de transporte programados y los vehículos y conductores asignados.'}</p></>}
        </div><div className="welcome-art">{verReservas ? '✦' : '⛟'}</div></div>

        {error && <div className="form-alert" role="alert">{error}</div>}
        {!datos && !error && <p className="loading-inline">Cargando información de tu empresa…</p>}

        {datos && (
          <>
            {verReservas && <section className="metric-grid">{metrics.map(m => <article className="metric-card" key={m.label}><div className="metric-top"><span>{m.label}</span><i>{m.icon}</i></div><strong>{m.value}</strong><small>{m.change}</small></article>)}</section>}

            {verReservas && <section className="dashboard-section" id="reservas">
              <div className="dashboard-section-heading">
                <div><h2>Reservas</h2><p>Del Marketplace y registradas por tu equipo. Comparten los mismos cupos.</p></div>
                {puedeCrear && !mostrarForm && (
                  <button className="button button-small" onClick={() => { setMostrarForm(true); setMensaje(''); setError(''); setReservaPagos(null); }}>＋ Nueva reserva</button>
                )}
              </div>

              {mensaje && <div className="form-success">{mensaje}</div>}

              {reservaPagos && (
                <ReservaPagos
                  key={reservaPagos.id_reserva}
                  reserva={reservaPagos}
                  onCambio={() => setVersion((v) => v + 1)}
                  onCerrar={() => setReservaPagos(null)}
                />
              )}

              {mostrarForm && (
                <NuevaReservaForm
                  experiencias={datos.experiencias.filter((e) => e.estado_experiencia === 'Activa')}
                  disponibilidades={datos.disponibilidades}
                  clientes={datos.clientes}
                  onCreada={reservaCreada}
                  onCancelar={() => setMostrarForm(false)}
                />
              )}

              <div className="category-pills">
                {['Todos', ...CANALES.filter((c) => conteoCanales[c])].map((c) => (
                  <button key={c} className={canalFiltro === c ? 'pill active' : 'pill'} onClick={() => setCanalFiltro(c)}>
                    {c} <small>{c === 'Todos' ? datos.reservas.length : conteoCanales[c]}</small>
                  </button>
                ))}
              </div>

              {reservasFiltradas.length === 0 ? (
                <div className="empty-state"><h3>No hay reservas{canalFiltro !== 'Todos' ? ` por ${canalFiltro}` : ''}</h3><p>Cuando un viajero reserve o tu equipo registre una venta, aparecerá aquí.</p></div>
              ) : (
                <div className="table-wrap">
                  {/* 6 columnas que agrupan datos relacionados; en móvil cada reserva es una tarjeta (tabla-movil) */}
                  <table className="data-table tabla-movil tabla-reservas">
                    <thead><tr><th>Reserva</th><th>Fecha</th><th>Cuenta</th><th>Canal</th><th>Estado</th><th aria-label="Acciones" /></tr></thead>
                    <tbody>
                      {reservasFiltradas.map((r) => (
                        <tr key={r.id_reserva}>
                          <td data-label="Reserva"><b>#{r.id_reserva} · {r.nombre_cliente}</b><small>{r.nombre_experiencia}</small></td>
                          <td data-label="Fecha">{fecha(r.fecha_experiencia)}<small>{hora(r.hora_inicio)} · {r.cantidad_personas} persona{r.cantidad_personas === 1 ? '' : 's'}</small></td>
                          <td data-label="Cuenta">
                            <b>{dinero(r.total)}</b>
                            <small>Saldo {dinero(r.saldo_pendiente)}{r.pagado > 0 ? ` · Pagado ${dinero(r.pagado)}` : ''}</small>
                            <span className={claseFinanciera(r.estado_financiero)}>{r.estado_financiero}</span>
                          </td>
                          <td data-label="Canal">
                            <span className={claseCanal(r.canal)}>{r.canal}</span>
                            <small>{r.canal === 'Marketplace' ? 'El viajero' : `Registró: ${r.creado_por_nombre || '—'}`}</small>
                          </td>
                          <td data-label="Estado"><span className={`status-badge status-${r.estado_reserva.toLowerCase()}`}>{r.estado_reserva}</span>
                            {r.estado_reserva === 'Pendiente' && r.vence_en && <small>Vence {fechaHora(r.vence_en)}</small>}
                            {r.motivo_cancelacion && <small title={r.cancelado_por_nombre ? `Por ${r.cancelado_por_nombre}` : 'Automática'}>{r.motivo_cancelacion}</small>}</td>
                          <td className="cell-actions acciones-reserva">
                            {puedeGestionar && r.estado_reserva === 'Pendiente' && (
                              <button className="link-accion" disabled={procesando === r.id_reserva} onClick={() => cambiarEstado(r, 'Confirmada')}>Confirmar</button>
                            )}
                            {puedeGestionar && r.estado_reserva === 'Confirmada' && (
                              <button className="link-accion" disabled={procesando === r.id_reserva} onClick={() => cambiarEstado(r, 'Completada')}>Completar</button>
                            )}
                            {puedeVerPagos && <button className="link-accion" onClick={() => { setReservaPagos(r); setMostrarForm(false); setMensaje(''); setError(''); }}>Pagos</button>}
                            {puedeGestionar && ['Pendiente', 'Confirmada'].includes(r.estado_reserva) && (
                              <button className="link-danger" disabled={procesando === r.id_reserva} onClick={() => cambiarEstado(r, 'Cancelada')}>Cancelar</button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>}

            {puedeVerClientes && <ClientesEmpresa version={version} />}

            {verCatalogo && (
              <CatalogoEmpresa
                experiencias={datos.experiencias}
                disponibilidades={datos.disponibilidades}
                puedeGestionar={puedeCatalogo}
                onCambio={() => setVersion((v) => v + 1)}
              />
            )}

            {puedeVerFlota && <FlotaEmpresa usuario={usuario} />}

            {puedeVerEquipo && <EquipoEmpresa usuario={usuario} puedeGestionar={puedeGestionarEquipo} />}

            {puede(usuario, 'reportes.ver') && <ReportesEmpresa />}

            {(verReservas || puede(usuario, 'agencia.editar')) && <MiEmpresa puedeEditar={puede(usuario, 'agencia.editar')} />}
          </>
        )}

        <p className="demo-note">Datos en tiempo real de la base de datos.</p>
      </main>
    </div>
  );
}
