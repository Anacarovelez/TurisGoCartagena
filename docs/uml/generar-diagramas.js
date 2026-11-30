// Genera los diagramas UML de TurisGo Cartagena (SVG y PNG) a partir de lo implementado.
// Uso, desde la carpeta del proyecto:
//   node docs/uml/generar-diagramas.js
// Fuentes de cada diagrama: ver docs/uml/README.md (rutas, permisos, controladores y esquema MySQL).
// El PNG se obtiene con Chrome o Edge sin ventana (si no se encuentran, solo se generan los SVG).
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { diagramaCajas, diagramaSecuencia, altoClase } = require('./lib-svg');

const SALIDA = __dirname;
const diagramas = {};

// =====================================================================
// 1. CASOS DE USO  (fuente: src/config/permisos.js, rutas y páginas del frontend)
// =====================================================================
{
    const caso = (id, x, y, texto, w = 200, h = 50) => ({ tipo: 'caso', id, x, y, w, h, texto });
    const actor = (id, x, y, nombre) => ({ tipo: 'actor', id, x, y, w: 120, nombre });
    const elementos = [
        { tipo: 'frontera', x: 250, y: 50, w: 1030, h: 1030, nombre: 'Sistema TurisGo Cartagena' },
        { tipo: 'paquete', x: 275, y: 110, w: 470, h: 560, nombre: 'Marketplace' },
        { tipo: 'paquete', x: 275, y: 720, w: 470, h: 340, nombre: 'Plataforma' },
        { tipo: 'paquete', x: 785, y: 110, w: 470, h: 290, nombre: 'Gestión comercial' },
        { tipo: 'paquete', x: 785, y: 440, w: 470, h: 280, nombre: 'Administración de la empresa' },
        { tipo: 'paquete', x: 785, y: 760, w: 470, h: 300, nombre: 'Catálogo y operación' },
        // Marketplace
        caso('catalogo', 300, 125, 'Consultar catálogo\nde experiencias'),
        caso('detalle', 300, 190, 'Ver detalle\ny horarios disponibles'),
        caso('registro', 300, 255, 'Registrarse\ncomo turista'),
        caso('reservar', 300, 340, 'Reservar experiencia\n(Marketplace)'),
        caso('misReservas', 300, 410, 'Consultar mis reservas\ny su saldo'),
        caso('cancelarMia', 300, 480, 'Cancelar mi reserva'),
        caso('login', 520, 590, 'Iniciar sesión'),
        // Plataforma
        caso('empresas', 300, 740, 'Gestionar empresas\ny su estado'),
        caso('cuentas', 300, 810, 'Gestionar cuentas\nde usuario'),
        caso('catalogosPlat', 300, 880, 'Gestionar tipos de servicio\ny orígenes de cliente', 220),
        caso('consultaGlobal', 300, 950, 'Consultar experiencias y\nreservas de todas las empresas', 230, 56),
        // Gestión comercial
        caso('reservaInterna', 1035, 125, 'Registrar reserva interna\n(WhatsApp, llamada, directa)', 210, 52),
        caso('estadoReserva', 1035, 190, 'Confirmar, completar\no cancelar reservas', 210),
        caso('clientes', 1035, 255, 'Gestionar cartera\nde clientes', 210),
        caso('pagos', 1035, 320, 'Registrar pagos', 210),
        // Administración de la empresa
        caso('anular', 1035, 455, 'Anular pagos\n(con motivo)', 210),
        caso('equipo', 1035, 520, 'Gestionar equipo,\naccesos y roles', 210),
        caso('editarEmpresa', 1035, 585, 'Editar datos\nde la empresa', 210),
        caso('verEmpresa', 1035, 650, 'Consultar datos\nde su empresa', 210),
        // Catálogo y operación
        caso('experiencias', 1035, 772, 'Gestionar experiencias\ny horarios', 210),
        caso('servicios', 1035, 830, 'Gestionar servicios\nde transporte', 210),
        caso('flota', 1035, 888, 'Gestionar vehículos\ny conductores', 210),
        caso('asignar', 1035, 946, 'Asignar vehículo\ny conductor', 210),
        caso('consultarAsig', 1035, 1004, 'Consultar servicios\ny asignaciones', 210),
        // Actores
        actor('visitante', 70, 170, 'Visitante'),
        actor('turista', 70, 390, 'Turista'),
        actor('registrado', 70, 620, 'Usuario registrado'),
        actor('adminPlat', 70, 860, 'Administrador\nde plataforma'),
        actor('vendedor', 1330, 170, 'Vendedor'),
        actor('coordinador', 1330, 820, 'Coordinador'),
        actor('conductor', 1330, 960, 'Conductor'),
        actor('adminEmp', 1540, 400, 'Administrador\nde empresa'),
        actor('personal', 1540, 640, 'Personal de empresa'),
        { tipo: 'nota', x: 20, y: 1110, w: 1230, h: 52, texto: 'Las consultas públicas (catálogo, detalle y horarios) no requieren sesión. "Reservar experiencia" exige una sesión de turista: el frontend redirige a /login.\nEl administrador de empresa tiene todos los permisos de su empresa (permisos.js: administrador = "*"). Fuente: src/config/permisos.js, rutas del backend y páginas del frontend.' }
    ];
    const a = (de, aa) => ({ de, a: aa });
    const lineas = [
        a('visitante', 'catalogo'), a('visitante', 'detalle'), a('visitante', 'registro'),
        a('turista', 'reservar'), a('turista', 'misReservas'), a('turista', 'cancelarMia'),
        a('registrado', 'login'),
        a('adminPlat', 'empresas'), a('adminPlat', 'cuentas'), a('adminPlat', 'catalogosPlat'), a('adminPlat', 'consultaGlobal'),
        a('vendedor', 'reservaInterna'), a('vendedor', 'estadoReserva'), a('vendedor', 'clientes'), a('vendedor', 'pagos'),
        { de: 'coordinador', a: 'estadoReserva', via: [[1268, 850], [1268, 215]] }, a('coordinador', 'experiencias'), a('coordinador', 'servicios'), a('coordinador', 'flota'), a('coordinador', 'asignar'), a('coordinador', 'consultarAsig'),
        a('conductor', 'consultarAsig'),
        a('adminEmp', 'anular'), a('adminEmp', 'equipo'), a('adminEmp', 'editarEmpresa'),
        a('personal', 'verEmpresa'),
        { de: 'reservar', a: 'login', tipo: 'incluye', etiqueta: '«include»', via: [[630, 365]] },
        { de: 'turista', a: 'registrado', tipo: 'gen' },
        { de: 'adminPlat', a: 'registrado', tipo: 'gen' },
        { de: 'adminEmp', a: 'vendedor', tipo: 'gen' },
        { de: 'adminEmp', a: 'coordinador', tipo: 'gen', via: [[1480, 780]] },
        { de: 'vendedor', a: 'personal', tipo: 'gen', via: [[1470, 300], [1480, 560]] },
        { de: 'coordinador', a: 'personal', tipo: 'gen', via: [[1590, 880]] },
        { de: 'conductor', a: 'personal', tipo: 'gen', via: [[1640, 1000], [1640, 760]] },
        { de: 'personal', a: 'registrado', tipo: 'gen', via: [[1660, 685], [1660, 1095], [130, 1095]] }
    ];
    diagramas['01-casos-de-uso'] = diagramaCajas({ titulo: 'Diagrama de casos de uso — TurisGo Cartagena', w: 1700, h: 1180, elementos, lineas });
}

