import React, { useEffect, useId, useRef, useState } from 'react';
import { supabaseService, type PatientSummary } from '../../services/supabaseService';
import { formatDateMX } from '../../lib/clinical';

interface Props {
  onSelect: (p: PatientSummary) => void;
  onCreate: (name: string) => void;
}

const lastVisitText = (p: PatientSummary) =>
  p.lastVisit ? `última consulta ${formatDateMX(p.lastVisit)}` : 'sin consultas';

const PatientSearch: React.FC<Props> = ({ onSelect, onCreate }) => {
  const [q, setQ] = useState('');
  const [results, setResults] = useState<PatientSummary[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [state, setState] = useState<'idle' | 'loading' | 'error'>('idle');
  const listId = useId();
  const box = useRef<HTMLDivElement>(null);
  const seq = useRef(0);

  useEffect(() => {
    const query = q.trim();
    if (query.length < 2) {
      setResults([]);
      setState('idle');
      return;
    }
    const mine = ++seq.current;
    setState('loading');
    const t = setTimeout(async () => {
      try {
        const r = await supabaseService.findPatients(query);
        if (mine !== seq.current) return; // respuesta de una búsqueda anterior
        setResults(r);
        setActive(0);
        setState('idle');
      } catch {
        if (mine === seq.current) setState('error');
      }
    }, 250);
    return () => clearTimeout(t);
  }, [q]);

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const options = results.length; // + 1 opción para crear paciente
  const pick = (i: number) => {
    if (i < results.length) onSelect(results[i]);
    else onCreate(q.trim());
    setOpen(false);
    setQ('');
    setResults([]);
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setOpen(true);
      setActive((a) => Math.min(a + 1, options));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === 'Enter' && open && q.trim().length >= 2 && state !== 'loading') {
      e.preventDefault();
      pick(active);
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  };

  const showList = open && q.trim().length >= 2;

  return (
    <div className="pc-search" ref={box}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#4A5C58" strokeWidth="2" aria-hidden="true">
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-3.5-3.5" />
      </svg>
      <input
        type="search"
        placeholder="Buscar paciente por nombre o expediente"
        aria-label="Buscar paciente"
        role="combobox"
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={showList ? `${listId}-${active}` : undefined}
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKey}
        autoComplete="off"
      />
      {showList && (
        <ul className="pc-results" id={listId} role="listbox" aria-label="Pacientes">
          {state === 'loading' && results.length === 0 && <li className="pc-empty">Buscando…</li>}
          {state === 'error' && <li className="pc-empty">No se pudo buscar. Revisa tu conexión.</li>}
          {results.map((p, i) => (
            <li
              key={p.id}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick(i)}
            >
              <b>{p.name}</b>
              <small>
                {p.patientId}
                {p.age ? ` · ${p.age} años` : ''} · {lastVisitText(p)}
              </small>
            </li>
          ))}
          {state !== 'loading' && results.length === 0 && state !== 'error' && (
            <li className="pc-empty" aria-hidden="true">No hay pacientes con “{q.trim()}”.</li>
          )}
          <li
            id={`${listId}-${results.length}`}
            role="option"
            aria-selected={active === results.length}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => pick(results.length)}
          >
            <b>+ Crear paciente “{q.trim()}”</b>
            <small>Abre un expediente nuevo</small>
          </li>
        </ul>
      )}
    </div>
  );
};

export default PatientSearch;
