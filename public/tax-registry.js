/*
 * Coretax SPT Tahunan PPh Orang Pribadi: versioned field registry, walkthrough generator and estimate.
 * Pure module shared by the browser (bundled into auth.js, exposed as window.Folio.tax), the server
 * (draft validation) and tests. No model output reaches this file: steps come from the registry and the
 * user's reviewed values only. Annual update guide: docs/TAX.md.
 *
 * Money is an integer number of sen (1/100 rupiah). Missing is null, never 0.
 */

// The registry describes the Coretax UI the user observed for tax year 2025 (filed 2026). It is not verified against
// the 2026 form until `verified` holds a DJP source and date (docs/TAX.md, "Annual update").
export const REGISTRY = {
 version: 'coretax-spt-op-observed-2025.1',
 observedTaxYear: 2025,
 verified: null, // { taxYear, source, checkedAt } once the applicable year's form is checked
 portal: 'https://coretaxdjp.pajak.go.id'
};

// Deterministic rules with provenance. Provider guidance is never a rule source.
export const RULES = {
 'uu-hpp-2022': {
  from: 2022,
  brackets: [[60_000_000, 5], [250_000_000, 15], [500_000_000, 25], [5_000_000_000, 30], [Infinity, 35]],
  ptkp: { self: 54_000_000, married: 4_500_000, dependent: 4_500_000, maxDependents: 3, spouseCombined: 54_000_000 },
  rounding: 'PKP dibulatkan ke bawah dalam ribuan rupiah penuh',
  sources: [
   { title: 'UU 7/2021 (HPP) Pasal 17 ayat (1) huruf a, lapisan tarif orang pribadi', url: 'https://www.pajak.go.id/id/mekanisme-penghitungan-pajak-penghasilan-orang-pribadi', checkedAt: '2026-12-04' },
   { title: 'Siaran Pers SP-35/2021, UU HPP disahkan', url: 'https://www.pajak.go.id/sites/default/files/2021-11/SP-35%20UU%207%20HPP.pdf', checkedAt: '2026-12-04' },
   { title: 'PMK 101/PMK.010/2016, besarnya PTKP', url: 'https://jdih.kemenkeu.go.id/api/download/fulltext/2016/101~PMK.010~2016Per.pdf', checkedAt: '2026-12-04' }
  ]
 }
};
export const ruleFor = taxYear => {
 const key = Object.keys(RULES).filter(k => RULES[k].from <= taxYear).sort((a, b) => RULES[b].from - RULES[a].from)[0];
 return key ? { key, ...RULES[key] } : null;
};

export const PTKP_STATUSES = ['TK/0', 'TK/1', 'TK/2', 'TK/3', 'K/0', 'K/1', 'K/2', 'K/3', 'K/I/0', 'K/I/1', 'K/I/2', 'K/I/3'];
export function ptkpAmount(status, taxYear) {
 const rule = ruleFor(taxYear);
 const m = /^(TK|K|K\/I)\/([0-3])$/.exec(status ?? '');
 if (!rule || !m) return null;
 const p = rule.ptkp, deps = Math.min(Number(m[2]), p.maxDependents);
 return (p.self + (m[1] === 'TK' ? 0 : p.married) + (m[1] === 'K/I' ? p.spouseCombined : 0) + deps * p.dependent) * 100;
}

