// T21: recorrido integral por roles a través del frontend (Vite + proxy) sobre la COPIA DE PRUEBA.
// Uso: npm run prueba-integral  (restaura el último respaldo VÁLIDO en turisgo_prueba_restauracion;
// nunca toca la base real). Requiere las dependencias del frontend instaladas.
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
// Raíz del proyecto (carpeta que contiene backend y frontend)
const RAIZ = path.join(__dirname, '..', '..');
const FRONT = path.join(RAIZ, 'TurisGoCartagena-frontend');
const h = require(path.join(RAIZ, 'TurisGoCartagena-Backend/tests/helpers.js'));
const CLAVE = 'PruebaSegura2026';
const VITE = 'http://127.0.0.1:5186';
let fallos = 0;
const ok = (cond, msg) => { console.log(`${cond ? '✔' : '✖'} ${msg}`); if (!cond) { fallos++; process.exitCode = 1; } };
const seccion = (t) => console.log(`\n── ${t} ──`);

(async () => {
  console.log(`Base usada: ${h.BASE_PRUEBA}`);
  await h.prepararBD();
  const backend = await h.iniciarBackend(3136);
  const vite = spawn(process.execPath, [path.join(FRONT, 'node_modules/vite/bin/vite.js'), '--port', '5186', '--strictPort', '--host', '127.0.0.1'],
    { cwd: FRONT, env: { ...process.env, API_PROXY: backend.url }, windowsHide: true });
  const db = await h.conectar();
  try {
    for (let i = 0; i < 60; i++) { try { if ((await fetch(VITE)).ok) break; } catch {} await new Promise((r) => setTimeout(r, 250)); }
    const api = async (ruta, { method = 'GET', body, token } = {}) => {
      const r = await fetch(VITE + ruta, { method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
      return { status: r.status, datos: await r.json().catch(() => null) };
    };
    const login = async (email) => (await api('/api/auth/login', { method: 'POST', body: { email, password: CLAVE } })).datos?.token;
    const huella = async () => (await db.query(`SELECT (SELECT COUNT(*) FROM pago WHERE id_pago <= 8) p, (SELECT SUM(monto_pago) FROM pago WHERE id_pago <= 8) m,
      (SELECT GROUP_CONCAT(CONCAT(id_reserva,':',estado_reserva) ORDER BY id_reserva) FROM reserva WHERE id_reserva <= 2) r`))[0][0];
    const historico = await huella();

    seccion('Frontend: todos los módulos compilan en Vite');
    const archivos = [];
    const recorrer = (d) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => e.isDirectory() ? recorrer(path.join(d, e.name)) : /\.(jsx|js)$/.test(e.name) && !e.name.includes('backup') && archivos.push(path.join(d, e.name)));
    recorrer(path.join(FRONT, 'src'));
    let compilan = 0;
    for (const a of archivos) if ((await fetch(`${VITE}/${path.relative(FRONT, a).replace(/\\/g, '/')}`)).status === 200) compilan++;
    ok(compilan === archivos.length, `${compilan} de ${archivos.length} archivos de src/ compilan`);
    ok((await fetch(VITE)).status === 200, 'la página principal responde');

    seccion('Preparación de cuentas (copia de prueba)');
    const [[adminRow]] = await db.query("SELECT * FROM usuario WHERE rol='admin' LIMIT 1");
    const tok = { admin: h.token(adminRow, 'admin') };
    for (const [ag, n] of [[1, 'empresa1'], [2, 'empresa2']]) {
      await api('/api/usuarios', { method: 'POST', token: tok.admin, body: { nombre: `PRUEBA ${n}`, email: `prueba.t21.${n}@turisgo.test`, password: CLAVE, rol: 'empresa', id_agencia: ag } });
      tok[n] = await login(`prueba.t21.${n}@turisgo.test`);
    }
    const empleadoDe = {};
    for (const cargo of ['Vendedor', 'Coordinador', 'Conductor']) {
      const e = await api('/api/empleados', { method: 'POST', token: tok.empresa1, body: { nombres: 'PRUEBA', apellidos: cargo, cargo } });
      empleadoDe[cargo] = e.datos.id_empleado;
      await api(`/api/empleados/${e.datos.id_empleado}/acceso`, { method: 'POST', token: tok.empresa1, body: { email: `prueba.t21.${cargo.toLowerCase()}@turisgo.test`, password: CLAVE } });
      tok[cargo.toLowerCase()] = await login(`prueba.t21.${cargo.toLowerCase()}@turisgo.test`);
    }
    ok(Object.values(tok).every(Boolean), 'admin, empresa 1 y 2, vendedor, coordinador y conductor inician sesión');

    seccion('Coordinador: catálogo, horario y flota');
    const exp = await api('/api/tours', { method: 'POST', token: tok.coordinador, body: { nombre_experiencia: 'PRUEBA Islas del Rosario', precio_por_persona: 200000, capacidad_maxima: 20, duracion_horas: 8, ubicacion: 'Islas del Rosario', estado_experiencia: 'Activa', imagen_url: null } });
    ok(exp.status === 201, 'crea una experiencia');
    const disp = await api('/api/disponibilidades', { method: 'POST', token: tok.coordinador, body: { id_experiencia: exp.datos.id_experiencia, fecha: '2027-08-15', hora_inicio: '07:00', hora_fin: '15:00', cupos_totales: 20 } });
    ok(disp.status === 201, 'programa un horario futuro');
    ok((await api('/api/pagos', { method: 'POST', token: tok.coordinador, body: { id_reserva: 1, monto_pago: 1000, metodo_pago: 'Efectivo' } })).status === 403, 'no registra pagos (403)');

    seccion('Turista: Marketplace → reserva');
    const tur = await api('/api/auth/registro', { method: 'POST', body: { acepta_tratamiento_datos: true, acepta_terminos: true, nombres: 'PRUEBA Laura', apellidos: 'Viajera', email: 'prueba.t21.laura@turisgo.test', password: CLAVE } });
    tok.turista = tur.datos.token;
    const catalogo = (await api('/api/tours')).datos.filter((t) => t.estado_experiencia === 'Activa' && t.estado_agencia === 'Activa');
    ok(catalogo.some((t) => t.id_experiencia === exp.datos.id_experiencia), 'la experiencia aparece en el catálogo público');
    const horarios = await api(`/api/disponibilidades?id_experiencia=${exp.datos.id_experiencia}&futuras=1`);
    ok(horarios.datos.length === 1 && horarios.datos[0].cupos_disponibles === 20, 'detalle: 1 horario con 20 cupos');
    const res = await api('/api/reservas', { method: 'POST', token: tok.turista, body: { id_disponibilidad: disp.datos.id_disponibilidad, id_experiencia: exp.datos.id_experiencia, cantidad_personas: 3 } });
    ok(res.status === 201 && res.datos.canal === 'Marketplace' && res.datos.total === 600000, `reserva 3 personas → $${res.datos.total} por Marketplace`);
    const mias = await api('/api/reservas', { token: tok.turista });
    ok(mias.datos.length === 1 && mias.datos[0].estado_financiero === 'Pendiente', 'Mis reservas: 1, pago Pendiente');

    seccion('Administrador de empresa: confirmación → pagos → finalización');
    const id = res.datos.id_reserva;
    const panel = await api('/api/reservas?canal=Marketplace', { token: tok.empresa1 });
    ok(panel.datos.some((r) => r.id_reserva === id), 'la reserva llega al panel de la empresa');
    ok((await api(`/api/reservas/${id}`, { method: 'PUT', token: tok.empresa1, body: { estado_reserva: 'Confirmada' } })).status === 200, 'confirma la reserva');
    const p1 = await api('/api/pagos', { method: 'POST', token: tok.empresa1, body: { id_reserva: id, monto_pago: 200000, metodo_pago: 'Transferencia', referencia_pago: 'PRB-1' } });
    ok(p1.status === 201, 'registra un anticipo de $200.000');
    ok((await api(`/api/reservas/${id}`, { token: tok.empresa1 })).datos.estado_financiero === 'Abonada', 'estado financiero: Abonada');
    ok((await api('/api/pagos', { method: 'POST', token: tok.empresa1, body: { id_reserva: id, monto_pago: 500000, metodo_pago: 'Efectivo' } })).status === 409, 'un pago mayor al saldo se rechaza (409)');
    ok((await api(`/api/pagos/${p1.datos.id_pago}/anular`, { method: 'POST', token: tok.empresa1, body: { motivo: 'PRUEBA: referencia equivocada' } })).status === 200, 'anula el anticipo con motivo');
    ok((await api(`/api/pagos/${p1.datos.id_pago}`, { method: 'DELETE', token: tok.empresa1 })).status === 405, 'los pagos nunca se eliminan (405)');
    ok((await api('/api/pagos', { method: 'POST', token: tok.empresa1, body: { id_reserva: id, monto_pago: 600000, metodo_pago: 'Tarjeta' } })).status === 201, 'registra el pago completo');
    const pagada = (await api(`/api/reservas/${id}`, { token: tok.empresa1 })).datos;
    ok(pagada.estado_financiero === 'Pagada' && pagada.saldo_pendiente === 0, 'estado financiero: Pagada, saldo $0');
    ok((await api(`/api/reservas/${id}`, { method: 'PUT', token: tok.empresa1, body: { estado_reserva: 'Completada' } })).status === 200, 'marca la reserva como Completada');
    ok((await api('/api/reservas', { token: tok.turista })).datos[0].estado_reserva === 'Completada', 'la turista la ve Completada');

    seccion('Vendedor: reserva interna');
    const interna = await api('/api/reservas', { method: 'POST', token: tok.vendedor, body: { id_disponibilidad: disp.datos.id_disponibilidad, cantidad_personas: 2, canal: 'WhatsApp', cliente_nuevo: { nombres: 'PRUEBA Mario', apellidos: 'Interno', telefono: '3005550000' } } });
    ok(interna.status === 201 && interna.datos.canal === 'WhatsApp', 'registra una reserva por WhatsApp con cliente nuevo');
    const pv = await api('/api/pagos', { method: 'POST', token: tok.vendedor, body: { id_reserva: interna.datos.id_reserva, monto_pago: 100000, metodo_pago: 'Efectivo' } });
    ok(pv.status === 201, 'registra un pago');
    ok((await api(`/api/pagos/${pv.datos.id_pago}/anular`, { method: 'POST', token: tok.vendedor, body: { motivo: 'PRUEBA de permisos' } })).status === 403, 'no anula pagos (403)');
    ok((await api('/api/empleados', { token: tok.vendedor })).status === 403, 'no ve el equipo (403)');
    const cupos = (await api(`/api/disponibilidades/${disp.datos.id_disponibilidad}`)).datos;
    ok(cupos.cupos_reservados === 5, 'Marketplace e interna comparten cupos (3 + 2 = 5)');

    seccion('Coordinador y conductor: transporte');
    const veh = await api('/api/vehiculos', { method: 'POST', token: tok.coordinador, body: { placa: 'PRB-T21', capacidad_pasajeros: 12, estado_vehiculo: 'Activo', disponibilidad: 'Disponible' } });
    const con = await api('/api/conductores', { method: 'POST', token: tok.coordinador, body: { nombres: 'PRUEBA Jorge', apellidos: 'Conductor', fecha_vencimiento_licencia: '2030-01-01', estado_conductor: 'Activo' } });
    const srv = await api('/api/servicios', { method: 'POST', token: tok.coordinador, body: { fecha_servicio: '2027-08-15', hora_servicio: '06:00', origen_ruta: 'Hotel', destino_ruta: 'Muelle La Bodeguita', cantidad_pasajeros: 5, valor_total: 120000, id_cliente: 1, id_tipo_servicio: 1, estado_servicio: 'Programado' } });
    // La cuenta del conductor se enlaza a su ficha (usuario → empleado → conductor): solo ve SUS asignaciones
    ok((await api(`/api/empleados/${empleadoDe.Conductor}`, { method: 'PUT', token: tok.empresa1, body: { id_conductor: con.datos.id_conductor } })).status === 200, 'la cuenta del conductor queda enlazada a su ficha');
    ok((await api('/api/asignaciones', { method: 'POST', token: tok.coordinador, body: { id_servicio: srv.datos.id_servicio, id_vehiculo: veh.datos.id_vehiculo, id_conductor: con.datos.id_conductor } })).status === 201, 'asigna vehículo y conductor al traslado');
    ok((await api('/api/asignaciones', { token: tok.conductor })).datos.some((a) => a.id_servicio === srv.datos.id_servicio), 'el conductor consulta la asignación');
    ok((await api('/api/reservas', { method: 'POST', token: tok.conductor, body: { id_disponibilidad: disp.datos.id_disponibilidad, cantidad_personas: 1, canal: 'Llamada', id_cliente: 1 } })).status === 403, 'el conductor no crea reservas (403)');
    ok((await api('/api/clientes', { token: tok.conductor })).status === 403, 'el conductor no ve clientes (403)');

    seccion('Aislamiento entre empresas');
    ok((await api(`/api/reservas/${id}`, { token: tok.empresa2 })).status === 404, 'la empresa 2 no ve la reserva de la empresa 1');
    ok((await api(`/api/pagos`, { method: 'POST', token: tok.empresa2, body: { id_reserva: id, monto_pago: 1, metodo_pago: 'Efectivo' } })).status === 404, 'ni registra pagos en ella');
    ok(!(await api('/api/clientes?q=Mario', { token: tok.empresa2 })).datos.clientes.length, 'ni encuentra sus clientes');
    ok(!(await api('/api/vehiculos', { token: tok.empresa2 })).datos.some((v) => v.id_vehiculo === veh.datos.id_vehiculo), 'ni ve su flota');
    ok((await api(`/api/tours/${exp.datos.id_experiencia}`, { method: 'PUT', token: tok.empresa2, body: { nombre_experiencia: 'X', precio_por_persona: 1 } })).status === 404, 'ni edita su catálogo');

    seccion('Administrador de plataforma');
    const ags = await api('/api/agencias', { token: tok.admin });
    ok(ags.datos.find((a) => a.id_agencia === 1).reservas >= 2, 've el resumen de todas las empresas');
    ok((await api('/api/usuarios', { token: tok.admin })).datos.usuarios.length >= 7, 've todas las cuentas');
    ok((await api('/api/reservas', { token: tok.admin })).datos.some((r) => r.id_reserva === id), 've las reservas de todas las empresas');
    ok((await api('/api/usuarios', { token: tok.empresa1 })).status === 403, 'el administrador de empresa no ve cuentas de la plataforma (403)');

    seccion('Historial');
    ok(JSON.stringify(await huella()) === JSON.stringify(historico), 'pagos y reservas históricos intactos');
    console.log(`\nResultado: ${fallos === 0 ? 'TODO CORRECTO' : `${fallos} fallo(s)`}`);
  } finally {
    vite.kill(); backend.detener(); await db.end();
  }
})().catch((e) => { console.error('ERROR', e); process.exit(1); });
