import React, { useState, useMemo, useEffect } from 'react';
import toast from 'react-hot-toast';
import {
  Users,
  ShieldCheck,
  Plus,
  Search,
  Edit2,
  Trash2,
  Eye,
  EyeOff,
  Save,
  CheckCircle2,
  Lock,
  Sparkles,
  UserCheck,
  RotateCcw
} from 'lucide-react';
import ModalForm from '../components/ModalForm';
import {
  SYSTEM_PAGES,
  PERMISSION_ACTIONS,
  getStoredUsers,
  saveStoredUsers,
  buildDefaultPagePermissions,
  normalizePagePermissions
} from '../utils/permissions';

const ToggleSwitch = ({ checked, onChange, color = 'sky', label }) => {
  const activeBg =
    color === 'emerald'
      ? 'bg-emerald-500'
      : color === 'rose'
      ? 'bg-rose-500'
      : color === 'amber'
      ? 'bg-amber-500'
      : color === 'indigo'
      ? 'bg-indigo-500'
      : 'bg-sky-600';

  return (
    <button
      type="button"
      role="switch"
      aria-checked={!!checked}
      aria-label={label}
      onClick={onChange}
      className={`relative inline-flex h-5 w-9 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus:ring-2 focus:ring-sky-500/20 ${
        checked ? activeBg : 'bg-slate-200'
      }`}
    >
      <span
        className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
          checked ? 'translate-x-4' : 'translate-x-0'
        }`}
      />
    </button>
  );
};

export default function GlobalSettings() {
  const [users, setUsers] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedUserId, setSelectedUserId] = useState(null);
  const [draftPermissions, setDraftPermissions] = useState({});
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);

  // Add / Edit User Modal State
  const [showAddUserModal, setShowAddUserModal] = useState(false);
  const [showNewUserPassword, setShowNewUserPassword] = useState(false);
  const [newUser, setNewUser] = useState({
    user_name: '',
    name: '',
    password: '',
    email_id: '',
    number: '',
    role: 'user',
    department: '',
    status: 'active'
  });

  const [showEditUserModal, setShowEditUserModal] = useState(false);
  const [editingUser, setEditingUser] = useState(null);

  useEffect(() => {
    const loaded = getStoredUsers();
    setUsers(loaded);
    if (loaded.length > 0) {
      setSelectedUserId(loaded[0].id);
      setDraftPermissions(normalizePagePermissions(loaded[0].pagePermissions, loaded[0].role));
    }
  }, []);

  const selectedUser = useMemo(
    () => users.find((u) => String(u.id) === String(selectedUserId)) || null,
    [users, selectedUserId]
  );

  const handleSelectUser = (user) => {
    setSelectedUserId(user.id);
    setDraftPermissions(normalizePagePermissions(user.pagePermissions, user.role));
    setHasUnsavedChanges(false);
  };

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return users;
    return users.filter((u) =>
      [u.user_name, u.name, u.email_id, u.role, u.department]
        .some((v) => String(v || '').toLowerCase().includes(q))
    );
  }, [users, searchQuery]);

  // Toggle single permission cell
  const handleTogglePermission = (pageKey, actionKey) => {
    setDraftPermissions((prev) => {
      const current = prev[pageKey] || { read: true, write: false, edit: false, delete: false, visible: true };
      const nextVal = !current[actionKey];
      const nextPage = { ...current, [actionKey]: nextVal };

      // If write/edit/delete is turned on, automatically ensure read is enabled
      if (nextVal && ['write', 'edit', 'delete'].includes(actionKey)) {
        nextPage.read = true;
      }
      // If read is turned off, disable write/edit/delete
      if (!nextVal && actionKey === 'read') {
        nextPage.write = false;
        nextPage.edit = false;
        nextPage.delete = false;
      }

      return { ...prev, [pageKey]: nextPage };
    });
    setHasUnsavedChanges(true);
  };

  // Toggle all 5 permissions for a single page row
  const handleToggleRowAll = (pageKey) => {
    setDraftPermissions((prev) => {
      const current = prev[pageKey] || {};
      const allEnabled = PERMISSION_ACTIONS.every((a) => current[a.key] !== false);
      const nextState = !allEnabled;
      return {
        ...prev,
        [pageKey]: {
          visible: nextState,
          read: nextState,
          write: nextState,
          edit: nextState,
          delete: nextState,
        },
      };
    });
    setHasUnsavedChanges(true);
  };

  // Toggle a column across all pages
  const handleToggleColumnAll = (actionKey) => {
    setDraftPermissions((prev) => {
      const allEnabled = SYSTEM_PAGES.every((p) => prev[p.key]?.[actionKey] !== false);
      const nextState = !allEnabled;
      const updated = {};
      SYSTEM_PAGES.forEach((p) => {
        const cur = prev[p.key] || {};
        const nextRow = { ...cur, [actionKey]: nextState };
        if (nextState && ['write', 'edit', 'delete'].includes(actionKey)) {
          nextRow.read = true;
        }
        if (!nextState && actionKey === 'read') {
          nextRow.write = false;
          nextRow.edit = false;
          nextRow.delete = false;
        }
        updated[p.key] = nextRow;
      });
      return updated;
    });
    setHasUnsavedChanges(true);
  };

  // Quick Presets
  const applyPreset = (preset) => {
    const next = {};
    SYSTEM_PAGES.forEach((p) => {
      if (preset === 'full') {
        next[p.key] = { visible: true, read: true, write: true, edit: true, delete: true };
      } else if (preset === 'readonly') {
        const allow = p.key !== 'settings';
        next[p.key] = { visible: allow, read: allow, write: false, edit: false, delete: false };
      } else if (preset === 'staff') {
        const isAdminOnly = p.key === 'settings' || p.key === 'bulk-price-update';
        next[p.key] = {
          visible: !isAdminOnly,
          read: !isAdminOnly,
          write: !isAdminOnly && p.key !== 'dashboard',
          edit: false,
          delete: false,
        };
      } else if (preset === 'hideall') {
        next[p.key] = { visible: false, read: false, write: false, edit: false, delete: false };
      }
    });
    setDraftPermissions(next);
    setHasUnsavedChanges(true);
  };

  const handleResetUserDefaults = () => {
    if (!selectedUser) return;
    setDraftPermissions(buildDefaultPagePermissions(selectedUser.role));
    setHasUnsavedChanges(true);
  };

  const handleSavePermissions = () => {
    if (!selectedUser) return;
    const updatedUsers = users.map((u) =>
      String(u.id) === String(selectedUser.id)
        ? { ...u, pagePermissions: draftPermissions }
        : u
    );
    setUsers(updatedUsers);
    saveStoredUsers(updatedUsers, true);
    setHasUnsavedChanges(false);
    toast.success(`Permissions saved for "${selectedUser.user_name}"`);
  };

  // User CRUD Handlers
  const handleAddUserSubmit = (e) => {
    e.preventDefault();
    if (!newUser.user_name.trim() || !newUser.password.trim()) {
      toast.error('Username and password are required!');
      return;
    }
    const cleanUsername = newUser.user_name.trim();
    const exists = users.some(
      (u) => String(u.user_name || '').toLowerCase() === cleanUsername.toLowerCase()
    );
    if (exists) {
      toast.error('A user with this username already exists!');
      return;
    }

    const created = {
      id: `user_${Date.now()}`,
      user_name: cleanUsername,
      name: newUser.name.trim() || cleanUsername,
      password: newUser.password.trim(),
      email_id: newUser.email_id.trim() || null,
      number: newUser.number ? Number(newUser.number) : null,
      role: newUser.role.toLowerCase(),
      department: newUser.department.trim() || null,
      status: newUser.status || 'active',
      pagePermissions: buildDefaultPagePermissions(newUser.role),
    };

    const updated = [...users, created];
    setUsers(updated);
    saveStoredUsers(updated, true);
    handleSelectUser(created);

    toast.success('New user created! Configure their page permissions on the right.');
    setNewUser({
      user_name: '',
      name: '',
      password: '',
      email_id: '',
      number: '',
      role: 'user',
      department: '',
      status: 'active',
    });
    setShowAddUserModal(false);
  };

  const handleOpenEditUser = (user, e) => {
    e.stopPropagation();
    setEditingUser({ ...user });
    setShowEditUserModal(true);
  };

  const handleEditUserSubmit = (e) => {
    e.preventDefault();
    if (!editingUser?.user_name?.trim() || !editingUser?.password?.trim()) {
      toast.error('Username and password are required');
      return;
    }

    const updated = users.map((u) =>
      String(u.id) === String(editingUser.id)
        ? {
            ...u,
            user_name: editingUser.user_name.trim(),
            name: editingUser.name?.trim() || editingUser.user_name.trim(),
            password: editingUser.password.trim(),
            email_id: editingUser.email_id?.trim() || null,
            number: editingUser.number ? Number(editingUser.number) : null,
            role: editingUser.role.toLowerCase(),
            department: editingUser.department?.trim() || null,
            status: editingUser.status || 'active',
          }
        : u
    );

    setUsers(updated);
    saveStoredUsers(updated, true);
    toast.success('User details updated!');
    setShowEditUserModal(false);
    setEditingUser(null);
  };

  const handleDeleteUser = (user, e) => {
    e.stopPropagation();
    if (users.length <= 1) {
      toast.error('Cannot delete the last remaining user.');
      return;
    }
    if (!confirm(`Are you sure you want to delete user "${user.user_name}"?`)) return;

    const updated = users.filter((u) => String(u.id) !== String(user.id));
    setUsers(updated);
    saveStoredUsers(updated, true);

    if (String(selectedUserId) === String(user.id) && updated.length > 0) {
      handleSelectUser(updated[0]);
    }
    toast.success('User deleted!');
  };

  const getInitials = (name) => {
    if (!name) return '?';
    return name
      .split(' ')
      .map((n) => n[0])
      .join('')
      .slice(0, 2)
      .toUpperCase();
  };

  const activeUsersCount = users.filter((u) => String(u.status || '').toLowerCase() === 'active').length;
  const adminUsersCount = users.filter((u) => String(u.role || '').toUpperCase() === 'ADMIN').length;

  return (
    <div className="flex flex-col h-full min-h-0 space-y-3 overflow-hidden">
      {/* Top Summary Metrics */}
      <div className="shrink-0 grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Total Users</p>
            <p className="text-2xl font-extrabold text-slate-900 mt-0.5">{users.length}</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-sky-50 border border-sky-100 flex items-center justify-center text-sky-600">
            <Users size={19} />
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Active Accounts</p>
            <p className="text-2xl font-extrabold text-emerald-600 mt-0.5">{activeUsersCount}</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-100 flex items-center justify-center text-emerald-600">
            <UserCheck size={19} />
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Administrators</p>
            <p className="text-2xl font-extrabold text-indigo-600 mt-0.5">{adminUsersCount}</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600">
            <ShieldCheck size={19} />
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Managed Pages</p>
            <p className="text-2xl font-extrabold text-slate-900 mt-0.5">{SYSTEM_PAGES.length}</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-100 flex items-center justify-center text-amber-600">
            <Lock size={19} />
          </div>
        </div>
      </div>

      {/* Main Two-Column Global Settings Workspace */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-3 overflow-hidden">
        {/* Left Column: User Directory */}
        <div className="lg:col-span-4 xl:col-span-4 bg-white rounded-2xl border border-slate-200/80 shadow-sm flex flex-col min-h-0 overflow-hidden">
          <div className="p-3.5 border-b border-slate-100 flex items-center justify-between gap-2 bg-slate-50/50">
            <div>
              <h2 className="text-sm font-bold text-slate-900">User Accounts</h2>
              <p className="text-[11px] text-slate-500">Select a user to manage permissions</p>
            </div>
            <button
              onClick={() => setShowAddUserModal(true)}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold shadow-sm shadow-sky-600/20 transition-all active:scale-95"
            >
              <Plus size={14} />
              <span>Add User</span>
            </button>
          </div>

          <div className="p-3 border-b border-slate-100">
            <div className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search users by name, role, dept..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-slate-50/60 focus:bg-white focus:outline-none focus:ring-4 focus:ring-sky-500/10 focus:border-sky-500 text-xs transition-all"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5">
            {filteredUsers.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-400 font-medium">
                No matching users found.
              </div>
            ) : (
              filteredUsers.map((user) => {
                const isSelected = String(user.id) === String(selectedUserId);
                const isAdmin = String(user.role || '').toUpperCase() === 'ADMIN';
                const isActive = String(user.status || '').toLowerCase() === 'active';

                return (
                  <div
                    key={user.id}
                    onClick={() => handleSelectUser(user)}
                    className={`group p-3 rounded-xl border cursor-pointer transition-all flex items-center justify-between gap-2 ${
                      isSelected
                        ? 'bg-sky-50/80 border-sky-300 shadow-sm ring-1 ring-sky-500/20'
                        : 'bg-white border-slate-200/70 hover:bg-slate-50 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className={`w-9 h-9 rounded-xl flex items-center justify-center text-xs font-bold flex-shrink-0 ${
                          isSelected
                            ? 'bg-sky-600 text-white shadow-sm'
                            : 'bg-slate-100 text-slate-700 border border-slate-200'
                        }`}
                      >
                        {getInitials(user.name || user.user_name)}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-bold text-slate-900 truncate">
                            {user.name || user.user_name}
                          </span>
                          <span
                            className={`text-[9px] font-bold uppercase px-1.5 py-0.5 rounded-md ${
                              isAdmin
                                ? 'bg-indigo-50 text-indigo-700 border border-indigo-100'
                                : 'bg-slate-100 text-slate-600 border border-slate-200'
                            }`}
                          >
                            {user.role || 'user'}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 truncate">
                          @{user.user_name}
                          {user.department ? ` • ${user.department}` : ''}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 flex-shrink-0">
                      <span
                        className={`w-2 h-2 rounded-full mr-1 ${
                          isActive ? 'bg-emerald-500' : 'bg-rose-400'
                        }`}
                        title={isActive ? 'Active' : 'Inactive'}
                      />
                      <button
                        type="button"
                        onClick={(e) => handleOpenEditUser(user, e)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-sky-600 hover:bg-white border border-transparent hover:border-slate-200 transition-all"
                        title="Edit User"
                      >
                        <Edit2 size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => handleDeleteUser(user, e)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-white border border-transparent hover:border-rose-200 transition-all"
                        title="Delete User"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right Column: Page-Wise Permissions Matrix */}
        <div className="lg:col-span-8 xl:col-span-8 bg-white rounded-2xl border border-slate-200/80 shadow-sm flex flex-col min-h-0 overflow-hidden">
          {selectedUser ? (
            <>
              {/* Matrix Header */}
              <div className="p-3.5 border-b border-slate-100 bg-slate-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3 flex-shrink-0">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-sky-600 to-blue-600 text-white font-bold text-xs flex items-center justify-center shadow-sm flex-shrink-0">
                    {getInitials(selectedUser.name || selectedUser.user_name)}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h2 className="text-sm font-bold text-slate-900 truncate">
                        {selectedUser.name || selectedUser.user_name}
                      </h2>
                      <span className="text-[11px] font-medium text-slate-500">
                        (@{selectedUser.user_name})
                      </span>
                      {hasUnsavedChanges && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                          Unsaved Changes
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500">
                      Configure page-wise visibility and CRUD access independently for this user
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={handleResetUserDefaults}
                    className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 text-xs font-semibold transition-all"
                    title="Reset to role defaults"
                  >
                    <RotateCcw size={13} />
                    <span>Reset</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleSavePermissions}
                    className={`flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold shadow-sm transition-all active:scale-95 ${
                      hasUnsavedChanges
                        ? 'bg-sky-600 hover:bg-sky-700 text-white shadow-sky-600/20'
                        : 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-emerald-600/20'
                    }`}
                  >
                    {hasUnsavedChanges ? <Save size={14} /> : <CheckCircle2 size={14} />}
                    <span>{hasUnsavedChanges ? 'Save Permissions' : 'Saved'}</span>
                  </button>
                </div>
              </div>

              {/* Quick Presets Bar */}
              <div className="px-4 py-2.5 border-b border-slate-100 bg-white flex flex-wrap items-center justify-between gap-2 flex-shrink-0">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                  <Sparkles size={13} className="text-sky-600" />
                  Quick Presets:
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => applyPreset('full')}
                    className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-sky-50 text-sky-700 border border-sky-200 hover:bg-sky-100 transition-colors"
                  >
                    Full Access
                  </button>
                  <button
                    type="button"
                    onClick={() => applyPreset('staff')}
                    className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100 transition-colors"
                  >
                    Standard Staff
                  </button>
                  <button
                    type="button"
                    onClick={() => applyPreset('readonly')}
                    className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200 hover:bg-amber-100 transition-colors"
                  >
                    Read Only
                  </button>
                  <button
                    type="button"
                    onClick={() => applyPreset('hideall')}
                    className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 transition-colors"
                  >
                    Hide All
                  </button>
                </div>
              </div>

              {/* Permissions Table */}
              <div className="flex-1 overflow-auto min-h-0">
                <table className="w-full border-collapse min-w-[640px]">
                  <thead className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-3 text-left text-[11px] font-bold uppercase tracking-wider text-slate-600">
                        Page / Module
                      </th>
                      {PERMISSION_ACTIONS.map((action) => {
                        const allChecked = SYSTEM_PAGES.every(
                          (p) => draftPermissions[p.key]?.[action.key] !== false
                        );
                        return (
                          <th
                            key={action.key}
                            className="px-3 py-3 text-center text-[11px] font-bold uppercase tracking-wider text-slate-600"
                          >
                            <button
                              type="button"
                              onClick={() => handleToggleColumnAll(action.key)}
                              className="inline-flex flex-col items-center gap-0.5 hover:text-sky-600 transition-colors group"
                              title={`Toggle ${action.label} for all pages`}
                            >
                              <span>{action.label}</span>
                              <span className="text-[9px] font-semibold text-slate-400 group-hover:text-sky-600">
                                ({allChecked ? 'All On' : 'Toggle All'})
                              </span>
                            </button>
                          </th>
                        );
                      })}
                      <th className="px-3 py-3 text-center text-[11px] font-bold uppercase tracking-wider text-slate-600">
                        Row
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {SYSTEM_PAGES.map((page) => {
                      const perms = draftPermissions[page.key] || {};
                      const isVisible = perms.visible !== false;
                      const allOn = PERMISSION_ACTIONS.every((a) => perms[a.key] !== false);

                      return (
                        <tr key={page.key} className="hover:bg-sky-50/30 transition-colors">
                          <td className="px-4 py-2.5 text-left">
                            <div className="flex items-center gap-2.5">
                              <span
                                className={`w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0 ${
                                  isVisible
                                    ? 'bg-sky-50 text-sky-600 border border-sky-100'
                                    : 'bg-slate-100 text-slate-400 border border-slate-200'
                                }`}
                              >
                                {isVisible ? <Eye size={14} /> : <EyeOff size={14} />}
                              </span>
                              <div>
                                <p className="text-xs font-bold text-slate-800">{page.label}</p>
                                <p className="text-[10px] text-slate-400 font-medium">{page.category}</p>
                              </div>
                            </div>
                          </td>

                          <td className="px-3 py-2.5 text-center">
                            <div className="flex justify-center">
                              <ToggleSwitch
                                checked={perms.visible !== false}
                                onChange={() => handleTogglePermission(page.key, 'visible')}
                                color="indigo"
                                label={`${page.label} Show/Hide`}
                              />
                            </div>
                          </td>

                          <td className="px-3 py-2.5 text-center">
                            <div className="flex justify-center">
                              <ToggleSwitch
                                checked={perms.read !== false}
                                onChange={() => handleTogglePermission(page.key, 'read')}
                                color="sky"
                                label={`${page.label} Read`}
                              />
                            </div>
                          </td>

                          <td className="px-3 py-2.5 text-center">
                            <div className="flex justify-center">
                              <ToggleSwitch
                                checked={perms.write !== false}
                                onChange={() => handleTogglePermission(page.key, 'write')}
                                color="emerald"
                                label={`${page.label} Write`}
                              />
                            </div>
                          </td>

                          <td className="px-3 py-2.5 text-center">
                            <div className="flex justify-center">
                              <ToggleSwitch
                                checked={perms.edit !== false}
                                onChange={() => handleTogglePermission(page.key, 'edit')}
                                color="amber"
                                label={`${page.label} Edit`}
                              />
                            </div>
                          </td>

                          <td className="px-3 py-2.5 text-center">
                            <div className="flex justify-center">
                              <ToggleSwitch
                                checked={perms.delete !== false}
                                onChange={() => handleTogglePermission(page.key, 'delete')}
                                color="rose"
                                label={`${page.label} Delete`}
                              />
                            </div>
                          </td>

                          <td className="px-3 py-2.5 text-center">
                            <button
                              type="button"
                              onClick={() => handleToggleRowAll(page.key)}
                              className={`px-2 py-1 rounded-lg text-[10px] font-bold border transition-colors ${
                                allOn
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                                  : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                              }`}
                            >
                              {allOn ? 'All On' : 'Enable All'}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <div className="flex-1 flex items-center justify-center text-sm text-slate-400">
              Select a user from the left panel to configure permissions.
            </div>
          )}
        </div>
      </div>

      {/* Add User Modal */}
      <ModalForm
        isOpen={showAddUserModal}
        onClose={() => setShowAddUserModal(false)}
        title="Add New User"
        onSubmit={handleAddUserSubmit}
        submitText="Create User"
        maxWidth="max-w-lg"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Full Name</label>
              <input
                type="text"
                value={newUser.name}
                onChange={(e) => setNewUser({ ...newUser, name: e.target.value })}
                placeholder="e.g. Rohan Sharma"
                className="hr-input"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Username *</label>
              <input
                type="text"
                required
                value={newUser.user_name}
                onChange={(e) => setNewUser({ ...newUser, user_name: e.target.value })}
                placeholder="e.g. rohan"
                className="hr-input"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Password *</label>
              <div className="relative">
                <input
                  type={showNewUserPassword ? 'text' : 'password'}
                  required
                  value={newUser.password}
                  onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
                  placeholder="Enter password"
                  className="hr-input pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowNewUserPassword((prev) => !prev)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 transition cursor-pointer"
                  title={showNewUserPassword ? 'Hide password' : 'Show password'}
                >
                  {showNewUserPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Role</label>
              <select
                value={newUser.role}
                onChange={(e) => setNewUser({ ...newUser, role: e.target.value })}
                className="hr-input"
              >
                <option value="user">User</option>
                <option value="admin">Admin</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Email</label>
              <input
                type="email"
                value={newUser.email_id}
                onChange={(e) => setNewUser({ ...newUser, email_id: e.target.value })}
                placeholder="user@company.com"
                className="hr-input"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Phone Number</label>
              <input
                type="tel"
                value={newUser.number}
                onChange={(e) => setNewUser({ ...newUser, number: e.target.value })}
                placeholder="9876543210"
                className="hr-input"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Department</label>
              <input
                type="text"
                value={newUser.department}
                onChange={(e) => setNewUser({ ...newUser, department: e.target.value })}
                placeholder="Sales / Accounts / Store"
                className="hr-input"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Status</label>
              <select
                value={newUser.status}
                onChange={(e) => setNewUser({ ...newUser, status: e.target.value })}
                className="hr-input"
              >
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
          </div>
        </div>
      </ModalForm>

      {/* Edit User Modal */}
      <ModalForm
        isOpen={showEditUserModal}
        onClose={() => {
          setShowEditUserModal(false);
          setEditingUser(null);
        }}
        title="Edit User Account"
        onSubmit={handleEditUserSubmit}
        submitText="Update User"
        maxWidth="max-w-lg"
      >
        {editingUser && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">Full Name</label>
                <input
                  type="text"
                  value={editingUser.name || ''}
                  onChange={(e) => setEditingUser({ ...editingUser, name: e.target.value })}
                  className="hr-input"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">Username *</label>
                <input
                  type="text"
                  required
                  value={editingUser.user_name || ''}
                  onChange={(e) => setEditingUser({ ...editingUser, user_name: e.target.value })}
                  className="hr-input"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">Password *</label>
                <input
                  type="password"
                  required
                  value={editingUser.password || ''}
                  onChange={(e) => setEditingUser({ ...editingUser, password: e.target.value })}
                  className="hr-input"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">Role</label>
                <select
                  value={editingUser.role || 'user'}
                  onChange={(e) => setEditingUser({ ...editingUser, role: e.target.value })}
                  className="hr-input"
                >
                  <option value="user">Employee / Staff</option>
                  <option value="admin">Administrator</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">Email</label>
                <input
                  type="email"
                  value={editingUser.email_id || ''}
                  onChange={(e) => setEditingUser({ ...editingUser, email_id: e.target.value })}
                  className="hr-input"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">Phone Number</label>
                <input
                  type="tel"
                  value={editingUser.number || ''}
                  onChange={(e) => setEditingUser({ ...editingUser, number: e.target.value })}
                  className="hr-input"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">Department</label>
                <input
                  type="text"
                  value={editingUser.department || ''}
                  onChange={(e) => setEditingUser({ ...editingUser, department: e.target.value })}
                  className="hr-input"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">Status</label>
                <select
                  value={editingUser.status || 'active'}
                  onChange={(e) => setEditingUser({ ...editingUser, status: e.target.value })}
                  className="hr-input"
                >
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </select>
              </div>
            </div>
          </div>
        )}
      </ModalForm>
    </div>
  );
}