// =====================================================================
// 2. CLASES DEL DOMINIO  (fuente: esquema MySQL real, respaldo 20261126-163310)
// =====================================================================
{
    const W = 290, cx = [30, 390, 750, 1110, 1470];
    const filas = [90, 430, 730];
    const clases = {
        origen: { nombre: 'OrigenCliente', attrs: ['id_origen_cliente: int «PK»', 'tipo_origen: varchar(50)', 'descripcion: varchar(100)'] },
        vendedor: { nombre: 'Vendedor', estereotipo: 'heredada', attrs: ['id_vendedor: int «PK»', 'nombres: varchar(100)', 'apellidos: varchar(100)', 'telefono: varchar(20)', 'email: varchar(100)', 'tipo_vinculo: varchar(50)', 'comision_porcentaje: decimal(5,2)', 'estado_vendedor: varchar(50)'] },
        usuario: { nombre: 'Usuario', attrs: ['id_usuario: int «PK»', 'nombre: varchar(100)', 'email: varchar(100) «único»', 'password_hash: varchar(255)', 'rol: turista | empresa | admin', 'rol_empresa: administrador | vendedor |', '      coordinador | conductor', 'estado_usuario: Activo | Inactivo', 'fecha_creacion, ultimo_acceso: timestamp'] },
        empleado: { nombre: 'Empleado', attrs: ['id_empleado: int «PK»', 'tipo_documento, numero_documento', 'nombres, apellidos: varchar(100)', 'telefono, email', 'cargo: Administrador | Vendedor |', '      Coordinador | Conductor | Guía | Otro', 'tipo_vinculo: varchar(50)', 'comision_porcentaje: decimal(5,2)', 'fecha_vinculacion: date', 'estado_empleado: Activo | Inactivo', 'creado_en: timestamp'] },
        tipo: { nombre: 'TipoServicio', attrs: ['id_tipo_servicio: int «PK»', 'nombre_servicio: varchar(100)', 'descripcion: varchar(200)', 'capacidad_minima, capacidad_maxima: int', 'tarifa_base: decimal(10,2)', 'estado_servicio: varchar(50)'] },
        cliente: { nombre: 'Cliente', attrs: ['id_cliente: int «PK»', 'tipo_documento: varchar(20)', 'numero_documento: varchar(50)', 'nombres, apellidos: varchar(100)', 'telefono: varchar(30)', 'email: varchar(100)', 'nacionalidad: varchar(50)', 'observaciones: text'] },
        reserva: { nombre: 'Reserva', attrs: ['id_reserva: int «PK»', 'fecha_reserva: datetime', 'cantidad_personas: int', 'precio_unitario: decimal(10,2)', 'total: decimal(12,2)', 'estado_reserva: Pendiente | Confirmada |', '      Cancelada | Completada', 'canal: Marketplace | WhatsApp | Llamada |', '      Venta directa | Otro | No registrado', 'observaciones: text'] },
        agencia: { nombre: 'Agencia (empresa)', attrs: ['id_agencia: int «PK»', 'nombre_agencia: varchar(100)', 'nit: varchar(50)', 'telefono, email', 'direccion: varchar(150)', 'contacto_principal: varchar(100)', 'estado_agencia: Activa | Inactiva'] },
        servicio: { nombre: 'Servicio', attrs: ['id_servicio: int «PK»', 'fecha_servicio: date', 'hora_servicio: time', 'origen_ruta, destino_ruta: varchar(100)', 'cantidad_pasajeros: int', 'valor_total: decimal(10,2)', 'estado_servicio: varchar(50)', 'observaciones: text'] },
        conductor: { nombre: 'Conductor', attrs: ['id_conductor: int «PK»', 'tipo_documento, numero_documento «único»', 'nombres, apellidos: varchar(100)', 'telefono: varchar(20)', 'numero_licencia: varchar(50)', 'categoria_licencia: varchar(10)', 'fecha_vencimiento_licencia: date', 'estado_conductor: varchar(50)'] },
        pago: { nombre: 'Pago', attrs: ['id_pago: int «PK»', 'fecha_pago: date', 'monto_pago: decimal(10,2)  {> 0}', 'metodo_pago: varchar(50)', 'referencia_pago: varchar(100)', 'observaciones_pago: text', 'estado_pago: Vigente | Anulado', 'registrado_en: timestamp', 'anulado_en: datetime', 'motivo_anulacion: varchar(255)'] },
        disponibilidad: { nombre: 'DisponibilidadExperiencia', attrs: ['id_disponibilidad: int «PK»', 'fecha: date', 'hora_inicio, hora_fin: time', 'cupos_totales: int', 'cupos_reservados: int', 'estado_disponibilidad: Activa | Inactiva', 'creado_en: timestamp', '{único: experiencia + fecha + hora_inicio}'] },
        experiencia: { nombre: 'Experiencia', attrs: ['id_experiencia: int «PK»', 'nombre_experiencia: varchar(150)', 'descripcion: text', 'ubicacion: varchar(150)', 'duracion_horas: decimal(5,2)', 'precio_por_persona: decimal(10,2)', 'capacidad_maxima: int', 'estado_experiencia: varchar(30)', 'imagen_url: varchar(500)', 'fecha_creacion: timestamp'] },
        asignacion: { nombre: 'AsignacionServicio', attrs: ['id_asignacion: int «PK»', 'fecha_asignacion: date', 'hora_asignacion: time', 'observaciones_asignacion: text'] },
        vehiculo: { nombre: 'Vehiculo', attrs: ['id_vehiculo: int «PK»', 'placa: varchar(20) «único»', 'tipo_vehiculo: varchar(50)', 'marca, modelo: varchar(50)', 'capacidad_pasajeros: int', 'color: varchar(30)', 'anio: int', 'estado_vehiculo: varchar(50)', 'disponibilidad: varchar(30)'] }
    };
    const pos = {
        origen: [0, 0], vendedor: [1, 0], usuario: [2, 0], empleado: [3, 0], tipo: [4, 0],
        cliente: [0, 1], reserva: [1, 1], agencia: [2, 1], servicio: [3, 1], conductor: [4, 1],
        pago: [0, 2], disponibilidad: [1, 2], experiencia: [2, 2], asignacion: [3, 2], vehiculo: [4, 2]
    };
    const el = {};
    const elementos = Object.entries(clases).map(([id, c]) => {
        const [col, fila] = pos[id];
        const e = { tipo: 'clase', id, x: cx[col], y: filas[fila], w: W, h: altoClase(c.attrs, c.estereotipo), ...c };
        el[id] = e;
        return e;
    });
    const abajo = (id) => el[id].y + el[id].h;
    const centro = (id) => el[id].x + W / 2;
    // Corredores libres entre filas para las asociaciones largas
    const fondoFila = (f) => Math.max(...Object.keys(pos).filter((id) => pos[id][1] === f).map(abajo));
    const banda0 = fondoFila(0), banda1 = fondoFila(1), banda2 = fondoFila(2);
    const lineas = [
        { de: 'agencia', a: 'experiencia', m1: '1', m2: '0..*', etiqueta: 'ofrece' },
        { de: 'experiencia', a: 'disponibilidad', m1: '1', m2: '0..*' },
        { de: 'disponibilidad', a: 'reserva', m1: '1', m2: '0..*' },
        { de: 'cliente', a: 'reserva', m1: '1', m2: '0..*' },
        { de: 'usuario', a: 'reserva', m1: '0..1', m2: '0..*', etiqueta: 'creado_por', dx: 30 },
        { de: 'reserva', a: 'pago', m1: '0..1', m2: '0..*' },
        { de: 'servicio', a: 'pago', m1: '0..1', m2: '0..*', puntos: [[el.servicio.x, el.servicio.y + 160], [el.servicio.x - 35, el.servicio.y + 160], [el.servicio.x - 35, banda2 + 30], [centro('pago') + 60, banda2 + 30], [centro('pago') + 60, abajo('pago')]] },
        { de: 'usuario', a: 'pago', m1: '0..1', m2: '0..*', etiqueta: 'registrado_por / anulado_por', puntos: [[el.pago.x, el.pago.y + 40], [12, el.pago.y + 40], [12, 50], [el.usuario.x + 60, 50], [el.usuario.x + 60, el.usuario.y]], lado1: -1 },
        { de: 'agencia', a: 'usuario', m1: '0..1', m2: '0..*', lado1: -1, lado2: 1 },
        { de: 'cliente', a: 'usuario', m1: '0..1', m2: '0..1', etiqueta: 'perfil del turista', dx: -30, dy: 18 },
        { de: 'agencia', a: 'empleado', m1: '1', m2: '0..*' },
        { de: 'empleado', a: 'usuario', m1: '0..1', m2: '0..1' },
        { de: 'empleado', a: 'conductor', m1: '0..1', m2: '0..1' },
        { de: 'empleado', a: 'vendedor', m1: '0..1', m2: '0..1', etiqueta: 'id_vendedor_origen (migración 003)', puntos: [[centro('empleado') + 40, el.empleado.y], [centro('empleado') + 40, 66], [centro('vendedor'), 66], [centro('vendedor'), el.vendedor.y]] },
        { de: 'agencia', a: 'cliente', m1: '0..1', m2: '0..*', etiqueta: 'registró', puntos: [[el.agencia.x + 40, abajo('agencia')], [el.agencia.x + 40, banda1 + 30], [el.cliente.x + 200, banda1 + 30], [el.cliente.x + 200, abajo('cliente')]] },
        { de: 'origen', a: 'cliente', m1: '0..1', m2: '0..*' },
        { de: 'vendedor', a: 'cliente', m1: '0..1', m2: '0..*' },
        { de: 'agencia', a: 'vendedor', m1: '1', m2: '0..*', lado1: -1, lado2: 1 },
        { de: 'agencia', a: 'vehiculo', m1: '1', m2: '0..*', puntos: [[el.agencia.x + W - 30, abajo('agencia')], [el.agencia.x + W - 30, banda1 + 45], [el.vehiculo.x + W - 40, banda1 + 45], [el.vehiculo.x + W - 40, el.vehiculo.y]] },
        { de: 'agencia', a: 'conductor', m1: '1', m2: '0..*', puntos: [[el.agencia.x + W - 40, el.agencia.y], [el.agencia.x + W - 40, banda0 + 35], [el.conductor.x + 60, banda0 + 35], [el.conductor.x + 60, el.conductor.y]] },
        { de: 'agencia', a: 'servicio', m1: '0..1', m2: '0..*' },
        { de: 'cliente', a: 'servicio', m1: '0..1', m2: '0..*', etiqueta: 'contrata', puntos: [[el.cliente.x + 40, el.cliente.y], [el.cliente.x + 40, banda0 + 65], [el.servicio.x + 40, banda0 + 65], [el.servicio.x + 40, el.servicio.y]] },
        { de: 'tipo', a: 'servicio', m1: '0..1', m2: '0..*' },
        { de: 'servicio', a: 'asignacion', m1: '1', m2: '0..1', etiqueta: 'una por servicio\n(regla de la API)', dy: -38 },
        { de: 'vehiculo', a: 'asignacion', m1: '0..1', m2: '0..*' },
        { de: 'conductor', a: 'asignacion', m1: '0..1', m2: '0..*' }
    ];
    elementos.push({ tipo: 'nota', x: 30, y: banda2 + 55, w: 1010, h: 82, texto: 'Pago: pertenece a una reserva O a un servicio (CHECK chk_pago_un_destino); no se elimina ni se modifica su monto (triggers de la migración 002);\nse anula con motivo, autor y fecha. Vendedor: tabla heredada; sus registros se migraron a Empleado (cargo Vendedor).\nLas llaves foráneas se representan como asociaciones y no se repiten como atributos. Fuente: esquema MySQL real (respaldo 20261126-163310).\nNo se incluye schema_migracion (tabla técnica de control de migraciones, sin relación con el dominio).' });
    diagramas['02-clases-dominio'] = diagramaCajas({ titulo: 'Diagrama de clases del dominio — modelo implementado en MySQL (sistema_turismo_cartagena)', w: 1790, h: banda2 + 160, elementos, lineas });
}

