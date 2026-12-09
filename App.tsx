import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { DocumentType, PrescriptionWithIds } from './types';
import { DOCUMENT_TYPE_LABELS } from './types';
import { supabaseService, type PatientSummary } from './services/supabaseService';
import { isSupabaseConfigured } from './config/supabase';
import { loadDoctorInfo, saveDoctorSignature } from './constants/doctorInfo';
import { generateNativePdf } from './services/pdfNativeService';
import { newFolio } from './lib/clinical';
import { parseStudyOrder } from './lib/studies';
import { pdfFileName } from './lib/sheet';
import { draftFromDocument, emptyDraft, missingForSave, toPrescriptionData, type Draft } from './lib/draft';
import TopBar from './components/panel/TopBar';
import PatientCard from './components/panel/PatientCard';
import NewPatientDialog from './components/panel/NewPatientDialog';
import DocTypeTabs from './components/panel/DocTypeTabs';
import TreatmentTable from './components/panel/TreatmentTable';
import StudiesForm from './components/panel/StudiesForm';
import ExtrasRow from './components/panel/ExtrasRow';
import ActionBar from './components/panel/ActionBar';
import HistoryDrawer from './components/panel/HistoryDrawer';
import DocumentSheet from './components/sheet/DocumentSheet';

interface AppProps {
  onSignOut?: () => Promise<void>;
}

interface Notice {
  kind: 'ok' | 'error';
  text: string;
}

const hasContent = (d: Draft) =>
  [...d.medications, ...d.supplements].some((i) => i.name.trim()) ||
  Boolean(d.generalNotes.trim() || d.patientNote.trim() || d.studyOrder.items.length || d.studyOrder.reason.trim() || d.soapNote);

const TEXT_LABEL: Partial<Record<DocumentType, { title: string; hint: string }>> = {
  nota: { title: 'Nota médica', hint: 'Texto que se imprime en la nota' },
  nutricion: { title: 'Plan nutricional', hint: 'Texto que se imprime en el plan' },
};

