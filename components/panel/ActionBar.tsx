import React from 'react';

interface Props {
  status: React.ReactNode;
  canDownload: boolean;
  canSave: boolean;
  saving: boolean;
  saveLabel: string;
  blockedReason: string | null;
  onDownload: () => void;
  onSave: () => void;
}

const ActionBar: React.FC<Props> = ({ status, canDownload, canSave, saving, saveLabel, blockedReason, onDownload, onSave }) => (
  <div className="pc-bar">
    <span className="pc-status" aria-live="polite">
      {blockedReason ? <span>{blockedReason}</span> : status}
    </span>
    <button type="button" className="pc-btn" onClick={onDownload} disabled={!canDownload || saving}>
      Solo descargar PDF
    </button>
    <button type="button" className="pc-btn pc-primary" onClick={onSave} disabled={!canSave || saving} title={blockedReason || undefined}>
      {saving ? 'Guardando…' : saveLabel}
    </button>
  </div>
);

export default ActionBar;
