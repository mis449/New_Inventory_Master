const STORAGE_KEY = 'ims_allocations';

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

export async function getAllocationsByQuotationNo(quotationNo) {
  if (!quotationNo) return [];
  const baseNo = String(quotationNo).trim().replace(/-R\d+$/i, '');
  return readList().filter(a => {
    const q = String(a.quotation_number || '');
    return q === quotationNo || q.startsWith(baseNo);
  });
}

export async function getAllocationsByItemCode(itemCode) {
  if (!itemCode) return [];
  const code = String(itemCode).trim().toLowerCase();
  return readList().filter(a => String(a.item_code || '').trim().toLowerCase() === code);
}

export async function getAllAllocations() {
  return readList();
}

export async function searchQuotations(searchQuery) {
  try {
    const raw = localStorage.getItem('ims_quotations');
    const list = raw ? JSON.parse(raw) : [];
    if (!searchQuery || !searchQuery.trim()) return list.slice(0, 50);
    const q = searchQuery.trim().toLowerCase();
    return list.filter(item =>
      [item.quotation_no, item.quotationNo, item.customer_name, item.customer]
        .some(v => String(v || '').toLowerCase().includes(q))
    );
  } catch (_) {
    return [];
  }
}

export const searchQuotationsByCustomer = searchQuotations;

export async function generateNextDirectQuotationNumber() {
  const list = readList();
  let maxNum = 0;
  list.forEach(a => {
    const m = String(a.quotation_number || '').match(/^DIR-(\d+)$/);
    if (m) maxNum = Math.max(maxNum, Number(m[1]));
  });
  return `DIR-${String(maxNum + 1).padStart(4, '0')}`;
}

export async function upsertAllocation({
  id,
  quotation_number,
  item_code,
  item_name,
  requested_qty,
  allocated_qty,
  pending_qty,
  customer_name,
  item_line_id
}) {
  const list = readList();
  const now = new Date().toISOString();
  let saved = null;
  let next = list;

  const idx = list.findIndex(a =>
    (id && String(a.id) === String(id)) ||
    (item_line_id && a.quotation_number === quotation_number && a.item_line_id === item_line_id) ||
    (a.quotation_number === quotation_number && String(a.item_code || '').toLowerCase() === String(item_code || '').toLowerCase())
  );

  if (idx >= 0) {
    saved = {
      ...list[idx],
      quotation_number,
      item_code,
      item_name,
      requested_qty,
      allocated_qty,
      pending_qty,
      customer_name,
      item_line_id,
      updated_at: now
    };
    next = list.map((a, i) => (i === idx ? saved : a));
  } else {
    saved = {
      id: Date.now() + Math.random(),
      quotation_number,
      item_code,
      item_name,
      requested_qty,
      allocated_qty,
      pending_qty,
      customer_name,
      item_line_id,
      created_at: now,
      updated_at: now
    };
    next = [saved, ...list];
  }

  writeList(next);
  return saved;
}

export async function bulkUpsertAllocations(allocationsArray) {
  const results = [];
  for (const alloc of allocationsArray || []) {
    results.push(await upsertAllocation(alloc));
  }
  return results;
}

export async function deleteAllocation(quotationNo, itemCode, itemLineId = null, id = null) {
  const next = readList().filter(a => {
    if (id && String(a.id) === String(id)) return false;
    if (itemLineId && a.quotation_number === quotationNo && a.item_line_id === itemLineId) return false;
    if (a.quotation_number === quotationNo && String(a.item_code || '').toLowerCase() === String(itemCode || '').toLowerCase()) return false;
    return true;
  });
  writeList(next);
  return true;
}

export async function deductAllocationOnInvoice(quotationNumber, itemCode, invoicedQty, itemLineId = null) {
  const qty = Number(invoicedQty) || 0;
  if (qty <= 0) return;
  const list = readList();
  const next = list
    .map(a => {
      const match =
        (itemLineId && a.quotation_number === quotationNumber && a.item_line_id === itemLineId) ||
        (a.quotation_number === quotationNumber && String(a.item_code || '').toLowerCase() === String(itemCode || '').toLowerCase());
      if (!match) return a;
      const remaining = Math.max(0, Number(a.allocated_qty || 0) - qty);
      return remaining <= 0 ? null : { ...a, allocated_qty: remaining, updated_at: new Date().toISOString() };
    })
    .filter(Boolean);
  writeList(next);
}

export async function getUninvoicedChallanQtyForQuotationItem() {
  return 0;
}
