// Fuente única de estados y transiciones: la copia del frontend debe coincidir con el backend,
// y las reglas básicas de las máquinas de estado deben mantenerse.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const back = require('../src/utils/estados');

function cargarFrontend() {
    const archivo = path.join(__dirname, '..', '..', 'TurisGoCartagena-frontend', 'src', 'utils', 'estados.js');
    const fuente = fs.readFileSync(archivo, 'utf8').replace(/^export /gm, '');
    const nombres = [...fuente.matchAll(/^const (\w+)/gm)].map((m) => m[1]);
    return new Function(`${fuente}\nreturn { ${nombres.join(', ')} };`)();
}

test('la copia del frontend coincide con la fuente del backend', () => {
    const front = cargarFrontend();
    for (const clave of ['ESTADOS_SERVICIO', 'ESTADOS_SERVICIO_CERRADOS', 'ALIAS_SERVICIO', 'TRANSICIONES_SERVICIO', 'ESTADOS_ASIGNACION',
        'ASIGNACION_ACTIVAS', 'ACCIONES_ASIGNACION', 'ESTADOS_RESERVA', 'TRANSICIONES_RESERVA', 'ESTADOS_DEVOLUCION', 'ACCIONES_DEVOLUCION']) {
        assert.deepEqual(front[clave], back[clave], `${clave} difiere entre frontend y backend`);
    }
    for (const e of ['Disponible', 'Activo', 'Programado', 'Realizado', 'Cancelado']) {
        assert.equal(front.normalizarEstadoServicio(e), back.normalizarEstadoServicio(e));
        assert.equal(front.servicioCerrado(e), back.servicioCerrado(e));
    }
});

test('las máquinas de estado son coherentes', () => {
    for (const [desde, hacia] of Object.entries(back.TRANSICIONES_SERVICIO)) {
        assert.ok(back.ESTADOS_SERVICIO.includes(desde));
        hacia.forEach((e) => assert.ok(back.ESTADOS_SERVICIO.includes(e)));
    }
    back.ESTADOS_SERVICIO_CERRADOS.forEach((e) => assert.deepEqual(back.TRANSICIONES_SERVICIO[e], [], `${e} es final`));
    for (const [accion, def] of Object.entries(back.ACCIONES_ASIGNACION)) {
        assert.ok(['conductor', 'coordinador'].includes(def.quien), accion);
        assert.ok(back.ESTADOS_ASIGNACION.includes(def.hacia), accion);
        def.desde.forEach((e) => assert.ok(back.ASIGNACION_ACTIVAS.includes(e), `${accion} solo parte de estados activos`));
    }
    assert.ok(['rechazar', 'novedad', 'cancelar', 'resolver_novedad'].every((a) => back.ACCIONES_ASIGNACION[a].motivo), 'estas acciones exigen motivo');
    assert.deepEqual(back.TRANSICIONES_RESERVA.Completada, [], 'una reserva completada es final');
    assert.ok(back.ESTADOS_RESERVA.includes('Vencida'));
    for (const def of Object.values(back.ACCIONES_DEVOLUCION)) def.desde.forEach((e) => assert.ok(back.ESTADOS_DEVOLUCION.includes(e)));
    assert.ok(!back.ACCIONES_DEVOLUCION.procesar.desde.includes('Solicitada'), 'no se procesa sin aprobar');
});