const YA = ['Ya', 'Tidak'];
// type: money | id | text | date | year | choice | count. sensitive: masked until revealed. copy: false for cross-check only.
export const RECORDS = {
 employment: {
  title: 'Employment income', section: 'L-1 D', dedupe: 'employerNpwp',
  nav: ['Lampiran', 'L-1', 'D. Penghasilan Neto Dalam Negeri dari Pekerjaan', 'Tambah'],
  fields: [
   ['employerNpwp', 'Nomor Identitas Pemberi Kerja', 'id', { sensitive: true, hint: 'Employer NPWP from the BPA1' }],
   ['employerName', 'Nama Pemberi Kerja', 'text', { hint: 'Coretax may fill this from the NPWP' }],
   ['gross', 'Penghasilan Bruto', 'money', { hint: 'BPA1 line 8' }],
   ['deductions', 'Pengurang Penghasilan Bruto/Biaya', 'money', { hint: 'BPA1 line 12. Never the tax withheld.' }],
   ['certNet', 'Penghasilan Neto (BPA1 line 13)', 'money', { copy: false, optional: true, hint: 'Cross-check only; Coretax calculates net income itself' }]
  ]
 },
 withholding: {
  title: 'Withholding certificates', section: 'L-1 E', dedupe: 'certNumber',
  nav: ['Lampiran', 'L-1', 'E. Daftar Bukti Pemotongan/Pemungutan PPh', 'Tambah'],
  fields: [
   ['withholderName', 'Nama Pemotong/Pemungut PPh', 'text'],
   ['withholderNpwp', 'NPWP Pemotong/Pemungut PPh', 'id', { sensitive: true }],
   ['certNumber', 'Nomor Bukti Pemotongan/Pemungutan', 'id'],
   ['certDate', 'Tanggal Bukti Pemotongan/Pemungutan', 'date', { hint: 'Issue date (BPA1 C.4), which may fall in the following year' }],
   ['taxType', 'Jenis Pajak', 'choice', { options: ['PPh Pasal 21', 'PPh Pasal 22', 'PPh Pasal 23', 'PPh Pasal 24', 'PPh Pasal 26'] }],
   ['gross', 'Penghasilan Bruto', 'money'],
   ['taxWithheld', 'PPh yang Dipotong/Dipungut', 'money', { hint: 'BPA1 line 21 (creditable tax), not line 23' }]
  ]
 },
 cash: {
  title: 'Cash and equivalents', section: 'L-1 A 1', dedupe: 'accountNumber', stable: ['description', 'accountNumber', 'holder', 'institution', 'location', 'yearAcquired'],
  nav: ['Lampiran', 'L-1', 'A. Harta Pada Akhir Tahun Pajak', '1 Kas dan Setara Kas', 'Tambah'],
  fields: [
   ['description', 'Deskripsi', 'choice', { options: ['Tabungan (Bank/Lembaga Keuangan)', 'Giro', 'Deposito', 'Uang Tunai', 'Setara Kas Lainnya'] }],
   ['accountNumber', 'Nomor Akun', 'id', { sensitive: true }],
   ['holder', 'Atas Nama', 'text'],
   ['institution', 'Nama Bank/Institusi', 'text'],
   ['location', 'Lokasi Harta', 'text'],
   ['yearAcquired', 'Tahun Perolehan', 'year'],
   ['balance', 'Saldo', 'money', { hint: 'Balance on 31 December' }],
   ['note', 'Keterangan', 'text', { optional: true }]
  ]
 },
 investment: {
  title: 'Investments and securities', section: 'L-1 A 3', dedupe: 'accountNumber', stable: ['description', 'accountNumber', 'yearAcquired'],
  nav: ['Lampiran', 'L-1', 'A. Harta Pada Akhir Tahun Pajak', '3 Investasi/Sekuritas', 'Tambah'], unverifiedForm: true,
  fields: [
   ['description', 'Deskripsi', 'text', { hint: 'Pick the matching type in the Coretax dropdown' }],
   ['accountNumber', 'Nomor Akun', 'id', { sensitive: true }],
   ['yearAcquired', 'Tahun Perolehan', 'year'],
   ['cost', 'Harga Perolehan', 'money'],
   ['currentValue', 'Nilai Saat Ini', 'money', { hint: 'Value on 31 December' }],
   ['note', 'Keterangan', 'text', { optional: true }]
  ]
 },
 movable: {
  title: 'Movable assets', section: 'L-1 A 4', dedupe: 'registration', stable: ['type', 'brandModel', 'registration', 'ownership', 'ownerId', 'ownerName', 'yearAcquired', 'cost'],
  nav: ['Lampiran', 'L-1', 'A. Harta Pada Akhir Tahun Pajak', '4 Harta Bergerak', 'Tambah'],
  fields: [
   ['type', 'Tipe', 'text', { hint: 'For example Sepeda Motor' }],
   ['brandModel', 'Merk/Model', 'text'],
   ['registration', 'Nomor Polisi/Registrasi', 'id', { sensitive: true }],
   ['ownership', 'Kepemilikan', 'text'],
   ['ownerId', 'Nomor Identitas Pemilik (NIK/NPWP)', 'id', { sensitive: true }],
   ['ownerName', 'Nama pemilik', 'text'],
   ['yearAcquired', 'Tahun Perolehan', 'year'],
   ['cost', 'Harga Perolehan', 'money', { hint: 'Original purchase price, not market value' }],
   ['currentValue', 'Nilai Saat Ini', 'money', { hint: 'Estimated value on 31 December, with evidence' }],
   ['note', 'Keterangan', 'text', { optional: true }]
  ]
 },
 debt: {
  title: 'Year-end debts', section: 'L-1 B', dedupe: 'contract',
  nav: ['Lampiran', 'L-1', 'B. Utang Pada Akhir Tahun Pajak', 'Tambah'],
  fields: [
   ['description', 'Deskripsi', 'choice', { options: ['Utang Bank / Lembaga Keuangan Bukan Bank (KPR, Leasing Kendaraan Bermotor, dan sejenisnya)', 'Kartu Kredit', 'Utang Afiliasi (Pinjaman dari pihak yang memiliki hubungan istimewa sebagaimana dimaksud dalam Pasal 18 ayat (4) Undang-Undang PPh)', 'Utang Lainnya'] }],
   ['creditorId', 'NIK/NPWP Kreditur', 'id', { sensitive: true, hint: 'From the contract. Never guessed.' }],
   ['creditorName', 'Nama Kreditur', 'text'],
   ['creditorCountry', 'Negara Kreditur', 'text'],
   ['yearBorrowed', 'Tahun Peminjaman', 'year'],
   ['balance', 'Saldo', 'money', { hint: 'Outstanding principal on 31 December, not a monthly bill' }],
   ['contract', 'Contract number (prevents duplicates)', 'id', { copy: false, optional: true, sensitive: true }],
   ['originated', 'Loan start date', 'date', { copy: false, optional: true }],
   ['note', 'Keterangan', 'text', { optional: true }]
  ]
 },
 dependent: {
  title: 'Family and dependents', section: 'L-1 C', dedupe: 'nik', stable: ['name', 'nik', 'relation'], unverifiedForm: true,
  nav: ['Lampiran', 'L-1', 'C. Daftar Susunan Anggota Keluarga', 'Tambah'],
  fields: [
   ['name', 'Nama', 'text'],
   ['nik', 'NIK', 'id', { sensitive: true }],
   ['relation', 'Hubungan dengan Wajib Pajak', 'text'],
   ['job', 'Pekerjaan', 'text', { optional: true }]
  ]
 },
 finalIncome: {
  title: 'Final-tax income', section: 'L-2 A', dedupe: null, needsClassification: true,
  nav: ['Lampiran', 'L-2', 'A. Penghasilan yang Dikenakan Pajak Penghasilan Bersifat Final', 'Tambah'],
  fields: [
   ['payerNpwp', 'NPWP Pemotong/Pemungut', 'id', { sensitive: true }],
   ['payerName', 'Nama Pemotong/Pemungut', 'text'],
   ['incomeType', 'Jenis Penghasilan', 'text', { hint: 'Pick exactly from the Coretax dropdown' }],
   ['base', 'Dasar Pengenaan Pajak', 'money'],
   ['taxDue', 'PPh Terutang', 'money', { hint: 'Tax due under the rule, not necessarily the amount withheld' }]
  ]
 },
 otherIncome: {
  title: 'Other net income', section: 'L-3A-4 B', dedupe: null, needsClassification: true,
  nav: ['Lampiran', 'L-3A-4', 'B. Penghasilan Neto Dalam Negeri Lainnya', 'Tambah'],
  fields: [
   ['incomeType', 'Jenis Penghasilan', 'choice', { options: ['Bunga', 'Royalti', 'Keuntungan karena Penjualan atau karena Pengalihan Harta', 'Hadiah', 'Penghasilan Dalam Negeri Lainnya'] }],
   ['net', 'Penghasilan Neto', 'money', { hint: 'Foreign currency: fill in the amount, currency and rate below' }],
   ['foreignAmount', 'Foreign amount', 'text', { copy: false, optional: true }],
   ['currency', 'Currency', 'text', { copy: false, optional: true }],
   ['rate', 'Rate (IDR per unit)', 'text', { copy: false, optional: true }],
   ['rateBasis', 'Rate basis and date', 'text', { copy: false, optional: true }]
  ]
 }
};

