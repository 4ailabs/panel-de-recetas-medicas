import { supabase } from '../config/supabase';
import type {
  PrescriptionData,
  MedicationItem,
  WellkittSupplement,
  DoctorInfo,
  PrescriptionWithIds,
  SOAPData,
} from '../types';
import { buildPatientId, docTypeFromFolio, escapeLike, nameSearchPatterns, nextPatientSeq } from '../lib/clinical';

const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export type { SOAPData, PrescriptionWithIds };

export interface PatientSummary {
  id: string; // UUID en la base
  patientId: string; // expediente
  name: string;
  age: string;
  dob: string; // AAAA-MM-DD
  prescriptionCount: number;
  lastVisit: string | null; // ISO
}

export type SaveResult =
  | { ok: true; prescriptionDbId: string; warning?: string }
  | { ok: false; message: string };

const PG_UNIQUE_VIOLATION = '23505';

function ageFrom(dob: string | null, storedAge: number | null): string {
  if (dob) {
    const b = new Date(`${dob}T12:00:00`);
    const now = new Date();
    let a = now.getFullYear() - b.getFullYear();
    const m = now.getMonth() - b.getMonth();
    if (m < 0 || (m === 0 && now.getDate() < b.getDate())) a--;
    if (a >= 0 && a < 130) return String(a);
  }
  return storedAge != null ? String(storedAge) : '';
}

function toSummary(row: any): PatientSummary {
  const rx: { prescription_date: string }[] = row.prescriptions || [];
  const last = rx.reduce<string | null>(
    (acc, r) => (!acc || r.prescription_date > acc ? r.prescription_date : acc),
    null,
  );
  return {
    id: row.id,
    patientId: row.patient_id,
    name: row.name,
    age: ageFrom(row.date_of_birth, row.age),
    dob: row.date_of_birth || '',
    prescriptionCount: rx.length,
    lastVisit: last,
  };
}

const PATIENT_SELECT = 'id, patient_id, name, age, date_of_birth, prescriptions ( prescription_date )';

export class SupabaseService {
  // ===== PACIENTES =====

  /** Busca por nombre o por expediente (texto literal, sin comodines). */
  async findPatients(query: string): Promise<PatientSummary[]> {
    const q = query.trim();
    if (q.length < 2) return [];
    // Nombre: un filtro por palabra, sin importar acentos ni el orden de los apellidos.
    let byNameQuery = supabase.from('patients').select(PATIENT_SELECT);
    for (const p of nameSearchPatterns(q)) byNameQuery = byNameQuery.ilike('name', p);
    const [byName, byId] = await Promise.all([
      byNameQuery.limit(60),
      supabase.from('patients').select(PATIENT_SELECT).ilike('patient_id', `%${escapeLike(q)}%`).limit(20),
    ]);
    if (byName.error) throw new Error('No se pudo buscar pacientes. Revisa tu conexión.');
    if (byId.error) throw new Error('No se pudo buscar pacientes. Revisa tu conexión.');

    // Los patrones aceptan cualquier vocal; aquí se deja solo lo que coincide sin acentos.
    const words = fold(q).split(/\s+/).filter(Boolean);
    const nameRows = (byName.data || []).filter((r: any) => words.every((w) => fold(r.name).includes(w)));
    const seen = new Map<string, PatientSummary>();
    for (const row of [...nameRows, ...(byId.data || [])]) {
      if (!seen.has(row.id)) seen.set(row.id, toSummary(row));
    }
    return [...seen.values()]
      .sort((a, b) => (b.lastVisit || '').localeCompare(a.lastVisit || ''))
      .slice(0, 20);
  }

  /** Crea un paciente con expediente nuevo AAAA-INI-NNNN. Nunca reemplaza a otro. */
  async createPatient(p: { name: string; age: string; dob: string }): Promise<PatientSummary> {
    const name = p.name.trim().replace(/\s+/g, ' ');
    if (!name) throw new Error('Escribe el nombre del paciente.');
    const year = new Date().getFullYear();

    const { data: existing, error: listError } = await supabase
      .from('patients')
      .select('patient_id')
      .like('patient_id', `${year}-%`);
    if (listError) throw new Error('No se pudo crear el expediente. Revisa tu conexión.');

    let seq = nextPatientSeq((existing || []).map((r) => r.patient_id), year);
    for (let attempt = 0; attempt < 3; attempt++, seq++) {
      const { data, error } = await supabase
        .from('patients')
        .insert({
          patient_id: buildPatientId(name, year, seq),
          name,
          age: p.age ? parseInt(p.age, 10) : null,
          date_of_birth: p.dob || null,
        })
        .select(PATIENT_SELECT)
        .single();
      if (!error && data) return toSummary(data);
      if (error?.code !== PG_UNIQUE_VIOLATION) break;
    }
    throw new Error('No se pudo crear el expediente. Intenta de nuevo.');
  }

