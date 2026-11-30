// Etapa 2 (migración 004): estados de servicios y asignaciones, ciclo del conductor,
// supervisión del coordinador, historial y auditoría inmodificable.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');

let backend, api, db, tok = {}, hay004 = false, idCond1, idCond3;

before(async () => {
    await h.prepararBD();
    db = await h.conectar();
    hay004 = await h.con004(db);
    backend = await h.iniciarBackend(3132);
    api = h.crearCliente(backend.url);
    const [[admin]] = await db.query("SELECT * FROM usuario WHERE rol='admin' LIMIT 1");
    tok.admin = h.token(admin, 'admin');
    idCond1 = 1; idCond3 = 3; // conductores activos de la agencia 1, licencias vigentes en 2027
    tok.conductor = h.token(await h.crearCuentaEmpresa(db, { email: 'prueba.cond.op@turisgo.test', rolEmpresa: 'conductor', idConductor: idCond1 }), 'empresa');
    tok.otroConductor = h.token(await h.crearCuentaEmpresa(db, { email: 'prueba.cond.op2@turisgo.test', rolEmpresa: 'conductor', idConductor: idCond3 }), 'empresa');
    tok.coord = h.token(await h.crearCuentaEmpresa(db, { email: 'prueba.coord.op@turisgo.test', rolEmpresa: 'coordinador' }), 'empresa');
    tok.ag2 = h.token(await h.crearCuentaEmpresa(db, { email: 'prueba.ag2.op@turisgo.test', rolEmpresa: 'administrador', idAgencia: 2 }), 'empresa');
});
after(async () => { backend?.detener(); await db?.end(); });

const como = (t) => (m, ruta, body) => api.llamar(m, ruta, { token: t, body });
async function servicioAsignado(fecha, hora, idConductor) {
    const s = await como(tok.coord)('POST', '/api/servicios', { fecha_servicio: fecha, hora_servicio: hora, origen_ruta: 'Aeropuerto', destino_ruta: 'Centro',
        cantidad_pasajeros: 2, valor_total: 90000, id_cliente: 3, id_tipo_servicio: 2 });
    assert.equal(s.status, 201, JSON.stringify(s.datos));
    const a = await como(tok.coord)('POST', '/api/asignaciones', { id_servicio: s.datos.id_servicio, id_vehiculo: 4, id_conductor: idConductor });
    assert.equal(a.status, 201, JSON.stringify(a.datos));
    return { idServicio: s.datos.id_servicio, idAsignacion: a.datos.id_asignacion };
}
const estado = (t, id, accion, motivo) => como(t)('PATCH', `/api/asignaciones/${id}/estado`, { accion, motivo });

test('el conductor solo ve SUS asignaciones y servicios', async (t) => {
    if (!hay004) return t.skip('sin la migración 004');
    const mia = await servicioAsignado('2027-02-10', '08:00', idCond1);
    const ajena = await servicioAsignado('2027-02-10', '14:00', idCond3);
    const lista = await como(tok.conductor)('GET', '/api/asignaciones');
    assert.equal(lista.status, 200);
    assert.ok(lista.datos.some((a) => a.id_asignacion === mia.idAsignacion));
    assert.ok(lista.datos.every((a) => a.id_conductor === idCond1), 'solo asignaciones de su conductor');
    assert.equal((await como(tok.conductor)('GET', `/api/asignaciones/${ajena.idAsignacion}`)).status, 404);
    const servicios = await como(tok.conductor)('GET', '/api/servicios');
    assert.ok(servicios.datos.servicios.some((s) => s.id_servicio === mia.idServicio));
    assert.ok(!servicios.datos.servicios.some((s) => s.id_servicio === ajena.idServicio));
    // El coordinador ve las dos
    const todas = await como(tok.coord)('GET', '/api/asignaciones');
    assert.ok(todas.datos.some((a) => a.id_asignacion === ajena.idAsignacion) && todas.datos.some((a) => a.id_asignacion === mia.idAsignacion));
});

