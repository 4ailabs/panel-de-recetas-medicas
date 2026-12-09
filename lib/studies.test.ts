import { describe, it, expect } from 'vitest';
import { serializeStudyOrder, parseStudyOrder, QUICK_STUDIES, type StudyOrder } from './studies';

const order: StudyOrder = {
  reason: 'Fatiga persistente. Descartar hipotiroidismo y anemia ferropénica.',
  items: [
    { id: 'a', name: 'Biometría hemática completa', group: 'laboratorio', note: 'Antecedente de anemia por sangrado menstrual prolongado.' },
    { id: 'b', name: 'Vitamina D 25-OH', group: 'laboratorio', note: '' },
    { id: 'c', name: 'Ultrasonido abdominal', group: 'gabinete', note: 'Dolor posprandial en hipocondrio derecho.' },
  ],
  preparation: 'Ayuno de 8 horas. Llevar estudios previos.',
};

const strip = (o: StudyOrder) => ({ ...o, items: o.items.map(({ id: _id, ...rest }) => rest) });

describe('serializeStudyOrder', () => {
  it('writes the stable readable format', () => {
    expect(serializeStudyOrder(order)).toBe(
      [
        'Motivo: Fatiga persistente. Descartar hipotiroidismo y anemia ferropénica.',
        'Laboratorio:',
        '- Biometría hemática completa — Antecedente de anemia por sangrado menstrual prolongado.',
        '- Vitamina D 25-OH',
        'Gabinete:',
        '- Ultrasonido abdominal — Dolor posprandial en hipocondrio derecho.',
        'Preparación: Ayuno de 8 horas. Llevar estudios previos.',
      ].join('\n'),
    );
  });
  it('omits empty sections', () => {
    expect(serializeStudyOrder({ reason: '', items: [{ id: 'x', name: 'Rx de tórax', group: 'gabinete', note: '' }], preparation: '' }))
      .toBe('Gabinete:\n- Rx de tórax');
  });
});

describe('parseStudyOrder', () => {
  it('round-trips a serialized order', () => {
    expect(strip(parseStudyOrder(serializeStudyOrder(order)))).toEqual(strip(order));
  });
  it('gives every parsed item a unique id', () => {
    const ids = parseStudyOrder(serializeStudyOrder(order)).items.map((i) => i.id);
    expect(new Set(ids).size).toBe(3);
  });
  it('keeps historic free text as a single laboratory item', () => {
    const parsed = parseStudyOrder('Biometria hematica completa, urea');
    expect(strip(parsed)).toEqual({
      reason: '',
      items: [{ name: 'Biometria hematica completa, urea', group: 'laboratorio', note: '' }],
      preparation: '',
    });
  });
  it('returns an empty order for empty text', () => {
    expect(parseStudyOrder('')).toEqual({ reason: '', items: [], preparation: '' });
  });
});

describe('QUICK_STUDIES', () => {
  it('offers laboratory and imaging shortcuts without an invented chemistry breakdown', () => {
    expect(QUICK_STUDIES.laboratorio).toContain('Química sanguínea de 6 elementos');
    expect(QUICK_STUDIES.gabinete).toContain('Ultrasonido abdominal');
    expect(QUICK_STUDIES.laboratorio.join(' ')).not.toMatch(/ácido úrico/i);
  });
});
