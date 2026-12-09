import { jsPDF } from 'jspdf';
import type { PrescriptionData } from '../types';
import type { StudyGroup, StudyOrder } from '../lib/studies';
import { STUDY_GROUP_LABELS } from '../lib/studies';
import { buildSheet, type SheetModel } from '../lib/sheet';

/*
 * PDF tamaño carta con las mismas medidas que la vista previa (styles/panel.css, 1 mm = 1 mm).
 * Texto vectorial con Source Serif 4 incrustada; si no carga, Times.
 */

const W = 215.9;
const H = 279.4;
const MT = 16;
const MX = 18;
const MB = 12;
const COL = 26;
const X0 = MX;
const XC = MX + COL + 1; // inicio del cuerpo (columna 2 + 1 mm)
const RIGHT = W - MX;
const BODY_W = RIGHT - XC;
const PT = 72 / 25.4; // mm → pt

const C = {
  ink: '#1E2725',
  head: '#33403D',
  soft: '#4F5D5A',
  label: '#5F6D6A',
  dose: '#38443F',
  rule: '#CBD3CE',
};

type Style = 'normal' | 'bold' | 'italic';

interface Ctx {
  pdf: jsPDF;
  serif: string;
  s: SheetModel;
  logo: { data: string; w: number; h: number } | null;
  signature: { data: string; w: number; h: number } | null;
  rx: { data: string; w: number; h: number } | null;
  y: number;
  limit: number;
  bodyTop: number;
}

// ───────── recursos ─────────

const FONT_FILES: [Style, string][] = [
  ['normal', 'SourceSerif4-Regular.ttf'],
  ['bold', 'SourceSerif4-Semibold.ttf'],
  ['italic', 'SourceSerif4-It.ttf'],
];

function toBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin);
}

async function embedSerif(pdf: jsPDF): Promise<string> {
  try {
    const files = await Promise.all(
      FONT_FILES.map(async ([style, file]) => {
        const r = await fetch(`/fonts/${file}`);
        if (!r.ok) throw new Error(file);
        return [style, file, toBase64(await r.arrayBuffer())] as const;
      }),
    );
    for (const [style, file, data] of files) {
      pdf.addFileToVFS(file, data);
      pdf.addFont(file, 'SourceSerif', style);
    }
    return 'SourceSerif';
  } catch {
    return 'times';
  }
}

async function loadImage(url: string, timeout = 6000): Promise<{ data: string; w: number; h: number } | null> {
  if (!url) return null;
  try {
    let data = url;
    if (!url.startsWith('data:')) {
      const controller = new AbortController();
      const t = setTimeout(() => controller.abort(), timeout);
      const r = await fetch(url, { signal: controller.signal });
      clearTimeout(t);
      if (!r.ok) return null;
      const blob = await r.blob();
      data = await new Promise<string>((resolve, reject) => {
        const fr = new FileReader();
        fr.onloadend = () => resolve(fr.result as string);
        fr.onerror = () => reject(new Error('lectura'));
        fr.readAsDataURL(blob);
      });
    }
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error('imagen'));
      i.src = data;
    });
    // Se normaliza a PNG para que jsPDF acepte cualquier formato de origen (webp, etc.).
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const g = canvas.getContext('2d');
    if (!g) return null;
    g.drawImage(img, 0, 0);
    return { data: canvas.toDataURL('image/png'), w: img.naturalWidth, h: img.naturalHeight };
  } catch {
    return null;
  }
}

/** El signo ℞ no existe en Source Serif 4: se dibuja con la fuente del navegador, como en la vista previa. */
function renderRx(): { data: string; w: number; h: number } | null {
  try {
    const px = 240;
    const canvas = document.createElement('canvas');
    canvas.width = px;
    canvas.height = px;
    const g = canvas.getContext('2d');
    if (!g) return null;
    g.font = `400 ${px * 0.8}px 'Source Serif 4', Georgia, serif`;
    g.fillStyle = '#8A9693';
    g.textBaseline = 'top';
    g.fillText('℞', 0, px * 0.05);
    const width = Math.ceil(g.measureText('℞').width);
    const out = document.createElement('canvas');
    out.width = width;
    out.height = px;
    out.getContext('2d')!.drawImage(canvas, 0, 0);
    return { data: out.toDataURL('image/png'), w: width, h: px };
  } catch {
    return null;
  }
}

// ───────── primitivas ─────────

function font(ctx: Ctx, family: 'serif' | 'sans', style: Style, sizeMm: number, color: string) {
  const fam = family === 'serif' ? ctx.serif : 'helvetica';
  const st = fam === 'helvetica' && style === 'italic' ? 'oblique' : style;
  ctx.pdf.setFont(fam, st);
  ctx.pdf.setFontSize(sizeMm * PT);
  ctx.pdf.setTextColor(color);
}