  /** Actualiza edad y nacimiento de un paciente ya elegido (nunca el nombre ni el expediente). */
  async updatePatientDetails(patientDbId: string, p: { age: string; dob: string }): Promise<void> {
    const { error } = await supabase
      .from('patients')
      .update({ age: p.age ? parseInt(p.age, 10) : null, date_of_birth: p.dob || null })
      .eq('id', patientDbId);
    if (error) throw new Error('No se pudieron actualizar los datos del paciente.');
  }

  // ===== DOCTOR =====

  private async saveDoctor(doctor: DoctorInfo): Promise<string> {
    const { data, error } = await supabase
      .from('doctors')
      .upsert(
        {
          professional_id: doctor.professionalID,
          name: doctor.name,
          university: doctor.university,
          clinic_name: doctor.clinicName,
          clinic_address: doctor.clinicAddress,
          contact: doctor.contact,
          clinic_email: doctor.clinicEmail,
          logo1_url: doctor.logo1Url,
          logo2_url: doctor.logo2Url,
          // La firma se queda en este equipo; no se guarda en la base.
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'professional_id' },
      )
      .select('id')
      .single();
    if (error || !data) throw new Error('No se pudieron guardar los datos del médico.');
    return data.id;
  }

  // ===== DOCUMENTOS =====

  /** Guarda el documento completo. Si algo falla a medias, borra lo creado y avisa. */
  async savePrescription(data: PrescriptionData, patientDbId: string): Promise<SaveResult> {
    let prescriptionDbId: string | null = null;
    try {
      const doctorId = await this.saveDoctor(data.doctor);

      const { data: rx, error: rxError } = await supabase
        .from('prescriptions')
        .insert({
          prescription_id: data.prescriptionId,
          patient_id: patientDbId,
          doctor_id: doctorId,
          prescription_date: data.dateTime,
          next_appointment: data.nextAppointment || null,
          general_notes: data.generalNotes || null,
          patient_note: data.patientNote || null,
          study_requests: data.studyRequests || null,
        })
        .select('id')
        .single();
      if (rxError?.code === PG_UNIQUE_VIOLATION) {
        throw new Error(`Ya existe un documento con el folio ${data.prescriptionId}; revisa el historial antes de volver a guardar.`);
      }
      if (rxError || !rx) throw new Error('No se pudo guardar el documento.');
      prescriptionDbId = rx.id;

      if (data.medications.length) {
        const { error } = await supabase.from('prescription_medications').insert(
          data.medications.map((m, i) => ({
            prescription_id: rx.id,
            medication_name: m.name,
            dosage: m.dosage,
            duration: m.duration,
            instructions: m.instructions,
            item_number: i + 1,
          })),
        );
        if (error) throw new Error('No se pudieron guardar los medicamentos.');
      }

      if (data.supplements.length) {
        const { error } = await supabase.from('prescription_supplements').insert(
          data.supplements.map((s, i) => ({
            prescription_id: rx.id,
            supplement_id: s.id,
            supplement_name: s.name,
            supplement_brand: s.brand,
            supplement_category: s.category,
            dosage: s.dosage,
            duration: s.duration,
            instructions: s.instructions,
            item_number: data.medications.length + i + 1,
          })),
        );
        if (error) throw new Error('No se pudieron guardar los suplementos.');
      }

      if (data.soapNote && hasSoapContent(data.soapNote)) {
        const { error } = await supabase.from('soap_notes').insert({
          prescription_id: rx.id,
          subjective: data.soapNote.subjective,
          objective: data.soapNote.objective,
          assessment: data.soapNote.assessment,
          plan: data.soapNote.plan,
        });
        if (error) throw new Error('No se pudo guardar la nota SOAP.');
      }

      return { ok: true, prescriptionDbId: rx.id };
    } catch (e) {
      const message = e instanceof Error ? e.message : 'No se pudo guardar el documento.';
      if (prescriptionDbId) {
        // Sin transacciones en el cliente: deshacer el documento a medias (los hijos caen en cascada).
        const { error } = await supabase.from('prescriptions').delete().eq('id', prescriptionDbId);
        if (error) {
          return {
            ok: false,
            message: `${message} El documento ${data.prescriptionId} quedó guardado a medias; revísalo en el historial.`,
          };
        }
      }
      return { ok: false, message };
    }
  }