// Induk questions (observed 2025). `suggest` proposes an answer from data; the user still confirms it.
export const QUESTIONS = [
 ['b1a', 'B 1a', 'Apakah Anda menerima penghasilan dalam negeri dari pekerjaan?', d => (d.records.employment?.length ? 'Ya' : null)],
 ['b1b', 'B 1b.1', 'Apakah Anda menerima penghasilan dalam negeri dari usaha dan/atau pekerjaan bebas?', () => null],
 ['b1c', 'B 1c', 'Apakah Anda menerima penghasilan dalam negeri lainnya?', d => (d.records.otherIncome?.length ? 'Ya' : null)],
 ['b1d', 'B 1d', 'Apakah Anda menerima penghasilan luar negeri?', () => null],
 ['c3', 'C 3', 'Pengurang penghasilan neto (kompensasi kerugian, zakat/sumbangan keagamaan selain BPA1/BPA2)', () => null, 'money'],
 ['c8', 'C 8', 'Apakah terdapat pengurang PPh Terutang?', () => null],
 ['d10a', 'D 10a', 'Apakah terdapat PPh yang telah dipotong/dipungut oleh pihak lain?', d => (d.records.withholding?.length ? 'Ya' : null)],
 ['d10b', 'D 10b', 'Angsuran PPh Pasal 25', () => null, 'money'],
 ['e11b', 'E 11b', 'Surat Keputusan Persetujuan Pengangsuran atau Penundaan Pembayaran Pajak', () => null],
 ['h13a', 'H 13a', 'Penghasilan teratur dan kewajiban angsuran PPh Pasal 25 tahun berikutnya', () => null],
 ['i14b', 'I 14b', 'Apakah Anda memiliki utang pada akhir tahun pajak?', d => (d.records.debt?.length ? 'Ya' : null)],
 ['i14c', 'I 14c', 'Apakah Anda menerima penghasilan yang dikenakan pajak penghasilan bersifat final?', d => (d.records.finalIncome?.length ? 'Ya' : null)],
 ['i14d', 'I 14d', 'Apakah Anda menerima penghasilan yang tidak termasuk objek pajak?', () => null]
].map(([key, code, label, suggest, type = 'choice']) => ({ key, code, label, suggest, type, options: type === 'choice' ? YA : undefined }));