/** Texto con interlineado CSS: y es el borde superior de la caja de línea. */
function line(ctx: Ctx, text: string, x: number, y: number, sizeMm: number, lh: number, align: 'left' | 'right' | 'center' = 'left') {
  ctx.pdf.text(text, x, y + (sizeMm * lh - sizeMm) / 2 + sizeMm * 0.08, { baseline: 'top', align });
}

function wrap(ctx: Ctx, text: string, width: number): string[] {
  return text
    .split('\n')
    .flatMap((p) => (p.trim() ? (ctx.pdf.splitTextToSize(p, width) as string[]) : ['']));
}

function rule(ctx: Ctx, x1: number, y: number, x2: number, width: number, color: string) {
  ctx.pdf.setDrawColor(color);
  ctx.pdf.setLineWidth(width);
  ctx.pdf.line(x1, y, x2, y);
}

function fit(ctx: Ctx, text: string, width: number): string {
  if (ctx.pdf.getTextWidth(text) <= width) return text;
  let t = text;
  while (t.length > 1 && ctx.pdf.getTextWidth(`${t}…`) > width) t = t.slice(0, -1);
  return `${t}…`;
}

// ───────── partes fijas de cada hoja ─────────

const FOOT_LINE = H - MB - (3 + 2.9 * 1.45);
const SIG_LINE = FOOT_LINE - 6 - 3 * 1.42 - 3.6 * 1.42 - 1.6;
const SIG_IMG_MAX = 18;
const BODY_LIMIT = SIG_LINE - SIG_IMG_MAX - 5; // se reserva el lugar de la firma en todas las hojas

function drawHeader(ctx: Ctx): number {
  const { pdf, s } = ctx;
  const nameH = 5.6 * 1.2;
  const credH = s.credentials.length * 3.3 * 1.45;
  const docH = nameH + 1.2 + credH;
  const logoW = 20;
  const logoH = ctx.logo ? (logoW * ctx.logo.h) / ctx.logo.w : 0;
  const rowH = Math.max(docH, logoH);

  if (ctx.logo) pdf.addImage(ctx.logo.data, 'PNG', X0, MT + (rowH - logoH) / 2, logoW, logoH);

  let y = MT + (rowH - docH) / 2;
  font(ctx, 'serif', 'normal', 5.6, C.head);
  line(ctx, s.doctorName, XC, y, 5.6, 1.2);
  y += nameH + 1.2;
  font(ctx, 'serif', 'normal', 3.3, C.soft);
  for (const c of s.credentials) {
    line(ctx, c, XC, y, 3.3, 1.45);
    y += 3.3 * 1.45;
  }

  const ruleY = MT + rowH + 6;
  rule(ctx, X0, ruleY, RIGHT, 0.35, C.head);

  // Paciente / Edad / Fecha / Folio — mismas proporciones que la vista previa
  const fr = [2, 0.7, 1, 1.45];
  const gap = 4;
  const unit = (RIGHT - (MX + COL) - gap * 3) / fr.reduce((a, b) => a + b, 0);
  let x = MX + COL;
  const y0 = ruleY + 4;
  let valueLines = 1;
  s.fields.forEach((f, i) => {
    const w = fr[i] * unit;
    font(ctx, 'sans', 'normal', 2.7, C.label);
    line(ctx, f.label, x, y0, 2.7, 1.2);
    font(ctx, 'serif', 'normal', 3.8, C.ink);
    // El nombre del paciente va completo (hasta dos líneas); los demás datos caben en una.
    const lines = i === 0 ? wrap(ctx, f.value, w) : [f.value];
    const shown = lines.length > 2 ? [lines[0], fit(ctx, lines.slice(1).join(' '), w)] : lines;
    shown.forEach((l, j) => line(ctx, i === 0 ? l : fit(ctx, l, w), x, y0 + 2.7 * 1.2 + 0.4 + j * 3.8 * 1.42, 3.8, 1.42));
    valueLines = Math.max(valueLines, shown.length);
    x += w + gap;
  });
  const bottom = y0 + 2.7 * 1.2 + 0.4 + valueLines * 3.8 * 1.42 + 3.6;
  rule(ctx, MX + COL, bottom, RIGHT, 0.2, C.rule);
  return bottom;
}

