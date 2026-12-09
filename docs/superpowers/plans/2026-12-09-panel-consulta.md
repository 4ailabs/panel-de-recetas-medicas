# Panel de consulta (rediseño) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild the prescription panel around patient → treatment, with a printed sheet (Letter) identical to its preview, and a new "Solicitud de estudios" document.

**Architecture:** Pure domain logic in `lib/` (tested with Vitest). One `DocumentSheet` React component for the preview and one `pdfNativeService` that draws the same layout with jsPDF using the same `lib/` text builders. New panel components under `components/panel/`, styled by `styles/panel.css` (CSS variables from the spec). Supabase access stays in `services/supabaseService.ts`; no schema change.

**Tech Stack:** React 19, Vite 6, TypeScript, Supabase JS 2.58, jsPDF 3, Vitest (new dev dependency).

**Spec:** `docs/superpowers/specs/2026-12-09-panel-consulta-design.md` (+ maqueta HTML and PNGs in the same folder).

## Global Constraints

- Letter page: 215.9 × 279.4 mm, jsPDF `format: 'letter'`.
- Palette: ink #1D3330, ink-2 #4E615D, paper #F2F4F0, surface #FFFFFF, line #D8DED7, accent #2A7466; ℞ #8A9693.
- Fonts: Source Sans 3 (panel), Source Serif 4 (sheet and PDF; TTF regular/semibold/italic served from `public/fonts/`).
- Folio prefixes: `RX-` receta, `NM-` nota, `PN-` nutrición, `EST-` estudios. Folio body from `crypto.randomUUID()`, not `Math.random`.
- New expediente format `AAAA-INI-NNNN`; new patients use `insert`, never `upsert`.
- No DB schema change. No QR. Spanish (México) copy; "N elementos" for the treatment count.
- Doctor data comes from `constants/doctorInfo.ts` (`loadDoctorInfo()`).

## Review Focus

1. Two patients with the same name: search must show both with expediente and age; choosing one never edits the other.
2. Saving fails mid-way (network): the doctor sees a clear error and the form keeps its content (no `clearPatientInfo` on failure).
3. Long treatment (≥10 items) or long notes: PDF paginates; header/data row repeat; signature only on the last page; nothing overlaps the footer band.
4. Historic prescriptions (old folios, `study_requests` free text not in the new format): history and "Repetir" still work; parser returns the raw text as one free item.
5. Names with accents/ñ and one-word names: initials and expediente are still valid (`2026-MA-0007`).

---

### Task 1: Domain library + Vitest

**Files:**
- Create: `lib/clinical.ts`, `lib/studies.ts`, `lib/clinical.test.ts`, `lib/studies.test.ts`
- Modify: `package.json` (devDependency `vitest`, script `"test": "vitest run"`), `types.ts` (add `'estudios'` to `DocumentType`, label `'Solicitud de estudios'`; add `StudyOrder`)

**Interfaces (Produces):**
- `initials(name: string): string` — first letter of first word + first letter of last word, uppercase, accents stripped; one word → first two letters; 2–3 chars (3 when ≥3 words: first, second-to-last, last).
- `buildPatientId(name: string, year: number, seq: number): string` → `"2026-LMR-0142"`.
- `newFolio(type: DocumentType): string` → prefix + `YYYY` + `-` + 6 uppercase chars from `crypto.randomUUID()`.
- `docTypeFromFolio(folio: string): DocumentType` — unknown prefix → `'receta'`.
- `dosePhrase(item: {dosage: string; duration: string; instructions: string}): string`.
- `formatDateMX(iso: string): string` → `"09/12/2026"`.
- `type StudyGroup = 'laboratorio' | 'gabinete'`; `interface StudyItem { id: string; name: string; group: StudyGroup; note: string }`; `interface StudyOrder { reason: string; items: StudyItem[]; preparation: string }`.
- `QUICK_STUDIES: Record<StudyGroup, string[]>` — Laboratorio: Biometría hemática completa; Química sanguínea de 6 elementos; Perfil de lípidos; Hemoglobina glucosilada (HbA1c); Perfil tiroideo (TSH, T4 libre, T3 libre); Vitamina D 25-OH; Perfil hormonal (FSH, LH, estradiol, progesterona); Pruebas de función hepática; Urea y creatinina (BUN). Gabinete: Ultrasonido abdominal; Ultrasonido renal; Radiografía de tórax PA y lateral; Tomografía de tórax con contraste.
- `serializeStudyOrder(o: StudyOrder): string` / `parseStudyOrder(text: string): StudyOrder` — round-trip; unknown text → `{reason:'', items:[{name: text, group:'laboratorio', note:''}], preparation:''}`.

