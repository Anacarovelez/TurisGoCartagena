// Recorrido funcional sobre la BASE DE DEMOSTRACIÓN (datos ficticios, scripts/instalarBD.js).
// Es la prueba principal del paquete de distribución: inicia sesión con las 7 cuentas demo y recorre
// los flujos centrales. Con el punto de partida histórico (proyecto original) se omite.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');

const CLAVE_DEMO = 'TurisGoDemo2026';   // contraseña PÚBLICA de las cuentas ficticias (database/README.md)
const PERFILES = {
    admin: ['admin.demo@example.com', 'admin', null],
    empresa1: ['empresa1.demo@example.com', 'empresa', 'administrador'],
    vendedor: ['vendedor.demo@example.com', 'empresa', 'vendedor'],
    coordinador: ['coordinador.demo@example.com', 'empresa', 'coordinador'],
    conductor: ['conductor.demo@example.com', 'empresa', 'conductor'],
    empresa2: ['empresa2.demo@example.com', 'empresa', 'administrador'],
    turista: ['turista.demo@example.com', 'turista', null]
};
const demo = h.FIXTURE === 'demo';
let backend, api, db;
const tok = {};
const dia = (n) => { const d = new Date(Date.now() + n * 86400000); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

before(async () => {
    if (!demo) return;
    await h.prepararBD();
    db = await h.conectar();
    backend = await h.iniciarBackend(3139);
    api = h.crearCliente(backend.url);
});
after(async () => { backend?.detener(); await db?.end(); });
const como = (p) => (m, ruta, body) => api.llamar(m, ruta, { token: tok[p], body });
const omitir = (t) => (demo ? false : (t.skip('solo con la base de demostración (TEST_FIXTURE=demo)'), true));

test('las 7 cuentas demo inician sesión con su rol', async (t) => {
    if (omitir(t)) return;
    for (const [perfil, [email, rol, rolEmpresa]] of Object.entries(PERFILES)) {
        const r = await api.llamar('POST', '/api/auth/login', { body: { email, password: CLAVE_DEMO } });
        assert.equal(r.status, 200, `${email}: ${JSON.stringify(r.datos)}`);
        assert.equal(r.datos.usuario.rol, rol);
        assert.equal(r.datos.usuario.rol_empresa ?? null, rolEmpresa);
        tok[perfil] = r.datos.token;
    }
    assert.equal((await api.llamar('POST', '/api/auth/login', { body: { email: 'admin.demo@example.com', password: 'Incorrecta2026' } })).status, 401);
    const [[{ n }]] = await db.query("SELECT COUNT(*) n FROM usuario WHERE email NOT LIKE '%.demo@example.com'");
    assert.equal(n, 0, 'la base de demostración solo tiene cuentas ficticias');
});

test('aislamiento entre las dos empresas demo', async (t) => {
    if (omitir(t)) return;
    const ag1 = (await como('empresa1')('GET', '/api/tours/gestion')).datos;
    const ag2 = (await como('empresa2')('GET', '/api/tours/gestion')).datos;
    assert.ok(ag1.length && ag1.every((x) => x.id_agencia === 1));
    assert.ok(ag2.length && ag2.every((x) => x.id_agencia === 2));
    assert.ok((await como('empresa2')('GET', '/api/vehiculos')).datos.every((v) => v.id_agencia === 2));
    assert.ok(!(await como('empresa2')('GET', '/api/reservas')).datos.some((r) => r.id_agencia === 1));
    const exp = ag1[0];
    assert.equal((await como('empresa2')('PUT', `/api/tours/${exp.id_experiencia}`, { nombre_experiencia: 'Intento', precio_por_persona: 1 })).status, 404);
    assert.equal((await como('vendedor')('GET', '/api/empleados')).status, 403, 'el vendedor no ve el equipo');
    assert.equal((await como('conductor')('GET', '/api/reservas')).status, 403, 'el conductor no ve reservas');
});

test('Marketplace, reserva, pagos y devolución', async (t) => {
    if (omitir(t)) return;
    const publico = (await api.llamar('GET', '/api/tours')).datos;
    assert.ok(publico.every((x) => x.estado_experiencia === 'Activa'), 'el Marketplace no muestra experiencias inactivas');
    const exp = publico.find((x) => x.id_agencia === 1 && Number(x.horarios_reservables) > 0);
    assert.ok(exp, 'hay experiencias con horarios futuros');
    assert.ok((await api.llamar('GET', `/api/tours/${exp.id_experiencia}`)).datos.politica_cancelacion, 'muestra las condiciones antes de reservar');
    const [horario] = (await api.llamar('GET', `/api/disponibilidades?id_experiencia=${exp.id_experiencia}&futuras=1`)).datos;

    const r = await como('turista')('POST', '/api/reservas', { id_disponibilidad: horario.id_disponibilidad, cantidad_personas: 2, acepta_condiciones: true });
    assert.equal(r.status, 201, JSON.stringify(r.datos));
    assert.ok(r.datos.vence_en);
    const id = r.datos.id_reserva;
    assert.ok((await como('vendedor')('GET', '/api/reservas')).datos.some((x) => x.id_reserva === id), 'la reserva llega al panel');
    assert.equal((await como('vendedor')('PUT', `/api/reservas/${id}`, { estado_reserva: 'Confirmada' })).status, 200);

    const pago = { id_reserva: id, monto_pago: 50000, metodo_pago: 'Transferencia', referencia_pago: 'DEMO-001' };
    const p = await como('vendedor')('POST', '/api/pagos', pago);
    assert.equal(p.status, 201);
    assert.equal(p.datos.estado_cuenta.estado_financiero, 'Abonada');
    assert.equal((await como('vendedor')('POST', '/api/pagos', pago)).datos.duplicado, true, 'no duplica el pago');

    const dev = await como('vendedor')('POST', '/api/devoluciones', { id_pago: p.datos.id_pago, monto: 20000, motivo: 'Devolución de prueba' });
    assert.equal(dev.status, 201);
    const idDev = dev.datos.devolucion.id_devolucion;
    assert.equal((await como('vendedor')('PATCH', `/api/devoluciones/${idDev}`, { accion: 'aprobar' })).status, 403);
    assert.equal((await como('empresa1')('PATCH', `/api/devoluciones/${idDev}`, { accion: 'aprobar' })).status, 200);
    assert.equal((await como('empresa1')('PATCH', `/api/devoluciones/${idDev}`, { accion: 'procesar', referencia: 'COMP-1' })).datos.devolucion.estado, 'Procesada');
    const cuenta = (await como('vendedor')('GET', `/api/pagos/estado-cuenta?id_reserva=${id}`)).datos;
    assert.equal(cuenta.devuelto, 20000);

    // Cancelación con motivo por la empresa
    assert.equal((await como('vendedor')('DELETE', `/api/reservas/${id}`)).status, 400, 'exige motivo');
    assert.equal((await como('vendedor')('DELETE', `/api/reservas/${id}`, { motivo: 'El cliente cambió de planes' })).status, 200);
    const [[c]] = await db.query('SELECT estado_reserva, motivo_cancelacion, cancelado_por FROM reserva WHERE id_reserva = ?', [id]);
    assert.equal(c.estado_reserva, 'Cancelada');
    assert.ok(c.motivo_cancelacion && c.cancelado_por);
});

test('servicio, asignación y operación del conductor', async (t) => {
    if (omitir(t)) return;
    const s = await como('coordinador')('POST', '/api/servicios', { fecha_servicio: dia(10), hora_servicio: '09:00', origen_ruta: 'Aeropuerto',
        destino_ruta: 'Bocagrande', cantidad_pasajeros: 3, valor_total: 90000, id_cliente: 2, id_tipo_servicio: 2 });
    assert.equal(s.status, 201, JSON.stringify(s.datos));
    const a = await como('coordinador')('POST', '/api/asignaciones', { id_servicio: s.datos.id_servicio, id_vehiculo: 1, id_conductor: 1 });
    assert.equal(a.status, 201, JSON.stringify(a.datos));
    const idA = a.datos.id_asignacion;

    const propias = (await como('conductor')('GET', '/api/asignaciones')).datos;
    assert.ok(propias.length && propias.every((x) => x.id_conductor === 1), 'el conductor solo ve sus asignaciones');
    const accion = (perfil, acc, motivo) => como(perfil)('PATCH', `/api/asignaciones/${idA}/estado`, { accion: acc, motivo });
    assert.equal((await accion('coordinador', 'confirmar')).status, 403, 'solo el conductor confirma');
    assert.equal((await accion('conductor', 'confirmar')).datos.estado_asignacion, 'Confirmada');
    assert.equal((await accion('conductor', 'iniciar')).datos.estado_servicio, 'En curso');
    assert.equal((await accion('conductor', 'novedad', 'Tráfico en la vía')).datos.estado_asignacion, 'Con novedad');
    assert.equal((await accion('coordinador', 'resolver_novedad', 'Se tomó una ruta alterna')).datos.estado_asignacion, 'En curso');
    assert.equal((await accion('conductor', 'finalizar')).datos.estado_servicio, 'Realizado');
    const hist = (await como('coordinador')('GET', `/api/asignaciones/${idA}/historial`)).datos;
    assert.deepEqual(hist.eventos.map((e) => e.accion).reverse(), ['crear', 'confirmar', 'iniciar', 'novedad', 'resolver_novedad', 'finalizar'], 'historial (del más reciente al más antiguo)');
    assert.equal(hist.novedades.length, 1);
});

test('reportes, notificaciones, cuenta y administración', async (t) => {
    if (omitir(t)) return;
    const rep = await como('coordinador')('GET', `/api/reportes/resumen?desde=${dia(-30)}&hasta=${dia(30)}`);
    assert.equal(rep.status, 200);
    assert.ok(rep.datos.reservas.total >= 1 && rep.datos.flota.vehiculos >= 1);
    assert.equal((await como('vendedor')('GET', '/api/reportes/resumen')).status, 403);
    assert.ok((await como('turista')('GET', '/api/notificaciones')).datos.notificaciones.length >= 1);
    assert.ok((await como('conductor')('GET', '/api/notificaciones')).datos.notificaciones.length >= 1);
    const cuenta = await como('turista')('GET', '/api/mi-cuenta');
    assert.equal(cuenta.status, 200);
    assert.ok(!('password_hash' in cuenta.datos));
    assert.equal((await como('admin')('GET', '/api/agencias')).datos.length, 2);
    assert.equal((await como('admin')('GET', '/api/solicitudes-titular')).status, 200);
    assert.equal((await como('empresa1')('GET', '/api/solicitudes-titular')).status, 403);
    const [[{ eventos }]] = await db.query('SELECT COUNT(*) eventos FROM evento_auditoria');
    assert.ok(eventos > 0, 'las operaciones quedaron auditadas');
    await assert.rejects(db.query('DELETE FROM evento_auditoria'), 'la auditoría no se puede borrar');
});

test('ninguna respuesta 500', (t) => {
    if (omitir(t)) return;
    assert.deepEqual(api.errores500(), []);
});
