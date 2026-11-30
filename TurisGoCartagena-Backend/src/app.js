const path = require('path');
const fs = require('fs');
const express = require('express');
const cors = require('cors');
// Siempre el .env de la raíz del backend, sin importar desde qué carpeta se ejecute
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const helmet = require('helmet');

const app = express();
const PORT = Number(process.env.PORT || 3000);

// Detrás de un proxy (Nginx de Elastic Beanstalk): número de saltos de confianza, para que los
// límites de intentos usen la IP real del visitante. Sin la variable (desarrollo), 0 = sin proxy.
app.set('trust proxy', Number(process.env.TRUST_PROXY || 0));

// Frontend compilado (dist/ de Vite copiado a public/). Solo se sirve si existe; en desarrollo
// no existe y el frontend lo sirve Vite.
const CARPETA_FRONTEND = process.env.FRONTEND_DIST || path.join(__dirname, '..', 'public');
const HAY_FRONTEND = fs.existsSync(path.join(CARPETA_FRONTEND, 'index.html'));

app.use(helmet({
    contentSecurityPolicy: {
        directives: {
            // Las experiencias usan imágenes por URL externa (https)
            'img-src': ["'self'", 'data:', 'https:'],
            // La URL gratuita de Elastic Beanstalk es HTTP: forzar HTTPS dejaría la página en blanco
            'upgrade-insecure-requests': null
        }
    }
}));
// CORS: solo los orígenes permitidos (lista separada por comas en CORS_ORIGIN).
// Por defecto, el frontend de Vite en desarrollo.
const origenesPermitidos = (process.env.CORS_ORIGIN || 'http://localhost:5173')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
app.use(cors({ origin: origenesPermitidos }));
app.use(express.json({ limit: '2mb' }));

// Las respuestas 5xx nunca exponen detalles internos (mensajes de MySQL, rutas, consultas).
// Cada controlador ya registra el detalle con console.error; al cliente solo le llega el mensaje.
app.use((req, res, next) => {
    const enviarJson = res.json.bind(res);
    res.json = (cuerpo) => {
        if (res.statusCode >= 500 && cuerpo && typeof cuerpo === 'object' && !Array.isArray(cuerpo) && 'error' in cuerpo) {
            const { error, ...resto } = cuerpo;
            return enviarJson(resto);
        }
        return enviarJson(cuerpo);
    };
    next();
});

if (HAY_FRONTEND) {
    app.use(express.static(CARPETA_FRONTEND));
}

app.get('/', (req, res) => {
    res.status(200).json({
        mensaje: 'Bienvenido a la API de TurisGo Cartagena',
        estado: 'Servidor funcionando',
        documentacion: 'Consulta ENDPOINTS_POSTMAN.md'
    });
});

app.get('/api/health', async (req, res) => {
    try {
        const pool = require('./config/db');
        await pool.query('SELECT 1');
        res.status(200).json({ estado: 'OK', servicio: 'TurisGo Cartagena API', base_datos: 'conectada' });
    } catch (error) {
        console.error('Health check DB:', error.message);
        res.status(503).json({ estado: 'DEGRADADO', servicio: 'TurisGo Cartagena API', base_datos: 'no disponible' });
    }
});

app.use('/api/auth', require('./routes/authRoutes'));
app.use('/api/usuarios', require('./routes/usuariosRoutes'));
app.use('/api/empleados', require('./routes/empleadosRoutes'));
app.use('/api/clientes', require('./routes/clienteRoutes'));
app.use('/api/servicios', require('./routes/servicioRoutes'));
app.use('/api/tours', require('./routes/tours'));
app.use('/api/agencias', require('./routes/agenciasRoutes'));
app.use('/api/conductores', require('./routes/conductoresRoutes'));
app.use('/api/origenes-clientes', require('./routes/origenes_clientesRoutes'));
app.use('/api/pagos', require('./routes/pagosRoutes'));
app.use('/api/tipos-servicio', require('./routes/tipos_servicioRoutes'));
app.use('/api/vehiculos', require('./routes/vehiculosRoutes'));
app.use('/api/vendedores', require('./routes/vendedoresRoutes'));
app.use('/api/asignaciones', require('./routes/asignacionesRoutes'));
const finanzasEmpresa = require('./routes/finanzasEmpresaRoutes');
app.use('/api/mi-empresa', finanzasEmpresa.politica);
app.use('/api/devoluciones', finanzasEmpresa.devoluciones);
app.use('/api/procesos', require('./routes/procesosRoutes'));
const cuentaRutas = require('./routes/cuentaRoutes');
app.use('/api/mi-cuenta', cuentaRutas.miCuenta);
app.use('/api/solicitudes-titular', cuentaRutas.solicitudes);
const reportesRutas = require('./routes/reportesRoutes');
app.use('/api/reportes', reportesRutas.reportes);
app.use('/api/notificaciones', reportesRutas.notificaciones);
app.use(
    '/api/disponibilidades',
    require('./routes/disponibilidadesRoutes')
);

app.use(
    '/api/reservas',
    require('./routes/reservasRoutes')
);

// Rutas de la SPA (/empresa, /mis-reservas, …): al recargar, el navegador pide la ruta al servidor
if (HAY_FRONTEND) {
    app.use((req, res, next) => {
        if (req.method !== 'GET' || req.path.startsWith('/api')) return next();
        res.sendFile(path.join(CARPETA_FRONTEND, 'index.html'));
    });
}

app.use((req, res) => {
    res.status(404).json({ mensaje: 'Ruta no encontrada', metodo: req.method, ruta: req.originalUrl });
});

app.use((error, req, res, next) => {
    // Errores del cliente al enviar el cuerpo: no son fallas del servidor
    if (error.type === 'entity.parse.failed') {
        return res.status(400).json({ mensaje: 'El cuerpo de la petición no es un JSON válido' });
    }
    if (error.type === 'entity.too.large') {
        return res.status(413).json({ mensaje: 'La petición supera el tamaño máximo permitido (2 MB)' });
    }
    console.error('Error no controlado:', error.message);
    res.status(500).json({ mensaje: 'Error interno del servidor' });
});

app.listen(PORT, () => {
    console.log(`Servidor ejecutándose en http://localhost:${PORT}`);
});

// Procesos automáticos (vencimiento de reservas pendientes y recordatorios). Idempotentes; sin la
// migración 004 no hacen nada. PROCESOS_INTERVALO_MIN=0 los desactiva (p. ej. en pruebas).
const intervaloMin = Number(process.env.PROCESOS_INTERVALO_MIN ?? 5);
if (intervaloMin > 0) {
    const { ejecutarProcesos } = require('./utils/procesos');
    const correr = () => ejecutarProcesos().catch((e) => console.error('Procesos automáticos:', e.message));
    setTimeout(correr, 10000).unref();
    setInterval(correr, intervaloMin * 60000).unref();
}
