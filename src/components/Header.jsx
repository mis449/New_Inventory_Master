import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { User, Menu, Settings, Calendar, Bell, AlertTriangle, CreditCard, ShoppingCart } from 'lucide-react';
import useDataStore from '../store/dataStore';

const ROUTE_TITLES = {
  '/dashboard': { title: 'Dashboard', subtitle: 'Inventory overview & stock analytics' },
  '/create-indent': { title: 'Inventory', subtitle: 'Stock entries & movement log' },
  '/indent-history': { title: 'Inventory History', subtitle: 'Past inventory transactions' },
  '/master': { title: 'Item Details', subtitle: 'Master product catalog & pricing' },
  '/bulk-price-update': { title: 'Bulk Price Update', subtitle: 'Import & update catalog prices' },
  '/purchase': { title: 'Purchase', subtitle: 'Purchase orders, bills & returns' },
  '/sales': { title: 'Quotation & Sales', subtitle: 'Quotations, challans & invoices' },
  '/order': { title: 'Orders', subtitle: 'Confirmed customer orders' },
  '/order-summary': { title: 'Order Summary', subtitle: 'Fulfillment & dispatch tracking' },
  '/payments': { title: 'Payments', subtitle: 'Payment progress & collection logs' },
  '/ledger': { title: 'Ledger Management', subtitle: 'Party, Item, Cash/Bank & Sales/Purchase ledgers' },
  '/item-tracker': { title: 'Item Tracker', subtitle: 'Item-wise ledger & allocation history' },
  '/item-summary': { title: 'Dead Stock', subtitle: 'Stock aging & movement analysis' },
  '/clients': { title: 'Clients', subtitle: 'Customer directory & records' },
  '/client-walk-in': { title: 'Client Walk-In', subtitle: 'Showroom visitor logs' },
  '/settings': { title: 'Global Settings', subtitle: 'Users, roles & page-wise access permissions' },
  '/toto-missed-images': { title: 'Missed Images', subtitle: 'Catalog image review' },
};

