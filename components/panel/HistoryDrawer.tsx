import React, { useEffect, useRef, useState } from 'react';
import { supabaseService, type PatientSummary } from '../../services/supabaseService';
import type { PrescriptionWithIds } from '../../types';
import { DOCUMENT_TYPE_LABELS } from '../../types';
import { formatDateMX } from '../../lib/clinical';
import { summarize } from './PatientCard';

interface Props {
  patient: PatientSummary;
  onClose: () => void;
  onRepeat: (p: PrescriptionWithIds) => void;
  onCorrect: (p: PrescriptionWithIds) => void;
  onDownload: (p: PrescriptionWithIds) => Promise<void>;
  onDeleted: () => void;
}

const HistoryDrawer: React.FC<Props> = ({ patient, onClose, onRepeat, onCorrect, onDownload, onDeleted }) => {
  const [items, setItems] = useState<PrescriptionWithIds[] | null>(null);
  const [error, setError] = useState('');
  const [confirming, setConfirming] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const closeBtn = useRef<HTMLButtonElement>(null);

  const load = async () => {
    setError('');
    try {
      setItems(await supabaseService.getPatientHistory(patient.patientId));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo cargar el historial.');
    }
  };

  useEffect(() => {
    load();
    closeBtn.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [patient.patientId]);

  const remove = async (p: PrescriptionWithIds) => {
    if (!p.id) return;
    setBusy(p.id);
    try {
      await supabaseService.deletePrescription(p.id);
      setConfirming(null);
      await load();
      onDeleted();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo eliminar el documento.');
    } finally {
      setBusy(null);
    }
  };

  const download = async (p: PrescriptionWithIds) => {
    setBusy(`pdf-${p.id}`);
    try {
      await onDownload(p);
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <div className="pc-drawer-backdrop" onClick={onClose} />
      <aside className="pc-drawer pc-app" role="dialog" aria-modal="true" aria-labelledby="pc-hist-title">
        <header>
          <h2 id="pc-hist-title">Historial de {patient.name}</h2>
          <button type="button" className="pc-btn pc-quiet" onClick={onClose} ref={closeBtn}>
            Cerrar
          </button>
        </header>
        <div className="pc-drawer-body">
          {error && (
            <div className="pc-alert" role="alert">
              <p>{error}</p>
            </div>
          )}
          {!items && !error && <p className="pc-hint">Cargando…</p>}
          {items && items.length === 0 && <p className="pc-hint">Este paciente no tiene documentos guardados.</p>}
          {items && items.length > 0 && (
            <ul className="pc-hist">
              {items.map((p) => (
                <li key={p.id}>
                  <div className="pc-hist-head">
                    <b>{DOCUMENT_TYPE_LABELS[p.documentType || 'receta']}</b>
                    <span>{formatDateMX(p.dateTime)}</span>
                    <small>{p.prescriptionId}</small>
                    {p.isCorrected && <span className="pc-tag pc-old">Sustituida por una corrección</span>}
                  </div>
                  <p>{summarize(p) || 'Sin contenido.'}</p>
                  <div className="pc-hist-actions">
                    <button type="button" className="pc-btn pc-link" onClick={() => download(p)} disabled={busy === `pdf-${p.id}`}>
                      {busy === `pdf-${p.id}` ? 'Preparando…' : 'Descargar PDF'}
                    </button>
                    <button type="button" className="pc-btn pc-link" onClick={() => onRepeat(p)}>
                      Repetir
                    </button>
                    {!p.isCorrected && (
                      <button type="button" className="pc-btn pc-link" onClick={() => onCorrect(p)}>
                        Corregir
                      </button>
                    )}
                    {confirming === p.id ? (
                      <span style={{ display: 'inline-flex', gap: 12, alignItems: 'baseline' }}>
                        <span className="pc-hint">¿Eliminar este documento para siempre?</span>
                        <button type="button" className="pc-btn pc-link pc-danger" onClick={() => remove(p)} disabled={busy === p.id}>
                          {busy === p.id ? 'Eliminando…' : 'Sí, eliminar'}
                        </button>
                        <button type="button" className="pc-btn pc-link" onClick={() => setConfirming(null)}>
                          No
                        </button>
                      </span>
                    ) : (
                      <button type="button" className="pc-btn pc-link pc-danger" onClick={() => setConfirming(p.id || null)}>
                        Eliminar
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </aside>
    </>
  );
};

export default HistoryDrawer;
