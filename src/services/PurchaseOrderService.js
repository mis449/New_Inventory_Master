const STORAGE_KEY = 'ims_purchase_orders';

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

export const getPurchaseOrdersByItemCode = async (itemCode) => {
  if (!itemCode) return [];
  const code = String(itemCode).trim().toLowerCase();
  return readList().filter(po => {
    const items = po.items || po.details?.items || [];
    return items.some(it => String(it.itemCode || it.code || it.item_code || '').trim().toLowerCase() === code);
  });
};

export const getPurchaseOrders = async () => {
  return readList();
};

export const createPurchaseOrder = async (data) => {
  const list = readList();
  const created = {
    ...data,
    id: data.id || Date.now(),
    createdAt: new Date().toISOString()
  };
  writeList([created, ...list]);
  return created;
};

export const updatePurchaseOrder = async (id, data) => {
  const list = readList();
  let updated = null;
  const next = list.map(po => {
    if (String(po.id) === String(id)) {
      updated = { ...po, ...data };
      return updated;
    }
    return po;
  });
  writeList(next);
  return updated;
};

export const deletePurchaseOrder = async (id) => {
  writeList(readList().filter(po => String(po.id) !== String(id)));
  return true;
};
