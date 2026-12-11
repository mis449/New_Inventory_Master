const STORAGE_KEY = 'ims_client_walk_ins';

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

export async function generateNextVisitId() {
  const list = readList();
  const nextNum = list.length + 1;
  return `PGW-${String(nextNum).padStart(4, '0')}`;
}

export async function getSalesPersons() {
  return [];
}

export async function createClientWalkIn(walkInData) {
  const list = readList();
  const visitId = walkInData.visit_id || (await generateNextVisitId());
  const created = {
    ...walkInData,
    id: Date.now(),
    visit_id: visitId,
    created_at: new Date().toISOString()
  };
  writeList([created, ...list]);
  return { data: created, error: null };
}

export async function updateClientWalkIn(id, walkInData) {
  const list = readList();
  let updated = null;
  const next = list.map(item => {
    if (String(item.id) === String(id)) {
      updated = { ...item, ...walkInData };
      return updated;
    }
    return item;
  });
  writeList(next);
  return { data: updated, error: null };
}

export async function deleteClientWalkIn(id) {
  const list = readList().filter(item => String(item.id) !== String(id));
  writeList(list);
  return { error: null };
}

export async function getClientWalkIns({
  page = 1,
  limit = 50,
  searchQuery = '',
  fromDate = '',
  toDate = ''
} = {}) {
  let list = readList();
  if (fromDate) list = list.filter(i => (i.visit_date || '') >= fromDate);
  if (toDate) list = list.filter(i => (i.visit_date || '') <= toDate);
  if (searchQuery && searchQuery.trim()) {
    const q = searchQuery.trim().toLowerCase();
    list = list.filter(i =>
      [i.name, i.visit_id, i.contact_number, i.architect_interior, i.site_address, i.stage_of_site, i.attended_by]
        .some(v => String(v || '').toLowerCase().includes(q))
    );
  }
  const totalCount = list.length;
  const totalPages = Math.ceil(totalCount / limit) || 1;
  const from = (page - 1) * limit;
  return {
    data: list.slice(from, from + limit),
    totalCount,
    page,
    totalPages,
    error: null
  };
}
