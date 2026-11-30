// Utilidades mínimas para dibujar diagramas UML en SVG, sin dependencias externas.
// Las usa generar-diagramas.js. Todas las medidas están en píxeles.

const FUENTE = 'Arial, Helvetica, sans-serif';
const COLOR = { linea: '#2b3a42', caja: '#ffffff', cabecera: '#e8f1f5', borde: '#2b3a42', texto: '#1b262c', suave: '#5f7380', fragmento: '#f7fafc', paquete: '#f4f8fa', nota: '#fff8dc' };

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
// Ancho aproximado de un texto en Arial
const ancho = (s, t = 12) => String(s).length * t * 0.56;

function texto(x, y, contenido, { t = 12, ancla = 'middle', negrita = false, cursiva = false, color = COLOR.texto, interlineado = 1.3 } = {}) {
    const lineas = Array.isArray(contenido) ? contenido : String(contenido).split('\n');
    const estilo = `font-family="${FUENTE}" font-size="${t}" fill="${color}" text-anchor="${ancla}"${negrita ? ' font-weight="bold"' : ''}${cursiva ? ' font-style="italic"' : ''}`;
    return lineas.map((l, i) => `<text x="${x}" y="${(y + i * t * interlineado).toFixed(1)}" ${estilo}>${esc(l)}</text>`).join('');
}

