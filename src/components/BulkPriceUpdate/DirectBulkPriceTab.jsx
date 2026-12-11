import React, { useState, useMemo } from 'react';
import toast from 'react-hot-toast';
import { Search, Percent, CheckCircle2, RotateCcw, AlertCircle, Tag } from 'lucide-react';
import useDataStore from '../../store/dataStore';

export default function DirectBulkPriceTab() {
  const { items, fetchItems } = useDataStore();

  const [searchQuery, setSearchQuery] = useState('');
  const [brandFilter, setBrandFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [selectedCodes, setSelectedCodes] = useState([]);

  // Percentage-wise controls
  const [percentValue, setPercentValue] = useState('');
  const [percentDirection, setPercentDirection] = useState('increase'); // 'increase' | 'decrease'
  const [targetField, setTargetField] = useState('MRP'); // 'MRP' | 'PurchasePrice' | 'Both'
  const [roundingMode, setRoundingMode] = useState('none'); // 'none' | '1' | '5' | '10'

  // Manual / staged price overrides: { [itemCode]: { MRP?: number, PurchasePrice?: number } }
  const [priceEdits, setPriceEdits] = useState({});
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);

  const brands = useMemo(() => {
    return Array.from(new Set((items || []).map(i => (i.BrandName || '').trim()).filter(Boolean))).sort();
  }, [items]);

  const categories = useMemo(() => {
    return Array.from(new Set((items || []).map(i => (i.CategoryName || i.Category || '').trim()).filter(Boolean))).sort();
  }, [items]);

  const filteredItems = useMemo(() => {
    return (items || []).filter(item => {
      const brnd = (item.BrandName || '').trim();
      const cat = (item.CategoryName || item.Category || '').trim();
      const name = (item.ItemName || '').toLowerCase();
      const code = (item.ItemCode || '').toLowerCase();
      const q = searchQuery.trim().toLowerCase();

      if (brandFilter && brnd !== brandFilter) return false;
      if (categoryFilter && cat !== categoryFilter) return false;
      if (q && !name.includes(q) && !code.includes(q)) return false;
      return true;
    });
  }, [items, brandFilter, categoryFilter, searchQuery]);

  const allFilteredSelected = filteredItems.length > 0 && filteredItems.every(i => selectedCodes.includes(i.ItemCode));

  const toggleSelectAll = () => {
    const codes = filteredItems.map(i => i.ItemCode);
    if (allFilteredSelected) {
      setSelectedCodes(prev => prev.filter(c => !codes.includes(c)));
    } else {
      setSelectedCodes(prev => Array.from(new Set([...prev, ...codes])));
    }
  };

  const toggleRow = (code) => {
    setSelectedCodes(prev => (prev.includes(code) ? prev.filter(c => c !== code) : [...prev, code]));
  };

  const handleManualEdit = (code, field, val) => {
    const num = val === '' ? '' : Number(val);
    setPriceEdits(prev => ({
      ...prev,
      [code]: {
        ...(prev[code] || {}),
        [field]: num,
      },
    }));
    if (!selectedCodes.includes(code)) {
      setSelectedCodes(prev => [...prev, code]);
    }
  };

  const handleApplyPercentage = () => {
    const pct = Number(percentValue);
    if (!pct || pct <= 0) {
      toast.error('Enter a valid percentage greater than 0');
      return;
    }
    const targets = selectedCodes.length > 0
      ? filteredItems.filter(i => selectedCodes.includes(i.ItemCode))
      : filteredItems;

    if (targets.length === 0) {
      toast.error('No items available to update');
      return;
    }

    const roundPrice = (val) => {
      if (roundingMode === '1') return Math.round(val);
      if (roundingMode === '5') return Math.round(val / 5) * 5;
      if (roundingMode === '10') return Math.round(val / 10) * 10;
      return Math.round(val * 100) / 100;
    };

    const factor = percentDirection === 'increase' ? 1 + pct / 100 : Math.max(0, 1 - pct / 100);
    const nextEdits = { ...priceEdits };
    const nextSelected = new Set(selectedCodes);

    targets.forEach(item => {
      const code = item.ItemCode;
      nextSelected.add(code);
      const currentMrp = Number(nextEdits[code]?.MRP ?? item.MRP ?? 0);
      const currentPur = Number(nextEdits[code]?.PurchasePrice ?? item.PurchasePrice ?? 0);

      nextEdits[code] = {
        ...(nextEdits[code] || {}),
        ...(targetField === 'MRP' || targetField === 'Both'
          ? { MRP: roundPrice(currentMrp * factor) }
          : {}),
        ...(targetField === 'PurchasePrice' || targetField === 'Both'
          ? { PurchasePrice: roundPrice(currentPur * factor) }
          : {}),
      };
    });

    setPriceEdits(nextEdits);
    setSelectedCodes(Array.from(nextSelected));
    toast.success(`Staged ${pct}% ${percentDirection} for ${targets.length} items`);
  };

  const pendingChanges = useMemo(() => {
    return (items || [])
      .filter(item => selectedCodes.includes(item.ItemCode) && priceEdits[item.ItemCode])
      .map(item => {
        const edit = priceEdits[item.ItemCode];
        const oldMrp = Number(item.MRP || 0);
        const newMrp = edit.MRP !== undefined && edit.MRP !== '' ? Number(edit.MRP) : oldMrp;
        const oldPur = Number(item.PurchasePrice || 0);
        const newPur = edit.PurchasePrice !== undefined && edit.PurchasePrice !== '' ? Number(edit.PurchasePrice) : oldPur;
        return {
          ...item,
          oldMrp,
          newMrp,
          oldPur,
          newPur,
          changed: oldMrp !== newMrp || oldPur !== newPur,
        };
      })
      .filter(c => c.changed);
  }, [items, selectedCodes, priceEdits]);

  const handleConfirmApply = async () => {
    if (pendingChanges.length === 0) {
      toast.error('No price changes to apply');
      setIsConfirmOpen(false);
      return;
    }

    const changeMap = {};
    pendingChanges.forEach(c => {
      changeMap[c.ItemCode] = { MRP: c.newMrp, PurchasePrice: c.newPur };
    });

    const updatedItems = (items || []).map(item => {
      if (!changeMap[item.ItemCode]) return item;
      return {
        ...item,
        MRP: changeMap[item.ItemCode].MRP,
        PurchasePrice: changeMap[item.ItemCode].PurchasePrice,
      };
    });

    try {
      localStorage.setItem('ims_items', JSON.stringify(updatedItems));
      useDataStore.setState({ items: updatedItems });
      if (fetchItems) await fetchItems(true);
      toast.success(`Updated prices for ${pendingChanges.length} items`);
      setPriceEdits({});
      setSelectedCodes([]);
      setIsConfirmOpen(false);
    } catch (err) {
      console.error('Failed to update prices:', err);
      toast.error('Failed to save price updates');
    }
  };

  return (
    <div className="space-y-4">
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white p-3 rounded-2xl border border-slate-200/80 shadow-sm">
          <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Total Catalog</p>
          <p className="text-xl font-black text-slate-800">{(items || []).length}</p>
        </div>
        <div className="bg-white p-3 rounded-2xl border border-sky-200/80 shadow-sm">
          <p className="text-[10px] font-bold text-sky-700 uppercase tracking-wider">Filtered Items</p>
          <p className="text-xl font-black text-sky-700">{filteredItems.length}</p>
        </div>
        <div className="bg-white p-3 rounded-2xl border border-indigo-200/80 shadow-sm">
          <p className="text-[10px] font-bold text-indigo-700 uppercase tracking-wider">Selected</p>
          <p className="text-xl font-black text-indigo-700">{selectedCodes.length}</p>
        </div>
        <div className="bg-emerald-50/40 p-3 rounded-2xl border border-emerald-200/80 shadow-sm">
          <p className="text-[10px] font-bold text-emerald-700 uppercase tracking-wider">Pending Changes</p>
          <p className="text-xl font-black text-emerald-700">{pendingChanges.length}</p>
        </div>
      </div>

      {/* Filters & Percentage Controls */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
            <input
              type="text"
              placeholder="Search by item code or name..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full h-9 pl-9 pr-3 rounded-xl border border-slate-200 bg-slate-50/70 text-xs focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500"
            />
          </div>

          <select
            value={brandFilter}
            onChange={(e) => setBrandFilter(e.target.value)}
            className="h-9 px-3 rounded-xl border border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-700 outline-none"
          >
            <option value="">All Brands</option>
            {brands.map(b => (
              <option key={b} value={b}>{b}</option>
            ))}
          </select>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="h-9 px-3 rounded-xl border border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-700 outline-none"
          >
            <option value="">All Categories</option>
            {categories.map(c => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setBrandFilter('');
              setCategoryFilter('');
              setPriceEdits({});
              setSelectedCodes([]);
            }}
            className="h-9 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-600 flex items-center gap-1.5"
          >
            <RotateCcw size={13} /> Reset
          </button>
        </div>

        {/* Percentage-wise Bulk Action */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2.5 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-slate-700 flex items-center gap-1">
              <Percent size={14} className="text-sky-600" /> Percentage Update:
            </span>
            <select
              value={percentDirection}
              onChange={(e) => setPercentDirection(e.target.value)}
              className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700"
            >
              <option value="increase">Increase (+)</option>
              <option value="decrease">Decrease (-)</option>
            </select>
            <input
              type="number"
              min="0"
              step="0.5"
              placeholder="%"
              value={percentValue}
              onChange={(e) => setPercentValue(e.target.value)}
              className="w-20 h-8 px-2.5 rounded-lg border border-slate-200 text-xs font-semibold"
            />
            <select
              value={targetField}
              onChange={(e) => setTargetField(e.target.value)}
              className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700"
            >
              <option value="MRP">MRP</option>
              <option value="PurchasePrice">Purchase Price</option>
              <option value="Both">Both (MRP &amp; Purchase)</option>
            </select>
            <select
              value={roundingMode}
              onChange={(e) => setRoundingMode(e.target.value)}
              className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700"
              title="Rounding"
            >
              <option value="none">No Rounding</option>
              <option value="1">Round ₹1</option>
              <option value="5">Round ₹5</option>
              <option value="10">Round ₹10</option>
            </select>
            <button
              type="button"
              onClick={handleApplyPercentage}
              className="h-8 px-3 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold transition"
            >
              Apply to {selectedCodes.length > 0 ? `Selected (${selectedCodes.length})` : `Filtered (${filteredItems.length})`}
            </button>
          </div>

          <button
            type="button"
            disabled={pendingChanges.length === 0}
            onClick={() => setIsConfirmOpen(true)}
            className="h-9 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition"
          >
            <CheckCircle2 size={14} /> Preview &amp; Save ({pendingChanges.length})
          </button>
        </div>
      </div>

      {/* Items Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-[850px]">
          <thead className="bg-slate-100 border-b border-slate-200 text-[11px] font-bold text-slate-700 uppercase tracking-wider">
            <tr>
              <th className="px-3 py-2.5 text-center w-10">
                <input
                  type="checkbox"
                  checked={allFilteredSelected}
                  onChange={toggleSelectAll}
                  className="w-4 h-4 rounded border-slate-300 text-sky-600 cursor-pointer"
                />
              </th>
              <th className="px-3 py-2.5">Item Code</th>
              <th className="px-3 py-2.5">Item Name</th>
              <th className="px-3 py-2.5">Brand</th>
              <th className="px-3 py-2.5">Category</th>
              <th className="px-3 py-2.5 text-right">Old MRP</th>
              <th className="px-3 py-2.5 text-right">New MRP</th>
              <th className="px-3 py-2.5 text-right">Old Purchase</th>
              <th className="px-3 py-2.5 text-right">New Purchase</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-xs">
            {filteredItems.length === 0 ? (
              <tr>
                <td colSpan={9} className="py-10 text-center text-slate-400 font-medium">
                  No items match the current filters.
                </td>
              </tr>
            ) : (
              filteredItems.map(item => {
                const isSelected = selectedCodes.includes(item.ItemCode);
                const edit = priceEdits[item.ItemCode] || {};
                const newMrpVal = edit.MRP !== undefined ? edit.MRP : item.MRP ?? '';
                const newPurVal = edit.PurchasePrice !== undefined ? edit.PurchasePrice : item.PurchasePrice ?? '';
                return (
                  <tr key={item.ItemCode} className={`hover:bg-sky-50/40 ${isSelected ? 'bg-sky-50/60' : ''}`}>
                    <td className="px-3 py-2 text-center">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleRow(item.ItemCode)}
                        className="w-4 h-4 rounded border-slate-300 text-sky-600 cursor-pointer"
                      />
                    </td>
                    <td className="px-3 py-2 font-bold text-sky-700 whitespace-nowrap">{item.ItemCode}</td>
                    <td className="px-3 py-2 font-semibold text-slate-800">{item.ItemName}</td>
                    <td className="px-3 py-2 text-slate-600">{item.BrandName || '-'}</td>
                    <td className="px-3 py-2 text-slate-600">{item.CategoryName || item.Category || '-'}</td>
                    <td className="px-3 py-2 text-right text-slate-500">₹{Number(item.MRP || 0).toLocaleString('en-IN')}</td>
                    <td className="px-3 py-2 text-right">
                      <input
                        type="number"
                        value={newMrpVal}
                        onChange={(e) => handleManualEdit(item.ItemCode, 'MRP', e.target.value)}
                        className="w-24 h-7 px-2 text-right rounded-lg border border-slate-200 font-bold text-slate-800 focus:outline-none focus:border-sky-500"
                      />
                    </td>
                    <td className="px-3 py-2 text-right text-slate-500">₹{Number(item.PurchasePrice || 0).toLocaleString('en-IN')}</td>
                    <td className="px-3 py-2 text-right">
                      <input
                        type="number"
                        value={newPurVal}
                        onChange={(e) => handleManualEdit(item.ItemCode, 'PurchasePrice', e.target.value)}
                        className="w-24 h-7 px-2 text-right rounded-lg border border-slate-200 font-bold text-slate-800 focus:outline-none focus:border-sky-500"
                      />
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Preview & Confirmation Modal */}
      {isConfirmOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center gap-2">
              <Tag size={18} className="text-emerald-600" />
              <h3 className="text-base font-bold text-slate-800">Confirm Bulk Price Update ({pendingChanges.length} Items)</h3>
            </div>
            <div className="p-4 max-h-80 overflow-y-auto">
              <table className="w-full text-xs text-left border-collapse">
                <thead className="bg-slate-50 text-slate-600 uppercase font-bold border-b">
                  <tr>
                    <th className="py-2 px-2">Item</th>
                    <th className="py-2 px-2 text-right">Old MRP</th>
                    <th className="py-2 px-2 text-right">New MRP</th>
                    <th className="py-2 px-2 text-right">Old Purchase</th>
                    <th className="py-2 px-2 text-right">New Purchase</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pendingChanges.map(c => (
                    <tr key={c.ItemCode}>
                      <td className="py-2 px-2 font-semibold text-slate-800">{c.ItemCode} - {c.ItemName}</td>
                      <td className="py-2 px-2 text-right text-slate-400">₹{c.oldMrp}</td>
                      <td className="py-2 px-2 text-right font-bold text-emerald-700">₹{c.newMrp}</td>
                      <td className="py-2 px-2 text-right text-slate-400">₹{c.oldPur}</td>
                      <td className="py-2 px-2 text-right font-bold text-sky-700">₹{c.newPur}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-100 flex items-center justify-between">
              <span className="text-xs text-slate-500 flex items-center gap-1">
                <AlertCircle size={14} className="text-sky-600" /> Existing stock &amp; history remain preserved.
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setIsConfirmOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmApply}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm"
                >
                  Confirm &amp; Apply
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
