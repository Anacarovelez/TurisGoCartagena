// Tabla genérica del panel (T15).
// - columnas: [{ clave, titulo, render?: (fila) => nodo }]
// - acciones?: (fila) => nodo     columna final de botones
// - En móvil cada fila se muestra como tarjeta (clase tabla-movil + data-label).
export default function TablaDatos({ columnas, filas, claveFila, acciones, claseFila, vacio, cargando = false }) {
  if (!filas.length) {
    return (
      <div className="empty-state">
        <h3>{vacio?.titulo || 'Sin registros'}</h3>
        {vacio?.texto && <p>{vacio.texto}</p>}
      </div>
    );
  }
  return (
    <div className={`table-wrap${cargando ? ' cargando' : ''}`}>
      <table className="data-table tabla-movil">
        <thead>
          <tr>
            {columnas.map((c) => <th key={c.clave}>{c.titulo}</th>)}
            {acciones && <th aria-label="Acciones" />}
          </tr>
        </thead>
        <tbody>
          {filas.map((fila) => (
            <tr key={typeof claveFila === 'function' ? claveFila(fila) : fila[claveFila]} className={claseFila ? claseFila(fila) : ''}>
              {columnas.map((c) => (
                <td key={c.clave} data-label={c.titulo}>{c.render ? c.render(fila) : (fila[c.clave] ?? '—')}</td>
              ))}
              {acciones && <td className="cell-actions acciones-reserva">{acciones(fila)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
