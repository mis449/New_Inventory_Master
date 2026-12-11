const STORAGE_KEY = 'ims_sales_returns';

const readList = () => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch (_) {
    return [];
  }
};

const writeList = (list) => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch (_) {}
};

export const getSalesReturns = async () => {
  return readList();
};

export const getSalesReturnsByItemCode = async (itemCode) => {
  if (!itemCode) return [];
  const code = String(itemCode).trim().toLowerCase();
  return readList().filter(sr => {
    const items = sr.items || sr.details?.items || [];
    return items.some(it => String(it.itemCode || it.code || it.item_code || '').trim().toLowerCase() === code);
  });
};

export const createSalesReturn = async (data) => {
  const list = readList();
  const created = {
    ...data,
    id: data.id || Date.now(),
    createdAt: new Date().toISOString()
  };
  writeList([created, ...list]);
  return created;
};

export const updateSalesReturn = async (id, updates) => {
  const list = readList();
  let updated = null;
  const next = list.map(sr => {
    if (String(sr.id) === String(id)) {
      updated = { ...sr, ...updates };
      return updated;
    }
    return sr;
  });
  writeList(next);
  return updated;
};

export const deleteSalesReturn = async (id) => {
  writeList(readList().filter(sr => String(sr.id) !== String(id)));
  return true;
};
