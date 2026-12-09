import React, { useState } from 'react';
import { QUICK_STUDIES, STUDY_GROUP_LABELS, type StudyGroup, type StudyOrder } from '../../lib/studies';

interface Props {
  value: StudyOrder;
  onChange: (o: StudyOrder) => void;
}

const GROUPS: StudyGroup[] = ['laboratorio', 'gabinete'];

const StudiesForm: React.FC<Props> = ({ value, onChange }) => {
  const [other, setOther] = useState('');
  const [otherGroup, setOtherGroup] = useState<StudyGroup>('laboratorio');

  const has = (name: string) => value.items.some((i) => i.name === name);
  const toggle = (name: string, group: StudyGroup) => {
    onChange({
      ...value,
      items: has(name)
        ? value.items.filter((i) => i.name !== name)
        : [...value.items, { id: crypto.randomUUID(), name, group, note: '' }],
    });
  };
  const addOther = () => {
    const name = other.trim();
    if (!name || has(name)) return;
    onChange({ ...value, items: [...value.items, { id: crypto.randomUUID(), name, group: otherGroup, note: '' }] });
    setOther('');
  };
  const setNote = (id: string, note: string) =>
    onChange({ ...value, items: value.items.map((i) => (i.id === id ? { ...i, note } : i)) });
  const remove = (id: string) => onChange({ ...value, items: value.items.filter((i) => i.id !== id) });

  const count = value.items.length;

  return (
    <div>
      <div className="pc-section-head">
        <h2>
          <label htmlFor="pc-motivo">Motivo o diagnóstico presuntivo</label>
        </h2>
        <span className="pc-hint">Se imprime en la solicitud</span>
      </div>
      <textarea id="pc-motivo" className="pc-f" value={value.reason} onChange={(e) => onChange({ ...value, reason: e.target.value })} />

      <div className="pc-section-head">
        <h2 id="pc-qa">Agregar estudios</h2>
        <span className="pc-hint">Los más frecuentes en su consulta</span>
      </div>
      <div className="pc-quick" role="group" aria-labelledby="pc-qa">
        {GROUPS.map((g) => (
          <div className="pc-quick-row" key={g}>
            <h3>{STUDY_GROUP_LABELS[g]}</h3>
            <div className="pc-pills">
              {QUICK_STUDIES[g].map((name) => (
                <button key={name} type="button" className="pc-pill" aria-pressed={has(name)} onClick={() => toggle(name, g)}>
                  {name}
                </button>
              ))}
            </div>
          </div>
        ))}
        <div className="pc-other">
          <input
            className="pc-f"
            placeholder="Otro estudio, por ejemplo Ferritina sérica"
            aria-label="Otro estudio"
            value={other}
            onChange={(e) => setOther(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                addOther();
              }
            }}
          />
          <select className="pc-f" aria-label="Tipo de estudio" value={otherGroup} onChange={(e) => setOtherGroup(e.target.value as StudyGroup)}>
            <option value="laboratorio">Laboratorio</option>
            <option value="gabinete">Gabinete</option>
          </select>
          <button type="button" className="pc-btn" onClick={addOther} disabled={!other.trim()}>
            Agregar
          </button>
        </div>
      </div>

      <div className="pc-section-head">
        <h2 id="pc-sel">En esta solicitud</h2>
        <span className="pc-hint">{count === 1 ? '1 estudio' : `${count} estudios`}</span>
      </div>
      <div className="pc-studies" role="group" aria-labelledby="pc-sel">
        {count === 0 && <p className="pc-empty-list" style={{ paddingLeft: 16, paddingBottom: 16 }}>Elige estudios arriba o escribe otro.</p>}
        {GROUPS.map((g) => {
          const items = value.items.filter((i) => i.group === g);
          if (!items.length) return null;
          return (
            <div className="pc-grp" key={g}>
              <h3>{STUDY_GROUP_LABELS[g]}</h3>
              {items.map((i) => (
                <div className="pc-study" key={i.id}>
                  <b>{i.name}</b>
                  <input className="pc-f" value={i.note} placeholder="Nota opcional" aria-label={`Nota para ${i.name}`} onChange={(e) => setNote(i.id, e.target.value)} />
                  <button type="button" className="pc-x" aria-label={`Quitar ${i.name}`} onClick={() => remove(i.id)}>
                    ×
                  </button>
                </div>
              ))}
            </div>
          );
        })}
      </div>

      <div className="pc-section-head">
        <h2>
          <label htmlFor="pc-prep">Preparación</label>
        </h2>
        <span className="pc-hint">Instrucciones para el paciente y el laboratorio</span>
      </div>
      <textarea id="pc-prep" className="pc-f" value={value.preparation} onChange={(e) => onChange({ ...value, preparation: e.target.value })} />
    </div>
  );
};

export default StudiesForm;
