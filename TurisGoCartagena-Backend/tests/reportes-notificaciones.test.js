// Etapa 6: reportes por empresa y período (aislados y coherentes con los datos) y
// notificaciones en la aplicación (solo las propias, nunca marcadas como enviadas por correo).
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');

let backend, api, db, hay004 = false, idExp, idDisp, idTurista;
const tok = {};
const hoy = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const enDias = (n) => { const d = new Date(Date.now() + n * 86400000); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

before(async () => {
    await h.prepararBD();
    db = await h.conectar();
    hay004 = await h.con004(db);
    backend = await h.iniciarBackend(3138);
    api = h.crearCliente(backend.url);
    const [[admin]] = await db.query("SELECT * FROM usuario WHERE rol='admin' LIMIT 1");
    tok.admin = h.token(admin, 'admin');
    tok.empresa = h.token(await h.crearCuentaEmpresa(db, { email: 'prueba.adm.rep@turisgo.test', rolEmpresa: 'administrador' }), 'empresa');
    tok.coord = h.token(await h.crearCuentaEmpresa(db, { email: 'prueba.coord.rep@turisgo.test', rolEmpresa: 'coordinador' }), 'empresa');
    tok.vendedor = h.token(await h.crearCuentaEmpresa(db, { email: 'prueba.vend.rep@turisgo.test', rolEmpresa: 'vendedor' }), 'empresa');
    tok.conductor = h.token(await h.crearCuentaEmpresa(db, { email: 'prueba.cond.rep@turisgo.test', rolEmpresa: 'conductor', idConductor: 1 }), 'empresa');
    tok.ag2 = h.token(await h.crearCuentaEmpresa(db, { email: 'prueba.ag2.rep@turisgo.test', rolEmpresa: 'administrador', idAgencia: 2 }), 'empresa');
    const r = await api.llamar('POST', '/api/auth/registro', { body: { acepta_tratamiento_datos: true, acepta_terminos: true, nombres: 'PRUEBA', apellidos: 'Turista reportes', email: 'prueba.tur.rep@turisgo.test', password: 'PruebaSegura2026' } });
    tok.turista = r.datos.token;
    idTurista = r.datos.usuario.id_usuario;
    idExp = (await como(tok.empresa)('POST', '/api/tours', { nombre_experiencia: 'PRUEBA Reportes', precio_por_persona: 50000, capacidad_maxima: 10 })).datos.id_experiencia;
    idDisp = (await como(tok.empresa)('POST', '/api/disponibilidades', { id_experiencia: idExp, fecha: enDias(1), hora_inicio: '10:00', cupos_totales: 10 })).datos.id_disponibilidad;
});
after(async () => { backend?.detener(); await db?.end(); });

const como = (t) => (m, ruta, body) => api.llamar(m, ruta, { token: t, body });
const reporte = (t, q = '') => como(t)('GET', `/api/reportes/resumen?desde=${hoy()}&hasta=${enDias(1)}${q}`);

test('reportes: permisos, validaciones y aislamiento por empresa', async () => {
    assert.equal((await reporte(tok.coord)).status, 200, 'el coordinador ve los reportes');
    assert.equal((await reporte(tok.empresa)).status, 200);
    assert.equal((await reporte(tok.vendedor)).status, 403);
    assert.equal((await reporte(tok.conductor)).status, 403);
    assert.equal((await reporte(tok.turista)).status, 403);
    assert.equal((await como(tok.coord)('GET', '/api/reportes/resumen?desde=2026-13-01')).status, 400);
    assert.equal((await como(tok.coord)('GET', '/api/reportes/resumen?desde=2026-12-01&hasta=2026-11-01')).status, 400);

    const ag2Antes = (await reporte(tok.ag2)).datos;
    const ag1Antes = (await reporte(tok.empresa)).datos;
    // Una reserva de 2 personas (100.000) con un abono de 30.000 en la agencia 1
    const res = await como(tok.turista)('POST', '/api/reservas', { id_disponibilidad: idDisp, cantidad_personas: 2, acepta_condiciones: true });
    assert.equal(res.status, 201);
    assert.equal((await como(tok.vendedor)('POST', '/api/pagos', { id_reserva: res.datos.id_reserva, monto_pago: 30000, metodo_pago: 'Nequi' })).status, 201);

    const ag1 = (await reporte(tok.empresa)).datos;
    assert.equal(ag1.reservas.total, ag1Antes.reservas.total + 1);
    assert.equal(ag1.reservas.vendido, ag1Antes.reservas.vendido + 100000);
    assert.equal(ag1.pagos.recaudado, ag1Antes.pagos.recaudado + 30000);
    assert.equal(ag1.ocupacion.reservados, ag1Antes.ocupacion.reservados + 2);
    assert.ok(ag1.pagos.por_metodo.some((m) => m.metodo === 'Nequi'));
    // La agencia 2 no ve nada de la agencia 1
    assert.deepEqual((await reporte(tok.ag2)).datos.reservas, ag2Antes.reservas);
    assert.deepEqual((await reporte(tok.ag2)).datos.pagos, ag2Antes.pagos);
    // Una empresa no puede pedir el reporte de otra (id_agencia se ignora)
    assert.deepEqual((await reporte(tok.ag2, '&id_agencia=1')).datos.reservas, ag2Antes.reservas);
    // El administrador de la plataforma puede elegir la empresa
    assert.equal((await reporte(tok.admin, '&id_agencia=1')).datos.reservas.total, ag1.reservas.total);
});

test('reportes: los totales coinciden con la base de datos', async () => {
    const r = (await reporte(tok.empresa)).datos;
    const [[pagos]] = await db.query(
        `SELECT COALESCE(SUM(p.monto_pago), 0) AS total FROM pago p
         LEFT JOIN reserva rv ON rv.id_reserva = p.id_reserva LEFT JOIN disponibilidad_experiencia dv ON dv.id_disponibilidad = rv.id_disponibilidad
         LEFT JOIN experiencia ev ON ev.id_experiencia = dv.id_experiencia LEFT JOIN servicio sv ON sv.id_servicio = p.id_servicio
         WHERE p.estado_pago = 'Vigente' AND p.fecha_pago BETWEEN ? AND ? AND COALESCE(ev.id_agencia, sv.id_agencia) = 1`, [hoy(), enDias(1)]);
    assert.equal(r.pagos.recaudado, Number(pagos.total));
    const [[cupos]] = await db.query(
        `SELECT COALESCE(SUM(d.cupos_reservados), 0) AS n FROM disponibilidad_experiencia d JOIN experiencia e ON e.id_experiencia = d.id_experiencia
         WHERE d.fecha BETWEEN ? AND ? AND d.estado_disponibilidad = 'Activa' AND e.id_agencia = 1`, [hoy(), enDias(1)]);
    assert.equal(r.ocupacion.reservados, Number(cupos.n));
    assert.equal(r.ingresos.neto_recibido, r.pagos.recaudado - (r.ingresos.devuelto || 0));
});

test('notificaciones: cada usuario ve y marca solo las suyas', async (t) => {
    if (!hay004) return t.skip('sin la migración 004');
    const lista = await como(tok.turista)('GET', '/api/notificaciones');
    assert.equal(lista.status, 200);
    assert.ok(lista.datos.notificaciones.some((n) => n.tipo === 'pago_registrado'), 'el turista recibe el aviso del pago');
    assert.ok(lista.datos.no_leidas >= 1);
    // La empresa recibió el aviso de la reserva nueva
    assert.ok((await como(tok.empresa)('GET', '/api/notificaciones')).datos.notificaciones.some((n) => n.tipo === 'reserva_nueva'));
    const una = lista.datos.notificaciones[0];
    assert.equal((await como(tok.empresa)('PATCH', `/api/notificaciones/${una.id_notificacion}/leida`)).status, 404, 'no marca las ajenas');
    assert.equal((await como(tok.turista)('PATCH', `/api/notificaciones/${una.id_notificacion}/leida`)).status, 200);
    assert.equal((await como(tok.turista)('PATCH', '/api/notificaciones/leidas')).status, 200);
    assert.equal((await como(tok.turista)('GET', '/api/notificaciones?no_leidas=1')).datos.notificaciones.length, 0);
    const [[enviadas]] = await db.query("SELECT COUNT(*) n FROM notificacion WHERE envio_correo = 'Enviado'");
    assert.equal(enviadas.n, 0, 'ninguna figura como enviada por correo sin proveedor');
    assert.equal((await api.llamar('GET', '/api/notificaciones')).status, 401);
});

test('notificaciones: el conductor recibe el recordatorio de su servicio próximo, una sola vez', async (t) => {
    if (!hay004) return t.skip('sin la migración 004');
    const s = await como(tok.coord)('POST', '/api/servicios', { fecha_servicio: enDias(1), hora_servicio: '07:00', origen_ruta: 'Aeropuerto', destino_ruta: 'Bocagrande',
        cantidad_pasajeros: 2, valor_total: 70000, id_cliente: 3, id_tipo_servicio: 2 });
    assert.equal(s.status, 201, JSON.stringify(s.datos));
    // Se ubica dentro de las próximas 24 h (la base temporal de pruebas admite ajustar la hora)
    await db.query('UPDATE servicio SET fecha_servicio = DATE(NOW() + INTERVAL 2 HOUR), hora_servicio = TIME(NOW() + INTERVAL 2 HOUR) WHERE id_servicio = ?', [s.datos.id_servicio]);
    const a = await como(tok.coord)('POST', '/api/asignaciones', { id_servicio: s.datos.id_servicio, id_vehiculo: 4, id_conductor: 1 });
    assert.equal(a.status, 201, JSON.stringify(a.datos));
    await como(tok.admin)('POST', '/api/procesos/ejecutar');
    await como(tok.admin)('POST', '/api/procesos/ejecutar');
    const avisos = (await como(tok.conductor)('GET', '/api/notificaciones')).datos.notificaciones.filter((n) => n.tipo === 'servicio_proximo' && n.id_entidad === a.datos.id_asignacion);
    assert.equal(avisos.length, 1);
    assert.ok((await como(tok.conductor)('GET', '/api/notificaciones')).datos.notificaciones.some((n) => n.tipo === 'asignacion_nueva' || /asign/i.test(n.titulo)), 'y el aviso de la asignación');
});

test('ninguna respuesta 500', () => assert.deepEqual(api.errores500(), []));
