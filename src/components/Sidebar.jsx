import React from 'react';
import { NavLink } from 'react-router-dom';
import {
  FileText,
  Settings,
  LogOut as LogOutIcon,
  X,
  Users,
  ClipboardList,
  ShoppingCart,
  LayoutGrid,
  Tags,
  TrendingUp,
  UserCheck,
  PackageSearch,
  Package,
  CreditCard,
  BookOpen,
  Activity,
  ChevronsLeft,
  ChevronsRight
} from 'lucide-react';
import { useAuthStore } from '../store/authStore';
import { useAuth } from '../context/AuthContext';
import useDataStore from '../store/dataStore';
const parekhLogo = '/logo.png';

const getLocalCount = (key) => {
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.length : 0;
  } catch (_) {
    return 0;
  }
};

const Sidebar = ({ isOpen, onClose, isCollapsed = false, onToggleCollapse }) => {
  const { user, logout } = useAuthStore();
  const { pagePermissions } = useAuth();
  const { items, customers, quotations } = useDataStore();

  const itemsCount = (items || []).length;
  const customersCount = (customers || []).length;
  const quotationsList = quotations || [];
  const quotationsCount = quotationsList.length;
  const ordersCount = quotationsList.filter(q =>
    ['Confirmed', 'In Progress', 'Completed', 'Challan Submitted', 'Final'].includes(q.status)
  ).length;
  const purchasesCount = getLocalCount('ims_purchases');
  const paymentsCount = getLocalCount('ims_payment_logs');
  const walkinsCount = getLocalCount('ims_walkins');

  const handleLogout = () => {
    logout();
    localStorage.clear();
    window.location.href = '/login';
  };

  const allSections = [
    {
      title: 'Overview',
      items: [
        { key: 'dashboard', path: '/dashboard', icon: TrendingUp, label: 'Dashboard' },
      ],
    },
    {
      title: 'Inventory & Catalog',
      items: [
        { key: 'create-indent', path: '/create-indent', icon: Package, label: 'Inventory', count: itemsCount },
        { key: 'master', path: '/master', icon: LayoutGrid, label: 'Item Details', count: itemsCount },
        { key: 'bulk-price-update', path: '/bulk-price-update', icon: Tags, label: 'Bulk Price Update' },
        { key: 'item-tracker', path: '/item-tracker', icon: PackageSearch, label: 'Item Tracker' },
        { key: 'item-summary', path: '/item-summary', icon: Activity, label: 'Dead Stock', count: itemsCount },
      ],
    },
    {
      title: 'Sales & Purchase',
      items: [
        { key: 'purchase', path: '/purchase', icon: ShoppingCart, label: 'Purchase', count: purchasesCount },
        { key: 'sales', path: '/sales', icon: FileText, label: 'Quotation', count: quotationsCount },
        { key: 'order', path: '/order', icon: ShoppingCart, label: 'Order', count: ordersCount },
        { key: 'order-summary', path: '/order-summary', icon: ClipboardList, label: 'Order Summary' },
        { key: 'payments', path: '/payments', icon: CreditCard, label: 'Payments', count: paymentsCount },
        { key: 'ledger', path: '/ledger', icon: BookOpen, label: 'Ledger' },
      ],
    },
    {
      title: 'Clients & System',
      items: [
        { key: 'clients', path: '/clients', icon: Users, label: 'Clients', count: customersCount },
        { key: 'client-walk-in', path: '/client-walk-in', icon: UserCheck, label: 'Client Walk-In', count: walkinsCount },
        { key: 'settings', path: '/settings', icon: Settings, label: 'Global Settings' },
      ],
    },
  ];

  const isAdmin = user?.role?.toUpperCase() === 'ADMIN';
  const sections = allSections
    .map((section) => ({
      ...section,
      items: section.items.filter((item) => {
        const perm = pagePermissions?.[item.key];
        if (perm) {
          return perm.visible !== false && perm.read !== false;
        }
        return isAdmin || item.key !== 'settings';
      }),
    }))
    .filter((section) => section.items.length > 0);

  return (
    <>
      {/* Mobile Overlay */}
      {isOpen && (
        <div
          className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-40 lg:hidden"
          onClick={onClose}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 bg-white border-r border-slate-200/80 z-50 transform transition-all duration-300 ease-in-out lg:translate-x-0 shadow-sm ${
          isCollapsed ? 'w-64 lg:w-[70px]' : 'w-64 lg:w-52 2xl:w-56'
        } ${isOpen ? 'translate-x-0' : '-translate-x-full'}`}
      >
        <div className="flex flex-col h-full min-h-0">
          {/* Logo & Collapse Toggle Section */}
          <div
            className={`px-3 h-14 sm:h-16 border-b border-slate-100 flex items-center flex-shrink-0 ${
              isCollapsed ? 'lg:justify-center justify-between' : 'justify-between'
            }`}
          >
            <div className={`flex items-center gap-2 min-w-0 ${isCollapsed ? 'lg:hidden' : ''}`}>
              <div className="w-8 h-8 rounded-lg flex items-center justify-center overflow-hidden bg-slate-50 p-1 border border-slate-200/80 shadow-sm flex-shrink-0">
                <img
                  src={parekhLogo}
                  alt="Parekh Gallerium Logo"
                  className="w-full h-full object-contain"
                />
              </div>
              <div className="min-w-0">
                <span className="text-[13px] font-extrabold text-slate-900 tracking-tight block truncate">
                  Parekh Gallerium
                </span>
              </div>
            </div>

            {/* Desktop Collapse/Expand Button */}
            {onToggleCollapse && (
              <button
                type="button"
                onClick={onToggleCollapse}
                title={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                className="hidden lg:flex items-center justify-center w-7 h-7 rounded-lg text-slate-400 hover:text-sky-600 hover:bg-sky-50 border border-slate-200/70 transition-all flex-shrink-0"
              >
                {isCollapsed ? <ChevronsRight size={15} /> : <ChevronsLeft size={15} />}
              </button>
            )}

            {/* Mobile Close Button */}
            <button
              type="button"
              onClick={onClose}
              className="lg:hidden p-1.5 text-slate-400 hover:text-sky-600 hover:bg-sky-50 rounded-lg transition-colors"
              aria-label="Close sidebar"
            >
              <X size={18} />
            </button>
          </div>

          {/* Navigation */}
          <nav className="flex-1 min-h-0 overflow-y-auto py-2 px-2.5 space-y-2">
            {sections.map((section) => (
              <div key={section.title} className="space-y-0.5">
                {!isCollapsed ? (
                  <p className="px-2.5 pb-0.5 text-[9.5px] font-bold uppercase tracking-wider text-slate-400 truncate">
                    {section.title}
                  </p>
                ) : (
                  <div className="hidden lg:block border-t border-slate-100 my-1.5 mx-2" />
                )}
                <div className="space-y-0.5">
                  {section.items.map((item) => (
                    <NavLink
                      key={item.path}
                      to={item.path}
                      onClick={onClose}
                      title={isCollapsed ? item.label : undefined}
                      className={({ isActive }) => `
                        flex items-center rounded-xl transition-all duration-150 group text-[12.5px]
                        ${isCollapsed ? 'lg:justify-center lg:px-0 lg:py-2.5 px-2.5 py-2 justify-between' : 'justify-between px-2.5 py-2'}
                        ${
                          isActive
                            ? 'bg-gradient-to-r from-sky-600 to-sky-500 text-white font-bold shadow-sm shadow-sky-600/20'
                            : 'text-slate-700 hover:bg-slate-100/80 hover:text-slate-900 font-semibold'
                        }
                      `}
                    >
                      {({ isActive }) => (
                        <>
                          <div className={`flex items-center gap-2 min-w-0 ${isCollapsed ? 'lg:justify-center' : ''}`}>
                            <item.icon
                              size={16}
                              className={`flex-shrink-0 transition-transform duration-150 group-hover:scale-105 ${
                                isActive ? 'text-white' : 'text-slate-400 group-hover:text-sky-600'
                              }`}
                            />
                            <span className={`leading-tight truncate ${isCollapsed ? 'lg:hidden' : ''}`}>
                              {item.label}
                            </span>
                          </div>
                          {!isCollapsed && item.count > 0 && (
                            <span
                              className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full min-w-[18px] text-center ${
                                isActive ? 'bg-white/20 text-white' : 'bg-sky-100 text-sky-700'
                              }`}
                            >
                              {item.count}
                            </span>
                          )}
                        </>
                      )}
                    </NavLink>
                  ))}
                </div>
              </div>
            ))}
          </nav>

          {/* Sign Out Section - Raised higher from bottom edge for full visibility */}
          <div className="px-2.5 pt-2.5 pb-14 border-t border-slate-100 bg-slate-50/80 flex-shrink-0">
            <button
              type="button"
              onClick={handleLogout}
              title={isCollapsed ? 'Sign Out' : undefined}
              className={`flex items-center justify-center gap-2 w-full py-2 rounded-xl bg-white text-rose-600 border border-rose-200/80 hover:bg-rose-600 hover:text-white hover:border-rose-600 transition-all font-semibold text-xs shadow-sm active:scale-[0.98] ${
                isCollapsed ? 'lg:px-0 px-3' : 'px-3'
              }`}
            >
              <LogOutIcon size={15} className="flex-shrink-0" />
              <span className={isCollapsed ? 'lg:hidden' : ''}>Sign Out</span>
            </button>
          </div>
        </div>
      </aside>
    </>
  );
};

export default Sidebar;