function documento(w, h, cuerpo, titulo) {
    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
<title>${esc(titulo)}</title>
<defs>
  <marker id="flecha" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="9" markerHeight="9" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="${COLOR.linea}"/></marker>
  <marker id="abierta" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="9" markerHeight="9" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10" fill="none" stroke="${COLOR.linea}" stroke-width="1.3"/></marker>
  <marker id="herencia" viewBox="0 0 12 12" refX="12" refY="6" markerWidth="13" markerHeight="13" orient="auto-start-reverse"><path d="M0,0 L12,6 L0,12 z" fill="#ffffff" stroke="${COLOR.linea}" stroke-width="1.2"/></marker>
</defs>
<rect x="0" y="0" width="${w}" height="${h}" fill="#ffffff"/>
${cuerpo}
</svg>
`;
}

// ---------- geometría ----------
function borde(el, haciaX, haciaY) {
    // Punto del contorno de "el" en dirección a (haciaX, haciaY)
    const cx = el.x + el.w / 2, cy = el.y + el.h / 2;
    const dx = haciaX - cx, dy = haciaY - cy;
    if (dx === 0 && dy === 0) return [cx, cy];
    if (el.forma === 'elipse') {
        const a = el.w / 2, b = el.h / 2;
        const k = 1 / Math.sqrt((dx * dx) / (a * a) + (dy * dy) / (b * b));
        return [cx + dx * k, cy + dy * k];
    }
    const k = Math.min(Math.abs(el.w / 2 / (dx || 1e-9)), Math.abs(el.h / 2 / (dy || 1e-9)));
    return [cx + dx * k, cy + dy * k];
}

function etiquetaExtremo(p, q, contenido, lado = 1) {
    // Texto cerca del punto p, en la línea p→q, desplazado hacia un lado
    const dx = q[0] - p[0], dy = q[1] - p[1];
    const L = Math.hypot(dx, dy) || 1;
    const ux = dx / L, uy = dy / L;
    const x = p[0] + ux * 16 + -uy * 11 * lado;
    const y = p[1] + uy * 16 + ux * 11 * lado + 4;
    return texto(x.toFixed(1), y, contenido, { t: 11, color: COLOR.suave });
}

// ---------- diagramas de cajas (casos de uso, clases, componentes, despliegue) ----------
function dibujarElemento(e) {
    const s = [];
    switch (e.tipo) {
        case 'frontera':
        case 'paquete': {
            const fondo = e.tipo === 'paquete' ? COLOR.paquete : '#ffffff';
            if (e.tipo === 'paquete') {
                const pestana = Math.max(90, ancho(e.nombre, 12) + 20);
                s.push(`<rect x="${e.x}" y="${e.y - 20}" width="${pestana}" height="20" fill="${COLOR.cabecera}" stroke="${COLOR.borde}"/>`);
                s.push(texto(e.x + 8, e.y - 6, e.nombre, { ancla: 'start', negrita: true }));
            }
            s.push(`<rect x="${e.x}" y="${e.y}" width="${e.w}" height="${e.h}" fill="${fondo}" stroke="${COLOR.borde}" stroke-width="${e.tipo === 'frontera' ? 1.6 : 1}"/>`);
            if (e.tipo === 'frontera') s.push(texto(e.x + e.w / 2, e.y + 22, e.nombre, { t: 15, negrita: true }));
            break;
        }
        case 'actor': {
            const cx = e.x + e.w / 2, y = e.y;
            s.push(`<g stroke="${COLOR.linea}" stroke-width="1.5" fill="none"><circle cx="${cx}" cy="${y + 10}" r="10" fill="#ffffff"/><line x1="${cx}" y1="${y + 20}" x2="${cx}" y2="${y + 46}"/><line x1="${cx - 17}" y1="${y + 29}" x2="${cx + 17}" y2="${y + 29}"/><line x1="${cx}" y1="${y + 46}" x2="${cx - 14}" y2="${y + 66}"/><line x1="${cx}" y1="${y + 46}" x2="${cx + 14}" y2="${y + 66}"/></g>`);
            s.push(texto(cx, y + 82, e.nombre, { t: 12, negrita: true }));
            break;
        }
        case 'caso': {
            s.push(`<ellipse cx="${e.x + e.w / 2}" cy="${e.y + e.h / 2}" rx="${e.w / 2}" ry="${e.h / 2}" fill="${COLOR.caja}" stroke="${COLOR.borde}" stroke-width="1.2"/>`);
            const lineas = e.texto.split('\n');
            s.push(texto(e.x + e.w / 2, e.y + e.h / 2 - (lineas.length - 1) * 7.5 + 4, lineas, { t: 12, interlineado: 1.25 }));
            break;
        }
        case 'clase': {
            const cab = e.estereotipo ? 40 : 28;
            s.push(`<rect x="${e.x}" y="${e.y}" width="${e.w}" height="${e.h}" fill="${COLOR.caja}" stroke="${COLOR.borde}" stroke-width="1.2"/>`);
            s.push(`<rect x="${e.x}" y="${e.y}" width="${e.w}" height="${cab}" fill="${COLOR.cabecera}" stroke="${COLOR.borde}" stroke-width="1.2"/>`);
            if (e.estereotipo) s.push(texto(e.x + e.w / 2, e.y + 14, `«${e.estereotipo}»`, { t: 10, cursiva: true, color: COLOR.suave }));
            s.push(texto(e.x + e.w / 2, e.y + cab - 9, e.nombre, { t: 13, negrita: true }));
            e.attrs.forEach((a, i) => s.push(texto(e.x + 8, e.y + cab + 16 + i * 16, a, { t: 11, ancla: 'start' })));
            break;
        }
        case 'componente':
        case 'nodo':
        case 'artefacto':
        case 'bd': {
            const { x, y, w, h } = e;
            if (e.tipo === 'nodo') {
                const d = 12;
                s.push(`<path d="M${x},${y + d} L${x + d},${y} L${x + w + d},${y} L${x + w + d},${y + h - d} L${x + w},${y + h} L${x + w},${y + d} Z" fill="#dfe9ee" stroke="${COLOR.borde}"/>`);
                s.push(`<line x1="${x + w}" y1="${y + d}" x2="${x + w + d}" y2="${y}" stroke="${COLOR.borde}"/>`);
                s.push(`<rect x="${x}" y="${y + d}" width="${w}" height="${h - d}" fill="${e.relleno || '#f9fbfc'}" stroke="${COLOR.borde}" stroke-width="1.3"/>`);
            } else if (e.tipo === 'bd') {
                const r = 10;
                s.push(`<path d="M${x},${y + r} A${w / 2},${r} 0 0 1 ${x + w},${y + r} L${x + w},${y + h - r} A${w / 2},${r} 0 0 1 ${x},${y + h - r} Z" fill="${COLOR.caja}" stroke="${COLOR.borde}" stroke-width="1.3"/>`);
                s.push(`<path d="M${x},${y + r} A${w / 2},${r} 0 0 0 ${x + w},${y + r}" fill="none" stroke="${COLOR.borde}" stroke-width="1.3"/>`);
            } else {
                s.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${e.relleno || COLOR.caja}" stroke="${COLOR.borde}" stroke-width="1.3"/>`);
                if (e.tipo === 'componente') {
                    s.push(`<g fill="#ffffff" stroke="${COLOR.borde}"><rect x="${x + w - 26}" y="${y + 8}" width="16" height="20"/><rect x="${x + w - 30}" y="${y + 12}" width="8" height="4"/><rect x="${x + w - 30}" y="${y + 20}" width="8" height="4"/></g>`);
                } else {
                    s.push(`<path d="M${x + w - 18},${y} L${x + w},${y + 18} L${x + w - 18},${y + 18} Z" fill="${COLOR.cabecera}" stroke="${COLOR.borde}"/>`);
                }
            }
            const top = y + (e.tipo === 'nodo' ? 30 : e.tipo === 'bd' ? 34 : 20);
            if (e.estereotipo) s.push(texto(x + (e.tipo === 'nodo' ? 10 : w / 2), top - 2, `«${e.estereotipo}»`, { t: 10, cursiva: true, color: COLOR.suave, ancla: e.tipo === 'nodo' ? 'start' : 'middle' }));
            s.push(texto(x + (e.tipo === 'nodo' ? 10 : w / 2), top + 14, e.nombre, { t: 13, negrita: true, ancla: e.tipo === 'nodo' ? 'start' : 'middle' }));
            if (e.items) e.items.forEach((it, i) => s.push(texto(x + 10, top + 34 + i * 15, it, { t: 11, ancla: 'start' })));
            break;
        }
        case 'nota': {
            const { x, y, w, h } = e;
            s.push(`<path d="M${x},${y} L${x + w - 14},${y} L${x + w},${y + 14} L${x + w},${y + h} L${x},${y + h} Z" fill="${COLOR.nota}" stroke="${COLOR.borde}"/>`);
            s.push(texto(x + 8, y + 17, e.texto.split('\n'), { t: 11, ancla: 'start' }));
            break;
        }
        default:
            throw new Error(`Elemento desconocido: ${e.tipo}`);
    }
    return s.join('\n');
}

