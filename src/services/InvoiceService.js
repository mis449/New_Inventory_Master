const STORAGE_KEY = 'ims_invoices';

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

export const getInvoices = async () => {
  return readList();
};

export const getInvoicesPaginated = async ({ page = 1, limit = 50, searchQuery = '' } = {}) => {
  let list = readList();
  if (searchQuery && searchQuery.trim()) {
    const q = searchQuery.trim().toLowerCase();
    list = list.filter(inv =>
      [inv.invoiceNo, inv.invoice_no, inv.customer, inv.customer_name, inv.challanId, inv.challan_id]
        .some(v => String(v || '').toLowerCase().includes(q))
    );
  }
  const from = (page - 1) * limit;
  return { data: list.slice(from, from + limit), count: list.length };
};

export const getInvoicesByItemCode = async (itemCode) => {
  if (!itemCode) return [];
  const code = String(itemCode).trim().toLowerCase();
  return readList().filter(inv => {
    const items = inv.items || inv.details?.items || [];
    return items.some(it => String(it.itemCode || it.code || it.item_code || '').trim().toLowerCase() === code);
  });
};

export const getInvoicesByChallanId = async (challanId) => {
  if (!challanId) return [];
  return readList().filter(inv => String(inv.challanId || inv.challan_id) === String(challanId));
};

export const getInvoiceByNumber = async (invoiceNo) => {
  if (!invoiceNo) return null;
  return readList().find(inv => inv.invoiceNo === invoiceNo || inv.invoice_no === invoiceNo) || null;
};

export const createInvoice = async (data) => {
  const list = readList();
  const created = {
    ...data,
    id: data.id || Date.now(),
    invoiceNo: data.invoiceNo || data.invoice_no || `INV-${String(Math.floor(100 + Math.random() * 9000)).padStart(4, '0')}`,
    createdAt: new Date().toISOString()
  };
  writeList([created, ...list]);
  return created;
};

export const updateInvoice = async (id, updates) => {
  const list = readList();
  let updated = null;
  const next = list.map(inv => {
    if (String(inv.id) === String(id)) {
      updated = { ...inv, ...updates };
      return updated;
    }
    return inv;
  });
  writeList(next);
  return updated;
};

export const deleteInvoice = async (id) => {
  writeList(readList().filter(inv => String(inv.id) !== String(id)));
  return true;
};

export const fetchInvoicesByQuotationNo = async ({ quotationNo, page = 1, limit = 50, searchQuery = '' } = {}) => {
  if (!quotationNo) return { data: [], count: 0 };
  let list = readList().filter(inv => inv.quotationNo === quotationNo || inv.quotation_no === quotationNo);
  if (searchQuery && searchQuery.trim()) {
    const q = searchQuery.trim().toLowerCase();
    list = list.filter(inv => String(inv.invoiceNo || inv.invoice_no || '').toLowerCase().includes(q));
  }
  const from = (page - 1) * limit;
  return { data: list.slice(from, from + limit), count: list.length };
};

export const fetchInvoicesByChallan = async ({ challanNo, challanId } = {}) => {
  return readList().filter(inv =>
    (challanId && String(inv.challanId || inv.challan_id) === String(challanId)) ||
    (challanNo && String(inv.challanId || inv.challan_id) === String(challanNo))
  );
};

export const fetchStandaloneInvoicesByClient = async ({
  clientName,
  page = 1,
  limit = 50,
  searchQuery = ''
} = {}) => {
  if (!clientName) return { data: [], count: 0 };
  const cleanName = String(clientName).trim().toLowerCase();
  let list = readList().filter(inv =>
    !inv.challanId && !inv.challan_id &&
    String(inv.customer || inv.customer_name || '').toLowerCase().includes(cleanName)
  );
  if (searchQuery && searchQuery.trim()) {
    const q = searchQuery.trim().toLowerCase();
    list = list.filter(inv => String(inv.invoiceNo || inv.invoice_no || '').toLowerCase().includes(q));
  }
  const from = (page - 1) * limit;
  return { data: list.slice(from, from + limit), count: list.length };
};
