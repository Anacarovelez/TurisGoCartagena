	

const path = require('path');
const mysql = require('mysql2/promise');
// Siempre el .env de la raíz del backend, sin importar desde qué carpeta se ejecute
require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env') });
const { BASE_REAL, clasificar } = require('./bases');

// Protección de la base real: el backend no arranca sin DB_NAME (no hay base por defecto)
// ni contra sistema_turismo_cartagena salvo que se declare expresamente PERMITIR_BASE_REAL=1
// (por ejemplo, un despliegue de producción autorizado). En desarrollo y demostración se usa
// turisgo_entrega_prueba; las pruebas fijan su propia base turisgo_prueba_*.
const BASE = process.env.DB_NAME;
if (!BASE) {
    throw new Error('DB_NAME no está definido en el .env. Para desarrollo usa DB_NAME=turisgo_entrega_prueba.');
}
if (clasificar(BASE) === 'real' && process.env.PERMITIR_BASE_REAL !== '1') {
    throw new Error(`DB_NAME apunta a la base real "${BASE_REAL}". El backend no se conecta a ella sin PERMITIR_BASE_REAL=1.`);
}

const pool = mysql.createPool({
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: BASE,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
    // DB_SSL=rds: conexión cifrada a Amazon RDS verificando su certificado (CA incluidas en mysql2).
    // Sin la variable (desarrollo local) no cambia nada.
    ...(process.env.DB_SSL === 'rds' ? { ssl: 'Amazon RDS' } : {})
});

module.exports = pool;
