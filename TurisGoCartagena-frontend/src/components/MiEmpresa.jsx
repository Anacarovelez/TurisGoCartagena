import { useEffect, useState } from 'react';
import PanelFormulario from './ui/PanelFormulario';
import Campo from './ui/Campo';
import { api } from '../services/api';
import { cantidad, fechaHora } from '../utils/formato';

const vacia = { horas_minimas_cancelacion: '24', admite_devolucion: false, porcentaje_devolucion: '', horas_vencimiento_pendiente: '24', texto_condiciones: '' };

// Mi empresa: política de cancelación propia (migración 004).
// Todos los roles de empresa la consultan; solo quien tiene agencia.editar (administrador) la cambia.
// Sin la migración 004 el backend responde 503 y la sección no se muestra.
export default function MiEmpresa({ puedeEditar }) {
  const [politica, setPolitica] = useState(null);
  const [disponible, setDisponible] = useState(true);
  const [error, setError] = useState('');
  const [mensaje, setMensaje] = useState('');
  const [form, setForm] = useState(null);
  const [errores, setErrores] = useState([]);
  const [enviando, setEnviando] = useState(false);
  const [version, setVersion] = useState(0);
  const [agencia, setAgencia] = useState(null);
  const [perfil, setPerfil] = useState(null);     // formulario de datos públicos del operador

  useEffect(() => {
    let vigente = true;
    api('/api/mi-empresa/politica-cancelacion')
      .then((p) => { if (vigente) { setPolitica(p); setError(''); } })
      .catch((err) => { if (vigente) { if (err.status === 503) setDisponible(false); else setError(err.message); } });
    api('/api/agencias')
      .then((d) => { if (vigente) setAgencia((Array.isArray(d) ? d : [d])[0] || null); })
      .catch(() => {});
    return () => { vigente = false; };
  }, [version]);

  if (!disponible) return null;

  // Datos públicos del operador: contacto y RNT declarado. PUT /api/agencias/:id reemplaza todos
  // los campos, así que se envían los actuales con los cambios.
  const guardarPerfil = async (e) => {
    e.preventDefault();
    if (perfil.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(perfil.email.trim())) { setErrores(['El correo no es válido']); return; }
    setEnviando(true);
    try {
      const v = (x) => (typeof x === 'string' ? x.trim() || null : x ?? null);
      await api(`/api/agencias/${agencia.id_agencia}`, { method: 'PUT', body: {
        nombre_agencia: agencia.nombre_agencia, nit: v(agencia.nit), direccion: v(agencia.direccion), contacto_principal: v(agencia.contacto_principal),
        telefono: v(perfil.telefono), email: v(perfil.email), rnt_numero: v(perfil.rnt_numero), rnt_vigente_hasta: v(perfil.rnt_vigente_hasta),
      } });
      setPerfil(null); setErrores([]);
      setMensaje('Datos públicos actualizados. Se muestran en tus experiencias como información declarada por la empresa.');
      setVersion((x) => x + 1);
    } catch (err) {
      setErrores([err.message]);
    } finally {
      setEnviando(false);
    }
  };
  const abrirPerfil = () => {
    setMensaje(''); setErrores([]); setForm(null);
    setPerfil({ telefono: agencia.telefono || '', email: agencia.email || '', rnt_numero: agencia.rnt_numero || '', rnt_vigente_hasta: agencia.rnt_vigente_hasta ? String(agencia.rnt_vigente_hasta).slice(0, 10) : '' });
  };

  const abrir = () => {
    setMensaje(''); setErrores([]);
    setForm(politica?.configurada ? {
      horas_minimas_cancelacion: String(politica.horas_minimas_cancelacion),
      admite_devolucion: politica.admite_devolucion,
      porcentaje_devolucion: politica.porcentaje_devolucion === null ? '' : String(politica.porcentaje_devolucion),
      horas_vencimiento_pendiente: String(politica.horas_vencimiento_pendiente),
      texto_condiciones: politica.texto_condiciones,
    } : vacia);
  };

  const guardar = async (e) => {
    e.preventDefault();
    const lista = [];
    if (form.texto_condiciones.trim().length < 10) lista.push('Escribe las condiciones (mínimo 10 caracteres)');
    if (form.admite_devolucion && form.porcentaje_devolucion !== '' && (Number(form.porcentaje_devolucion) < 0 || Number(form.porcentaje_devolucion) > 100)) lista.push('El porcentaje debe estar entre 0 y 100');
    if (lista.length) { setErrores(lista); return; }
    setEnviando(true);
    try {
      const r = await api('/api/mi-empresa/politica-cancelacion', { method: 'PUT', body: {
        horas_minimas_cancelacion: Number(form.horas_minimas_cancelacion),
        admite_devolucion: form.admite_devolucion,
        porcentaje_devolucion: form.admite_devolucion && form.porcentaje_devolucion !== '' ? Number(form.porcentaje_devolucion) : null,
        horas_vencimiento_pendiente: Number(form.horas_vencimiento_pendiente),
        texto_condiciones: form.texto_condiciones.trim(),
      } });
      setForm(null);
      setMensaje(r.mensaje);
      setVersion((v) => v + 1);
    } catch (err) {
      setErrores(err.datos?.errores?.length ? err.datos.errores : [err.message]);
    } finally {
      setEnviando(false);
    }
  };

  return (
    <section className="panel-card" id="mi-empresa">
      <div className="panel-card-heading">
        <div>
          <h2>Política de cancelación</h2>
          <p>La ven los turistas antes de reservar y queda copiada en cada reserva nueva.</p>
        </div>
        {puedeEditar && politica && !form && !perfil && <button type="button" className="button button-small" onClick={abrir}>{politica.configurada ? 'Editar' : 'Configurar'}</button>}
      </div>
      {error && <div className="form-alert" role="alert">{error}</div>}
      {mensaje && <div className="form-success" role="status">{mensaje}</div>}
      {politica && !form && !perfil && (
        <>
          {!politica.configurada && <div className="form-alert">Aún no hay política publicada. Se aplica la regla por defecto: el turista puede cancelar antes del inicio y no se promete devolución automática.</div>}
          <div className="cuenta-resumen">
            <div><small>Cancelación del turista</small><strong>{politica.horas_minimas_cancelacion > 0 ? `Hasta ${cantidad(politica.horas_minimas_cancelacion, 'hora', 'horas')} antes` : 'Antes del inicio'}</strong></div>
            <div><small>Devoluciones</small><strong>{politica.admite_devolucion ? (politica.porcentaje_devolucion !== null ? `Hasta ${politica.porcentaje_devolucion} %` : 'Sí') : 'No'}</strong></div>
            <div><small>Vencimiento de pendientes</small><strong>{cantidad(politica.horas_vencimiento_pendiente, 'hora', 'horas')}</strong></div>
            <div><small>Vigente desde</small><strong>{politica.vigente_desde ? fechaHora(politica.vigente_desde) : '—'}</strong></div>
          </div>
          <p className="demo-note">Texto que ve el turista: {politica.texto}</p>
        </>
      )}
      {form && (
        <PanelFormulario titulo={politica?.configurada ? 'Editar política' : 'Configurar política'} errores={errores} onSubmit={guardar} onCerrar={() => setForm(null)} enviando={enviando} textoBoton="Guardar política"
          nota="Aplica a las reservas nuevas. Las reservas existentes conservan las condiciones que el turista aceptó. Revisa el texto con tu asesor: la plataforma no valida su alcance legal.">
          <div className="form-row">
            <Campo etiqueta="Horas mínimas para que el turista cancele" ayuda="(0 = hasta el inicio)" ancho="medio">
              <input type="number" min="0" max="720" value={form.horas_minimas_cancelacion} onChange={(e) => setForm({ ...form, horas_minimas_cancelacion: e.target.value })} />
            </Campo>
            <Campo etiqueta="Vencimiento de reservas pendientes (horas)" ancho="medio">
              <input type="number" min="1" max="168" value={form.horas_vencimiento_pendiente} onChange={(e) => setForm({ ...form, horas_vencimiento_pendiente: e.target.value })} />
            </Campo>
          </div>
          <div className="form-row">
            <label className="acepta-condiciones">
              <input type="checkbox" checked={form.admite_devolucion} onChange={(e) => setForm({ ...form, admite_devolucion: e.target.checked, porcentaje_devolucion: e.target.checked ? form.porcentaje_devolucion : '' })} />
              <span>La empresa contempla devoluciones por cancelación</span>
            </label>
            {form.admite_devolucion && (
              <Campo etiqueta="Porcentaje máximo" opcional ancho="corto">
                <input type="number" min="0" max="100" step="0.01" value={form.porcentaje_devolucion} onChange={(e) => setForm({ ...form, porcentaje_devolucion: e.target.value })} />
              </Campo>
            )}
          </div>
          <Campo etiqueta="Condiciones particulares">
            <textarea rows={3} maxLength={2000} value={form.texto_condiciones} onChange={(e) => setForm({ ...form, texto_condiciones: e.target.value })} placeholder="Ej.: cambios de fecha sujetos a disponibilidad; no se reprograma por clima…" />
          </Campo>
        </PanelFormulario>
      )}

      {agencia && 'rnt_numero' in agencia && !form && (
        <>
          <div className="panel-card-heading perfil-publico">
            <div>
              <h2>Datos públicos del operador</h2>
              <p>Se muestran al turista en el detalle de cada experiencia.</p>
            </div>
            {puedeEditar && !perfil && <button type="button" className="button button-small" onClick={abrirPerfil}>Editar</button>}
          </div>
          {!perfil && (
            <div className="cuenta-resumen">
              <div><small>Teléfono</small><strong>{agencia.telefono || '—'}</strong></div>
              <div><small>Correo</small><strong>{agencia.email || '—'}</strong></div>
              <div><small>RNT declarado</small><strong>{agencia.rnt_numero || 'Sin registrar'}</strong></div>
              <div><small>Vigencia declarada</small><strong>{agencia.rnt_vigente_hasta ? String(agencia.rnt_vigente_hasta).slice(0, 10) : '—'}</strong></div>
            </div>
          )}
          {perfil && (
            <PanelFormulario titulo="Editar datos públicos" errores={errores} onSubmit={guardarPerfil} onCerrar={() => setPerfil(null)} enviando={enviando} textoBoton="Guardar datos"
              nota="El RNT se publica como dato declarado por la empresa. TurisGo no lo verifica ni lo certifica.">
              <div className="form-row">
                <Campo etiqueta="Teléfono" opcional ancho="medio"><input type="tel" maxLength={20} value={perfil.telefono} onChange={(e) => setPerfil({ ...perfil, telefono: e.target.value })} /></Campo>
                <Campo etiqueta="Correo" opcional><input type="email" maxLength={100} value={perfil.email} onChange={(e) => setPerfil({ ...perfil, email: e.target.value })} /></Campo>
              </div>
              <div className="form-row">
                <Campo etiqueta="N.º de RNT" opcional ancho="medio"><input maxLength={30} value={perfil.rnt_numero} onChange={(e) => setPerfil({ ...perfil, rnt_numero: e.target.value })} /></Campo>
                <Campo etiqueta="Vigente hasta" opcional ancho="medio"><input type="date" value={perfil.rnt_vigente_hasta} onChange={(e) => setPerfil({ ...perfil, rnt_vigente_hasta: e.target.value })} /></Campo>
              </div>
            </PanelFormulario>
          )}
        </>
      )}
    </section>
  );
}
