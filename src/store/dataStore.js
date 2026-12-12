import { create } from 'zustand';
import { matchesSearchQuery } from '../utils/searchUtils';

const fetchAllCached = (get, set, { listKey, fetchedAtKey, promiseKey }, fetcher, force) => {
  const STALE_MS = 60000;
  const state = get();
  if (!force && state[listKey].length > 0 && (Date.now() - state[fetchedAtKey]) < STALE_MS) {
    return Promise.resolve(state[listKey]);
  }
  if (!force && state[promiseKey]) {
    return state[promiseKey];
  }
  const promise = fetcher()
    .then(data => {
      set({ [listKey]: data, [fetchedAtKey]: Date.now(), [promiseKey]: null });
      return data;
    })
    .catch(err => {
      set({ [promiseKey]: null });
      throw err;
    });
  set({ [promiseKey]: promise });
  return promise;
};

const readLocalList = (key) => {
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch (_) {
    return [];
  }
};

const writeLocalList = (key, list) => {
  try {
    localStorage.setItem(key, JSON.stringify(list));
  } catch (_) {}
};

const useDataStore = create((set, get) => ({
  items: readLocalList('ims_items'),
  itemsPromise: null,
  isFetchingItems: false,
  isLoading: false,
  error: null,
  transactions: readLocalList('ims_transactions'),
  isFetchingTransactions: false,
  transactionsFetchedAt: 0,
  inventorySummary: readLocalList('ims_inventory_summary'),
  isFetchingInventorySummary: false,
  inventorySummaryFetchedAt: 0,
  customers: readLocalList('ims_customers'),
  isFetchingCustomers: false,
  vendors: readLocalList('ims_vendors'),
  brands: [],
  categories: [],
  subCategories: [],
  finishes: [],
  seriesList: [],
  salesPersons: [],
  quotations: readLocalList('ims_quotations'),
  setQuotations: (updater) => set((state) => ({
    quotations: typeof updater === 'function' ? updater(state.quotations) : updater
  })),

  fetchBrands: async () => {
    const items = get().items || [];
    const fromItems = items
      .map(i => (i.BrandName || i.ITMBrandName || '').trim())
      .filter(b => b && b.toLowerCase() !== 'null' && b !== '-');
    const existing = (get().brands || []).map(b => (typeof b === 'string' ? b : b.name)).filter(Boolean);
    const uniqueNames = Array.from(new Set([...existing, ...fromItems])).sort();
    set({ brands: uniqueNames.map(name => ({ id: name, name })) });
  },

  fetchDistinctBrands: async () => {
    await get().fetchBrands();
    return get().brands;
  },

  fetchCategories: async () => {
    const uniqueNames = Array.from(
      new Set((get().items || []).map(i => (i.Category || i.category || '').trim()).filter(c => c && c !== '-'))
    ).sort();
    set({ categories: uniqueNames });
    return uniqueNames;
  },

  fetchSubCategories: async () => {
    const uniqueNames = Array.from(
      new Set((get().items || []).map(i => (i.SubCategory || i.sub_category || '').trim()).filter(sc => sc && sc !== '-'))
    ).sort();
    set({ subCategories: uniqueNames });
    return uniqueNames;
  },

  fetchFinishes: async () => {
    const uniqueNames = Array.from(
      new Set((get().items || []).map(i => (i.Finish || i.finish || '').trim()).filter(f => f && f !== '-'))
    ).sort();
    set({ finishes: uniqueNames });
    return uniqueNames;
  },

  fetchSeries: async () => {
    const uniqueNames = Array.from(
      new Set((get().items || []).map(i => (i.Series || i.series || '').trim()).filter(s => s && s !== '-'))
    ).sort();
    set({ seriesList: uniqueNames });
    return uniqueNames;
  },

  fetchBrandFilterOptions: async (brandName) => {
    if (!brandName || brandName === 'All') {
      return { categories: [], subCategories: [], seriesList: [], finishes: [] };
    }
    const brandItems = (get().items || []).filter(i => (i.BrandName || i.ITMBrandName) === brandName);
    const cleanExtract = (keys) =>
      Array.from(
        new Set(
          brandItems
            .map(i => keys.map(k => i[k]).find(Boolean) || '')
            .map(v => String(v).trim())
            .filter(val => val && val.toLowerCase() !== 'null' && val !== '-')
        )
      ).sort();

    return {
      categories: cleanExtract(['Category', 'category']),
      subCategories: cleanExtract(['SubCategory', 'sub_category']),
      seriesList: cleanExtract(['Series', 'series']),
      finishes: cleanExtract(['Finish', 'finish'])
    };
  },

  addBrand: async (brandData) => {
    const name = (brandData?.name || brandData || '').trim();
    if (!name) return { success: false, error: 'Brand name is required' };
    const existing = get().brands || [];
    if (!existing.some(b => (b.name || b) === name)) {
      set({ brands: [...existing, { id: name, name }] });
    }
    return { success: true, data: { id: name, name } };
  },

  fetchSalesPersons: async () => {
    return get().salesPersons || [];
  },

  fetchCustomers: async () => {
    const list = readLocalList('ims_customers');
    set({ customers: list });
    return list;
  },

  fetchVendors: async () => {
    const list = readLocalList('ims_vendors');
    set({ vendors: list });
    return list;
  },

  addCustomer: async (customerData) => {
    if (!customerData) return;
    const custName = customerData.customer || customerData.name || customerData.company || 'New Customer';
    const current = get().customers || [];
    const existing = customerData.id
      ? current.find(c => String(c.id) === String(customerData.id))
      : current.find(c => c.name === custName);

    const savedCustomer = {
      id: existing?.id || String(Date.now()),
      name: custName,
      title: customerData.title || '',
      firstName: customerData.firstName || customerData.first_name || '',
      lastName: customerData.lastName || customerData.last_name || '',
      mobile: customerData.mobile || '',
      company: customerData.company || '',
      salesPerson: customerData.salesPerson || customerData.sales_person || '',
      salesNo: customerData.salesNo || customerData.sales_no || '',
      gstin: customerData.gstin || '',
      gstTreatment: customerData.gstTreatment || customerData.gst_treatment || '',
      pan: customerData.pan || '',
      gstType: customerData.gstType || customerData.gst_type || '',
      address: customerData.address || '',
      priceList: customerData.priceList || customerData.price_list || '',
      areaPinCode: customerData.areaPinCode || customerData.area_pin_code || '',
      cityState: customerData.cityState || customerData.city_state || '',
      email: customerData.email || '',
      quortPerson: customerData.quortPerson || customerData.quort_person || '',
      quortMobileNumber: customerData.quortMobileNumber || customerData.quortMobile || customerData.quort_mobile_number || ''
    };

    const next = existing
      ? current.map(c => (String(c.id) === String(existing.id) ? savedCustomer : c))
      : [savedCustomer, ...current];
    set({ customers: next });
    return { success: true, customer: savedCustomer };
  },

  addVendor: async (vendorData) => {
    if (!vendorData) return;
    const vendorName = vendorData.vendorName || vendorData.name || vendorData.company || 'New Vendor';
    const current = get().vendors || [];
    const existing = vendorData.id
      ? current.find(v => String(v.id) === String(vendorData.id))
      : current.find(v => v.name === vendorName);

    const savedVendor = {
      id: existing?.id || String(Date.now()),
      name: vendorName,
      title: vendorData.title || '',
      firstName: vendorData.firstName || vendorData.first_name || '',
      lastName: vendorData.lastName || vendorData.last_name || '',
      mobile: vendorData.mobile || '',
      company: vendorData.company || '',
      salesPerson: vendorData.salesPerson || vendorData.sales_person || '',
      gstin: vendorData.gstin || '',
      gstTreatment: vendorData.gstTreatment || vendorData.gst_treatment || '',
      pan: vendorData.pan || '',
      gstType: vendorData.gstType || vendorData.gst_type || '',
      address: vendorData.address || '',
      priceList: vendorData.priceList || vendorData.price_list || '',
      areaPinCode: vendorData.areaPinCode || vendorData.area_pin_code || '',
      cityState: vendorData.cityState || vendorData.city_state || '',
      email: vendorData.email || ''
    };

    const next = existing
      ? current.map(v => (String(v.id) === String(existing.id) ? savedVendor : v))
      : [savedVendor, ...current];
    set({ vendors: next });
  },

  addNewItem: async (itemData) => {
    const id = Date.now();
    const formattedItem = {
      id,
      ItmID: id,
      ItemCode: itemData.ItemCode,
      ItemName: itemData.ItemName,
      ITMBrandName: itemData.BrandName,
      BrandName: itemData.BrandName || '',
      ItmQtyRate: Number(itemData.MRP) || 0,
      MRP: Number(itemData.MRP) || 0,
      Thumbnail: itemData.ImageURL || null,
      product_image_url: itemData.ImageURL || null,
      opening_qty: Number(itemData.StockQty) || 0,
      stock: Number(itemData.StockQty) || 0,
      StockQty: Number(itemData.StockQty) || 0,
      OpeningQty: Number(itemData.StockQty) || 0,
      UOM: itemData.UOM || '',
      uom: itemData.UOM || '',
      Category: itemData.Category || itemData.category || '',
      category: itemData.Category || itemData.category || null,
      SubCategory: itemData.SubCategory || itemData.sub_category || '',
      sub_category: itemData.SubCategory || itemData.sub_category || null,
      Series: itemData.Series || itemData.series || '',
      series: itemData.Series || itemData.series || null,
      Finish: itemData.Finish || itemData.finish || '',
      finish: itemData.Finish || itemData.finish || null,
      HSN: itemData.HSN || itemData.hsn || null,
      Remarks: itemData.Remarks || []
    };
    set({ items: [formattedItem, ...get().items] });
    return { success: true, data: [formattedItem] };
  },

  updateItem: async (id, itemData) => {
    const updatedItemsList = get().items.map(item => {
      if (item.ItmID === id || item.id === id) {
        return {
          ...item,
          ItemCode: itemData.ItemCode ?? item.ItemCode,
          ItemName: itemData.ItemName ?? item.ItemName,
          ITMBrandName: itemData.BrandName ?? item.ITMBrandName,
          BrandName: itemData.BrandName ?? item.BrandName,
          ItmQtyRate: itemData.MRP !== undefined ? Number(itemData.MRP) || 0 : item.ItmQtyRate,
          MRP: itemData.MRP !== undefined ? Number(itemData.MRP) || 0 : item.MRP,
          Thumbnail: itemData.ImageURL !== undefined ? itemData.ImageURL : item.Thumbnail,
          product_image_url: itemData.ImageURL !== undefined ? itemData.ImageURL : item.product_image_url,
          opening_qty: itemData.StockQty !== undefined ? Number(itemData.StockQty) || 0 : item.opening_qty,
          stock: itemData.StockQty !== undefined ? Number(itemData.StockQty) || 0 : item.stock,
          StockQty: itemData.StockQty !== undefined ? Number(itemData.StockQty) || 0 : item.StockQty,
          OpeningQty: itemData.StockQty !== undefined ? Number(itemData.StockQty) || 0 : item.OpeningQty,
          UOM: itemData.UOM ?? item.UOM,
          uom: itemData.UOM ?? item.uom,
          Category: itemData.Category ?? itemData.category ?? item.Category,
          SubCategory: itemData.SubCategory ?? itemData.sub_category ?? item.SubCategory,
          Series: itemData.Series ?? itemData.series ?? item.Series,
          Finish: itemData.Finish ?? itemData.finish ?? item.Finish,
          HSN: itemData.HSN ?? itemData.hsn ?? item.HSN,
          Remarks: itemData.Remarks !== undefined ? itemData.Remarks : item.Remarks,
          reset_at: itemData.reset_at !== undefined ? itemData.reset_at : item.reset_at
        };
      }
      return item;
    });
    set({ items: updatedItemsList });
    const updated = updatedItemsList.find(item => item.ItmID === id || item.id === id);
    return { success: true, data: updated ? [updated] : [] };
  },

  recordInventoryReset: async ({ item_code, reset_date, old_opening_qty, new_opening_qty, reset_reason }) => {
    const records = readLocalList('inventory_reset_records');
    records.unshift({
      id: Date.now(),
      item_code,
      reset_date,
      old_opening_qty,
      new_opening_qty,
      reset_reason: reset_reason || null
    });
    writeLocalList('inventory_reset_records', records);
    return { success: true };
  },

  updateItemPrice: async (itemCode, newPrice) => {
    const price = Number(newPrice);
    if (isNaN(price)) return;
    const updatedItemsList = get().items.map(item => {
      if (item.ItemCode === itemCode || item.code === itemCode) {
        return { ...item, MRP: price, ItmQtyRate: price };
      }
      return item;
    });
    set({ items: updatedItemsList });
  },

  bulkUpdateStock: async (updates) => {
    if (!updates || updates.length === 0) {
      return { success: [], failed: [], updatedCount: 0 };
    }
    const updateMap = new Map(updates.map(u => [String(u.itemCode || '').trim().toLowerCase(), Number(u.newStockQty) || 0]));
    const nowIso = new Date().toISOString();
    const updatedItems = get().items.map(item => {
      const key = String(item.ItemCode || item.code || '').trim().toLowerCase();
      if (updateMap.has(key)) {
        const qty = updateMap.get(key);
        return { ...item, opening_qty: qty, stock: qty, StockQty: qty, OpeningQty: qty, reset_at: nowIso };
      }
      return item;
    });
    set({ items: updatedItems });
    const success = updates.map(u => u.itemCode);
    return { success, failed: [], updatedCount: success.length };
  },

  updateItemImage: async (itemCode, newImageUrl) => {
    if (typeof newImageUrl !== 'string') return;
    const updatedItemsList = get().items.map(item => {
      if (item.ItemCode === itemCode || item.code === itemCode) {
        return { ...item, Thumbnail: newImageUrl, product_image_url: newImageUrl };
      }
      return item;
    });
    set({ items: updatedItemsList });
  },

  fetchItems: async () => {
    return get().items || [];
  },

  fetchItemsPage: async ({
    page = 1,
    limit = 50,
    searchQuery = '',
    brand = '',
    category = '',
    subCategory = '',
    finish = '',
    series = '',
    itemName = '',
    fromPrice = null,
    toPrice = null
  } = {}) => {
    let list = get().items || [];
    if (brand) list = list.filter(i => (i.BrandName || i.ITMBrandName) === brand);
    if (category) list = list.filter(i => (i.Category || i.category) === category);
    if (subCategory) list = list.filter(i => (i.SubCategory || i.sub_category) === subCategory);
    if (finish) list = list.filter(i => (i.Finish || i.finish) === finish);
    if (series) list = list.filter(i => (i.Series || i.series) === series);
    if (itemName) list = list.filter(i => i.ItemName === itemName);
    if (fromPrice !== null && fromPrice !== undefined && fromPrice !== '' && !isNaN(Number(fromPrice))) {
      list = list.filter(i => Number(i.MRP ?? i.ItmQtyRate ?? 0) >= Number(fromPrice));
    }
    if (toPrice !== null && toPrice !== undefined && toPrice !== '' && !isNaN(Number(toPrice)) && isFinite(Number(toPrice))) {
      list = list.filter(i => Number(i.MRP ?? i.ItmQtyRate ?? 0) <= Number(toPrice));
    }
    if (searchQuery) {
      list = list.filter(i =>
        matchesSearchQuery(i, searchQuery, ['ItemCode', 'ItemName', 'BrandName', 'Category', 'SubCategory', 'Series', 'Finish'])
      );
    }

    const from = (page - 1) * limit;
    return {
      data: list.slice(from, from + limit),
      count: list.length
    };
  },

  itemsLite: [],
  isFetchingItemsLite: false,
  fetchItemsLite: async () => {
    return get().items || [];
  },

  getItemsByCodes: async (codes) => {
    const clean = new Set((codes || []).map(c => String(c || '').trim().toLowerCase()).filter(Boolean));
    if (clean.size === 0) return [];
    return (get().items || []).filter(i => clean.has(String(i.ItemCode || i.code || '').trim().toLowerCase()));
  },

  fetchInventorySummary: async (force = false) => {
    const STALE_MS = 60000;
    if (!force && get().inventorySummary.length > 0 && (Date.now() - get().inventorySummaryFetchedAt) < STALE_MS) return;
    if (get().isFetchingInventorySummary) return;
    set({ isFetchingInventorySummary: true });
    try {
      const { getAllAllocations } = await import('../services/allocationService');
      const [invoices, purchases, salesReturns, purchaseReturns, stockIns, allocations] = await Promise.all([
        get().fetchAllInvoices(force),
        get().fetchAllPurchases(force),
        get().fetchAllSalesReturns(force),
        get().fetchAllPurchaseReturns(force),
        get().fetchAllStockIns(force),
        getAllAllocations(),
        get().fetchItems()
      ]);

      const summaryMap = {};
      const itemResetMap = new Map();
      (get().items || []).forEach(i => {
        const codeKey = (i.ItemCode || i.code || '').toString().trim().toLowerCase();
        if (codeKey && i.reset_at) {
          itemResetMap.set(codeKey, new Date(i.reset_at).getTime());
        }
      });

      const addQty = (code, type, qty, dateVal) => {
        if (!code || !qty) return;
        const key = String(code).trim().toLowerCase();
        if (itemResetMap.has(key)) {
          const resetTime = itemResetMap.get(key);
          const txTime = dateVal ? new Date(dateVal).getTime() : 0;
          if (txTime > 0 && txTime < resetTime) return;
        }
        if (!summaryMap[key]) {
          summaryMap[key] = {
            item_code: String(code).trim(),
            opening_qty: 0,
            purchase_qty: 0,
            sales_qty: 0,
            purchase_return_qty: 0,
            sales_return_qty: 0,
            stock_in_qty: 0,
            allocated_qty: 0,
            closing_qty: 0
          };
        }
        summaryMap[key][type] = (summaryMap[key][type] || 0) + qty;
        if (type === 'purchase_qty' || type === 'stock_in_qty' || type === 'sales_return_qty') {
          summaryMap[key].closing_qty += qty;
        } else if (type === 'sales_qty' || type === 'purchase_return_qty') {
          summaryMap[key].closing_qty -= qty;
        }
      };

      (invoices || []).forEach(inv => {
        if (inv.status !== 'Cancelled') {
          const items = inv.details?.items || inv.items || [];
          const txDate = inv.createdAt || inv.created_at || inv.date;
          items.forEach(i => addQty(i.itemCode || i.code || i.item_code, 'sales_qty', Number(i.quantity) || 0, txDate));
        }
      });

      (purchases || []).forEach(pur => {
        if (pur.status !== 'Cancelled') {
          const items = pur.details?.items || pur.items || [];
          const txDate = pur.createdAt || pur.created_at || pur.date;
          items.forEach(i => addQty(i.itemCode || i.code || i.item_code, 'purchase_qty', Number(i.quantity) || 0, txDate));
        }
      });

      (salesReturns || []).forEach(sr => {
        if (sr.status !== 'Cancelled') {
          const items = sr.details?.items || sr.items || [];
          const txDate = sr.createdAt || sr.created_at || sr.date;
          items.forEach(i => addQty(i.itemCode || i.code || i.item_code, 'sales_return_qty', Number(i.quantity) || 0, txDate));
        }
      });

      (purchaseReturns || []).forEach(pr => {
        if (pr.status !== 'Cancelled') {
          const items = pr.details?.items || pr.items || [];
          const txDate = pr.createdAt || pr.created_at || pr.date;
          items.forEach(i => addQty(i.itemCode || i.code || i.item_code, 'purchase_return_qty', Number(i.quantity) || 0, txDate));
        }
      });

      (stockIns || []).forEach(si => {
        const txDate = si.createdAt || si.created_at || si.date;
        addQty(si.item_code, 'stock_in_qty', Number(si.qty) || 0, txDate);
      });

      (allocations || []).forEach(alloc => {
        const txDate = alloc.createdAt || alloc.created_at || alloc.updated_at;
        addQty(alloc.item_code, 'allocated_qty', Number(alloc.allocated_qty) || 0, txDate);
      });

      (get().items || []).forEach(item => {
        const code = (item.ItemCode || item.code || '').toString().trim();
        const key = code.toLowerCase();
        if (code && !summaryMap[key]) {
          summaryMap[key] = {
            item_code: code,
            opening_qty: 0,
            purchase_qty: 0,
            sales_qty: 0,
            purchase_return_qty: 0,
            sales_return_qty: 0,
            stock_in_qty: 0,
            allocated_qty: 0,
            closing_qty: 0
          };
        }
      });

      set({ inventorySummary: Object.values(summaryMap), inventorySummaryFetchedAt: Date.now() });
    } catch (err) {
      console.error('Error computing inventory summary:', err);
    } finally {
      set({ isFetchingInventorySummary: false });
    }
  },

  addStockIn: async ({ itemCode, itemName, qty, remark, reference, date, addedBy }) => {
    try {
      const { createStockIn } = await import('../services/StockInService');
      const result = await createStockIn({
        item_code: itemCode,
        item_name: itemName,
        qty,
        remark,
        reference,
        date,
        added_by: addedBy
      });

      const addedQty = Number(qty) || 0;
      const key = String(itemCode).trim().toLowerCase();
      const current = get().inventorySummary;
      const existingIdx = current.findIndex(s => s.item_code?.toString().trim().toLowerCase() === key);
      const updatedSummary = existingIdx >= 0
        ? current.map((s, i) => i === existingIdx
          ? { ...s, stock_in_qty: (s.stock_in_qty || 0) + addedQty, closing_qty: (s.closing_qty || 0) + addedQty }
          : s)
        : [...current, {
          item_code: String(itemCode).trim(),
          opening_qty: 0,
          purchase_qty: 0,
          sales_qty: 0,
          purchase_return_qty: 0,
          sales_return_qty: 0,
          stock_in_qty: addedQty,
          closing_qty: addedQty
        }];
      set({ inventorySummary: updatedSummary });
      return { success: true, data: result };
    } catch (e) {
      console.error('Error adding stock in:', e);
      return { success: false, error: e.message || 'Failed to add stock in' };
    }
  },

  getInventorySummaryByCodes: async (codes) => {
    const clean = new Set((codes || []).map(c => String(c || '').trim().toLowerCase()).filter(Boolean));
    if (clean.size === 0) return [];
    return (get().inventorySummary || []).filter(s => clean.has(String(s.item_code || '').trim().toLowerCase()));
  },

  getSummaryCardsByCodes: async (codes) => {
    const clean = new Set((codes || []).map(c => String(c || '').trim().toLowerCase()).filter(Boolean));
    if (clean.size === 0) return {};
    const map = {};
    (get().inventorySummary || []).forEach(row => {
      const keyLower = String(row.item_code || '').trim().toLowerCase();
      if (clean.has(keyLower)) {
        const card = { ...row, current_qty: row.closing_qty ?? 0 };
        map[keyLower] = card;
        map[String(row.item_code).trim()] = card;
      }
    });
    return map;
  },

  quotationsAll: [], quotationsAllFetchedAt: 0, quotationsAllPromise: null,
  invoicesAll: [], invoicesAllFetchedAt: 0, invoicesAllPromise: null,
  salesReturnsAll: [], salesReturnsAllFetchedAt: 0, salesReturnsAllPromise: null,
  purchasesAll: [], purchasesAllFetchedAt: 0, purchasesAllPromise: null,
  purchaseOrdersAll: [], purchaseOrdersAllFetchedAt: 0, purchaseOrdersAllPromise: null,
  purchaseReturnsAll: [], purchaseReturnsAllFetchedAt: 0, purchaseReturnsAllPromise: null,
  stockInsAll: [], stockInsAllFetchedAt: 0, stockInsAllPromise: null,

  fetchAllQuotations: (force = false) => fetchAllCached(get, set,
    { listKey: 'quotationsAll', fetchedAtKey: 'quotationsAllFetchedAt', promiseKey: 'quotationsAllPromise' },
    async () => {
      const { getAllQuotations } = await import('../services/quotationService');
      return getAllQuotations();
    }, force),

  fetchAllInvoices: (force = false) => fetchAllCached(get, set,
    { listKey: 'invoicesAll', fetchedAtKey: 'invoicesAllFetchedAt', promiseKey: 'invoicesAllPromise' },
    async () => {
      const { getInvoices } = await import('../services/InvoiceService');
      return getInvoices();
    }, force),

  fetchAllSalesReturns: (force = false) => fetchAllCached(get, set,
    { listKey: 'salesReturnsAll', fetchedAtKey: 'salesReturnsAllFetchedAt', promiseKey: 'salesReturnsAllPromise' },
    async () => {
      const { getSalesReturns } = await import('../services/SalesReturnService');
      return getSalesReturns();
    }, force),

  fetchAllPurchases: (force = false) => fetchAllCached(get, set,
    { listKey: 'purchasesAll', fetchedAtKey: 'purchasesAllFetchedAt', promiseKey: 'purchasesAllPromise' },
    async () => {
      const { getPurchases } = await import('../services/PurchaseService');
      return getPurchases();
    }, force),

  fetchAllPurchaseOrders: (force = false) => fetchAllCached(get, set,
    { listKey: 'purchaseOrdersAll', fetchedAtKey: 'purchaseOrdersAllFetchedAt', promiseKey: 'purchaseOrdersAllPromise' },
    async () => {
      const { getPurchaseOrders } = await import('../services/PurchaseOrderService');
      return getPurchaseOrders();
    }, force),

  fetchAllPurchaseReturns: (force = false) => fetchAllCached(get, set,
    { listKey: 'purchaseReturnsAll', fetchedAtKey: 'purchaseReturnsAllFetchedAt', promiseKey: 'purchaseReturnsAllPromise' },
    async () => {
      const { getPurchaseReturns } = await import('../services/PurchaseReturnService');
      return getPurchaseReturns();
    }, force),

  fetchAllStockIns: (force = false) => fetchAllCached(get, set,
    { listKey: 'stockInsAll', fetchedAtKey: 'stockInsAllFetchedAt', promiseKey: 'stockInsAllPromise' },
    async () => {
      const { getStockIns } = await import('../services/StockInService');
      return getStockIns();
    }, force),

  fetchTransactions: async () => {
    return get().transactions || [];
  },

  addTransaction: async (txData) => {
    const isArray = Array.isArray(txData);
    const dataArray = isArray ? txData : [txData];
    const created = dataArray.map((tx, idx) => ({
      id: Date.now() + idx,
      serialNo: tx.serialNo || `TX-${Date.now() + idx}`,
      date: tx.date,
      type: tx.type,
      itemCode: tx.itemCode,
      itemName: tx.itemName,
      category: tx.category,
      brand: tx.brand,
      vendorName: tx.vendorName || '',
      price: Number(tx.price || 0),
      qty: tx.qty,
      totalPrice: Number(tx.price || 0) * Number(tx.qty || 0),
      remarks: tx.remarks,
      status: tx.status || 'Pending'
    }));
    set({ transactions: [...created, ...(get().transactions || [])], transactionsFetchedAt: Date.now() });
    return isArray ? created : created[0];
  },

  removeTransaction: async (txId) => {
    set({ transactions: (get().transactions || []).filter(t => t.id !== txId) });
  },

  updateTransaction: async (txId, updatedData) => {
    set({
      transactions: (get().transactions || []).map(t =>
        t.id === txId ? { ...t, ...updatedData } : t
      )
    });
  }
}));

export default useDataStore;
