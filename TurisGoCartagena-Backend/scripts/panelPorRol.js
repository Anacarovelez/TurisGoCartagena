// A1: prueba del panel de empresa en un NAVEGADOR REAL (Chrome/Edge sin ventana) con los 6 roles.
// Levanta el backend contra la COPIA DE PRUEBA (turisgo_prueba_restauracion), el frontend en Vite
// y controla el navegador por el protocolo DevTools (sin dependencias nuevas).
// Por cada rol: entra a /empresa, espera a que cargue y comprueba la ruta final, las secciones
// visibles, que no haya mensajes de error y que ninguna petición a /api haya sido rechazada.
// Uso: npm run prueba-panel
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const h = require('../tests/helpers');

const RAIZ = path.join(__dirname, '..', '..');
const FRONT = path.join(RAIZ, 'TurisGoCartagena-frontend');
const VITE = 'http://127.0.0.1:5187';
const PUERTO_DEVTOOLS = 9337;
const CLAVE = 'PruebaSegura2026';
const NAVEGADORES = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    path.join(process.env.LOCALAPPDATA || '', 'Google\\Chrome\\Application\\chrome.exe'),
];
let fallos = 0;
const ok = (cond, msg) => { console.log(`${cond ? '✔' : '✖'} ${msg}`); if (!cond) { fallos++; process.exitCode = 1; } };
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