// =====================================================================
// 3. COMPONENTES  (fuente: estructura de src/ del frontend y del backend)
// =====================================================================
{
    const comp = (id, x, y, w, h, nombre, items, estereotipo) => ({ tipo: 'componente', id, x, y, w, h, nombre, items, estereotipo });
    const elementos = [
        { tipo: 'paquete', x: 20, y: 70, w: 560, h: 760, nombre: 'Frontend — React 19 + Vite (TurisGoCartagena-frontend)' },
        comp('paginas', 40, 90, 250, 150, 'Páginas (pages/)', ['Home (Marketplace)', 'Experiencia (detalle y reserva)', 'Login · Registro', 'MisReservas (turista)', 'Empresa (panel) · Admin'], 'React Router 7'),
        comp('paneles', 310, 90, 250, 230, 'Módulos de panel (components/)', ['CatalogoEmpresa · HorariosExperiencia', 'ClientesEmpresa · ClienteDetalle', 'EquipoEmpresa · EmpleadoForm', 'NuevaReservaForm · ReservaPagos', 'flota/ FlotaEmpresa, Vehiculos,', '   Conductores, Asignaciones,', '   NuevoServicioForm', 'admin/ EmpresasAdmin, CuentasAdmin'], ''),
        comp('ui', 310, 340, 250, 90, 'Componentes genéricos (ui/)', ['TablaDatos · PanelFormulario · Campo']),
        comp('auth', 40, 260, 250, 95, 'Sesión (context/auth)', ['AuthProvider: usuario y token', 'RutaProtegida por rol']),
        comp('utilsF', 40, 375, 250, 130, 'Utilidades (utils/)', ['permisos.js (copia de la matriz)', 'panelEmpresa.js · flota.js', 'clientes.js · formato.js', 'imagenesCartagena.js']),
        comp('apiF', 40, 545, 250, 110, 'Cliente HTTP (services/api.js)', ['fetch a /api con Bearer JWT', 'mensajes de error del backend', 'cierra la sesión ante un 401']),
        comp('proxy', 40, 710, 250, 95, 'Servidor de desarrollo Vite', ['proxy /api → API_PROXY', '(por defecto localhost:3000)'], 'herramienta'),
        { tipo: 'paquete', x: 640, y: 70, w: 640, h: 760, nombre: 'Backend — Node.js + Express 5 (TurisGoCartagena-Backend)' },
        comp('app', 660, 90, 280, 120, 'app.js', ['helmet · cors (CORS_ORIGIN)', 'express.json (2 MB)', 'GET /api/health', 'manejo de 404 y errores']),
        comp('rutas', 960, 90, 300, 160, 'Rutas (routes/) — 16 routers', ['auth, usuarios, empleados, clientes,', 'tours, disponibilidades, reservas,', 'pagos, servicios, asignaciones,', 'vehiculos, conductores, agencias,', 'tipos-servicio, origenes-clientes,', 'vendedores']),
        comp('mw', 660, 230, 280, 125, 'Middlewares', ['verificarToken (JWT + recarga', '   del usuario y su empresa)', 'autorizar(permiso) · permitirRoles', 'limitarLogin (express-rate-limit)']),
        comp('config', 660, 375, 280, 110, 'Configuración (config/)', ['db.js: pool mysql2', 'permisos.js: matriz por rol', 'auth.js: JWT_SECRET, expiración']),
        comp('ctrl', 960, 270, 300, 230, 'Controladores (controllers/)', ['reservasController (cupos, FOR UPDATE)', 'pagosController (inmutables, anulación)', 'asignacionesController (reglas)', 'servicioController · toursController', 'disponibilidadesController', 'clienteController · empleadosController', 'vehiculos · conductores · agencias', 'usuarios · auth · tipos_servicio', 'origenes_clientes · vendedores']),
        comp('utilsB', 660, 505, 280, 120, 'Reglas compartidas (utils/)', ['empresa.js: aislamiento y cartera', 'finanzas.js: saldo y estado financiero', 'flota.js: cruce de horarios (2 h)', 'agencia.js · validacionesAuth.js']),
        comp('scripts', 960, 520, 300, 125, 'Scripts (scripts/)', ['respaldarBD · migrar', 'crearAdmin · restablecerPassword', 'recorridoIntegral · panelPorRol']),
        comp('tests', 960, 665, 300, 75, 'Pruebas (tests/)', ['17 archivos node:test sobre', 'turisgo_prueba_restauracion']),
        { tipo: 'bd', id: 'mysql', x: 1400, y: 270, w: 270, h: 230, nombre: 'MySQL 9.6', estereotipo: 'base de datos', items: ['sistema_turismo_cartagena', '16 tablas · 27 llaves foráneas', 'vistas: vista_saldo_servicios,', '   vista_servicios_clientes', 'triggers de protección de pagos', 'procedimiento migracion_verificar'] },
        { tipo: 'artefacto', id: 'migr', x: 1400, y: 560, w: 270, h: 110, nombre: 'TurisGoCartagena-database', estereotipo: 'artefacto', items: ['migraciones/ 000–003 (.sql)', 'respaldos/ (.sql + manifiesto)', 'INCIDENCIAS_DATOS.md'] }
    ];
    const lineas = [
        { de: 'paginas', a: 'paneles', tipo: 'dep' }, { de: 'paneles', a: 'ui', tipo: 'dep' },
        { de: 'paginas', a: 'auth', tipo: 'dep' }, { de: 'paneles', a: 'utilsF', tipo: 'dep', via: [[300, 300], [300, 440]] },
        { de: 'auth', a: 'apiF', tipo: 'dep', via: [[25, 307], [25, 600]] }, { de: 'paneles', a: 'apiF', tipo: 'dep', via: [[570, 300], [570, 600]] },
        { de: 'apiF', a: 'proxy', tipo: 'flujo', etiqueta: 'HTTP /api' },
        { de: 'proxy', a: 'app', tipo: 'flujo', etiqueta: 'REST JSON + JWT', via: [[610, 757], [610, 150]] },
        { de: 'app', a: 'rutas', tipo: 'dep' }, { de: 'rutas', a: 'mw', tipo: 'dep' }, { de: 'rutas', a: 'ctrl', tipo: 'dep' },
        { de: 'mw', a: 'config', tipo: 'dep' }, { de: 'ctrl', a: 'utilsB', tipo: 'dep' }, { de: 'ctrl', a: 'config', tipo: 'dep' },
        { de: 'ctrl', a: 'mysql', tipo: 'flujo', etiqueta: 'SQL parametrizado\n(pool mysql2\nde config/db.js)' },
        { de: 'scripts', a: 'mysql', tipo: 'dep' }, { de: 'scripts', a: 'migr', tipo: 'dep' }, { de: 'tests', a: 'migr', tipo: 'dep', etiqueta: 'restauran el último\nrespaldo VÁLIDO' }
    ];
    elementos.push({ tipo: 'nota', x: 20, y: 850, w: 1260, h: 50, texto: 'Interfaz entre capas: API REST bajo /api con JSON y token JWT (Authorization: Bearer). El frontend nunca accede a MySQL; toda regla de negocio y todo control\nde permisos se aplican en el backend (la copia de la matriz en el frontend solo decide qué botones mostrar).' });
    diagramas['03-componentes'] = diagramaCajas({ titulo: 'Diagrama de componentes — TurisGo Cartagena', w: 1700, h: 920, elementos, lineas });
}