function drawFooter(ctx: Ctx, page: number, total: number) {
  rule(ctx, X0, FOOT_LINE, RIGHT, 0.2, C.rule);
  font(ctx, 'sans', 'normal', 2.9, C.soft);
  const y = FOOT_LINE + 3;
  const [address, phone] = ctx.s.footer;
  if (address) line(ctx, address, X0, y, 2.9, 1.45);
  if (phone) line(ctx, phone, RIGHT, y, 2.9, 1.45, 'right');
  if (total > 1) line(ctx, `Hoja ${page} de ${total}`, W / 2 + 22, y, 2.9, 1.45, 'center');
}

function drawSignature(ctx: Ctx) {
  const cx = RIGHT - 36;
  if (ctx.signature) {
    let h = SIG_IMG_MAX;
    let w = (h * ctx.signature.w) / ctx.signature.h;
    if (w > 72) {
      w = 72;
      h = (w * ctx.signature.h) / ctx.signature.w;
    }
    ctx.pdf.addImage(ctx.signature.data, 'PNG', cx - w / 2, SIG_LINE - 1 - h, w, h);
  }
  rule(ctx, RIGHT - 72, SIG_LINE, RIGHT, 0.25, C.head);
  font(ctx, 'serif', 'normal', 3.6, C.head);
  line(ctx, ctx.s.doctorName, cx, SIG_LINE + 1.6, 3.6, 1.42, 'center');
  if (ctx.s.credentials[1]) {
    font(ctx, 'serif', 'normal', 3, C.label);
    line(ctx, ctx.s.credentials[1], cx, SIG_LINE + 1.6 + 3.6 * 1.42, 3, 1.42, 'center');
  }
}

// ───────── flujo del cuerpo con paginación ─────────

function newPage(ctx: Ctx) {
  ctx.pdf.addPage('letter', 'portrait');
  ctx.bodyTop = drawHeader(ctx);
  ctx.y = ctx.bodyTop + 7;
}

/** Garantiza h mm libres; si no caben, pasa a una hoja nueva. */
function ensure(ctx: Ctx, h: number) {
  if (ctx.y + h > ctx.limit) newPage(ctx);
}

function paragraph(ctx: Ctx, text: string, x: number, width: number, sizeMm: number, style: Style, color: string) {
  const lh = sizeMm * 1.42;
  font(ctx, 'serif', style, sizeMm, color);
  for (const l of wrap(ctx, text, width)) {
    ensure(ctx, lh);
    font(ctx, 'serif', style, sizeMm, color); // la hoja nueva cambia la fuente activa
    line(ctx, l, x, ctx.y, sizeMm, 1.42);
    ctx.y += lh;
  }
}

function drawTreatment(ctx: Ctx) {
  const { s } = ctx;
  if (s.title) {
    font(ctx, 'serif', 'normal', 5.2, C.head);
    line(ctx, s.title, XC, ctx.y, 5.2, 1.42);
    ctx.y += 5.2 * 1.42 + 4;
  }

  s.items.forEach((it, i) => {
    font(ctx, 'serif', 'bold', 4.2, C.ink);
    const nameLines = wrap(ctx, it.name, BODY_W - (it.tag ? 20 : 0));
    font(ctx, 'serif', 'normal', 3.9, C.dose);
    const doseLines = it.dose ? wrap(ctx, it.dose, BODY_W) : [];
    const h = nameLines.length * 4.2 * 1.42 + doseLines.length * 3.9 * 1.42;
    ensure(ctx, Math.min(h, 4.2 * 1.42 + 3.9 * 1.42)); // nombre y primera línea de dosis juntos

    font(ctx, 'serif', 'normal', 3.9, C.label);
    line(ctx, `${i + 1}.`, XC - 2, ctx.y + 0.3, 3.9, 1.42, 'right');
    nameLines.forEach((l, j) => {
      font(ctx, 'serif', 'bold', 4.2, C.ink);
      line(ctx, l, XC, ctx.y, 4.2, 1.42);
      if (j === nameLines.length - 1 && it.tag) {
        const tx = XC + ctx.pdf.getTextWidth(l) + 1.6;
        font(ctx, 'serif', 'normal', 3.2, C.label);
        line(ctx, it.tag, tx, ctx.y + 0.9, 3.2, 1.42);
      }
      ctx.y += 4.2 * 1.42;
    });
    for (const l of doseLines) {
      ensure(ctx, 3.9 * 1.42);
      font(ctx, 'serif', 'normal', 3.9, C.dose);
      line(ctx, l, XC, ctx.y, 3.9, 1.42);
      ctx.y += 3.9 * 1.42;
    }
    ctx.y += 4.6;
  });

  if (s.showRx && s.items.length === 0) {
    font(ctx, 'serif', 'italic', 3.9, '#8A9693');
    line(ctx, 'Sin tratamiento.', XC, ctx.y, 3.9, 1.42);
    ctx.y += 3.9 * 1.42 + 4;
  }

  if (s.sections.length) {
    const indW = Math.min(150, BODY_W);
    if (s.items.length) {
      ctx.y += 7 - 4.6;
      ensure(ctx, 4 + 3.6 * 1.42 + 3.9 * 1.42);
      rule(ctx, XC, ctx.y, XC + indW, 0.2, C.rule);
      ctx.y += 4;
    }
    s.sections.forEach((sec, i) => {
      if (i > 0) ctx.y += sec.heading ? 4 : 2.4;
      if (sec.heading) {
        ensure(ctx, 3.6 * 1.42 + 1 + 3.9 * 1.42);
        font(ctx, 'serif', 'bold', 3.6, C.ink);
        line(ctx, sec.heading, XC, ctx.y, 3.6, 1.42);
        ctx.y += 3.6 * 1.42 + 1;
      }
      paragraph(ctx, sec.text, XC, indW, 3.9, 'normal', C.ink);
    });
  }
}

