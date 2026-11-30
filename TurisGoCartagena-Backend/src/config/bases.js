// Bases de datos de TurisGo y sus reglas de protección (fuente única).
//
//   sistema_turismo_cartagena   REAL e histórica. Nunca se usa para desarrollo ni pruebas.
//   turisgo_entrega_prueba      desarrollo compartido y demostración.
//   turisgo_prueba_*            pruebas automatizadas (se borran y recrean en cada ejecución).
//   turisgo_verificacion_respaldo  base temporal propia de respaldarBD.js.
//
// Los nombres están FIJOS en el código: no dependen del .env. Así, cambiar DB_NAME no puede
// trasladar la protección de la base real a otra base.
const fs = require('fs');
const path = require('path');

const BASE_REAL = 'sistema_turismo_cartagena';
const BASE_ENTREGA = 'turisgo_entrega_prueba';
const BASE_VERIFICACION = 'turisgo_verificacion_respaldo';
const PATRON_PRUEBA = /^turisgo_prueba_\w+$/;

const CARPETA_BD = path.join(__dirname, '..', '..', '..', 'TurisGoCartagena-database');
const CARPETA_RESPALDOS = {
    real: path.join(CARPETA_BD, 'respaldos'),
    entrega: path.join(CARPETA_BD, 'respaldos-entrega')
};
const HORAS_RESPALDO_RECIENTE = 24;

// 'real' | 'entrega' | 'prueba' | 'verificacion' | 'no_permitida'
function clasificar(base) {
    if (typeof base !== 'string' || !/^[A-Za-z0-9_]+$/.test(base)) return 'no_permitida';
    if (base === BASE_REAL) return 'real';
    if (base === BASE_ENTREGA) return 'entrega';
    if (base === BASE_VERIFICACION) return 'verificacion';
    if (PATRON_PRUEBA.test(base)) return 'prueba';
    return 'no_permitida';
}

// Carpeta de respaldos de una base: la real y la de entrega nunca comparten carpeta
function carpetaRespaldos(base) {
    const tipo = clasificar(base);
    if (!CARPETA_RESPALDOS[tipo]) throw new Error(`No se respalda la base "${base}": solo ${BASE_REAL} o ${BASE_ENTREGA}`);
    return CARPETA_RESPALDOS[tipo];
}

// Manifiestos VÁLIDOS de una base concreta, del más antiguo al más reciente
function respaldosValidos(base, carpeta = carpetaRespaldos(base)) {
    if (!fs.existsSync(carpeta)) return [];
    return fs.readdirSync(carpeta)
        .filter((f) => f.endsWith('.manifiesto.json'))
        .map((f) => { try { return JSON.parse(fs.readFileSync(path.join(carpeta, f), 'utf8')); } catch { return null; } })
        .filter((m) => m && m.verificacion === 'VÁLIDO' && m.base_de_datos === base && fs.existsSync(path.join(carpeta, m.archivo)))
        .sort((a, b) => String(a.generado_en).localeCompare(String(b.generado_en)))
        .map((m) => ({ ...m, ruta: path.join(carpeta, m.archivo) }));
}

function respaldoValidoReciente(base, horas = HORAS_RESPALDO_RECIENTE, carpeta) {
    const lista = respaldosValidos(base, carpeta);
    const ultimo = lista[lista.length - 1];
    if (!ultimo) return null;
    return (Date.now() - new Date(ultimo.generado_en).getTime()) / 3600000 <= horas ? ultimo : null;
}

// Reglas para ejecutar una migración o reversión sobre "base". Devuelve { ok, tipo, motivo, respaldo }.
//   real:    --confirmo-base-real + --confirmo-nombre <nombre exacto> + respaldo VÁLIDO de la real < 24 h
//   entrega: respaldo VÁLIDO de la base de entrega < 24 h
//   prueba:  permitido (bases temporales de npm test)
//   otras:   rechazadas
function validarDestinoMigracion(base, argv = [], { buscarRespaldo = respaldoValidoReciente } = {}) {
    const tipo = clasificar(base);
    const valor = (n) => { const i = argv.indexOf(n); return i > -1 ? argv[i + 1] : undefined; };
    if (tipo === 'prueba') return { ok: true, tipo };
    if (tipo === 'real') {
        if (!argv.includes('--confirmo-base-real') || valor('--confirmo-nombre') !== BASE_REAL) {
            return { ok: false, tipo, motivo: `"${base}" es la base REAL. Requiere --confirmo-base-real y --confirmo-nombre ${BASE_REAL}, además de una autorización expresa.` };
        }
        const respaldo = buscarRespaldo(BASE_REAL);
        if (!respaldo) return { ok: false, tipo, motivo: `No hay un respaldo VÁLIDO de ${BASE_REAL} de las últimas ${HORAS_RESPALDO_RECIENTE} h (npm run respaldo-bd -- --base ${BASE_REAL}).` };
        return { ok: true, tipo, respaldo };
    }
    if (tipo === 'entrega') {
        const respaldo = buscarRespaldo(BASE_ENTREGA);
        if (!respaldo) return { ok: false, tipo, motivo: `No hay un respaldo VÁLIDO de ${BASE_ENTREGA} de las últimas ${HORAS_RESPALDO_RECIENTE} h (npm run respaldo-bd -- --base ${BASE_ENTREGA}).` };
        return { ok: true, tipo, respaldo };
    }
    if (tipo === 'verificacion') return { ok: false, tipo, motivo: `"${base}" es la base temporal de respaldarBD.js; no admite migraciones.` };
    return { ok: false, tipo, motivo: `La base "${base}" no está permitida. Permitidas: ${BASE_ENTREGA}, turisgo_prueba_* o ${BASE_REAL} (con confirmaciones).` };
}

module.exports = {
    BASE_REAL, BASE_ENTREGA, BASE_VERIFICACION, PATRON_PRUEBA, CARPETA_BD, CARPETA_RESPALDOS, HORAS_RESPALDO_RECIENTE,
    clasificar, carpetaRespaldos, respaldosValidos, respaldoValidoReciente, validarDestinoMigracion
};