// =====================================================================
// 4. DESPLIEGUE  (fuente: vite.config.js, app.js, .env (solo nombres de variables), scripts)
// =====================================================================
{
    const elementos = [
        { tipo: 'nodo', x: 20, y: 70, w: 1180, h: 560, nombre: 'Equipo local de desarrollo — Windows 11', estereotipo: 'dispositivo', relleno: '#fbfdfe' },
        { tipo: 'nodo', id: 'nav', x: 50, y: 140, w: 300, h: 200, nombre: 'Navegador web', estereotipo: 'entorno de ejecución', items: ['Chrome / Edge', 'SPA React (bundle de Vite)', 'token JWT en el almacenamiento', 'del navegador'] },
        { tipo: 'nodo', id: 'vite', x: 440, y: 140, w: 320, h: 200, nombre: 'Node.js — Vite (npm run dev)', estereotipo: 'entorno de ejecución', items: ['puerto 5173', 'sirve el frontend', 'proxy /api → http://localhost:3000', '(variable API_PROXY)'] },
        { tipo: 'nodo', id: 'api', x: 440, y: 400, w: 320, h: 200, nombre: 'Node.js — API Express', estereotipo: 'entorno de ejecución', items: ['npm start / npm run dev (nodemon)', 'puerto 3000 (PORT)', 'variables de .env: DB_HOST, DB_PORT,', 'DB_USER, DB_PASSWORD, DB_NAME,', 'JWT_SECRET, JWT_EXPIRES_IN, PORT'] },
        { tipo: 'nodo', id: 'db', x: 880, y: 270, w: 290, h: 330, nombre: 'MySQL Server 9.6', estereotipo: 'servidor de base de datos', items: ['puerto 3306', '', 'sistema_turismo_cartagena', '   (base real del proyecto)', '', 'turisgo_prueba_restauracion', '   (copia para pruebas; se restaura', '   desde el último respaldo VÁLIDO)', '', 'turisgo_verificacion_respaldo', '   (temporal de npm run respaldo-bd)'] },
        { tipo: 'artefacto', id: 'dist', x: 50, y: 420, w: 300, h: 110, nombre: 'dist/ (npm run build)', estereotipo: 'artefacto', items: ['HTML, JS y CSS estáticos', 'generados por Vite; en producción', 'se publican en Amazon S3'] },
        { tipo: 'nodo', x: 1250, y: 70, w: 340, h: 260, nombre: 'Nube AWS (producción)', estereotipo: 'desplegado', relleno: '#eef6f2', items: ['DESPLEGADO el 29-nov-2026.', 'CloudFront + S3 (frontend),', 'EC2 con Node.js 24 y PM2 (API)', 'y RDS MySQL 9.7.4.', 'Ver diagramas 12 y 13.', 'Este diagrama muestra el entorno', 'local de desarrollo.'] }
    ];
    const lineas = [
        { de: 'nav', a: 'vite', tipo: 'flujo', etiqueta: 'HTTP :5173' },
        { de: 'vite', a: 'api', tipo: 'flujo', etiqueta: 'HTTP /api (proxy)' },
        { de: 'api', a: 'db', tipo: 'flujo', etiqueta: 'TCP :3306 (mysql2)' },
        { de: 'vite', a: 'dist', tipo: 'dep', etiqueta: 'npm run build\n(vite build)' }
    ];
    diagramas['04-despliegue'] = diagramaCajas({ titulo: 'Diagrama de despliegue — entorno local implementado', w: 1620, h: 660, elementos, lineas });
}

