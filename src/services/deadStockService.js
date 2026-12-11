import useDataStore from '../store/dataStore';

let cachedEnrichedStock = null;

async function fetchEnrichedStockBase(forceRefresh = false) {
  if (!forceRefresh && cachedEnrichedStock && cachedEnrichedStock.length > 0) return cachedEnrichedStock;
  const state = useDataStore.getState();
  let summary = state.inventorySummary || [];
  if (summary.length === 0) {
    try {
      summary = JSON.parse(localStorage.getItem('ims_inventory_summary') || '[]');
    } catch (_) {
      summary = [];
    }
  }
  const items = state.items || [];
  const catalogMap = new Map(
    items.map(i => [String(i.ItemCode || i.code || '').trim().toLowerCase(), i])
  );

  const enriched = summary
    .filter(s => Number(s.closing_qty ?? 0) > 0)
    .map(s => {
      const rawCode = String(s.item_code || '').trim();
      const catalogItem = catalogMap.get(rawCode.toLowerCase()) || {};
      const qty = Number(s.closing_qty ?? 0);
      const days = s.daysSince ?? -1;
      const status =
        days >= 0 && days <= 90
          ? 'Fast Moving'
          : days > 90 && days <= 180
          ? 'Slow Moving'
          : 'Dead Stock';
      const statusColor =
        status === 'Fast Moving'
          ? 'bg-emerald-100 text-emerald-700'
          : status === 'Slow Moving'
          ? 'bg-amber-100 text-amber-700'
          : 'bg-rose-100 text-rose-700';
      return {
        id: catalogItem.id || catalogItem.ItmID || rawCode,
        ItemCode: rawCode,
        code: rawCode,
        ItemName: catalogItem.ItemName || catalogItem.name || s.ItemName || rawCode,
        BrandName: catalogItem.BrandName || catalogItem.ITMBrandName || s.BrandName || '-',
        Category: catalogItem.Category || catalogItem.category || '',
        currentStock: qty,
        stock: qty,
        lastSaleDateStr: s.lastSaleDate || '-',
        daysSinceLastSale: days,
        status,
        statusColor,
        rowColor: status === 'Fast Moving' ? 'bg-emerald-50/40 hover:bg-emerald-50' : status === 'Slow Moving' ? 'bg-amber-50/40 hover:bg-amber-50' : 'bg-red-50 hover:bg-red-100/80'
      };
    });

  cachedEnrichedStock = enriched;
  return enriched;
}

export async function getDeadStockSummaryCounts() {
  const all = await fetchEnrichedStockBase();
  return {
    total: all.length,
    fast: all.filter(i => i.status === 'Fast Moving').length,
    slow: all.filter(i => i.status === 'Slow Moving').length,
    dead: all.filter(i => i.status === 'Dead Stock').length
  };
}

export async function getDeadStockBrands(forceRefresh = false) {
  const allStocked = await fetchEnrichedStockBase(forceRefresh);
  const brands = new Set();
  allStocked.forEach(item => {
    const b = (item.BrandName || '').trim();
    if (b && b !== '-') brands.add(b);
  });
  return ['All', ...Array.from(brands).sort()];
}

export async function getDeadStockItems({
  page = 1,
  limit = 100,
  searchQuery = '',
  brand = 'All',
  type = 'All',
  forceRefresh = false
} = {}) {
  const allStocked = await fetchEnrichedStockBase(forceRefresh);
  const cleanSearch = (searchQuery || '').trim().toLowerCase();
  const cleanBrand = (brand || 'All').trim();
  const cleanType = (type || 'All').trim();

  const filtered = allStocked.filter(item => {
    if (cleanBrand !== 'All' && item.BrandName !== cleanBrand) return false;
    if (cleanType !== 'All' && item.status.toLowerCase() !== cleanType.toLowerCase()) return false;
    if (cleanSearch) {
      const codeMatch = (item.ItemCode || '').toLowerCase().includes(cleanSearch);
      const nameMatch = (item.ItemName || '').toLowerCase().includes(cleanSearch);
      if (!codeMatch && !nameMatch) return false;
    }
    return true;
  });

  const total = filtered.length;
  const totalPages = Math.ceil(total / limit) || 1;
  const validPage = Math.max(1, Math.min(page, totalPages));
  const offset = (validPage - 1) * limit;

  return {
    data: filtered.slice(offset, offset + limit),
    allFilteredForExport: filtered,
    total,
    page: validPage,
    limit,
    totalPages
  };
}

export function invalidateDeadStockCache() {
  cachedEnrichedStock = null;
}