const Header = ({ onMenuClick, user }) => {
  const location = useLocation();
  const navigate = useNavigate();
  const { items, quotations } = useDataStore();
  const [isNotifOpen, setIsNotifOpen] = useState(false);
  const [minStockMap, setMinStockMap] = useState(() => {
    try {
      const raw = localStorage.getItem('ims_min_stock_levels');
      return raw ? JSON.parse(raw) : { 'GRO-112': 10 };
    } catch (_) {
      return { 'GRO-112': 10 };
    }
  });
  const notifRef = useRef(null);

  useEffect(() => {
    const syncMinStock = () => {
      try {
        const raw = localStorage.getItem('ims_min_stock_levels');
        if (raw) setMinStockMap(JSON.parse(raw));
      } catch (_) {}
    };
    window.addEventListener('ims-min-stock-updated', syncMinStock);
    window.addEventListener('storage', syncMinStock);
    return () => {
      window.removeEventListener('ims-min-stock-updated', syncMinStock);
      window.removeEventListener('storage', syncMinStock);
    };
  }, []);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (notifRef.current && !notifRef.current.contains(e.target)) {
        setIsNotifOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const restockAlerts = useMemo(() => {
    return (items || [])
      .map((item) => {
        const code = item.ItemCode || item.code || '';
        const minLevel = Number(minStockMap[code] || 0);
        const stock = Number(item.StockQty ?? item.currentStock ?? 0);
        const orderQty = minLevel > 0 && stock < minLevel ? minLevel - stock : 0;
        return { ...item, ItemCode: code, currentStock: stock, minLevel, orderQty };
      })
      .filter((item) => item.orderQty > 0);
  }, [items, minStockMap]);

  const pendingPayments = useMemo(() => {
    try {
      const raw = localStorage.getItem('ims_quotation_payment_progress');
      const list = raw ? JSON.parse(raw) : [];
      return Array.isArray(list) ? list.filter((p) => Number(p.pending_amount || p.balance || 0) > 0) : [];
    } catch (_) {
      return [];
    }
  }, [isNotifOpen]);

  const pendingOrders = useMemo(() => {
    return (quotations || []).filter((q) =>
      ['Active', 'Confirmed', 'In Progress'].includes(q.status)
    );
  }, [quotations]);

  const totalNotifs = restockAlerts.length + pendingPayments.length + pendingOrders.length;

  const meta = ROUTE_TITLES[location.pathname] || {
    title: 'Parekh Gallerium',
    subtitle: 'Inventory Management System',
  };

  const isAdmin = user?.role?.toUpperCase() === 'ADMIN';
  const todayStr = new Date().toLocaleDateString('en-IN', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  return (
    <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200/80 flex-shrink-0">
      <div className="flex justify-between items-center h-14 sm:h-16 px-3 sm:px-5 lg:px-6 w-full">
        {/* Left Section: Mobile Menu & Page Title */}
        <div className="flex items-center gap-3 min-w-0">
          <button
            onClick={onMenuClick}
            className="lg:hidden p-2 text-slate-600 hover:text-sky-600 hover:bg-sky-50 rounded-xl transition-colors"
            aria-label="Open menu"
          >
            <Menu size={22} />
          </button>
          <div className="min-w-0">
            <h1 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight truncate leading-tight">
              {meta.title}
            </h1>
            <p className="hidden sm:block text-[11px] font-medium text-slate-500 truncate">
              {meta.subtitle}
            </p>
          </div>
        </div>

        {/* Right Section: Date, Actions & Profile */}
        <div className="flex items-center gap-2 sm:gap-3">
          <div className="hidden md:flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200/70 text-xs font-semibold text-slate-600">
            <Calendar size={13} className="text-sky-600" />
            <span>{todayStr}</span>
          </div>

          {/* Notification Bell */}
          <div className="relative" ref={notifRef}>
            <style>{`
              @keyframes bellRing {
                0%, 100% { transform: rotate(0deg); }
                15% { transform: rotate(14deg); }
                30% { transform: rotate(-12deg); }
                45% { transform: rotate(10deg); }
                60% { transform: rotate(-8deg); }
                75% { transform: rotate(4deg); }
              }
              .animate-bell-ring {
                animation: bellRing 1.6s ease-in-out infinite;
                transform-origin: top center;
              }
            `}</style>
            <button
              type="button"
              onClick={() => {
                setIsNotifOpen((prev) => {
                  const next = !prev;
                  if (next) {
                    window.dispatchEvent(new CustomEvent('ims-open-restock-alert'));
                  }
                  return next;
                });
              }}
              title="Pending & Alerts"
              className={`relative p-2 rounded-xl border transition-all ${
                totalNotifs > 0
                  ? 'text-rose-600 bg-rose-50/70 border-rose-200 hover:bg-rose-100'
                  : 'text-slate-500 border-transparent hover:text-sky-600 hover:bg-sky-50'
              }`}
            >
              <Bell size={18} className={totalNotifs > 0 ? 'animate-bell-ring' : ''} />
              {totalNotifs > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-black flex items-center justify-center shadow-sm">
                  {totalNotifs}
                </span>
              )}
            </button>

            {isNotifOpen && (
              <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white rounded-2xl shadow-2xl border border-slate-200 z-50 overflow-hidden">
                <div className="px-4 py-3 bg-slate-50 border-b border-slate-100 flex items-center justify-between">
                  <span className="text-xs font-black text-slate-800 uppercase tracking-wider">
                    Alerts &amp; Pending ({totalNotifs})
                  </span>
                  <span className="text-[10px] font-semibold text-slate-500">Live Status</span>
                </div>

                <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                  {totalNotifs === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-400 font-medium">
                      No pending alerts right now.
                    </div>
                  ) : (
                    <>
                      {restockAlerts.map((item) => (
                        <button
                          key={`restock-${item.ItemCode}`}
                          type="button"
                          onClick={() => {
                            setIsNotifOpen(false);
                            navigate('/item-summary');
                          }}
                          className="w-full text-left px-4 py-2.5 hover:bg-rose-50/50 flex items-center justify-between gap-2 transition"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-7 h-7 rounded-lg bg-rose-100 text-rose-600 flex items-center justify-center flex-shrink-0">
                              <AlertTriangle size={14} />
                            </div>
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-slate-800 truncate">{item.ItemName}</p>
                              <p className="text-[10px] text-rose-600 font-semibold">
                                Restock Alert • Stock: {item.currentStock} / Min: {item.minLevel}
                              </p>
                            </div>
                          </div>
                          <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-black flex-shrink-0">
                            +{item.orderQty}
                          </span>
                        </button>
                      ))}

                      {pendingPayments.map((p) => (
                        <button
                          key={`pay-${p.id || p.quotation_no}`}
                          type="button"
                          onClick={() => {
                            setIsNotifOpen(false);
                            navigate('/payments');
                          }}
                          className="w-full text-left px-4 py-2.5 hover:bg-amber-50/50 flex items-center justify-between gap-2 transition"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-7 h-7 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center flex-shrink-0">
                              <CreditCard size={14} />
                            </div>
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-slate-800 truncate">
                                {p.client_name || p.customer_name || p.quotation_no}
                              </p>
                              <p className="text-[10px] text-amber-700 font-semibold">
                                Pending Payment • {p.quotation_no}
                              </p>
                            </div>
                          </div>
                          <span className="text-xs font-black text-rose-600 flex-shrink-0">
                            ₹{Number(p.pending_amount || p.balance || 0).toLocaleString('en-IN')}
                          </span>
                        </button>
                      ))}

                      {pendingOrders.map((q) => (
                        <button
                          key={`ord-${q.id}`}
                          type="button"
                          onClick={() => {
                            setIsNotifOpen(false);
                            navigate(q.status === 'Active' ? '/sales' : '/order');
                          }}
                          className="w-full text-left px-4 py-2.5 hover:bg-sky-50/50 flex items-center justify-between gap-2 transition"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-7 h-7 rounded-lg bg-sky-100 text-sky-600 flex items-center justify-center flex-shrink-0">
                              <ShoppingCart size={14} />
                            </div>
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-slate-800 truncate">
                                {q.customerName || q.quotationNo}
                              </p>
                              <p className="text-[10px] text-sky-700 font-semibold">
                                {q.quotationNo} • {q.status}
                              </p>
                            </div>
                          </div>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-sky-50 text-sky-700 border border-sky-200 flex-shrink-0">
                            {q.status}
                          </span>
                        </button>
                      ))}
                    </>
                  )}
                </div>
              </div>
            )}
          </div>

          <button
            onClick={() => navigate('/settings')}
            title="Settings"
            className="p-2 text-slate-500 hover:text-sky-600 hover:bg-sky-50 rounded-xl border border-transparent hover:border-sky-100 transition-all"
          >
            <Settings size={18} />
          </button>

          <div className="h-6 w-px bg-slate-200 mx-0.5 hidden sm:block" />

          {/* User Profile Summary */}
          <div className="flex items-center gap-2.5 pl-1 pr-1.5 py-1 rounded-xl hover:bg-slate-50 transition-colors cursor-default">
            <div className="hidden sm:block text-right">
              <p className="text-xs font-bold text-slate-800 leading-tight">
                {user?.name || user?.user_name || 'Admin'}
              </p>
              <span className="inline-block text-[10px] uppercase font-bold text-sky-700 bg-sky-50 border border-sky-100 px-1.5 py-0.2 rounded-md tracking-wide mt-0.5">
                {isAdmin ? 'Administrator' : 'Employee'}
              </span>
            </div>
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-sky-500 to-sky-600 flex items-center justify-center shadow-sm shadow-sky-600/20 text-white">
              <User size={17} />
            </div>
          </div>
        </div>
      </div>
    </header>
  );
};

export default Header;