// =====================================================================
// 5. SECUENCIA: RESERVA  (fuente: Experiencia.jsx, api.js, authMiddleware.js, reservasController.crearReserva)
// =====================================================================
diagramas['05-secuencia-reserva'] = diagramaSecuencia({
    titulo: 'Diagrama de secuencia — Reserva de una experiencia (Marketplace)',
    separacion: 250,
    participantes: [
        { id: 't', nombre: 'Turista', tipo: 'actor' },
        { id: 'f', nombre: 'Frontend\nExperiencia.jsx · api.js' },
        { id: 'm', nombre: 'Middleware\nverificarToken · autorizar' },
        { id: 'c', nombre: 'reservasController\ncrearReserva' },
        { id: 'd', nombre: 'MySQL', tipo: 'bd' }
    ],
    pasos: [
        { de: 't', a: 'f', texto: 'Elige fecha, horario y número de personas\ny pulsa "Reservar"' },
        { frag: 'opt', cond: 'sin sesión', desde: 't', hasta: 'f' },
        { de: 'f', a: 't', texto: 'Redirige a /login', tipo: 'ret' },
        { fin: true },
        { de: 'f', a: 'm', texto: 'POST /api/reservas\n{ id_disponibilidad, id_experiencia, cantidad_personas }\nAuthorization: Bearer <JWT>' },
        { de: 'm', a: 'd', texto: 'SELECT usuario JOIN agencia\n(recarga rol, estado y empresa)' },
        { frag: 'alt', cond: 'token inválido o cuenta inactiva', desde: 'f', hasta: 'm' },
        { de: 'm', a: 'f', texto: '401', tipo: 'ret' },
        { sino: 'sin permiso reservas.crear (turista permitido)' },
        { de: 'm', a: 'f', texto: '403', tipo: 'ret' },
        { fin: true },
        { de: 'm', a: 'c', texto: 'next()' },
        { de: 'c', a: 'c', texto: 'Valida: cliente del token, canal = Marketplace,\nIDs y cantidad enteros positivos (si no → 400)' },
        { de: 'c', a: 'd', texto: 'BEGIN · SELECT horario + experiencia + empresa\nFOR UPDATE (bloquea la fila del horario)' },
        { frag: 'alt', cond: 'el horario no existe', desde: 'f', hasta: 'd' },
        { de: 'c', a: 'f', texto: 'ROLLBACK · 404', tipo: 'ret' },
        { sino: 'horario vencido · experiencia, empresa u horario inactivos' },
        { de: 'c', a: 'f', texto: 'ROLLBACK · 409 (motivo HORARIO_VENCIDO u otro)', tipo: 'ret' },
        { sino: 'reserva idéntica del mismo usuario hace menos de 2 minutos' },
        { de: 'c', a: 'f', texto: 'ROLLBACK · 200 { duplicada: true, id_reserva }', tipo: 'ret' },
        { sino: 'cantidad > cupos_totales − cupos_reservados' },
        { de: 'c', a: 'f', texto: 'ROLLBACK · 409 "No hay suficientes cupos"', tipo: 'ret' },
        { sino: 'datos válidos y cupos suficientes' },
        { de: 'c', a: 'd', texto: 'UPDATE disponibilidad_experiencia\nSET cupos_reservados = cupos_reservados + cantidad' },
        { de: 'c', a: 'd', texto: 'INSERT reserva (Pendiente, precio_unitario, total,\ncanal Marketplace, creado_por) · COMMIT' },
        { de: 'c', a: 'f', texto: '201 { id_reserva, total, estado_reserva: Pendiente }', tipo: 'ret' },
        { fin: true },
        { de: 'f', a: 't', texto: 'Muestra la confirmación y el enlace a "Mis reservas"\n(si recibe 409, recarga los horarios reales)', tipo: 'ret' },
        { nota: 'Las reservas internas de la empresa (WhatsApp, llamada, venta directa) usan esta misma función y el mismo bloqueo:\nsolo cambian el canal y el cliente (existente de su cartera o nuevo). Por eso el Marketplace y la empresa nunca sobrevenden.', desde: 'f', hasta: 'd' }
    ]
});

