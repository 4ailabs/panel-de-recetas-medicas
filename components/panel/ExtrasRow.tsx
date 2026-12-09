import React, { useState } from 'react';
import type { SOAPData } from '../../types';
import SOAPForm from '../SOAPForm';

interface Props {
  soapNote: SOAPData | null;
  onSoapNote: (s: SOAPData | null) => void;
  patientNote: string;
  onPatientNote: (s: string) => void;
  nextAppointment: string;
  onNextAppointment: (s: string) => void;
}

const APPOINTMENTS = ['En 1 semana', 'En 2 semanas', 'En 3 semanas', 'En 1 mes', 'En 6 semanas', 'En 2 meses', 'En 3 meses'];

const ExtrasRow: React.FC<Props> = ({ soapNote, onSoapNote, patientNote, onPatientNote, nextAppointment, onNextAppointment }) => {
  const [showSoap, setShowSoap] = useState(Boolean(soapNote));
  const [showNote, setShowNote] = useState(Boolean(patientNote));
  const options = nextAppointment && !APPOINTMENTS.includes(nextAppointment) ? [nextAppointment, ...APPOINTMENTS] : APPOINTMENTS;

  return (
    <>
      <div className="pc-extras">
        <span className="pc-lead">Agregar a esta consulta</span>
        <button type="button" className="pc-btn pc-link" aria-expanded={showSoap} onClick={() => setShowSoap((v) => !v)}>
          {showSoap ? '− Nota médica SOAP' : '+ Nota médica SOAP'}
        </button>
        <button type="button" className="pc-btn pc-link" aria-expanded={showNote} onClick={() => setShowNote((v) => !v)}>
          {showNote ? '− Nota para el paciente' : '+ Nota para el paciente'}
        </button>
        <label className="pc-appt">
          Próxima cita
          <select className="pc-f" value={nextAppointment} onChange={(e) => onNextAppointment(e.target.value)}>
            <option value="">Sin fecha</option>
            {options.map((o) => (
              <option key={o}>{o}</option>
            ))}
          </select>
        </label>
      </div>
      {showNote && (
        <div className="pc-subpanel">
          <div className="pc-section-head" style={{ marginTop: 0 }}>
            <h2>
              <label htmlFor="pc-pnote">Nota para el paciente</label>
            </h2>
            <span className="pc-hint">Se imprime en el documento</span>
          </div>
          <textarea id="pc-pnote" className="pc-f" value={patientNote} onChange={(e) => onPatientNote(e.target.value)} />
        </div>
      )}
      {showSoap && (
        <div className="pc-subpanel">
          <p className="pc-hint" style={{ margin: '0 0 8px' }}>La nota SOAP se guarda en el expediente; no se imprime.</p>
          <SOAPForm soapNote={soapNote} onSoapNoteChange={onSoapNote} />
        </div>
      )}
    </>
  );
};

export default ExtrasRow;
