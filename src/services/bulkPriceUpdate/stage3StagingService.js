import useDataStore from '../../store/dataStore';

const localTrackers = new Map();
const localStagedRows = new Map();

export async function getActiveTracker() {
  for (const tracker of localTrackers.values()) {
    if (tracker.status === 'in progress') return tracker;
  }
  return null;
}

export async function discardActiveTracker(updateId) {
  if (!updateId) return;
  localTrackers.delete(updateId);
  localStagedRows.delete(updateId);
}

export async function getOrCreateTracker(existingUpdateId, fileName) {
  if (existingUpdateId) return existingUpdateId;
  const updateId = `local_${Date.now()}`;
  localTrackers.set(updateId, {
    update_id: updateId,
    file_name: fileName || 'Uploaded Price List',
    status: 'in progress',
    created_at: new Date().toISOString()
  });
  localStagedRows.set(updateId, new Map());
  return updateId;
}

function stageRows(updateId, rows = []) {
  if (!updateId || rows.length === 0) return 0;
  if (!localStagedRows.has(updateId)) localStagedRows.set(updateId, new Map());
  const map = localStagedRows.get(updateId);
  rows.forEach(r => map.set(r.item_code, r));
  return rows.length;
}

export async function stageSafeUpdates(updateId, safeRows = []) {
  const records = safeRows.map(r => ({
    update_id: updateId,
    item_code: r.item_code,
    item_name: r.item_name || null,
    brand: r.brand || null,
    type: 'safe',
    old_price: r.old_price,
    new_price: r.new_price
  }));
  return stageRows(updateId, records);
}

export async function stageConflictingUpdates(updateId, resolvedRows = []) {
  const records = resolvedRows.map(r => ({
    update_id: updateId,
    item_code: r.item_code,
    item_name: r.item_name || null,
    brand: r.brand || null,
    type: 'conflicting',
    old_price: r.old_price !== undefined ? r.old_price : null,
    new_price: r.new_price
  }));
  return stageRows(updateId, records);
}

export async function stageNewItemUpdates(updateId, newItemsRows = []) {
  const records = newItemsRows.map(r => ({
    update_id: updateId,
    item_code: r.item_code,
    item_name: r.item_name || r.item_code,
    brand: r.brand || null,
    type: 'new item',
    old_price: null,
    new_price: r.new_price
  }));
  return stageRows(updateId, records);
}

export async function revertSection(updateId, sectionType) {
  if (!updateId || !sectionType) return;
  const map = localStagedRows.get(updateId);
  if (!map) return;
  for (const [key, row] of map.entries()) {
    if (row.type === sectionType) map.delete(key);
  }
}

export async function pushAllUpdates(updateId) {
  if (!updateId) throw new Error('Missing updateId for push.');
  const map = localStagedRows.get(updateId) || new Map();
  const rows = Array.from(map.values());
  const store = useDataStore.getState();

  for (const r of rows) {
    if (r.type === 'new item') {
      await store.addNewItem({
        ItemCode: r.item_code,
        ItemName: r.item_name || r.item_code,
        BrandName: r.brand || '',
        MRP: r.new_price
      });
    } else {
      await store.updateItemPrice(r.item_code, r.new_price);
    }
  }

  const tracker = localTrackers.get(updateId);
  if (tracker) {
    tracker.status = 'completed';
    try {
      const raw = localStorage.getItem('bulk_price_update_history');
      const hist = raw ? JSON.parse(raw) : [];
      hist.unshift({ ...tracker, updated_count: rows.length });
      localStorage.setItem('bulk_price_update_history', JSON.stringify(hist));
    } catch (_) {}
  }

  return { updated_count: rows.length };
}

export async function getStagedSummary(updateId) {
  const summary = { safe: 0, conflicting: 0, new_item: 0 };
  if (!updateId) return summary;
  const map = localStagedRows.get(updateId);
  if (!map) return summary;
  for (const row of map.values()) {
    if (row.type === 'safe') summary.safe++;
    else if (row.type === 'conflicting') summary.conflicting++;
    else if (row.type === 'new item') summary.new_item++;
  }
  return summary;
}
