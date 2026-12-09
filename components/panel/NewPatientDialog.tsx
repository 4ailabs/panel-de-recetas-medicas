import React, { useEffect, useRef, useState } from 'react';
import { supabaseService, type PatientSummary } from '../../services/supabaseService';
import { sameName } from '../../lib/clinical';

interface Props {
  open: boolean;
  initialName: string;
  onClose: () => void;
  onCreated: (p: PatientSummary) => void;
}

function ageFromDob(dob: string): string {
  if (!dob) return '';
  const b = new Date(`${dob}T12:00:00`);
  const now = new Date();
  let a = now.getFullYear() - b.getFullYear();
  const m = now.getMonth() - b.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < b.getDate())) a--;
  return a >= 0 && a < 130 ? String(a) : '';
}

const NewPatientDialog: React.FC<Props> = ({ open, initialName, onClose, onCreated }) => {
  const ref = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState('');
  const [dob, setDob] = useState('');
  const [age, setAge] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [twins, setTwins] = useState<PatientSummary[]>([]);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      setName(initialName);
      setDob('');
      setAge('');
      setError('');
      setTwins([]);
      d.showModal();
    } else if (!open && d.open) {
      d.close();
    }
  }, [open, initialName]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Escribe el nombre completo del paciente.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      if (!twins.length) {
        // Antes de abrir otro expediente, avisar si ya hay un paciente con ese nombre.
        const same = (await supabaseService.findPatients(name)).filter((p) => sameName(p.name, name));
        if (same.length) {
          setTwins(same);
          return;
        }
      }
      const p = await supabaseService.createPatient({ name, dob, age });
      onCreated(p);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo crear el expediente.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <dialog ref={ref} className="pc-dialog" onClose={onClose} aria-labelledby="np-title">
      <form onSubmit={submit} noValidate>
        <h2 id="np-title">Nuevo paciente</h2>
        <label>
          Nombre completo
          <input className="pc-f" value={name} onChange={(e) => { setName(e.target.value); setTwins([]); }} autoFocus autoComplete="off" />
        </label>
        <div className="pc-row">
          <label>
            Fecha de nacimiento
            <input
              className="pc-f"
              type="date"
              value={dob}
              max={new Date().toISOString().slice(0, 10)}
              onChange={(e) => {
                setDob(e.target.value);
                const a = ageFromDob(e.target.value);
                if (a) setAge(a);
              }}
            />
          </label>
          <label>
            Edad
            <input className="pc-f" inputMode="numeric" value={age} onChange={(e) => setAge(e.target.value.replace(/\D/g, '').slice(0, 3))} />
          </label>
        </div>
        <p className="pc-hint" style={{ margin: 0 }}>Se le asigna un expediente nuevo. Si el paciente ya existe, búscalo en lugar de crearlo.</p>
        {twins.length > 0 && (
          <div className="pc-editing" role="alert" style={{ marginTop: 0, flexDirection: 'column', alignItems: 'stretch' }}>
            <p>Ya existe {twins.length === 1 ? 'un paciente' : `${twins.length} pacientes`} con este nombre. Si es la misma persona, abre su expediente.</p>
            {twins.map((t) => (
              <button key={t.id} type="button" className="pc-btn pc-link" style={{ justifyContent: 'flex-start' }} onClick={() => onCreated(t)}>
                Abrir {t.patientId}
                {t.age ? `, ${t.age} años` : ''}
                {t.dob ? `, nacimiento ${t.dob.split('-').reverse().join('/')}` : ''}
              </button>
            ))}
          </div>
        )}
        {error && <p className="pc-err" role="alert">{error}</p>}
        <div className="pc-actions">
          <button type="button" className="pc-btn pc-quiet" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className="pc-btn pc-primary" disabled={busy}>
            {busy ? 'Creando…' : twins.length ? 'Es otra persona: crear expediente' : 'Crear expediente'}
          </button>
        </div>
      </form>
    </dialog>
  );
};

export default NewPatientDialog;
