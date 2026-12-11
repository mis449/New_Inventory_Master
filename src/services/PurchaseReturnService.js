const STORAGE_KEY = 'ims_purchase_returns';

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

export const getPurchaseReturns = async () => {
  return readList();
};

export const getPurchaseReturnsByItemCode = async (itemCode) => {
  if (!itemCode) return [];
  const code = String(itemCode).trim().toLowerCase();
  return readList().filter(pr => {
    const items = pr.items || pr.details?.items || [];
    return items.some(it => String(it.itemCode || it.code || it.item_code || '').trim().toLowerCase() === code);
  });
};

export const createPurchaseReturn = async (data) => {
  const list = readList();
  const created = {
    ...data,
    id: data.id || Date.now(),
    createdAt: new Date().toISOString()
  };
  writeList([created, ...list]);
  return created;
};

export const updatePurchaseReturn = async (id, updates) => {
  const list = readList();
  let updated = null;
  const next = list.map(pr => {
    if (String(pr.id) === String(id)) {
      updated = { ...pr, ...updates };
      return updated;
    }
    return pr;
  });
  writeList(next);
  return updated;
};

export const deletePurchaseReturn = async (id) => {
  writeList(readList().filter(pr => String(pr.id) !== String(id)));
  return true;
};
