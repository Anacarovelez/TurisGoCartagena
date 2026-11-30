// Formulario genérico del panel (T15): tarjeta con título, errores, campos y pie con botón.
export default function PanelFormulario({ titulo, descripcion, errores = [], onSubmit, onCerrar, nota, textoBoton, enviando, children, id }) {
  return (
    <form className="panel-card" onSubmit={onSubmit} noValidate id={id}>
      <div className="panel-card-heading">
        <div>
          <h2>{titulo}</h2>
          {descripcion && <p>{descripcion}</p>}
        </div>
        {onCerrar && <button type="button" className="link-danger" onClick={onCerrar}>Cerrar</button>}
      </div>
      {errores.length > 0 && (
        <div className="form-alert" role="alert">
          {errores.length === 1 ? errores[0] : <ul>{errores.map((x) => <li key={x}>{x}</li>)}</ul>}
        </div>
      )}
      {children}
      <div className="panel-card-footer">
        <small className="nota-form">{nota}</small>
        <button className="button" disabled={enviando}>{enviando ? 'Guardando…' : textoBoton} <span>→</span></button>
      </div>
    </form>
  );
}
