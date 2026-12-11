export const USERS_STORAGE_KEY = 'ims_users';

export const PERMISSION_ACTIONS = [
  { key: 'visible', label: 'Show / Hide' },
  { key: 'read', label: 'Read' },
  { key: 'write', label: 'Write' },
  { key: 'edit', label: 'Edit' },
  { key: 'delete', label: 'Delete' },
];

export const SYSTEM_PAGES = [
  { key: 'dashboard', label: 'Dashboard', path: '/dashboard', category: 'Overview' },
  { key: 'create-indent', label: 'Inventory', path: '/create-indent', category: 'Inventory & Catalog' },
  { key: 'master', label: 'Item Details', path: '/master', category: 'Inventory & Catalog' },
  { key: 'bulk-price-update', label: 'Bulk Price Update', path: '/bulk-price-update', category: 'Inventory & Catalog' },
  { key: 'item-tracker', label: 'Item Tracker', path: '/item-tracker', category: 'Inventory & Catalog' },
  { key: 'item-summary', label: 'Dead Stock', path: '/item-summary', category: 'Inventory & Catalog' },
  { key: 'purchase', label: 'Purchase', path: '/purchase', category: 'Sales & Purchase' },
  { key: 'sales', label: 'Quotation', path: '/sales', category: 'Sales & Purchase' },
  { key: 'order', label: 'Order', path: '/order', category: 'Sales & Purchase' },
  { key: 'order-summary', label: 'Order Summary', path: '/order-summary', category: 'Sales & Purchase' },
  { key: 'payments', label: 'Payments', path: '/payments', category: 'Sales & Purchase' },
  { key: 'clients', label: 'Clients', path: '/clients', category: 'Clients & System' },
  { key: 'client-walk-in', label: 'Client Walk-In', path: '/client-walk-in', category: 'Clients & System' },
  { key: 'settings', label: 'Global Settings', path: '/settings', category: 'Clients & System' },
];

export function buildDefaultPagePermissions(role = 'user') {
  const isAdmin = String(role || '').toUpperCase() === 'ADMIN';
  const map = {};
  SYSTEM_PAGES.forEach((page) => {
    if (isAdmin) {
      map[page.key] = { read: true, write: true, edit: true, delete: true, visible: true };
    } else {
      const isRestricted = page.key === 'settings' || page.key === 'bulk-price-update';
      map[page.key] = {
        read: !isRestricted,
        write: !isRestricted && page.key !== 'dashboard',
        edit: false,
        delete: false,
        visible: !isRestricted && page.key !== 'dashboard' && page.key !== 'master' && page.key !== 'item-summary',
      };
    }
  });
  return map;
}

export function normalizePagePermissions(existing, role = 'user') {
  const defaults = buildDefaultPagePermissions(role);
  const result = {};
  SYSTEM_PAGES.forEach((page) => {
    result[page.key] = {
      ...defaults[page.key],
      ...(existing?.[page.key] || {}),
    };
  });
  return result;
}

export function getDefaultUsers() {
  return [
    {
      id: 'local-admin',
      user_name: 'admin',
      name: 'Admin',
      password: 'admin123',
      email_id: 'admin@local',
      number: null,
      role: 'admin',
      department: 'Management',
      status: 'active',
      pagePermissions: buildDefaultPagePermissions('admin'),
    },
    {
      id: 'local-user',
      user_name: 'user',
      name: 'Employee 1',
      password: 'user123',
      email_id: 'user@local',
      number: null,
      role: 'user',
      department: 'Sales',
      status: 'active',
      pagePermissions: buildDefaultPagePermissions('user'),
    },
  ];
}

export function getStoredUsers() {
  try {
    const raw = localStorage.getItem(USERS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.map((u) => ({
          ...u,
          pagePermissions: normalizePagePermissions(u.pagePermissions, u.role),
        }));
      }
    }
  } catch (_) {}
  const defaults = getDefaultUsers();
  saveStoredUsers(defaults, false);
  return defaults;
}

export function saveStoredUsers(users, notify = true) {
  try {
    localStorage.setItem(USERS_STORAGE_KEY, JSON.stringify(users));
    if (notify && typeof window !== 'undefined') {
      window.dispatchEvent(new Event('ims-permissions-updated'));
    }
  } catch (_) {}
}

export function resolveUserRecord(activeUser) {
  const users = getStoredUsers();
  if (!activeUser) return users[0];

  const found = users.find(
    (u) =>
      String(u.id) === String(activeUser.id) ||
      (activeUser.user_name && String(u.user_name).toLowerCase() === String(activeUser.user_name).toLowerCase()) ||
      (activeUser.email && u.email_id && String(u.email_id).toLowerCase() === String(activeUser.email).toLowerCase())
  );

  if (found) return found;

  return {
    ...activeUser,
    pagePermissions: normalizePagePermissions(activeUser.pagePermissions, activeUser.role),
  };
}

export function getPageKeyFromPath(pathname = '') {
  const clean = pathname.replace(/\/+$/, '');
  const matched = SYSTEM_PAGES.find((p) => p.path === clean);
  return matched ? matched.key : null;
}

export function canUserAccessPage(pagePermissions, pageKey, action = 'read') {
  if (!pageKey || !pagePermissions) return true;
  const perms = pagePermissions[pageKey];
  if (!perms) return true;
  return perms[action] !== false;
}