// =====================================================================
// 6. SECUENCIA: SERVICIO Y ASIGNACIÓN  (fuente: NuevoServicioForm, AsignacionesFlota, servicioController,
//    asignacionesController.validarAsignacion, utils/flota.choqueDeHorario)
// =====================================================================
diagramas['06-secuencia-servicio-asignacion'] = diagramaSecuencia({
    titulo: 'Diagrama de secuencia — Registro de un servicio y asignación de vehículo y conductor',
    separacion: 225,
    participantes: [
        { id: 'u', nombre: 'Coordinador\n(o administrador)', tipo: 'actor' },
        { id: 'f', nombre: 'Frontend\nFlota · api.js' },
        { id: 'm', nombre: 'Middleware\nverificarToken · autorizar' },
        { id: 's', nombre: 'servicioController' },
        { id: 'a', nombre: 'asignacionesController\n+ utils/flota.js' },
        { id: 'd', nombre: 'MySQL', tipo: 'bd' }
    ],
    pasos: [
        { separador: '1. Registrar el servicio de transporte' },
        { de: 'u', a: 'f', texto: 'Completa fecha, hora, ruta, pasajeros,\nvalor, cliente y tipo de servicio' },
        { de: 'f', a: 'm', texto: 'POST /api/servicios (estado Programado)\nBearer <JWT>' },
        { de: 'm', a: 'd', texto: 'Recarga el usuario; autorizar(servicios.gestionar)\n(401 / 403 si no corresponde)' },
        { de: 'm', a: 's', texto: 'next()' },
        { de: 's', a: 's', texto: 'Valida fecha, hora, textos, pasajeros,\nvalor e IDs (si no → 400)' },
        { de: 's', a: 'd', texto: '¿El cliente está en la cartera de la empresa?' },
        { frag: 'alt', cond: 'cliente ajeno', desde: 'f', hasta: 's' },
        { de: 's', a: 'f', texto: '404', tipo: 'ret' },
        { sino: 'cliente válido' },
        { de: 's', a: 'd', texto: 'INSERT servicio (id_agencia del token)' },
        { de: 's', a: 'f', texto: '201 { id_servicio }', tipo: 'ret' },
        { fin: true },
        { separador: '2. Asignar vehículo y conductor' },
        { de: 'u', a: 'f', texto: 'Elige vehículo y conductor para el servicio' },
        { de: 'f', a: 'm', texto: 'POST /api/asignaciones\n{ id_servicio, id_vehiculo, id_conductor }' },
        { de: 'm', a: 'a', texto: 'autorizar(asignaciones.gestionar) · next()' },
        { de: 'a', a: 'd', texto: 'BEGIN · SELECT servicio FOR UPDATE' },
        { de: 'a', a: 'd', texto: 'SELECT vehículo FOR UPDATE · SELECT conductor FOR UPDATE' },
        { de: 'a', a: 'd', texto: '¿Ya tiene asignación? · choqueDeHorario(vehículo, conductor,\nfecha, hora) con ventana de 120 minutos' },
        { frag: 'alt', cond: 'servicio, vehículo o conductor de otra empresa', desde: 'f', hasta: 'd' },
        { de: 'a', a: 'f', texto: 'ROLLBACK · 404 (para la empresa, lo ajeno no existe)', tipo: 'ret' },
        { sino: 'regla de negocio incumplida' },
        { de: 'a', a: 'f', texto: 'ROLLBACK · 409 con motivo: SERVICIO_CERRADO, VEHICULO_INACTIVO,\nVEHICULO_NO_DISPONIBLE, CAPACIDAD_INSUFICIENTE, CONDUCTOR_INACTIVO,\nLICENCIA_VENCIDA, SERVICIO_YA_ASIGNADO o RECURSO_OCUPADO', tipo: 'ret' },
        { sino: 'todas las reglas se cumplen' },
        { de: 'a', a: 'd', texto: 'INSERT asignacion_servicio · COMMIT' },
        { de: 'a', a: 'f', texto: '201 { id_asignacion }', tipo: 'ret' },
        { fin: true },
        { de: 'f', a: 'u', texto: 'Actualiza la pestaña Asignaciones\n(o muestra el motivo del rechazo)', tipo: 'ret' },
        { separador: '3. Consulta del conductor' },
        { de: 'f', a: 'm', texto: 'GET /api/servicios · GET /api/asignaciones\n(sesión del conductor)' },
        { de: 'm', a: 'a', texto: 'autorizar(asignaciones.ver) · next()' },
        { de: 'a', a: 'd', texto: 'SELECT … WHERE s.id_agencia = agencia del token\nAND a.id_conductor = conductor del usuario (usuario → empleado → conductor)' },
        { de: 'a', a: 'f', texto: '200 solo SUS servicios y asignaciones (con la 004 las opera: ver diagrama 08)', tipo: 'ret' }
    ]
});

