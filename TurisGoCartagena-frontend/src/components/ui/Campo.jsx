// Campo genérico de formulario (T15): etiqueta + control (input, select o textarea).
// ancho: 'corto' (130 px), 'medio' (190 px) o normal (ocupa el espacio disponible).
export default function Campo({ etiqueta, opcional = false, ayuda, ancho, children }) {
  const clase = `form-field${ancho === 'corto' ? ' form-field-corto' : ancho === 'medio' ? ' form-field-medio' : ''}`;
  return (
    <label className={clase}>
      <span>{etiqueta}{opcional && <small> (opcional)</small>}{ayuda && <small> {ayuda}</small>}</span>
      {children}
    </label>
  );
}
