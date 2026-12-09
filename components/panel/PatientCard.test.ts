import { describe, it, expect } from 'vitest';
import { summarize } from './PatientCard';

const base: any = { medications: [], supplements: [], generalNotes: '', studyRequests: '' };

describe('summarize', () => {
  it('lists up to three treatment names and counts the rest', () => {
    const meds = ['A', 'B', 'C', 'D', 'E'].map((name) => ({ name }));
    expect(summarize({ ...base, medications: meds })).toBe('A, B, C y 2 más.');
    expect(summarize({ ...base, medications: [{ name: 'A' }] })).toBe('A.');
  });
  it('falls back to a shortened text for notes and study requests', () => {
    expect(summarize({ ...base, studyRequests: 'Laboratorio:\n- BH' })).toBe('Laboratorio: - BH');
    expect(summarize({ ...base, generalNotes: 'x'.repeat(100) })).toBe(`${'x'.repeat(90)}…`);
  });
});
