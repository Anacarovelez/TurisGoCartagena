// npm run procesos — ejecuta una vez los procesos automáticos (vencer reservas, recordatorios)
// sobre la base indicada en .env. No hace nada si la base no tiene la migración 004.
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const db = require('../src/config/db');
const { ejecutarProcesos } = require('../src/utils/procesos');

(async () => {
    const [[{ base }]] = await db.query('SELECT DATABASE() AS base');
    console.log(`Base: ${base}`);
    console.log(await ejecutarProcesos());
    await db.end();
})().catch(async (e) => { console.error(e.message); process.exitCode = 1; await db.end().catch(() => {}); });
