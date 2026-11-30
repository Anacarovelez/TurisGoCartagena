// Empresa (agencia) dueña de un recurso que se va a crear:
//   - empresa: siempre la de su token (no puede crear recursos para otra)
//   - admin:   la que indique en id_agencia (obligatoria)
function agenciaParaCrear(req) {
    if (req.usuario?.rol === 'empresa') {
        return { id: req.usuario.id_agencia };
    }
    const id = Number(req.body?.id_agencia);
    if (!Number.isInteger(id) || id <= 0) {
        return { error: 'Debes indicar el id_agencia (empresa) a la que pertenece el registro' };
    }
    return { id };
}

// Error de MySQL por llave foránea inexistente al crear
const esAgenciaInexistente = (error) => error?.errno === 1452 && /agencia/.test(error.sqlMessage || '');

module.exports = { agenciaParaCrear, esAgenciaInexistente };