function dibujarLinea(l, porId) {
    const A = porId[l.de], B = porId[l.a];
    if (!A || !B) throw new Error(`Línea con extremo inexistente: ${l.de} → ${l.a}`);
    let pts;
    if (l.puntos) {
        pts = l.puntos;
    } else {
        const via = l.via || [];
        const primero = via[0] || [B.x + B.w / 2, B.y + B.h / 2];
        const ultimo = via[via.length - 1] || [A.x + A.w / 2, A.y + A.h / 2];
        pts = [borde(A, ...primero), ...via, borde(B, ...ultimo)];
    }
    const estilo = {
        asoc: { dash: '', fin: '' },
        dep: { dash: ' stroke-dasharray="6,4"', fin: ' marker-end="url(#abierta)"' },
        incluye: { dash: ' stroke-dasharray="6,4"', fin: ' marker-end="url(#abierta)"' },
        gen: { dash: '', fin: ' marker-end="url(#herencia)"' },
        flujo: { dash: '', fin: ' marker-end="url(#flecha)"' }
    }[l.tipo || 'asoc'];
    const s = [`<polyline points="${pts.map((p) => p.map((v) => v.toFixed(1)).join(',')).join(' ')}" fill="none" stroke="${COLOR.linea}" stroke-width="1.2"${estilo.dash}${estilo.fin}/>`];
    if (l.m1) s.push(etiquetaExtremo(pts[0], pts[1], l.m1, l.lado1 || 1));
    if (l.m2) s.push(etiquetaExtremo(pts[pts.length - 1], pts[pts.length - 2], l.m2, l.lado2 || -1));
    if (l.etiqueta) {
        // En la mitad del tramo central
        const i = Math.floor((pts.length - 1) / 2);
        const [p, q] = [pts[i], pts[i + 1]];
        const mx = (p[0] + q[0]) / 2 + (l.dx || 0), my = (p[1] + q[1]) / 2 + (l.dy || 0);
        const lineas = l.etiqueta.split('\n');
        const w = Math.max(...lineas.map((x) => ancho(x, 11))) + 8;
        s.push(`<rect x="${(mx - w / 2).toFixed(1)}" y="${(my - 11).toFixed(1)}" width="${w.toFixed(1)}" height="${lineas.length * 14 + 4}" fill="#ffffff" opacity="0.92"/>`);
        s.push(texto(mx.toFixed(1), my, lineas, { t: 11, cursiva: l.tipo === 'incluye' || l.tipo === 'dep', color: COLOR.suave, interlineado: 1.25 }));
    }
    return s.join('\n');
}