- [ ] **Step 1: Write failing tests** — `initials('Laura Méndez Ríos')==='LMR'`, `initials('Ana')==='AN'`, `initials('José Peña')==='JP'`; `buildPatientId('Laura Méndez Ríos',2026,142)==='2026-LMR-0142'`; `docTypeFromFolio('EST-2026-AB12CD')==='estudios'`, `docTypeFromFolio('RX-MGZHO7-XYZ')==='receta'`, `docTypeFromFolio('CONS-LCP-200426')==='receta'`; `newFolio('nota')` matches `/^NM-2026-[A-Z0-9]{6}$/` (fake timers at 2026-12-09); `dosePhrase({dosage:'5 glóbulos',duration:'21 días',instructions:'En ayunas'})==='5 glóbulos durante 21 días, en ayunas.'`, empty fields omitted, never `"N/D"`; `formatDateMX('2026-12-09T20:15:00Z')==='09/12/2026'` (tz America/Mexico_City); serialize→parse round-trip equality with 2 groups, notes and accents; parse of `'Biometria hematica completa, urea'` returns one free item with that text.
- [ ] **Step 2:** `npm i -D vitest && npm test` → FAIL (modules missing).
- [ ] **Step 3:** Implement. Serialization format (exact):
```
Motivo: <reason>
Laboratorio:
- <name> — <note>
Gabinete:
- <name>
Preparación: <preparation>
```
- [ ] **Step 4:** `npm test` → all PASS. `npx vite build` → OK.
- [ ] **Step 5:** Commit `feat: libreria clinica (expediente, folios, estudios) con pruebas`.

### Task 2: Data service — patients without duplicates or overwrite

**Files:** Modify `services/supabaseService.ts`

**Interfaces:**
- Consumes: `buildPatientId`, `docTypeFromFolio` (Task 1).
- Produces: `findPatients(q: string): Promise<PatientSummary[]>` (name `ilike` OR `patient_id ilike`, `%`/`_` escaped, max 20, each with `id, patientId, name, age, dob, prescriptionCount, lastVisit`); `createPatient(p: {name; age; dob}): Promise<PatientSummary>` (next seq = count of `patient_id like 'YYYY-%'` + 1, `insert`, retry once with seq+1 on unique violation); `getLastPrescription(patientId: string): Promise<PrescriptionWithIds|null>`; `savePrescription(data: PrescriptionData, patientDbId: string): Promise<{ok: true} | {ok: false; message: string}>` — no patient upsert; doctor upsert stays.
- `transformPrescriptionData` sets `documentType = docTypeFromFolio(...)`.
- Old `savePatient` is removed; `savePrescriptionCorrection` takes `patientDbId` too.

- [ ] Step 1: Implement; remove `console.log` of patient/prescription payloads.
- [ ] Step 2: `npx tsc --noEmit -p . 2>&1 | grep supabaseService` shows no new errors; `npm test` PASS.
- [ ] Step 3: Commit `fix: pacientes sin duplicados ni sobrescritura; guardado con resultado explicito`.

### Task 3: DocumentSheet (preview) + panel styles + fonts

**Files:** Create `components/sheet/DocumentSheet.tsx`, `styles/panel.css`, `public/fonts/SourceSerif4-{Regular,Semibold,It}.ttf`; modify `index.html` (Google Fonts: Source Sans 3 + Source Serif 4; import `styles/panel.css`; remove jsPDF/html2canvas CDN scripts and the `importmap`).

