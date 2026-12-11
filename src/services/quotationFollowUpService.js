const STORAGE_KEY = 'ims_quotation_follow_ups';

const readList = () => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch (_) {
    return [];
  }
};

export const getQuotationFollowUps = async ({ searchQuery = '' } = {}) => {
  const rawList = readList();
  const q = searchQuery ? searchQuery.trim().toLowerCase() : '';
  const enrichedList = rawList.map(item => ({
    id: item.id,
    quotationNumber: item.quotation_number,
    followUpDate: item.follow_up_date,
    doneBy: item.done_by,
    response: item.response || '',
    remarks: item.remarks || '',
    nextFollowUp: item.next_follow_up,
    createdAt: item.created_at,
    customerName: item.customer_name || '-',
    quotationDate: item.quotation_date || '-',
    quotationStatus: item.quotation_status || 'Active'
  }));

  const filtered = q
    ? enrichedList.filter(item =>
        [item.quotationNumber, item.customerName, item.doneBy, item.remarks, item.response]
          .some(v => String(v || '').toLowerCase().includes(q))
      )
    : enrichedList;

  const groupsMap = new Map();
  filtered.forEach(item => {
    const key = item.quotationNumber;
    if (!groupsMap.has(key)) groupsMap.set(key, []);
    groupsMap.get(key).push(item);
  });

  const groupedResult = [];
  groupsMap.forEach((records, quotNo) => {
    records.sort((a, b) => new Date(b.createdAt || b.followUpDate) - new Date(a.createdAt || a.followUpDate));
    groupedResult.push({
      quotationNumber: quotNo,
      latestRecord: records[0],
      history: records
    });
  });

  return groupedResult;
};

export const createQuotationFollowUp = async (payload) => {
  const list = readList();
  const created = {
    id: Date.now(),
    quotation_number: payload.quotation_number,
    done_by: payload.done_by,
    response: payload.response,
    remarks: payload.remarks,
    next_follow_up: payload.next_follow_up || null,
    follow_up_date: new Date().toISOString(),
    created_at: new Date().toISOString()
  };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([created, ...list]));
  } catch (_) {}
  return created;
};

export const getUsersList = async () => {
  try {
    const raw = localStorage.getItem('ims_users');
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch (_) {
    return [];
  }
};
