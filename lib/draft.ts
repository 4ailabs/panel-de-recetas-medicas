import type {
  DocumentType,
  DoctorInfo,
  MedicationItem,
  PrescriptionData,
  PrescriptionWithIds,
  SOAPData,
  WellkittSupplement,
} from '../types';
import type { PatientSummary } from '../services/supabaseService';
import { emptyStudyOrder, parseStudyOrder, serializeStudyOrder, type StudyOrder } from './studies';

/** Lo que el doctor está escribiendo en la consulta actual. */
export interface Draft {
  documentType: DocumentType;
  medications: MedicationItem[];
  supplements: WellkittSupplement[];
  generalNotes: string;
  patientNote: string;
  nextAppointment: string;
  soapNote: SOAPData | null;
  studyOrder: StudyOrder;
  /** Texto libre histórico de estudios en recetas antiguas; se conserva al corregir. */
  studyRequests: string;
}

export const emptyDraft = (documentType: DocumentType = 'receta'): Draft => ({
  documentType,
  medications: [],
  supplements: [],
  generalNotes: '',
  patientNote: '',
  nextAppointment: '',
  soapNote: null,
  studyOrder: emptyStudyOrder(),
  studyRequests: '',
});

const newId = () => crypto.randomUUID();

/** "repeat": nueva consulta con el mismo tratamiento. "correct": edición completa del documento. */
export function draftFromDocument(p: PrescriptionWithIds, mode: 'repeat' | 'correct'): Draft {
  const type = p.documentType || 'receta';
  const isStudies = type === 'estudios';
  return {
    documentType: type,
    medications: p.medications.map((m) => ({ ...m, id: newId() })),
    supplements: p.supplements.map((s) => ({ ...s })),
    generalNotes: p.generalNotes || '',
    patientNote: mode === 'correct' ? p.patientNote || '' : '',
    nextAppointment: p.nextAppointment || '',
    soapNote: mode === 'correct' ? p.soapNote || null : null,
    studyOrder: isStudies ? parseStudyOrder(p.studyRequests || '') : emptyStudyOrder(),
    studyRequests: !isStudies && mode === 'correct' ? p.studyRequests || '' : '',
  };
}

export function toPrescriptionData(
  d: Draft,
  patient: PatientSummary,
  doctor: DoctorInfo,
  prescriptionId: string,
  dateTime: string,
): PrescriptionData {
  const isStudies = d.documentType === 'estudios';
  return {
    patient: { name: patient.name, age: patient.age, dob: patient.dob, patientId: patient.patientId },
    doctor,
    medications: isStudies ? [] : d.medications.filter((m) => m.name.trim()),
    supplements: isStudies ? [] : d.supplements.filter((s) => s.name.trim()),
    generalNotes: isStudies ? '' : d.generalNotes,
    patientNote: isStudies ? '' : d.patientNote,
    studyRequests: isStudies ? serializeStudyOrder(d.studyOrder) : d.studyRequests,
    nextAppointment: d.nextAppointment,
    soapNote: d.soapNote || undefined,
    dateTime,
    prescriptionId,
    documentType: d.documentType,
  };
}

/** Mensaje de lo que falta para poder guardar, o null si está listo. */
export function missingForSave(d: Draft): string | null {
  if (d.documentType === 'estudios') {
    return d.studyOrder.items.some((i) => i.name.trim()) ? null : 'Agrega al menos un estudio.';
  }
  if (d.documentType === 'receta') {
    const any = [...d.medications, ...d.supplements].some((i) => i.name.trim());
    return any ? null : 'Agrega al menos un medicamento o suplemento.';
  }
  return d.generalNotes.trim() ? null : 'Escribe el contenido del documento.';
}
