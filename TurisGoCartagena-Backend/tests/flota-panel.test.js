// T19: flota del panel de empresa. Cruces de horario (ventana de 2 h), capacidad,
// disponibilidad, licencia, retiro de operación con servicios pendientes,
// historial de asignaciones, aislamiento y permisos.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');

let backend, api, db, tokAdmin;
const tok = {};
const CLAVE = 'PruebaSegura2026';
const FECHA = '2027-10-20';
let van, buseta, ana, luis, s0800, s0930, s1000, s1200;   // recursos y servicios de prueba

before(async () => {
    await h.prepararBD();
    backend = await h.iniciarBackend(3123);
    api = h.crearCliente(backend.url);
    db = await h.conectar();
    const [[admin]] = await db.query("SELECT * FROM usuario WHERE rol='admin' LIMIT 1");
    tokAdmin = h.token(admin, 'admin');
    const login = async (email) => (await api.llamar('POST', '/api/auth/login', { body: { email, password: CLAVE } })).datos.token;
    for (const [ag, n] of [[1, 'agencia1'], [2, 'agencia2']]) {
        await api.llamar('POST', '/api/usuarios', { token: tokAdmin, body: { nombre: `PRUEBA ${n}`, email: `prueba.${n}@turisgo.test`, password: CLAVE, rol: 'empresa', id_agencia: ag } });
        tok[n] = await login(`prueba.${n}@turisgo.test`);
    }
    for (const cargo of ['Vendedor', 'Coordinador', 'Conductor']) {
        const e = await api.llamar('POST', '/api/empleados', { token: tokAdmin, body: { id_agencia: 1, nombres: 'PRUEBA', apellidos: cargo, cargo } });
        await api.llamar('POST', `/api/empleados/${e.datos.id_empleado}/acceso`, { token: tokAdmin, body: { email: `prueba.${cargo.toLowerCase()}@turisgo.test`, password: CLAVE } });
        tok[cargo.toLowerCase()] = await login(`prueba.${cargo.toLowerCase()}@turisgo.test`);
    }
    const crear = async (ruta, body, t = tok.coordinador) => {
        const r = await api.llamar('POST', ruta, { token: t, body });
        assert.equal(r.status, 201, `${ruta} ${JSON.stringify(r.datos)}`);
        return r.datos.id_vehiculo || r.datos.id_conductor || r.datos.id_servicio || r.datos.id;
    };
    van = await crear('/api/vehiculos', { placa: 'PRB-V10', tipo_vehiculo: 'Van', capacidad_pasajeros: 10 });
    buseta = await crear('/api/vehiculos', { placa: 'PRB-B20', tipo_vehiculo: 'Buseta', capacidad_pasajeros: 20 });
    ana = await crear('/api/conductores', { nombres: 'PRUEBA Ana', apellidos: 'Conductora', numero_documento: 'FLT-001', numero_licencia: 'L-1', fecha_vencimiento_licencia: '2030-01-01' });
    luis = await crear('/api/conductores', { nombres: 'PRUEBA Luis', apellidos: 'Conductor', numero_documento: 'FLT-002', numero_licencia: 'L-2', fecha_vencimiento_licencia: '2030-01-01' });
    const servicio = (hora, pasajeros) => crear('/api/servicios', { fecha_servicio: FECHA, hora_servicio: hora, origen_ruta: 'Aeropuerto', destino_ruta: 'Bocagrande', cantidad_pasajeros: pasajeros, valor_total: 100000, id_cliente: 1, id_tipo_servicio: 1 }, tok.agencia1);
    s0800 = await servicio('08:00', 8);
    s0930 = await servicio('09:30', 4);
    s1000 = await servicio('10:00', 15);
    s1200 = await servicio('12:00', 6);
});
after(async () => { backend?.detener(); await db?.end(); });