export const SOURCES = ['Pekerjaan', 'Kegiatan Usaha', 'Pekerjaan Bebas'];

// ---- values ----
export const STATES = ['missing', 'extracted', 'estimated', 'needs_review', 'confirmed', 'not_applicable'];
export const emptyField = () => ({ value: null, state: 'missing', origin: 'manual', sources: [] });
export const ready = field => field?.state === 'confirmed' && field.value !== null && field.value !== '';
export const nonEmpty = field => field?.state === 'not_applicable' || ready(field);

/** "93.31" x "16690" -> sen (integer), exact. Returns null for malformed input. */
export function decimalTimesRateToSen(amount, rate) {
 const parse = s => { const m = /^(\d{1,15})(?:[.,](\d{1,6}))?$/.exec(String(s ?? '').trim()); return m ? { n: BigInt(m[1] + (m[2] ?? '')), d: (m[2] ?? '').length } : null; };
 const a = parse(amount), r = parse(rate);
 if (!a || !r) return null;
 const scale = a.d + r.d, raw = a.n * r.n * 100n, div = 10n ** BigInt(scale);
 return Number((raw * 2n + div) / (2n * div)); // half-up to the sen
}
/** Integer sen -> rupiah, rounded half-up. */
export const senToRupiah = sen => (sen === null || sen === undefined ? null : Math.floor((sen + 50) / 100));
/** Parse a typed rupiah amount ("1.557.344", "1557344", "1.557.343,90") to sen. */
export function parseRupiah(text) {
 const t = String(text ?? '').trim().replace(/^rp\.?\s*/i, '').replace(/\s/g, '');
 if (!t) return null;
 const m = /^(-?)(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?$/.exec(t);
 if (!m) return null;
 const sen = Number(m[2].replace(/\./g, '')) * 100 + Number((m[3] ?? '').padEnd(2, '0') || 0);
 return Number.isSafeInteger(sen) ? (m[1] ? -sen : sen) : null;
}
export const formatRupiah = sen => (sen === null || sen === undefined ? '—' : 'Rp' + new Intl.NumberFormat('id-ID').format(senToRupiah(sen)));
/** What lands on the clipboard: raw strings in Coretax's format. Null when the value may not be copied. */
export function copyText(field, type) {
 if (!ready(field)) return null;
 if (type === 'money') return String(senToRupiah(field.value));
 if (type === 'date') { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(field.value); return m ? `${m[3]}-${m[2]}-${m[1]}` : null; }
 return String(field.value);
}

// ---- drafts ----
export function newDraft(taxYear) {
 return { v: 1, taxYear, registry: REGISTRY.version, rule: ruleFor(taxYear)?.key ?? null, facts: {}, records: Object.fromEntries(Object.keys(RECORDS).map(k => [k, []])), sources: [], progress: {}, filing: {} };
}
const fieldValid = (f, type) => f && typeof f === 'object' && STATES.includes(f.state) && ['document', 'manual', 'carry_forward', 'calculation'].includes(f.origin) &&
 Array.isArray(f.sources) && f.sources.length <= 20 && f.sources.every(s => s && typeof s.documentId === 'string' && (s.page === undefined || Number.isInteger(s.page)) && (s.excerpt === undefined || (typeof s.excerpt === 'string' && s.excerpt.length <= 300))) &&
 (f.value === null || (type === 'money' ? Number.isSafeInteger(f.value) : typeof f.value === 'string' && f.value.length <= 300 &&
  (type !== 'date' || /^\d{4}-\d{2}-\d{2}$/.test(f.value)) && (type !== 'year' || /^\d{4}$/.test(f.value))));
const FACT_TYPES = { ptkp: 'text', sources: 'text', model: 'text', coretaxResult: 'money' };
const uiValid = u => u === undefined || (u && typeof u === 'object' && Object.keys(u).every(k => k === 'step') && (u.step === undefined || (typeof u.step === 'string' && u.step.length <= 120)));
const filingValid = f => f && typeof f === 'object' && Object.entries(f).every(([k, v]) => ['bpeNumber', 'bpeDate', 'documentId', 'submittedAt', 'status'].includes(k) && typeof v === 'string' && v.length <= 120);
const ROW_KEYS = new Set(['id', 'fields', 'excluded', 'carried', 'ownershipConfirmed', 'classification', 'classificationNote']);
/** Server-side shape check before a draft is sealed and stored. */
export function admissibleDraft(d, taxYear) {
 if (!d || typeof d !== 'object' || d.v !== 1 || d.taxYear !== taxYear || typeof d.facts !== 'object' || typeof d.records !== 'object' || typeof d.progress !== 'object' || !filingValid(d.filing ?? {}) || !uiValid(d.ui)) return false;
 for (const [key, field] of Object.entries(d.facts)) {
  const q = QUESTIONS.find(x => x.key === key);
  const type = q?.type ?? FACT_TYPES[key];
  if (!type || !fieldValid(field, type)) return false;
 }
 for (const [kind, rows] of Object.entries(d.records)) {
  const spec = RECORDS[kind];
  if (!spec || !Array.isArray(rows) || rows.length > 200) return false;
  for (const row of rows) {
   if (!row || typeof row.id !== 'string' || row.id.length > 64 || typeof row.fields !== 'object') return false;
   if (!Object.keys(row).every(k => ROW_KEYS.has(k)) || ['excluded', 'carried', 'ownershipConfirmed'].some(k => row[k] !== undefined && typeof row[k] !== 'boolean')) return false;
   if (row.classification !== undefined && !['pending', 'confirmed'].includes(row.classification)) return false;
   if (row.classificationNote !== undefined && (typeof row.classificationNote !== 'string' || row.classificationNote.length > 500)) return false;
   for (const [key, f] of Object.entries(row.fields)) { const def = spec.fields.find(x => x[0] === key); if (!def || !fieldValid(f, def[2])) return false; }
  }
 }
 return Object.keys(d.progress).length <= 2000 && Object.values(d.progress).every(p => p && typeof p.digest === 'string' && p.digest.length <= 64);
}

/** Duplicate rows: same dedupe value inside one record kind. */
export function duplicates(draft) {
 const out = [];
 for (const [kind, spec] of Object.entries(RECORDS)) {
  if (!spec.dedupe) continue;
  const seen = new Map();
  for (const row of draft.records[kind] ?? []) {
   const v = row.fields[spec.dedupe]?.value;
   if (!v) continue;
   const key = String(v).replace(/[\s.\-/]/g, '').toUpperCase();
   if (seen.has(key)) out.push({ kind, ids: [seen.get(key), row.id] }); else seen.set(key, row.id);
  }
 }
 return out;
}

/** Debts that began after the selected year-end do not belong in that year (originated date known only). */
export const debtOutOfYear = (row, taxYear) => { const d = row.fields.originated?.value; return !!d && d > `${taxYear}-12-31`; };

// ---- walkthrough ----
const digestOf = value => { let h = 2166136261; const s = JSON.stringify(value); for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return (h >>> 0).toString(36); };
const answer = (d, key) => d.facts[key];
const yes = (d, key) => ready(answer(d, key)) && answer(d, key).value === 'Ya';

/**
 * Steps for a draft: one Coretax action each. Each field row points at the shared draft value, so Guided and
 * All Values never diverge. `pending` lists required values that are not confirmed yet. A completed step stays
 * complete only while its digest (the values it copied) is unchanged.
 */
export function buildSteps(draft) {
 const steps = [], y = draft.taxYear;
 const push = s => steps.push({ ...s, digest: digestOf(s.rows.map(r => [r.ref, r.field?.value ?? null, r.field?.state ?? null])) });
 const fixed = (label, value) => ({ label, ref: 'fixed:' + label, type: 'text', field: { value, state: 'confirmed', origin: 'calculation', sources: [] } });
 push({ id: 'create', group: 'Mulai', title: 'Create the SPT draft', nav: ['Surat Pemberitahuan (SPT)', 'Konsep SPT', 'Buat Konsep SPT'],
  action: `Choose the options below, then press Buat Konsep SPT. If a ${y} draft already exists, open it with the pencil icon instead of creating another row.`,
  rows: [fixed('Jenis Pajak', 'PPh Orang Pribadi'), fixed('Jenis Surat Pemberitahuan Pajak', 'SPT Tahunan PPh Wajib Pajak Orang Pribadi'), fixed('Jenis Periode SPT', 'SPT Tahunan'), fixed('Periode dan Tahun Pajak', `Januari - Desember ${y}`), fixed('Model SPT', draft.facts.model?.value === 'Pembetulan' ? 'Pembetulan' : 'Normal')] });
 push({ id: 'sources', group: 'Mulai', title: 'Income sources', nav: ['Konsep SPT', 'Sumber Penghasilan'], action: 'Tick each income source that applies, then press Simpan Konsep.',
  rows: [{ label: 'Sumber Penghasilan', ref: 'facts.sources', type: 'text', field: draft.facts.sources }] });
 for (const q of QUESTIONS) {
  const suggested = q.suggest(draft);
  push({ id: 'q:' + q.key, group: 'Induk', title: q.code, nav: ['Induk', q.code.split(' ')[0]], action: q.type === 'money' ? 'Enter this amount. Enter 0 only when there truly is none.' : 'Select this answer.',
   rows: [{ label: q.label, ref: 'facts.' + q.key, type: q.type, field: answer(draft, q.key), suggested }] });
 }
 push({ id: 'ptkp', group: 'Induk', title: 'C 5 PTKP', nav: ['Induk', 'C', '5 Penghasilan Tidak Kena Pajak'], action: 'Select the PTKP status that applied at the start of the tax year.',
  rows: [{ label: 'Penghasilan Tidak Kena Pajak', ref: 'facts.ptkp', type: 'text', field: draft.facts.ptkp }] });
 const records = (kind, when = () => true) => {
  const spec = RECORDS[kind];
  for (const row of draft.records[kind] ?? []) {
   if (row.excluded) continue;
   if (!when(row)) continue;
   const rows = spec.fields.filter(f => f[3]?.copy !== false).map(([key, label, type, opt = {}]) => ({ label, ref: `records.${kind}.${row.id}.${key}`, type, field: row.fields[key], sensitive: !!opt.sensitive, optional: !!opt.optional, hint: opt.hint, options: opt.options }));
   push({ id: `${kind}:${row.id}`, group: spec.section, kind, rowId: row.id, title: spec.title, nav: spec.nav, unverifiedForm: !!spec.unverifiedForm, extraPending: row.carried && !row.ownershipConfirmed ? ['Still owned on 31 December'] : [],
    action: 'Press Tambah, fill in the row below, then press Simpan. If the same row already exists, check it instead of adding another.', rows });
  }
 };
 if (yes(draft, 'b1a')) records('employment');
 if (yes(draft, 'd10a')) records('withholding');
 for (const k of ['cash', 'investment', 'movable', 'dependent']) records(k);
 if (yes(draft, 'i14b')) records('debt', row => !debtOutOfYear(row, y));
 if (yes(draft, 'i14c')) records('finalIncome');
 if (yes(draft, 'b1c')) records('otherIncome');
 push({ id: 'reconcile', group: 'Selesai', title: 'Reconcile the totals', nav: ['Induk', 'E 11a PPh kurang/lebih bayar'], action: 'Compare the Coretax figure with the Folio estimate. If they differ, look for a missing or duplicated row before going on.',
  rows: [{ label: 'PPh kurang/lebih bayar menurut Coretax', ref: 'facts.coretaxResult', type: 'money', field: draft.facts.coretaxResult, optional: true }] });
 push({ id: 'save', group: 'Selesai', title: 'Save the draft', nav: ['Konsep SPT'], action: 'Press Simpan Konsep. Close and reopen the draft, and check that every Induk answer and every attachment row is still there.', rows: [] });
 push({ id: 'submit', group: 'Selesai', title: 'Sign and submit', nav: ['Konsep SPT', 'Bayar dan Lapor'], action: 'Sign with your official Coretax authorization and submit it yourself. Folio sends nothing. Afterwards download the BPE and the final SPT and archive them below.', rows: [] });
 return steps.map(s => {
  const pending = [...(s.extraPending ?? []), ...s.rows.filter(r => !r.optional && !nonEmpty(r.field)).map(r => r.label)];
  const p = draft.progress[s.id];
  return { ...s, pending, done: !!p && p.digest === s.digest, stale: !!p && p.digest !== s.digest };
 });
}

// ---- estimate ----
const sum = list => list.reduce((t, v) => t + v, 0);
const val = f => (ready(f) ? f.value : null);
/**
 * Deterministic estimate for the return's non-final income. Returns `complete: false` with reasons whenever a value
 * or classification is unresolved: an incomplete return is never shown as Nihil.
 */
export function estimate(draft) {
 const y = draft.taxYear, rule = ruleFor(y), reasons = [];
 if (!rule) return { complete: false, reasons: ['No rule set covers this tax year.'] };
 const rows = kind => (draft.records[kind] ?? []).filter(r => !r.excluded && !(kind === 'debt' && debtOutOfYear(r, y)));
 const need = (f, label) => { if (val(f) === null && f?.state !== 'not_applicable') reasons.push(label); return val(f) ?? 0; };
 const employment = rows('employment').map(r => need(r.fields.gross, 'Employment gross income') - need(r.fields.deductions, 'Employment deductions'));
 for (const r of rows('employment')) {
  const g = val(r.fields.gross), dd = val(r.fields.deductions), n = val(r.fields.certNet);
  if (g !== null && dd !== null && n !== null && g - dd !== n) reasons.push('Gross minus deductions does not match BPA1 line 13');
 }
 const other = rows('otherIncome').map(r => need(r.fields.net, 'Other net income amount'));
 for (const kind of ['otherIncome', 'finalIncome']) if (rows(kind).some(r => r.classification !== 'confirmed')) reasons.push('Tax classification of ' + RECORDS[kind].title.toLowerCase() + ' is not confirmed');
 for (const q of QUESTIONS) if (!ready(answer(draft, q.key))) reasons.push(`Induk ${q.code} is not answered`);
 if (yes(draft, 'b1b') || yes(draft, 'b1d') || yes(draft, 'c8')) reasons.push('Business income, foreign income or tax reductions must be calculated outside Folio');
 const ptkp = ptkpAmount(val(draft.facts.ptkp), y);
 if (ptkp === null) reasons.push('PTKP status is not confirmed');
 const credits = rows('withholding').map(r => need(r.fields.taxWithheld, 'Tax withheld amount'));
 const neto = sum(employment) + sum(other);
 const afterDeductions = neto - (val(answer(draft, 'c3')) ?? 0);
 const pkp = Math.max(0, Math.floor((afterDeductions - (ptkp ?? 0)) / 100_000) * 100_000); // sen, floor to Rp1.000
 let tax = 0, lower = 0;
 for (const [top, pct] of rule.brackets) { const upper = top * 100; if (pkp > lower) tax += Math.round((Math.min(pkp, upper) - lower) * pct / 100); lower = upper; }
 const credited = sum(credits) + (val(answer(draft, 'd10b')) ?? 0);
 const result = tax - credited;
 return { complete: reasons.length === 0, reasons: [...new Set(reasons)], rule: rule.key, sources: rule.sources, neto, ptkp, pkp, tax, credited, result,
  label: reasons.length ? 'Incomplete' : result > 0 ? 'Kurang Bayar' : result < 0 ? 'Lebih Bayar' : 'Nihil' };
}

// ---- carry-forward ----
/** Stable identities only (no balances, income or withholding), each pending confirmation of continued ownership. */
export function carryForward(previous, taxYear) {
 const next = newDraft(taxYear);
 for (const [kind, spec] of Object.entries(RECORDS)) {
  if (!spec.stable) continue;
  for (const row of previous.records[kind] ?? []) {
   const fields = {};
   for (const key of spec.stable) {
    const f = row.fields[key];
    if (ready(f)) fields[key] = { value: f.value, state: 'needs_review', origin: 'carry_forward', sources: [] };
   }
   next.records[kind].push({ id: row.id, fields, carried: true });
  }
 }
 if (ready(previous.facts.ptkp)) next.facts.ptkp = { value: previous.facts.ptkp.value, state: 'needs_review', origin: 'carry_forward', sources: [] };
 return next;
}
