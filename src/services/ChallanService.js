const STORAGE_KEY = 'ims_challans';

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

export const getChallans = async () => {
  return readList();
};

export const getChallanById = async (id) => {
  if (!id) return null;
  return readList().find(c => String(c.id) === String(id)) || null;
};

export const getChallanByNo = async (challanNo) => {
  if (!challanNo) return null;
  return readList().find(c => c.challan_no === challanNo || c.challanNo === challanNo) || null;
};

export const createChallan = async (challanData) => {
  const list = readList();
  const created = {
    ...challanData,
    id: challanData.id || Date.now(),
    challan_no: challanData.challan_no || challanData.challanNo || (await generateNextChallanNo()),
    created_at: new Date().toISOString()
  };
  writeList([created, ...list]);
  return created;
};

export const updateChallan = async (id, updates) => {
  const list = readList();
  let updated = null;
  const next = list.map(c => {
    if (String(c.id) === String(id)) {
      updated = { ...c, ...updates };
      return updated;
    }
    return c;
  });
  writeList(next);
  return updated;
};

export const deleteChallan = async (id) => {
  writeList(readList().filter(c => String(c.id) !== String(id)));
  return true;
};

export const generateNextChallanNo = async () => {
  const list = readList();
  let maxNum = 0;
  list.forEach(c => {
    const m = String(c.challan_no || c.challanNo || '').match(/(\d+)$/);
    if (m) maxNum = Math.max(maxNum, Number(m[1]));
  });
  return `CH-${String(maxNum + 1).padStart(4, '0')}`;
};

export const getChallanIdsByQuotationNo = async (quotationNo) => {
  if (!quotationNo) return [];
  const baseNo = String(quotationNo).trim().replace(/-R\d+$/i, '');
  return readList().filter(c => c.order_no === quotationNo || c.order_no === baseNo);
};

export const fetchChallansByQuotationNo = async ({ quotationNo, page = 1, limit = 50, searchQuery = '' } = {}) => {
  if (!quotationNo) return { data: [], count: 0 };
  let list = await getChallanIdsByQuotationNo(quotationNo);
  if (searchQuery && searchQuery.trim()) {
    const q = searchQuery.trim().toLowerCase();
    list = list.filter(c => String(c.challan_no || '').toLowerCase().includes(q));
  }
  const from = (page - 1) * limit;
  return {
    data: list.slice(from, from + limit),
    count: list.length
  };
};

export const fetchStandaloneChallansByClient = async ({
  clientName,
  page = 1,
  limit = 50,
  searchQuery = '',
  status = 'All',
  fromDate = null,
  toDate = null
} = {}) => {
  if (!clientName) return { data: [], count: 0 };
  const cleanName = String(clientName).trim().toLowerCase();
  let list = readList().filter(c => {
    if (c.order_no) return false;
    const cust = String(c.customer_name || c.person_name || '').toLowerCase();
    return cust.includes(cleanName);
  });
  if (searchQuery && searchQuery.trim()) {
    const q = searchQuery.trim().toLowerCase();
    list = list.filter(c => String(c.challan_no || '').toLowerCase().includes(q));
  }
  if (status && status !== 'All') {
    const s = status.trim().toLowerCase();
    list = list.filter(c => String(c.status || '').toLowerCase().includes(s));
  }
  if (fromDate) list = list.filter(c => (c.challan_date || '') >= fromDate);
  if (toDate) list = list.filter(c => (c.challan_date || '') <= toDate);

  const from = (page - 1) * limit;
  return { data: list.slice(from, from + limit), count: list.length };
};

export const fetchChallanRecordCounts = async () => {
  return { invoicesCount: 0, paymentsCount: 0 };
};