**Interfaces:** `DocumentSheet({ data: PrescriptionData; studyOrder?: StudyOrder })` renders the sheet per maqueta: letterhead, data row (Paciente / Edad / Fecha / Folio), body by type (receta: ℞ + numbered treatment with brand tag + Indicaciones generales + Próxima cita; nota/nutrición: titled text; estudios: title "Solicitud de estudios", Motivo, Laboratorio, Gabinete with italic notes, Preparación), signature (image if `signatureImageUrl`), footer band with address and phone. Sizes in mm via CSS variable so it scales to the column.

- [ ] Step 1: Implement matching `docs/superpowers/specs/2026-12-09-panel-consulta-maqueta.html`.
- [ ] Step 2: Visual check in browser against `2026-12-09-receta.png` and `2026-12-09-estudios.png`.
- [ ] Step 3: Commit `feat: hoja de documento (vista previa) carta`.

### Task 4: PDF identical to the sheet

**Files:** Rewrite `services/pdfNativeService.ts`; remove `qrcode`, `@types/qrcode`, `html2canvas` from `package.json` if unused.

**Interfaces:** `generateNativePdf(data: PrescriptionData, fileName: string, studyOrder?: StudyOrder): Promise<void>`; Letter; embeds Source Serif 4 from `/fonts/` (falls back to `times` if fetch fails); uses `dosePhrase`, `formatDateMX`; paginates per Review Focus 3. File name: `<Tipo>-<Nombre_Paciente>-<dd-mm-aaaa>.pdf`.

- [ ] Step 1: Implement.
- [ ] Step 2: Generate 3 PDFs in the browser with fictitious data (receta 3 items, receta 14 items, estudios) and compare to the preview.
- [ ] Step 3: Commit `feat: PDF carta igual a la vista previa`.

### Task 5: New panel

**Files:** Create `components/panel/{TopBar,PatientSearch,PatientCard,NewPatientDialog,DocTypeTabs,TreatmentTable,SupplementPicker,StudiesForm,ExtrasRow,ActionBar,HistoryDrawer}.tsx`; rewrite `App.tsx` as orchestrator.

**Interfaces:** Consumes Tasks 1–4 and existing `SOAPForm`, `PatientHistory`/`PrescriptionDetail` (inside `HistoryDrawer`), `wellkittProducts`/`searchProducts`. Treatment rows keep `MedicationItem[]` and `WellkittSupplement[]` separately in state (DB unchanged) and render as one numbered list (meds first, then supplements). Save is disabled until a patient is selected. On save failure, keep the form and show the error message. "Repetir esta receta" copies treatment, indications and próxima cita from `getLastPrescription`, with a new folio and today's date. Correction flow (edit from history) keeps working via `savePrescriptionCorrection`.

- [ ] Step 1: Implement per maqueta (desktop two columns with sticky sheet; mobile one column, sticky action bar, no horizontal overflow at 390 px).
- [ ] Step 2: Browser walk-through with local dev: search → select → repeat → edit → each doc type → PDF; keyboard focus visible.
- [ ] Step 3: Commit `feat: panel de consulta centrado en el paciente`.

### Task 6: Remove dead code and the public verify page

**Files:** Delete `api/verificar.js`, `components/PrescriptionForm.tsx`, `components/PrescriptionPreview.tsx`, `components/MedicationInput.tsx`, `receta-verificada.jsx`, `components/*new.json`, `components/soria.json` (only if unreferenced; check with grep).

- [ ] Step 1: Delete; `npx vite build` OK; `npm test` PASS; `grep -rn "verificar\|qrcode" --include=*.ts* .` (excluding node_modules) returns nothing.
- [ ] Step 2: Commit `chore: quitar QR, pagina publica de verificacion y componentes viejos`.

### Task 7: Final verification

- [ ] Whole-branch review (fresh reviewer).
- [ ] Preview deployment on Vercel; the doctor tests login, search, a receta and a solicitud de estudios with a test patient "PRUEBA" (delete afterwards with his consent).
