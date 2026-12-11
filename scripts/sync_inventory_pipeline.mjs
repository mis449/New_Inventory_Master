import { createClient } from '@supabase/supabase-js';

const supabaseUrl = 'https://iyvbjmecoihcqfzyhkgq.supabase.co';
const supabaseAnonKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Iml5dmJqbWVjb2loY3Fmenloa2dxIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzczNDc4NjcsImV4cCI6MjA5MjkyMzg2N30.ikA5BC3m1bpQsMN3hRS61ONnlxU7zAIKhZiZqlxdjWE';

const supabase = createClient(supabaseUrl, supabaseAnonKey);

const isApply = process.argv.includes('--apply');

async function runPipeline() {
  console.log(`=== FULL INVENTORY SYNC & RECONCILIATION PIPELINE === [Mode: ${isApply ? 'APPLY CHANGES' : 'DRY RUN'}]`);

  // 1. Fetch document tables to aggregate real transactions
  console.log('Fetching document tables (invoices, purchases, sales returns, purchase returns, stock in)...');
  const [
    { data: invoices },
    { data: purchases },
    { data: salesReturns },
    { data: purchaseReturns },
    { data: stockIns },
    { data: allItems }
  ] = await Promise.all([
    supabase.from('invoice').select('*'),
    supabase.from('purchases').select('*'),
    supabase.from('sales_returns').select('*'),
    supabase.from('purchase_returns').select('*'),
    supabase.from('stock_in').select('*'),
    supabase.from('item').select('id, ItemCode, ItemName, ITMBrandName, opening_qty, stock, current_stock')
  ]);

  console.log(`Loaded ${allItems ? allItems.length : 0} items from item table.`);

  // Create summary map
  const summaryMap = {};
  const itemLookup = new Map();
  (allItems || []).forEach(i => {
    const code = (i.ItemCode || '').toString().trim();
    if (code) itemLookup.set(code.toLowerCase(), i);
  });

  const getSummaryObj = (codeStr) => {
    if (!codeStr) return null;
    const key = String(codeStr).trim().toLowerCase();
    if (!summaryMap[key]) {
      const matchedItem = itemLookup.get(key);
      summaryMap[key] = {
        item_code: String(codeStr).trim(),
        item_name: matchedItem ? (matchedItem.ItemName || String(codeStr).trim()) : String(codeStr).trim(),
        category: '',
        brand: matchedItem ? (matchedItem.ITMBrandName || '') : '',
        opening_qty: 0,
        purchase_qty: 0,
        sales_qty: 0,
        purchase_return_qty: 0,
        sales_return_qty: 0,
        stock_in_qty: 0,
        closing_qty: 0
      };
    }
    return summaryMap[key];
  };

  // Process Sales (Invoices)
  (invoices || []).forEach(inv => {
    if (inv.status !== 'Cancelled') {
      const itemsList = inv.details?.items || inv.items || [];
      itemsList.forEach(i => {
        const code = i.itemCode || i.code || i.item_code;
        const qty = Number(i.quantity) || 0;
        const obj = getSummaryObj(code);
        if (obj && qty) {
          obj.sales_qty += qty;
          obj.closing_qty -= qty;
        }
      });
    }
  });

  // Process Purchases
  (purchases || []).forEach(pur => {
    if (pur.status !== 'Cancelled') {
      const itemsList = pur.details?.items || pur.items || [];
      itemsList.forEach(i => {
        const code = i.itemCode || i.code || i.item_code;
        const qty = Number(i.quantity) || 0;
        const obj = getSummaryObj(code);
        if (obj && qty) {
          obj.purchase_qty += qty;
          obj.closing_qty += qty;
        }
      });
    }
  });

  // Process Sales Returns
  (salesReturns || []).forEach(sr => {
    if (sr.status !== 'Cancelled') {
      const itemsList = sr.details?.items || sr.items || [];
      itemsList.forEach(i => {
        const code = i.itemCode || i.code || i.item_code;
        const qty = Number(i.quantity) || 0;
        const obj = getSummaryObj(code);
        if (obj && qty) {
          obj.sales_return_qty += qty;
          obj.closing_qty += qty;
        }
      });
    }
  });

  // Process Purchase Returns
  (purchaseReturns || []).forEach(pr => {
    if (pr.status !== 'Cancelled') {
      const itemsList = pr.details?.items || pr.items || [];
      itemsList.forEach(i => {
        const code = i.itemCode || i.code || i.item_code;
        const qty = Number(i.quantity) || 0;
        const obj = getSummaryObj(code);
        if (obj && qty) {
          obj.purchase_return_qty += qty;
          obj.closing_qty -= qty;
        }
      });
    }
  });

  // Process Stock In
  (stockIns || []).forEach(si => {
    const obj = getSummaryObj(si.item_code);
    const qty = Number(si.qty) || 0;
    if (obj && qty) {
      obj.stock_in_qty += qty;
      obj.closing_qty += qty;
    }
  });

  // Seed remaining catalog items into summaryMap so every item has a row
  (allItems || []).forEach(i => {
    getSummaryObj(i.ItemCode);
  });

  const summaryList = Object.values(summaryMap);
  console.log(`Generated ${summaryList.length} summary rows.`);
  const sample110 = summaryMap['110.792.00.1'];
  console.log('Sample summary for 110.792.00.1:', sample110);

  if (!isApply) {
    console.log('\nDRY RUN completed. Run node sync_inventory_pipeline.mjs --apply to commit updates to database.');
    return;
  }

  // 2. Re-populate inventory_summary table in Supabase (exact schema: no stock_in_qty column)
  console.log('Re-populating inventory_summary table in Supabase...');
  const CHUNK_SIZE = 400;
  for (let i = 0; i < summaryList.length; i += CHUNK_SIZE) {
    const chunk = summaryList.slice(i, i + CHUNK_SIZE).map(s => ({
      item_code: s.item_code,
      item_name: s.item_name,
      category: s.category || '',
      brand: s.brand || '',
      opening_qty: 0,
      purchase_qty: s.purchase_qty,
      sales_qty: s.sales_qty,
      purchase_return_qty: s.purchase_return_qty,
      sales_return_qty: s.sales_return_qty,
      closing_qty: s.closing_qty
    }));

    const { error } = await supabase
      .from('inventory_summary')
      .upsert(chunk, { onConflict: 'item_code' });
    if (error) console.error('Error upserting inventory_summary chunk:', error.message);
  }

  console.log('inventory_summary table re-populated successfully!');

  // 3. Update public.item.current_stock = opening_qty + closing_qty
  console.log('Updating public.item.current_stock for all items...');
  let updatedCount = 0;
  for (let i = 0; i < allItems.length; i += CHUNK_SIZE) {
    const chunk = allItems.slice(i, i + CHUNK_SIZE);
    for (const item of chunk) {
      const codeKey = (item.ItemCode || '').toString().trim().toLowerCase();
      const summary = summaryMap[codeKey];
      const opening = Number(item.opening_qty ?? item.stock ?? 0);
      const netMove = summary ? Number(summary.closing_qty || 0) : 0;
      const calculatedCurrent = Number((opening + netMove).toFixed(2));

      const { error } = await supabase
        .from('item')
        .update({ stock: opening, current_stock: calculatedCurrent })
        .eq('id', item.id);
      
      if (!error) updatedCount++;
    }
  }

  console.log(`Updated current_stock on ${updatedCount} rows in public.item table.`);
  console.log('=== PIPELINE SYNC FINISHED SUCCESSFULLY ===');
}

runPipeline().catch(console.error);