// Cliente mínimo del protocolo DevTools
async function conectarPagina() {
    for (let i = 0; i < 50; i++) {
        try {
            const objetivos = await (await fetch(`http://127.0.0.1:${PUERTO_DEVTOOLS}/json/list`)).json();
            const pagina = objetivos.find((o) => o.type === 'page');
            if (pagina) return pagina.webSocketDebuggerUrl;
        } catch { /* arrancando */ }
        await esperar(200);
    }
    throw new Error('El navegador no expuso el protocolo DevTools');
}
function crearCdp(url) {
    const ws = new WebSocket(url);
    let id = 0;
    const pendientes = new Map();
    const oyentes = [];
    ws.onmessage = (e) => {
        const m = JSON.parse(e.data);
        if (m.id && pendientes.has(m.id)) { pendientes.get(m.id)(m); pendientes.delete(m.id); }
        else if (m.method) oyentes.forEach((f) => f(m));
    };
    const listo = new Promise((r) => { ws.onopen = r; });
    const enviar = async (method, params = {}) => {
        await listo;
        return new Promise((resolve) => { const n = ++id; pendientes.set(n, resolve); ws.send(JSON.stringify({ id: n, method, params })); });
    };
    const evaluar = async (expression) => (await enviar('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result?.result?.value;
    return { enviar, evaluar, alEvento: (f) => oyentes.push(f), cerrar: () => ws.close() };
}

(async () => {
    const navegador = NAVEGADORES.find((r) => fs.existsSync(r));
    if (!navegador) throw new Error('No se encontró Chrome ni Edge');
    console.log(`Base usada: ${h.BASE_PRUEBA} · Navegador: ${path.basename(navegador)}`);
    await h.prepararBD();
    const backend = await h.iniciarBackend(3137);
    const vite = spawn(process.execPath, [path.join(FRONT, 'node_modules/vite/bin/vite.js'), '--port', '5187', '--strictPort', '--host', '127.0.0.1'],
        { cwd: FRONT, env: { ...process.env, API_PROXY: backend.url }, windowsHide: true });
    const perfil = fs.mkdtempSync(path.join(os.tmpdir(), 'turisgo-panel-'));
    const chrome = spawn(navegador, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
        `--remote-debugging-port=${PUERTO_DEVTOOLS}`, `--user-data-dir=${perfil}`, '--window-size=1366,900', 'about:blank'], { windowsHide: true });
    const db = await h.conectar();
    let cdp;
    try {
        for (let i = 0; i < 60; i++) { try { if ((await fetch(VITE)).ok) break; } catch { /* arrancando */ } await esperar(250); }
        const api = async (ruta, { method = 'GET', body, token } = {}) => {
            const r = await fetch(backend.url + ruta, { method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
            return { status: r.status, datos: await r.json().catch(() => null) };
        };
        const login = async (email) => (await api('/api/auth/login', { method: 'POST', body: { email, password: CLAVE } })).datos.token;

        // Cuentas de prueba de los 6 roles (solo en la copia)
        const [[adminRow]] = await db.query("SELECT * FROM usuario WHERE rol='admin' LIMIT 1");
        const tok = { plataforma: h.token(adminRow, 'admin') };
        await api('/api/usuarios', { method: 'POST', token: tok.plataforma, body: { nombre: 'PRUEBA Admin navegador', email: 'prueba.nav.admin@turisgo.test', password: CLAVE, rol: 'empresa', id_agencia: 1 } });
        tok.administrador = await login('prueba.nav.admin@turisgo.test');
        const empleadoDe = {};
        for (const cargo of ['Vendedor', 'Coordinador', 'Conductor']) {
            const e = await api('/api/empleados', { method: 'POST', token: tok.administrador, body: { nombres: 'PRUEBA', apellidos: cargo, cargo } });
            empleadoDe[cargo] = e.datos.id_empleado;
            await api(`/api/empleados/${e.datos.id_empleado}/acceso`, { method: 'POST', token: tok.administrador, body: { email: `prueba.nav.${cargo.toLowerCase()}@turisgo.test`, password: CLAVE } });
            tok[cargo.toLowerCase()] = await login(`prueba.nav.${cargo.toLowerCase()}@turisgo.test`);
        }
        tok.turista = (await api('/api/auth/registro', { method: 'POST', body: { acepta_tratamiento_datos: true, acepta_terminos: true, nombres: 'PRUEBA', apellidos: 'Navegador', email: 'prueba.nav.turista@turisgo.test', password: CLAVE } })).datos.token;
        // Una asignación para que el conductor la consulte
        const v = await api('/api/vehiculos', { method: 'POST', token: tok.coordinador, body: { placa: 'PRB-NAV1', capacidad_pasajeros: 10 } });
        const c = await api('/api/conductores', { method: 'POST', token: tok.coordinador, body: { nombres: 'PRUEBA Nav', apellidos: 'Conductor', fecha_vencimiento_licencia: '2030-01-01', estado_conductor: 'Activo' } });
        // La cuenta del conductor se enlaza a su ficha (usuario → empleado → conductor): solo ve SUS asignaciones
        await api(`/api/empleados/${empleadoDe.Conductor}`, { method: 'PUT', token: tok.administrador, body: { id_conductor: c.datos.id_conductor } });
        const s = await api('/api/servicios', { method: 'POST', token: tok.coordinador, body: { fecha_servicio: '2027-10-10', hora_servicio: '08:00', origen_ruta: 'Aeropuerto', destino_ruta: 'Getsemaní', cantidad_pasajeros: 4, valor_total: 80000, id_cliente: 1, id_tipo_servicio: 1, estado_servicio: 'Programado' } });
        const a = await api('/api/asignaciones', { method: 'POST', token: tok.coordinador, body: { id_servicio: s.datos.id_servicio, id_vehiculo: v.datos.id_vehiculo, id_conductor: c.datos.id_conductor } });
        ok(Object.values(tok).every(Boolean) && a.status === 201, 'cuentas de los 6 roles y una asignación preparadas en la copia');

        cdp = crearCdp(await conectarPagina());
        await cdp.enviar('Page.enable');
        await cdp.enviar('Network.enable');
        let respuestas = [];
        cdp.alEvento((m) => { if (m.method === 'Network.responseReceived' && m.params.response.url.includes('/api/')) respuestas.push({ url: m.params.response.url.replace(VITE, ''), status: m.params.response.status }); });
        const navegar = async (url) => {
            await cdp.enviar('Page.navigate', { url });
            for (let i = 0; i < 50; i++) { if (await cdp.evaluar('document.readyState') === 'complete') break; await esperar(100); }
        };
        // Espera a que no quede ningún "Cargando…" en pantalla
        const esperarCarga = async () => {
            for (let i = 0; i < 100; i++) {
                const t = await cdp.evaluar('document.body ? document.body.innerText : ""');
                if (t && !/Cargando/.test(t)) break;
                await esperar(150);
            }
            await esperar(300);
        };
        const foto = () => cdp.evaluar(`JSON.stringify({
            ruta: location.pathname,
            secciones: [...document.querySelectorAll('.dashboard-section-heading h2')].map((e) => e.textContent.trim()),
            menu: [...document.querySelectorAll('.side-link span')].map((e) => e.textContent.trim()),
            alertas: [...document.querySelectorAll('[role=alert]')].map((e) => e.textContent.trim()),
            texto: document.body.innerText
        })`).then(JSON.parse);
        // Espera a que dejen de llegar respuestas (las de la página anterior pueden llegar tarde)
        const esperarRedQuieta = async () => {
            let previo = -1;
            for (let i = 0; i < 40 && previo !== respuestas.length; i++) { previo = respuestas.length; await esperar(400); }
        };
        const entrarComo = async (token) => {
            await navegar(`${VITE}/login`);
            await cdp.evaluar(`localStorage.setItem('turisgo_token', ${JSON.stringify(token)}); true`);
            await esperarRedQuieta();
            respuestas = [];
            await navegar(`${VITE}/empresa`);
            await esperarCarga();
            return foto();
        };
        const rechazadas = () => respuestas.filter((r) => r.status >= 400);
        const SECCIONES = ['Reservas', 'Clientes', 'Catálogo de experiencias', 'Flota', 'Equipo'];
        const revisarPanel = (rol, f, visibles) => {
            console.log(`\n── ${rol} ──`);
            ok(f.ruta === '/empresa', `permanece en /empresa (ruta: ${f.ruta})`);
            ok(f.alertas.length === 0, `sin mensajes de error${f.alertas.length ? `: ${f.alertas.join(' | ')}` : ''}`);
            ok(rechazadas().length === 0, `ninguna petición rechazada${rechazadas().length ? `: ${rechazadas().map((r) => `${r.status} ${r.url}`).join(', ')}` : ` (${respuestas.length} peticiones a /api, todas 2xx)`}`);
            const reales = SECCIONES.filter((x) => f.secciones.includes(x));
            ok(JSON.stringify(reales) === JSON.stringify(visibles), `secciones visibles: ${reales.join(', ') || 'ninguna'}`);
        };

        revisarPanel('Administrador de empresa', await entrarComo(tok.administrador), ['Reservas', 'Clientes', 'Catálogo de experiencias', 'Flota', 'Equipo']);
        revisarPanel('Coordinador', await entrarComo(tok.coordinador), ['Reservas', 'Clientes', 'Catálogo de experiencias', 'Flota', 'Equipo']);
        revisarPanel('Vendedor', await entrarComo(tok.vendedor), ['Reservas', 'Clientes', 'Catálogo de experiencias', 'Flota']);

        const fc = await entrarComo(tok.conductor);
        revisarPanel('Conductor', fc, ['Flota']);
        ok(!respuestas.some((r) => /\/api\/(reservas|clientes|empleados)/.test(r.url)), `no se pidieron reservas, clientes ni equipo [${respuestas.map((r) => `${r.status} ${r.url}`).join(' · ')}]`);
        ok(JSON.stringify(fc.menu) === JSON.stringify(['Resumen', 'Flota', 'Mi cuenta']), `menú lateral: ${fc.menu.join(', ')}`);
        await cdp.evaluar("[...document.querySelectorAll('.pestanas-flota button')].find((b) => b.textContent.includes('Asignaciones'))?.click(); true");
        await esperar(500);
        const asig = await foto();
        ok(asig.texto.includes('PRB-NAV1') && asig.texto.includes('Aeropuerto → Getsemaní'), 'pestaña Asignaciones: ve el servicio asignado (PRB-NAV1, Aeropuerto → Getsemaní)');
        ok(!/Asignar|Quitar/.test([...asig.texto.matchAll(/\n(Asignar|Cambiar|Quitar)\n/g)].join('')), 'solo consulta: sin botones para asignar o quitar');
        ok(!asig.texto.includes('Nuevo vehículo') && !asig.texto.includes('Nuevo servicio'), 'sin botones de gestión de flota');

        console.log('\n── Administrador de plataforma ──');
        const fa = await entrarComo(tok.plataforma);
        ok(fa.ruta === '/admin', `/empresa lo redirige a su panel (ruta: ${fa.ruta})`);
        ok(fa.alertas.length === 0 && rechazadas().length === 0, 'su panel carga sin errores ni peticiones rechazadas');

        console.log('\n── Turista ──');
        const ft = await entrarComo(tok.turista);
        ok(ft.ruta === '/mis-reservas', `/empresa lo redirige a Mis reservas (ruta: ${ft.ruta})`);
        ok(!respuestas.some((r) => /\/api\/(agencias|clientes|empleados|vehiculos)/.test(r.url)), `no se pidió ningún recurso de empresa [${respuestas.map((r) => `${r.status} ${r.url}`).join(' · ')}]`);

        console.log(`\nResultado: ${fallos === 0 ? 'TODO CORRECTO' : `${fallos} fallo(s)`}`);
    } finally {
        cdp?.cerrar();
        chrome.kill(); vite.kill(); backend.detener(); await db.end();
        await esperar(500);
        fs.rmSync(perfil, { recursive: true, force: true, maxRetries: 5 });
    }
})().catch((e) => { console.error('ERROR', e); process.exit(1); });
