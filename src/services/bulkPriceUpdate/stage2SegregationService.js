import useDataStore from '../../store/dataStore';
import { cleanPrice, cleanItemCode, isLikelyNonItemRow } from './stage1ExtractionService';

/**
 * Fetches existing items from local store by item codes.
 */
async function fetchExistingItemsByCodes(codes = []) {
  if (!codes || codes.length === 0) return new Map();

  const itemMap = new Map();
  const codeSet = new Set(codes.map(c => cleanItemCode(c)).filter(Boolean));
  const localItems = useDataStore.getState().items || [];

  localItems.forEach(item => {
    const trimmedCode = cleanItemCode(item.ItemCode || item.code);
    if (trimmedCode && codeSet.has(trimmedCode)) {
      itemMap.set(trimmedCode, item);
    }
  });

  return itemMap;
}

/**
 * Checks if a row is a repeated table header row (e.g. repeating on pages 2..231).
 */
function isHeaderRow(rawData, item_code_col, item_name_col, price_col) {
  const code = String(rawData[item_code_col] || '').trim().toLowerCase();
  const name = String(rawData[item_name_col] || '').trim().toLowerCase();
  const price = String(rawData[price_col] || '').trim().toLowerCase();

  // Price header text (e.g. "New MRP", "MRP w.e.f.", "Price", "Rate")
  if (/mrp|price|rate|w\.e\.f|segment/i.test(price)) return true;

  // Code header text (e.g. "SKU Code", "Item Code", "Product Code", "Cat No")
  if (code && (/sku|item\s*code|^code$|product\s*code|cat\s*no|part\s*no/i.test(code) || code === (item_code_col || '').toLowerCase())) {
    return true;
  }

  // Name header text (e.g. "Description", "Item Name", "Particulars")
  if (name && (/^description$|^item\s*name$|^particulars$/i.test(name) || name === (item_name_col || '').toLowerCase())) {
    return true;
  }

  return false;
}

/**
 * Segregates normalized file rows into:
 * - safe: code exists in DB, single occurrence OR multiple occurrences with identical price
 * - conflicting: code repeated in file with differing prices
 * - newItems: code does not exist in DB
 * - excluded: invalid price, missing code, or non-item row with reasons
 * 
 * Accurately merges wrapped/multi-line descriptions into the parent item row
 * and filters repeated page headers and footers across multi-page documents.
 */
