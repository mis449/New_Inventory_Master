import { createClient } from '@supabase/supabase-js';
import XLSX from 'xlsx';

const supabaseUrl = 'https://iyvbjmecoihcqfzyhkgq.supabase.co';
const supabaseAnonKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Iml5dmJqbWVjb2loY3Fmenloa2dxIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzczNDc4NjcsImV4cCI6MjA5MjkyMzg2N30.ikA5BC3m1bpQsMN3hRS61ONnlxU7zAIKhZiZqlxdjWE';

const supabase = createClient(supabaseUrl, supabaseAnonKey);

const wb = XLSX.readFile('/home/gojosatoru/Downloads/Item_Details_huliot (1).xlsx');
const sheet = wb.Sheets[wb.SheetNames[0]];
const rows = XLSX.utils.sheet_to_json(sheet, { defval: '' });
const affected = rows.filter(r => r['ACTUAL STOCK'] !== '' && r['ACTUAL STOCK'] !== null && r['ACTUAL STOCK'] !== undefined);

console.log('Rows to apply:', affected.length);

async function main() {
  if (process.argv[2] !== '--apply') {
    console.log(affected.map(r => `${r['Item Code']}: opening ${r['Opening Stock']} -> ${r['ACTUAL STOCK']}`).join('\n'));
    console.log('\nDry run only. Re-run with --apply to perform the update.');
    return;
  }

  let itemUpdated = 0, itemFailed = 0, summaryUpdated = 0, summaryFailed = 0;

  for (const r of affected) {
    const code = r['Item Code'].toString().trim();
    const actual = Number(r['ACTUAL STOCK']);

    const { error: itemErr } = await supabase
      .from('item')
      .update({ stock: actual })
      .eq('ItemCode', code);
    if (itemErr) { console.error('item update failed for', code, itemErr.message); itemFailed++; }
    else itemUpdated++;

    const { error: sumErr } = await supabase
      .from('inventory_summary')
      .update({
        opening_qty: 0,
        purchase_qty: 0,
        sales_qty: 0,
        purchase_return_qty: 0,
        sales_return_qty: 0,
        closing_qty: 0
      })
      .eq('item_code', code);
    if (sumErr) { console.error('inventory_summary update failed for', code, sumErr.message); summaryFailed++; }
    else summaryUpdated++;
  }

  console.log('item table: updated', itemUpdated, 'failed', itemFailed);
  console.log('inventory_summary table: updated', summaryUpdated, 'failed', summaryFailed);

  const { data: verify } = await supabase.from('item').select('ItemCode, stock').eq('ItemCode', 'K206016').maybeSingle();
  const { data: verifySum } = await supabase.from('inventory_summary').select('*').eq('item_code', 'K206016').maybeSingle();
  console.log('K206016 item after fix:', verify);
  console.log('K206016 inventory_summary after fix:', verifySum);
}

main();
