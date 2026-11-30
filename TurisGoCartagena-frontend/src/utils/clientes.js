// ¿El cliente lo registró la agencia del usuario ("Tu equipo") o llegó por otra vía ("Marketplace")?
// MISMO criterio que el backend en GET /api/clientes (campo registrado_por_agencia):
//   registrado_por_agencia = (cliente.id_agencia <=> agencia del usuario)
// GET /api/clientes/:id no trae ese campo, pero sí cliente.id_agencia, que es el dato
// del que el backend lo calcula. La prueba tests/cliente-origen.test.js comprueba, cliente
// por cliente, que esta función y el listado del backend coinciden.
export function registradoPorAgencia(cliente, usuario) {
  if (!cliente || usuario?.id_agencia == null) return false;
  return cliente.id_agencia != null && Number(cliente.id_agencia) === Number(usuario.id_agencia);
}
