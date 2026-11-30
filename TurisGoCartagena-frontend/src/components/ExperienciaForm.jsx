import { useState } from 'react';
import { api } from '../services/api';
import { dinero } from '../utils/formato';

const VACIA = {
  nombre_experiencia: '', descripcion: '', ubicacion: '', duracion_horas: '',
  precio_por_persona: '', capacidad_maxima: '', estado_experiencia: 'Activa', imagen_url: '',
  // Información para el turista (migración 004)
  punto_encuentro: '', incluye: '', no_incluye: '', restricciones: '',
};

// Convierte la experiencia del backend en valores del formulario (todo como texto)
const aFormulario = (e) => Object.fromEntries(Object.keys(VACIA).map((k) => [k, e?.[k] == null ? VACIA[k] : String(e[k])]));

// Mismas reglas que el backend, para avisar antes de enviar. El backend vuelve a validar todo.
function validar(f) {
  const errores = [];
  if (!f.nombre_experiencia.trim()) errores.push('Escribe el nombre de la experiencia');
  else if (f.nombre_experiencia.trim().length > 150) errores.push('El nombre admite máximo 150 caracteres');
  if (f.ubicacion.length > 150) errores.push('La ubicación admite máximo 150 caracteres');
  const precio = Number(f.precio_por_persona);
  if (f.precio_por_persona === '' || !Number.isFinite(precio) || precio < 0 || precio > 99999999) errores.push('El precio por persona debe ser un número entre 0 y 99.999.999');
  if (f.duracion_horas !== '' && (!(Number(f.duracion_horas) > 0) || Number(f.duracion_horas) > 999)) errores.push('La duración debe ser mayor que 0 y máximo 999 horas');
  if (f.capacidad_maxima !== '' && (!Number.isInteger(Number(f.capacidad_maxima)) || Number(f.capacidad_maxima) < 1)) errores.push('La capacidad debe ser un número entero mayor que 0');
  if (f.imagen_url.trim()) {
    let ok = false;
    try { ok = ['http:', 'https:'].includes(new URL(f.imagen_url.trim()).protocol); } catch { ok = false; }
    if (!ok || f.imagen_url.trim().length > 500) errores.push('La imagen debe ser una URL que empiece por http:// o https://');
  }
  if (f.punto_encuentro.length > 255) errores.push('El punto de encuentro admite máximo 255 caracteres');
  for (const [campo, nombre] of [['incluye', 'Qué incluye'], ['no_incluye', 'Qué no incluye'], ['restricciones', 'Restricciones']]) {
    if (f[campo].length > 2000) errores.push(`${nombre} admite máximo 2000 caracteres`);
  }
  return errores;
}

