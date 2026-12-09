import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  initials,
  buildPatientId,
  newFolio,
  docTypeFromFolio,
  dosePhrase,
  formatDateMX,
} from './clinical';

describe('initials', () => {
  it('uses first, second-to-last and last word for three or more words', () => {
    expect(initials('Laura Méndez Ríos')).toBe('LMR');
  });
  it('uses first and last word for two words and strips accents and ñ', () => {
    expect(initials('José Peña')).toBe('JP');
    expect(initials('Ñandú Ávila')).toBe('NA');
  });
  it('uses first two letters for a single word', () => {
    expect(initials('Ana')).toBe('AN');
  });
  it('ignores extra spaces', () => {
    expect(initials('  maría   de la  luz  ')).toBe('MLL');
  });
});

describe('buildPatientId', () => {
  it('formats year, initials and a four-digit sequence', () => {
    expect(buildPatientId('Laura Méndez Ríos', 2026, 142)).toBe('2026-LMR-0142');
    expect(buildPatientId('Mario', 2026, 7)).toBe('2026-MA-0007');
  });
});

describe('docTypeFromFolio', () => {
  it('reads the document type from the folio prefix', () => {
    expect(docTypeFromFolio('EST-2026-AB12CD')).toBe('estudios');
    expect(docTypeFromFolio('NM-2026-AB12CD')).toBe('nota');
    expect(docTypeFromFolio('PN-2026-AB12CD')).toBe('nutricion');
    expect(docTypeFromFolio('RX-2026-AB12CD')).toBe('receta');
  });
  it('treats historic and unknown folios as receta', () => {
    expect(docTypeFromFolio('RX-MGZHO7-XYZ')).toBe('receta');
    expect(docTypeFromFolio('CONS-LCP-200426')).toBe('receta');
    expect(docTypeFromFolio('')).toBe('receta');
  });
});

describe('newFolio', () => {
  afterEach(() => vi.useRealTimers());
  it('builds prefix, year and six random uppercase characters', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-09T18:00:00Z'));
    expect(newFolio('nota')).toMatch(/^NM-2026-[A-Z0-9]{6}$/);
    expect(newFolio('estudios')).toMatch(/^EST-2026-[A-Z0-9]{6}$/);
    expect(newFolio('receta')).toMatch(/^RX-2026-[A-Z0-9]{6}$/);
  });
  it('does not repeat across many calls', () => {
    const seen = new Set(Array.from({ length: 500 }, () => newFolio('receta')));
    expect(seen.size).toBe(500);
  });
});

describe('dosePhrase', () => {
  it('joins dose, duration and instructions as one sentence', () => {
    expect(dosePhrase({ dosage: '5 glóbulos', duration: '21 días', instructions: 'En ayunas' }))
      .toBe('5 glóbulos durante 21 días, en ayunas.');
  });
  it('omits empty parts and never prints N/D', () => {
    expect(dosePhrase({ dosage: '1 cápsula', duration: '60 días', instructions: '' }))
      .toBe('1 cápsula durante 60 días.');
    expect(dosePhrase({ dosage: '', duration: '', instructions: 'Con la cena' })).toBe('Con la cena.');
    expect(dosePhrase({ dosage: '', duration: '', instructions: '' })).toBe('');
  });
  it('does not double the final period', () => {
    expect(dosePhrase({ dosage: '2 cápsulas', duration: '', instructions: 'con la cena.' }))
      .toBe('2 cápsulas, con la cena.');
  });
});

describe('formatDateMX', () => {
  it('formats in Mexico City time as dd/mm/yyyy', () => {
    expect(formatDateMX('2026-12-09T20:15:00Z')).toBe('09/12/2026');
    // 03:00 UTC is still the previous day in Mexico City
    expect(formatDateMX('2026-12-10T03:00:00Z')).toBe('09/12/2026');
  });
  it('returns the input when it is not a date', () => {
    expect(formatDateMX('mañana')).toBe('mañana');
  });
});

import { nextPatientSeq, escapeLike } from './clinical';

describe('nextPatientSeq', () => {
  it('continues after the highest sequence of the year', () => {
    expect(nextPatientSeq(['2026-LMR-0142', '2026-AN-0007', '2025-JP-0900'], 2026)).toBe(143);
  });
  it('starts at 1 when the year has no new-format ids', () => {
    expect(nextPatientSeq(['0912MO01', 'SAY-200150', '2025-JP-0900'], 2026)).toBe(1);
  });
});

describe('escapeLike', () => {
  it('escapes LIKE wildcards so they match literally', () => {
    expect(escapeLike('50%_a\\b')).toBe('50\\%\\_a\\\\b');
  });
});

import { formatPhoneMX } from './clinical';

describe('formatPhoneMX', () => {
  it('groups a 10-digit Mexico City number as 55 7907 6626', () => {
    expect(formatPhoneMX('5579076626')).toBe('55 7907 6626');
  });
  it('groups other 10-digit numbers as 222 453 6789', () => {
    expect(formatPhoneMX('2224536789')).toBe('222 453 6789');
  });
  it('leaves anything else untouched', () => {
    expect(formatPhoneMX('+52 55 1234')).toBe('+52 55 1234');
  });
});

import { nameSearchPatterns } from './clinical';

describe('nameSearchPatterns', () => {
  it('makes one accent-insensitive pattern per word', () => {
    expect(nameSearchPatterns('Maria Nunez')).toEqual(['%m_r__%', '%__ñ_z%'.replace('ñ', '_')]);
  });
  it('matches accented names in either direction', () => {
    const toRegex = (p: string) => new RegExp('^' + p.replace(/%/g, '.*').replace(/_/g, '.') + '$', 'i');
    const pats = nameSearchPatterns('laura rios');
    expect(pats.every((p) => toRegex(p).test('Laura Méndez Ríos'))).toBe(true);
    expect(nameSearchPatterns('María Núñez').every((p) => toRegex(p).test('Maria Nunez'))).toBe(true);
  });
  it('escapes LIKE wildcards typed by the user', () => {
    expect(nameSearchPatterns('50%')).toEqual(['%50\\%%']);
  });
  it('ignores empty input', () => {
    expect(nameSearchPatterns('   ')).toEqual([]);
  });
});

import { sameName } from './clinical';

describe('sameName', () => {
  it('treats accents, case and extra spaces as the same name', () => {
    expect(sameName('  maria   NUÑEZ ', 'María Núñez')).toBe(true);
  });
  it('does not match a different person', () => {
    expect(sameName('María Núñez', 'María Núñez Ortiz')).toBe(false);
  });
});