const asignar = (t, id_servicio, id_vehiculo, id_conductor) => api.llamar('POST', '/api/asignaciones', { token: t, body: { id_servicio, id_vehiculo, id_conductor } });
const editarVehiculo = (t, id, body) => api.llamar('PUT', `/api/vehiculos/${id}`, { token: t, body });
const conductor = (nombre, extra = {}) => ({ nombres: `PRUEBA ${nombre}`, apellidos: 'Conductor', numero_licencia: 'L-1', fecha_vencimiento_licencia: '2030-01-01', estado_conductor: 'Activo', ...extra });

test('asignar respeta capacidad y crea la asignación', async () => {
    const mucha = await asignar(tok.coordinador, s1000, van, ana);
    assert.deepEqual([mucha.status, mucha.datos.motivo], [409, 'CAPACIDAD_INSUFICIENTE'], '15 pasajeros en una van de 10');
    const ok = await asignar(tok.coordinador, s0800, van, ana);
    assert.equal(ok.status, 201, JSON.stringify(ok.datos));
    const dup = await asignar(tok.coordinador, s0800, buseta, luis);
    assert.deepEqual([dup.status, dup.datos.motivo], [409, 'SERVICIO_YA_ASIGNADO'], 'un servicio, una asignación');
});

test('cruces de horario: menos de 2 horas el mismo día es conflicto; 2 horas o más, no', async () => {
    const vehiculo = await asignar(tok.coordinador, s0930, van, luis);
    assert.deepEqual([vehiculo.status, vehiculo.datos.motivo], [409, 'RECURSO_OCUPADO'], 'van a las 08:00 y 09:30');
    assert.match(vehiculo.datos.mensaje, /2 horas/);
    const persona = await asignar(tok.coordinador, s0930, buseta, ana);
    assert.deepEqual([persona.status, persona.datos.motivo], [409, 'RECURSO_OCUPADO'], 'Ana a las 08:00 y 09:30');
    assert.equal((await asignar(tok.coordinador, s0930, buseta, luis)).status, 201, 'otros recursos: sin cruce');
    assert.equal((await asignar(tok.coordinador, s1200, van, ana)).status, 201, '08:00 y 12:00: 4 horas, permitido');
    // Cambiar a un recurso ocupado también se valida
    const [[a930]] = await db.query('SELECT id_asignacion FROM asignacion_servicio WHERE id_servicio = ?', [s0930]);
    const cambio = await api.llamar('PUT', `/api/asignaciones/${a930.id_asignacion}`, { token: tok.coordinador, body: { id_vehiculo: van } });
    assert.deepEqual([cambio.status, cambio.datos.motivo], [409, 'RECURSO_OCUPADO']);
});

test('vehículo: no se retira de operación ni reduce capacidad con servicios pendientes', async () => {
    for (const cambio of [{ estado_vehiculo: 'Inactivo' }, { estado_vehiculo: 'En mantenimiento' }, { disponibilidad: 'No disponible' }]) {
        const r = await editarVehiculo(tok.coordinador, van, cambio);
        assert.deepEqual([r.status, r.datos.motivo], [409, 'VEHICULO_CON_SERVICIOS'], JSON.stringify(cambio));
        assert.ok(r.datos.servicios.includes(s0800) && r.datos.servicios.includes(s1200));
    }
    const cap = await editarVehiculo(tok.coordinador, van, { capacidad_pasajeros: 6 });
    assert.deepEqual([cap.status, cap.datos.motivo, cap.datos.servicios], [409, 'CAPACIDAD_INSUFICIENTE', [s0800]], 's0800 lleva 8');
    assert.equal((await editarVehiculo(tok.coordinador, van, { capacidad_pasajeros: 8, color: 'Blanco' })).status, 200, '8 sí alcanza');
    // Sin servicios pendientes se puede retirar, y un vehículo No disponible no se asigna
    assert.equal((await editarVehiculo(tok.coordinador, buseta, { estado_vehiculo: 'En mantenimiento' })).status, 409, 'la buseta tiene s0930');
    const nuevo = (await api.llamar('POST', '/api/vehiculos', { token: tok.coordinador, body: { placa: 'PRB-X30', capacidad_pasajeros: 30 } })).datos.id_vehiculo;
    assert.equal((await editarVehiculo(tok.coordinador, nuevo, { disponibilidad: 'No disponible' })).status, 200);
    const noDisp = await asignar(tok.coordinador, s1000, nuevo, luis);
    assert.deepEqual([noDisp.status, noDisp.datos.motivo], [409, 'VEHICULO_NO_DISPONIBLE']);
    assert.equal((await editarVehiculo(tok.coordinador, nuevo, { disponibilidad: 'Disponible', estado_vehiculo: 'Inactivo' })).status, 200);
    assert.equal((await editarVehiculo(tok.coordinador, nuevo, { estado_vehiculo: 'Activo' })).status, 200, 'reactivado');
});