test('ciclo completo: confirmar → iniciar → novedad → atender → finalizar', async (t) => {
    if (!hay004) return t.skip('sin la migración 004');
    const { idServicio, idAsignacion } = await servicioAsignado('2027-02-11', '08:00', idCond1);
    assert.equal((await estado(tok.conductor, idAsignacion, 'iniciar')).status, 409, 'no inicia sin confirmar');
    assert.equal((await estado(tok.conductor, idAsignacion, 'confirmar')).datos.estado_asignacion, 'Confirmada');
    const ini = await estado(tok.conductor, idAsignacion, 'iniciar');
    assert.equal(ini.datos.estado_asignacion, 'En curso');
    assert.equal(ini.datos.estado_servicio, 'En curso', 'el servicio acompaña al iniciar');
    assert.equal((await estado(tok.conductor, idAsignacion, 'novedad')).status, 400, 'la novedad exige descripción');
    assert.equal((await estado(tok.conductor, idAsignacion, 'novedad', 'Llanta pinchada en la vía al aeropuerto')).datos.estado_asignacion, 'Con novedad');
    // Con novedad pendiente no se cierra el servicio
    assert.equal((await como(tok.coord)('PATCH', `/api/servicios/${idServicio}/estado`, { estado: 'Realizado' })).datos.motivo, 'NOVEDAD_PENDIENTE');
    assert.equal((await estado(tok.conductor, idAsignacion, 'resolver_novedad', 'Atendida')).status, 403, 'el conductor no atiende novedades');
    assert.equal((await estado(tok.coord, idAsignacion, 'resolver_novedad', 'Se cambió la llanta, continúa')).datos.estado_asignacion, 'En curso');
    const fin = await estado(tok.conductor, idAsignacion, 'finalizar');
    assert.equal(fin.datos.estado_asignacion, 'Finalizada');
    assert.equal(fin.datos.estado_servicio, 'Realizado');
    const hist = await como(tok.coord)('GET', `/api/asignaciones/${idAsignacion}/historial`);
    assert.equal(hist.status, 200);
    assert.deepEqual(hist.datos.eventos.map((e) => e.accion).reverse(), ['crear', 'confirmar', 'iniciar', 'novedad', 'resolver_novedad', 'finalizar']);
    assert.equal(hist.datos.novedades.length, 1);
    assert.ok(hist.datos.novedades[0].atendida_en, 'la novedad quedó atendida');
    // Notificaciones a los supervisores y al conductor
    const [[n]] = await db.query("SELECT COUNT(*) n FROM notificacion WHERE entidad = 'asignacion' AND id_entidad = ?", [idAsignacion]);
    assert.ok(n.n >= 6, `notificaciones generadas: ${n.n}`);
});

