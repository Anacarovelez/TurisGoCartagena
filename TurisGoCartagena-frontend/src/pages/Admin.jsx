import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import CuentasAdmin from '../components/admin/CuentasAdmin';
import EmpresasAdmin from '../components/admin/EmpresasAdmin';
import SolicitudesAdmin from '../components/admin/SolicitudesAdmin';
import Notificaciones from '../components/Notificaciones';
import TablaDatos from '../components/ui/TablaDatos';
import { useAuth } from '../context/auth';
import { api } from '../services/api';
import { cantidad, claseFinanciera, dinero, fecha, hora, iniciales } from '../utils/formato';

const PESTANAS = [['resumen', '▦', 'Resumen'], ['empresas', '♜', 'Empresas'], ['cuentas', '♙', 'Cuentas'], ['experiencias', '✦', 'Experiencias'], ['reservas', '▤', 'Reservas']];
// Con la migración 004: solicitudes de los titulares de datos
const PESTANA_SOLICITUDES = ['solicitudes', '✉', 'Solicitudes de datos'];

// Panel del administrador de la plataforma (T20). Ve y gestiona todas las empresas
// y cuentas; experiencias y reservas se muestran solo para consulta.
export default function Admin() {
  const { usuario, logout } = useAuth();
  const navigate = useNavigate();
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState('');
  const [version, setVersion] = useState(0);
  const [pestana, setPestana] = useState('resumen');
  const [pendientes, setPendientes] = useState(null);   // null = sin la 004

  useEffect(() => {
    let vigente = true;
    Promise.all([api('/api/agencias'), api('/api/usuarios'), api('/api/tours/gestion'), api('/api/reservas')])
      .then(([agencias, u, tours, reservas]) => { if (vigente) { setDatos({ agencias, usuarios: u.usuarios, tours, reservas }); setError(''); } })
      .catch((err) => { if (vigente) setError(err.message); });
    api('/api/solicitudes-titular?estado=Recibida')
      .then((s) => { if (vigente) setPendientes(s.length); })
      .catch(() => { if (vigente) setPendientes(null); });
    return () => { vigente = false; };
  }, [version]);
  const pestanas = pendientes === null ? PESTANAS : [...PESTANAS, PESTANA_SOLICITUDES];

  const recargar = () => setVersion((v) => v + 1);
  const salir = () => { logout(); navigate('/'); };

  const contar = (lista, f) => lista.filter(f).length;
  const metricas = datos ? [
    { label: 'Empresas', value: datos.agencias.length, note: cantidad(contar(datos.agencias, (a) => a.estado_agencia === 'Activa'), 'activa', 'activas'), icon: '♜' },
    { label: 'Cuentas', value: datos.usuarios.length, note: `${contar(datos.usuarios, (u) => u.rol === 'empresa')} de empresa · ${cantidad(contar(datos.usuarios, (u) => u.rol === 'turista'), 'turista', 'turistas')} · ${contar(datos.usuarios, (u) => u.rol === 'admin')} admin`, icon: '♙' },
    { label: 'Experiencias', value: datos.tours.length, note: `${cantidad(contar(datos.tours, (t) => t.estado_experiencia === 'Activa' && t.estado_agencia === 'Activa'), 'visible', 'visibles')} en el Marketplace`, icon: '✦' },
    { label: 'Reservas', value: datos.reservas.length, note: `${cantidad(contar(datos.reservas, (r) => r.estado_reserva === 'Pendiente'), 'pendiente', 'pendientes')} · ${cantidad(contar(datos.reservas, (r) => r.estado_reserva === 'Confirmada'), 'confirmada', 'confirmadas')} · ${cantidad(contar(datos.reservas, (r) => r.estado_reserva === 'Cancelada'), 'cancelada', 'canceladas')}`, icon: '▤' },
    { label: 'Recaudado (pagos vigentes)', value: dinero(datos.reservas.reduce((s, r) => s + Number(r.pagado || 0), 0)), note: `Saldo por cobrar ${dinero(datos.reservas.filter((r) => r.estado_reserva !== 'Cancelada').reduce((s, r) => s + Number(r.saldo_pendiente || 0), 0))}`, icon: '$' },
  ] : [];

  const columnasExperiencias = [
    { clave: 'nombre', titulo: 'Experiencia', render: (t) => <><b>{t.nombre_experiencia}</b><small>{t.ubicacion || '—'}</small></> },
    { clave: 'empresa', titulo: 'Empresa', render: (t) => <>{t.nombre_agencia}{t.estado_agencia !== 'Activa' && <small className="aviso-texto">Empresa inactiva</small>}</> },
    { clave: 'precio', titulo: 'Precio', render: (t) => dinero(t.precio_por_persona) },
    { clave: 'estado', titulo: 'Estado', render: (t) => <span className={`status-badge status-${t.estado_experiencia === 'Activa' ? 'confirmada' : 'cancelada'}`}>{t.estado_experiencia}</span> },
  ];
  const columnasReservas = [
    { clave: 'id', titulo: '#', render: (r) => r.id_reserva },
    { clave: 'cliente', titulo: 'Cliente', render: (r) => <b>{r.nombre_cliente}</b> },
    { clave: 'experiencia', titulo: 'Experiencia', render: (r) => <>{r.nombre_experiencia}<small>{r.nombre_agencia}</small></> },
    { clave: 'fecha', titulo: 'Fecha', render: (r) => <>{fecha(r.fecha_experiencia)}<small>{hora(r.hora_inicio)}</small></> },
    { clave: 'total', titulo: 'Total', render: (r) => <>{dinero(r.total)}<small>Saldo {dinero(r.saldo_pendiente)}</small></> },
    { clave: 'pago', titulo: 'Pago', render: (r) => <span className={claseFinanciera(r.estado_financiero)}>{r.estado_financiero}</span> },
    { clave: 'canal', titulo: 'Canal', render: (r) => r.canal },
    { clave: 'estado', titulo: 'Estado', render: (r) => <span className={`status-badge status-${r.estado_reserva.toLowerCase()}`}>{r.estado_reserva}</span> },
  ];

  return (
    <div className="dashboard-page admin-page">
      <aside className="dashboard-sidebar">
        <Link className="logo sidebar-logo" to="/"><span className="logo-mark">T</span><span>TurisGo <b>Cartagena</b></span></Link>
        <span className="sidebar-label">ADMINISTRACIÓN</span>
        {pestanas.map(([clave, icono, texto]) => (
          <button key={clave} type="button" className={`side-link side-boton${pestana === clave ? ' selected' : ''}`} onClick={() => setPestana(clave)}>{icono} <span>{texto}{clave === 'solicitudes' && pendientes > 0 ? ` (${pendientes})` : ''}</span></button>
        ))}
        <Link className="side-link" to="/mi-cuenta">⚙ <span>Mi cuenta</span></Link>
        <div className="sidebar-bottom">
          <div className="operator-avatar admin-avatar">{iniciales(usuario.nombre)}</div>
          <div><b>{usuario.nombre}</b><small>Administrador de plataforma</small></div>
        </div>
        <button className="side-logout" onClick={salir}>⏻ Cerrar sesión</button>
      </aside>
      <main className="dashboard-main">
        <div className="dashboard-top"><div><span className="eyebrow">CENTRO DE CONTROL</span><h1>Administración</h1><p>Gestiona las empresas y cuentas de TurisGo Cartagena y supervisa su actividad.</p></div><div className="dashboard-top-acciones"><Notificaciones /><Link className="button button-light" to="/">← Ver portal público</Link></div></div>
        {pestana === 'resumen' && (
          <div className="admin-banner"><div><span className="admin-banner-label">TURISGO · GESTIÓN DE PLATAFORMA</span><h2>Todo conectado.<br /><em>Todo bajo control.</em></h2><p>Empresas, cuentas, catálogo y reservas de toda la plataforma.</p></div><div className="admin-orbit"><span>✦</span><i>✧</i></div></div>
        )}

        {error && <div className="form-alert" role="alert">{error}</div>}
        {!datos && !error && <p className="loading-inline">Cargando información de la plataforma…</p>}

        {datos && pestana === 'resumen' && (
          <>
            <section className="metric-grid">{metricas.map((m) => <article className="metric-card" key={m.label}><div className="metric-top"><span>{m.label}</span><i>{m.icon}</i></div><strong>{m.value}</strong><small>{m.note}</small></article>)}</section>
            <section className="dashboard-section">
              <div className="dashboard-section-heading"><div><h2>Empresas</h2><p>Actividad por empresa. Gestiónalas en la pestaña Empresas.</p></div></div>
              <TablaDatos
                columnas={[
                  { clave: 'nombre', titulo: 'Empresa', render: (a) => <b>{a.nombre_agencia}</b> },
                  { clave: 'cuentas', titulo: 'Cuentas activas', render: (a) => a.cuentas_activas },
                  { clave: 'experiencias', titulo: 'Experiencias', render: (a) => a.experiencias },
                  { clave: 'reservas', titulo: 'Reservas', render: (a) => a.reservas },
                  { clave: 'estado', titulo: 'Estado', render: (a) => <span className={`status-badge status-${a.estado_agencia === 'Activa' ? 'confirmada' : 'cancelada'}`}>{a.estado_agencia}</span> },
                ]}
                filas={datos.agencias}
                claveFila="id_agencia"
              />
            </section>
          </>
        )}
        {datos && pestana === 'empresas' && <section className="dashboard-section"><div className="dashboard-section-heading"><div><h2>Empresas</h2><p>Crea empresas, edita sus datos, actívalas o desactívalas y crea su cuenta administradora.</p></div></div><EmpresasAdmin agencias={datos.agencias} onCambio={recargar} /></section>}
        {datos && pestana === 'cuentas' && <section className="dashboard-section"><div className="dashboard-section-heading"><div><h2>Cuentas de usuario</h2><p>Todas las cuentas de la plataforma. Se activan o desactivan; nunca se eliminan.</p></div></div><CuentasAdmin usuarios={datos.usuarios} agencias={datos.agencias} yo={usuario.id_usuario} onCambio={recargar} conRecuperacion={pendientes !== null} /></section>}
        {datos && pestana === 'experiencias' && <section className="dashboard-section"><div className="dashboard-section-heading"><div><h2>Experiencias</h2><p>Catálogo de todas las empresas (consulta). Cada empresa gestiona el suyo.</p></div></div><TablaDatos columnas={columnasExperiencias} filas={datos.tours} claveFila="id_experiencia" claseFila={(t) => (t.estado_experiencia === 'Activa' && t.estado_agencia === 'Activa' ? '' : 'fila-inactiva')} vacio={{ titulo: 'Sin experiencias' }} /></section>}
        {pestana === 'solicitudes' && <section className="dashboard-section"><div className="dashboard-section-heading"><div><h2>Solicitudes de datos personales</h2><p>Consultas, actualizaciones, rectificaciones, supresiones, revocaciones y reclamos de los titulares.</p></div></div><SolicitudesAdmin /></section>}
        {datos && pestana === 'reservas' && <section className="dashboard-section"><div className="dashboard-section-heading"><div><h2>Reservas</h2><p>Reservas de todas las empresas con su estado financiero (consulta).</p></div></div><TablaDatos columnas={columnasReservas} filas={datos.reservas} claveFila="id_reserva" vacio={{ titulo: 'Sin reservas' }} /></section>}

        <p className="demo-note">Datos en tiempo real de la base de datos.</p>
      </main>
    </div>
  );
}