const GROUPS: StudyGroup[] = ['laboratorio', 'gabinete'];

function drawStudies(ctx: Ctx) {
  const study = ctx.s.study!;
  ctx.y = ctx.bodyTop + 6;
  font(ctx, 'serif', 'normal', 5.2, C.head);
  line(ctx, ctx.s.title, XC, ctx.y, 5.2, 1.42);
  ctx.y += 5.2 * 1.42 + 4;

  const label = (text: string) => {
    font(ctx, 'serif', 'bold', 3.4, C.head);
    line(ctx, text, X0, ctx.y + 0.3, 3.4, 1.42);
  };
  const sep = () => {
    ensure(ctx, 10);
    rule(ctx, X0, ctx.y, RIGHT, 0.2, C.rule);
    ctx.y += 4;
  };

  if (study.reason.trim()) {
    ensure(ctx, 3.9 * 1.42);
    label('Motivo');
    paragraph(ctx, study.reason.trim(), XC, BODY_W, 3.9, 'normal', C.ink);
    ctx.y += 5.5;
    sep();
  }

  for (const g of GROUPS) {
    const items = study.items.filter((i) => i.group === g && i.name.trim());
    if (!items.length) continue;
    ensure(ctx, 3.9 * 1.42 * 2);
    label(STUDY_GROUP_LABELS[g]);
    items.forEach((it, i) => {
      if (i > 0) ctx.y += 2.6;
      ensure(ctx, 3.9 * 1.42 * (it.note.trim() ? 2 : 1));
      paragraph(ctx, it.name.trim(), XC, BODY_W, 3.9, 'bold', C.ink);
      if (it.note.trim()) paragraph(ctx, it.note.trim(), XC, BODY_W, 3.9, 'italic', C.soft);
    });
    ctx.y += 2.6 + 5.5;
  }

  if (study.preparation.trim()) {
    sep();
    ensure(ctx, 3.9 * 1.42);
    label('Preparación');
    paragraph(ctx, study.preparation.trim(), XC, BODY_W, 3.9, 'normal', C.ink);
  }
}

// ───────── entrada ─────────

export async function generateNativePdf(
  data: PrescriptionData,
  fileName: string,
  studyOrder?: StudyOrder | null,
): Promise<void> {
  const s = buildSheet(data, studyOrder);
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'letter', compress: true });
  pdf.setProperties({ title: `${s.title || 'Receta'} — ${data.patient.name}`, author: s.doctorName, creator: 'Centrobioenergetica' });

  const [serif, logo, signature] = await Promise.all([embedSerif(pdf), loadImage(s.logo), loadImage(s.signature)]);
  const ctx: Ctx = { pdf, serif, s, logo, signature, rx: s.showRx ? renderRx() : null, y: 0, limit: BODY_LIMIT, bodyTop: 0 };

  ctx.bodyTop = drawHeader(ctx);
  if (s.study) {
    drawStudies(ctx);
  } else {
    if (ctx.rx) {
      const h = 6.5 * 1.15;
      pdf.addImage(ctx.rx.data, 'PNG', X0 + 0.5, ctx.bodyTop + 5.6 - 0.6, (h * ctx.rx.w) / ctx.rx.h, h);
    }
    ctx.y = ctx.bodyTop + 7;
    drawTreatment(ctx);
  }

  const total = pdf.getNumberOfPages();
  for (let p = 1; p <= total; p++) {
    pdf.setPage(p);
    drawFooter(ctx, p, total);
  }
  pdf.setPage(total);
  drawSignature(ctx);

  pdf.save(fileName);
}
