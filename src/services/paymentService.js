const LOGS_KEY = 'ims_payment_logs';
const QUOT_PROGRESS_KEY = 'ims_quotation_payment_progress';
const CHALLAN_PROGRESS_KEY = 'ims_challan_payment_progress';

const readList = (key) => {
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch (_) {
    return [];
  }
};

const writeList = (key, list) => {
  try {
    localStorage.setItem(key, JSON.stringify(list));
  } catch (_) {}
};

export async function getPaymentLogs() {
  return readList(LOGS_KEY);
}

export async function getPaymentLogsByQuotation(quotationNo) {
  if (!quotationNo) return [];
  const baseNo = String(quotationNo).trim().replace(/-R\d+$/i, '');
  return readList(LOGS_KEY).filter(l => l.quotation_no === quotationNo || l.quotation_no === baseNo);
}

export async function createPaymentLog(logData) {
  const list = readList(LOGS_KEY);
  const created = {
    ...logData,
    id: Date.now(),
    payment_timestamp: logData.payment_timestamp || new Date().toISOString()
  };
  writeList(LOGS_KEY, [created, ...list]);
  return created;
}

export async function getPaymentProgressList() {
  return readList(QUOT_PROGRESS_KEY);
}

export async function getPaymentProgressByQuotation(quotationNo) {
  if (!quotationNo) return null;
  const baseNo = String(quotationNo).trim().replace(/-R\d+$/i, '');
  return readList(QUOT_PROGRESS_KEY).find(p => p.quotation_no === quotationNo || p.quotation_no === baseNo) || null;
}

export async function createPaymentProgress(progressData) {
  const list = readList(QUOT_PROGRESS_KEY);
  const created = { ...progressData, id: progressData.id || Date.now(), created_at: new Date().toISOString() };
  writeList(QUOT_PROGRESS_KEY, [created, ...list]);
  return created;
}

export async function addPaymentToProgress({ quotationNo, amount, isAdvance = false, ...rest }) {
  const list = readList(QUOT_PROGRESS_KEY);
  const amt = Number(amount || 0);
  let target = list.find(p => p.quotation_no === quotationNo);
  if (!target) {
    target = {
      id: Date.now(),
      quotation_no: quotationNo,
      final_negotiated_amount: Number(rest.finalNegotiatedAmount || 0),
      advance_amt: isAdvance ? amt : 0,
      after_advance_payment: isAdvance ? 0 : amt,
      total_invoice_amt: 0,
      status: 'pending'
    };
    writeList(QUOT_PROGRESS_KEY, [target, ...list]);
  } else {
    target = {
      ...target,
      advance_amt: Number(target.advance_amt || 0) + (isAdvance ? amt : 0),
      after_advance_payment: Number(target.after_advance_payment || 0) + (isAdvance ? 0 : amt)
    };
    const collected = target.advance_amt + target.after_advance_payment;
    if (target.final_negotiated_amount > 0 && collected >= target.final_negotiated_amount) {
      target.status = 'completed';
    }
    writeList(QUOT_PROGRESS_KEY, list.map(p => (p.quotation_no === quotationNo ? target : p)));
  }

  await createPaymentLog({ quotation_no: quotationNo, amount: amt, is_advance: isAdvance, ...rest });
  return target;
}

export async function syncInvoiceAmountToProgress(quotationNo, invoiceTotal) {
  const list = readList(QUOT_PROGRESS_KEY);
  const next = list.map(p =>
    p.quotation_no === quotationNo ? { ...p, total_invoice_amt: Number(invoiceTotal || 0) } : p
  );
  writeList(QUOT_PROGRESS_KEY, next);
}

export async function getSalesPersons() {
  return [];
}

export async function getPaymentProgressPaginated({ page = 1, limit = 50, searchQuery = '', status = 'all' } = {}) {
  let list = readList(QUOT_PROGRESS_KEY);
  if (status && status !== 'all') {
    list = list.filter(p => String(p.status || '').toLowerCase() === status.toLowerCase());
  }
  if (searchQuery && searchQuery.trim()) {
    const q = searchQuery.trim().toLowerCase();
    list = list.filter(p =>
      [p.quotation_no, p.client_name, p.client_contact].some(v => String(v || '').toLowerCase().includes(q))
    );
  }
  const totalCount = list.length;
  const totalPages = Math.ceil(totalCount / limit) || 1;
  const from = (page - 1) * limit;
  return { data: list.slice(from, from + limit), totalCount, page, totalPages, error: null };
}

