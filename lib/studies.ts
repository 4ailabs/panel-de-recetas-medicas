export type StudyGroup = 'laboratorio' | 'gabinete';

export interface StudyItem {
  id: string;
  name: string;
  group: StudyGroup;
  note: string;
}

export interface StudyOrder {
  reason: string;
  items: StudyItem[];
  preparation: string;
}

export const STUDY_GROUP_LABELS: Record<StudyGroup, string> = {
  laboratorio: 'Laboratorio',
  gabinete: 'Gabinete',
};

/** Atajos tomados de las solicitudes que el doctor ya ha hecho. */
export const QUICK_STUDIES: Record<StudyGroup, string[]> = {
  laboratorio: [
    'Biometría hemática completa',
    'Química sanguínea de 6 elementos',
    'Perfil de lípidos',
    'Hemoglobina glucosilada (HbA1c)',
    'Perfil tiroideo (TSH, T4 libre, T3 libre)',
    'Vitamina D 25-OH',
    'Perfil hormonal (FSH, LH, estradiol, progesterona)',
    'Pruebas de función hepática',
    'Urea y creatinina (BUN)',
  ],
  gabinete: [
    'Ultrasonido abdominal',
    'Ultrasonido renal',
    'Radiografía de tórax PA y lateral',
    'Tomografía de tórax con contraste',
  ],
};

export const emptyStudyOrder = (): StudyOrder => ({ reason: '', items: [], preparation: '' });

const newId = () => crypto.randomUUID();
const SEP = ' — ';
const GROUPS: StudyGroup[] = ['laboratorio', 'gabinete'];

export function serializeStudyOrder(o: StudyOrder): string {
  const lines: string[] = [];
  if (o.reason.trim()) lines.push(`Motivo: ${o.reason.trim()}`);
  for (const g of GROUPS) {
    const items = o.items.filter((i) => i.group === g && i.name.trim());
    if (!items.length) continue;
    lines.push(`${STUDY_GROUP_LABELS[g]}:`);
    for (const i of items) lines.push(`- ${i.name.trim()}${i.note.trim() ? SEP + i.note.trim() : ''}`);
  }
  if (o.preparation.trim()) lines.push(`Preparación: ${o.preparation.trim()}`);
  return lines.join('\n');
}

/** Lee el formato de serializeStudyOrder; cualquier otro texto queda como un estudio libre. */
export function parseStudyOrder(text: string): StudyOrder {
  const order = emptyStudyOrder();
  const src = (text || '').trim();
  if (!src) return order;

  const lines = src.split('\n');
  const structured = lines.every(
    (l) => /^(Motivo|Preparación): /.test(l) || /^(Laboratorio|Gabinete):$/.test(l) || /^- /.test(l),
  );
  if (!structured) {
    order.items.push({ id: newId(), name: src, group: 'laboratorio', note: '' });
    return order;
  }

  let group: StudyGroup = 'laboratorio';
  for (const l of lines) {
    if (l.startsWith('Motivo: ')) order.reason = l.slice(8);
    else if (l.startsWith('Preparación: ')) order.preparation = l.slice(13);
    else if (l === 'Laboratorio:') group = 'laboratorio';
    else if (l === 'Gabinete:') group = 'gabinete';
    else {
      const body = l.slice(2);
      const at = body.indexOf(SEP);
      order.items.push({
        id: newId(),
        name: at === -1 ? body : body.slice(0, at),
        group,
        note: at === -1 ? '' : body.slice(at + SEP.length),
      });
    }
  }
  return order;
}
