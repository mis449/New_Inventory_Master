import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'fs';

const supabaseUrl = 'https://iyvbjmecoihcqfzyhkgq.supabase.co';
const supabaseAnonKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Iml5dmJqbWVjb2loY3Fmenloa2dxIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzczNDc4NjcsImV4cCI6MjA5MjkyMzg2N30.ikA5BC3m1bpQsMN3hRS61ONnlxU7zAIKhZiZqlxdjWE';

const supabase = createClient(supabaseUrl, supabaseAnonKey);

// Uses the local backup (inventory_summary_backup_2026-08-22.json) as the
// source of truth for WHICH rows to fix, so the affected set matches what
// was already reviewed/dry-run against the backup snapshot.
const rows = JSON.parse(readFileSync('./inventory_summary_backup_2026-08-22.json'));

const affected = rows.filter(r =>
  Number(r.opening_qty || 0) > 0 &&
  Number(r.purchase_qty || 0) === 0 &&
  Number(r.sales_qty || 0) === 0 &&
  Number(r.purchase_return_qty || 0) === 0 &&
  Number(r.sales_return_qty || 0) === 0 &&
  Number(r.closing_qty || 0) === Number(r.opening_qty || 0)
);

console.log('Affected rows to fix:', affected.length);

async function main() {
  if (process.argv[2] !== '--apply') {
    console.log('Dry run only. Re-run with --apply to perform the update.');
    return;
  }

  let updated = 0;
  let failed = 0;
  for (const row of affected) {
    const { error } = await supabase
      .from('inventory_summary')
      .update({ closing_qty: 0 })
      .eq('item_code', row.item_code);
    if (error) {
      console.error('Update failed for', row.item_code, error.message);
      failed++;
    } else {
      updated++;
    }
  }
  console.log('Updated:', updated, 'Failed:', failed);

  const { data: verify, error: verr } = await supabase
    .from('inventory_summary')
    .select('*')
    .eq('item_code', 'K206016')
    .maybeSingle();
  console.log('K206016 after fix:', verr || verify);
}

main();
