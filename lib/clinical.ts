import type { DocumentType } from '../types';

const stripAccents = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '');

const words = (name: string) => name.trim().split(/\s+/).filter(Boolean);

/** Iniciales para el expediente: 2 letras (1–2 palabras) o 3 (3+ palabras). */
export function initials(name: string): string {
  const w = words(stripAccents(name).toUpperCase());
  if (w.length === 0) return '';
  if (w.length === 1) return w[0].slice(0, 2);
  if (w.length === 2) return w[0][0] + w[1][0];
  return w[0][0] + w[w.length - 2][0] + w[w.length - 1][0];
}

/** Expediente con año: 2026-LMR-0142. */
export function buildPatientId(name: string, year: number, seq: number): string {
  return `${year}-${initials(name)}-${String(seq).padStart(4, '0')}`;
}

const PREFIX: Record<DocumentType, string> = {
  receta: 'RX',
  nota: 'NM',
  nutricion: 'PN',
  estudios: 'EST',
};

export function newFolio(type: DocumentType): string {
  const year = new Date().getFullYear();
  const random = crypto.randomUUID().replace(/-/g, '').slice(0, 6).toUpperCase();
  return `${PREFIX[type]}-${year}-${random}`;
}

/** Tipo de documento según el folio. Folios históricos o desconocidos = receta. */
export function docTypeFromFolio(folio: string): DocumentType {
  const m = /^(EST|NM|PN)-\d{4}-/.exec(folio || '');
  if (!m) return 'receta';
  return m[1] === 'EST' ? 'estudios' : m[1] === 'NM' ? 'nota' : 'nutricion';
}

/** "5 glóbulos durante 21 días, en ayunas." */
export function dosePhrase(item: { dosage: string; duration: string; instructions: string }): string {
  const dosage = item.dosage.trim();
  const duration = item.duration.trim();
  const instructions = item.instructions.trim().replace(/\.+$/, '');
  let head = dosage;
  if (duration) head = head ? `${head} durante ${duration}` : duration;
  let out = head;
  if (instructions) {
    out = out ? `${out}, ${instructions.charAt(0).toLowerCase()}${instructions.slice(1)}` : instructions;
  }
  return out ? `${out}.` : '';
}

/** dd/mm/aaaa en hora de la Ciudad de México. */
export function formatDateMX(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat('es-MX', {
    timeZone: 'America/Mexico_City',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(d);
}

/** Siguiente consecutivo del año para expedientes con formato AAAA-INI-NNNN. */
export function nextPatientSeq(existingIds: string[], year: number): number {
  const re = new RegExp(`^${year}-[A-Z]{2,3}-(\\d{4})$`);
  let max = 0;
  for (const id of existingIds) {
    const m = re.exec(id);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return max + 1;
}

/** Escapa comodines de LIKE/ILIKE para buscar el texto literal. */
export function escapeLike(q: string): string {
  return q.replace(/[\\%_]/g, (c) => `\\${c}`);
}

/** Teléfono de 10 dígitos: 55/56/33/81 → "55 7907 6626"; otros → "222 453 6789". */
export function formatPhoneMX(raw: string): string {
  const d = raw.replace(/\D/g, '');
  if (d.length !== 10 || d !== raw.replace(/\s/g, '')) return raw;
  return /^(55|56|33|81)/.test(d)
    ? `${d.slice(0, 2)} ${d.slice(2, 6)} ${d.slice(6)}`
    : `${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}`;
}

/**
 * Un patrón ILIKE por palabra en el que vocales, n y ñ (con o sin acento) valen cualquier letra,
 * para que "Maria Nunez" encuentre "María Núñez" y "Laura Rios" encuentre "Laura Méndez Ríos".
 */
export function nameSearchPatterns(q: string): string[] {
  return q
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => `%${escapeLike(w).replace(/[aeiouáéíóúüàèìòùnñ]/g, '_')}%`);
}

/** Mismo nombre ignorando acentos, mayúsculas y espacios. */
export function sameName(a: string, b: string): boolean {
  const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim().replace(/\s+/g, ' ');
  return norm(a) === norm(b);
}
