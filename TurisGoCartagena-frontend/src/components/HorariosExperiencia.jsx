import { useState } from 'react';
import HorarioForm from './HorarioForm';
import { api } from '../services/api';
import { cantidad, fecha, hora, horarioVencido } from '../utils/formato';

const ordenar = (a, b) => `${String(a.fecha).slice(0, 10)}${a.hora_inicio}`.localeCompare(`${String(b.fecha).slice(0, 10)}${b.hora_inicio}`);

// Horarios de una experiencia: programar, editar cupos y activar/desactivar.
// No hay botón de eliminar: un horario se desactiva y su historial se conserva.
export default function HorariosExperiencia({ experiencia, horarios, puedeGestionar, onCambio, onCerrar }) {
  const [mensaje, setMensaje] = useState('');
  const [error, setError] = useState('');
  const [editando, setEditando] = useState(null); // { id, valor }
  const [procesando, setProcesando] = useState(null);
  const [verVencidos, setVerVencidos] = useState(false);

  const proximos = horarios.filter((d) => !horarioVencido(d)).sort(ordenar);
  const vencidos = horarios.filter(horarioVencido).sort(ordenar).reverse();
  const capacidad = experiencia.capacidad_maxima;

  const avisar = (texto) => { setMensaje(texto); setError(''); onCambio(); };

  const actualizar = async (d, cuerpo, exito) => {
    setProcesando(d.id_disponibilidad);
    setMensaje('');
    setError('');
    try {
      await api(`/api/disponibilidades/${d.id_disponibilidad}`, { method: 'PUT', body: cuerpo });
      setEditando(null);
      avisar(exito);
    } catch (err) {
      // 409 por reservas simultáneas, horario vencido, etc.: se muestra el motivo del backend y se recarga
      setError(err.message);
      if (err.status === 409) onCambio();
    } finally {
      setProcesando(null);
    }
  };

  const guardarCupos = (d) => {
    const valor = Number(editando.valor);
    const ocupados = Number(d.cupos_reservados);
    if (!Number.isInteger(valor) || valor < 1) return setError('Los cupos deben ser un número entero mayor que 0');
    if (valor < ocupados) return setError(`No puedes dejar menos cupos que los ya reservados (${ocupados})`);
    if (capacidad && valor > capacidad) return setError(`Los cupos no pueden superar la capacidad máxima (${capacidad})`);
    actualizar(d, { cupos_totales: valor }, `Cupos actualizados: ${fecha(d.fecha)} ${hora(d.hora_inicio)} ahora tiene ${cantidad(valor, 'cupo', 'cupos')}.`);
  };

  const cambiarEstado = (d) => {
    const nuevo = d.estado_disponibilidad === 'Activa' ? 'Inactiva' : 'Activa';
    if (nuevo === 'Inactiva' && !window.confirm(`¿Desactivar el horario del ${fecha(d.fecha)} a las ${hora(d.hora_inicio)}?\n\nNo se aceptarán reservas nuevas. ${Number(d.cupos_reservados) === 1 ? 'La plaza ya reservada se conserva.' : Number(d.cupos_reservados) > 1 ? `Las ${d.cupos_reservados} plazas ya reservadas se conservan.` : ''}`)) return;
    actualizar(d, { estado_disponibilidad: nuevo }, `Horario del ${fecha(d.fecha)} ${hora(d.hora_inicio)}: ${nuevo === 'Activa' ? 'activado' : 'desactivado'}.`);
  };

  const fila = (d, gestionable) => {
    const total = Number(d.cupos_totales);
    const ocupados = Number(d.cupos_reservados);
    const libres = Number(d.cupos_disponibles);
    const activo = d.estado_disponibilidad === 'Activa';
    const enEdicion = editando?.id === d.id_disponibilidad;
    return (
      <tr key={d.id_disponibilidad} className={activo ? '' : 'fila-inactiva'}>
        <td data-label="Fecha"><b>{fecha(d.fecha)}</b></td>
        <td data-label="Horario">{hora(d.hora_inicio)}{d.hora_fin ? ` – ${hora(d.hora_fin)}` : ''}</td>
        <td data-label="Cupos">
          {enEdicion ? (
            <input className="cupos-input" type="number" min={Math.max(1, ocupados)} max={capacidad || undefined} value={editando.valor}
              onChange={(e) => setEditando({ ...editando, valor: e.target.value })} aria-label="Cupos totales" autoFocus />
          ) : total}
        </td>
        <td data-label="Ocupados">{ocupados}</td>
        <td data-label="Disponibles">
          <div className="cupos-barra" title={`${ocupados} de ${total} ocupados`}><i style={{ width: `${total ? Math.min(100, (ocupados / total) * 100) : 0}%` }} /></div>
          <small>{libres === 0 ? 'Agotado' : cantidad(libres, 'libre', 'libres')}</small>
        </td>
        <td data-label="Estado"><span className={`status-badge status-${activo ? 'confirmada' : 'cancelada'}`}>{d.estado_disponibilidad}</span></td>
        {gestionable && (
          <td className="cell-actions acciones-reserva">
            {enEdicion ? (
              <>
                <button className="link-accion" disabled={procesando === d.id_disponibilidad} onClick={() => guardarCupos(d)}>Guardar</button>
                <button className="link-danger" onClick={() => { setEditando(null); setError(''); }}>Cancelar</button>
              </>
            ) : (
              <>
                <button className="link-accion" disabled={procesando === d.id_disponibilidad} onClick={() => { setEditando({ id: d.id_disponibilidad, valor: String(total) }); setMensaje(''); setError(''); }}>Editar cupos</button>
                <button className={activo ? 'link-danger' : 'link-accion'} disabled={procesando === d.id_disponibilidad} onClick={() => cambiarEstado(d)}>{activo ? 'Desactivar' : 'Activar'}</button>
              </>
            )}
          </td>
        )}
      </tr>
    );
  };

  const tabla = (lista, gestionable) => (
    <div className="table-wrap">
      <table className="data-table tabla-horarios">
        <thead><tr><th>Fecha</th><th>Horario</th><th>Cupos</th><th>Ocupados</th><th>Disponibles</th><th>Estado</th>{gestionable && <th aria-label="Acciones" />}</tr></thead>
        <tbody>{lista.map((d) => fila(d, gestionable))}</tbody>
      </table>
    </div>
  );

  return (
    <div className="panel-card" id="horarios">
      <div className="panel-card-heading">
        <div>
          <h2>Horarios: {experiencia.nombre_experiencia}</h2>
          <p>{capacidad ? `Capacidad máxima: ${cantidad(capacidad, 'persona', 'personas')} por horario. ` : ''}Los cupos se comparten entre el Marketplace y las reservas de tu equipo.</p>
        </div>
        <button type="button" className="link-danger" onClick={onCerrar}>Cerrar</button>
      </div>

      {experiencia.estado_experiencia !== 'Activa' && <div className="form-alert">Esta experiencia está inactiva: sus horarios no se muestran en el Marketplace hasta que la actives.</div>}
      {mensaje && <div className="form-success" role="status">{mensaje}</div>}
      {error && <div className="form-alert" role="alert">{error}</div>}

      {puedeGestionar && <HorarioForm experiencia={experiencia} onCreado={avisar} />}

      <h3 className="horarios-subtitulo">Próximos horarios <small>{proximos.length}</small></h3>
      {proximos.length === 0
        ? <div className="empty-state empty-compacto"><p>No hay horarios futuros.{puedeGestionar ? ' Programa uno con el formulario de arriba.' : ''}</p></div>
        : tabla(proximos, puedeGestionar)}

      {vencidos.length > 0 && (
        <>
          <button type="button" className="link-accion horarios-toggle" onClick={() => setVerVencidos(!verVencidos)}>
            {verVencidos ? '▾' : '▸'} Horarios vencidos ({vencidos.length}) — historial, solo consulta
          </button>
          {verVencidos && tabla(vencidos, false)}
        </>
      )}
    </div>
  );
}