// Crear (experiencia = null) o editar una experiencia de la agencia
export default function ExperienciaForm({ experiencia, onGuardada, onCancelar }) {
  const editando = Boolean(experiencia);
  const [f, setF] = useState(() => aFormulario(experiencia));
  const [errores, setErrores] = useState([]);
  const [enviando, setEnviando] = useState(false);
  const [imagenRota, setImagenRota] = useState(false);

  const cambiar = (campo) => (e) => {
    setF({ ...f, [campo]: e.target.value });
    if (campo === 'imagen_url') setImagenRota(false);
  };

  const enviar = async (e) => {
    e.preventDefault();
    const locales = validar(f);
    if (locales.length) { setErrores(locales); return; }
    setErrores([]);
    setEnviando(true);
    const cuerpo = {
      // Solo el admin usa id_agencia; para la empresa el backend toma la del token
      ...(experiencia ? { id_agencia: experiencia.id_agencia } : {}),
      nombre_experiencia: f.nombre_experiencia.trim(),
      descripcion: f.descripcion.trim() || null,
      ubicacion: f.ubicacion.trim() || null,
      duracion_horas: f.duracion_horas === '' ? null : Number(f.duracion_horas),
      precio_por_persona: Number(f.precio_por_persona),
      capacidad_maxima: f.capacidad_maxima === '' ? null : Number(f.capacidad_maxima),
      estado_experiencia: f.estado_experiencia,
      imagen_url: f.imagen_url.trim() || null,
      punto_encuentro: f.punto_encuentro.trim() || null,
      incluye: f.incluye.trim() || null,
      no_incluye: f.no_incluye.trim() || null,
      restricciones: f.restricciones.trim() || null,
    };
    try {
      const r = await api(editando ? `/api/tours/${experiencia.id_experiencia}` : '/api/tours', { method: editando ? 'PUT' : 'POST', body: cuerpo });
      onGuardada({ id_experiencia: r.id_experiencia, nombre: cuerpo.nombre_experiencia, editando });
    } catch (err) {
      setErrores([err.message]);
      setEnviando(false);
    }
  };

  const urlImagen = f.imagen_url.trim();

  return (
    <form className="panel-card" onSubmit={enviar} noValidate>
      <div className="panel-card-heading">
        <div>
          <h2>{editando ? `Editar: ${experiencia.nombre_experiencia}` : 'Nueva experiencia'}</h2>
          <p>{editando ? 'Los cambios se ven de inmediato en el Marketplace.' : 'Se publica en el Marketplace cuando está Activa y tiene horarios futuros.'}</p>
        </div>
        <button type="button" className="link-danger" onClick={onCancelar}>Cerrar</button>
      </div>

      {errores.length > 0 && (
        <div className="form-alert" role="alert">
          {errores.length === 1 ? errores[0] : <ul>{errores.map((x) => <li key={x}>{x}</li>)}</ul>}
        </div>
      )}

      <div className="experiencia-form-grid">
        <div>
          <label className="form-field">
            <span>Nombre</span>
            <input value={f.nombre_experiencia} onChange={cambiar('nombre_experiencia')} maxLength={150} placeholder="Ej. Atardecer en velero por la bahía" />
          </label>
          <label className="form-field">
            <span>Descripción <small>(opcional)</small></span>
            <textarea rows={4} value={f.descripcion} onChange={cambiar('descripcion')} maxLength={5000} placeholder="De qué se trata la experiencia y qué la hace especial…" />
          </label>
          <label className="form-field">
            <span>Punto de encuentro <small>(opcional)</small></span>
            <input value={f.punto_encuentro} onChange={cambiar('punto_encuentro')} maxLength={255} placeholder="Ej. Muelle de la Bodeguita, puerta 2" />
          </label>
          <div className="form-row">
            <label className="form-field">
              <span>Qué incluye <small>(opcional)</small></span>
              <textarea rows={2} value={f.incluye} onChange={cambiar('incluye')} maxLength={2000} placeholder="Ej. Guía bilingüe, bebida de bienvenida" />
            </label>
            <label className="form-field">
              <span>Qué no incluye <small>(opcional)</small></span>
              <textarea rows={2} value={f.no_incluye} onChange={cambiar('no_incluye')} maxLength={2000} placeholder="Ej. Transporte al punto de encuentro" />
            </label>
          </div>
          <label className="form-field">
            <span>Restricciones y recomendaciones <small>(opcional)</small></span>
            <textarea rows={2} value={f.restricciones} onChange={cambiar('restricciones')} maxLength={2000} placeholder="Ej. No recomendado para embarazadas; llevar protector solar" />
          </label>
          <div className="form-row">
            <label className="form-field">
              <span>Ubicación <small>(opcional)</small></span>
              <input value={f.ubicacion} onChange={cambiar('ubicacion')} maxLength={150} placeholder="Ej. Ciudad Amurallada" />
            </label>
            <label className="form-field form-field-corto">
              <span>Duración (horas)</span>
              <input type="number" min="0.5" step="0.5" value={f.duracion_horas} onChange={cambiar('duracion_horas')} />
            </label>
          </div>
          <div className="form-row">
            <label className="form-field">
              <span>Precio por persona (COP)</span>
              <input type="number" min="0" step="1000" value={f.precio_por_persona} onChange={cambiar('precio_por_persona')} />
              {f.precio_por_persona !== '' && <small>{dinero(f.precio_por_persona)}</small>}
            </label>
            <label className="form-field form-field-corto">
              <span>Capacidad máx.</span>
              <input type="number" min="1" step="1" value={f.capacidad_maxima} onChange={cambiar('capacidad_maxima')} />
            </label>
            <label className="form-field form-field-corto">
              <span>Estado</span>
              <select value={f.estado_experiencia} onChange={cambiar('estado_experiencia')}>
                <option value="Activa">Activa</option>
                <option value="Inactiva">Inactiva</option>
              </select>
            </label>
          </div>
        </div>

        <div>
          <label className="form-field">
            <span>Imagen (URL) <small>(opcional)</small></span>
            <input type="url" value={f.imagen_url} onChange={cambiar('imagen_url')} maxLength={500} placeholder="https://…" />
          </label>
          <div className="imagen-preview">
            {urlImagen && !imagenRota
              ? <img src={urlImagen} alt="Vista previa" onError={() => setImagenRota(true)} />
              : <span>{urlImagen ? 'No se pudo cargar la imagen de esa URL' : 'Vista previa de la imagen'}</span>}
          </div>
        </div>
      </div>

      <div className="panel-card-footer">
        <small className="nota-form">{f.estado_experiencia === 'Inactiva' ? 'Inactiva: no aparece en el Marketplace; sus reservas se conservan.' : 'Activa: visible para los viajeros.'}</small>
        <button className="button" disabled={enviando}>{enviando ? 'Guardando…' : editando ? 'Guardar cambios' : 'Crear experiencia'} <span>→</span></button>
      </div>
    </form>
  );
}