export async function segregateRows({
  rows = [],
  columnMapping = {},
  defaultBrand = '',
  onProgress = () => {}
}) {
  const { item_code_col, item_name_col, price_col, brand_col } = columnMapping;

  const validRows = [];
  const excluded = [];

  // Step 1: Intelligent Line Merging & Repeated Header Filtering
  let currentItem = null;

  for (const row of rows) {
    const rawData = row.row_data || {};
    const rawCode = String(rawData[item_code_col] || '').trim();
    const rawName = String(rawData[item_name_col] || '').trim();
    const rawPrice = rawData[price_col];
    const rawBrand = brand_col ? String(rawData[brand_col] || '').trim() : '';

    // 1. Detect and discard repeated table headers silently (on pages 1..231)
    if (isHeaderRow(rawData, item_code_col, item_name_col, price_col)) {
      continue;
    }

    // 2. Detect likely non-item footer/total rows
    if (isLikelyNonItemRow(rawData, item_code_col, item_name_col, price_col)) {
      // If it's a page number footer (e.g. "Page 15 of 231"), discard silently
      if (/^page\s*\d+/i.test(rawCode) || /^page\s*\d+/i.test(rawName)) {
        continue;
      }
      excluded.push({
        page: row.page,
        raw_line: row.raw_line,
        raw_code: rawCode || '',
        raw_name: rawName || '',
        raw_price: rawPrice || '',
        reason: 'Flagged as non-item row (Header/Footer/Total)'
      });
      continue;
    }

    const code = cleanItemCode(rawCode);
    const parsedPrice = cleanPrice(rawPrice);

    // 3. CASE A: Wrapped line (No item code on this line, belongs to row above)
    if (!code) {
      // If we have an active item above and this line contains continuation text:
      if (currentItem && (rawName || rawBrand || rawPrice)) {
        if (rawName) {
          currentItem.item_name = currentItem.item_name
            ? `${currentItem.item_name} ${rawName}`
            : rawName;
        }
        if (rawBrand && !currentItem.brand) {
          currentItem.brand = rawBrand;
        }
        // If the parent item was missing a price and this line has it:
        if (currentItem.new_price === null && parsedPrice !== null) {
          currentItem.new_price = parsedPrice;
        }
        // Successfully merged into the row above! Do NOT exclude!
        continue;
      } else {
        // Line has no code, no active item, and no text (e.g. blank line)
        if (!rawName && parsedPrice === null) {
          continue;
        }
        // Truly orphan row
        excluded.push({
          page: row.page,
          raw_line: row.raw_line,
          raw_code: '',
          raw_name: rawName || '',
          raw_price: rawPrice || '',
          reason: 'Missing item code'
        });
        continue;
      }
    }

    // 4. CASE B: Line has a valid code
    if (parsedPrice === null) {
      // Might be a code line whose price is on the next line
      currentItem = {
        page: row.page,
        raw_line: row.raw_line,
        item_code: code,
        item_name: rawName,
        brand: rawBrand || defaultBrand || '',
        new_price: null,
        raw_price_str: String(rawPrice || '')
      };
      validRows.push(currentItem);
      continue;
    }

    // Normal valid item row with both code and price
    currentItem = {
      page: row.page,
      raw_line: row.raw_line,
      item_code: code,
      item_name: rawName,
      brand: rawBrand || defaultBrand || '',
      new_price: parsedPrice
    };
    validRows.push(currentItem);
  }

  // Final check: filter out items that genuinely never had a valid price
  const finalizedRows = [];
  for (const item of validRows) {
    if (item.new_price === null) {
      excluded.push({
        page: item.page,
        raw_line: item.raw_line,
        raw_code: item.item_code,
        raw_name: item.item_name || '',
        raw_price: item.raw_price_str || '',
        reason: `Invalid or negative price: "${item.raw_price_str || ''}"`
      });
    } else {
      finalizedRows.push(item);
    }
  }

  // Step 2: Fetch existing DB items for all unique valid codes in chunks
  const uniqueCodes = Array.from(new Set(finalizedRows.map(r => r.item_code)));
  if (onProgress) onProgress({ phase: 'fetching_db', count: uniqueCodes.length });

  const existingDbItemsMap = await fetchExistingItemsByCodes(uniqueCodes);

  // Step 3: Group rows by item_code to detect duplicates within the file
  const groupedByCode = new Map();
  for (const row of finalizedRows) {
    if (!groupedByCode.has(row.item_code)) {
      groupedByCode.set(row.item_code, []);
    }
    groupedByCode.get(row.item_code).push(row);
  }

  const safe = [];
  const conflicting = [];
  const newItems = [];

  for (const [code, occurrences] of groupedByCode.entries()) {
    const dbItem = existingDbItemsMap.get(code);
    const prices = Array.from(new Set(occurrences.map(o => o.new_price)));

    if (dbItem) {
      // Code exists in DB
      if (prices.length === 1) {
        // Appears once OR repeated with identical price -> Safe
        const primary = occurrences[0];
        safe.push({
          item_code: code,
          item_name: primary.item_name || dbItem.ItemName || code,
          brand: primary.brand || dbItem.ITMBrandName || defaultBrand,
          old_price: dbItem.ItmQtyRate !== null ? Number(dbItem.ItmQtyRate) : null,
          new_price: primary.new_price,
          type: 'safe',
          occurrences_count: occurrences.length,
          page: primary.page,
          raw_line: primary.raw_line
        });
      } else {
        // Repeated with different prices -> Conflicting
        conflicting.push({
          item_code: code,
          item_name: occurrences[0].item_name || dbItem.ItemName || code,
          brand: occurrences[0].brand || dbItem.ITMBrandName || defaultBrand,
          db_price: dbItem.ItmQtyRate !== null ? Number(dbItem.ItmQtyRate) : null,
          occurrences: occurrences.map(occ => ({
            page: occ.page,
            raw_line: occ.raw_line,
            price: occ.new_price,
            name: occ.item_name,
            brand: occ.brand
          }))
        });
      }
    } else {
      // Code does not exist in DB -> New Item
      if (prices.length === 1) {
        const primary = occurrences[0];
        newItems.push({
          item_code: code,
          item_name: primary.item_name || code,
          brand: primary.brand || defaultBrand,
          old_price: null,
          new_price: primary.new_price,
          type: 'new item',
          page: primary.page,
          raw_line: primary.raw_line
        });
      } else {
        // Multiple differing prices for a new item -> Treat as conflicting so user selects one
        conflicting.push({
          item_code: code,
          item_name: occurrences[0].item_name || code,
          brand: occurrences[0].brand || defaultBrand,
          db_price: null,
          isNewItem: true,
          occurrences: occurrences.map(occ => ({
            page: occ.page,
            raw_line: occ.raw_line,
            price: occ.new_price,
            name: occ.item_name,
            brand: occ.brand
          }))
        });
      }
    }
  }

  return {
    safe,
    conflicting,
    newItems,
    excluded,
    totalProcessed: rows.length,
    finalItemCount: finalizedRows.length
  };
}
