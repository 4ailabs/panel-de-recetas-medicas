import React, { useState } from 'react';
import type { PatientSummary } from '../../services/supabaseService';
import type { PrescriptionWithIds } from '../../types';
import { DOCUMENT_TYPE_LABELS } from '../../types';
import { formatDateMX } from '../../lib/clinical';

interface Props {
  patient: PatientSummary | null;
  last: PrescriptionWithIds | null;
  loadingLast: boolean;
  onOpenHistory: () => void;
  onRepeat: (p: PrescriptionWithIds) => void;
  onNewPatient: () => void;
  onEditDetails: (d: { age: string; dob: string }) => Promise<void>;
}

const longDate = (iso: string) =>
  new Intl.DateTimeFormat('es-MX', { timeZone: 'America/Mexico_City', day: 'numeric', month: 'short', year: 'numeric' })
    .format(new Date(iso))
    .replace('.', '');

export function summarize(p: PrescriptionWithIds): string {
  const names = [...p.medications, ...p.supplements].map((i) => i.name).filter(Boolean);
  if (names.length) {
    const shown = names.slice(0, 3).join(', ');
    return names.length > 3 ? `${shown} y ${names.length - 3} más.` : `${shown}.`;
  }
  const text = (p.generalNotes || p.studyRequests || '').replace(/\s+/g, ' ').trim();
  return text.length > 90 ? `${text.slice(0, 90)}…` : text;
}

const PatientCard: React.FC<Props> = ({ patient, last, loadingLast, onOpenHistory, onRepeat, onNewPatient, onEditDetails }) => {
  const [editing, setEditing] = useState(false);
  const [age, setAge] = useState('');
  const [dob, setDob] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!patient) {
    return (
      <div className="pc-placeholder">
        <h1>Empieza por el paciente</h1>
        <p>Búscalo arriba por nombre o expediente. Si es su primera consulta, crea su expediente.</p>
        <button type="button" className="pc-btn" onClick={onNewPatient}>
          Nuevo paciente
        </button>
      </div>
    );
  }

  const count = patient.prescriptionCount;
  return (
    <div className="pc-patient">
      <div className="pc-patient-id">
        <div>
          <h1>{patient.name}</h1>
          <dl className="pc-facts">
            {patient.age && (
              <div>
                <dt>Edad</dt>
                <dd>{patient.age} años</dd>
              </div>
            )}
            {patient.dob && (
              <div>
                <dt>Nacimiento</dt>
                <dd>{formatDateMX(`${patient.dob}T12:00:00`)}</dd>
              </div>
            )}
            <div>
              <dt>Expediente</dt>
              <dd>{patient.patientId}</dd>
            </div>
          </dl>
          {!editing ? (
            <button
              type="button"
              className="pc-btn pc-link"
              style={{ fontSize: 13.5 }}
              onClick={() => {
                setAge(patient.age);
                setDob(patient.dob);
                setError('');
                setEditing(true);
              }}
            >
              Corregir edad o nacimiento
            </button>
          ) : (
            <form
              style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'flex-end', marginTop: 10 }}
              onSubmit={async (e) => {
                e.preventDefault();
                setBusy(true);
                setError('');
                try {
                  await onEditDetails({ age, dob });
                  setEditing(false);
                } catch (err) {
                  setError(err instanceof Error ? err.message : 'No se pudieron guardar los datos.');
                } finally {
                  setBusy(false);
                }
              }}
            >
              <label style={{ display: 'flex', flexDirection: 'column', fontSize: 13, color: 'var(--pc-ink-3)' }}>
                Nacimiento
                <input className="pc-f" type="date" value={dob} max={new Date().toISOString().slice(0, 10)} onChange={(e) => setDob(e.target.value)} />
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', fontSize: 13, color: 'var(--pc-ink-3)', width: 80 }}>
                Edad
                <input className="pc-f" inputMode="numeric" value={age} onChange={(e) => setAge(e.target.value.replace(/\D/g, '').slice(0, 3))} />
              </label>
              <button type="submit" className="pc-btn pc-primary" disabled={busy}>
                {busy ? 'Guardando…' : 'Guardar'}
              </button>
              <button type="button" className="pc-btn pc-quiet" onClick={() => setEditing(false)}>
                Cancelar
              </button>
              {error && <p className="pc-err" role="alert" style={{ flexBasis: '100%', margin: 0, color: 'var(--pc-danger)' }}>{error}</p>}
            </form>
          )}
        </div>
        <button type="button" className="pc-btn" onClick={onOpenHistory} disabled={count === 0}>
          {count === 0 ? 'Sin consultas previas' : `Historial, ${count} ${count === 1 ? 'consulta' : 'consultas'}`}
        </button>
      </div>
      {(last || loadingLast) && (
        <div className="pc-last">
          {loadingLast ? (
            <p>Cargando la última consulta…</p>
          ) : (
            last && (
              <>
                <p>
                  <strong>
                    Última consulta, {longDate(last.dateTime)}
                    {last.documentType && last.documentType !== 'receta' ? ` (${DOCUMENT_TYPE_LABELS[last.documentType].toLowerCase()})` : ''}.
                  </strong>{' '}
                  {summarize(last)}
                </p>
                <button type="button" className="pc-btn pc-link" onClick={() => onRepeat(last)}>
                  {last.documentType === 'estudios' ? 'Repetir esta solicitud' : 'Repetir esta receta'}
                </button>
              </>
            )
          )}
        </div>
      )}
    </div>
  );
};

export default PatientCard;
