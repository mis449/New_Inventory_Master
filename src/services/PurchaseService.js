const STORAGE_KEY = 'ims_purchases';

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

export const getPurchases = async () => {
  return readList();
};

export const getPurchasesByItemCode = async (itemCode) => {
  if (!itemCode) return [];
  const code = String(itemCode).trim().toLowerCase();
  return readList().filter(p => {
    const items = p.items || p.details?.items || [];
    return items.some(it => String(it.itemCode || it.code || it.item_code || '').trim().toLowerCase() === code);
  });
};

export const createPurchase = async (data) => {
  const list = readList();
  const created = {
    ...data,
    id: data.id || Date.now(),
    createdAt: new Date().toISOString()
  };
  writeList([created, ...list]);
  return created;
};

export const updatePurchase = async (id, data) => {
  const list = readList();
  let updated = null;
  const next = list.map(p => {
    if (String(p.id) === String(id)) {
      updated = { ...p, ...data };
      return updated;
    }
    return p;
  });
  writeList(next);
  return updated;
};

export const deletePurchase = async (id) => {
  writeList(readList().filter(p => String(p.id) !== String(id)));
  return true;
};
