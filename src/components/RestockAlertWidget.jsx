import React, { useState, useEffect, useMemo, useRef } from 'react';
import { AlertTriangle, Package, X, ChevronDown, ChevronUp } from 'lucide-react';
import useDataStore from '../store/dataStore';

export default function RestockAlertWidget() {
  const { items } = useDataStore();
  const [minStockMap, setMinStockMap] = useState(() => {
    try {
      const raw = localStorage.getItem('ims_min_stock_levels');
      return raw ? JSON.parse(raw) : { 'GRO-112': 10 };
    } catch (_) {
      return { 'GRO-112': 10 };
    }
  });
  const [isOpen, setIsOpen] = useState(() => {
    try {
      return localStorage.getItem('ims_restock_alert_dismissed') !== 'true';
    } catch (_) {
      return true;
    }
  });
  const [isMinimized, setIsMinimized] = useState(false);
  const [alertPos, setAlertPos] = useState(null);
  const dragStateRef = useRef(null);

  useEffect(() => {
    const syncMinStock = () => {
      try {
        const raw = localStorage.getItem('ims_min_stock_levels');
        if (raw) setMinStockMap(JSON.parse(raw));
      } catch (_) {}
    };
    window.addEventListener('ims-min-stock-updated', syncMinStock);
    window.addEventListener('storage', syncMinStock);
    const openAlert = () => {
      try {
        localStorage.removeItem('ims_restock_alert_dismissed');
      } catch (_) {}
      setIsOpen(true);
      setIsMinimized(false);
    };
    window.addEventListener('ims-open-restock-alert', openAlert);
    return () => {
      window.removeEventListener('ims-min-stock-updated', syncMinStock);
      window.removeEventListener('storage', syncMinStock);
      window.removeEventListener('ims-open-restock-alert', openAlert);
    };
  }, []);

  useEffect(() => {
    const handleMouseMove = (e) => {
      if (!dragStateRef.current) return;
      const { offsetX, offsetY, width, height } = dragStateRef.current;
      const maxX = Math.max(0, window.innerWidth - width);
      const maxY = Math.max(0, window.innerHeight - height);
      setAlertPos({
        x: Math.min(Math.max(0, e.clientX - offsetX), maxX),
        y: Math.min(Math.max(0, e.clientY - offsetY), maxY),
      });
    };
    const handleMouseUp = () => {
      dragStateRef.current = null;
    };
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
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

  if (!isOpen || restockAlerts.length === 0) return null;

  return (
    <div
      style={alertPos ? { left: `${alertPos.x}px`, top: `${alertPos.y}px` } : undefined}
      className={`fixed z-50 w-80 sm:w-96 bg-white rounded-2xl shadow-2xl border border-rose-200 overflow-hidden ${
        alertPos ? '' : 'bottom-12 right-5'
      }`}
    >
      <div
        onMouseDown={(e) => {
          if (e.target.closest('button')) return;
          const rect = e.currentTarget.parentElement.getBoundingClientRect();
          dragStateRef.current = {
            offsetX: e.clientX - rect.left,
            offsetY: e.clientY - rect.top,
            width: rect.width,
            height: rect.height,
          };
        }}
        className="bg-rose-600 text-white px-4 py-3 flex items-center justify-between cursor-move select-none"
        title="Drag to move"
      >
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-white/20 flex items-center justify-center flex-shrink-0">
            <AlertTriangle size={18} className="text-white" />
          </div>
          <div>
            <h4 className="text-xs font-black uppercase tracking-wider">
              RESTOCK ALERT ({restockAlerts.length})
            </h4>
            <p className="text-[11px] text-rose-100 font-medium">Items below minimum stock level</p>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setIsMinimized((prev) => !prev)}
            className="p-1 rounded-lg hover:bg-white/20 transition"
            title={isMinimized ? 'Expand' : 'Minimize'}
          >
            {isMinimized ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button>
          <button
            type="button"
            onClick={() => {
              try {
                localStorage.setItem('ims_restock_alert_dismissed', 'true');
              } catch (_) {}
              setIsOpen(false);
            }}
            className="p-1 rounded-lg hover:bg-white/20 transition cursor-pointer"
            title="Close"
          >
            <X size={16} />
          </button>
        </div>
      </div>

      {!isMinimized && (
        <div className="p-3 max-h-64 overflow-y-auto space-y-2 bg-rose-50/30">
          {restockAlerts.map((alertItem) => (
            <div
              key={alertItem.ItemCode}
              className="bg-white rounded-xl border border-rose-200/80 p-3 flex items-center justify-between gap-2 shadow-xs"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-rose-50 border border-rose-100 text-rose-600 flex items-center justify-center flex-shrink-0">
                  <Package size={15} />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-800 truncate">{alertItem.ItemName}</p>
                  <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-slate-100 text-[10px] font-bold text-slate-600">
                    {alertItem.ItemCode}
                  </span>
                </div>
              </div>
              <div className="text-right flex-shrink-0 space-y-1">
                <div className="flex items-center justify-end gap-1">
                  <span className="px-1.5 py-0.5 rounded bg-rose-50 border border-rose-200 text-rose-700 text-[10px] font-bold">
                    Stock: {alertItem.currentStock}
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-bold">
                    Min: {alertItem.minLevel}
                  </span>
                </div>
                <div>
                  <span className="inline-block px-2 py-0.5 rounded bg-amber-100 border border-amber-200 text-amber-800 text-[10px] font-black">
                    Order: +{alertItem.orderQty}
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
