// Prioridad 1 / E1: catálogo y horarios gestionados por la empresa.
// Aislamiento por agencia, validaciones de horarios y cupos sin sobreventa.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');

let backend, api, db, tokAdmin, historicoInicial;
const tok = {};
const turistas = [];
const CLAVE = 'PruebaSegura2026';
let expPropia, expAgencia2, horario;

// Huella de las reservas y pagos que existían antes de las pruebas: deben quedar intactos
let ultimaReservaHistorica;
const huellaHistorica = async () => (await db.query(
    `SELECT (SELECT COUNT(*) FROM pago) pagos, (SELECT COALESCE(SUM(monto_pago),0) FROM pago) montos,
            (SELECT GROUP_CONCAT(CONCAT(id_reserva,':',estado_reserva,':',cantidad_personas) ORDER BY id_reserva) FROM reserva WHERE id_reserva <= ?) reservas`,
    [ultimaReservaHistorica]))[0][0];

before(async () => {
    await h.prepararBD();
    backend = await h.iniciarBackend(3120);
    api = h.crearCliente(backend.url);
    db = await h.conectar();
    ultimaReservaHistorica = (await db.query('SELECT COALESCE(MAX(id_reserva),0) m FROM reserva'))[0][0].m;
    historicoInicial = await huellaHistorica();
    const [[admin]] = await db.query("SELECT * FROM usuario WHERE rol='admin' LIMIT 1");
    tokAdmin = h.token(admin, 'admin');
    const login = async (email) => (await api.llamar('POST', '/api/auth/login', { body: { email, password: CLAVE } })).datos.token;

    for (const [agencia, nombre] of [[1, 'agencia1'], [2, 'agencia2']]) {
        await api.llamar('POST', '/api/usuarios', { token: tokAdmin, body: { nombre: `PRUEBA ${nombre}`, email: `prueba.${nombre}@turisgo.test`, password: CLAVE, rol: 'empresa', id_agencia: agencia } });
        tok[nombre] = await login(`prueba.${nombre}@turisgo.test`);
    }
    for (const cargo of ['Vendedor', 'Coordinador']) {
        const e = await api.llamar('POST', '/api/empleados', { token: tokAdmin, body: { id_agencia: 1, nombres: 'PRUEBA', apellidos: cargo, cargo } });
        const email = `prueba.${cargo.toLowerCase()}@turisgo.test`;
        await api.llamar('POST', `/api/empleados/${e.datos.id_empleado}/acceso`, { token: tokAdmin, body: { email, password: CLAVE } });
        tok[cargo.toLowerCase()] = await login(email);
    }
    for (let i = 1; i <= 5; i++) {
        const r = await api.llamar('POST', '/api/auth/registro', { body: { acepta_tratamiento_datos: true, acepta_terminos: true, nombres: 'PRUEBA', apellidos: `Turista ${i}`, email: `prueba.cat${i}@turisgo.test`, password: CLAVE } });
        turistas.push(r.datos.token);
    }
    const otra = await api.llamar('POST', '/api/tours', { token: tok.agencia2, body: { nombre_experiencia: 'PRUEBA tour agencia 2', precio_por_persona: 50000, capacidad_maxima: 10 } });
    expAgencia2 = otra.datos.id_experiencia;
    assert.ok(tok.agencia1 && tok.agencia2 && tok.vendedor && tok.coordinador && turistas.length === 5 && expAgencia2);
});
after(async () => { backend?.detener(); await db?.end(); });

const tour = (t, body, id) => api.llamar(id ? 'PUT' : 'POST', id ? `/api/tours/${id}` : '/api/tours', { token: t, body });
const nuevoHorario = (t, body) => api.llamar('POST', '/api/disponibilidades', { token: t, body });
const editarHorario = (t, id, body) => api.llamar('PUT', `/api/disponibilidades/${id}`, { token: t, body });
const reservar = (t, id, personas) => api.llamar('POST', '/api/reservas', { token: t, body: { id_disponibilidad: id, cantidad_personas: personas } });
const base = { nombre_experiencia: 'PRUEBA Atardecer en velero', descripcion: 'Prueba', ubicacion: 'Bocagrande', duracion_horas: 2, precio_por_persona: 120000, capacidad_maxima: 10 };
const cupos = async (id) => (await db.query(
    `SELECT d.cupos_totales, d.cupos_reservados,
            (SELECT COALESCE(SUM(cantidad_personas),0) FROM reserva r WHERE r.id_disponibilidad = d.id_disponibilidad AND r.estado_reserva <> 'Cancelada') AS activas
     FROM disponibilidad_experiencia d WHERE d.id_disponibilidad = ?`, [id]))[0][0];