export async function getAllPaymentCounts() {
  const progress = readList(QUOT_PROGRESS_KEY);
  const logs = readList(LOGS_KEY);
  return {
    progressTotal: progress.length,
    progressPending: progress.filter(p => p.status === 'pending').length,
    progressCompleted: progress.filter(p => p.status === 'completed').length,
    logsTotal: logs.length
  };
}

export async function getPaymentProgressCounts() {
  const counts = await getAllPaymentCounts();
  return { pending: counts.progressPending, completed: counts.progressCompleted, total: counts.progressTotal };
}

export async function getPaymentLogsPaginated({
  page = 1,
  limit = 50,
  searchQuery = '',
  fromDate = '',
  toDate = '',
  typeFilter = 'all'
} = {}) {
  let list = readList(LOGS_KEY);
  if (fromDate) list = list.filter(l => (l.payment_timestamp || '') >= `${fromDate}T00:00:00`);
  if (toDate) list = list.filter(l => (l.payment_timestamp || '') <= `${toDate}T23:59:59.999Z`);
  if (typeFilter === 'advance') list = list.filter(l => l.is_advance === true);
  if (typeFilter === 'post') list = list.filter(l => l.is_advance === false);
  if (searchQuery && searchQuery.trim()) {
    const q = searchQuery.trim().toLowerCase();
    list = list.filter(l =>
      [l.quotation_no, l.client_name, l.client_contact, l.contact_person_name, l.follow_up_by]
        .some(v => String(v || '').toLowerCase().includes(q))
    );
  }
  const totalCount = list.length;
  const totalPages = Math.ceil(totalCount / limit) || 1;
  const from = (page - 1) * limit;
  return { data: list.slice(from, from + limit), totalCount, page, totalPages, error: null };
}

export async function getPaymentSummaryMetrics() {
  const data = readList(QUOT_PROGRESS_KEY);
  let totalNegotiated = 0;
  let totalAdvance = 0;
  let totalPostPaid = 0;
  let totalBilled = 0;
  let totalPending = 0;

  data.forEach(p => {
    const negotiated = Number(p.final_negotiated_amount || 0);
    const adv = Number(p.advance_amt || 0);
    const post = Number(p.after_advance_payment || 0);
    const billed = Number(p.total_invoice_amt || 0);
    totalNegotiated += negotiated;
    totalAdvance += adv;
    totalPostPaid += post;
    totalBilled += billed;
    totalPending += Math.max(0, negotiated - (adv + post));
  });

  const totalCollected = totalAdvance + totalPostPaid;
  return {
    totalNegotiated,
    totalCollected,
    totalAdvance,
    totalPostPaid,
    totalBilled,
    overallBalance: totalCollected - totalBilled,
    totalPending,
    count: data.length
  };
}

export async function fetchPaymentLogsByQuotationPaginated({ quotationNo, page = 1, limit = 50, searchQuery = '' } = {}) {
  if (!quotationNo) return { data: [], count: 0 };
  let list = await getPaymentLogsByQuotation(quotationNo);
  if (searchQuery && searchQuery.trim()) {
    const q = searchQuery.trim().toLowerCase();
    list = list.filter(l => [l.follow_up_by, l.client_name].some(v => String(v || '').toLowerCase().includes(q)));
  }
  const from = (page - 1) * limit;
  return { data: list.slice(from, from + limit), count: list.length };
}

export async function fetchPaymentProgressMap(quotationNos = []) {
  if (!Array.isArray(quotationNos) || quotationNos.length === 0) return {};
  const list = readList(QUOT_PROGRESS_KEY);
  const map = {};
  list.forEach(p => {
    if (p.quotation_no && quotationNos.includes(p.quotation_no)) {
      map[p.quotation_no] = p;
    }
  });
  return map;
}

export async function createChallanPaymentProgress(progressData) {
  const list = readList(CHALLAN_PROGRESS_KEY);
  const created = { ...progressData, id: progressData.id || Date.now(), created_at: new Date().toISOString() };
  writeList(CHALLAN_PROGRESS_KEY, [created, ...list]);
  return created;
}

