import { describe, it, expect } from 'vitest';
import { emptyDraft, draftFromDocument, toPrescriptionData, missingForSave } from './draft';
import type { PrescriptionWithIds, DoctorInfo } from '../types';
import type { PatientSummary } from '../services/supabaseService';

const doctor = { name: 'Dr. X', professionalID: '1' } as DoctorInfo;
const patient: PatientSummary = { id: 'uuid-1', patientId: '2026-LMR-0142', name: 'Laura Méndez Ríos', age: '47', dob: '1979-05-03', prescriptionCount: 2, lastVisit: null };

const prev: PrescriptionWithIds = {
  id: 'db-9',
  prescriptionId: 'RX-2026-OLD111',
  dateTime: '2026-10-14T18:00:00Z',
  documentType: 'receta',
  patient: { name: 'Laura Méndez Ríos', age: '47', dob: '1979-05-03', patientId: '2026-LMR-0142' },
  doctor,
  medications: [{ id: 'm1', name: 'Nux vomica 30 CH', dosage: '5 glóbulos', duration: '21 días', instructions: 'En ayunas' }],
  supplements: [{ id: 'WK-12', name: 'Magnesio Plus', brand: 'Wellkitt', dosage: '2 cápsulas', duration: '30 días', instructions: '', category: 'Minerales' }],
  generalNotes: 'Evitar lácteos.',
  patientNote: 'Tomar agua.',
  studyRequests: 'BH, QS',
  nextAppointment: 'En 3 semanas',
  soapNote: { subjective: { chief_complaint: 'Fatiga' }, objective: {}, assessment: {}, plan: {} },
};

describe('draftFromDocument (repeat)', () => {
  const d = draftFromDocument(prev, 'repeat');
  it('copies treatment, general instructions and next appointment', () => {
    expect(d.documentType).toBe('receta');
    expect(d.medications.map((m) => m.name)).toEqual(['Nux vomica 30 CH']);
    expect(d.supplements.map((s) => s.name)).toEqual(['Magnesio Plus']);
    expect(d.generalNotes).toBe('Evitar lácteos.');
    expect(d.nextAppointment).toBe('En 3 semanas');
  });
  it('gives medication rows fresh ids and keeps the catalog id of supplements', () => {
    expect(d.medications[0].id).not.toBe('m1');
    expect(d.supplements[0].id).toBe('WK-12');
  });
  it('does not copy the SOAP note, the patient note or historic study text', () => {
    expect(d.soapNote).toBeNull();
    expect(d.patientNote).toBe('');
    expect(d.studyRequests).toBe('');
  });
});

describe('draftFromDocument (correct)', () => {
  it('keeps everything, including SOAP and historic study text', () => {
    const d = draftFromDocument(prev, 'correct');
    expect(d.soapNote?.subjective.chief_complaint).toBe('Fatiga');
    expect(d.patientNote).toBe('Tomar agua.');
    expect(d.studyRequests).toBe('BH, QS');
  });
  it('parses a study request back into an editable order', () => {
    const d = draftFromDocument(
      { ...prev, documentType: 'estudios', prescriptionId: 'EST-2026-AAAAAA', studyRequests: 'Laboratorio:\n- Vitamina D 25-OH' },
      'correct',
    );
    expect(d.studyOrder.items.map((i) => i.name)).toEqual(['Vitamina D 25-OH']);
  });
});

describe('toPrescriptionData', () => {
  it('fills patient, folio and date, and serializes the study order', () => {
    const draft = { ...emptyDraft('estudios'), studyOrder: { reason: 'Fatiga', items: [{ id: 'a', name: 'BH', group: 'laboratorio' as const, note: '' }], preparation: '' } };
    const data = toPrescriptionData(draft, patient, doctor, 'EST-2026-ZZZZZZ', '2026-12-09T20:00:00Z');
    expect(data.patient).toEqual({ name: 'Laura Méndez Ríos', age: '47', dob: '1979-05-03', patientId: '2026-LMR-0142' });
    expect(data.prescriptionId).toBe('EST-2026-ZZZZZZ');
    expect(data.studyRequests).toBe('Motivo: Fatiga\nLaboratorio:\n- BH');
    expect(data.medications).toEqual([]);
    expect(data.documentType).toBe('estudios');
  });
  it('drops treatment rows without a name', () => {
    const draft = { ...emptyDraft('receta'), medications: [{ id: 'x', name: ' ', dosage: '1', duration: '', instructions: '' }] };
    expect(toPrescriptionData(draft, patient, doctor, 'RX-2026-ZZZZZZ', '2026-12-09T20:00:00Z').medications).toEqual([]);
  });
});

describe('missingForSave', () => {
  it('asks for a treatment on an empty receta', () => {
    expect(missingForSave(emptyDraft('receta'))).toBe('Agrega al menos un medicamento o suplemento.');
  });
  it('asks for at least one study', () => {
    expect(missingForSave(emptyDraft('estudios'))).toBe('Agrega al menos un estudio.');
  });
  it('asks for text in notes and nutrition plans', () => {
    expect(missingForSave(emptyDraft('nota'))).toBe('Escribe el contenido del documento.');
  });
  it('accepts a receta with one named item', () => {
    const d = { ...emptyDraft('receta'), medications: [{ id: 'x', name: 'Árnica', dosage: '', duration: '', instructions: '' }] };
    expect(missingForSave(d)).toBeNull();
  });
});
