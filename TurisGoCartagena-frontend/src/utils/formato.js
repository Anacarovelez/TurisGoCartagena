export const dinero = (n) =>
  new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 })
    .format(Number(n) || 0);

export const fecha = (valor) => {
  if (!valor) return '—';
  const d = new Date(valor);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: 'numeric' });
};

export const hora = (valor) => (valor ? String(valor).slice(0, 5) : '');

// Concordancia de número: cantidad(1, 'cupo', 'cupos') → "1 cupo"; cantidad(3, …) → "3 cupos"
export const cantidad = (n, singular, plural) => `${n} ${Number(n) === 1 ? singular : plural}`;

// Fecha de hoy en la zona horaria del navegador (YYYY-MM-DD), para los campos de fecha
export const fechaLocalHoy = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

// Días desde hoy hasta una fecha (negativo si ya pasó)
export const diasHasta = (valor) => {
  const objetivo = new Date(`${String(valor).slice(0, 10)}T00:00:00`);
  const hoy = new Date(`${fechaLocalHoy()}T00:00:00`);
  return Math.round((objetivo - hoy) / 86400000);
};

// ¿El horario ya empezó? (fecha del backend + hora de inicio, en hora local)
export const horarioVencido = (d) => new Date(`${String(d.fecha).slice(0, 10)}T${String(d.hora_inicio).slice(0, 8)}`) <= new Date();

// Clase CSS del estado financiero: Pendiente, Abonada, Pagada
export const claseFinanciera = (estado) => `status-badge fin-${String(estado || '').toLowerCase().replace(/\s+/g, '-')}`;

export const iniciales = (texto = '') =>
  texto
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('') || '?';

// Marca de tiempo (DATETIME del backend, serializada en ISO) en la hora local del navegador
export const fechaHora = (valor) => {
  if (!valor) return '—';
  const d = new Date(valor);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('es-CO', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
};