test('experiencias: crear en su propia agencia y validaciones', async () => {
    const r = await tour(tok.agencia1, { ...base, id_agencia: 2, imagen_url: 'https://example.com/velero.jpg' });
    assert.equal(r.status, 201, JSON.stringify(r.datos));
    expPropia = r.datos.id_experiencia;
    const [[guardada]] = await db.query('SELECT id_agencia, estado_experiencia, imagen_url FROM experiencia WHERE id_experiencia = ?', [expPropia]);
    assert.deepEqual([guardada.id_agencia, guardada.estado_experiencia], [1, 'Activa'], 'la agencia sale del token, no del formulario');

    for (const [cambio, motivo] of [
        [{ estado_experiencia: 'Borrada' }, 'estado inválido'],
        [{ imagen_url: 'javascript:alert(1)' }, 'imagen con javascript:'],
        [{ imagen_url: 'ftp://example.com/a.jpg' }, 'imagen que no es http(s)'],
        [{ imagen_url: 'no es una url' }, 'imagen sin formato de URL'],
        [{ nombre_experiencia: 'x'.repeat(151) }, 'nombre muy largo'],
        [{ precio_por_persona: -1 }, 'precio negativo'],
        [{ capacidad_maxima: 0 }, 'capacidad cero']
    ]) {
        assert.equal((await tour(tok.agencia1, { ...base, ...cambio })).status, 400, motivo);
    }
});

test('experiencias: editar y desactivar solo las propias', async () => {
    assert.equal((await tour(tok.agencia1, { ...base, precio_por_persona: 130000 }, expPropia)).status, 200);
    assert.equal((await tour(tok.coordinador, { ...base, precio_por_persona: 135000 }, expPropia)).status, 200, 'el coordinador gestiona el catálogo');
    assert.equal((await tour(tok.vendedor, { ...base }, expPropia)).status, 403, 'el vendedor no gestiona el catálogo');
    assert.equal((await tour(tok.agencia2, { ...base, nombre_experiencia: 'Robada' }, expPropia)).status, 404, 'otra empresa no puede editarla');
    assert.equal((await api.llamar('DELETE', `/api/tours/${expPropia}`, { token: tok.agencia2 })).status, 404, 'ni eliminarla');
    assert.equal((await tour(tok.agencia1, { ...base }, expAgencia2)).status, 404, 'ni la agencia 1 la de la agencia 2');

    const [[e]] = await db.query('SELECT id_agencia, nombre_experiencia, precio_por_persona FROM experiencia WHERE id_experiencia = ?', [expPropia]);
    assert.deepEqual([e.id_agencia, e.nombre_experiencia, Number(e.precio_por_persona)], [1, base.nombre_experiencia, 135000]);
});

test('horarios: crear con validaciones y aislamiento', async () => {
    const r = await nuevoHorario(tok.agencia1, { id_experiencia: expPropia, fecha: '2027-09-10', hora_inicio: '16:00', hora_fin: '18:00', cupos_totales: 5 });
    assert.equal(r.status, 201, JSON.stringify(r.datos));
    horario = r.datos.id_disponibilidad;

    for (const [body, esperado, motivo] of [
        [{ fecha: '2025-01-10' }, 400, 'fecha pasada'],
        [{ fecha: new Date(Date.now() - 864e5).toISOString().slice(0, 10) }, 400, 'ayer'],
        [{ fecha: '2027-02-30' }, 400, 'fecha inexistente'],
        [{ hora_inicio: '25:00' }, 400, 'hora inexistente'],
        [{ hora_inicio: '18:00', hora_fin: '16:00' }, 400, 'termina antes de empezar'],
        [{ hora_fin: '16:00' }, 400, 'termina cuando empieza'],
        [{ cupos_totales: 11 }, 400, 'más cupos que la capacidad (10)'],
        [{ cupos_totales: 0 }, 400, 'cero cupos'],
        [{}, 409, 'horario duplicado']
    ]) {
        const x = await nuevoHorario(tok.agencia1, { id_experiencia: expPropia, fecha: '2027-09-10', hora_inicio: '16:00', hora_fin: '18:00', cupos_totales: 5, ...body });
        assert.equal(x.status, esperado, `${motivo}: ${JSON.stringify(x.datos)}`);
    }
    assert.equal((await nuevoHorario(tok.agencia2, { id_experiencia: expPropia, fecha: '2027-09-11', hora_inicio: '09:00', cupos_totales: 2 })).status, 404, 'otra empresa no programa en experiencias ajenas');
    assert.equal((await nuevoHorario(tok.vendedor, { id_experiencia: expPropia, fecha: '2027-09-11', hora_inicio: '09:00', cupos_totales: 2 })).status, 403);
    assert.equal((await nuevoHorario(tok.coordinador, { id_experiencia: expPropia, fecha: '2027-09-11', hora_inicio: '09:00', cupos_totales: 2 })).status, 201, 'el coordinador sí');

    const publicos = await api.llamar('GET', `/api/disponibilidades?id_experiencia=${expPropia}&futuras=1`);
    assert.ok(publicos.datos.some((d) => d.id_disponibilidad === horario), 'aparece en el Marketplace');
});

