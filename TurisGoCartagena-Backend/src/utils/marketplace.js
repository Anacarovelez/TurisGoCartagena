// Datos de Marketplace de la migración 004: información pública de la experiencia
// (punto de encuentro, qué incluye y qué no, restricciones) y del operador (RNT declarado).
// Los campos ausentes del cuerpo no se tocan (compatibilidad con clientes anteriores).
// El RNT es un dato DECLARADO por la empresa: la plataforma no lo verifica ni lo certifica.

const CAMPOS_EXPERIENCIA = { punto_encuentro: 255, incluye: 2000, no_incluye: 2000, restricciones: 2000 };

function camposExperiencia004(cuerpo = {}) {
    const sets = [];
    const valores = [];
    for (const [campo, max] of Object.entries(CAMPOS_EXPERIENCIA)) {
        if (cuerpo[campo] === undefined) continue;
        if (cuerpo[campo] !== null && typeof cuerpo[campo] !== 'string') return { error: `${campo} debe ser texto` };
        const valor = cuerpo[campo] === null ? '' : cuerpo[campo].trim();
        if (valor.length > max) return { error: `${campo} admite máximo ${max} caracteres` };
        sets.push(`${campo} = ?`);
        valores.push(valor || null);
    }
    return { sets, valores };
}

const fechaValida = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(new Date(`${v}T00:00:00`).getTime());

function camposAgencia004(cuerpo = {}) {
    const sets = [];
    const valores = [];
    if (cuerpo.rnt_numero !== undefined) {
        const v = cuerpo.rnt_numero === null ? '' : String(cuerpo.rnt_numero).trim();
        if (v && !/^[A-Za-z0-9-]{3,30}$/.test(v)) return { error: 'El número de RNT admite de 3 a 30 letras, números o guiones' };
        sets.push('rnt_numero = ?'); valores.push(v || null);
    }
    if (cuerpo.rnt_vigente_hasta !== undefined) {
        const v = cuerpo.rnt_vigente_hasta === null ? '' : String(cuerpo.rnt_vigente_hasta).trim();
        if (v && !fechaValida(v)) return { error: 'rnt_vigente_hasta debe tener formato YYYY-MM-DD' };
        sets.push('rnt_vigente_hasta = ?'); valores.push(v || null);
    }
    return { sets, valores };
}

// Información pública del operador que acompaña a cada experiencia
const SQL_OPERADOR_004 = `,
    a.telefono AS telefono_agencia, a.email AS email_agencia, a.rnt_numero, a.rnt_vigente_hasta,
    (a.rnt_vigente_hasta IS NOT NULL AND a.rnt_vigente_hasta >= CURDATE()) AS rnt_declarado_vigente`;

// Horarios reservables (futuros, activos y con cupo) de cada experiencia
const SQL_HORARIOS_RESERVABLES = `,
    (SELECT COUNT(*) FROM disponibilidad_experiencia d
      WHERE d.id_experiencia = e.id_experiencia AND d.estado_disponibilidad = 'Activa'
        AND TIMESTAMP(d.fecha, d.hora_inicio) > NOW() AND d.cupos_totales > d.cupos_reservados) AS horarios_reservables,
    (SELECT MIN(TIMESTAMP(d.fecha, d.hora_inicio)) FROM disponibilidad_experiencia d
      WHERE d.id_experiencia = e.id_experiencia AND d.estado_disponibilidad = 'Activa'
        AND TIMESTAMP(d.fecha, d.hora_inicio) > NOW() AND d.cupos_totales > d.cupos_reservados) AS proximo_horario`;

module.exports = { CAMPOS_EXPERIENCIA, camposExperiencia004, camposAgencia004, SQL_OPERADOR_004, SQL_HORARIOS_RESERVABLES };
