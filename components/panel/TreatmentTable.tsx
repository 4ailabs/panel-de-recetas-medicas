import React, { useState } from 'react';
import type { MedicationItem, WellkittSupplement } from '../../types';
import SupplementPicker from './SupplementPicker';

interface Props {
  medications: MedicationItem[];
  supplements: WellkittSupplement[];
  onMedications: (m: MedicationItem[]) => void;
  onSupplements: (s: WellkittSupplement[]) => void;
}

type Row = { kind: 'med'; item: MedicationItem } | { kind: 'sup'; item: WellkittSupplement };
type Field = 'name' | 'dosage' | 'duration' | 'instructions';

const TreatmentTable: React.FC<Props> = ({ medications, supplements, onMedications, onSupplements }) => {
  const [picking, setPicking] = useState(false);
  const [focusId, setFocusId] = useState<string | null>(null);

  const rows: Row[] = [
    ...medications.map((item) => ({ kind: 'med' as const, item })),
    ...supplements.map((item) => ({ kind: 'sup' as const, item })),
  ];

  const update = (row: Row, field: Field, value: string) => {
    if (row.kind === 'med') onMedications(medications.map((m) => (m.id === row.item.id ? { ...m, [field]: value } : m)));
    else onSupplements(supplements.map((s) => (s.id === row.item.id ? { ...s, [field]: value } : s)));
  };
  const remove = (row: Row) => {
    if (row.kind === 'med') onMedications(medications.filter((m) => m.id !== row.item.id));
    else onSupplements(supplements.filter((s) => s.id !== row.item.id));
  };
  const addMedication = () => {
    const id = crypto.randomUUID();
    onMedications([...medications, { id, name: '', dosage: '', duration: '', instructions: '' }]);
    setFocusId(id);
  };

  return (
    <div className="pc-rx-list" role="group" aria-labelledby="pc-tt">
      <div className="pc-cols" aria-hidden="true">
        <span />
        <span>Medicamento o remedio</span>
        <span>Dosis</span>
        <span>Duración</span>
        <span>Indicaciones</span>
        <span />
      </div>
      {rows.length === 0 && <p className="pc-empty-list">Todavía no hay tratamiento.</p>}
      {rows.map((row, i) => {
        const n = i + 1;
        const label = row.item.name || `renglón ${n}`;
        return (
          <div className="pc-item" key={`${row.kind}-${row.item.id}`}>
            <div className="pc-num">{n}</div>
            <div className="pc-name">
              <input
                className="pc-f"
                value={row.item.name}
                placeholder="Nombre del medicamento o remedio"
                aria-label={`Medicamento ${n}`}
                onChange={(e) => update(row, 'name', e.target.value)}
                readOnly={row.kind === 'sup'}
                ref={(el) => {
                  if (el && focusId === row.item.id) {
                    el.focus();
                    setFocusId(null);
                  }
                }}
              />
              <span className={row.kind === 'sup' ? 'pc-kind pc-wk' : 'pc-kind'}>
                {row.kind === 'sup' ? (row.item as WellkittSupplement).brand || 'Wellkitt' : 'Medicamento o remedio'}
              </span>
            </div>
            <label className="pc-field pc-dosage">
              <span className="pc-lbl">Dosis</span>
              <input className="pc-f" value={row.item.dosage} placeholder="5 glóbulos" aria-label={`Dosis de ${label}`} onChange={(e) => update(row, 'dosage', e.target.value)} />
            </label>
            <label className="pc-field pc-duration">
              <span className="pc-lbl">Duración</span>
              <input className="pc-f" value={row.item.duration} placeholder="21 días" aria-label={`Duración de ${label}`} onChange={(e) => update(row, 'duration', e.target.value)} />
            </label>
            <label className="pc-field pc-wide">
              <span className="pc-lbl">Indicaciones</span>
              <input className="pc-f" value={row.item.instructions} placeholder="Opcional" aria-label={`Indicaciones de ${label}`} onChange={(e) => update(row, 'instructions', e.target.value)} />
            </label>
            <button type="button" className="pc-x" aria-label={`Quitar ${label}`} onClick={() => remove(row)}>
              ×
            </button>
          </div>
        );
      })}
      <div className="pc-add">
        <button type="button" className="pc-btn pc-link" onClick={addMedication}>
          + Medicamento o remedio
        </button>
        <button type="button" className="pc-btn pc-link" onClick={() => setPicking((p) => !p)} aria-expanded={picking}>
          + Suplemento Wellkitt
        </button>
      </div>
      {picking && (
        <SupplementPicker
          chosenIds={supplements.map((s) => s.id)}
          onClose={() => setPicking(false)}
          onPick={(p) =>
            onSupplements([
              ...supplements,
              { id: p.id, name: p.name, brand: p.brand, category: p.category, presentation: p.presentation || '', dosage: '', duration: '', instructions: '' },
            ])
          }
        />
      )}
    </div>
  );
};

export default TreatmentTable;