test('horarios: editar sin reservas, y límites al editar', async () => {
    assert.equal((await editarHorario(tok.agencia2, horario, { cupos_totales: 3 })).status, 404, 'otra empresa no lo edita');
    assert.equal((await editarHorario(tok.agencia1, horario, { id_experiencia: expAgencia2 })).status, 404, 'no se mueve a una experiencia ajena');
    assert.equal((await editarHorario(tok.agencia1, horario, { fecha: '2025-05-05' })).status, 400, 'no se mueve al pasado');
    assert.equal((await editarHorario(tok.agencia1, horario, { hora_fin: '15:00' })).status, 400, 'fin antes del inicio');
    assert.equal((await editarHorario(tok.agencia1, horario, { cupos_totales: 11 })).status, 400, 'supera la capacidad');
    assert.equal((await editarHorario(tok.agencia1, horario, { hora_inicio: '' })).status, 400, 'inicio vacío');
    const mover = await editarHorario(tok.agencia1, horario, { fecha: '2027-09-12', hora_inicio: '15:30', hora_fin: '' });
    assert.equal(mover.status, 200, JSON.stringify(mover.datos));
    const [[d]] = await db.query("SELECT DATE_FORMAT(fecha,'%Y-%m-%d') f, hora_inicio, hora_fin FROM disponibilidad_experiencia WHERE id_disponibilidad = ?", [horario]);
    assert.deepEqual([d.f, d.hora_inicio, d.hora_fin], ['2027-09-12', '15:30:00', null], 'sin reservas se puede reprogramar');
});

test('horarios con reservas: solo cupos o estado, y nunca por debajo de lo reservado', async () => {
    assert.equal((await reservar(turistas[0], horario, 2)).status, 201);
    const conReserva = await editarHorario(tok.agencia1, horario, { fecha: '2027-09-13' });
    assert.deepEqual([conReserva.status, conReserva.datos.motivo], [409, 'HORARIO_CON_RESERVAS']);
    assert.equal((await editarHorario(tok.agencia1, horario, { hora_inicio: '10:00' })).status, 409);
    assert.equal((await editarHorario(tok.agencia1, horario, { cupos_totales: 1 })).status, 409, 'por debajo de los 2 reservados');
    assert.equal((await editarHorario(tok.agencia1, horario, { fecha: '2027-09-12', cupos_totales: 6 })).status, 200, 'misma fecha + más cupos: permitido');
    const c = await cupos(horario);
    assert.deepEqual([c.cupos_totales, c.cupos_reservados, Number(c.activas)], [6, 2, 2]);
});

test('desactivar horario y experiencia los retira del Marketplace sin tocar reservas', async () => {
    assert.equal((await editarHorario(tok.agencia1, horario, { estado_disponibilidad: 'Inactiva' })).status, 200);
    let publicos = await api.llamar('GET', `/api/disponibilidades?id_experiencia=${expPropia}&futuras=1`);
    assert.ok(!publicos.datos.some((d) => d.id_disponibilidad === horario));
    assert.equal((await reservar(turistas[1], horario, 1)).status, 409, 'un horario inactivo no se reserva');
    assert.equal((await editarHorario(tok.agencia1, horario, { estado_disponibilidad: 'Activa' })).status, 200);

    assert.equal((await tour(tok.agencia1, { ...base, estado_experiencia: 'Inactiva' }, expPropia)).status, 200);
    publicos = await api.llamar('GET', `/api/disponibilidades?id_experiencia=${expPropia}&futuras=1`);
    assert.equal(publicos.datos.length, 0, 'experiencia inactiva: ningún horario reservable');
    assert.equal((await reservar(turistas[1], horario, 1)).status, 409);
    assert.equal((await tour(tok.agencia1, { ...base }, expPropia)).status, 200, 'reactivada');
    assert.equal((await cupos(horario)).cupos_reservados, 2, 'la reserva existente sigue igual');
});

