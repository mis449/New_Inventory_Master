import { createClient } from '@supabase/supabase-js';
import { writeFileSync } from 'fs';

const supabaseUrl = 'https://iyvbjmecoihcqfzyhkgq.supabase.co';
const supabaseAnonKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Iml5dmJqbWVjb2loY3Fmenloa2dxIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzczNDc4NjcsImV4cCI6MjA5MjkyMzg2N30.ikA5BC3m1bpQsMN3hRS61ONnlxU7zAIKhZiZqlxdjWE';

const supabase = createClient(supabaseUrl, supabaseAnonKey);

async function main() {
  let allRows = [];
  let from = 0;
  const pageSize = 1000;
  while (true) {
    const { data, error } = await supabase
      .from('inventory_summary')
      .select('*')
      .range(from, from + pageSize - 1);
    if (error) {
      console.error('Select error:', error);
      process.exit(1);
    }
    allRows = allRows.concat(data);
    if (!data || data.length < pageSize) break;
    from += pageSize;
  }

  const outPath = `./inventory_summary_backup_2026-08-22.json`;
  writeFileSync(outPath, JSON.stringify(allRows, null, 2));
  console.log('Backed up', allRows.length, 'rows to', outPath);
}

main();
