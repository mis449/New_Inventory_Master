const STORAGE_KEY = 'ims_stock_in';

const readList = () => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch (_) {
    return [];
  }
};

export const getStockIns = async () => {
  return readList();
};

export const getStockInsByItemCode = async (itemCode) => {
  if (!itemCode) return [];
  const cleanCode = String(itemCode).trim().toLowerCase();
  return readList().filter(r => String(r.item_code || '').trim().toLowerCase() === cleanCode);
};

export const createStockIn = async (data) => {
  const list = readList();
  const created = {
    ...data,
    id: Date.now(),
    created_at: new Date().toISOString()
  };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([created, ...list]));
  } catch (_) {}
  return created;
};

export const deleteStockIn = async (id) => {
  const list = readList().filter(r => String(r.id) !== String(id));
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch (_) {}
  return true;
};
