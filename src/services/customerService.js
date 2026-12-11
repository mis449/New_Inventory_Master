import useDataStore from '../store/dataStore';

export const fetchCustomersPaginated = async ({ page = 1, limit = 50, searchQuery = '' } = {}) => {
  let list = useDataStore.getState().customers || [];
  const trimmed = String(searchQuery || '').trim().toLowerCase();
  if (trimmed) {
    list = list.filter(c =>
      [c.name, c.mobile, c.company, c.cityState].some(v => String(v || '').toLowerCase().includes(trimmed))
    );
  }
  const from = (page - 1) * limit;
  return {
    data: list.slice(from, from + limit),
    count: list.length
  };
};

export const getCustomerById = async (id) => {
  if (!id) return null;
  return (useDataStore.getState().customers || []).find(c => String(c.id) === String(id)) || null;
};

export const fetchClientRecordCounts = async () => {
  return { quotationsCount: 0, challansCount: 0 };
};