test('conductor: validaciones, licencia y desactivación con servicios pendientes', async () => {
    for (const [cambio, motivo] of [
        [{ estado_conductor: 'Despedido' }, 'estado inventado'],
        [{ fecha_vencimiento_licencia: '20-10-2030' }, 'fecha mal escrita'],
        [{ telefono: '1'.repeat(21) }, 'teléfono largo (antes daba 500)'],
        [{ categoria_licencia: 'C2-EXTRALARGA' }, 'categoría larga']
    ]) {
        assert.equal((await api.llamar('PUT', `/api/conductores/${luis}`, { token: tok.coordinador, body: conductor('Luis', cambio) })).status, 400, motivo);
    }
    const inactivo = await api.llamar('PUT', `/api/conductores/${ana}`, { token: tok.coordinador, body: conductor('Ana', { estado_conductor: 'Inactivo' }) });
    assert.deepEqual([inactivo.status, inactivo.datos.motivo], [409, 'CONDUCTOR_CON_SERVICIOS']);
    const licencia = await api.llamar('PUT', `/api/conductores/${ana}`, { token: tok.coordinador, body: conductor('Ana', { fecha_vencimiento_licencia: '2027-01-01' }) });
    assert.deepEqual([licencia.status, licencia.datos.motivo], [409, 'LICENCIA_VENCIDA'], 'vencería antes de sus servicios');
    assert.equal((await api.llamar('PUT', `/api/conductores/${ana}`, { token: tok.coordinador, body: conductor('Ana', { telefono: '3001112233' }) })).status, 200);
    const sinServicios = (await api.llamar('POST', '/api/conductores', { token: tok.coordinador, body: conductor('Pedro', { numero_documento: 'FLT-003' }) })).datos.id_conductor;
    assert.equal((await api.llamar('PUT', `/api/conductores/${sinServicios}`, { token: tok.coordinador, body: conductor('Pedro', { estado_conductor: 'Inactivo' }) })).status, 200, 'sin servicios sí se desactiva');
    const lista = await api.llamar('GET', '/api/conductores', { token: tok.coordinador });
    const fila = lista.datos.find((c) => c.id_conductor === ana);
    assert.equal(fila.servicios_pendientes, 2, 'el listado cuenta sus servicios pendientes');
});

test('servicio con asignación: pasajeros, fecha y hora siguen siendo compatibles', async () => {
    const editar = (body) => api.llamar('PUT', `/api/servicios/${s0800}`, { token: tok.agencia1, body });
    assert.deepEqual((await editar({ cantidad_pasajeros: 12 })).datos.motivo, 'CAPACIDAD_INSUFICIENTE', 'la van quedó en 8');
    assert.deepEqual((await editar({ hora_servicio: '11:00' })).datos.motivo, 'RECURSO_OCUPADO', 'quedaría a 1 h del de las 12:00');
    assert.deepEqual((await editar({ fecha_servicio: '2031-01-01' })).datos.motivo, 'LICENCIA_VENCIDA', 'la licencia de Ana vence en 2030');
    assert.equal((await editar({ cantidad_pasajeros: 7, observaciones: 'PRUEBA' })).status, 200);
});

