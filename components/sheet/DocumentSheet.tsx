import React from 'react';
import type { PrescriptionData } from '../../types';
import type { StudyOrder, StudyGroup } from '../../lib/studies';
import { STUDY_GROUP_LABELS } from '../../lib/studies';
import { buildSheet } from '../../lib/sheet';

interface Props {
  data: PrescriptionData;
  studyOrder?: StudyOrder | null;
}

const GROUPS: StudyGroup[] = ['laboratorio', 'gabinete'];

/** Hoja tamaño carta a escala de la columna (1 mm = ancho / 215.9). */
const DocumentSheet: React.FC<Props> = ({ data, studyOrder }) => {
  const s = buildSheet(data, studyOrder);

  const header = (
    <>
      <div className="pc-g pc-lh-logo">{s.logo && <img src={s.logo} alt="ISNN" />}</div>
      <div className="pc-c pc-lh-doc">
        <div className="pc-lh-name">{s.doctorName}</div>
        <div className="pc-lh-cred">
          {s.credentials.map((c, i) => (
            <React.Fragment key={c}>
              {i > 0 && <br />}
              {c}
            </React.Fragment>
          ))}
        </div>
      </div>
      <div className="pc-lh-rule" />
      <div className="pc-c pc-pt">
        {s.fields.map((f) => (
          <div key={f.label}>
            <span>{f.label}</span>
            {f.value || ' '}
          </div>
        ))}
      </div>
    </>
  );

  const footer = (
    <>
      <div className="pc-sig">
        {s.signature && <img src={s.signature} alt="Firma" />}
        <div className="pc-ln">{s.doctorName}</div>
        {s.credentials[1] && <small>{s.credentials[1]}</small>}
      </div>
      <div className="pc-foot">
        {s.footer.map((f) => (
          <span key={f}>{f}</span>
        ))}
      </div>
    </>
  );

  if (s.study) {
    const study = s.study;
    const hasItems = study.items.some((i) => i.name.trim());
    return (
      <article className="pc-sheet" aria-label="Vista previa de la solicitud de estudios">
        {header}
        <div className="pc-st-body">
          <h2 className="pc-st-title">{s.title}</h2>
          {study.reason.trim() && (
            <>
              <div className="pc-st-lbl">Motivo</div>
              <div className="pc-st-blk pc-pre">{study.reason.trim()}</div>
              <div className="pc-st-sep" />
            </>
          )}
          {!hasItems && <div className="pc-st-blk pc-sheet-empty">Agrega estudios en el panel.</div>}
          {GROUPS.map((g) => {
            const items = study.items.filter((i) => i.group === g && i.name.trim());
            if (!items.length) return null;
            return (
              <React.Fragment key={g}>
                <div className="pc-st-lbl">{STUDY_GROUP_LABELS[g]}</div>
                <div className="pc-st-blk">
                  <ul>
                    {items.map((i) => (
                      <li key={i.id}>
                        <b>{i.name}</b>
                        {i.note.trim() && <i>{i.note.trim()}</i>}
                      </li>
                    ))}
                  </ul>
                </div>
              </React.Fragment>
            );
          })}
          {study.preparation.trim() && (
            <>
              <div className="pc-st-sep" />
              <div className="pc-st-lbl">Preparación</div>
              <div className="pc-st-blk pc-pre">{study.preparation.trim()}</div>
            </>
          )}
        </div>
        {footer}
      </article>
    );
  }

  return (
    <article className="pc-sheet" aria-label={`Vista previa: ${s.title || 'receta'}`}>
      {header}
      {s.showRx ? (
        <div className="pc-rx" aria-hidden="true">℞</div>
      ) : (
        <div className="pc-g" />
      )}
      <div className="pc-body">
        {s.title && <h2 className="pc-st-title" style={{ paddingLeft: 0 }}>{s.title}</h2>}
        {s.items.length > 0 && (
          <ol>
            {s.items.map((it, i) => (
              <li key={i}>
                <div className="pc-med">
                  {it.name}
                  {it.tag && <em>{it.tag}</em>}
                </div>
                {it.dose && <div className="pc-dose">{it.dose}</div>}
              </li>
            ))}
          </ol>
        )}
        {s.showRx && s.items.length === 0 && <p className="pc-sheet-empty">Agrega el tratamiento en el panel.</p>}
        {s.sections.length > 0 && (
          <div className={s.items.length > 0 ? 'pc-ind' : 'pc-text'}>
            {s.sections.map((sec, i) => (
              <React.Fragment key={i}>
                {sec.heading && <h3>{sec.heading}</h3>}
                <p className="pc-pre">{sec.text}</p>
              </React.Fragment>
            ))}
          </div>
        )}
      </div>
      {footer}
    </article>
  );
};

export default DocumentSheet;
