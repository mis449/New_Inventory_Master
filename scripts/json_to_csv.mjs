import { readFileSync, writeFileSync } from 'fs';

function toCsvValue(v) {
  if (v === null || v === undefined) return '';
  const s = typeof v === 'object' ? JSON.stringify(v) : String(v);
  if (/[",\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
  return s;
}

function jsonToCsv(rows) {
  if (rows.length === 0) return '';
  const headers = Object.keys(rows[0]);
  const lines = [headers.join(',')];
  for (const row of rows) {
    lines.push(headers.map(h => toCsvValue(row[h])).join(','));
  }
  return lines.join('\n');
}

const files = [
  'inventory_summary_backup_2026-08-22.json',
  'item_backup_2026-08-22.json'
];

for (const file of files) {
  const rows = JSON.parse(readFileSync(`./${file}`));
  const csv = jsonToCsv(rows);
  const outFile = file.replace('.json', '.csv');
  writeFileSync(`./${outFile}`, csv);
  console.log('Wrote', outFile, '(', rows.length, 'rows )');
}
