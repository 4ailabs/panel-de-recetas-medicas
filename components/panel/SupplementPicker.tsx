import React, { useMemo, useState } from 'react';
import { wellkittCategories, wellkittProducts, type WellkittProduct } from '../../constants/wellkittProducts';

interface Props {
  chosenIds: string[];
  onPick: (p: WellkittProduct) => void;
  onClose: () => void;
}

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

const SupplementPicker: React.FC<Props> = ({ chosenIds, onPick, onClose }) => {
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');

  const list = useMemo(() => {
    const needle = fold(q.trim());
    return wellkittProducts
      .filter((p) => !category || p.category === category)
      .filter(
        (p) =>
          !needle ||
          fold(p.name).includes(needle) ||
          fold(p.brand).includes(needle) ||
          p.ingredients.some((i) => fold(i).includes(needle)) ||
          p.benefits.some((b) => fold(b).includes(needle)),
      )
      .slice(0, 40);
  }, [q, category]);

  return (
    <div className="pc-catalog">
      <div className="pc-catalog-row">
        <input
          className="pc-f"
          type="search"
          placeholder="Buscar suplemento por nombre, ingrediente o beneficio"
          aria-label="Buscar suplemento"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          autoFocus
          onKeyDown={(e) => e.key === 'Escape' && onClose()}
        />
        <select className="pc-f" aria-label="Categoría" value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">Todas las categorías</option>
          {wellkittCategories.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <button type="button" className="pc-btn pc-quiet" onClick={onClose}>
          Cerrar
        </button>
      </div>
      <ul aria-label="Catálogo de suplementos">
        {list.length === 0 && <li style={{ padding: '10px 12px', color: 'var(--pc-ink-3)' }}>Sin resultados.</li>}
        {list.map((p) => {
          const chosen = chosenIds.includes(p.id);
          return (
            <li key={p.id}>
              <button type="button" onClick={() => onPick(p)} disabled={chosen}>
                <span>
                  <b>{p.name}</b> <small>· {p.brand}</small>
                </span>
                <small>{chosen ? 'Ya está en la receta' : p.benefits.slice(0, 3).join(', ')}</small>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
};

export default SupplementPicker;