function diagramaCajas({ titulo, w, h, elementos, lineas }) {
    const porId = Object.fromEntries(elementos.filter((e) => e.id).map((e) => [e.id, { ...e, forma: e.tipo === 'caso' ? 'elipse' : 'rect', h: e.tipo === 'actor' ? 90 : e.h }]));
    const fondo = elementos.filter((e) => ['frontera', 'paquete', 'nodo'].includes(e.tipo));
    const frente = elementos.filter((e) => !['frontera', 'paquete', 'nodo'].includes(e.tipo));
    const cuerpo = [
        texto(20, 26, titulo, { t: 16, negrita: true, ancla: 'start' }),
        ...fondo.map(dibujarElemento),
        ...lineas.map((l) => dibujarLinea(l, porId)),
        ...frente.map(dibujarElemento)
    ].join('\n');
    return documento(w, h, cuerpo, titulo);
}

// Alto de una clase según su número de atributos
const altoClase = (attrs, estereotipo) => (estereotipo ? 40 : 28) + attrs.length * 16 + 12;

// ---------- diagramas de secuencia ----------
// participantes: [{ id, nombre, tipo: 'actor' | 'caja' | 'bd' }]
// pasos: { de, a, texto, tipo: 'sync' | 'ret' }  |  { frag: 'alt'|'opt'|'loop', cond, desde, hasta }
//        { sino: 'condición' }  |  { fin: true }  |  { nota, desde, hasta }  |  { separador: 'texto' }
function diagramaSecuencia({ titulo, participantes, pasos, separacion = 210, anchoMin }) {
    const margen = 70;
    const x = {};
    participantes.forEach((p, i) => { x[p.id] = margen + 60 + i * separacion; });
    const W = Math.max(anchoMin || 0, margen * 2 + 120 + (participantes.length - 1) * separacion);
    const cab = 60;
    let y = cab + 70;
    const cuerpo = [];
    const pila = [];
    const bloques = [];

    const rango = (desde, hasta) => {
        const xs = [x[desde], x[hasta]];
        return [Math.min(...xs) - 95, Math.max(...xs) + 95];
    };

    for (const p of pasos) {
        if (p.frag) {
            const [x1, x2] = rango(p.desde, p.hasta);
            pila.push({ tipo: p.frag, cond: p.cond, x1, x2, y0: y, separadores: [] });
            y += 34;
        } else if (p.sino !== undefined) {
            const f = pila[pila.length - 1];
            f.separadores.push({ y: y + 2, cond: p.sino });
            y += 32;
        } else if (p.fin) {
            const f = pila.pop();
            f.y1 = y;
            bloques.push(f);
            y += 16;
        } else if (p.separador) {
            cuerpo.push(`<line x1="20" y1="${y}" x2="${W - 20}" y2="${y}" stroke="${COLOR.suave}" stroke-dasharray="2,3"/>`);
            cuerpo.push(`<rect x="${W / 2 - ancho(p.separador, 12) / 2 - 10}" y="${y - 11}" width="${ancho(p.separador, 12) + 20}" height="22" fill="#ffffff" stroke="${COLOR.suave}"/>`);
            cuerpo.push(texto(W / 2, y + 4, p.separador, { negrita: true }));
            y += 34;
        } else if (p.nota) {
            const [x1, x2] = rango(p.desde, p.hasta || p.desde);
            const lineas = p.nota.split('\n');
            const h = lineas.length * 15 + 10;
            cuerpo.push(dibujarElemento({ tipo: 'nota', x: x1 + 40, y, w: x2 - x1 - 80, h, texto: p.nota }));
            y += h + 14;
        } else {
            const lineas = p.texto.split('\n');
            const alto = lineas.length * 14;
            const xa = x[p.de], xb = x[p.a];
            const discontinua = p.tipo === 'ret' ? ' stroke-dasharray="6,4"' : '';
            const punta = p.tipo === 'ret' ? 'abierta' : 'flecha';
            if (p.de === p.a) {
                cuerpo.push(texto(xa + 14, y + 2, lineas, { t: 11, ancla: 'start', interlineado: 1.27 }));
                const yy = y + alto + 2;
                cuerpo.push(`<polyline points="${xa},${yy} ${xa + 34},${yy} ${xa + 34},${yy + 16} ${xa + 3},${yy + 16}" fill="none" stroke="${COLOR.linea}" stroke-width="1.2" marker-end="url(#flecha)"/>`);
                y += alto + 30;
            } else {
                const medio = (xa + xb) / 2;
                cuerpo.push(texto(medio, y + 2, lineas, { t: 11, interlineado: 1.27 }));
                const yy = y + alto + 2;
                const fin = xb > xa ? xb - 3 : xb + 3;
                cuerpo.push(`<line x1="${xa}" y1="${yy}" x2="${fin}" y2="${yy}" stroke="${COLOR.linea}" stroke-width="1.2"${discontinua} marker-end="url(#${punta})"/>`);
                y += alto + 18;
            }
        }
    }
    const H = y + 70;

    // Líneas de vida y cabeceras
    const vida = participantes.map((p) => `<line x1="${x[p.id]}" y1="${cab + 50}" x2="${x[p.id]}" y2="${H - 50}" stroke="${COLOR.suave}" stroke-dasharray="5,4"/>`);
    const cabeceras = participantes.map((p) => {
        const cx = x[p.id];
        const lineas = p.nombre.split('\n');
        if (p.tipo === 'actor') {
            return dibujarElemento({ tipo: 'actor', x: cx - 30, y: cab - 22, w: 60, nombre: p.nombre });
        }
        const w = Math.max(...lineas.map((l) => ancho(l, 12))) + 24;
        const h = lineas.length * 15 + 16;
        if (p.tipo === 'bd') {
            return dibujarElemento({ tipo: 'bd', x: cx - w / 2, y: cab - 8, w, h: h + 18, nombre: '' }) + texto(cx, cab + 24, lineas, { negrita: true, interlineado: 1.25 });
        }
        return `<rect x="${cx - w / 2}" y="${cab}" width="${w}" height="${h}" fill="${COLOR.cabecera}" stroke="${COLOR.borde}" stroke-width="1.2"/>` +
            texto(cx, cab + 20, lineas, { negrita: true, interlineado: 1.25 });
    });

    const fragmentos = bloques.map((f) => {
        const et = f.tipo === 'loop' ? 'loop' : f.tipo;
        const s = [`<rect x="${f.x1}" y="${f.y0}" width="${f.x2 - f.x1}" height="${f.y1 - f.y0}" fill="${COLOR.fragmento}" fill-opacity="0.55" stroke="${COLOR.borde}"/>`,
            `<path d="M${f.x1},${f.y0} L${f.x1 + 44},${f.y0} L${f.x1 + 44},${f.y0 + 12} L${f.x1 + 36},${f.y0 + 20} L${f.x1},${f.y0 + 20} Z" fill="${COLOR.cabecera}" stroke="${COLOR.borde}"/>`,
            texto(f.x1 + 20, f.y0 + 14, et, { t: 11, negrita: true }),
            texto(f.x1 + 52, f.y0 + 14, `[${f.cond}]`, { t: 11, ancla: 'start', cursiva: true })];
        for (const sep of f.separadores) {
            s.push(`<line x1="${f.x1}" y1="${sep.y}" x2="${f.x2}" y2="${sep.y}" stroke="${COLOR.borde}" stroke-dasharray="6,4"/>`);
            s.push(texto(f.x1 + 10, sep.y + 15, `[${sep.cond}]`, { t: 11, ancla: 'start', cursiva: true }));
        }
        return s.join('');
    });

    const todo = [texto(20, 26, titulo, { t: 16, negrita: true, ancla: 'start' }), ...fragmentos, ...vida, ...cabeceras, ...cuerpo].join('\n');
    return documento(W, H, todo, titulo);
}

module.exports = { diagramaCajas, diagramaSecuencia, altoClase };