test('la capacidad de la experiencia no baja de los cupos de sus horarios futuros', async () => {
    const r = await tour(tok.agencia1, { ...base, capacidad_maxima: 4 }, expPropia);
    assert.equal(r.status, 409, JSON.stringify(r.datos));
    assert.equal((await tour(tok.agencia1, { ...base, capacidad_maxima: 8 }, expPropia)).status, 200);
});

test('un horario que ya pasó no se edita', async () => {
    const [{ insertId }] = await db.query('INSERT INTO disponibilidad_experiencia (id_experiencia, fecha, hora_inicio, cupos_totales) VALUES (?, \'2025-03-01\', \'09:00\', 5)', [expPropia]);
    const r = await editarHorario(tok.agencia1, insertId, { cupos_totales: 3 });
    assert.deepEqual([r.status, r.datos.motivo], [409, 'HORARIO_VENCIDO']);
});

test('sin sobreventa: reservas simultáneas mientras la empresa reduce los cupos', async () => {
    const nuevo = await nuevoHorario(tok.agencia1, { id_experiencia: expPropia, fecha: '2027-10-01', hora_inicio: '09:00', cupos_totales: 5 });
    const id = nuevo.datos.id_disponibilidad;
    // 5 viajeros piden 2 cupos cada uno (10 > 5) y, a la vez, la empresa baja los cupos a 3
    const resultados = await Promise.all([
        ...turistas.map((t) => reservar(t, id, 2)),
        editarHorario(tok.agencia1, id, { cupos_totales: 3 })
    ]);
    const reservas = resultados.slice(0, 5);
    assert.ok(reservas.every((r) => [201, 409].includes(r.status)), JSON.stringify(reservas.map((r) => r.status)));
    const c = await cupos(id);
    assert.ok(c.cupos_reservados <= c.cupos_totales, `sobreventa: ${JSON.stringify(c)}`);
    assert.equal(c.cupos_reservados, Number(c.activas), 'el contador coincide con las reservas activas');
    assert.equal(reservas.filter((r) => r.status === 201).length * 2, c.cupos_reservados);

    // Cancelar libera los cupos y el contador sigue cuadrando
    const aceptada = reservas.find((r) => r.status === 201);
    const t = turistas[reservas.indexOf(aceptada)];
    assert.equal((await api.llamar('DELETE', `/api/reservas/${aceptada.datos.id_reserva}`, { token: t })).status, 200);
    const despues = await cupos(id);
    assert.equal(despues.cupos_reservados, c.cupos_reservados - 2);
    assert.equal(despues.cupos_reservados, Number(despues.activas));
});

test('un horario con reservas (aunque estén canceladas) no se puede eliminar', async () => {
    const intento = await api.llamar('DELETE', `/api/disponibilidades/${horario}`, { token: tok.agencia1 });
    assert.equal(intento.status, 409, JSON.stringify(intento.datos));
    const [[cancelada]] = await db.query("SELECT DISTINCT id_disponibilidad FROM reserva WHERE estado_reserva = 'Cancelada' AND id_disponibilidad IN (SELECT id_disponibilidad FROM disponibilidad_experiencia WHERE id_experiencia = ?)", [expPropia]);
    assert.equal((await api.llamar('DELETE', `/api/disponibilidades/${cancelada.id_disponibilidad}`, { token: tok.agencia1 })).status, 409, 'solo con reservas canceladas');
    assert.equal((await api.llamar('DELETE', `/api/disponibilidades/${horario}`, { token: tok.agencia2 })).status, 404, 'otra agencia ni lo ve');
    const [[n]] = await db.query('SELECT COUNT(*) n FROM disponibilidad_experiencia WHERE id_disponibilidad IN (?, ?)', [horario, cancelada.id_disponibilidad]);
    assert.equal(n.n, 2, 'siguen existiendo');
});

test('el listado público informa cupos totales, ocupados y disponibles coherentes', async () => {
    const lista = await api.llamar('GET', `/api/disponibilidades?id_experiencia=${expPropia}`);
    for (const d of lista.datos) {
        const c = await cupos(d.id_disponibilidad);
        assert.deepEqual([d.cupos_totales, d.cupos_reservados, d.cupos_disponibles], [c.cupos_totales, c.cupos_reservados, c.cupos_totales - c.cupos_reservados]);
        assert.equal(d.cupos_reservados, Number(c.activas), `horario ${d.id_disponibilidad}: contador = reservas activas`);
    }
});

test('reservas y pagos históricos intactos', async () => {
    assert.deepEqual(await huellaHistorica(), historicoInicial);
});

test('ninguna respuesta 500', () => assert.deepEqual(api.errores500(), []));