  /** Guarda una corrección: primero la nueva versión; solo si se guardó, marca la original. */
  async savePrescriptionCorrection(
    data: PrescriptionData,
    originalPrescriptionDbId: string,
    patientDbId: string,
  ): Promise<SaveResult> {
    const saved = await this.savePrescription(data, patientDbId);
    if (!saved.ok) return saved;

    const [link, mark] = await Promise.all([
      supabase
        .from('prescriptions')
        .update({ original_prescription_id: originalPrescriptionDbId, correction_reason: 'Corrección de datos médicos' })
        .eq('id', saved.prescriptionDbId),
      supabase
        .from('prescriptions')
        .update({ is_corrected: true, corrected_at: new Date().toISOString() })
        .eq('id', originalPrescriptionDbId),
    ]);
    if (link.error || mark.error) {
      // La versión nueva ya existe: no se debe volver a guardar.
      return { ...saved, warning: 'La corrección se guardó, pero no se pudo marcar el documento original como sustituido. Revísalo en el historial.' };
    }
    return saved;
  }

  async getPatientHistory(patientId: string): Promise<PrescriptionWithIds[]> {
    const { data, error } = await supabase
      .from('prescriptions')
      .select(
        `*, patients!inner(*), doctors(*), prescription_medications(*), prescription_supplements(*), soap_notes(*)`,
      )
      .eq('patients.patient_id', patientId)
      .order('prescription_date', { ascending: false });
    if (error) throw new Error('No se pudo cargar el historial.');
    return (data || []).map((row) => this.transformPrescriptionData(row));
  }

  /** Último documento vigente (no sustituido por una corrección) del paciente. */
  async getLastPrescription(patientId: string): Promise<PrescriptionWithIds | null> {
    const history = await this.getPatientHistory(patientId);
    return history.find((p) => !p.isCorrected) || null;
  }

  async deletePrescription(prescriptionDbId: string): Promise<void> {
    // medicamentos, suplementos y notas SOAP se borran en cascada
    const { error } = await supabase.from('prescriptions').delete().eq('id', prescriptionDbId);
    if (error) throw new Error('No se pudo eliminar el documento.');
  }

  async deletePatient(patientDbId: string): Promise<void> {
    const { error: rxError } = await supabase.from('prescriptions').delete().eq('patient_id', patientDbId);
    if (rxError) throw new Error('No se pudieron eliminar los documentos del paciente.');
    const { error } = await supabase.from('patients').delete().eq('id', patientDbId);
    if (error) throw new Error('No se pudo eliminar el paciente.');
  }

  private transformPrescriptionData(data: any): PrescriptionWithIds {
    const byItem = (a: any, b: any) => (a.item_number ?? 0) - (b.item_number ?? 0);
    const medications: MedicationItem[] = (data.prescription_medications || []).sort(byItem).map((m: any) => ({
      id: m.id,
      name: m.medication_name,
      dosage: m.dosage || '',
      duration: m.duration || '',
      instructions: m.instructions || '',
    }));
    const supplements: WellkittSupplement[] = (data.prescription_supplements || []).sort(byItem).map((s: any) => ({
      id: s.supplement_id || s.id,
      name: s.supplement_name,
      brand: s.supplement_brand || '',
      dosage: s.dosage || '',
      duration: s.duration || '',
      instructions: s.instructions || '',
      category: s.supplement_category || '',
      presentation: '',
    }));
    const soap = Array.isArray(data.soap_notes) ? data.soap_notes[0] : data.soap_notes;
    const doctor = data.doctors || {};

    return {
      id: data.id,
      prescriptionId: data.prescription_id,
      dateTime: data.prescription_date,
      documentType: docTypeFromFolio(data.prescription_id),
      isCorrected: Boolean(data.is_corrected),
      patient: {
        name: data.patients.name,
        age: ageFrom(data.patients.date_of_birth, data.patients.age),
        dob: data.patients.date_of_birth || '',
        patientId: data.patients.patient_id,
      },
      doctor: {
        name: doctor.name || '',
        professionalID: doctor.professional_id || '',
        university: doctor.university || '',
        clinicName: doctor.clinic_name || '',
        clinicAddress: doctor.clinic_address || '',
        contact: doctor.contact || '',
        clinicEmail: doctor.clinic_email || '',
        logo1Url: doctor.logo1_url || '',
        logo2Url: doctor.logo2_url || '',
        signatureImageUrl: '',
      },
      medications,
      supplements,
      generalNotes: data.general_notes || '',
      patientNote: data.patient_note || '',
      studyRequests: data.study_requests || '',
      nextAppointment: data.next_appointment || '',
      patientDbId: data.patients.id,
      doctorDbId: doctor.id,
      soapNote: soap
        ? {
            subjective: soap.subjective || {},
            objective: soap.objective || {},
            assessment: soap.assessment || {},
            plan: soap.plan || {},
          }
        : undefined,
    };
  }
}

function hasSoapContent(s: SOAPData): boolean {
  return [s.subjective, s.objective, s.assessment, s.plan].some((part) =>
    Object.values(part || {}).some((v) => typeof v === 'string' && v.trim() !== ''),
  );
}

export const supabaseService = new SupabaseService();
