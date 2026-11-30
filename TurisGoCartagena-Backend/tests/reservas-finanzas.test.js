// Etapa 3 (migración 004): política de cancelación por empresa, cancelaciones con motivo,
// responsable y fecha, vencimiento automático de pendientes, pagos sin duplicados y devoluciones
// independientes del pago original.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');

let backend, api, db, hay004 = false, idExp, usuarioTurista;
const tok = {};
const CLAVE = 'PruebaSegura2026';

const dia = (n) => { const d = new Date(Date.now() + n * 86400000); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
let hora = 6, nInterna = 0;

before(async () => {
    await h.prepararBD();
    db = await h.conectar();
    hay004 = await h.con004(db);
    backend = await h.iniciarBackend(3133);
    api = h.crearCliente(backend.url);
    const [[admin]] = await db.query("SELECT * FROM usuario WHERE rol='admin' LIMIT 1");
    tok.admin = h.token(admin, 'admin');
    tok.empresa = h.token(await h.crearCuentaEmpresa(db, { email: 'prueba.adm.fin@turisgo.test', rolEmpresa: 'administrador' }), 'empresa');
    tok.vendedor = h.token(await h.crearCuentaEmpresa(db, { email: 'prueba.vend.fin@turisgo.test', rolEmpresa: 'vendedor' }), 'empresa');
    tok.coord = h.token(await h.crearCuentaEmpresa(db, { email: 'prueba.coord.fin@turisgo.test', rolEmpresa: 'coordinador' }), 'empresa');
    tok.ag2 = h.token(await h.crearCuentaEmpresa(db, { email: 'prueba.ag2.fin@turisgo.test', rolEmpresa: 'administrador', idAgencia: 2 }), 'empresa');
    const r = await api.llamar('POST', '/api/auth/registro', { body: { acepta_tratamiento_datos: true, acepta_terminos: true, nombres: 'PRUEBA', apellidos: 'Turista finanzas', email: 'prueba.tur.fin@turisgo.test', password: CLAVE } });
    tok.turista = r.datos.token;
    [[usuarioTurista]] = await db.query("SELECT id_usuario FROM usuario WHERE email = 'prueba.tur.fin@turisgo.test'");
    const e = await como(tok.empresa)('POST', '/api/tours', { nombre_experiencia: 'PRUEBA Experiencia finanzas', precio_por_persona: 100000, capacidad_maxima: 20 });
    assert.equal(e.status, 201, JSON.stringify(e.datos));
    idExp = e.datos.id_experiencia;
});
after(async () => { backend?.detener(); await db?.end(); });

const como = (t) => (m, ruta, body) => api.llamar(m, ruta, { token: t, body });
async function horario(dias, cupos = 10) {
    const r = await como(tok.empresa)('POST', '/api/disponibilidades', { id_experiencia: idExp, fecha: dia(dias), hora_inicio: `${String(hora++).padStart(2, '0')}:00`, cupos_totales: cupos });
    assert.equal(r.status, 201, JSON.stringify(r.datos));
    return r.datos.id_disponibilidad;
}
const reservaTurista = async (idDisp, personas = 2) => {
    const r = await como(tok.turista)('POST', '/api/reservas', { id_disponibilidad: idDisp, cantidad_personas: personas, acepta_condiciones: true });
    assert.equal(r.status, 201, JSON.stringify(r.datos));
    return r.datos;
};
const reservaInterna = async (idDisp, personas = 1) => {
    const r = await como(tok.vendedor)('POST', '/api/reservas', { id_disponibilidad: idDisp, cantidad_personas: personas, canal: 'WhatsApp', id_cliente: 3, observaciones: `PRUEBA ${++nInterna}` });
    assert.equal(r.status, 201, JSON.stringify(r.datos));
    return r.datos.id_reserva;
};
const cupos = async (id) => (await db.query('SELECT cupos_reservados FROM disponibilidad_experiencia WHERE id_disponibilidad = ?', [id]))[0][0].cupos_reservados;
const reserva = async (id) => (await db.query('SELECT * FROM reserva WHERE id_reserva = ?', [id]))[0][0];
const eventos = async (entidad, id) => (await db.query('SELECT accion, id_usuario, motivo FROM evento_auditoria WHERE entidad = ? AND id_entidad = ? ORDER BY id_evento', [entidad, id]))[0];

test('política de cancelación: regla por defecto, configuración por empresa y visibilidad pública', async (t) => {
    if (!hay004) return t.skip('sin la migración 004');
    const defecto = await como(tok.empresa)('GET', '/api/mi-empresa/politica-cancelacion');
    assert.equal(defecto.status, 200);
    assert.equal(defecto.datos.configurada, false);
    assert.equal(defecto.datos.admite_devolucion, false, 'sin política no se promete devolución');
    assert.match(defecto.datos.texto, /no implica una devolución automática/);
    const detalle = await api.llamar('GET', `/api/tours/${idExp}`);
    assert.equal(detalle.datos.politica_cancelacion.configurada, false, 'el turista ve la regla antes de reservar');

    const politica = { horas_minimas_cancelacion: 72, admite_devolucion: true, porcentaje_devolucion: 50, horas_vencimiento_pendiente: 12, texto_condiciones: 'PRUEBA: condiciones particulares de la empresa.' };
    assert.equal((await como(tok.coord)('PUT', '/api/mi-empresa/politica-cancelacion', politica)).status, 403, 'solo el administrador de la empresa la edita');
    assert.equal((await como(tok.empresa)('PUT', '/api/mi-empresa/politica-cancelacion', { ...politica, porcentaje_devolucion: 150 })).status, 400);
    assert.equal((await como(tok.empresa)('PUT', '/api/mi-empresa/politica-cancelacion', { ...politica, admite_devolucion: false })).status, 400, 'sin devoluciones no hay porcentaje');
    const guardada = await como(tok.empresa)('PUT', '/api/mi-empresa/politica-cancelacion', politica);
    assert.equal(guardada.status, 200, JSON.stringify(guardada.datos));
    assert.equal(guardada.datos.horas_minimas_cancelacion, 72);
    assert.match((await api.llamar('GET', `/api/tours/${idExp}`)).datos.politica_cancelacion.texto, /72 horas/);
    // Aislamiento: la agencia 2 consulta la suya, no la de la agencia 1
    assert.equal((await como(tok.ag2)('GET', '/api/mi-empresa/politica-cancelacion')).datos.configurada, false);
    assert.equal((await eventos('politica_cancelacion', 1)).length, 1, 'el cambio queda auditado');
});

test('cancelaciones: motivo, responsable, fecha, plazo del turista y cupos liberados', async (t) => {
    if (!hay004) return t.skip('sin la migración 004');
    // Política vigente: 72 h. Un horario en 2 días queda fuera de plazo para el turista.
    const cerca = await horario(2);
    const r1 = await reservaTurista(cerca);
    assert.ok(r1.vence_en, 'la reserva guarda su vencimiento');
    assert.match(r1.condiciones_cancelacion, /72 horas/, 'y las condiciones aceptadas');
    const guardada = await reserva(r1.id_reserva);
    assert.ok(guardada.condiciones_aceptadas_en);
    const fuera = await como(tok.turista)('DELETE', `/api/reservas/${r1.id_reserva}`);
    assert.deepEqual([fuera.status, fuera.datos.motivo], [409, 'FUERA_DE_PLAZO']);

    // La empresa sí puede cancelar, pero con motivo
    assert.equal((await como(tok.vendedor)('DELETE', `/api/reservas/${r1.id_reserva}`)).status, 400, 'el personal debe indicar motivo');
    const antes = await cupos(cerca);
    assert.equal((await como(tok.vendedor)('DELETE', `/api/reservas/${r1.id_reserva}`, { motivo: 'El cliente pidió cancelar por WhatsApp' })).status, 200);
    const cancelada = await reserva(r1.id_reserva);
    assert.equal(cancelada.estado_reserva, 'Cancelada');
    assert.equal(cancelada.motivo_cancelacion, 'El cliente pidió cancelar por WhatsApp');
    assert.ok(cancelada.cancelado_por && cancelada.cancelado_en);
    assert.equal(await cupos(cerca), antes - 2, 'libera cupos');
    assert.deepEqual((await eventos('reserva', r1.id_reserva)).map((e) => e.accion), ['crear', 'cancelar']);

    // Dentro de plazo, el turista cancela; su motivo es opcional
    const lejos = await horario(30);
    const r2 = await reservaTurista(lejos);
    assert.equal((await como(tok.turista)('DELETE', `/api/reservas/${r2.id_reserva}`)).status, 200);
    const propia = await reserva(r2.id_reserva);
    assert.equal(propia.cancelado_por, usuarioTurista.id_usuario);
    assert.ok(propia.motivo_cancelacion);

    // PUT a Cancelada también exige motivo y lo guarda
    const r3 = await reservaInterna(lejos);
    assert.equal((await como(tok.vendedor)('PUT', `/api/reservas/${r3}`, { estado_reserva: 'Cancelada' })).status, 400);
    assert.equal((await como(tok.vendedor)('PUT', `/api/reservas/${r3}`, { estado_reserva: 'Cancelada', motivo: 'Sin respuesta del cliente' })).status, 200);
    assert.equal((await reserva(r3)).motivo_cancelacion, 'Sin respuesta del cliente');
    // Reactivar limpia los datos de la cancelación
    assert.equal((await como(tok.vendedor)('PUT', `/api/reservas/${r3}`, { estado_reserva: 'Pendiente' })).status, 200);
    assert.equal((await reserva(r3)).motivo_cancelacion, null);
});

test('vencimiento automático: solo pendientes sin pagos, idempotente y auditado', async (t) => {
    if (!hay004) return t.skip('sin la migración 004');
    const d = await horario(20);
    const sinPago = await reservaInterna(d, 2);
    const conPago = await reservaInterna(d, 1);
    const confirmada = await reservaInterna(d, 3);   // cantidades distintas: el backend ya agrupa reservas idénticas de 2 min
    assert.equal((await como(tok.vendedor)('POST', '/api/pagos', { id_reserva: conPago, monto_pago: 10000, metodo_pago: 'Efectivo' })).status, 201);
    assert.equal((await como(tok.vendedor)('PUT', `/api/reservas/${confirmada}`, { estado_reserva: 'Confirmada' })).status, 200);
    // Se adelanta el plazo en la base temporal de pruebas para simular que ya pasó
    await db.query('UPDATE reserva SET vence_en = NOW() - INTERVAL 1 MINUTE WHERE id_reserva IN (?, ?, ?)', [sinPago, conPago, confirmada]);
    const antes = await cupos(d);

    assert.equal((await como(tok.empresa)('POST', '/api/procesos/ejecutar')).status, 403, 'solo el administrador de la plataforma');
    const corrida = await como(tok.admin)('POST', '/api/procesos/ejecutar');
    assert.equal(corrida.status, 200);
    assert.ok(corrida.datos.reservas_vencidas >= 1);
    assert.equal((await reserva(sinPago)).estado_reserva, 'Vencida');
    assert.equal((await reserva(conPago)).estado_reserva, 'Pendiente', 'una reserva con pagos nunca vence');
    assert.equal((await reserva(confirmada)).estado_reserva, 'Confirmada');
    assert.equal(await cupos(d), antes - 2, 'libera los cupos de la vencida');
    const ev = await eventos('reserva', sinPago);
    assert.equal(ev.at(-1).accion, 'vencer');
    assert.equal(ev.at(-1).id_usuario, null, 'lo registra el sistema');

    // Idempotente: una segunda corrida no vuelve a liberar cupos ni a registrar eventos
    await como(tok.admin)('POST', '/api/procesos/ejecutar');
    assert.equal(await cupos(d), antes - 2);
    assert.equal((await eventos('reserva', sinPago)).filter((e) => e.accion === 'vencer').length, 1);
    // Una reserva vencida no admite pagos ni se cancela otra vez
    assert.equal((await como(tok.vendedor)('POST', '/api/pagos', { id_reserva: sinPago, monto_pago: 1000, metodo_pago: 'Efectivo' })).status, 409);
    assert.equal((await como(tok.vendedor)('DELETE', `/api/reservas/${sinPago}`, { motivo: 'Prueba de cancelación' })).datos.motivo, 'RESERVA_VENCIDA');
});

test('pagos: el mismo pago enviado dos veces se registra una sola vez', async (t) => {
    if (!hay004) return t.skip('sin la migración 004');
    const d = await horario(25);
    const id = await reservaInterna(d, 2);
    const pago = { id_reserva: id, monto_pago: 50000, metodo_pago: 'Transferencia', referencia_pago: 'PRUEBA-DUP-1' };
    const [a, b] = await Promise.all([como(tok.vendedor)('POST', '/api/pagos', pago), como(tok.vendedor)('POST', '/api/pagos', pago)]);
    assert.deepEqual([a.status, b.status].sort(), [200, 201], 'simultáneos: uno se registra y el otro se reconoce como duplicado');
    const repetido = await como(tok.vendedor)('POST', '/api/pagos', pago);
    assert.equal(repetido.datos.duplicado, true);
    const [[{ n }]] = await db.query("SELECT COUNT(*) n FROM pago WHERE id_reserva = ? AND estado_pago = 'Vigente'", [id]);
    assert.equal(n, 1);
    // Un pago distinto (otra referencia) sí se registra
    assert.equal((await como(tok.vendedor)('POST', '/api/pagos', { ...pago, referencia_pago: 'PRUEBA-DUP-2' })).status, 201);
});

test('devoluciones: flujo Solicitada → Aprobada → Procesada sin tocar el pago original', async (t) => {
    if (!hay004) return t.skip('sin la migración 004');
    const d = await horario(26);
    const id = await reservaInterna(d, 2);
    const p = await como(tok.vendedor)('POST', '/api/pagos', { id_reserva: id, monto_pago: 80000, metodo_pago: 'Efectivo' });
    const idPago = p.datos.id_pago ?? p.datos.pago?.id_pago;
    assert.ok(idPago, JSON.stringify(p.datos));
    const [[original]] = await db.query('SELECT * FROM pago WHERE id_pago = ?', [idPago]);

    assert.equal((await como(tok.vendedor)('POST', '/api/devoluciones', { id_pago: idPago, monto: 90000, motivo: 'Supera el pago' })).datos.motivo, 'MONTO_SUPERA_PAGO');
    assert.equal((await como(tok.vendedor)('POST', '/api/devoluciones', { id_pago: idPago, monto: 40000 })).status, 400, 'motivo obligatorio');
    const sol = await como(tok.vendedor)('POST', '/api/devoluciones', { id_pago: idPago, monto: 40000, motivo: 'Cancelación aceptada por la empresa' });
    assert.equal(sol.status, 201, JSON.stringify(sol.datos));
    const idDev = sol.datos.devolucion.id_devolucion;
    assert.equal(sol.datos.devolucion.estado, 'Solicitada');

    assert.equal((await como(tok.vendedor)('PATCH', `/api/devoluciones/${idDev}`, { accion: 'aprobar' })).status, 403, 'el vendedor no aprueba');
    assert.equal((await como(tok.ag2)('PATCH', `/api/devoluciones/${idDev}`, { accion: 'aprobar' })).status, 404, 'otra empresa no la ve');
    assert.ok(!(await como(tok.ag2)('GET', '/api/devoluciones')).datos.some((x) => x.id_devolucion === idDev));
    assert.equal((await como(tok.empresa)('PATCH', `/api/devoluciones/${idDev}`, { accion: 'procesar' })).datos.motivo, 'TRANSICION_NO_VALIDA', 'no se procesa sin aprobar');
    assert.equal((await como(tok.empresa)('PATCH', `/api/devoluciones/${idDev}`, { accion: 'aprobar' })).datos.devolucion.estado, 'Aprobada');
    const proc = await como(tok.empresa)('PATCH', `/api/devoluciones/${idDev}`, { accion: 'procesar', referencia: 'PRUEBA-COMPROBANTE-1' });
    assert.equal(proc.datos.devolucion.estado, 'Procesada');
    assert.ok(proc.datos.devolucion.procesado_por && proc.datos.devolucion.procesado_en);

    // El pago original queda exactamente igual
    const [[despues]] = await db.query('SELECT * FROM pago WHERE id_pago = ?', [idPago]);
    assert.deepEqual(despues, original);
    const cuenta = await como(tok.vendedor)('GET', `/api/pagos/estado-cuenta?id_reserva=${id}`);
    assert.equal(cuenta.datos.devuelto, 40000);
    assert.equal(cuenta.datos.neto_recibido, 40000);
    // Lo comprometido no supera el pago; una rechazada libera su monto
    const otra = await como(tok.vendedor)('POST', '/api/devoluciones', { id_pago: idPago, monto: 40000, motivo: 'Segunda devolución' });
    assert.equal(otra.status, 201);
    assert.equal((await como(tok.vendedor)('POST', '/api/devoluciones', { id_pago: idPago, monto: 1, motivo: 'Ya no queda saldo' })).status, 409);
    assert.equal((await como(tok.empresa)('PATCH', `/api/devoluciones/${otra.datos.devolucion.id_devolucion}`, { accion: 'rechazar' })).status, 400, 'rechazar exige observaciones');
    assert.equal((await como(tok.empresa)('PATCH', `/api/devoluciones/${otra.datos.devolucion.id_devolucion}`, { accion: 'rechazar', observaciones: 'No corresponde según la política' })).status, 200);
    assert.equal((await como(tok.vendedor)('POST', '/api/devoluciones', { id_pago: idPago, monto: 1, motivo: 'Ahora sí queda saldo' })).status, 201);
    // No se eliminan
    await assert.rejects(db.query('DELETE FROM devolucion WHERE id_devolucion = ?', [idDev]));
    assert.deepEqual((await eventos('devolucion', idDev)).map((e) => e.accion), ['solicitar', 'aprobar', 'procesar']);
});

test('notificaciones de reservas: el turista recibe las de su reserva', async (t) => {
    if (!hay004) return t.skip('sin la migración 004');
    const [filas] = await db.query("SELECT tipo, envio_correo FROM notificacion WHERE id_usuario = ? ORDER BY id_notificacion", [usuarioTurista.id_usuario]);
    assert.ok(filas.some((f) => f.tipo === 'reserva_cancelada'));
    assert.ok(filas.every((f) => f.envio_correo !== 'Enviado'), 'nada figura como enviado por correo sin proveedor');
});
