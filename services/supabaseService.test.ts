import { describe, it, expect, vi, beforeEach } from 'vitest';

// Falso cliente de Supabase: cada llamada a from(tabla).<op> toma el siguiente resultado programado.
type Result = { data?: any; error?: any };
const plan: Record<string, Result[]> = {};
const calls: string[] = [];
function next(key: string): Result {
  calls.push(key);
  const q = plan[key];
  return (q && q.length ? q.shift() : { data: null, error: null }) as Result;
}
function builder(table: string) {
  let op = 'select';
  const b: any = {
    insert: () => ((op = 'insert'), b),
    upsert: () => ((op = 'upsert'), b),
    update: () => ((op = 'update'), b),
    delete: () => ((op = 'delete'), b),
    select: () => b,
    eq: () => b,
    ilike: () => b,
    like: () => b,
    limit: () => b,
    single: () => b,
    then: (res: any, rej: any) => Promise.resolve(next(`${table}.${op}`)).then(res, rej),
  };
  return b;
}
vi.mock('../config/supabase', () => ({ supabase: { from: (t: string) => builder(t) }, isSupabaseConfigured: true }));

import { supabaseService } from './supabaseService';

const data: any = {
  patient: { name: 'A', age: '', dob: '', patientId: 'X' },
  doctor: { professionalID: '1', name: 'Dr' },
  medications: [{ id: 'm', name: 'Árnica', dosage: '', duration: '', instructions: '' }],
  supplements: [], generalNotes: '', dateTime: '2026-12-09T20:00:00Z', prescriptionId: 'RX-2026-AAAAAA', documentType: 'receta',
};

beforeEach(() => {
  for (const k of Object.keys(plan)) delete plan[k];
  calls.length = 0;
});

describe('savePrescription', () => {
  it('warns that a half-saved document remains when the cleanup also fails', async () => {
    plan['doctors.upsert'] = [{ data: { id: 'doc' } }];
    plan['prescriptions.insert'] = [{ data: { id: 'rx1' } }];
    plan['prescription_medications.insert'] = [{ error: { message: 'net' } }];
    plan['prescriptions.delete'] = [{ error: { message: 'net' } }];
    const r = await supabaseService.savePrescription(data, 'p1');
    expect(r.ok).toBe(false);
    expect(r.ok === false && r.message).toMatch(/quedó guardado a medias/);
  });

  it('explains a repeated folio instead of a generic error', async () => {
    plan['doctors.upsert'] = [{ data: { id: 'doc' } }];
    plan['prescriptions.insert'] = [{ error: { code: '23505', message: 'dup' } }];
    const r = await supabaseService.savePrescription(data, 'p1');
    expect(r.ok === false && r.message).toMatch(/folio/i);
  });
});

describe('savePrescriptionCorrection', () => {
  it('reports the new version as saved even if the original could not be marked', async () => {
    plan['doctors.upsert'] = [{ data: { id: 'doc' } }];
    plan['prescriptions.insert'] = [{ data: { id: 'rx2' } }];
    plan['prescriptions.update'] = [{ error: null }, { error: { message: 'net' } }];
    const r = await supabaseService.savePrescriptionCorrection(data, 'rx-orig', 'p1');
    expect(r.ok).toBe(true);
    expect(r.ok && r.warning).toMatch(/original/);
  });
});

describe('findPatients', () => {
  it('finds accented names from unaccented input and drops loose wildcard matches', async () => {
    const row = (id: string, name: string) => ({ id, patient_id: `2026-X-${id}`, name, age: 40, date_of_birth: null, prescriptions: [] });
    plan['patients.select'] = [{ data: [row('1', 'María Núñez'), row('2', 'Mario Nañez')] }, { data: [] }];
    const r = await supabaseService.findPatients('maria nunez');
    expect(r.map((p) => p.name)).toEqual(['María Núñez']);
  });
});
