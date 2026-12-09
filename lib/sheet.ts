import type { DocumentType, PrescriptionData } from '../types';
import type { StudyOrder } from './studies';
import { dosePhrase, formatDateMX, formatPhoneMX } from './clinical';

/** Contenido de la hoja, igual para la vista previa y el PDF. */
export interface SheetModel {
  type: DocumentType;
  title: string; // vacío en la receta (la marca es el ℞)
  showRx: boolean;
  fields: { label: string; value: string }[];
  items: { name: string; tag: string; dose: string }[];
  sections: { heading: string; text: string }[];
  study: StudyOrder | null;
  doctorName: string;
  credentials: string[];
  signature: string;
  logo: string;
  footer: string[];
}

const TITLES: Record<DocumentType, string> = {
  receta: '',
  nota: 'Nota médica',
  nutricion: 'Plan nutricional',
  estudios: 'Solicitud de estudios',
};

const sentence = (s: string) => {
  const t = s.trim();
  return t && !/[.!?…]$/.test(t) ? `${t}.` : t;
};

export function buildSheet(data: PrescriptionData, studyOrder?: StudyOrder | null): SheetModel {
  const type: DocumentType = data.documentType || 'receta';
  const { patient, doctor } = data;

  const items =
    type === 'estudios'
      ? []
      : [
          ...data.medications.map((m) => ({ name: m.name.trim(), tag: '', dose: dosePhrase(m) })),
          ...data.supplements.map((s) => ({ name: s.name.trim(), tag: s.brand || '', dose: dosePhrase(s) })),
        ].filter((i) => i.name);

  const sections: { heading: string; text: string }[] = [];
  if (type !== 'estudios') {
    if (data.generalNotes.trim()) {
      sections.push({ heading: type === 'receta' ? 'Indicaciones generales' : '', text: data.generalNotes.trim() });
    }
    if (data.patientNote?.trim()) sections.push({ heading: 'Nota para el paciente', text: data.patientNote.trim() });
    if (data.studyRequests?.trim()) sections.push({ heading: 'Solicitud de estudios', text: data.studyRequests.trim() });
    if (data.nextAppointment?.trim()) sections.push({ heading: 'Próxima cita', text: sentence(data.nextAppointment) });
  }

  const age = patient.age.trim();
  const phone = doctor.contact.trim();

  return {
    type,
    title: TITLES[type],
    showRx: type === 'receta',
    fields: [
      { label: 'Paciente', value: patient.name.trim() },
      { label: 'Edad', value: age ? `${age} años` : '' },
      { label: 'Fecha', value: formatDateMX(data.dateTime) },
      { label: 'Folio', value: data.prescriptionId },
    ],
    items,
    sections,
    study: type === 'estudios' ? studyOrder || { reason: '', items: [], preparation: '' } : null,
    doctorName: doctor.name,
    credentials: [doctor.university, doctor.professionalID ? `Cédula profesional ${doctor.professionalID}` : ''].filter(Boolean),
    signature: doctor.signatureImageUrl || '',
    logo: doctor.logo1Url || '',
    footer: [doctor.clinicAddress.trim(), phone ? `Tel. ${formatPhoneMX(phone)}` : '', (doctor.clinicEmail || '').trim()].filter(Boolean),
  };
}

const FILE_LABELS: Record<DocumentType, string> = {
  receta: 'Receta',
  nota: 'Nota medica',
  nutricion: 'Plan nutricional',
  estudios: 'Solicitud de estudios',
};

const fileSafe = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['’]/g, '')
    .replace(/[^A-Za-z0-9 ]+/g, ' ')
    .trim()
    .replace(/\s+/g, '_');

/** Receta-Laura_Mendez_Rios-09-12-2026.pdf */
export function pdfFileName(type: DocumentType, patientName: string, iso: string): string {
  const date = formatDateMX(iso).replace(/\//g, '-');
  return `${fileSafe(FILE_LABELS[type])}-${fileSafe(patientName) || 'Paciente'}-${date}.pdf`;
}
