/*
 * Open Accountant finance skills (MIT, vendored in ./openaccountant, see NOTICE) as playbooks for the Folio agent.
 * Each message is routed to at most two skills by keyword (English and Indonesian); the playbook is trimmed to
 * Overview, Workflow and Important Notes and adapted: Folio's workspace JSON replaces Wilson tools, money is IDR.
 */
import OA from './openaccountant.js';

const SKILLS = [
  ['debt-payoff', OA['debt-payoff'], /debt|loan|hutang|utang|cicilan|kredit|pinjaman|paylater|avalanche|snowball|lunas/i],
  ['subscription-audit', OA['subscription-audit'], /subscription|langganan|netflix|spotify|youtube premium|recurring|unused|berlangganan/i],
  ['spending-review', OA['spending-review'], /spending|pengeluaran|where.*(money|go)|habis ke mana|boros|breakdown|kemana uang/i],
  ['net-worth', OA['net-worth'], /net ?worth|kekayaan|aset bersih|total aset|harta/i],
  ['emergency-fund', OA['emergency-fund'], /emergency|dana darurat|darurat|rainy day/i],
  ['financial-goals', OA['financial-goals'], /goal|target|tabung|menabung|saving for|nabung|impian/i],
  ['lifestyle-creep', OA['lifestyle-creep'], /lifestyle|creep|gaya hidup|makin boros|naik gaji|raise/i],
  ['zero-based-budget', OA['zero-based-budget'], /budget|anggaran|plan.*salary|bagi gaji|alokasi|daily plan|rencana keuangan|per hari/i],
  ['insurance-audit', OA['insurance-audit'], /insurance|asuransi|bpjs|premi/i],
  ['smart-split', OA['smart-split'], /split|patungan|bagi dua|share the bill|bayarin|nalangin/i],
  ['custom-report', OA['custom-report'], /report|laporan|rekap|summary of|ringkasan/i],
  ['smart-categorize', OA['smart-categorize'], /categor|kategori|recategor|uncategor/i],
  ['monthly-digest', OA['monthly-digest'], /this month|bulan ini|monthly|month so far|how am i doing|gimana keuangan/i],
  ['expense-optimizer', OA['expense-optimizer'], /save money|cut|hemat|kurangi|optimi[sz]e|cheaper|lebih murah|irit/i],
  ['year-end-summary', OA['year-end-summary'], /year|tahun ini|annual|tahunan|wrapped/i],
  ['import-transactions', OA['import-transactions'], /import|csv|statement|mutasi|rekening koran|bank export/i],
  ['cash-flow-forecast', OA['cash-flow-forecast'], /forecast|proyeksi|next month|bulan depan|cash ?flow|arus kas|will i have/i],
  ['runway-calculator', OA['runway-calculator'], /runway|how long.*last|bertahan berapa lama|tanpa gaji|resign|phk|jobless/i],
  ['break-even-calc', OA['break-even-calc'], /break.?even|balik modal|bep|modal usaha/i],
];
const keep = md => md.replace(/^---[\s\S]*?---\s*/, '').split(/\n(?=## )/).filter(s => !/^## (Wilson Tools Used|Without Wilson)/.test(s)).join('\n').trim();

/** Names of the (at most two) skills that fit this message, best match first. */
export function pickSkills(message) {
  return SKILLS.map(([name, , re]) => [name, (String(message).match(new RegExp(re.source, 'gi')) || []).length]).filter(([, n]) => n).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([name]) => name);
}
export function skillPrompt(names) {
  if (!names.length) return '';
  return '\nPlaybooks (Open Accountant skills, MIT). Follow the workflow where it fits, adapted to Folio: the Workspace JSON below is your only data source (Wilson tools such as transaction_search or spending_summary do not exist; compute from the workspace instead), money is IDR unless a record says otherwise, ignore US-only tax rules (IRS, 1099, state tax), keep tables short enough for a phone, and still answer in the reply format and through operations as the rules say.\n' +
    names.map(n => `--- ${n} ---\n${keep(SKILLS.find(s => s[0] === n)[1])}`).join('\n');
}
export const SKILL_NAMES = SKILLS.map(s => s[0]);
