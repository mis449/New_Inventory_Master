import React, { useState, useMemo, useEffect } from 'react';
import toast from 'react-hot-toast';
import { Search, RotateCcw, Filter, RefreshCw, Box, FileText, Download, X, Eye } from 'lucide-react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { format } from 'date-fns';
import DataTable from '../../components/DataTable';
import SearchableDropdown from '../../components/SearchableDropdown';
import useDataStore from '../../store/dataStore';

export default function InventoryForm() {
  const { items, isLoading, error, fetchItems, inventorySummary, fetchInventorySummary } = useDataStore();

  const [showMobileFilters, setShowMobileFilters] = useState(false);

  // Filters State
  const [filters, setFilters] = useState({
    searchQuery: '',
    brand: '',
    stockLevel: ''
  });

  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(200);
  const [selectedItemCodes, setSelectedItemCodes] = useState([]);
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [exportActionType, setExportActionType] = useState('pdf');
  const [exportRange, setExportRange] = useState('filtered');
  const [exportSelectedBrand, setExportSelectedBrand] = useState('All Brands');
  const [exportOrientation, setExportOrientation] = useState('portrait');
  const [viewItem, setViewItem] = useState(null);

  // Fetch items on mount
  useEffect(() => {
    fetchItems(true);
    fetchInventorySummary();
  }, [fetchItems, fetchInventorySummary]);

  const handleClearFilters = () => {
    setFilters({
      searchQuery: '',
      brand: '',
      stockLevel: ''
    });
    setCurrentPage(1);
    toast.success('Filters cleared');
  };

  const brandsList = useMemo(() => {
    return Array.from(new Set(items.map(i => i.BrandName || i.brand))).filter(Boolean).sort();
  }, [items]);

  // Merge items with DB trigger-driven inventory summary
  const computedStocks = useMemo(() => {
    // Build a lookup map to avoid O(N*M) loops
    const summaryMap = {};
    inventorySummary.forEach(s => {
      if (s.item_code) {
        summaryMap[s.item_code.toString().trim().toLowerCase()] = s;
      }
    });

    // Build live purchase map from localStorage ims_purchases
    const livePurchaseMap = {};
    try {
      const rawPurchases = JSON.parse(localStorage.getItem('ims_purchases') || '[]');
      (Array.isArray(rawPurchases) ? rawPurchases : []).forEach((p) => {
        const pItems = p.details?.items || p.items || [];
        pItems.forEach((pi) => {
          const pCode = (pi.itemCode || pi.item_code || '').toString().trim().toLowerCase();
          if (pCode) {
            livePurchaseMap[pCode] = (livePurchaseMap[pCode] || 0) + (Number(pi.quantity || pi.qty || 0) || 0);
          }
        });
      });
    } catch (_) {}

    return items.map(item => {
      const code = (item.ItemCode || item.code || '').toString().trim().toLowerCase();
      const summary = summaryMap[code] || {};

      const purchaseQty = Number((summary.purchase_qty || 0).toFixed(1)) || Number((livePurchaseMap[code] || 0).toFixed(1));
      const salesQty = Number((summary.sales_qty || 0).toFixed(1));
      const purchaseReturnQty = Number((summary.purchase_return_qty || 0).toFixed(1));
      const salesReturnQty = Number((summary.sales_return_qty || 0).toFixed(1));

      const openingQty = Number(item.OpeningQty || 0);
      const stockAdjQty = Number((summary.stock_in_qty || summary.adjustment_qty || item.AdjustmentQty || 0).toFixed(1));
      const allocatedQty = Number((summary.allocated_qty || 0).toFixed(1));
      // Closing = Opening + Purchase + Stock Adj + Sales Return - Sales - Purchase Return - Allocated
      const currentQty = Number(
        (openingQty + purchaseQty + stockAdjQty + salesReturnQty - salesQty - purchaseReturnQty - allocatedQty).toFixed(1)
      );
      const stockLevel = currentQty >= 50 ? 'Stock Full' : 'Stock Low';

      return {
        ...item,
        openingQty,
        purchaseQty,
        stockAdjQty,
        allocatedQty,
        salesQty,
        purchaseReturnQty,
        salesReturnQty,
        currentQty,
        stockLevel
      };
    }).filter(item => item.currentQty !== 0);
  }, [items, inventorySummary]);

  // Apply filters
  const filteredStocks = useMemo(() => {
    return computedStocks.filter(item => {
      const brnd = item.BrandName || item.brand || '';
      const name = item.ItemName || item.name || '';
      const code = item.ItemCode || item.code || '';

      if (filters.brand && brnd !== filters.brand) return false;
      if (filters.stockLevel && item.stockLevel !== filters.stockLevel) return false;

      if (filters.searchQuery) {
        const q = filters.searchQuery.toLowerCase();
        return (
          code.toLowerCase().includes(q) ||
          name.toLowerCase().includes(q) ||
          brnd.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [computedStocks, filters]);

  const totalPages = Math.ceil(filteredStocks.length / itemsPerPage);
  const paginatedStocks = filteredStocks.slice(
    (currentPage - 1) * itemsPerPage,
    currentPage * itemsPerPage
  );

  const isAllSelectedOnCurrentPage = useMemo(() => {
    if (paginatedStocks.length === 0) return false;
    return paginatedStocks.every((item) => selectedItemCodes.includes(item.ItemCode));
  }, [paginatedStocks, selectedItemCodes]);

  const toggleSelectAllOnPage = () => {
    const pageCodes = paginatedStocks.map((item) => item.ItemCode);
    if (isAllSelectedOnCurrentPage) {
      setSelectedItemCodes((prev) => prev.filter((c) => !pageCodes.includes(c)));
    } else {
      setSelectedItemCodes((prev) => Array.from(new Set([...prev, ...pageCodes])));
    }
  };

  const toggleSelectRow = (itemCode) => {
    setSelectedItemCodes((prev) =>
      prev.includes(itemCode) ? prev.filter((c) => c !== itemCode) : [...prev, itemCode]
    );
  };

  const openExportModal = (type) => {
    setExportActionType(type);
    setExportRange(selectedItemCodes.length > 0 ? 'selected' : 'filtered');
    setExportSelectedBrand('All Brands');
    setIsExportModalOpen(true);
  };

  const handleExportSubmit = () => {
    let source = [];
    if (exportRange === 'all') {
      source = computedStocks;
    } else if (exportRange === 'selected') {
      source = computedStocks.filter((s) => selectedItemCodes.includes(s.ItemCode));
    } else {
      source = filteredStocks;
    }

    if (exportSelectedBrand && exportSelectedBrand !== 'All Brands') {
      source = source.filter((s) => (s.BrandName || '').trim() === exportSelectedBrand);
    }

    if (source.length === 0) {
      toast.error('No items match the selected export criteria.');
      return;
    }

    const fileDate = format(new Date(), 'yyyy-MM-dd');

    if (exportActionType === 'excel') {
      const rows = source.map((s, idx) => ({
        'S.No': idx + 1,
        'Item Code': s.ItemCode || '',
        'Item Name': s.ItemName || '',
        'Brand': s.BrandName || '',
        'Unit Price / MRP': Number(s.MRP || 0),
        'Opening Qty': s.OpeningQty || 0,
        'Purchase Qty': s.PurchaseQty || 0,
        'Sales Qty': s.SalesQty || 0,
        'Purchase Return Qty': s.PurchaseReturnQty || 0,
        'Return Memo Qty': s.ReturnMemoQty || 0,
        'Current Qty': s.CurrentQty || 0,
        'Stock Level': s.stockLevel || '',
      }));
      const worksheet = XLSX.utils.json_to_sheet(rows);
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, 'Inventory');
      XLSX.writeFile(workbook, `Inventory_Report_${fileDate}.xlsx`);
      toast.success(`Exported ${source.length} items to Excel`);
      setIsExportModalOpen(false);
      return;
    }

    const doc = new jsPDF({
      orientation: exportOrientation === 'landscape' ? 'landscape' : 'portrait',
      unit: 'pt',
      format: 'a4',
    });

    doc.setFontSize(14);
    doc.text('Inventory Stock Report', 40, 36);
    doc.setFontSize(9);
    doc.setTextColor(100);
    doc.text(
      `Generated: ${format(new Date(), 'dd MMM yyyy HH:mm')} | Items: ${source.length}${
        exportSelectedBrand !== 'All Brands' ? ` | Brand: ${exportSelectedBrand}` : ''
      }`,
      40,
      52
    );

    autoTable(doc, {
      startY: 64,
      head: [[
        'S.No', 'Item Code', 'Item Name', 'Brand', 'MRP',
        'Op Qty', 'Purc Qty', 'Sales Qty', 'Purc Ret', 'Ret Memo', 'Curr Qty', 'Stock Level',
      ]],
      body: source.map((s, idx) => [
        idx + 1,
        s.ItemCode || '-',
        s.ItemName || '-',
        s.BrandName || '-',
        Number(s.MRP || 0).toLocaleString('en-IN'),
        s.OpeningQty || 0,
        s.PurchaseQty || 0,
        s.SalesQty || 0,
        s.PurchaseReturnQty || 0,
        s.ReturnMemoQty || 0,
        s.CurrentQty || 0,
        s.stockLevel || '-',
      ]),
      styles: { fontSize: 7.5, cellPadding: 4 },
      headStyles: { fillColor: [2, 132, 199], textColor: 255, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      margin: { left: 30, right: 30 },
    });

    doc.save(`Inventory_Report_${fileDate}.pdf`);
    toast.success(`Exported ${source.length} items to PDF`);
    setIsExportModalOpen(false);
  };

  const tableHeaders = [
    <input
      key="select-all"
      type="checkbox"
      checked={isAllSelectedOnCurrentPage}
      onChange={toggleSelectAllOnPage}
      className="w-4 h-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500 cursor-pointer"
      title="Select all on current page"
    />,
    "S.No", "View", "Image", "Item Code", "Item Name", "Brand", "Unit Price / MRP", 
    "Opening Qty", "Purchase Qty", "Sales Qty", "Purchase Return Qty", "Return Memo Qty", "Stock Adj. Qty", "Allocated Qty", "Current Qty", "Stock Level"
  ];

  const renderRow = (item, idx) => {
    const globalIdx = (currentPage - 1) * itemsPerPage + idx + 1;
    const isFull = item.stockLevel === 'Stock Full';
    const priceVal = Number(item.MRP || 0);
    const isSelected = selectedItemCodes.includes(item.ItemCode);

    return (
      <tr key={item.ItmID || item.ItemCode} className={`hover:bg-sky-50/50 transition-colors border-b border-slate-100 cursor-pointer ${isSelected ? 'bg-sky-50/70' : ''}`}>
        <td className="px-3 py-3 text-center w-[42px]" onClick={(e) => e.stopPropagation()}>
          <input
            type="checkbox"
            checked={isSelected}
            onChange={() => toggleSelectRow(item.ItemCode)}
            className="w-4 h-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500 cursor-pointer"
          />
        </td>
        <td className="px-4 py-3 text-center text-xs text-slate-500 whitespace-nowrap w-[80px]">{globalIdx}</td>
        <td className="px-3 py-2 text-center whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            onClick={() => setViewItem(item)}
            className="p-1.5 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-600 border border-sky-200/80 transition cursor-pointer"
            title="View Stock Details"
          >
            <Eye size={15} />
          </button>
        </td>
        <td className="px-4 py-3 text-center w-[60px]">
          {item.Thumbnail ? (
            <img src={item.Thumbnail} alt={item.ItemName} className="w-9 h-9 rounded-lg object-cover border border-slate-200 mx-auto bg-slate-50" />
          ) : (
            <div className="w-9 h-9 rounded-lg bg-slate-50 border border-slate-100 flex items-center justify-center text-slate-400 mx-auto">
              <Box size={14} />
            </div>
          )}
        </td>
        <td className="px-4 py-3 text-center text-xs text-slate-900 font-bold whitespace-nowrap w-[150px]">{item.ItemCode}</td>
        <td className="px-4 py-3 text-left text-xs font-semibold text-slate-900 whitespace-normal uppercase min-w-[350px] max-w-[450px]">{item.ItemName}</td>
        <td className="px-4 py-3 text-center text-[11px] text-slate-600 whitespace-nowrap">{item.BrandName}</td>
        <td className="px-4 py-3 text-center text-xs text-slate-700 font-medium whitespace-nowrap">₹{priceVal.toLocaleString('en-IN')}</td>
        <td className="px-4 py-3 text-center text-[15px] text-slate-500 font-bold whitespace-nowrap">{item.openingQty}</td>
        <td className="px-4 py-3 text-center text-[15px] text-emerald-600 font-bold whitespace-nowrap">+{item.purchaseQty}</td>
        <td className="px-4 py-3 text-center text-[15px] text-rose-600 font-bold whitespace-nowrap">-{item.salesQty}</td>
        <td className="px-4 py-3 text-center text-[15px] text-amber-600 font-bold whitespace-nowrap">-{item.purchaseReturnQty}</td>
        <td className="px-4 py-3 text-center text-[15px] text-emerald-500 font-bold whitespace-nowrap">+{item.salesReturnQty}</td>
        <td className="px-4 py-3 text-center text-[15px] text-indigo-600 font-bold whitespace-nowrap">{item.stockAdjQty ?? 0}</td>
        <td className="px-4 py-3 text-center text-[15px] text-purple-600 font-bold whitespace-nowrap">{item.allocatedQty ?? 0}</td>
        <td className="px-4 py-3 text-center text-[16px] text-sky-600 font-black whitespace-nowrap bg-sky-50/25">{item.currentQty}</td>
        <td className="px-4 py-3 text-center whitespace-nowrap text-xs">
          <span className={`px-2.5 py-0.5 rounded text-[10px] uppercase font-black tracking-wider ${
            isFull ? 'bg-emerald-50 text-emerald-700 border border-emerald-100' : 'bg-rose-50 text-rose-700 border border-rose-100'
          }`}>
            {item.stockLevel}
          </span>
        </td>
      </tr>
    );
  };

  const renderCard = (item, idx) => {
    const globalIdx = (currentPage - 1) * itemsPerPage + idx + 1;
    const isFull = item.stockLevel === 'Stock Full';
    const priceVal = Number(item.MRP || 0);

    return (
      <div key={item.ItmID || item.ItemCode} className="max-w-sm sm:max-w-md w-full mx-auto bg-white rounded-xl border border-slate-100 shadow-sm p-4 space-y-2 transition-all hover:shadow-md hover:border-sky-100 cursor-pointer">
        <div className="flex justify-between items-center pb-2 border-b border-slate-100">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-5 h-5 rounded-full bg-slate-100 border border-slate-200 flex items-center justify-center text-[10px] font-black text-slate-600 flex-shrink-0">
              {globalIdx}
            </span>
            {item.Thumbnail ? (
              <img src={item.Thumbnail} alt={item.ItemName} className="w-7 h-7 rounded object-cover border border-slate-200 bg-slate-50 flex-shrink-0" />
            ) : (
              <div className="w-7 h-7 rounded bg-slate-50 border border-slate-100 flex items-center justify-center text-slate-400 flex-shrink-0">
                <Box size={12} />
              </div>
            )}
            <span className="text-xs md:text-sm font-bold text-slate-900 uppercase truncate ml-1">{item.ItemName}</span>
          </div>
          <span className="bg-slate-100 text-slate-800 border border-slate-200 px-2 py-1 rounded text-[9px] md:text-[10px] font-black uppercase flex-shrink-0 ml-2">
            {item.ItemCode}
          </span>
        </div>

        <div className="flex flex-col gap-2 text-xs md:text-sm bg-slate-50 rounded-md p-3 border border-slate-100 mt-2 shadow-sm">
          <div className="flex justify-between items-center border-b border-slate-200/60 pb-1.5">
            <span className="text-slate-500 uppercase tracking-wider font-bold text-[10px] md:text-xs">Brand</span>
            <span className="text-slate-800 font-semibold">{item.BrandName || '-'}</span>
          </div>
          <div className="flex justify-between items-center border-b border-slate-200/60 pb-1.5">
            <span className="text-slate-500 uppercase tracking-wider font-bold text-[10px] md:text-xs">Unit Price / MRP</span>
            <span className="text-slate-800 font-semibold">₹{priceVal.toLocaleString('en-IN')}</span>
          </div>
          <div className="flex justify-between items-center border-b border-slate-200/60 pb-1.5">
            <span className="text-slate-500 uppercase tracking-wider font-bold text-[10px] md:text-xs">Opening Qty</span>
            <span className="text-slate-800 font-bold">{item.openingQty}</span>
          </div>
          <div className="flex justify-between items-center border-b border-slate-200/60 pb-1.5">
            <span className="text-slate-500 uppercase tracking-wider font-bold text-[10px] md:text-xs">Purchase Qty</span>
            <span className="text-emerald-600 font-bold">+{item.purchaseQty}</span>
          </div>
          <div className="flex justify-between items-center border-b border-slate-200/60 pb-1.5">
            <span className="text-slate-500 uppercase tracking-wider font-bold text-[10px] md:text-xs">Sales Qty</span>
            <span className="text-rose-600 font-bold">-{item.salesQty}</span>
          </div>
          <div className="flex justify-between items-center border-b border-slate-200/60 pb-1.5">
            <span className="text-slate-500 uppercase tracking-wider font-bold text-[10px] md:text-xs">Purchase Return Qty</span>
            <span className="text-amber-600 font-bold">-{item.purchaseReturnQty}</span>
          </div>
          <div className="flex justify-between items-center border-b border-slate-200/60 pb-1.5">
            <span className="text-slate-500 uppercase tracking-wider font-bold text-[10px] md:text-xs">Return Memo Qty</span>
            <span className="text-emerald-500 font-bold">+{item.salesReturnQty}</span>
          </div>
          <div className="flex justify-between items-center border-b border-slate-200/60 pb-1.5 bg-sky-50/50 -mx-1.5 px-1.5 rounded">
            <span className="text-sky-700 uppercase tracking-wider font-black text-[10px] md:text-xs">Current Qty</span>
            <span className="text-sky-700 font-black text-sm md:text-base">{item.currentQty}</span>
          </div>
          <div className="flex justify-between items-center pt-1">
            <span className="text-slate-500 uppercase tracking-wider font-bold text-[10px] md:text-xs">Stock Level</span>
            <span className={`px-2 py-1 rounded text-[9px] md:text-[10px] uppercase font-black shadow-sm ${
              isFull ? 'bg-emerald-100 text-emerald-800 border border-emerald-200' : 'bg-rose-100 text-rose-800 border border-rose-200'
            }`}>
              {item.stockLevel}
            </span>
          </div>
        </div>
      </div>
    );
  };

  const renderSkeletons = () => {
    return (
      <div className="space-y-4 p-6">
        <div className="space-y-2">
          {[...Array(6)].map((_, i) => (
            <div key={i} className="h-12 bg-slate-50 rounded animate-pulse flex items-center justify-between px-4">
              <div className="h-4 bg-slate-100 rounded w-12"></div>
              <div className="h-4 bg-slate-100 rounded w-24"></div>
              <div className="h-4 bg-slate-100 rounded w-48"></div>
              <div className="h-4 bg-slate-100 rounded w-24"></div>
              <div className="h-4 bg-slate-100 rounded w-16"></div>
            </div>
          ))}
        </div>
      </div>
    );
  };

  return (
    <div className="h-full flex flex-col min-h-0 w-full overflow-hidden box-border">
      <div className="w-full flex flex-col h-full min-h-0 space-y-3">
      
      {/* Single-Row Filters Toolbar */}
      <div className="shrink-0 bg-white rounded-2xl border border-slate-200/80 shadow-sm p-2.5 flex flex-col lg:flex-row lg:flex-nowrap justify-between items-stretch lg:items-center gap-2 w-full">
        
        <div className="flex items-center gap-2 flex-1 min-w-[200px]">
          <div className="flex-1 relative min-w-[150px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
            <input
              type="text"
              placeholder="Search inventory..."
              value={filters.searchQuery}
              onChange={(e) => setFilters({ ...filters, searchQuery: e.target.value })}
              className="w-full bg-slate-50/70 border border-slate-200 rounded-xl pl-9 pr-3 py-1.5 focus:bg-white focus:outline-none focus:ring-4 focus:ring-sky-500/10 focus:border-sky-500 text-xs sm:text-sm h-[36px] transition-all outline-none"
            />
          </div>
          <button
            onClick={() => setShowMobileFilters(!showMobileFilters)}
            className={`lg:hidden flex items-center justify-center rounded-xl shadow-sm h-[36px] w-[36px] flex-shrink-0 transition-all ${showMobileFilters ? 'bg-sky-50 text-sky-700 border border-sky-200' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'}`}
            title="Toggle Filters"
          >
            <Filter size={15} />
          </button>
          <button
            onClick={() => openExportModal('pdf')}
            className="flex items-center gap-1.5 bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-600 font-semibold text-xs px-3 h-[36px] rounded-xl flex-shrink-0 shadow-sm transition active:scale-95"
            title="Export PDF"
          >
            <FileText size={14} />
            <span>PDF</span>
          </button>

          <button
            onClick={() => openExportModal('excel')}
            className="flex items-center gap-1.5 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-700 font-semibold text-xs px-3 h-[36px] rounded-xl flex-shrink-0 shadow-sm transition active:scale-95"
            title="Export Excel"
          >
            <Download size={14} />
            <span>Excel</span>
          </button>

          <button
            onClick={() => { fetchItems(true); fetchInventorySummary(true); }}
            className="flex items-center justify-center bg-white border border-slate-200 text-slate-600 hover:bg-slate-50 rounded-xl h-[36px] w-[36px] flex-shrink-0 shadow-sm transition active:scale-95"
            title="Reload"
          >
            <RefreshCw size={14} className={isLoading ? 'animate-spin text-sky-600' : ''} />
          </button>
        </div>

        <div className="flex flex-wrap lg:flex-nowrap items-center gap-2 overflow-visible justify-end">
          
          <div className="flex-1 sm:flex-none sm:w-[160px]">
            <SearchableDropdown
              options={brandsList.map(b => ({ value: b, label: b }))}
              value={filters.brand}
              onChange={(val) => setFilters({ ...filters, brand: val })}
              placeholder="All Brands"
              className="h-[36px]"
              height="h-[36px]"
              rounded="rounded-xl"
            />
          </div>

          <div className="flex-1 sm:flex-none sm:w-[160px]">
            <SearchableDropdown
              options={[
                { value: 'Stock Full', label: 'Stock Full (Green)' },
                { value: 'Stock Low', label: 'Stock Low (Red)' }
              ]}
              value={filters.stockLevel}
              onChange={(val) => setFilters({ ...filters, stockLevel: val })}
              placeholder="All Stock Levels"
              className="h-[36px]"
              height="h-[36px]"
              rounded="rounded-xl"
            />
          </div>

          <div className="w-[115px] flex-shrink-0">
            <select
              value={itemsPerPage}
              onChange={(e) => { setItemsPerPage(Number(e.target.value)); setCurrentPage(1); }}
              className="w-full bg-white border border-slate-200 rounded-xl px-2.5 py-1.5 focus:outline-none focus:ring-4 focus:ring-sky-500/10 focus:border-sky-500 text-xs h-[36px] transition-all outline-none font-semibold text-slate-600 cursor-pointer"
            >
              {[200, 400, 600, 800, 1000].map(val => (
                <option key={val} value={val}>{val} / page</option>
              ))}
            </select>
          </div>

          <div className="hidden lg:flex items-center gap-1 flex-shrink-0">
            <button
              onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
              disabled={currentPage === 1}
              className="flex items-center justify-center bg-white text-slate-600 border border-slate-200 rounded-xl w-[36px] h-[36px] hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors shadow-sm"
            >
              &lt;
            </button>
            <span className="text-xs font-bold text-slate-600 px-1.5 whitespace-nowrap">
              {currentPage} / {totalPages || 1}
            </span>
            <button
                onClick={() => setCurrentPage(prev => Math.min(totalPages || 1, prev + 1))}
                disabled={currentPage === totalPages || totalPages === 0}
                className="flex items-center justify-center bg-white text-slate-600 border border-slate-200 rounded-xl w-[38px] h-[38px] hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors shadow-sm"
              >
                &gt;
              </button>
            </div>

            <button
              onClick={handleClearFilters}
              className="hidden lg:flex items-center justify-center bg-slate-50 text-slate-500 border border-slate-200 rounded-xl w-[38px] h-[38px] hover:bg-slate-150 transition-colors shadow-sm"
              title="Clear Filters"
            >
              <RotateCcw size={16} />
            </button>

          </div>
        </div>

      {/* Calculation Logic & Totals Bar */}
      <div className="bg-sky-50/70 border border-sky-200/80 rounded-xl px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-sky-900">
          Closing = Opening + Purchase − Sales − Purchase Return + Sales Return ± Adjustment
        </span>
        <div className="flex items-center gap-4 font-bold text-slate-800">
          <span>
            Total Closing Qty:{' '}
            <span className="text-sky-700 font-black">
              {filteredStocks.reduce((sum, s) => sum + Number(s.currentQty || 0), 0).toLocaleString('en-IN')}
            </span>
          </span>
          <span>
            Total Value:{' '}
            <span className="text-emerald-700 font-black">
              ₹{filteredStocks
                .reduce((sum, s) => sum + Number(s.currentQty || 0) * Number(s.MRP || 0), 0)
                .toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </span>
          </span>
        </div>
      </div>

      {/* Main Stock Table */}
      <div className="flex-1 min-h-0 bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden flex flex-col">
        {isLoading ? (
          renderSkeletons()
        ) : error ? (
          <div className="p-12 text-center space-y-4">
            <p className="text-red-500 font-semibold">{error}</p>
            <button
              onClick={() => fetchItems(true)}
              className="bg-sky-600 hover:bg-sky-700 text-white px-4 py-2 rounded-xl text-sm font-semibold transition"
            >
              Retry Loading
            </button>
          </div>
        ) : (
          <DataTable
            headers={tableHeaders}
            data={paginatedStocks}
            renderRow={renderRow}
            renderCard={renderCard}
            minWidth="1400px"
            currentPage={currentPage}
            totalPages={totalPages}
            itemsPerPage={itemsPerPage}
            onPageChange={setCurrentPage}
            onItemsPerPageChange={(val) => { setItemsPerPage(val); setCurrentPage(1); }}
            totalResults={filteredStocks.length}
            itemsPerPageOptions={[200, 400, 600, 800, 1000]}
            hidePagination={true}
          />
        )}
      </div>

      {isExportModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
              <div className="flex items-center gap-2">
                {exportActionType === 'pdf' ? (
                  <FileText size={18} className="text-rose-600" />
                ) : (
                  <Download size={18} className="text-emerald-600" />
                )}
                <h3 className="text-base font-bold text-slate-800">
                  {exportActionType === 'pdf' ? 'Export PDF Options' : 'Export Excel Options'}
                </h3>
              </div>
              <button
                onClick={() => setIsExportModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-5 space-y-5">
              <div>
                <p className="text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1">EXPORT SCOPE</p>
                <p className="text-xs text-slate-500 mb-2.5">Select the range of products you wish to export.</p>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setExportRange('all')}
                    className={`px-3 py-2.5 rounded-xl border text-xs font-semibold transition ${
                      exportRange === 'all'
                        ? 'border-sky-500 bg-sky-50 text-sky-700'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    All Products
                  </button>
                  <button
                    type="button"
                    onClick={() => setExportRange('filtered')}
                    className={`px-3 py-2.5 rounded-xl border text-xs font-semibold transition ${
                      exportRange === 'filtered'
                        ? 'border-sky-500 bg-sky-50 text-sky-700'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    Current Filters ({filteredStocks.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setExportRange('selected')}
                    className={`px-3 py-2.5 rounded-xl border text-xs font-semibold transition ${
                      exportRange === 'selected'
                        ? 'border-sky-500 bg-sky-50 text-sky-700'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    Selected ({selectedItemCodes.length})
                  </button>
                </div>
              </div>

              <div>
                <p className="text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1">SELECT BRAND FILTER</p>
                <p className="text-xs text-slate-500 mb-2">
                  Choose a specific brand to export, or select 'All Brands' for a complete inventory report.
                </p>
                <select
                  value={exportSelectedBrand}
                  onChange={(e) => setExportSelectedBrand(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs font-medium text-slate-700 bg-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                >
                  <option value="All Brands">All Brands</option>
                  {brandsList.map((brand) => (
                    <option key={brand} value={brand}>
                      {brand}
                    </option>
                  ))}
                </select>
              </div>

              {exportActionType === 'pdf' && (
                <div>
                  <p className="text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-2">PAGE ORIENTATION</p>
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setExportOrientation('landscape')}
                      className={`px-3 py-2.5 rounded-xl border text-xs font-semibold transition ${
                        exportOrientation === 'landscape'
                          ? 'border-sky-500 bg-sky-50 text-sky-700'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      Horizontal
                    </button>
                    <button
                      type="button"
                      onClick={() => setExportOrientation('portrait')}
                      className={`px-3 py-2.5 rounded-xl border text-xs font-semibold transition ${
                        exportOrientation === 'portrait'
                          ? 'border-sky-500 bg-sky-50 text-sky-700'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      Vertical
                    </button>
                  </div>
                </div>
              )}

              <div className="flex items-start gap-2.5 bg-sky-50/70 border border-sky-200/80 rounded-xl p-3 text-xs text-sky-800">
                <Filter size={14} className="mt-0.5 flex-shrink-0 text-sky-600" />
                <span>
                  The exported report will also respect any other active inventory filters (Search, Category, Stock Level).
                </span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 px-5 py-3.5 bg-slate-50 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setIsExportModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 transition"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleExportSubmit}
                className={`flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-white shadow-sm transition active:scale-95 ${
                  exportActionType === 'pdf'
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : 'bg-emerald-600 hover:bg-emerald-700'
                }`}
              >
                {exportActionType === 'pdf' ? <FileText size={14} /> : <Download size={14} />}
                <span>{exportActionType === 'pdf' ? 'Generate PDF' : 'Generate Excel'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {viewItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Eye size={18} className="text-sky-600" />
                <h3 className="text-base font-bold text-slate-800">Inventory Item Details</h3>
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
              <div className="bg-slate-50 rounded-xl p-3.5 border border-slate-200/70 flex items-center gap-3.5">
                <div className="w-16 h-16 rounded-xl bg-white border border-slate-200 flex items-center justify-center overflow-hidden flex-shrink-0">
                  {viewItem.Thumbnail || viewItem.product_image_url || viewItem.ImageURL ? (
                    <img
                      src={viewItem.Thumbnail || viewItem.product_image_url || viewItem.ImageURL}
                      alt={viewItem.ItemName}
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <Box size={24} className="text-slate-300" />
                  )}
                </div>
                <div className="flex-1 min-w-0 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-black text-sky-700">{viewItem.ItemCode}</span>
                    <span className={`px-2 py-0.5 rounded text-[10px] font-black uppercase ${
                      viewItem.stockLevel === 'Stock Full' ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'
                    }`}>
                      {viewItem.stockLevel}
                    </span>
                  </div>
                  <p className="text-sm font-bold text-slate-800 truncate">{viewItem.ItemName}</p>
                  <div className="flex items-center gap-4 pt-0.5 text-xs text-slate-600">
                    <span>Brand: <b>{viewItem.BrandName || '-'}</b></span>
                    <span>MRP: <b>₹{Number(viewItem.MRP || 0).toLocaleString('en-IN')}</b></span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5 text-center">
                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/70">
                  <p className="text-[10px] font-bold text-slate-500 uppercase">Opening Qty</p>
                  <p className="text-base font-black text-slate-800">{viewItem.openingQty ?? 0}</p>
                </div>
                <div className="p-2.5 rounded-xl bg-emerald-50/50 border border-emerald-200/70">
                  <p className="text-[10px] font-bold text-emerald-700 uppercase">Purchase Qty</p>
                  <p className="text-base font-black text-emerald-700">+{viewItem.purchaseQty ?? 0}</p>
                </div>
                <div className="p-2.5 rounded-xl bg-rose-50/50 border border-rose-200/70">
                  <p className="text-[10px] font-bold text-rose-700 uppercase">Sales Qty</p>
                  <p className="text-base font-black text-rose-700">-{viewItem.salesQty ?? 0}</p>
                </div>
                <div className="p-2.5 rounded-xl bg-amber-50/50 border border-amber-200/70">
                  <p className="text-[10px] font-bold text-amber-700 uppercase">Pur. Return</p>
                  <p className="text-base font-black text-amber-700">-{viewItem.purchaseReturnQty ?? 0}</p>
                </div>
                <div className="p-2.5 rounded-xl bg-teal-50/50 border border-teal-200/70">
                  <p className="text-[10px] font-bold text-teal-700 uppercase">Return Memo</p>
                  <p className="text-base font-black text-teal-700">+{viewItem.salesReturnQty ?? 0}</p>
                </div>
                <div className="p-2.5 rounded-xl bg-indigo-50/50 border border-indigo-200/70">
                  <p className="text-[10px] font-bold text-indigo-700 uppercase">Stock Adj. Qty</p>
                  <p className="text-base font-black text-indigo-700">{viewItem.stockAdjQty ?? 0}</p>
                </div>
                <div className="p-2.5 rounded-xl bg-purple-50/50 border border-purple-200/70">
                  <p className="text-[10px] font-bold text-purple-700 uppercase">Allocated Qty</p>
                  <p className="text-base font-black text-purple-700">{viewItem.allocatedQty ?? 0}</p>
                </div>
                <div className="p-2.5 rounded-xl bg-sky-50 border border-sky-200 col-span-3 sm:col-span-1">
                  <p className="text-[10px] font-bold text-sky-700 uppercase">Current Qty</p>
                  <p className="text-base font-black text-sky-700">{viewItem.currentQty ?? 0}</p>
                </div>
              </div>
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-100 flex justify-end">
              <button
                type="button"
                onClick={() => setViewItem(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      </div>
    </div>
  );
}
