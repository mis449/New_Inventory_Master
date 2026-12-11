const STORAGE_KEY = 'ims_quotations';
const REPLACED_STORAGE_KEY = 'ims_replaced_quotation_items';

const readList = (key = STORAGE_KEY) => {
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch (_) {
    return [];
  }
};

const writeList = (list, key = STORAGE_KEY) => {
  try {
    localStorage.setItem(key, JSON.stringify(list));
  } catch (_) {}
};

const EMPTY_TAB_COUNTS = {
  Active: 0,
  'Follow Ups': 0,
  Accepted: 0,
  Rejected: 0,
  Confirmed: 0,
  'In Progress': 0,
  Completed: 0
};

export const getQuotations = async ({
  page = 1,
  limit = 50,
  searchQuery = '',
  activeTab = 'All',
  fromDate = null,
  toDate = null
} = {}) => {
  let list = readList().filter(q => !q.isDeleted && q.latest !== false);

  if (activeTab && activeTab !== 'All') {
    list = list.filter(q => {
      const s = q.status || 'Active';
      if (activeTab === 'Active') return s === 'Active' || s === 'Pending' || !s;
      if (activeTab === 'Confirmed') return s === 'Confirmed' || s === 'Challan Submitted';
      if (activeTab === 'Completed') return s === 'Completed' || s === 'Final';
      return s === activeTab;
    });
  }
  if (fromDate) list = list.filter(q => (q.date || '') >= fromDate);
  if (toDate) list = list.filter(q => (q.date || '') <= toDate);
  if (searchQuery && searchQuery.trim()) {
    const term = searchQuery.trim().toLowerCase();
    list = list.filter(q =>
      [q.quotationNo, q.quotation_no, q.customer, q.customer_name, q.mobile, q.salesPerson]
        .some(v => String(v || '').toLowerCase().includes(term))
    );
  }

  const from = (page - 1) * limit;
  return {
    data: list.slice(from, from + limit),
    count: list.length
  };
};

export const getQuotationById = async (id) => {
  if (!id) return null;
  return readList().find(q => String(q.id) === String(id)) || null;
};

export const getQuotationsByItemCode = async (itemCode) => {
  if (!itemCode) return [];
  const code = String(itemCode).trim().toLowerCase();
  return readList().filter(q => {
    if (q.isDeleted) return false;
    const items = q.items || q.details?.items || [];
    return items.some(it => String(it.itemCode || it.code || it.item_code || '').trim().toLowerCase() === code);
  });
};

export const getAllQuotations = async () => {
  return readList().filter(q => !q.isDeleted);
};

export const getQuotationsByCustomer = async ({ customerName, startDate = '', endDate = '' } = {}) => {
  if (!customerName) return [];
  const clean = String(customerName).trim().toLowerCase();
  return readList().filter(q => {
    if (q.isDeleted || q.latest === false) return false;
    const cust = String(q.customer || q.customer_name || '').toLowerCase();
    if (!cust.includes(clean)) return false;
    if (startDate && (q.date || '') < startDate) return false;
    if (endDate && (q.date || '') > endDate) return false;
    return true;
  });
};

export const getQuotationCustomerNames = async () => {
  return Array.from(
    new Set(readList().map(q => q.customer || q.customer_name).filter(Boolean))
  ).sort();
};

export const getQuotationByNo = async (quotationNo) => {
  if (!quotationNo) return null;
  return readList().find(q => !q.isDeleted && (q.quotationNo === quotationNo || q.quotation_no === quotationNo)) || null;
};

export const getQuotationCounts = async () => {
  const list = readList().filter(q => !q.isDeleted && q.latest !== false);
  const counts = { ...EMPTY_TAB_COUNTS };
  list.forEach(q => {
    const s = q.status || 'Active';
    if (s === 'Accepted') counts.Accepted++;
    else if (s === 'Rejected') counts.Rejected++;
    else if (s === 'Confirmed' || s === 'Challan Submitted') counts.Confirmed++;
    else if (s === 'In Progress') counts['In Progress']++;
    else if (s === 'Completed' || s === 'Final') counts.Completed++;
    else counts.Active++;
  });
  return counts;
};

export const getQuotationSummaryCounts = async () => {
  const list = readList().filter(q => !q.isDeleted && q.latest !== false);
  const counts = { total: list.length, accepted: 0, rejected: 0, confirmed: 0, inProgress: 0, completed: 0 };
  list.forEach(q => {
    const s = q.status;
    if (s === 'Rejected') counts.rejected++;
    else if (s === 'Accepted') counts.accepted++;
    else if (s === 'Confirmed' || s === 'Challan Submitted') { counts.confirmed++; counts.accepted++; }
    else if (s === 'In Progress') { counts.inProgress++; counts.confirmed++; counts.accepted++; }
    else if (s === 'Completed' || s === 'Final') { counts.completed++; counts.confirmed++; counts.accepted++; }
  });
  return counts;
};

export const getQuotationHistory = async (baseNo) => {
  if (!baseNo) return [];
  return readList().filter(q => !q.isDeleted && String(q.quotationNo || q.quotation_no || '').startsWith(baseNo));
};

export const createQuotation = async (data) => {
  const list = readList();
  const created = {
    ...data,
    id: data.id || Date.now(),
    quotationNo: data.quotationNo || data.quotation_no || `QT-${Date.now()}`,
    latest: true,
    isDeleted: false,
    createdAt: new Date().toISOString()
  };
  writeList([created, ...list]);
  return created;
};

export const updateQuotation = async (id, updates, isRevision = false) => {
  const list = readList();
  if (isRevision) {
    const existing = list.find(q => String(q.id) === String(id));
    const rev = {
      ...existing,
      ...updates,
      id: Date.now(),
      latest: true,
      createdAt: new Date().toISOString()
    };
    const next = [rev, ...list.map(q => (String(q.id) === String(id) ? { ...q, latest: false } : q))];
    writeList(next);
    return rev;
  }

  let updated = null;
  const next = list.map(q => {
    if (String(q.id) === String(id)) {
      updated = { ...q, ...updates };
      return updated;
    }
    return q;
  });
  writeList(next);
  return updated;
};

export const deleteQuotation = async (id) => {
  writeList(readList().map(q => (String(q.id) === String(id) ? { ...q, isDeleted: true } : q)));
  return true;
};

export async function getReplacedQuotationItems(quotationNo) {
  if (!quotationNo) return [];
  return readList(REPLACED_STORAGE_KEY).filter(r => r.quotation_no === quotationNo);
}

export async function saveReplacedItemLog(payload) {
  const list = readList(REPLACED_STORAGE_KEY);
  const created = { ...payload, id: Date.now(), created_at: new Date().toISOString() };
  writeList([created, ...list], REPLACED_STORAGE_KEY);
  return created;
}

export async function updateOrderModeQuotation({ id, updates }) {
  return updateQuotation(id, updates, false);
}

export const fetchQuotationsByClient = async ({ clientName, page = 1, limit = 50, searchQuery = '' } = {}) => {
  if (!clientName) return { data: [], count: 0 };
  const clean = String(clientName).trim().toLowerCase();
  let list = readList().filter(q => !q.isDeleted && q.latest !== false && String(q.customer || q.customer_name || '').toLowerCase().includes(clean));
  if (searchQuery && searchQuery.trim()) {
    const term = searchQuery.trim().toLowerCase();
    list = list.filter(q => String(q.quotationNo || q.quotation_no || '').toLowerCase().includes(term));
  }
  const from = (page - 1) * limit;
  return { data: list.slice(from, from + limit), count: list.length };
};
