import { describe, it, expect } from 'vitest';
import { buildSheet } from './sheet';
import type { PrescriptionData } from '../types';

const base: PrescriptionData = {
  patient: { name: 'Laura Méndez Ríos', age: '47', dob: '1979-05-03', patientId: '2026-LMR-0142' },
  doctor: {
    name: 'Dr. Miguel Ojeda Rios', clinicName: 'Centrobioenergetica', clinicAddress: 'Acapulco 36 Int. 803, Col. Roma, Ciudad de México',
    contact: '5579076626', clinicEmail: 'webcentrobio@icloud.com', professionalID: '4098976', university: 'UABJO, ISNN', logo1Url: '', logo2Url: '', signatureImageUrl: '',
  },
  medications: [{ id: 'm1', name: 'Nux vomica 30 CH', dosage: '5 glóbulos', duration: '21 días', instructions: 'En ayunas, bajo la lengua' }],
  supplements: [{ id: 's1', name: 'Magnesio Plus', brand: 'Wellkitt', dosage: '2 cápsulas', duration: '30 días', instructions: 'Con la cena', category: 'x' }],
  generalNotes: 'Evitar lácteos.',
  nextAppointment: 'En 3 semanas',
  dateTime: '2026-12-09T20:00:00Z',
  prescriptionId: 'RX-2026-AB12CD',
  documentType: 'receta',
};

describe('buildSheet', () => {
  it('builds the header row with age in years, Mexico City date and folio', () => {
    const s = buildSheet(base);
    expect(s.fields).toEqual([
      { label: 'Paciente', value: 'Laura Méndez Ríos' },
      { label: 'Edad', value: '47 años' },
      { label: 'Fecha', value: '09/12/2026' },
      { label: 'Folio', value: 'RX-2026-AB12CD' },
    ]);
  });

  it('lists medications then supplements as one numbered treatment with dose phrases', () => {
    const s = buildSheet(base);
    expect(s.showRx).toBe(true);
    expect(s.items).toEqual([
      { name: 'Nux vomica 30 CH', tag: '', dose: '5 glóbulos durante 21 días, en ayunas, bajo la lengua.' },
      { name: 'Magnesio Plus', tag: '', dose: '2 cápsulas durante 30 días, con la cena.' },
    ]);
  });

  it('skips unnamed treatment rows', () => {
    const s = buildSheet({ ...base, medications: [{ id: 'x', name: '  ', dosage: '1', duration: '', instructions: '' }], supplements: [] });
    expect(s.items).toEqual([]);
  });

  it('puts general instructions, patient note and next appointment in the notes block', () => {
    const s = buildSheet({ ...base, patientNote: 'Tomar agua.' });
    expect(s.sections).toEqual([
      { heading: 'Indicaciones generales', text: 'Evitar lácteos.' },
      { heading: 'Nota para el paciente', text: 'Tomar agua.' },
      { heading: 'Próxima cita', text: 'En 3 semanas.' },
    ]);
  });

  it('titles notes and nutrition plans without the ℞ sign', () => {
    const nota = buildSheet({ ...base, documentType: 'nota', medications: [], supplements: [] });
    expect(nota.showRx).toBe(false);
    expect(nota.title).toBe('Nota médica');
    expect(nota.sections[0]).toEqual({ heading: '', text: 'Evitar lácteos.' });
    expect(buildSheet({ ...base, documentType: 'nutricion' }).title).toBe('Plan nutricional');
  });

  it('carries the study order for a study request', () => {
    const s = buildSheet(
      { ...base, documentType: 'estudios', prescriptionId: 'EST-2026-AB12CD' },
      { reason: 'Fatiga', items: [{ id: 'a', name: 'Vitamina D 25-OH', group: 'laboratorio', note: '' }], preparation: '' },
    );
    expect(s.title).toBe('Solicitud de estudios');
    expect(s.showRx).toBe(false);
    expect(s.study?.items).toHaveLength(1);
    expect(s.items).toEqual([]);
  });

  it('keeps historic free-text study requests on a receta', () => {
    const s = buildSheet({ ...base, studyRequests: 'BH, QS' });
    expect(s.sections).toContainEqual({ heading: 'Solicitud de estudios', text: 'BH, QS' });
  });

  it('formats the footer with address, grouped phone and email', () => {
    expect(buildSheet(base).footer).toEqual(['Acapulco 36 Int. 803, Col. Roma, Ciudad de México', 'Tel. 55 7907 6626', 'webcentrobio@icloud.com']);
  });
  it('omits the email when there is none', () => {
    expect(buildSheet({ ...base, doctor: { ...base.doctor, clinicEmail: '' } }).footer).toHaveLength(2);
  });

  it('leaves age empty instead of printing "años" alone', () => {
    expect(buildSheet({ ...base, patient: { ...base.patient, age: '' } }).fields[1]).toEqual({ label: 'Edad', value: '' });
  });
});

import { pdfFileName } from './sheet';

describe('pdfFileName', () => {
  it('names the file by type, patient and Mexico City date', () => {
    expect(pdfFileName('receta', 'Laura Méndez Ríos', '2026-12-09T20:00:00Z')).toBe('Receta-Laura_Mendez_Rios-09-12-2026.pdf');
    expect(pdfFileName('estudios', 'José Peña', '2026-12-10T03:00:00Z')).toBe('Solicitud_de_estudios-Jose_Pena-09-12-2026.pdf');
    expect(pdfFileName('nota', 'Ana', '2026-12-09T20:00:00Z')).toBe('Nota_medica-Ana-09-12-2026.pdf');
  });
  it('strips characters that are unsafe in file names', () => {
    expect(pdfFileName('nutricion', 'Ana / O\'Brien: "x"', '2026-12-09T20:00:00Z')).toBe('Plan_nutricional-Ana_OBrien_x-09-12-2026.pdf');
  });
  it('falls back to Paciente when the name is empty', () => {
    expect(pdfFileName('receta', '  ', '2026-12-09T20:00:00Z')).toBe('Receta-Paciente-09-12-2026.pdf');
  });
});

describe('buildSheet supplements', () => {
  it('never prints the supplement brand or origin on the document', () => {
    const s = buildSheet({ ...base, supplements: [{ ...base.supplements[0], brand: 'Soria Natural' }] } as any);
    expect(s.items.every((i) => i.tag === '')).toBe(true);
    expect(JSON.stringify(s)).not.toContain('Soria Natural');
  });
});
