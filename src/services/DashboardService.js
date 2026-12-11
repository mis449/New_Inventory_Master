import useDataStore from '../store/dataStore';
import { matchesSearchQuery } from '../utils/searchUtils';

const mapItemWithSummary = (row, summaryMap) => {
  const codeKey = (row.ItemCode || row.code || '').toString().trim().toLowerCase();
  const tracker = summaryMap.get(codeKey) || {};
  const currentQty = Number(tracker.closing_qty ?? tracker.current_qty ?? row.StockQty ?? 0);
  const stockLevelVal = currentQty >= 50 ? 'Stock Full' : 'Stock Low';

  return {
    ...row,
    ItmID: row.ItmID || row.id,
    code: row.ItemCode || row.code,
    name: row.ItemName || row.name,
    brand: row.BrandName || row.ITMBrandName || row.brand || '',
    BrandName: row.BrandName || row.ITMBrandName || row.brand || '',
    MRP: Number(row.MRP ?? row.ItmQtyRate ?? 0),
    Thumbnail: row.Thumbnail || row.product_image_url || '',
    openingQty: Number(tracker.opening_qty ?? row.opening_qty ?? 0),
    purchaseQty: Number(tracker.purchase_qty ?? 0),
    stockInQty: Number(tracker.stock_in_qty ?? 0),
    salesQty: Number(tracker.sales_qty ?? 0),
    purchaseReturnQty: Number(tracker.purchase_return_qty ?? 0),
    salesReturnQty: Number(tracker.sales_return_qty ?? 0),
    currentQty,
    stockLevel: stockLevelVal
  };
};

export const fetchDashboardItems = async ({
  page = 1,
  limit = 50,
  searchQuery = '',
  brand = '',
  stockLevel = ''
} = {}) => {
  const state = useDataStore.getState();
  const summaryMap = new Map(
    (state.inventorySummary || []).map(s => [String(s.item_code || '').trim().toLowerCase(), s])
  );

  let items = (state.items || []).map(row => mapItemWithSummary(row, summaryMap));

  if (brand && brand !== 'All Brands') {
    items = items.filter(i => i.BrandName === brand);
  }
  if (searchQuery && searchQuery.trim()) {
    items = items.filter(i => matchesSearchQuery(i, searchQuery, ['ItemCode', 'ItemName', 'BrandName']));
  }
  if (stockLevel === 'Stock Full') {
    items = items.filter(i => i.currentQty >= 50);
  } else if (stockLevel === 'Stock Low') {
    items = items.filter(i => i.currentQty < 50 && i.currentQty > 0);
  }

  const from = (page - 1) * limit;
  return {
    items: items.slice(from, from + limit),
    totalCount: items.length
  };
};

export const fetchDashboardKPIs = async (brand = null) => {
  const selectedBrand = brand && brand !== 'All Brands' ? brand : null;
  const state = useDataStore.getState();
  const items = state.items || [];
  const summaryMap = new Map(
    (state.inventorySummary || []).map(s => [String(s.item_code || '').trim().toLowerCase(), s])
  );

  const allItemsTotalMrp = items.reduce((sum, i) => sum + Number(i.MRP ?? i.ItmQtyRate ?? 0), 0);
  const scoped = selectedBrand
    ? items.filter(i => (i.BrandName || i.ITMBrandName) === selectedBrand)
    : items;

  let lowStockAlerts = 0;
  let brandTotalValue = 0;

  scoped.forEach(i => {
    const key = String(i.ItemCode || i.code || '').trim().toLowerCase();
    const qty = Number(summaryMap.get(key)?.closing_qty ?? i.StockQty ?? 0);
    if (qty > 0 && qty < 50) lowStockAlerts++;
    brandTotalValue += Number(i.MRP ?? i.ItmQtyRate ?? 0);
  });

  return {
    totalProducts: scoped.length,
    lowStockAlerts,
    allItemsTotalMrp,
    brandTotalValue: selectedBrand ? brandTotalValue : null
  };
};

export const fetchDistinctBrands = async () => {
  const items = useDataStore.getState().items || [];
  const brands = Array.from(
    new Set(items.map(i => (i.BrandName || i.ITMBrandName || '').trim()).filter(b => b && b !== '-'))
  ).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
  return brands;
};

export const searchExportItems = async (query) => {
  if (!query || !query.trim()) return [];
  const state = useDataStore.getState();
  const summaryMap = new Map(
    (state.inventorySummary || []).map(s => [String(s.item_code || '').trim().toLowerCase(), s])
  );
  return (state.items || [])
    .filter(i => matchesSearchQuery(i, query, ['ItemCode', 'ItemName', 'BrandName']))
    .slice(0, 15)
    .map(row => mapItemWithSummary(row, summaryMap));
};

export const fetchItemsForExport = async ({ codes = [], brand = '', stockLevel = '', searchQuery = '', limit = 1000 } = {}) => {
  const state = useDataStore.getState();
  const summaryMap = new Map(
    (state.inventorySummary || []).map(s => [String(s.item_code || '').trim().toLowerCase(), s])
  );

  let list = (state.items || []).map(row => mapItemWithSummary(row, summaryMap));

  if (codes && codes.length > 0) {
    const codeSet = new Set(codes.map(c => String(c).trim().toLowerCase()));
    list = list.filter(i => codeSet.has(String(i.code || '').trim().toLowerCase()));
  } else {
    if (brand && brand !== 'All Brands') {
      list = list.filter(i => i.BrandName === brand);
    }
    if (searchQuery && searchQuery.trim()) {
      list = list.filter(i => matchesSearchQuery(i, searchQuery, ['ItemCode', 'ItemName', 'BrandName']));
    }
    if (stockLevel === 'Stock Full') {
      list = list.filter(i => i.currentQty >= 50);
    } else if (stockLevel === 'Stock Low') {
      list = list.filter(i => i.currentQty < 50 && i.currentQty > 0);
    }
    list = list.slice(0, limit);
  }

  return list;
};