test('historial: la asignación de un servicio cerrado no se elimina; la de uno abierto sí', async () => {
    const [[a]] = await db.query('SELECT id_asignacion FROM asignacion_servicio WHERE id_servicio = ?', [s1200]);
    // Cerrar el servicio. Con la migración 004 el estado solo cambia por PATCH /estado con transiciones
    // válidas (Programado → Cancelado, con motivo); sin la 004, por PUT como antes.
    if (await h.con004(db)) {
        const c = await api.llamar('PATCH', `/api/servicios/${s1200}/estado`, { token: tok.agencia1, body: { estado: 'Cancelado', motivo: 'Cierre del servicio para la prueba de historial' } });
        assert.equal(c.status, 200, JSON.stringify(c.datos));
    } else {
        await api.llamar('PUT', `/api/servicios/${s1200}`, { token: tok.agencia1, body: { estado_servicio: 'Realizado' } });
    }
    const r = await api.llamar('DELETE', `/api/asignaciones/${a.id_asignacion}`, { token: tok.coordinador });
    assert.deepEqual([r.status, r.datos.motivo], [409, 'SERVICIO_CERRADO']);
    const [[historica]] = await db.query('SELECT COUNT(*) n FROM asignacion_servicio WHERE id_asignacion IN (1, 2, 3, 5)');
    assert.equal((await api.llamar('DELETE', '/api/asignaciones/1', { token: tokAdmin })).status, 409, 'asignación histórica #1 (servicio Realizado)');
    assert.equal(historica.n, (await db.query('SELECT COUNT(*) n FROM asignacion_servicio WHERE id_asignacion IN (1, 2, 3, 5)'))[0][0].n, 'las históricas siguen');
    const [[b]] = await db.query('SELECT id_asignacion FROM asignacion_servicio WHERE id_servicio = ?', [s0930]);
    assert.equal((await api.llamar('DELETE', `/api/asignaciones/${b.id_asignacion}`, { token: tok.coordinador })).status, 200, 'servicio abierto: se puede reasignar');
    assert.equal((await api.llamar('DELETE', `/api/vehiculos/${van}`, { token: tok.coordinador })).status, 409, 'vehículo con historial no se borra');
});

test('aislamiento y permisos', async () => {
    assert.ok(!(await api.llamar('GET', '/api/vehiculos', { token: tok.agencia2 })).datos.some((v) => v.id_vehiculo === van));
    assert.ok(!(await api.llamar('GET', '/api/conductores', { token: tok.agencia2 })).datos.some((c) => c.id_conductor === ana));
    assert.equal((await editarVehiculo(tok.agencia2, van, { color: 'Rojo' })).status, 404);
    assert.equal((await api.llamar('PUT', `/api/conductores/${ana}`, { token: tok.agencia2, body: conductor('Ana') })).status, 404);
    assert.equal((await asignar(tok.agencia2, s1000, buseta, luis)).status, 404, 'servicio ajeno');
    assert.equal((await api.llamar('PUT', `/api/servicios/${s1000}`, { token: tok.agencia2, body: { cantidad_pasajeros: 1 } })).status, 404);

    assert.equal((await api.llamar('GET', '/api/vehiculos', { token: tok.vendedor })).status, 200, 'vendedor consulta la flota');
    assert.equal((await editarVehiculo(tok.vendedor, van, { color: 'Azul' })).status, 403);
    assert.equal((await api.llamar('GET', '/api/asignaciones', { token: tok.vendedor })).status, 403, 'vendedor no ve asignaciones');
    assert.equal((await api.llamar('GET', '/api/asignaciones', { token: tok.conductor })).status, 200, 'conductor consulta');
    assert.equal((await asignar(tok.conductor, s1000, buseta, luis)).status, 403, 'conductor no asigna');
    assert.equal((await api.llamar('POST', '/api/conductores', { token: tok.conductor, body: conductor('X') })).status, 403);
});

test('ninguna respuesta 500', () => assert.deepEqual(api.errores500(), []));
