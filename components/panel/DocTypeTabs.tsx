import React from 'react';
import type { DocumentType } from '../../types';

const TABS: { type: DocumentType; label: string }[] = [
  { type: 'receta', label: 'Receta' },
  { type: 'nota', label: 'Nota médica' },
  { type: 'nutricion', label: 'Plan nutricional' },
  { type: 'estudios', label: 'Solicitud de estudios' },
];

interface Props {
  value: DocumentType;
  onChange: (t: DocumentType) => void;
  disabled?: boolean;
}

const DocTypeTabs: React.FC<Props> = ({ value, onChange, disabled }) => (
  <div className="pc-seg" role="group" aria-label="Tipo de documento">
    {TABS.map((t) => (
      <button key={t.type} type="button" aria-pressed={value === t.type} onClick={() => onChange(t.type)} disabled={disabled && value !== t.type}>
        {t.label}
      </button>
    ))}
  </div>
);

export default DocTypeTabs;
