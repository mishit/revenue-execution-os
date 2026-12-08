// Reads an Excel or CSV file and turns its rows into people, using the columns chosen on screen.
import { readLinks, nameFromPath } from './bulk-add';
import { CONNECTION, OPEN_PROFILE, allStatuses, daysFromToday, profiles, startingStatus, statusLabel } from './stages';

export type Cell = string | number | boolean | Date | null;
export type Sheet = { sheet: string; data: Cell[][] };

/** Commas, semicolons or tabs, with quoted cells that may hold separators and line breaks. */
export function parseCsv(text: string) {
  const source = text.replace(/^﻿/, '');
  const firstLine = source.split(/\r?\n/, 1)[0];
  const separator = [',', ';', '\t'].map(s => [s, firstLine.split(s).length] as const).sort((a, b) => b[1] - a[1])[0][0];
  const rows: string[][] = [];
  let row: string[] = [], cell = '', quoted = false;
  for (let i = 0; i < source.length; i++) {
    const c = source[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (source[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (c === '"' && !cell) quoted = true;
    else if (c === separator) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && source[i + 1] === '\n') i++;
      rows.push([...row, cell]); row = []; cell = '';
    } else cell += c;
  }
  if (cell || row.length) rows.push([...row, cell]);
  return rows;
}

const filled = (row: Cell[]) => row.some(cell => cell !== null && String(cell).trim() !== '');

/** Every sheet that has a header row and at least one row under it. */
export async function readFile(file: File): Promise<Sheet[]> {
  const name = file.name.toLowerCase();
  let sheets: Sheet[];
  if (name.endsWith('.xlsx')) {
    const { default: read } = await import('read-excel-file/browser');
    sheets = await read(file) as Sheet[];
  } else if (/\.(csv|tsv|txt)$/.test(name)) sheets = [{ sheet: file.name, data: parseCsv(await file.text()) }];
  else throw new Error('Choose an .xlsx or .csv file. For an older .xls file, open it and save it as .xlsx first.');
  return sheets.map(s => ({ ...s, data: s.data.filter(filled) })).filter(s => s.data.length > 1);
}

export const fields = [
  { key: 'link', label: 'LinkedIn URL', guess: [/linked ?in/i, /profile.*(url|link)/i, /^(url|link)$/i] },
  { key: 'name', label: 'Full name', guess: [/^(full ?)?name$/i, /^(prospect|contact|lead|person)( name)?$/i, /^decision[ -]?maker( name)?$/i] },
  { key: 'first', label: 'First name', guess: [/^first ?name$/i] },
  { key: 'last', label: 'Last name', guess: [/^(last ?name|surname)$/i] },
  { key: 'title', label: 'Job title (goes in the note)', guess: [/title|designation|headline|position/i] },
  { key: 'company', label: 'Company (goes in the note)', guess: [/company|organi[sz]ation/i] },
  { key: 'note', label: 'Note', guess: [/^why ?now$/i, /note|comment|remark/i] },
  { key: 'opener', label: 'LinkedIn opener (first message)', guess: [/opener|ice ?breaker|first ?(message|dm)/i] },
  { key: 'type', label: 'Outreach type', guess: [/type/i] },
  { key: 'profile', label: 'Sent from', guess: [/sent ?from|account|sender/i] },
  { key: 'date', label: 'Date sent', guess: [/^date$|sent ?(on|date)|date ?sent/i] },
  { key: 'status', label: 'Status', guess: [/status|stage/i] },
] as const;

export type Field = typeof fields[number]['key'];
export type Mapping = Partial<Record<Field, number>>;

const readType = (text: string) => /open|inmail/i.test(text) ? OPEN_PROFILE : /connect|request/i.test(text) ? CONNECTION : undefined;
const readAccount = (text: string) => /mum|mom|mother/i.test(text) ? profiles[1] : /personal|^(me|my|mine|self)\b/i.test(text) ? profiles[0] : undefined;
const readStatus = (text: string) => { const wanted = statusLabel(text).toLowerCase(); return allStatuses.find(s => s.toLowerCase() === wanted); };
/** A column called "Funding Stage" or "Trigger Type" is only used if its values mean something here. */
const understood: Partial<Record<string, (text: string) => unknown>> = { type: readType, profile: readAccount, status: readStatus };

/** Matches columns to fields by their headings. */
export function guessMapping(headings: string[], data: Cell[][]) {
  const mapping: Mapping = {};
  const taken = new Set<number>();
  const take = (field: Field, column: number) => { if (column >= 0) { mapping[field] = column; taken.add(column); } };
  // The column that actually holds profile links beats any heading.
  take('link', headings.map((_, i) => data.slice(1, 21).filter(row => /linkedin\.com\/in\//i.test(String(row[i] ?? ''))).length).reduce((best, count, i, all) => count > (all[best] || 0) ? i : best, -1));
  for (const field of fields) {
    if (mapping[field.key] !== undefined) continue;
    for (const pattern of field.guess) {
      const read = understood[field.key];
      const column = headings.findIndex((h, i) => !taken.has(i) && pattern.test(h.trim()) && (!read || data.slice(1, 21).some(row => read(String(row[i] ?? '').trim()))));
      if (column >= 0) { take(field.key, column); break; }
    }
  }
  return mapping;
}

const pad = (n: number) => String(n).padStart(2, '0');
const months = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** An Excel date, 2026-12-08, 08/12/2026 (day first) or 8 Dec 2026. Anything else, or a future day, is not used. */
export function readDate(value: Cell) {
  let year = 0, month = 0, day = 0, match: RegExpMatchArray | null;
  const text = String(value ?? '').trim();
  if (value instanceof Date) [year, month, day] = [value.getUTCFullYear(), value.getUTCMonth() + 1, value.getUTCDate()];
  else if ((match = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) [year, month, day] = [+match[1], +match[2], +match[3]];
  else if ((match = text.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/))) [day, month, year] = [+match[1], +match[2], +match[3] < 100 ? 2000 + +match[3] : +match[3]];
  else if ((match = text.match(/^(\d{1,2})[ -]([a-z]{3})[a-z]*[ ,-]+(\d{4})$/i))) [day, month, year] = [+match[1], months.indexOf(match[2].toLowerCase()) + 1, +match[3]];
  else if ((match = text.match(/^([a-z]{3})[a-z]* (\d{1,2}),? (\d{4})$/i))) [month, day, year] = [months.indexOf(match[1].toLowerCase()) + 1, +match[2], +match[3]];
  const real = new Date(Date.UTC(year, month - 1, day));
  if (!year || real.getUTCMonth() !== month - 1 || real.getUTCDate() !== day) return '';
  const result = `${year}-${pad(month)}-${pad(day)}`;
  return result <= daysFromToday(0) ? result : '';
}

export type Defaults = { outreachType: string; profile: string; sentOn: string };
export type Person = { name: string; linkedinUrl: string; notes?: string; opener?: string; outreachType: string; profile: string; sentOn: string; status: string };

/** Rows without a profile link are left out. A value that cannot be understood takes the default and is counted. */
export function toPeople(rows: Cell[][], mapping: Mapping, defaults: Defaults) {
  const people: Person[] = [];
  let noLink = 0, defaulted = 0;
  for (const row of rows) {
    const cell = (field: Field) => mapping[field] === undefined ? '' : String(row[mapping[field]!] ?? '').trim();
    const linkedinUrl = readLinks(cell('link')).people[0]?.linkedinUrl;
    if (!linkedinUrl) { noLink += 1; continue; }
    let unclear = false;
    const choose = (text: string, match: string | undefined, fallback: string) => {
      if (text && !match) unclear = true;
      return match || fallback;
    };
    const type = cell('type');
    const outreachType = choose(type, readType(type), defaults.outreachType);
    const from = cell('profile');
    const profile = choose(from, readAccount(from), defaults.profile);
    const sentOn = choose(cell('date'), mapping.date === undefined ? '' : readDate(row[mapping.date]), defaults.sentOn);
    const status = choose(cell('status'), readStatus(cell('status')), startingStatus[outreachType]);
    if (unclear) defaulted += 1;
    const notes = [cell('title'), cell('company'), cell('note')].filter(Boolean).join(' · ').slice(0, 300);
    const name = (cell('name') || [cell('first'), cell('last')].filter(Boolean).join(' ')).slice(0, 80) || nameFromPath(linkedinUrl);
    const opener = cell('opener').slice(0, 1000);
    people.push({ name, linkedinUrl, ...(notes ? { notes } : {}), ...(opener ? { opener } : {}), outreachType, profile, sentOn, status });
  }
  return { people, noLink, defaulted };
}
