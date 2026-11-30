import { useState } from 'react';
import { api } from '../services/api';
import { cantidad, fechaLocalHoy } from '../utils/formato';

// Programar un horario nuevo para una experiencia.
// El backend vuelve a validar todo: fecha futura, horas, capacidad y aislamiento por agencia.
export default function HorarioForm({ experiencia, onCreado }) {
  const capacidad = experiencia.capacidad_maxima;
  const [f, setF] = useState({ fecha: '', hora_inicio: '', hora_fin: '', cupos_totales: capacidad ? String(capacidad) : '' });
  const [errores, setErrores] = useState([]);
  const [enviando, setEnviando] = useState(false);

  const cambiar = (campo) => (e) => setF({ ...f, [campo]: e.target.value });

  const enviar = async (e) => {
    e.preventDefault();
    const locales = [];
    if (!f.fecha) locales.push('Elige la fecha');
    else if (f.fecha < fechaLocalHoy()) locales.push('La fecha no puede estar en el pasado');
    if (!f.hora_inicio) locales.push('Indica la hora de inicio');
    if (f.hora_inicio && f.hora_fin && f.hora_fin <= f.hora_inicio) locales.push('La hora de fin debe ser posterior a la hora de inicio');
    const cupos = Number(f.cupos_totales);
    if (!Number.isInteger(cupos) || cupos < 1) locales.push('Los cupos deben ser un número entero mayor que 0');
    else if (capacidad && cupos > capacidad) locales.push(`Los cupos no pueden superar la capacidad máxima (${capacidad})`);
    if (locales.length) { setErrores(locales); return; }

    setErrores([]);
    setEnviando(true);
    try {
      await api('/api/disponibilidades', {
        method: 'POST',
        body: { id_experiencia: experiencia.id_experiencia, fecha: f.fecha, hora_inicio: f.hora_inicio, hora_fin: f.hora_fin || null, cupos_totales: cupos },
      });
      onCreado(`Horario programado: ${f.fecha} a las ${f.hora_inicio}, ${cantidad(cupos, 'cupo', 'cupos')}.`);
      setF({ ...f, hora_inicio: '', hora_fin: '' });
    } catch (err) {
      setErrores([err.message]);
    } finally {
      setEnviando(false);
    }
  };

  return (
    <form className="horario-form" onSubmit={enviar} noValidate>
      {errores.length > 0 && (
        <div className="form-alert" role="alert">
          {errores.length === 1 ? errores[0] : <ul>{errores.map((x) => <li key={x}>{x}</li>)}</ul>}
        </div>
      )}
      <div className="horario-form-campos">
        <label className="form-field"><span>Fecha</span><input type="date" min={fechaLocalHoy()} value={f.fecha} onChange={cambiar('fecha')} /></label>
        <label className="form-field"><span>Hora de inicio</span><input type="time" value={f.hora_inicio} onChange={cambiar('hora_inicio')} /></label>
        <label className="form-field"><span>Hora de fin <small>(opcional)</small></span><input type="time" value={f.hora_fin} onChange={cambiar('hora_fin')} /></label>
        <label className="form-field">
          <span>Cupos {capacidad ? <small>(máx. {capacidad})</small> : null}</span>
          <input type="number" min="1" max={capacidad || undefined} step="1" value={f.cupos_totales} onChange={cambiar('cupos_totales')} />
        </label>
        <button className="button button-small" disabled={enviando}>{enviando ? 'Guardando…' : '＋ Programar'}</button>
      </div>
    </form>
  );
}