// Diagramas de la migración 004 (estados, operación del conductor, cancelación/devolución, clases nuevas)
Object.assign(diagramas, require('./diagramas-004')({ diagramaCajas, diagramaSecuencia, altoClase }));
// Diagramas 12 y 13: arquitectura y despliegue en AWS (desplegado el 29-nov-2026)
Object.assign(diagramas, require('./diagrama-aws-desplegado')({ diagramaCajas }));

// =====================================================================
// Escritura de archivos y conversión a PNG
// =====================================================================
const navegadores = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    path.join(process.env.LOCALAPPDATA || '', 'Google\\Chrome\\Application\\chrome.exe')
];
const navegador = navegadores.find((n) => fs.existsSync(n));

for (const [nombre, svg] of Object.entries(diagramas)) {
    const archivo = path.join(SALIDA, `${nombre}.svg`);
    fs.writeFileSync(archivo, svg);
    const [, w, h] = svg.match(/width="(\d+)" height="(\d+)"/);
    let png = 'sin PNG (no se encontró Chrome/Edge)';
    if (navegador) {
        const destino = path.join(SALIDA, `${nombre}.png`);
        const r = spawnSync(navegador, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=2',
            `--window-size=${w},${h}`, `--screenshot=${destino}`, `file:///${archivo.replace(/\\/g, '/')}`], { encoding: 'utf8', timeout: 60000 });
        png = fs.existsSync(destino) ? `${nombre}.png` : `PNG falló: ${r.stderr?.slice(0, 200)}`;
    }
    console.log(`${nombre}.svg (${w}×${h}) · ${png}`);
}
