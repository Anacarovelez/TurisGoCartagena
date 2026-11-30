// Imágenes locales de Cartagena (public/images/cartagena/), sin dependencias externas.
const BASE = '/images/cartagena';

// Imagen neutra de Cartagena (ciudad amurallada y bahía): portada y respaldo general.
export const IMAGEN_CARTAGENA = `${BASE}/hero-cartagena.jpg`;

// Destinos con imagen propia. Se reconocen SOLO en el nombre y la ubicación de la
// experiencia (no en la descripción, que puede mencionar otros lugares).
const DESTINOS = [
  { patron: /\bislas? del rosario\b/, imagen: `${BASE}/islas-del-rosario.jpg` },
  { patron: /\bplaya blanca\b|\bbaru\b/, imagen: `${BASE}/playa-blanca-baru.jpg` },
  { patron: /\btierra ?bomba\b/, imagen: `${BASE}/tierra-bomba.jpg` },
];

// minúsculas y sin tildes: "Barú" → "baru"
const normalizar = (texto) => String(texto || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

// Imagen del destino de la experiencia, o null si no es uno de los destinos con imagen.
// Si el nombre o la ubicación mencionan varios destinos, gana el que aparece primero.
export function imagenDeDestino(experiencia) {
  const texto = normalizar(`${experiencia?.nombre_experiencia || ''} · ${experiencia?.ubicacion || ''}`);
  let elegido = null;
  for (const d of DESTINOS) {
    const m = d.patron.exec(texto);
    if (m && (!elegido || m.index < elegido.posicion)) elegido = { imagen: d.imagen, posicion: m.index };
  }
  return elegido ? elegido.imagen : null;
}

// Imagen a mostrar: la que cargó la empresa (imagen_url); si no tiene, la de su destino;
// si su destino no tiene imagen propia, la imagen neutra de Cartagena.
export function imagenExperiencia(experiencia) {
  return experiencia?.imagen_url || imagenDeDestino(experiencia) || IMAGEN_CARTAGENA;
}

// onError de <img>: si la imagen no carga, se usa la neutra de Cartagena (nunca la de otro
// destino). La marca data-respaldo evita un ciclo si también fallara el respaldo.
export function usarImagenRespaldo(evento) {
  const img = evento.currentTarget;
  if (img.dataset.respaldo) return;
  img.dataset.respaldo = '1';
  img.src = IMAGEN_CARTAGENA;
}
