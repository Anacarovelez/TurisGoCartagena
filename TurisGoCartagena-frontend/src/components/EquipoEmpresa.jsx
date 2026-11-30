import { useEffect, useState } from 'react';
import AccesoCampos from './AccesoCampos';
import EmpleadoForm from './EmpleadoForm';
import { api } from '../services/api';
import { fecha } from '../utils/formato';
import { NOMBRE_ROL_EMPRESA, ROL_POR_CARGO, ROLES_EMPRESA, validarAcceso } from '../utils/permisos';

// Equipo de la agencia: empleados, su rol en el sistema y su acceso.
// Solo quien tiene empleados.gestionar (administrador) ve las acciones; el backend lo vuelve a verificar.
export default function EquipoEmpresa({ usuario, puedeGestionar }) {
  const [empleados, setEmpleados] = useState(null);
  const [version, setVersion] = useState(0);
  const [error, setError] = useState('');
  const [mensaje, setMensaje] = useState({ texto: '', aviso: '' });
  const [nuevo, setNuevo] = useState(false);
  const [filtro, setFiltro] = useState('Activo');
  const [accesoPara, setAccesoPara] = useState(null);      // empleado al que se da acceso
  const [acc, setAcc] = useState({ email: '', password: '', rol_empresa: '' });
  const [rolEdit, setRolEdit] = useState(null);            // { id, valor }
  const [procesando, setProcesando] = useState(null);

  useEffect(() => {
    let vigente = true;
    api('/api/empleados')
      .then((d) => { if (vigente) { setEmpleados(d); setError(''); } })
      .catch((err) => { if (vigente) setError(err.message); });
    return () => { vigente = false; };
  }, [version]);

  const recargar = (msg) => { setMensaje(msg); setVersion((v) => v + 1); };
  const limpiar = () => { setMensaje({ texto: '', aviso: '' }); setError(''); };

  const ejecutar = async (id, ruta, metodo, cuerpo, exito) => {
    setProcesando(id);
    limpiar();
    try {
      const r = await api(ruta, { method: metodo, body: cuerpo });
      recargar({ texto: exito(r), aviso: '' });
      return true;
    } catch (err) {
      setError(err.datos?.errores?.length ? err.datos.errores.join(' · ') : err.message);
      return false;
    } finally {
      setProcesando(null);
    }
  };

  const abrirAcceso = (e) => {
    limpiar();
    setRolEdit(null);
    setAccesoPara(e);
    setAcc({ email: e.email || '', password: '', rol_empresa: ROL_POR_CARGO[e.cargo] || '' });
  };

  const guardarAcceso = async (ev) => {
    ev.preventDefault();
    const errores = validarAcceso(acc);
    if (errores.length) { setError(errores.join(' · ')); return; }
    const ok = await ejecutar(accesoPara.id_empleado, `/api/empleados/${accesoPara.id_empleado}/acceso`, 'POST',
      { email: acc.email.trim(), password: acc.password, rol_empresa: acc.rol_empresa },
      (r) => `${accesoPara.nombres} ${accesoPara.apellidos} ya puede iniciar sesión con ${r.email} como ${NOMBRE_ROL_EMPRESA[r.rol_empresa]}.`);
    if (ok) setAccesoPara(null);
  };

  const guardarRol = async (e) => {
    const ok = await ejecutar(e.id_empleado, `/api/empleados/${e.id_empleado}/rol`, 'PATCH', { rol_empresa: rolEdit.valor },
      (r) => `${e.nombres} ${e.apellidos}: ${NOMBRE_ROL_EMPRESA[r.rol_empresa]}${r.rol_anterior ? ` (antes ${NOMBRE_ROL_EMPRESA[r.rol_anterior]})` : ''}. Aplica desde su próxima acción.`);
    if (ok) setRolEdit(null);
  };

  const cambiarEstado = (e) => {
    const nuevoEstado = e.estado_empleado === 'Activo' ? 'Inactivo' : 'Activo';
    if (nuevoEstado === 'Inactivo' && !window.confirm(`¿Desactivar a ${e.nombres} ${e.apellidos}?\n\n${e.id_usuario ? 'Perderá el acceso al sistema de inmediato. ' : ''}Su historial (reservas, pagos registrados) se conserva y podrás reactivarlo cuando quieras.`)) return;
    ejecutar(e.id_empleado, `/api/empleados/${e.id_empleado}/estado`, 'PATCH', { estado_empleado: nuevoEstado },
      () => `${e.nombres} ${e.apellidos} ${nuevoEstado === 'Activo' ? 'fue reactivado' : 'fue desactivado'}${e.id_usuario ? (nuevoEstado === 'Activo' ? ' y recuperó su acceso' : ' y su acceso quedó bloqueado') : ''}.`);
  };

  const lista = empleados || [];
  const conteo = { Activo: lista.filter((e) => e.estado_empleado === 'Activo').length, Inactivo: lista.filter((e) => e.estado_empleado !== 'Activo').length, Todos: lista.length };
  const visibles = lista.filter((e) => filtro === 'Todos' || e.estado_empleado === filtro);

  return (
    <section className="dashboard-section" id="equipo">
      <div className="dashboard-section-heading">
        <div><h2>Equipo</h2><p>{puedeGestionar ? 'Registra empleados, asígnales un rol y controla su acceso al sistema.' : 'Personas de tu agencia y su rol (solo consulta).'}</p></div>
        {puedeGestionar && !nuevo && <button className="button button-small" onClick={() => { limpiar(); setAccesoPara(null); setNuevo(true); }}>＋ Nuevo empleado</button>}
      </div>

      {mensaje.texto && <div className="form-success" role="status">{mensaje.texto}</div>}
      {mensaje.aviso && <div className="form-alert" role="status">{mensaje.aviso}</div>}
      {error && <div className="form-alert" role="alert">{error}</div>}

      {nuevo && <EmpleadoForm onGuardado={(m) => { setNuevo(false); recargar({ texto: m.texto || '', aviso: m.aviso || '' }); }} onCancelar={() => setNuevo(false)} />}

      {accesoPara && (
        <form className="panel-card" onSubmit={guardarAcceso} noValidate>
          <div className="panel-card-heading">
            <div><h2>Dar acceso: {accesoPara.nombres} {accesoPara.apellidos}</h2><p>Cargo {accesoPara.cargo}. Podrá iniciar sesión con este correo y contraseña.</p></div>
            <button type="button" className="link-danger" onClick={() => setAccesoPara(null)}>Cerrar</button>
          </div>
          <AccesoCampos valores={acc} onCambio={setAcc} />
          <div className="panel-card-footer">
            <small className="nota-form">Comparte la contraseña inicial por un canal seguro.</small>
            <button className="button" disabled={procesando === accesoPara.id_empleado}>Crear acceso <span>→</span></button>
          </div>
        </form>
      )}

      {empleados && (
        <div className="category-pills">
          {[['Activo', 'Activos'], ['Inactivo', 'Inactivos'], ['Todos', 'Todos']].map(([v, t]) => (
            <button key={v} className={filtro === v ? 'pill active' : 'pill'} onClick={() => setFiltro(v)}>{t} <small>{conteo[v]}</small></button>
          ))}
        </div>
      )}

      {!empleados && !error && <p className="loading-inline">Cargando equipo…</p>}
      {empleados && visibles.length === 0 && (
        <div className="empty-state"><h3>{lista.length ? 'Nadie en este filtro' : 'Aún no hay empleados registrados'}</h3><p>{lista.length ? 'Prueba con otro filtro.' : puedeGestionar ? 'Registra el primero con "Nuevo empleado".' : ''}</p></div>
      )}

      {visibles.length > 0 && (
        <div className="table-wrap">
          <table className="data-table tabla-movil">
            <thead><tr><th>Empleado</th><th>Cargo</th><th>Contacto</th><th>Acceso</th><th>Rol</th><th>Estado</th>{puedeGestionar && <th aria-label="Acciones" />}</tr></thead>
            <tbody>
              {visibles.map((e) => {
                const esYo = e.id_usuario && e.id_usuario === usuario.id_usuario;
                const activo = e.estado_empleado === 'Activo';
                const editandoRol = rolEdit?.id === e.id_empleado;
                return (
                  <tr key={e.id_empleado} className={activo ? '' : 'fila-inactiva'}>
                    <td data-label="Empleado"><b>{e.nombres} {e.apellidos}</b>{esYo && <span className="chip-yo">Tú</span>}{e.numero_documento && <small>{e.tipo_documento} {e.numero_documento}</small>}</td>
                    <td data-label="Cargo">{e.cargo}</td>
                    <td data-label="Contacto">{e.telefono || '—'}{e.email && <small>{e.email}</small>}</td>
                    <td data-label="Acceso">
                      {e.id_usuario ? <>{e.email_acceso}<small>{e.ultimo_acceso ? `Último ingreso ${fecha(e.ultimo_acceso)}` : 'Aún no ha ingresado'}</small></> : <small>Sin acceso al sistema</small>}
                    </td>
                    <td data-label="Rol">
                      {editandoRol ? (
                        <select className="rol-select" value={rolEdit.valor} onChange={(ev) => setRolEdit({ ...rolEdit, valor: ev.target.value })} aria-label="Nuevo rol" autoFocus>
                          {ROLES_EMPRESA.map((r) => <option key={r} value={r}>{NOMBRE_ROL_EMPRESA[r]}</option>)}
                        </select>
                      ) : e.rol_empresa ? <span className={`rol-badge rol-${e.rol_empresa}`}>{NOMBRE_ROL_EMPRESA[e.rol_empresa]}</span> : <small>—</small>}
                    </td>
                    <td data-label="Estado">
                      <span className={`status-badge status-${activo ? 'confirmada' : 'cancelada'}`}>{e.estado_empleado}</span>
                      {e.id_usuario && <small>Acceso {e.estado_acceso === 'Activo' ? 'habilitado' : 'bloqueado'}</small>}
                    </td>
                    {puedeGestionar && (
                      <td className="cell-actions acciones-reserva">
                        {esYo ? <small>Tu cuenta</small> : editandoRol ? (
                          <>
                            <button className="link-accion" disabled={procesando === e.id_empleado} onClick={() => guardarRol(e)}>Guardar</button>
                            <button className="link-danger" onClick={() => setRolEdit(null)}>Cancelar</button>
                          </>
                        ) : (
                          <>
                            {activo && !e.id_usuario && <button className="link-accion" onClick={() => abrirAcceso(e)}>Dar acceso</button>}
                            {activo && e.id_usuario && <button className="link-accion" onClick={() => { limpiar(); setAccesoPara(null); setRolEdit({ id: e.id_empleado, valor: e.rol_empresa }); }}>Cambiar rol</button>}
                            <button className={activo ? 'link-danger' : 'link-accion'} disabled={procesando === e.id_empleado} onClick={() => cambiarEstado(e)}>{activo ? 'Desactivar' : 'Reactivar'}</button>
                          </>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