export async function getChallanPaymentProgressPaginated({ page = 1, limit = 50, searchQuery = '', status = 'all' } = {}) {
  let list = readList(CHALLAN_PROGRESS_KEY);
  if (status && status !== 'all') {
    list = list.filter(p => String(p.status || '').toLowerCase() === status.toLowerCase());
  }
  if (searchQuery && searchQuery.trim()) {
    const q = searchQuery.trim().toLowerCase();
    list = list.filter(p => [p.challan_no, p.client_name].some(v => String(v || '').toLowerCase().includes(q)));
  }
  const totalCount = list.length;
  const totalPages = Math.ceil(totalCount / limit) || 1;
  const from = (page - 1) * limit;
  return { data: list.slice(from, from + limit), totalCount, page, totalPages, error: null };
}

export async function addPaymentToChallanProgress({ challanNo, amount, isAdvance = false, ...rest }) {
  const list = readList(CHALLAN_PROGRESS_KEY);
  const amt = Number(amount || 0);
  let target = list.find(p => p.challan_no === challanNo);
  if (!target) {
    target = {
      id: Date.now(),
      challan_no: challanNo,
      final_total_amt: Number(rest.finalTotalAmt || 0),
      advance_amt: isAdvance ? amt : 0,
      after_advance_amt: isAdvance ? 0 : amt,
      total_invoiced_amt: 0,
      status: 'pending'
    };
    writeList(CHALLAN_PROGRESS_KEY, [target, ...list]);
  } else {
    target = {
      ...target,
      advance_amt: Number(target.advance_amt || 0) + (isAdvance ? amt : 0),
      after_advance_amt: Number(target.after_advance_amt || 0) + (isAdvance ? 0 : amt)
    };
    const collected = target.advance_amt + target.after_advance_amt;
    if (target.final_total_amt > 0 && collected >= target.final_total_amt) {
      target.status = 'completed';
    }
    writeList(CHALLAN_PROGRESS_KEY, list.map(p => (p.challan_no === challanNo ? target : p)));
  }

  await createPaymentLog({ quotation_no: challanNo, amount: amt, is_advance: isAdvance, ...rest });
  return target;
}

export async function syncInvoiceAmountToChallanProgress(challanNoOrId, invoiceTotal) {
  const list = readList(CHALLAN_PROGRESS_KEY);
  const next = list.map(p =>
    p.challan_no === challanNoOrId || String(p.challan_id) === String(challanNoOrId)
      ? { ...p, total_invoiced_amt: Number(invoiceTotal || 0) }
      : p
  );
  writeList(CHALLAN_PROGRESS_KEY, next);
}

export async function getAllChallanPaymentCounts() {
  const list = readList(CHALLAN_PROGRESS_KEY);
  return {
    progressTotal: list.length,
    progressPending: list.filter(p => p.status === 'pending').length,
    progressCompleted: list.filter(p => p.status === 'completed').length
  };
}

export async function getChallanSummaryMetrics() {
  const data = readList(CHALLAN_PROGRESS_KEY);
  let totalNegotiated = 0;
  let totalAdvance = 0;
  let totalPostPaid = 0;
  let totalBilled = 0;
  let totalPending = 0;

  data.forEach(p => {
    const finalAmt = Number(p.final_total_amt || 0);
    const adv = Number(p.advance_amt || 0);
    const post = Number(p.after_advance_amt || 0);
    const billed = Number(p.total_invoiced_amt || 0);
    totalNegotiated += finalAmt;
    totalAdvance += adv;
    totalPostPaid += post;
    totalBilled += billed;
    totalPending += Math.max(0, finalAmt - (adv + post));
  });

  const totalCollected = totalAdvance + totalPostPaid;
  return {
    totalNegotiated,
    totalCollected,
    totalAdvance,
    totalPostPaid,
    totalBilled,
    overallBalance: totalCollected - totalBilled,
    totalPending,
    count: data.length
  };
}

export async function fetchPaymentLogsByChallan(challanNo) {
  if (!challanNo) return [];
  const cleanNo = String(challanNo).trim();
  return readList(LOGS_KEY).filter(l => l.quotation_no === cleanNo);
}