const App: React.FC<AppProps> = ({ onSignOut }) => {
  const [doctor, setDoctor] = useState(loadDoctorInfo);
  const [patient, setPatient] = useState<PatientSummary | null>(null);
  const [last, setLast] = useState<PrescriptionWithIds | null>(null);
  const [loadingLast, setLoadingLast] = useState(false);
  const [draft, setDraft] = useState<Draft>(() => emptyDraft('receta'));
  const [draftKey, setDraftKey] = useState(0); // remonta los subformularios al cargar otro borrador
  const [folio, setFolio] = useState(() => newFolio('receta'));
  const [correcting, setCorrecting] = useState<PrescriptionWithIds | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [newPatientName, setNewPatientName] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);

  const now = new Date().toISOString();

  const loadDraft = useCallback((d: Draft) => {
    setDraft(d);
    setDraftKey((k) => k + 1);
    setFolio(newFolio(d.documentType));
  }, []);

  // Paciente cuya última consulta se pidió más recientemente; respuestas de otro paciente se ignoran.
  const lastFor = useRef<string | null>(null);
  const refreshLast = useCallback(async (p: PatientSummary) => {
    lastFor.current = p.id;
    setLoadingLast(true);
    try {
      const result = await supabaseService.getLastPrescription(p.patientId);
      if (lastFor.current === p.id) setLast(result);
    } catch {
      if (lastFor.current === p.id) setLast(null);
    } finally {
      if (lastFor.current === p.id) setLoadingLast(false);
    }
  }, []);

  const confirmDiscard = () =>
    !hasContent(draft) || window.confirm('Hay un documento sin guardar. ¿Descartarlo y continuar?');

  const choosePatient = (p: PatientSummary) => {
    // Lo escrito antes de elegir paciente se conserva; cambiar de un paciente a otro lo descarta.
    const switching = patient !== null && patient.id !== p.id;
    if (switching && !confirmDiscard()) return;
    setNotice(null);
    setPatient(p);
    setLast(null);
    if (switching) {
      setCorrecting(null);
      loadDraft(emptyDraft(draft.documentType));
    }
    refreshLast(p);
  };

  const changeType = (t: DocumentType) => {
    setDraft((d) => ({ ...d, documentType: t }));
    setFolio(newFolio(t));
  };

  const repeat = (p: PrescriptionWithIds) => {
    if (!confirmDiscard()) return;
    setCorrecting(null);
    setHistoryOpen(false);
    loadDraft(draftFromDocument(p, 'repeat'));
    setNotice({ kind: 'ok', text: `Se copió el tratamiento del ${new Date(p.dateTime).toLocaleDateString('es-MX')}. Revisa y guarda como documento nuevo.` });
  };

  const correct = (p: PrescriptionWithIds) => {
    if (!confirmDiscard()) return;
    setHistoryOpen(false);
    setCorrecting(p);
    loadDraft(draftFromDocument(p, 'correct'));
    setNotice(null);
  };

  const cancelCorrection = () => {
    setCorrecting(null);
    loadDraft(emptyDraft(draft.documentType));
  };

  const data = useMemo(
    () => (patient ? toPrescriptionData(draft, patient, doctor, folio, now) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [draft, patient, doctor, folio, now.slice(0, 10)],
  );
  // Sin paciente, la vista previa muestra la hoja vacía con los datos del médico.
  const previewData =
    data ||
    toPrescriptionData(draft, { id: '', patientId: '', name: '', age: '', dob: '', prescriptionCount: 0, lastVisit: null }, doctor, folio, now);

  const missing = missingForSave(draft);
  const blockedReason = !isSupabaseConfigured
    ? 'Falta la conexión con la base de datos.'
    : !patient
      ? 'Elige o crea un paciente para guardar.'
      : missing;

  const downloadPdf = async (d = data) => {
    if (!d) return;
    await generateNativePdf(d, pdfFileName(d.documentType || 'receta', d.patient.name, d.dateTime), d.documentType === 'estudios' ? draft.studyOrder : null);
  };

  const downloadOnly = async () => {
    try {
      await downloadPdf();
    } catch {
      setNotice({ kind: 'error', text: 'No se pudo generar el PDF. Intenta de nuevo.' });
    }
  };

  const save = async () => {
    if (!data || !patient || blockedReason) return;
    setSaving(true);
    setNotice(null);
    const toSave = { ...data, dateTime: new Date().toISOString() };
    const result = correcting?.id
      ? await supabaseService.savePrescriptionCorrection(toSave, correcting.id, patient.id)
      : await supabaseService.savePrescription(toSave, patient.id);
    setSaving(false);

    if (!result.ok) {
      // El formulario se conserva para reintentar, con folio nuevo: el anterior pudo quedar registrado.
      setFolio(newFolio(draft.documentType));
      setNotice({ kind: 'error', text: `${result.message} Lo que escribiste sigue aquí: puedes intentar de nuevo.` });
      return;
    }

    let pdfFailed = false;
    try {
      await downloadPdf(toSave);
    } catch {
      pdfFailed = true;
    }
    const label = DOCUMENT_TYPE_LABELS[toSave.documentType || 'receta'];
    const warning = result.warning ? ` ${result.warning}` : '';
    setNotice({
      kind: pdfFailed || warning ? 'error' : 'ok',
      text: pdfFailed
        ? `Se guardó con folio ${toSave.prescriptionId}, pero el PDF no se pudo generar. Descárgalo desde el historial.${warning}`
        : `${label}: se guardó con folio ${toSave.prescriptionId} y se descargó el PDF.${warning}`,
    });
    const updated = { ...patient, prescriptionCount: patient.prescriptionCount + 1 /* la corrección también es un documento */, lastVisit: toSave.dateTime };
    setPatient(updated);
    setCorrecting(null);
    loadDraft(emptyDraft(draft.documentType));
    refreshLast(updated);
  };

  const downloadFromHistory = async (p: PrescriptionWithIds) => {
    try {
      const d = { ...p, doctor: { ...p.doctor, ...doctor } };
      await generateNativePdf(
        d,
        pdfFileName(d.documentType || 'receta', d.patient.name, d.dateTime),
        d.documentType === 'estudios' ? parseStudyOrder(d.studyRequests || '') : null,
      );
    } catch {
      setNotice({ kind: 'error', text: 'No se pudo generar el PDF. Intenta de nuevo.' });
    }
  };

  const onSignature = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/') || file.size > 1_500_000) {
      setNotice({ kind: 'error', text: 'La firma debe ser una imagen de menos de 1.5 MB.' });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const url = String(reader.result);
      saveDoctorSignature(url);
      setDoctor((d) => ({ ...d, signatureImageUrl: url }));
    };
    reader.readAsDataURL(file);
  };

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (hasContent(draft)) e.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [draft]);

  const itemCount = [...draft.medications, ...draft.supplements].filter((i) => i.name.trim()).length;
  const typeLabel = DOCUMENT_TYPE_LABELS[draft.documentType];
  const status = patient ? (
    <>
      <strong>
        {correcting ? `Corrección de ${typeLabel.toLowerCase()}` : typeLabel} para {patient.name}
      </strong>
      {draft.documentType === 'receta' && `, ${itemCount} ${itemCount === 1 ? 'indicación' : 'indicaciones'}`}
      {draft.documentType === 'estudios' && `, ${draft.studyOrder.items.length} estudios`}
    </>
  ) : null;
  const textLabel = TEXT_LABEL[draft.documentType];

  return (
    <div className="pc-app">
      <TopBar
        onSelectPatient={choosePatient}
        onNewPatient={(name) => setNewPatientName(name || '')}
        onSignOut={onSignOut ? () => void onSignOut() : undefined}
      />

      <main className="pc-main">
        <section aria-label="Consulta">
          {!isSupabaseConfigured && (
            <div className="pc-alert" role="alert">
              <p>Falta la conexión con la base de datos (VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY). No se puede buscar ni guardar.</p>
            </div>
          )}
          {notice && (
            <div className={notice.kind === 'ok' ? 'pc-alert pc-ok' : 'pc-alert'} role={notice.kind === 'error' ? 'alert' : 'status'}>
              <p>{notice.text}</p>
              <button type="button" className="pc-x" aria-label="Cerrar aviso" onClick={() => setNotice(null)}>
                ×
              </button>
            </div>
          )}

          <PatientCard
            key={patient?.id || 'none'}
            patient={patient}
            last={correcting ? null : last}
            loadingLast={loadingLast}
            onOpenHistory={() => setHistoryOpen(true)}
            onRepeat={repeat}
            onNewPatient={() => setNewPatientName('')}
            onEditDetails={async ({ age, dob }) => {
              if (!patient) return;
              await supabaseService.updatePatientDetails(patient.id, { age, dob });
              // Con fecha de nacimiento, la edad se calcula al día de hoy.
              const fresh = (await supabaseService.findPatients(patient.patientId)).find((p) => p.id === patient.id);
              setPatient(fresh ? { ...fresh } : { ...patient, age, dob });
            }}
          />

          {correcting && (
            <div className="pc-editing" role="status">
              <p>
                Corrigiendo el documento {correcting.prescriptionId} del {new Date(correcting.dateTime).toLocaleDateString('es-MX')}. Al guardar, se crea una versión
                nueva y la original queda marcada como sustituida.
              </p>
              <button type="button" className="pc-btn pc-link" onClick={cancelCorrection}>
                Cancelar corrección
              </button>
            </div>
          )}

          <DocTypeTabs value={draft.documentType} onChange={changeType} disabled={Boolean(correcting)} />

          <div key={draftKey}>
            {draft.documentType === 'estudios' ? (
              <StudiesForm value={draft.studyOrder} onChange={(studyOrder) => setDraft((d) => ({ ...d, studyOrder }))} />
            ) : (
              <>
                {draft.documentType === 'receta' ? (
                  <>
                    <div className="pc-section-head">
                      <h2 id="pc-tt">Tratamiento</h2>
                      <span className="pc-hint">{itemCount === 1 ? '1 indicación' : `${itemCount} indicaciones`}</span>
                    </div>
                    <TreatmentTable
                      medications={draft.medications}
                      supplements={draft.supplements}
                      onMedications={(medications) => setDraft((d) => ({ ...d, medications }))}
                      onSupplements={(supplements) => setDraft((d) => ({ ...d, supplements }))}
                    />
                  </>
                ) : null}

                <div className="pc-section-head">
                  <h2>
                    <label htmlFor="pc-ind">{textLabel ? textLabel.title : 'Indicaciones generales'}</label>
                  </h2>
                  <span className="pc-hint">{textLabel ? textLabel.hint : 'Se imprimen al pie del tratamiento'}</span>
                </div>
                <textarea
                  id="pc-ind"
                  className="pc-f"
                  style={textLabel ? { minHeight: 220 } : undefined}
                  value={draft.generalNotes}
                  onChange={(e) => setDraft((d) => ({ ...d, generalNotes: e.target.value }))}
                />

                {draft.documentType !== 'receta' && (draft.medications.length > 0 || draft.supplements.length > 0) && (
                  <>
                    <div className="pc-section-head">
                      <h2 id="pc-tt">Tratamiento</h2>
                      <span className="pc-hint">Opcional en este documento</span>
                    </div>
                    <TreatmentTable
                      medications={draft.medications}
                      supplements={draft.supplements}
                      onMedications={(medications) => setDraft((d) => ({ ...d, medications }))}
                      onSupplements={(supplements) => setDraft((d) => ({ ...d, supplements }))}
                    />
                  </>
                )}

                <ExtrasRow
                  soapNote={draft.soapNote}
                  onSoapNote={(soapNote) => setDraft((d) => ({ ...d, soapNote }))}
                  patientNote={draft.patientNote}
                  onPatientNote={(patientNote) => setDraft((d) => ({ ...d, patientNote }))}
                  nextAppointment={draft.nextAppointment}
                  onNextAppointment={(nextAppointment) => setDraft((d) => ({ ...d, nextAppointment }))}
                />
              </>
            )}
          </div>
        </section>

        <aside className="pc-sheet-wrap" aria-label="Vista previa del documento">
          <div className="pc-sheet-label">
            <strong>Vista de impresión</strong>
            <span>
              Carta, 21.6 × 27.9 cm ·{' '}
              <label className="pc-btn pc-link" style={{ display: 'inline', cursor: 'pointer' }}>
                {doctor.signatureImageUrl ? 'Cambiar firma' : 'Agregar firma'}
                <input type="file" accept="image/*" className="pc-sr" onChange={onSignature} />
              </label>
            </span>
          </div>
          <DocumentSheet data={previewData} studyOrder={draft.studyOrder} />
        </aside>
      </main>

      <ActionBar
        status={status}
        canDownload={Boolean(patient) && !missing}
        canSave={!blockedReason}
        saving={saving}
        saveLabel={correcting ? 'Guardar corrección y descargar PDF' : 'Guardar y descargar PDF'}
        blockedReason={patient ? null : blockedReason}
        onDownload={downloadOnly}
        onSave={save}
      />

      <NewPatientDialog
        open={newPatientName !== null}
        initialName={newPatientName || ''}
        onClose={() => setNewPatientName(null)}
        onCreated={(p) => {
          const isNew = p.prescriptionCount === 0 && !p.lastVisit;
          setNewPatientName(null);
          choosePatient(p);
          if (isNew) setNotice({ kind: 'ok', text: `Expediente ${p.patientId} creado para ${p.name}.` });
        }}
      />

      {historyOpen && patient && (
        <HistoryDrawer
          patient={patient}
          onClose={() => setHistoryOpen(false)}
          onRepeat={repeat}
          onCorrect={correct}
          onDownload={downloadFromHistory}
          onDeleted={() => {
            setPatient((p) => (p ? { ...p, prescriptionCount: Math.max(0, p.prescriptionCount - 1) } : p));
            refreshLast(patient);
          }}
        />
      )}
    </div>
  );
};

export default App;
