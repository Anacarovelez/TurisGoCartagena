import { useState } from 'react';
import TablaDatos from '../ui/TablaDatos';
import { api } from '../../services/api';
import { fecha } from '../../utils/formato';
import { NOMBRE_ROL_EMPRESA } from '../../utils/permisos';

const ROL = { admin: 'Administrador de plataforma', empresa: 'Empresa', turista: 'Turista' };

// Cuentas de usuario de toda la plataforma: consultar, filtrar, activar y desactivar.
// Las cuentas no se eliminan. El backend impide desactivarse a sí mismo y dejar
// a una empresa sin administrador activo.
export default function CuentasAdmin({ usuarios, agencias, yo, onCambio, conRecuperacion = false }) {
  const [busqueda, setBusqueda] = useState('');
  const [rol, setRol] = useState('');
  const [estado, setEstado] = useState('');
  const [agencia, setAgencia] = useState('');
  const [mensaje, setMensaje] = useState('');
  const [error, setError] = useState('');
  const [procesando, setProcesando] = useState(null);

  const cambiarEstado = async (u) => {
    const nuevo = u.estado_usuario === 'Activo' ? 'Inactivo' : 'Activo';
    if (nuevo === 'Inactivo' && !window.confirm(`¿Desactivar la cuenta ${u.email}?\n\nNo podrá iniciar sesión y su sesión abierta se cerrará. Su historial se conserva.`)) return;
    setProcesando(u.id_usuario); setMensaje(''); setError('');
    try {
      await api(`/api/usuarios/${u.id_usuario}/estado`, { method: 'PATCH', body: { estado_usuario: nuevo } });
      setMensaje(`${u.email}: cuenta ${nuevo === 'Activo' ? 'activada' : 'desactivada'}.`);
      onCambio();
    } catch (err) {
      setError(err.message);
    } finally {
      setProcesando(null);
    }
  };

  // Soporte (migración 004): enlace temporal de recuperación para entregar al titular por un canal verificado
  const enlace = async (u) => {
    if (!window.confirm(`¿Generar un enlace de recuperación para ${u.email}? Vence en 30 minutos, sirve una vez e invalida los anteriores. Entrégalo solo al titular.`)) return;
    setProcesando(u.id_usuario); setMensaje(''); setError('');
    try {
      const r = await api(`/api/usuarios/${u.id_usuario}/enlace-recuperacion`, { method: 'POST' });
      setMensaje(`${u.email}: ${r.enlace}  —  ${r.mensaje}`);
    } catch (err) {
      setError(err.message);
    } finally {
      setProcesando(null);
    }
  };

  const t = busqueda.trim().toLowerCase();
  const visibles = usuarios.filter((u) =>
    (!t || `${u.nombre} ${u.email}`.toLowerCase().includes(t)) &&
    (!rol || u.rol === rol) && (!estado || u.estado_usuario === estado) &&
    (!agencia || String(u.id_agencia) === agencia));

  const columnas = [
    { clave: 'cuenta', titulo: 'Cuenta', render: (u) => <><b>{u.nombre}</b>{u.id_usuario === yo && <span className="chip-yo">Tú</span>}<small>{u.email}</small></> },
    { clave: 'rol', titulo: 'Rol', render: (u) => <>{ROL[u.rol] || u.rol}{u.rol_empresa && <small>{NOMBRE_ROL_EMPRESA[u.rol_empresa]}</small>}</> },
    { clave: 'empresa', titulo: 'Empresa', render: (u) => u.nombre_agencia || '—' },
    { clave: 'acceso', titulo: 'Último acceso', render: (u) => (u.ultimo_acceso ? fecha(u.ultimo_acceso) : 'Nunca') },
    { clave: 'estado', titulo: 'Estado', render: (u) => <span className={`status-badge status-${u.estado_usuario === 'Activo' ? 'confirmada' : 'cancelada'}`}>{u.estado_usuario}</span> },
  ];

  return (
    <>
      <div className="admin-filtros">
        <input type="search" placeholder="Buscar por nombre o correo" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} aria-label="Buscar cuentas" />
        <select value={rol} onChange={(e) => setRol(e.target.value)} aria-label="Rol"><option value="">Todos los roles</option>{Object.entries(ROL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <select value={agencia} onChange={(e) => setAgencia(e.target.value)} aria-label="Empresa"><option value="">Todas las empresas</option>{agencias.map((a) => <option key={a.id_agencia} value={a.id_agencia}>{a.nombre_agencia}</option>)}</select>
        <select value={estado} onChange={(e) => setEstado(e.target.value)} aria-label="Estado"><option value="">Activas e inactivas</option><option>Activo</option><option>Inactivo</option></select>
        <small>{visibles.length} de {usuarios.length}</small>
      </div>
      {mensaje && <div className="form-success" role="status">{mensaje}</div>}
      {error && <div className="form-alert" role="alert">{error}</div>}
      <p className="nota-form">Las cuentas de empresa se crean desde la pestaña Empresas («Crear cuenta») o por la propia empresa en su sección Equipo.</p>
      <TablaDatos
        columnas={columnas}
        filas={visibles}
        claveFila="id_usuario"
        claseFila={(u) => (u.estado_usuario === 'Activo' ? '' : 'fila-inactiva')}
        vacio={{ titulo: 'Sin cuentas', texto: 'Ninguna coincide con los filtros.' }}
        acciones={(u) => (u.id_usuario === yo ? <small>Tu cuenta</small> : (
          <>
            {conRecuperacion && u.estado_usuario === 'Activo' && <button className="link-accion" disabled={procesando === u.id_usuario} onClick={() => enlace(u)}>Enlace de recuperación</button>}
            <button className={u.estado_usuario === 'Activo' ? 'link-danger' : 'link-accion'} disabled={procesando === u.id_usuario} onClick={() => cambiarEstado(u)}>
              {u.estado_usuario === 'Activo' ? 'Desactivar' : 'Activar'}
            </button>
          </>
        ))}
      />
    </>
  );
}
