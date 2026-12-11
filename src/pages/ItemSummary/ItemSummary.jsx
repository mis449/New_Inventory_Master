import React, { useState, useEffect, useMemo, useRef } from 'react';
import toast from 'react-hot-toast';
import * as XLSX from 'xlsx';
import { Package, TrendingUp, Activity, AlertTriangle, Search, Filter, Download, Upload, RefreshCw, X, ChevronDown, ChevronUp, Eye } from 'lucide-react';
import useDataStore from '../../store/dataStore';
import DataTable from '../../components/DataTable';
import ModalForm from '../../components/ModalForm';
import { exportToExcel } from '../../utils/exportUtils';
import { getDeadStockSummaryCounts, getDeadStockItems, getDeadStockBrands, invalidateDeadStockCache } from '../../services/deadStockService';

const normalizeHeader = (h) => (h || '').toString().trim().toLowerCase();

export default function ItemSummary() {
  const { getItemsByCodes, bulkUpdateStock } = useDataStore();

  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [summaryCounts, setSummaryCounts] = useState({ total: 0, fast: 0, slow: 0, dead: 0 });
  const [items, setItems] = useState([]);
  const [totalResults, setTotalResults] = useState(0);
  const [minStockMap, setMinStockMap] = useState(() => {
    try {
      const raw = localStorage.getItem('ims_min_stock_levels');
      return raw ? JSON.parse(raw) : { 'GRO-112': 10 };
    } catch (_) {
      return { 'GRO-112': 10 };
    }
  });
  const [isRestockAlertOpen, setIsRestockAlertOpen] = useState(true);
  const [isRestockAlertMinimized, setIsRestockAlertMinimized] = useState(false);
  const [viewItem, setViewItem] = useState(null);
  const [modalMinLevel, setModalMinLevel] = useState('');
  const [alertPos, setAlertPos] = useState(null);
  const dragStateRef = useRef(null);

  useEffect(() => {
    const handleMouseMove = (e) => {
      if (!dragStateRef.current) return;
      const { offsetX, offsetY, width, height } = dragStateRef.current;
      const maxX = Math.max(0, window.innerWidth - width);
      const maxY = Math.max(0, window.innerHeight - height);
      const nextX = Math.min(Math.max(0, e.clientX - offsetX), maxX);
      const nextY = Math.min(Math.max(0, e.clientY - offsetY), maxY);
      setAlertPos({ x: nextX, y: nextY });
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

  const handleMinStockChange = (itemCode, val) => {
    const num = val === '' ? '' : Math.max(0, Number(val));
    setMinStockMap((prev) => {
      const next = { ...prev, [itemCode]: num };
      try {
        localStorage.setItem('ims_min_stock_levels', JSON.stringify(next));
        window.dispatchEvent(new Event('ims-min-stock-updated'));
      } catch (_) {}
      return next;
    });
  };

  const restockAlerts = useMemo(() => {
    return (items || [])
      .map((item) => {
        const minLevel = Number(minStockMap[item.ItemCode] || 0);
        const stock = Number(item.currentStock || 0);
        const orderQty = minLevel > 0 && stock < minLevel ? minLevel - stock : 0;
        return { ...item, minLevel, orderQty };
      })
      .filter((item) => item.orderQty > 0);
  }, [items, minStockMap]);
  const [uniqueBrands, setUniqueBrands] = useState(['All']);

  // Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [brandFilter, setBrandFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(100);

  // Bulk stock-correction import modal state
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [importFileName, setImportFileName] = useState('');
  const [importError, setImportError] = useState('');
  const [importPreview, setImportPreview] = useState([]);
  const [isApplying, setIsApplying] = useState(false);

  // Thumbnails cache for current on-screen page
  const [pageThumbnails, setPageThumbnails] = useState({});
  const requestedCodesRef = useRef(new Set());

  // Debounce search query
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchTerm);
      setCurrentPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  // Load summary cards and brand list on mount
  const loadInitialMetadata = async (force = false) => {
    try {
      const [counts, brands] = await Promise.all([
        getDeadStockSummaryCounts(),
        getDeadStockBrands(force)
      ]);
      setSummaryCounts(counts || { total: 0, fast: 0, slow: 0, dead: 0 });
      setUniqueBrands(brands || ['All']);
    } catch (err) {
      console.error('[ItemSummary] Failed to load metadata:', err);
    }
  };

  useEffect(() => {
    loadInitialMetadata();
  }, []);

  // Fetch paginated items whenever filters or pagination change
  const fetchItemsData = async (forceRefresh = false) => {
    setIsLoading(true);
    try {
      const result = await getDeadStockItems({
        page: currentPage,
        limit: itemsPerPage,
        searchQuery: debouncedSearch,
        brand: brandFilter,
        type: statusFilter,
        forceRefresh
      });
      setItems(result.data || []);
      setTotalResults(result.total || 0);
    } catch (err) {
      console.error('[ItemSummary] Error fetching dead stock items:', err);
      toast.error('Failed to load items');
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    fetchItemsData();
  }, [currentPage, itemsPerPage, debouncedSearch, brandFilter, statusFilter]);

  // Manual refresh handler
  const handleRefresh = async () => {
    setIsRefreshing(true);
    invalidateDeadStockCache();
    await Promise.all([
      loadInitialMetadata(true),
      fetchItemsData(true)
    ]);
    toast.success('Inventory data refreshed');
  };

  // Fetch thumbnails only for the 100 items on the active page
  const pageCodesKey = useMemo(() => items.map(i => i.ItemCode).join(','), [items]);

  useEffect(() => {
    let cancelled = false;
    const codes = pageCodesKey ? pageCodesKey.split(',') : [];
    const missingCodes = codes.filter(c => c && !requestedCodesRef.current.has(c));

    if (missingCodes.length === 0) return;
    missingCodes.forEach(c => requestedCodesRef.current.add(c));

    getItemsByCodes(missingCodes).then(rows => {
      if (cancelled) return;
      setPageThumbnails(prev => {
        const map = { ...prev };
        rows.forEach(r => {
          const code = (r.ItemCode || '').toString().trim().toLowerCase();
          if (code) map[code] = r.Thumbnail || r.product_image_supabase_url || r.product_image_url;
        });
        return map;
      });
    });

    return () => { cancelled = true; };
  }, [pageCodesKey, getItemsByCodes]);

  const totalPages = Math.ceil(totalResults / itemsPerPage) || 1;

  const tableHeaders = [
    "Image", "Item Code", "Item Name", "Brand", "Stock", "Last Sale Date", "Days Since", "Status"
  ];

  // Export all filtered items to Excel
  const handleExportExcel = async () => {
    try {
      toast.loading('Preparing export...', { id: 'export-toast' });
      const result = await getDeadStockItems({
        page: 1,
        limit: 100000,
        searchQuery: debouncedSearch,
        brand: brandFilter,
        type: statusFilter
      });

      const exportList = result.allFilteredForExport || result.data || [];
      if (exportList.length === 0) {
        toast.error('No items to export', { id: 'export-toast' });
        return;
      }

      const exportHeaders = ["Item Code", "Item Name", "Brand", "Stock", "Actual Stock Count", "Last Sale Date", "Days Since", "Status"];
      const exportData = exportList.map(item => [
        item.ItemCode || item.code || '',
        item.ItemName || item.description || '',
        item.BrandName || item.brand || '',
        item.currentStock || item.stock || 0,
        '',
        item.lastSaleDateStr || '-',
        item.daysSinceLastSale >= 0 ? item.daysSinceLastSale : '-',
        item.status
      ]);

      const filename = statusFilter === 'All' ? 'Item_Summary' : statusFilter.replace(/\s+/g, '_');
      exportToExcel(exportData, exportHeaders, filename);
      toast.success(`Exported ${exportData.length} items to Excel!`, { id: 'export-toast' });
    } catch (err) {
      console.error('Export error:', err);
      toast.error('Failed to export', { id: 'export-toast' });
    }
  };

  // Import Stock Corrections from Excel
  const handleImportFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportFileName(file.name);
    setImportError('');
    setImportPreview([]);

    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const workbook = XLSX.read(new Uint8Array(evt.target.result), { type: 'array' });
        const sheet = workbook.Sheets[workbook.SheetNames[0]];
        const rows = XLSX.utils.sheet_to_json(sheet, { defval: '' });

        if (rows.length === 0) {
          setImportError('This file has no rows.');
          return;
        }

        const keyFor = (row, ...candidates) => {
          const keys = Object.keys(row);
          for (const candidate of candidates) {
            const match = keys.find(k => normalizeHeader(k) === normalizeHeader(candidate));
            if (match) return match;
          }
          return null;
        };

        const sample = rows[0];
        const codeKey = keyFor(sample, 'Item Code');
        const nameKey = keyFor(sample, 'Item Name');
        const currentKey = keyFor(sample, 'Stock', 'Current Stock');
        const actualKey = keyFor(sample, 'Actual Stock Count', 'Actual Count');

        if (!codeKey || !currentKey || !actualKey) {
          setImportError('Missing required columns (Item Code, Stock, Actual Stock Count). Upload the file exported from this page with Actual Stock Count filled in.');
          return;
        }

        const preview = [];
        rows.forEach(row => {
          const itemCode = (row[codeKey] || '').toString().trim();
          const actualRaw = row[actualKey];
          if (!itemCode || actualRaw === '' || actualRaw === undefined || actualRaw === null) return;

          const actualCount = Number(actualRaw);
          if (Number.isNaN(actualCount)) return;

          const oldCurrent = Number(row[currentKey]) || 0;
          if (actualCount === oldCurrent) return;

          preview.push({
            itemCode,
            itemName: nameKey ? row[nameKey] : '',
            oldCurrent,
            actualCount,
            newOpening: actualCount
          });
        });

        if (preview.length === 0) {
          setImportError('No rows had an Actual Stock Count that differs from Current Stock — nothing to correct.');
          return;
        }

        setImportPreview(preview);
      } catch (err) {
        setImportError('Could not read this file. Make sure it is the .xlsx file exported from this page.');
      }
    };
    reader.readAsArrayBuffer(file);
  };

  const handleApplyCorrections = async (e) => {
    e.preventDefault();
    if (importPreview.length === 0) return;

    setIsApplying(true);
    try {
      const updates = importPreview.map(p => ({ itemCode: p.itemCode, newStockQty: p.newOpening }));
      const results = await bulkUpdateStock(updates);

      if (results.failed.length > 0) {
        toast.error(`${results.success.length} corrected, ${results.failed.length} failed — check item codes exist`);
      } else {
        const count = results.updatedCount !== undefined ? results.updatedCount : results.success.length;
        toast.success(`Corrected stock for ${count} item${count === 1 ? '' : 's'}!`);
      }

      setIsImportModalOpen(false);
      setImportPreview([]);
      setImportFileName('');
      setImportError('');
      handleRefresh();
    } catch (err) {
      toast.error('Failed to apply corrections');
    } finally {
      setIsApplying(false);
    }
  };

  const renderRow = (item, idx) => {
    const thumbnail = pageThumbnails[(item.ItemCode || '').toString().trim().toLowerCase()];
    return (
      <tr key={item.id || item.ItemCode || idx} className={`${item.rowColor || 'hover:bg-sky-50/50'} transition-colors border-b border-slate-100`}>
        <td className="px-3 py-2 text-center whitespace-nowrap">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setViewItem(item);
              setModalMinLevel(String(minStockMap[item.ItemCode] ?? ''));
            }}
            className="p-1.5 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-600 border border-sky-200/80 transition cursor-pointer"
            title="View & Set Min Level"
          >
            <Eye size={15} />
          </button>
        </td>
        <td className="px-4 py-2 text-center">
          {thumbnail ? (
            <img src={thumbnail} alt="product" className="h-10 w-10 object-contain mx-auto rounded" />
          ) : (
            <div className="h-10 w-10 bg-slate-100 text-slate-300 flex items-center justify-center mx-auto rounded">
              <Package size={16} />
            </div>
          )}
        </td>
        <td className="px-4 py-3 text-center font-black text-sky-700 text-sm whitespace-nowrap">{item.ItemCode}</td>
        <td className="px-4 py-3 text-left font-bold text-slate-800 text-sm truncate max-w-[220px]" title={item.ItemName}>
          {item.ItemName || '-'}
        </td>
        <td className="px-4 py-3 text-center font-semibold text-slate-600 text-sm whitespace-nowrap">
          {item.BrandName || '-'}
        </td>
        <td className="px-4 py-3 text-center font-black text-slate-900 text-sm whitespace-nowrap">
          {item.currentStock > 0 ? item.currentStock : <span className="text-slate-400">0</span>}
        </td>
        <td className="px-3 py-2 text-center whitespace-nowrap font-bold text-slate-700 text-sm">
          {minStockMap[item.ItemCode] ?? 0}
        </td>
        <td className="px-3 py-2 text-center whitespace-nowrap">
          {(() => {
            const minLvl = Number(minStockMap[item.ItemCode] || 0);
            const stock = Number(item.currentStock || 0);
            if (minLvl > 0 && stock < minLvl) {
              return (
                <span className="inline-block px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 border border-amber-200 text-[11px] font-black">
                  Order: +{minLvl - stock}
                </span>
              );
            }
            return (
              <span className="inline-block px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 text-[11px] font-bold">
                OK
              </span>
            );
          })()}
        </td>
        <td className="px-4 py-3 text-center text-slate-600 font-semibold text-sm whitespace-nowrap">
          {item.lastSaleDateStr}
        </td>
        <td className="px-4 py-3 text-center font-bold text-slate-700 text-sm whitespace-nowrap">
          {item.daysSinceLastSale >= 0 ? `${item.daysSinceLastSale} days` : '-'}
        </td>
        <td className="px-4 py-3 text-center whitespace-nowrap">
          <span className={`px-2.5 py-1 rounded text-[10px] uppercase font-black tracking-wider ${item.statusColor}`}>
            {item.status}
          </span>
        </td>
      </tr>
    );
  };

  const renderCard = (item, idx) => {
    const thumbnail = pageThumbnails[(item.ItemCode || '').toString().trim().toLowerCase()];
    return (
      <div key={item.id || item.ItemCode || idx} className="bg-white rounded-xl border border-slate-100 shadow-sm p-4 space-y-3">
        <div className="flex items-center gap-3">
          {thumbnail ? (
            <img src={thumbnail} alt="product" className="h-12 w-12 object-contain rounded" />
          ) : (
            <div className="h-12 w-12 bg-slate-100 text-slate-300 flex items-center justify-center rounded">
              <Package size={20} />
            </div>
          )}
          <div className="flex-1 min-w-0">
            <p className="font-bold text-slate-800 text-sm truncate">{item.ItemName}</p>
            <p className="text-xs text-slate-500 font-semibold">{item.BrandName} • {item.Category}</p>
          </div>
          <span className={`px-2 py-0.5 rounded text-[9px] uppercase font-black ${item.statusColor}`}>
            {item.status}
          </span>
        </div>
        <div className="grid grid-cols-2 gap-y-2 text-xs pt-2 border-t border-slate-50">
          <div>
            <span className="text-slate-400 block text-[10px] uppercase font-bold">Stock</span>
            <span className="font-bold text-slate-800">{item.currentStock}</span>
          </div>
          <div>
            <span className="text-slate-400 block text-[10px] uppercase font-bold">Days Since Sale</span>
            <span className="font-semibold text-slate-800">{item.daysSinceLastSale >= 0 ? `${item.daysSinceLastSale} days` : '-'}</span>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 w-full h-full overflow-hidden flex flex-col bg-slate-50/50">
      {/* Header */}
      <div className="mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl md:text-2xl font-black text-slate-800 tracking-tight flex items-center gap-2">
            <Activity size={24} className="text-sky-600" />
            Dead Stock
          </h1>
          <p className="text-sm text-slate-500 font-medium mt-1">Track fast moving, slow moving, and dead stock items with active inventory</p>
        </div>

        <button
          onClick={handleRefresh}
          disabled={isRefreshing}
          className="self-start sm:self-auto flex items-center gap-2 px-3 py-1.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold rounded-lg transition-all shadow-sm"
          title="Refresh summary counts and stocked items"
        >
          <RefreshCw size={14} className={isRefreshing ? 'animate-spin text-sky-600' : ''} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Summary Cards - Compact */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-3">
        <div 
          onClick={() => { setStatusFilter(statusFilter === 'Fast Moving' ? 'All' : 'Fast Moving'); setCurrentPage(1); }}
          className={`bg-white px-4 py-4 rounded-xl shadow-sm border border-slate-200 border-l-4 border-l-emerald-500 cursor-pointer transition-all hover:shadow-md flex items-center justify-between gap-3 ${statusFilter === 'Fast Moving' ? 'ring-2 ring-emerald-400' : ''}`}
        >
          <div className="min-w-0">
            <span className="text-[11px] font-bold text-slate-500 uppercase block">Fast Moving</span>
            <p className="text-[10px] text-slate-400 font-medium truncate">Sold within 0 – 90 days</p>
          </div>
          <div className="flex items-center gap-2 flex-shrink-0">
            <span className="text-xl font-black text-emerald-600">{summaryCounts.fast}</span>
            <TrendingUp size={16} className="text-emerald-500" />
          </div>
        </div>

        <div 
          onClick={() => { setStatusFilter(statusFilter === 'Slow Moving' ? 'All' : 'Slow Moving'); setCurrentPage(1); }}
          className={`bg-white px-4 py-4 rounded-xl shadow-sm border border-slate-200 border-l-4 border-l-amber-500 cursor-pointer transition-all hover:shadow-md flex items-center justify-between gap-3 ${statusFilter === 'Slow Moving' ? 'ring-2 ring-amber-400' : ''}`}
        >
          <div className="min-w-0">
            <span className="text-[11px] font-bold text-slate-500 uppercase block">Slow Moving</span>
            <p className="text-[10px] text-slate-400 font-medium truncate">Sold 91 – 180 days ago</p>
          </div>
          <div className="flex items-center gap-2 flex-shrink-0">
            <span className="text-xl font-black text-amber-600">{summaryCounts.slow}</span>
            <Activity size={16} className="text-amber-500" />
          </div>
        </div>

        <div 
          onClick={() => { setStatusFilter(statusFilter === 'Dead Stock' ? 'All' : 'Dead Stock'); setCurrentPage(1); }}
          className={`bg-white px-4 py-4 rounded-xl shadow-sm border border-slate-200 border-l-4 border-l-rose-500 cursor-pointer transition-all hover:shadow-md flex items-center justify-between gap-3 ${statusFilter === 'Dead Stock' ? 'ring-2 ring-rose-400' : ''}`}
        >
          <div className="min-w-0">
            <span className="text-[11px] font-bold text-slate-500 uppercase block">Dead Stock</span>
            <p className="text-[10px] text-slate-400 font-medium truncate">&gt; 180 days / Never sold</p>
          </div>
          <div className="flex items-center gap-2 flex-shrink-0">
            <span className="text-xl font-black text-rose-600">{summaryCounts.dead}</span>
            <AlertTriangle size={16} className="text-rose-500" />
          </div>
        </div>
      </div>

      {/* Single-Row Filters Bar */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200/80 p-2.5 mb-3 flex flex-col xl:flex-row xl:flex-nowrap gap-2 items-stretch xl:items-center justify-between">
        <div className="flex-1 min-w-[180px] relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={15} />
          <input
            type="text"
            placeholder="Search by code or name..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-9 pr-3 h-[36px] bg-slate-50/70 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-4 focus:ring-sky-500/10 focus:border-sky-500 text-xs sm:text-sm font-medium transition-all"
          />
        </div>

        <div className="flex flex-wrap xl:flex-nowrap gap-2 items-center justify-end">
          <div className="flex items-center gap-1.5 flex-shrink-0">
            <Filter size={14} className="text-slate-400" />
            <select
              value={brandFilter}
              onChange={(e) => { setBrandFilter(e.target.value); setCurrentPage(1); }}
              className="px-2.5 h-[36px] bg-slate-50/70 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 outline-none focus:ring-2 focus:ring-sky-500/20 cursor-pointer"
            >
              <option value="All">All Brands ({uniqueBrands.length > 1 ? uniqueBrands.length - 1 : 0})</option>
              {uniqueBrands.filter(b => b !== 'All').map(brand => (
                <option key={brand} value={brand}>{brand}</option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1 bg-slate-100/90 p-1 rounded-xl border border-slate-200/60 flex-shrink-0">
            {['All', 'Fast Moving', 'Slow Moving', 'Dead Stock'].map(status => {
              const activeColor = 
                status === 'Fast Moving' ? 'text-emerald-700' :
                status === 'Slow Moving' ? 'text-amber-700' :
                status === 'Dead Stock' ? 'text-rose-700' :
                'text-sky-700';
              
              return (
                <button
                  key={status}
                  onClick={() => { setStatusFilter(status); setCurrentPage(1); }}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold whitespace-nowrap transition-all ${
                    statusFilter === status 
                      ? `bg-white shadow-sm ring-1 ring-slate-200/70 ${activeColor}` 
                      : 'text-slate-500 hover:text-slate-800 hover:bg-white/50'
                  }`}
                >
                  {status}
                </button>
              );
            })}
          </div>

          <button
            onClick={handleExportExcel}
            className="flex items-center justify-center gap-1.5 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200/80 rounded-xl px-3 h-[36px] transition-colors shadow-sm text-xs font-semibold whitespace-nowrap flex-shrink-0"
            title={`Export ${statusFilter === 'All' ? 'all items' : statusFilter} to Excel`}
          >
            <Download size={14} /> <span>Export</span>
          </button>

          <button
            onClick={() => setIsImportModalOpen(true)}
            className="flex items-center justify-center gap-1.5 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 border border-indigo-200/80 rounded-xl px-3 h-[36px] transition-colors shadow-sm text-xs font-semibold whitespace-nowrap flex-shrink-0"
            title="Import corrected stock counts from Excel"
          >
            <Upload size={14} /> <span>Import Corrections</span>
          </button>
        </div>
      </div>

      {/* Main DataTable with 100 items per page pagination */}
      <div className="bg-white rounded-xl border border-slate-100 shadow-sm overflow-hidden flex flex-col flex-1 min-h-0">
        {isLoading ? (
          <div className="flex-1 w-full p-6">
            <div className="space-y-4 w-full">
              {[...Array(6)].map((_, i) => (
                <div key={i} className="flex gap-4">
                  <div className="h-10 bg-slate-100 rounded-lg w-1/6 animate-pulse"></div>
                  <div className="h-10 bg-slate-100 rounded-lg w-1/6 animate-pulse"></div>
                  <div className="h-10 bg-slate-100 rounded-lg w-2/6 animate-pulse"></div>
                  <div className="h-10 bg-slate-100 rounded-lg w-1/6 animate-pulse"></div>
                  <div className="h-10 bg-slate-100 rounded-lg w-1/6 animate-pulse"></div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <DataTable
            headers={['View', 'Image', 'Item Code', 'Item Name', 'Brand', 'Stock', 'Min Level', 'Reorder Qty', 'Last Sale Date', 'Days Since', 'Status']}
            data={items}
            renderRow={renderRow}
            renderCard={renderCard}
            minWidth="1000px"
            currentPage={currentPage}
            totalPages={totalPages}
            itemsPerPage={itemsPerPage}
            onPageChange={setCurrentPage}
            onItemsPerPageChange={(val) => { setItemsPerPage(val); setCurrentPage(1); }}
            totalResults={totalResults}
            itemsPerPageOptions={[50, 100, 200]}
            hidePagination={false}
          />
        )}
      </div>

      {/* Import Modal */}
      {isImportModalOpen && (
        <ModalForm
          isOpen={isImportModalOpen}
          onClose={() => {
            setIsImportModalOpen(false);
            setImportPreview([]);
            setImportError('');
            setImportFileName('');
          }}
          title="Import Stock Correction"
          onSubmit={handleApplyCorrections}
          submitText={isApplying ? 'Applying...' : `Apply ${importPreview.length} Correction${importPreview.length === 1 ? '' : 's'}`}
          hideSubmit={importPreview.length === 0}
          maxWidth="max-w-3xl"
        >
          <div className="space-y-4 pt-2">
            <p className="text-xs text-slate-500 font-medium leading-relaxed">
              Upload the Excel file exported from this page with the <span className="font-bold text-slate-700">Actual Stock Count</span> column filled in.
              Only rows where that column differs from Current Stock will be corrected.
            </p>

            <div>
              <input
                type="file"
                accept=".xlsx,.xls"
                onChange={handleImportFile}
                className="block w-full text-xs text-slate-600 file:mr-3 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-xs file:font-bold file:bg-sky-50 file:text-sky-700 hover:file:bg-sky-100 cursor-pointer"
              />
              {importFileName && <p className="text-[11px] text-slate-400 mt-1">{importFileName}</p>}
            </div>

            {importError && (
              <p className="text-xs text-rose-600 font-semibold bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">{importError}</p>
            )}

            {importPreview.length > 0 && (
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="max-h-80 overflow-y-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 sticky top-0">
                      <tr>
                        <th className="px-3 py-2 text-left font-bold text-slate-500 uppercase">Item Code</th>
                        <th className="px-3 py-2 text-left font-bold text-slate-500 uppercase">Item Name</th>
                        <th className="px-3 py-2 text-center font-bold text-slate-500 uppercase">Current Stock</th>
                        <th className="px-3 py-2 text-center font-bold text-slate-500 uppercase">Actual Count</th>
                        <th className="px-3 py-2 text-center font-bold text-slate-500 uppercase">New Opening Stock</th>
                      </tr>
                    </thead>
                    <tbody>
                      {importPreview.map((p, idx) => (
                        <tr key={idx} className="border-t border-slate-100">
                          <td className="px-3 py-2 font-bold text-sky-700 whitespace-nowrap">{p.itemCode}</td>
                          <td className="px-3 py-2 text-slate-700 truncate max-w-[200px]">{p.itemName}</td>
                          <td className="px-3 py-2 text-center text-slate-500">{p.oldCurrent}</td>
                          <td className="px-3 py-2 text-center font-bold text-emerald-700">{p.actualCount}</td>
                          <td className="px-3 py-2 text-center font-bold text-indigo-700">{p.newOpening}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="bg-slate-50 px-3 py-2 text-[11px] font-bold text-slate-500 border-t border-slate-200">
                  {importPreview.length} item{importPreview.length === 1 ? '' : 's'} will be corrected
                </div>
              </div>
            )}
          </div>
        </ModalForm>
      )}

      {/* View & Set Min Level Modal */}
      {viewItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Eye size={18} className="text-sky-600" />
                <h3 className="text-base font-bold text-slate-800">Set Minimum Stock Level</h3>
              </div>
              <button
                type="button"
                onClick={() => setViewItem(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100"
              >
                <X size={18} />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div className="bg-slate-50 rounded-xl p-3.5 border border-slate-200/70 space-y-1">
                <p className="text-xs font-black text-sky-700">{viewItem.ItemCode}</p>
                <p className="text-sm font-bold text-slate-800">{viewItem.ItemName}</p>
                <div className="flex items-center gap-4 pt-1 text-xs text-slate-600">
                  <span>Brand: <b>{viewItem.BrandName || '-'}</b></span>
                  <span>Current Stock: <b>{viewItem.currentStock}</b></span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="bg-slate-50 rounded-xl p-3 border border-slate-200/70">
                  <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                    Stock
                  </label>
                  <p className="text-xl font-black text-slate-800">{viewItem.currentStock}</p>
                </div>

                <div className="bg-sky-50/40 rounded-xl p-3 border border-sky-200/70">
                  <label className="block text-[10px] font-bold text-sky-700 uppercase tracking-wider mb-1">
                    Min Level
                  </label>
                  <input
                    type="number"
                    min="0"
                    placeholder="0"
                    value={modalMinLevel}
                    onChange={(e) => setModalMinLevel(e.target.value)}
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-sm font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500"
                    autoFocus
                  />
                </div>
              </div>

              {Number(modalMinLevel || 0) > 0 && (
                <p className="text-xs font-semibold">
                  {Number(viewItem.currentStock || 0) < Number(modalMinLevel) ? (
                    <span className="text-amber-700">
                      Reorder Required: <b>+{Number(modalMinLevel) - Number(viewItem.currentStock || 0)}</b> units
                    </span>
                  ) : (
                    <span className="text-emerald-700">Stock is above minimum level (No order required).</span>
                  )}
                </p>
              )}
            </div>
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-100 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setViewItem(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  handleMinStockChange(viewItem.ItemCode, modalMinLevel);
                  toast.success(`Min level saved for ${viewItem.ItemCode}`);
                  setViewItem(null);
                }}
                className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold shadow-sm"
              >
                Save Min Level
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
