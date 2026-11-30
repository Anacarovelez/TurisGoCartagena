// Autenticación, roles y aislamiento por empresa, con usuarios reales de la base de prueba.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');

let backend, api, db;
const tok = {};
const CLAVE = 'PruebaSegura2026';

before(async () => {
    await h.prepararBD();
    backend = await h.iniciarBackend(3103);
    api = h.crearCliente(backend.url);
    db = await h.conectar();
    const [[admin]] = await db.query("SELECT * FROM usuario WHERE rol='admin' LIMIT 1");
    tok.admin = h.token(admin, 'admin');

    // Empresa de la agencia 1: se crea por la API y entra con login real
    const creada = await api.llamar('POST', '/api/usuarios', { token: tok.admin, body: {
        nombre: 'PRUEBA Operador Agencia 1', email: 'prueba.permisos.empresa1@turisgo.test', password: CLAVE, rol: 'empresa', id_agencia: 1 } });
    assert.equal(creada.status, 201, JSON.stringify(creada.datos));
    tok.empresa = (await api.llamar('POST', '/api/auth/login', { body: { email: 'prueba.permisos.empresa1@turisgo.test', password: CLAVE } })).datos.token;

    // Turista nuevo por el registro público
    const reg = await api.llamar('POST', '/api/auth/registro', { body: { acepta_tratamiento_datos: true, acepta_terminos: true,
        nombres: 'PRUEBA', apellidos: 'Turista', email: 'prueba.turista@turisgo.test', password: CLAVE } });
    assert.equal(reg.status, 201);
    tok.turista = reg.datos.token;
    tok.publico = null;
});
after(async () => { backend?.detener(); await db?.end(); });

test('login: credenciales inválidas y perfil', async () => {
    const malo = await api.llamar('POST', '/api/auth/login', { body: { email: 'prueba.permisos.empresa1@turisgo.test', password: 'Incorrecta1' } });
    const inexistente = await api.llamar('POST', '/api/auth/login', { body: { email: 'nadie@turisgo.test', password: 'Incorrecta1' } });
    assert.equal(malo.status, 401);
    assert.equal(inexistente.datos.mensaje, malo.datos.mensaje, 'mismo mensaje: no revela qué correos existen');
    const perfil = await api.llamar('GET', '/api/auth/perfil', { token: tok.empresa });
    assert.equal(perfil.status, 200);
    assert.equal(perfil.datos.password_hash, undefined);
    assert.equal((await api.llamar('GET', '/api/auth/perfil', { token: 'token.falso.x' })).status, 401);
    const intento = await api.llamar('POST', '/api/auth/registro', { body: { acepta_tratamiento_datos: true, acepta_terminos: true, nombres: 'X', apellidos: 'Y', email: 'prueba.rol@turisgo.test', password: CLAVE, rol: 'admin' } });
    assert.equal(intento.datos.usuario.rol, 'turista', 'el registro público siempre crea turistas');
});

test('matriz de permisos por rol', async () => {
    const P = 'publico', T = 'turista', E = 'empresa', A = 'admin';
    const matriz = [
        ['GET', '/api/tours', [P, T, E, A]], ['POST', '/api/tours', [E, A]],
        ['GET', '/api/disponibilidades', [P, T, E, A]], ['POST', '/api/disponibilidades', [E, A]],
        ['GET', '/api/reservas', [T, E, A]], ['POST', '/api/reservas', [T, E, A]], ['PUT', '/api/reservas/1', [E, A]],
        ['GET', '/api/servicios', [E, A]], ['GET', '/api/agencias', [E, A]], ['POST', '/api/agencias', [A]],
        ['GET', '/api/tipos-servicio', [E, A]], ['POST', '/api/tipos-servicio', [A]],
        ['GET', '/api/origenes-clientes', [E, A]], ['POST', '/api/origenes-clientes', [A]],
        // La empresa (aquí, su administrador) gestiona su propia operación
        ...['clientes', 'conductores', 'vehiculos', 'pagos', 'asignaciones', 'empleados'].map((r) => ['GET', `/api/${r}`, [E, A]]),
        // Solo el administrador de la plataforma
        ...['vendedores', 'usuarios'].map((r) => ['GET', `/api/${r}`, [A]]),
        ['GET', '/api/auth/perfil', [T, E, A]]
    ];
    const fallos = [];
    for (const [metodo, ruta, permitidos] of matriz) {
        for (const rol of [P, T, E, A]) {
            const { status } = await api.llamar(metodo, ruta, { token: tok[rol], body: metodo === 'GET' ? undefined : {} });
            const esperado = permitidos.includes(rol) ? 'permitido' : (rol === P ? 401 : 403);
            const ok = esperado === 'permitido' ? ![401, 403].includes(status) : status === esperado;
            if (!ok) fallos.push(`${metodo} ${ruta} como ${rol}: ${status} (esperado ${esperado})`);
        }
    }
    assert.deepEqual(fallos, []);
});

test('aislamiento: la empresa solo ve y modifica lo de su agencia', async () => {
    const agencias = await api.llamar('GET', '/api/agencias', { token: tok.empresa });
    assert.deepEqual(agencias.datos.map((a) => a.id_agencia), [1]);
    assert.equal((await api.llamar('GET', '/api/agencias/2', { token: tok.empresa })).status, 404);

    const servicios = await api.llamar('GET', '/api/servicios', { token: tok.empresa });
    assert.ok(servicios.datos.servicios.every((s) => s.id_agencia === 1));

    const tour = await api.llamar('POST', '/api/tours', { token: tok.empresa, body: { id_agencia: 2, nombre_experiencia: 'PRUEBA tour', precio_por_persona: 1000 } });
    assert.equal(tour.status, 201);
    const [[creado]] = await db.query('SELECT id_agencia FROM experiencia WHERE id_experiencia = ?', [tour.datos.id_experiencia]);
    assert.equal(creado.id_agencia, 1, 'el id_agencia sale del token, no del body');

    const [[ajena]] = await db.query('SELECT id_servicio FROM servicio WHERE id_agencia <> 1 LIMIT 1');
    assert.equal((await api.llamar('DELETE', `/api/servicios/${ajena.id_servicio}`, { token: tok.empresa })).status, 404);
});

test('aislamiento: el turista solo ve sus reservas y reserva a su nombre', async () => {
    const futura = await api.llamar('POST', '/api/disponibilidades', { token: tok.admin, body: { id_experiencia: 1, fecha: '2027-08-01', hora_inicio: '09:00', cupos_totales: 10 } });
    const r = await api.llamar('POST', '/api/reservas', { token: tok.turista, body: { id_cliente: 1, id_disponibilidad: futura.datos.id_disponibilidad, cantidad_personas: 1 } });
    assert.equal(r.status, 201);
    const mias = await api.llamar('GET', '/api/reservas', { token: tok.turista });
    assert.deepEqual(mias.datos.map((x) => x.id_reserva), [r.datos.id_reserva], 'solo su reserva, aunque envió id_cliente 1');
    assert.equal((await api.llamar('GET', '/api/reservas/1', { token: tok.turista })).status, 404);
});

test('ninguna respuesta 500', () => assert.deepEqual(api.errores500(), []));