test('restricciones: ajenas, roles y transiciones', async (t) => {
    if (!hay004) return t.skip('sin la migración 004');
    const { idServicio, idAsignacion } = await servicioAsignado('2027-02-12', '08:00', idCond1);
    assert.equal((await estado(tok.otroConductor, idAsignacion, 'confirmar')).status, 404, 'otro conductor no la ve');
    assert.equal((await estado(tok.ag2, idAsignacion, 'cancelar', 'Prueba de aislamiento')).status, 404, 'otra empresa no la ve');
    assert.equal((await estado(tok.coord, idAsignacion, 'confirmar')).status, 403, 'el coordinador no confirma por el conductor');
    assert.equal((await estado(tok.conductor, idAsignacion, 'cancelar', 'No puedo ir')).status, 403, 'el conductor no cancela');
    assert.equal((await como(tok.conductor)('PUT', `/api/asignaciones/${idAsignacion}`, { id_vehiculo: 2 })).status, 403, 'el conductor no cambia recursos');
    assert.equal((await estado(tok.conductor, idAsignacion, 'accion_inventada')).status, 400);
    // Rechazo con motivo y nueva asignación para el mismo servicio
    assert.equal((await estado(tok.conductor, idAsignacion, 'rechazar')).status, 400, 'rechazar exige motivo');
    assert.equal((await estado(tok.conductor, idAsignacion, 'rechazar', 'Tengo cita médica ese día')).datos.estado_asignacion, 'Rechazada');
    const nueva = await como(tok.coord)('POST', '/api/asignaciones', { id_servicio: idServicio, id_vehiculo: 4, id_conductor: idCond3 });
    assert.equal(nueva.status, 201, 'una asignación rechazada no bloquea el servicio');
    assert.equal((await como(tok.coord)('PUT', `/api/asignaciones/${idAsignacion}`, { id_vehiculo: 2 })).datos.motivo, 'ASIGNACION_CERRADA');
    // El coordinador cancela con motivo
    assert.equal((await estado(tok.coord, nueva.datos.id_asignacion, 'cancelar')).status, 400);
    assert.equal((await estado(tok.coord, nueva.datos.id_asignacion, 'cancelar', 'El cliente reprogramó')).datos.estado_asignacion, 'Cancelada');
});

test('estados del servicio: transiciones y cascada a la asignación', async (t) => {
    if (!hay004) return t.skip('sin la migración 004');
    const { idServicio, idAsignacion } = await servicioAsignado('2027-02-13', '08:00', idCond1);
    const cambiar = (body) => como(tok.coord)('PATCH', `/api/servicios/${idServicio}/estado`, body);
    assert.equal((await cambiar({ estado: 'Realizado' })).datos.motivo, 'TRANSICION_NO_VALIDA');
    assert.equal((await cambiar({ estado: 'En curso' })).datos.motivo, 'SIN_ASIGNACION_CONFIRMADA');
    assert.equal((await cambiar({ estado: 'Inventado' })).status, 400);
    assert.equal((await como(tok.coord)('PUT', `/api/servicios/${idServicio}`, { estado_servicio: 'Cancelado' })).datos.motivo, 'USAR_CAMBIO_DE_ESTADO');
    assert.equal((await como(tok.conductor)('PATCH', `/api/servicios/${idServicio}/estado`, { estado: 'Cancelado', motivo: 'No voy' })).status, 403);
    assert.equal((await cambiar({ estado: 'Cancelado' })).status, 400, 'cancelar exige motivo');
    const c = await cambiar({ estado: 'Cancelado', motivo: 'Lluvia fuerte, cierre del muelle' });
    assert.equal(c.status, 200);
    assert.equal(c.datos.estado_asignacion, 'Cancelada');
    const [[a]] = await db.query('SELECT estado_asignacion, motivo_estado FROM asignacion_servicio WHERE id_asignacion = ?', [idAsignacion]);
    assert.equal(a.estado_asignacion, 'Cancelada');
    assert.match(a.motivo_estado, /Lluvia/);
    assert.equal((await cambiar({ estado: 'En curso' })).datos.motivo, 'TRANSICION_NO_VALIDA', 'Cancelado es final');
    assert.equal((await estado(tok.conductor, idAsignacion, 'confirmar')).status, 409);
});

test('la auditoría no se puede modificar ni borrar', async (t) => {
    if (!hay004) return t.skip('sin la migración 004');
    const [[e]] = await db.query('SELECT id_evento FROM evento_auditoria ORDER BY id_evento LIMIT 1');
    await assert.rejects(db.query('UPDATE evento_auditoria SET accion = ? WHERE id_evento = ?', ['x', e.id_evento]), /no se puede modificar/);
    await assert.rejects(db.query('DELETE FROM evento_auditoria WHERE id_evento = ?', [e.id_evento]), /no se puede eliminar/);
    assert.equal(api.errores500().length, 0, JSON.stringify(api.errores500()));
});
