import React from 'react';
import PatientSearch from './PatientSearch';
import type { PatientSummary } from '../../services/supabaseService';

interface Props {
  onSelectPatient: (p: PatientSummary) => void;
  onNewPatient: (name?: string) => void;
  onSignOut?: () => void;
}

const TopBar: React.FC<Props> = ({ onSelectPatient, onNewPatient, onSignOut }) => (
  <header className="pc-top">
    <div className="pc-brand">Centrobioenergetica</div>
    <PatientSearch onSelect={onSelectPatient} onCreate={(name) => onNewPatient(name)} />
    <div className="pc-top-actions">
      <button type="button" className="pc-btn" onClick={() => onNewPatient()}>
        Nuevo paciente
      </button>
      {onSignOut && (
        <button type="button" className="pc-btn pc-quiet" onClick={onSignOut}>
          Cerrar sesión
        </button>
      )}
    </div>
  </header>
);

export default TopBar;
