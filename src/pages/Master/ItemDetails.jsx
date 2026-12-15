import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Search, RotateCcw, Box, Tag, Layers, DollarSign, Filter, RefreshCw, Plus, Image as ImageIcon, Edit, X, ChevronLeft, ChevronRight, FileSpreadsheet, FileText, History, Trash2, AlertTriangle, Loader2, CheckSquare, Eye } from 'lucide-react';
import DataTable from '../../components/DataTable';
import SearchableDropdown from '../../components/SearchableDropdown';
import ModalView from '../../components/ModalView';
import ModalForm from '../../components/ModalForm';
import useDataStore from '../../store/dataStore';
import { useAuth } from '../../context/AuthContext';
import { exportToExcel, exportToPDF } from '../../utils/exportUtils';
import { sortExportItems } from '../../utils/itemExportSort';
import { matchesSearchQuery } from '../../utils/searchUtils';

export default function ItemDetails() {
  const navigate = useNavigate();
  const { items, fetchItems, addNewItem, updateItem, brands, fetchBrands, addBrand, fetchItemsPage, getSummaryCardsByCodes, recordInventoryReset } = useDataStore();
  const { imsPermissions, role } = useAuth();
  const canEditMaster = !!imsPermissions?.canEdit;
  const isAdmin = (role?.toLowerCase() === 'admin') || (typeof window !== 'undefined' && localStorage.getItem('role')?.toLowerCase() === 'admin');
  const showActionsCol = canEditMaster || isAdmin;

  // Inventory Reset History Modal State (Admin only)
  const [isResetHistoryOpen, setIsResetHistoryOpen] = useState(false);
  const [selectedResetItem, setSelectedResetItem] = useState(null);
  const [resetHistoryRecords, setResetHistoryRecords] = useState([]);
  const [isFetchingResetHistory, setIsFetchingResetHistory] = useState(false);

  const handleOpenResetHistory = async (item) => {
    setSelectedResetItem(item);
    setIsResetHistoryOpen(true);
    setIsFetchingResetHistory(true);
    try {
      const code = item.ItemCode || item.code;
      const raw = localStorage.getItem('inventory_reset_records');
      const all = raw ? JSON.parse(raw) : [];
      const filtered = Array.isArray(all)
        ? all.filter((r) => String(r.item_code || '').toLowerCase() === String(code || '').toLowerCase())
        : [];
      setResetHistoryRecords(filtered);
    } catch (err) {
      console.error('Failed to fetch inventory reset records:', err);
      setResetHistoryRecords([]);
    } finally {
      setIsFetchingResetHistory(false);
    }
  };

  // Delete Item Confirmation Modal State (Admin only)
  const [itemToDelete, setItemToDelete] = useState(null);
  const [isDeletingItem, setIsDeletingItem] = useState(false);

  const handleOpenDeleteConfirm = (item) => {
    setItemToDelete(item);
  };

  const handleConfirmDelete = async () => {
    if (!itemToDelete) return;
    const itemCode = itemToDelete.ItemCode || itemToDelete.code;
    if (!itemCode) {
      toast.error('Item code is missing');
      return;
    }

    setIsDeletingItem(true);
    try {
      const state = useDataStore.getState();
      const updatedItems = (state.items || []).filter(
        (it) => String(it.ItemCode || it.code || '').toLowerCase() !== String(itemCode).toLowerCase()
      );
      useDataStore.setState({ items: updatedItems });

      toast.success(`Item "${itemCode}" deleted successfully`);
      setItemToDelete(null);

      // Refresh local table page & inventory store
      loadPage();
      useDataStore.getState().fetchInventorySummary(true).catch(e => console.warn(e));
      useDataStore.getState().fetchItems(true).catch(e => console.warn(e));
    } catch (err) {
      console.error('Delete item error:', err);
      toast.error(err.message || 'Failed to delete item');
    } finally {
      setIsDeletingItem(false);
    }
  };

  const [showMobileFilters, setShowMobileFilters] = useState(false);
  const [showBrandInput, setShowBrandInput] = useState(false);
  const [isAddingBrand, setIsAddingBrand] = useState(false);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [newItemData, setNewItemData] = useState({
    ItemCode: '',
    ItemName: '',
    BrandName: '',
    MRP: '',
    UOM: '',
    ImageURL: '',
    Remarks: []
  });
  const [newRemarkTextAdd, setNewRemarkTextAdd] = useState('');
  const [newRemarkText, setNewRemarkText] = useState('');
  const [editingRemarkIdx, setEditingRemarkIdx] = useState(null);
  const [editingRemarkText, setEditingRemarkText] = useState('');
  const [isRemarksModalOpen, setIsRemarksModalOpen] = useState(false);
  const [editCurrentStock, setEditCurrentStock] = useState(0);
  const [originalOpeningStock, setOriginalOpeningStock] = useState(0);
  const [isResetStockMovement, setIsResetStockMovement] = useState(false);
  const [resetReason, setResetReason] = useState('');
  const [editFormData, setEditFormData] = useState({
    id: '',
    ItemCode: '',
    ItemName: '',
    BrandName: '',
    MRP: '',
    StockQty: '',
    UOM: '',
    ImageURL: '',
    Remarks: []
  });

  // Filters State
  const [filters, setFilters] = useState({
    searchQuery: '',
    brand: '',
    itemName: ''
  });
  // Only the search box is debounced. Brand/name/page-size changes are
  // deliberate single actions and should refetch immediately.
  const [debouncedSearch, setDebouncedSearch] = useState('');

  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(50);

  // The visible table — loaded one page at a time via fetchItemsPage, so this
  // screen never waits on (or re-triggers) the ~20k-row full-catalog sweep.
  const [pageItems, setPageItems] = useState([]);
  const [pageCount, setPageCount] = useState(0);
  const [pageLoading, setPageLoading] = useState(true);
  const [pageError, setPageError] = useState(null);
  const [stockByCode, setStockByCode] = useState({});
  const [isExporting, setIsExporting] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [isExportingToto, setIsExportingToto] = useState(false);
  const [selectedCodes, setSelectedCodes] = useState(new Set());

  const toggleSelectItem = (code) => {
    if (!code) return;
    setSelectedCodes(prev => {
      const next = new Set(prev);
      if (next.has(code)) {
        next.delete(code);
      } else {
        next.add(code);
      }
      return next;
    });
  };

  const handleUnselectAll = () => {
    setSelectedCodes(new Set());
  };

  useEffect(() => {
    if (filters.searchQuery === debouncedSearch) return;
    const timer = setTimeout(() => {
      setDebouncedSearch(filters.searchQuery);
      setCurrentPage(1);
    }, 400);
    return () => clearTimeout(timer);
  }, [filters.searchQuery, debouncedSearch]);

  // Background full-catalog sweep — cached by the store, and only used here to
  // populate the Brand / Item Name filter dropdowns below. The table itself
  // never waits on this.
  useEffect(() => {
    fetchItems();
    fetchBrands();
  }, [fetchItems, fetchBrands]);

  const loadPage = useCallback(async () => {
    if (currentPage === 1) {
      setPageItems([]);
    }
    setPageLoading(true);
    setPageError(null);
    try {
      const { data, count } = await fetchItemsPage({
        page: currentPage,
        limit: itemsPerPage,
        searchQuery: debouncedSearch,
        brand: filters.brand,
        itemName: filters.itemName
      });
      setPageItems(prev => currentPage === 1 ? data : [...prev, ...data]);
      setPageCount(count);

      // Current-stock lookup scoped to just this page's item codes directly from item_tracker_summary_cards
      const codes = data.map(i => i.ItemCode).filter(Boolean);
      const summaryCardMap = await getSummaryCardsByCodes(codes);
      setStockByCode(prev => currentPage === 1 ? summaryCardMap : { ...prev, ...summaryCardMap });
    } catch (err) {
      setPageError(err.message || 'Failed to load items');
    } finally {
      setPageLoading(false);
    }
  }, [currentPage, itemsPerPage, debouncedSearch, filters.brand, filters.itemName, fetchItemsPage, getSummaryCardsByCodes]);

  useEffect(() => {
    loadPage();
  }, [loadPage]);

  const getCurrentStock = (item) => {
    return Number((item.stock || item.StockQty || 0).toFixed(1));
  };

  const handleClearFilters = () => {
    setFilters({
      searchQuery: '',
      brand: '',
      itemName: ''
    });
    setDebouncedSearch(''); // clear is an explicit action — don't wait out the debounce
    setCurrentPage(1);
    toast.success('Filters cleared');
  };

  // Mirrors fetchItemsPage's server-side predicate (brand/itemName: exact
  // match, searchQuery: case-insensitive substring across code/name/brand) so
  // an export always matches exactly what's currently on screen. Empty filters
  // (e.g. "All Brands") fall through and export everything.
  const filterItemsForExport = (allItems) => {
    const { searchQuery, brand, itemName } = filters;
    const q = searchQuery.trim().toLowerCase();
    return allItems.filter(item => {
      if (brand && (item.BrandName || '') !== brand) return false;
      if (itemName && (item.ItemName || '') !== itemName) return false;
      if (q) {
        if (!matchesSearchQuery(item, q, ['ItemCode', 'ItemName', 'BrandName'])) return false;
      }
      return true;
    });
  };

  const hasActiveFilters = !!(filters.brand || filters.itemName || filters.searchQuery.trim());

  const exportFilenameSuffix = () => {
    if (selectedCodes.size > 0) return `_Selected_${selectedCodes.size}_items`;
    if (filters.brand) return `_${filters.brand.replace(/\s+/g, '_')}`;
    if (filters.itemName) return `_${filters.itemName.replace(/\s+/g, '_')}`;
    if (hasActiveFilters) return '_Filtered';
    return '';
  };

  // Shared by Excel/PDF export — full catalog + stock-movement sweep (cached
  // by the store), then narrowed to whatever's currently selected or filtered on screen.
  const buildExportRows = async () => {
    await fetchItems();
    const allItems = useDataStore.getState().items;
    let targetItems;
    if (selectedCodes.size > 0) {
      targetItems = allItems.filter(item => selectedCodes.has(item.ItemCode));
    } else {
      targetItems = filterItemsForExport(allItems);
    }

    // Sort Apartment clamps, U-bolts, and Split clamps in ascending size order within their sequences
    targetItems = sortExportItems(targetItems);

    const codes = targetItems.map(i => i.ItemCode).filter(Boolean);
    const summaryCardMap = await getSummaryCardsByCodes(codes);

    const rows = targetItems.map(item => {
      const code = (item.ItemCode || item.code || '').toString().trim().toLowerCase();
      const card = summaryCardMap[code];
      const opening = card?.opening_qty !== undefined && card?.opening_qty !== null
        ? Number(card.opening_qty)
        : Number(item.opening_qty ?? item.stock ?? item.StockQty ?? 0);
      const currentStock = card?.current_qty !== undefined && card?.current_qty !== null
        ? Number(card.current_qty)
        : opening;
      return [
        item.ItemCode || '',
        item.ItemName || '',
        item.BrandName || '',
        item.UOM || item.uom || '',
        Number(item.MRP || item.price || 0),
        Number(opening.toFixed(1)),
        currentStock
      ];
    });

    return rows;
  };

  const exportHeaders = ["Item Code", "Item Name", "Brand", "UOM", "Unit Price / MRP", "Opening Stock", "Current Stock"];

  const handleExportExcel = async () => {
    setIsExporting(true);
    try {
      const rows = await buildExportRows();
      if (rows.length === 0) {
        toast.error(selectedCodes.size > 0 ? 'No selected items found' : 'No items match the current filters');
        return;
      }
      exportToExcel(rows, exportHeaders, `Item_Details${exportFilenameSuffix()}`);
      toast.success(`Exported ${rows.length} ${selectedCodes.size > 0 ? 'selected ' : (hasActiveFilters ? 'filtered ' : '')}items to Excel!`);
    } catch (err) {
      toast.error('Failed to export items');
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportPdf = async () => {
    setIsExportingPdf(true);
    try {
      const rows = await buildExportRows();
      if (rows.length === 0) {
        toast.error(selectedCodes.size > 0 ? 'No selected items found' : 'No items match the current filters');
        return;
      }
      const pdfTitle = selectedCodes.size > 0 ? 'Item Details (Selected Items)' : (hasActiveFilters ? 'Item Details (Filtered)' : 'Item Details');
      exportToPDF(rows, exportHeaders, pdfTitle, `Item_Details${exportFilenameSuffix()}`);
      toast.success(`Exported ${rows.length} ${selectedCodes.size > 0 ? 'selected ' : (hasActiveFilters ? 'filtered ' : '')}items to PDF!`);
    } catch (err) {
      toast.error('Failed to export items');
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handleExportTotoExcel = async () => {
    setIsExportingToto(true);
    try {
      await fetchItems();
      await useDataStore.getState().fetchInventorySummary();
      const allItems = useDataStore.getState().items;
      const summaryList = useDataStore.getState().inventorySummary;
      const totoItems = allItems.filter(item => (item.BrandName || '').toString().trim().toUpperCase() === 'TOTO');

      if (totoItems.length === 0) {
        toast.error('No TOTO items found');
        return;
      }

      const summaryMap = {};
      summaryList.forEach(s => {
        const code = s.item_code?.toString().trim().toLowerCase();
        if (code) summaryMap[code] = Number(s.closing_qty || 0);
      });

      // Qty ships blank — meant to be filled in during a physical count, not
      // a computed stock figure like the other export.
      const exportData = totoItems.map(item => {
        const currentStock = Number((item.stock || item.StockQty || 0).toFixed(1));
        return [item.ItemCode || '', currentStock, ''];
      });
      const exportHeaders = ["Item Code", "Current Quantity", "Qty"];
      exportToExcel(exportData, exportHeaders, 'TOTO_Items');
      toast.success(`Exported ${exportData.length} TOTO items to Excel!`);
    } catch (err) {
      toast.error('Failed to export TOTO items');
    } finally {
      setIsExportingToto(false);
    }
  };

  const handleAddProduct = async (e) => {
    e.preventDefault();
    if (!newItemData.ItemCode || !newItemData.ItemName || !newItemData.BrandName) {
      toast.error('Item Code, Item Name and Brand are required');
      return;
    }
    
    setIsSubmitting(true);
    if (showBrandInput) {
      setIsAddingBrand(true);
      await addBrand(newItemData.BrandName);
      setIsAddingBrand(false);
    }
    
    const payload = { ...newItemData };
    if (newRemarkTextAdd.trim()) {
       payload.Remarks = [
         ...payload.Remarks,
         { text: newRemarkTextAdd.trim(), date: new Date().toISOString() }
       ];
    }
    
    const res = await addNewItem(payload);
    setIsSubmitting(false);
    
    if (res.success) {
      toast.success('Product added successfully!');
      setIsAddModalOpen(false);
      setNewItemData({ ItemCode: '', ItemName: '', BrandName: '', MRP: '', StockQty: '', UOM: '', ImageURL: '', Remarks: [] });
      setNewRemarkTextAdd('');
      loadPage();
    } else {
      toast.error(res.error || 'Failed to add product');
    }
  };

  const handleEditClick = (item) => {
    const itemCodeKey = (item.ItemCode || item.code || '').toString().trim().toLowerCase();
    const card = stockByCode[itemCodeKey];
    const openingStockQty = card?.opening_qty !== undefined && card?.opening_qty !== null
      ? Number(card.opening_qty)
      : Number(item.opening_qty ?? item.OpeningQty ?? item.stock ?? item.StockQty ?? 0);
    const currentStockQty = card?.current_qty !== undefined && card?.current_qty !== null
      ? Number(card.current_qty)
      : openingStockQty;

    setEditFormData({
      id: item.ItmID || item.id,
      ItemCode: item.ItemCode || '',
      ItemName: item.ItemName || '',
      BrandName: item.BrandName || '',
      MRP: item.MRP || '',
      StockQty: openingStockQty,
      UOM: item.UOM || item.uom || '',
      ImageURL: item.Thumbnail || item.product_image_url || '',
      Remarks: item.Remarks || []
    });
    setEditCurrentStock(currentStockQty);
    setOriginalOpeningStock(openingStockQty);
    setIsResetStockMovement(false);
    setResetReason('');
    setNewRemarkText('');
    setIsEditModalOpen(true);
  };

  const handleResetMovementToggle = (checked) => {
    setIsResetStockMovement(checked);
    const itemCodeKey = (editFormData.ItemCode || '').toString().trim().toLowerCase();
    const card = stockByCode[itemCodeKey];
    const opening = Number(editFormData.StockQty || 0);
    if (checked) {
      setEditCurrentStock(opening);
    } else {
      const origCurrent = card?.current_qty !== undefined && card?.current_qty !== null
        ? Number(card.current_qty)
        : opening;
      const diff = opening - originalOpeningStock;
      setEditCurrentStock(Number((origCurrent + diff).toFixed(1)));
    }
  };

  const handleUpdateProduct = async (e) => {
    e.preventDefault();
    if (!editFormData.ItemCode || !editFormData.ItemName || !editFormData.BrandName) {
      toast.error('Item Code, Item Name and Brand are required');
      return;
    }

    if (isAdmin && isResetStockMovement) {
      if (!resetReason.trim()) {
        toast.error('Reset reason is mandatory when resetting stock movement.');
        return;
      }
    }
    
    setIsSubmitting(true);
    if (showBrandInput) {
      setIsAddingBrand(true);
      await addBrand(editFormData.BrandName);
      setIsAddingBrand(false);
    }
    
    const payload = { ...editFormData };
    if (newRemarkText.trim()) {
      payload.Remarks = [
        ...payload.Remarks,
        { text: newRemarkText.trim(), date: new Date().toISOString() }
      ];
    }

    if (isAdmin && isResetStockMovement) {
      const nowIso = new Date().toISOString();
      payload.reset_at = nowIso;

      if (recordInventoryReset) {
        await recordInventoryReset({
          item_code: editFormData.ItemCode,
          reset_date: nowIso,
          old_opening_qty: originalOpeningStock,
          new_opening_qty: Number(editFormData.StockQty || 0),
          reset_reason: resetReason.trim()
        });
      }
    }
    
    const res = await updateItem(editFormData.id, payload);
    setIsSubmitting(false);
    
    if (res.success) {
      toast.success(isResetStockMovement ? 'Product and stock movements reset successfully!' : 'Product updated successfully!');
      setIsEditModalOpen(false);
      setIsResetStockMovement(false);
      setResetReason('');
      loadPage();
    } else {
      toast.error(res.error || 'Failed to update product');
    }
  };

  // Unique lists for Filters Dropdowns

  const brandsList = useMemo(() => {
    return Array.from(new Set([
      ...(brands || []).map(b => b.name),
      ...items.map(i => i.BrandName || i.brand)
    ])).filter(Boolean).sort();
  }, [items, brands]);

  const itemNamesList = useMemo(() => {
    return Array.from(new Set(items.map(i => i.ItemName || i.name))).filter(Boolean).sort();
  }, [items]);

  // Filtering (search/brand/item name) is applied server-side in fetchItemsPage;
  // pageItems is already just the current page's rows.
  const totalPages = Math.ceil(pageCount / itemsPerPage) || 1;
  const paginatedItems = pageItems;

  const isAllPageSelected = paginatedItems.length > 0 && paginatedItems.every(i => i.ItemCode && selectedCodes.has(i.ItemCode));
  const isSomePageSelected = paginatedItems.some(i => i.ItemCode && selectedCodes.has(i.ItemCode));

  const handleToggleSelectAllPage = () => {
    const pageCodes = paginatedItems.map(i => i.ItemCode).filter(Boolean);
    setSelectedCodes(prev => {
      const next = new Set(prev);
      if (isAllPageSelected) {
        pageCodes.forEach(c => next.delete(c));
      } else {
        pageCodes.forEach(c => next.add(c));
      }
      return next;
    });
  };

  const selectAllCheckbox = (
    <div className="flex items-center justify-center" onClick={(e) => e.stopPropagation()}>
      <input
        type="checkbox"
        checked={isAllPageSelected}
        ref={(el) => {
          if (el) el.indeterminate = !isAllPageSelected && isSomePageSelected;
        }}
        onChange={handleToggleSelectAllPage}
        className="w-4 h-4 text-sky-600 rounded border-slate-300 focus:ring-sky-500 cursor-pointer"
        title={isAllPageSelected ? "Deselect all on this page" : "Select all on this page"}
      />
    </div>
  );

  const [previewImageItem, setPreviewImageItem] = useState(null);
  const [activeViewTab, setActiveViewTab] = useState('table'); // 'table' | 'catalog'

  const tableHeaders = [
    selectAllCheckbox,
    "S.No", "Image", "Item Code", "Item Name", "Brand", "UOM", "Unit Price / MRP", "Opening Stock", "Current Stock",
    ...(showActionsCol ? ["Actions"] : [])
  ];

  const renderRow = ( item, idx) => {
    const globalIdx = (currentPage - 1) * itemsPerPage + idx + 1;
    const priceVal = Number(item.MRP || item.price || 0);
    const itemCodeKey = (item.ItemCode || item.code || '').toString().trim().toLowerCase();
    const card = stockByCode[itemCodeKey];
    const openingStockQty = card?.opening_qty !== undefined && card?.opening_qty !== null
      ? Number(card.opening_qty)
      : Number((item.opening_qty ?? item.stock ?? item.StockQty ?? 0).toFixed(1));
    const currentStockQty = card?.current_qty !== undefined && card?.current_qty !== null
      ? Number(card.current_qty)
      : openingStockQty;

    return (
      <tr key={item.ItmID || item.code} className="hover:bg-sky-50/25 transition-colors border-b border-gray-100">
        <td className="px-3 py-3 text-center whitespace-nowrap">
          <input
            type="checkbox"
            checked={!!(item.ItemCode && selectedCodes.has(item.ItemCode))}
            onChange={() => toggleSelectItem(item.ItemCode)}
            className="w-4 h-4 text-sky-600 rounded border-slate-300 focus:ring-sky-500 cursor-pointer"
            title={selectedCodes.has(item.ItemCode) ? "Unselect item" : "Select item"}
          />
        </td>
        <td className="px-4 py-3 text-center text-[14px] font-bold text-slate-700 whitespace-nowrap">{globalIdx}</td>
        <td className="px-4 py-3 text-center">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setPreviewImageItem(item);
            }}
            className="mx-auto block cursor-pointer group"
            title="Click to preview image"
          >
            {item.Thumbnail ? (
              <img src={item.Thumbnail} alt={item.ItemName} className="w-11 h-11 rounded-lg object-cover border border-slate-300 bg-slate-50 shadow-sm group-hover:ring-2 group-hover:ring-sky-400 transition" />
            ) : (
              <div className="w-11 h-11 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-center text-slate-500 shadow-sm group-hover:bg-sky-50 group-hover:text-sky-600 group-hover:border-sky-200 transition">
                <ImageIcon size={16} />
              </div>
            )}
          </button>
        </td>
        <td className="px-4 py-3 text-center text-[15px] text-slate-900 font-black whitespace-nowrap">{item.ItemCode}</td>
        <td className="px-4 py-3 text-justify text-[14px] font-bold text-slate-900 whitespace-normal uppercase min-w-[350px]">{item.ItemName}</td>
        <td className="px-4 py-3 text-center text-[14px] font-bold text-slate-800 whitespace-nowrap">{item.BrandName}</td>
        <td className="px-4 py-3 text-center text-[14px] font-bold text-slate-800 whitespace-nowrap">{item.UOM || item.uom || ''}</td>
        <td className="px-4 py-3 text-center text-[16px] text-emerald-700 font-black whitespace-nowrap">₹{priceVal.toLocaleString('en-IN')}</td>
        <td className="px-4 py-3 text-center text-[18px] text-sky-700 font-black whitespace-nowrap">{openingStockQty}</td>
        <td className="px-4 py-3 text-center text-[18px] text-indigo-700 font-black whitespace-nowrap">{currentStockQty}</td>
        {showActionsCol && (
          <td className="px-4 py-3 text-center whitespace-nowrap min-w-[200px] w-[200px]">
            <div className="flex items-center justify-center gap-2">
              {canEditMaster && (
                <button
                  onClick={() => handleEditClick(item)}
                  className="p-1.5 bg-slate-50 text-sky-600 hover:bg-sky-100 hover:text-sky-700 rounded-lg transition-colors border border-slate-200 shadow-sm cursor-pointer"
                  title="Edit Product"
                >
                  <Edit size={14} />
                </button>
              )}
              {isAdmin && (
                <>
                  <button
                    onClick={() => handleOpenResetHistory(item)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-amber-50 text-amber-800 hover:bg-amber-100 hover:text-amber-900 border border-amber-200 rounded-lg transition-all shadow-2xs text-xs font-bold whitespace-nowrap active:scale-95 cursor-pointer"
                    title="View Reset History"
                  >
                    <History size={13} className="text-amber-600" />
                    <span>View Reset History</span>
                  </button>
                  <button
                    onClick={() => handleOpenDeleteConfirm(item)}
                    className="p-1.5 bg-rose-50 text-rose-600 hover:bg-rose-100 hover:text-rose-700 rounded-lg transition-colors border border-rose-200 shadow-sm cursor-pointer"
                    title="Delete Product"
                  >
                    <Trash2 size={14} />
                  </button>
                </>
              )}
            </div>
          </td>
        )}
      </tr>
    );
  };

  const renderCard = (item, idx) => {
    const globalIdx = (currentPage - 1) * itemsPerPage + idx + 1;
    const priceVal = Number(item.MRP || item.price || 0);
    const itemCodeKey = (item.ItemCode || item.code || '').toString().trim().toLowerCase();
    const card = stockByCode[itemCodeKey];
    const openingStockQty = card?.opening_qty !== undefined && card?.opening_qty !== null
      ? Number(card.opening_qty)
      : Number((item.opening_qty ?? item.StockQty ?? 0).toFixed(1));
    const currentStockQty = card?.current_qty !== undefined && card?.current_qty !== null
      ? Number(card.current_qty)
      : openingStockQty;

    return (
      <div key={item.ItmID || item.code} className="bg-white rounded-xl border border-sky-50 shadow-sm p-4 space-y-3 transition-all hover:shadow-md hover:border-sky-100">
        <div className="flex justify-between items-start pb-3 border-b border-slate-50 gap-3">
          <div className="flex items-start gap-3 flex-1 min-w-0">
            <input
              type="checkbox"
              checked={!!(item.ItemCode && selectedCodes.has(item.ItemCode))}
              onChange={() => toggleSelectItem(item.ItemCode)}
              className="w-4 h-4 mt-1 text-sky-600 rounded border-slate-300 focus:ring-sky-500 cursor-pointer flex-shrink-0"
              title={selectedCodes.has(item.ItemCode) ? "Unselect item" : "Select item"}
            />
            <span className="w-6 h-6 mt-0.5 rounded-full bg-slate-50 border border-slate-200 flex items-center justify-center text-xs font-black text-slate-500 flex-shrink-0">
              {globalIdx}
            </span>
            <span className="text-sm font-bold text-gray-900 uppercase break-words whitespace-normal leading-tight">{item.ItemName}</span>
          </div>
          <span className="bg-sky-50 text-sky-700 border border-sky-100 px-2 py-1 rounded text-[10px] font-black uppercase flex-shrink-0 mt-0.5">
            {item.ItemCode}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-3 text-sm bg-slate-50 rounded-lg p-3 border border-slate-100/50">

          <div>
            <span className="text-gray-400 block uppercase text-[10px] tracking-tight mb-0.5">Brand</span>
            <span className="text-gray-800 font-semibold break-words whitespace-normal block leading-tight">{item.BrandName}</span>
          </div>
          <div>
            <span className="text-gray-400 block uppercase text-[10px] tracking-tight mb-0.5">UOM</span>
            <span className="text-gray-800 font-semibold break-words whitespace-normal block leading-tight">{item.UOM || item.uom || ''}</span>
          </div>
          <div>
            <span className="text-gray-400 block uppercase text-[10px] tracking-tight mb-0.5">Opening Stock</span>
            <span className="text-sky-600 font-bold text-base">{openingStockQty}</span>
          </div>
          <div>
            <span className="text-gray-400 block uppercase text-[10px] tracking-tight mb-0.5">Current Stock</span>
            <span className="text-indigo-600 font-bold text-base">{currentStockQty}</span>
          </div>
          <div className="col-span-2 pt-2 border-t border-slate-200/30 flex justify-between items-center mt-1">
            <span className="text-gray-400 block uppercase text-[10px] tracking-tight">Unit Price / MRP</span>
            <span className="text-emerald-600 font-bold text-base">₹{priceVal.toLocaleString('en-IN')}</span>
          </div>
{showActionsCol && (
            <div className="col-span-2 pt-2 border-t border-slate-100 flex justify-end items-center gap-2 mt-1">
              {canEditMaster && (
                <button
                  onClick={() => handleEditClick(item)}
                  className="px-2.5 py-1 bg-slate-100 text-sky-700 hover:bg-sky-200 rounded-lg text-xs font-bold border border-slate-200 flex items-center gap-1 cursor-pointer"
                >
                  <Edit size={12} /> Edit
                </button>
              )}
              {isAdmin && (
                <>
                  <button
                    onClick={() => handleOpenResetHistory(item)}
                    className="px-2.5 py-1 bg-amber-50 text-amber-800 hover:bg-amber-100 rounded-lg text-xs font-bold border border-amber-200 flex items-center gap-1 cursor-pointer"
                  >
                    <History size={12} className="text-amber-600" /> View Reset History
                  </button>
                  <button
                    onClick={() => handleOpenDeleteConfirm(item)}
                    className="px-2.5 py-1 bg-rose-50 text-rose-600 hover:bg-rose-100 rounded-lg text-xs font-bold border border-rose-200 flex items-center gap-1 cursor-pointer"
                    title="Delete Product"
                  >
                    <Trash2 size={12} /> Delete
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    );
  };

  // Loading skeleton rendering
  const renderSkeletons = () => {
    return (
      <div className="space-y-4 p-6">
        <div className="flex gap-4 items-center">
          <div className="h-10 bg-slate-100 rounded w-1/3 animate-pulse"></div>
          <div className="h-10 bg-slate-100 rounded w-1/4 animate-pulse"></div>
          <div className="h-10 bg-slate-100 rounded w-1/4 animate-pulse"></div>
        </div>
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
    <div className="space-y-3 flex flex-col h-full min-h-0">
      
      {/* Unified Single-Row Toolbar */}
      <div className="shrink-0 bg-white rounded-2xl border border-slate-200/80 shadow-sm p-2.5 flex flex-col xl:flex-row xl:flex-nowrap items-stretch xl:items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 flex-1 min-w-[180px]">
          <div className="flex-1 relative min-w-[140px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
            <input
              type="text"
              placeholder="Search items..."
              value={filters.searchQuery}
              onChange={(e) => setFilters({ ...filters, searchQuery: e.target.value })}
              className="w-full bg-slate-50/70 border border-slate-200 rounded-xl pl-8 pr-3 py-1.5 focus:bg-white focus:outline-none focus:ring-4 focus:ring-sky-500/10 focus:border-sky-500 text-xs sm:text-sm h-[36px] transition-all outline-none"
            />
          </div>

          {canEditMaster && (
            <>
              <button
                onClick={() => setIsAddModalOpen(true)}
                className="xl:hidden flex items-center justify-center bg-sky-600 hover:bg-sky-700 text-white rounded-xl h-[36px] w-[36px] flex-shrink-0 shadow-sm transition active:scale-95"
                title="Add Product"
              >
                <Plus size={16} />
              </button>
              <button
                type="button"
                onClick={() => navigate('/bulk-price-update')}
                className="xl:hidden flex items-center justify-center bg-indigo-50 text-indigo-700 hover:bg-indigo-100 border border-indigo-200 rounded-xl h-[36px] w-[36px] flex-shrink-0 shadow-sm transition active:scale-95 cursor-pointer"
                title="Bulk Rate Updates"
              >
                <DollarSign size={16} />
              </button>
            </>
          )}

          <button
            onClick={() => setShowMobileFilters(!showMobileFilters)}
            className={`lg:hidden flex items-center justify-center rounded-xl shadow-sm h-[36px] w-[36px] flex-shrink-0 transition-all ${showMobileFilters ? 'bg-sky-50 text-sky-700 border border-sky-200' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'}`}
            title="Toggle Filters"
          >
            <Filter size={15} />
          </button>
          <button
            onClick={() => { fetchItems(true); fetchBrands(); loadPage(); }}
            className="flex items-center justify-center bg-white border border-slate-200 text-slate-600 hover:bg-slate-50 rounded-xl h-[36px] w-[36px] flex-shrink-0 shadow-sm transition active:scale-95"
            title="Reload"
          >
            <RefreshCw size={14} className={pageLoading ? 'animate-spin text-sky-600' : ''} />
          </button>
          <button
            onClick={handleExportTotoExcel}
            disabled={isExportingToto}
            className="flex items-center justify-center bg-violet-50 text-violet-600 hover:bg-violet-100 border border-violet-200 rounded-xl h-[36px] w-[36px] flex-shrink-0 shadow-sm transition active:scale-95 disabled:opacity-50"
            title="Export TOTO Items (Item Code + Qty)"
          >
            <Tag size={14} className={isExportingToto ? 'animate-pulse' : ''} />
          </button>
        </div>

        {/* Dropdowns, Exports & Primary Actions in One Row */}
        <div className="flex flex-wrap xl:flex-nowrap items-center gap-1.5 overflow-visible">
          <div className="flex-1 sm:flex-none sm:w-[150px] min-w-[120px]">
            <SearchableDropdown
              options={brandsList.map(b => ({ value: b, label: b }))}
              value={filters.brand}
              onChange={(val) => { setFilters({ ...filters, brand: val }); setCurrentPage(1); }}
              placeholder="All Brands"
              className="h-[36px]"
              height="h-[36px]"
              rounded="rounded-xl"
            />
          </div>

          <div className="flex-1 sm:flex-none sm:w-[165px] min-w-[130px]">
            <SearchableDropdown
              options={itemNamesList.map(n => ({ value: n, label: n }))}
              value={filters.itemName}
              onChange={(val) => { setFilters({ ...filters, itemName: val }); setCurrentPage(1); }}
              placeholder="All Item Names"
              className="h-[36px]"
              height="h-[36px]"
              rounded="rounded-xl"
            />
          </div>

          <button
            onClick={handleClearFilters}
            className="flex items-center justify-center bg-slate-50 text-slate-500 border border-slate-200 rounded-xl w-[36px] h-[36px] hover:bg-slate-100 hover:text-slate-700 transition-colors shadow-sm flex-shrink-0"
            title="Clear Filters"
          >
            <RotateCcw size={14} />
          </button>

          <div className="hidden xl:block h-6 w-px bg-slate-200 mx-0.5 flex-shrink-0" />

          <button
            onClick={handleExportExcel}
            disabled={isExporting}
            className="flex items-center gap-1.5 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200/80 rounded-xl h-[36px] px-2.5 shadow-sm transition active:scale-95 disabled:opacity-50 font-semibold text-xs whitespace-nowrap cursor-pointer flex-shrink-0"
            title={selectedCodes.size > 0 ? `Export ${selectedCodes.size} Selected Items to Excel` : (hasActiveFilters ? 'Export Filtered Items to Excel' : 'Export All Items to Excel')}
          >
            <FileSpreadsheet size={14} className={isExporting ? 'animate-pulse' : ''} />
            <span>Excel{selectedCodes.size > 0 ? ` (${selectedCodes.size})` : ''}</span>
          </button>

          <button
            onClick={handleExportPdf}
            disabled={isExportingPdf}
            className="flex items-center gap-1.5 bg-rose-50 text-rose-700 hover:bg-rose-100 border border-rose-200/80 rounded-xl h-[36px] px-2.5 shadow-sm transition active:scale-95 disabled:opacity-50 font-semibold text-xs whitespace-nowrap cursor-pointer flex-shrink-0"
            title={selectedCodes.size > 0 ? `Export ${selectedCodes.size} Selected Items to PDF` : (hasActiveFilters ? 'Export Filtered Items to PDF' : 'Export All Items to PDF')}
          >
            <FileText size={14} className={isExportingPdf ? 'animate-pulse' : ''} />
            <span>PDF{selectedCodes.size > 0 ? ` (${selectedCodes.size})` : ''}</span>
          </button>

          {canEditMaster && (
            <>
              <button
                onClick={() => setIsAddModalOpen(true)}
                className="hidden xl:flex items-center justify-center gap-1.5 bg-sky-600 hover:bg-sky-700 text-white rounded-xl px-3 h-[36px] flex-shrink-0 shadow-sm shadow-sky-600/20 transition active:scale-95 font-semibold text-xs whitespace-nowrap"
              >
                <Plus size={15} /> <span>Add Product</span>
              </button>
              <button
                type="button"
                onClick={() => navigate('/bulk-price-update')}
                className="hidden xl:flex items-center justify-center gap-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-xl px-3 h-[36px] flex-shrink-0 shadow-sm transition active:scale-95 font-semibold text-xs whitespace-nowrap cursor-pointer"
                title="Bulk Rate Updates"
              >
                <DollarSign size={14} /> <span>Bulk Rate</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Selection Indicator Bar (only shown when rows are selected) */}
      {selectedCodes.size > 0 && (
        <div className="shrink-0 flex items-center justify-end">
          <div className="flex items-center gap-2.5 bg-sky-50 border border-sky-200 text-sky-800 px-3.5 py-1.5 rounded-xl text-xs font-bold shadow-sm">
            <CheckSquare size={15} className="text-sky-600" />
            <span><strong className="font-black text-sky-900">{selectedCodes.size}</strong> item{selectedCodes.size === 1 ? '' : 's'} selected</span>
            <span className="text-slate-300">|</span>
            <button
              type="button"
              onClick={handleUnselectAll}
              className="text-rose-600 hover:text-rose-800 font-bold hover:underline cursor-pointer flex items-center gap-1 transition-colors"
            >
              <X size={13} />
              <span>Unselect all</span>
            </button>
          </div>
        </div>
      )}

      {/* View Mode Tabs: Item Details Table vs Item Catalog Grid */}
      <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl w-fit text-xs font-bold shrink-0">
        <button
          type="button"
          onClick={() => setActiveViewTab('table')}
          className={`px-4 py-1.5 rounded-lg transition cursor-pointer ${
            activeViewTab === 'table'
              ? 'bg-white text-sky-700 shadow-xs ring-1 ring-slate-200/70'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Item Details ({items.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveViewTab('catalog')}
          className={`px-4 py-1.5 rounded-lg transition cursor-pointer ${
            activeViewTab === 'catalog'
              ? 'bg-white text-sky-700 shadow-xs ring-1 ring-slate-200/70'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Item Catalog ({items.length})
        </button>
      </div>

      {/* Main Content Area using DataTable */}
      <div className="flex-1 min-h-0 bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden flex flex-col relative">
        {activeViewTab === 'catalog' ? (
          <div className="flex-1 overflow-y-auto p-4 bg-slate-50/40">
            {items.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-64 text-slate-400 gap-2">
                <ImageIcon size={36} className="text-slate-300" />
                <p className="text-sm font-semibold text-slate-600">No catalog items found</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3.5">
                {items.map((item) => {
                  const imgSrc = item.Thumbnail || item.ImageURL || item.product_image_url;
                  const priceVal = Number(item.MRP || item.price || 0);
                  return (
                    <div
                      key={item.ItmID || item.ItemCode}
                      className="bg-white rounded-2xl border border-slate-200/80 shadow-xs hover:shadow-md hover:border-sky-200 transition-all overflow-hidden flex flex-col"
                    >
                      <button
                        type="button"
                        onClick={() => setPreviewImageItem(item)}
                        className="h-36 w-full bg-slate-50 border-b border-slate-100 flex items-center justify-center p-3 cursor-pointer group"
                        title="Click to preview image"
                      >
                        {imgSrc ? (
                          <img src={imgSrc} alt={item.ItemName} className="max-h-full max-w-full object-contain group-hover:scale-105 transition-transform" />
                        ) : (
                          <ImageIcon size={32} className="text-slate-300 group-hover:text-sky-500 transition-colors" />
                        )}
                      </button>
                      <div className="p-3.5 flex-1 flex flex-col justify-between space-y-2">
                        <div>
                          <div className="flex items-center justify-between gap-1 mb-1">
                            <span className="px-2 py-0.5 rounded bg-sky-50 text-sky-700 border border-sky-200/70 text-[10px] font-black">
                              {item.ItemCode}
                            </span>
                            <span className="text-[10px] font-bold text-slate-500">{item.BrandName || '-'}</span>
                          </div>
                          <h4 className="text-xs font-bold text-slate-800 line-clamp-2 leading-snug">
                            {item.ItemName}
                          </h4>
                        </div>
                        <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
                          <span className="text-sm font-black text-emerald-700">₹{priceVal.toLocaleString('en-IN')}</span>
                          <span className="text-[10px] font-bold text-slate-500 uppercase">{item.UOM || item.uom || 'PCS'}</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : pageError ? (
          <div className="p-12 text-center space-y-4">
            <p className="text-red-500 font-semibold">{pageError}</p>
            <button
              onClick={() => loadPage()}
              className="bg-sky-600 hover:bg-sky-700 text-white px-4 py-2.5 rounded-xl text-sm font-semibold transition"
            >
              Retry Loading
            </button>
          </div>
        ) : (
          <DataTable
            headers={tableHeaders}
            data={paginatedItems}
            renderRow={renderRow}
            renderCard={renderCard}
            minWidth="1000px"
            currentPage={currentPage}
            totalPages={totalPages}
            itemsPerPage={itemsPerPage}
            onPageChange={setCurrentPage}
            onItemsPerPageChange={(val) => { setItemsPerPage(val); setCurrentPage(1); }}
            totalResults={pageCount}
            itemsPerPageOptions={[50, 100, 200, 500, 1000]}
            hidePagination={true}
            loading={pageLoading}
            onScrollEnd={() => {
              if (currentPage < totalPages && !pageLoading) {
                setCurrentPage(prev => prev + 1);
              }
            }}
          />
        )}
      </div>

      {/* Add Product Modal */}
      {isAddModalOpen && (
        <ModalForm
          isOpen={isAddModalOpen}
          onClose={() => setIsAddModalOpen(false)}
          title="Add New Product"
          onSubmit={handleAddProduct}
          submitText={isSubmitting ? 'Saving...' : 'Save Product'}
          maxWidth="max-w-2xl"
        >
          <div className="space-y-4 pt-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1 uppercase tracking-wider">Item Code *</label>
                <input
                  type="text"
                  required
                  value={newItemData.ItemCode}
                  onChange={(e) => setNewItemData({ ...newItemData, ItemCode: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-4 focus:ring-sky-500/20 focus:border-sky-500 transition-all"
                  placeholder="e.g. ITM-1001"
                />
              </div>
              
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1 uppercase tracking-wider">Item Name *</label>
                <input
                  type="text"
                  required
                  value={newItemData.ItemName}
                  onChange={(e) => setNewItemData({ ...newItemData, ItemName: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-4 focus:ring-sky-500/20 focus:border-sky-500 transition-all"
                  placeholder="e.g. Premium Ceramic Tile"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <div className="flex justify-between items-center mb-1">
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">Brand *</label>
                  <button
                    type="button"
                    onClick={() => {
                      setShowBrandInput(!showBrandInput);
                      if (showBrandInput) setNewItemData(prev => ({ ...prev, BrandName: '' }));
                    }}
                    className="text-[10px] flex items-center gap-0.5 text-sky-600 hover:text-sky-800 font-bold bg-sky-50 px-1.5 py-0.5 rounded transition-colors"
                  >
                    {showBrandInput ? <X size={10} /> : <Plus size={10} />}
                    {showBrandInput ? 'Cancel' : 'Add New'}
                  </button>
                </div>
                {showBrandInput ? (
                  <input
                    type="text"
                    required
                    value={newItemData.BrandName}
                    onChange={(e) => setNewItemData({ ...newItemData, BrandName: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-4 focus:ring-sky-500/20 focus:border-sky-500 transition-all"
                    placeholder="Enter new brand name..."
                    autoFocus
                    disabled={isAddingBrand}
                  />
                ) : (
                  <select
                    value={newItemData.BrandName}
                    onChange={(e) => setNewItemData({ ...newItemData, BrandName: e.target.value })}
                    required
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-4 focus:ring-sky-500/20 focus:border-sky-500 transition-all"
                  >
                    <option value="">Select a brand *</option>
                    {brandsList.map((brand, idx) => (
                      <option key={idx} value={brand}>{brand}</option>
                    ))}
                  </select>
                )}
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1 uppercase tracking-wider">Unit Price / MRP</label>
                <div className="relative">
                  <span className="absolute left-3 top-[11px] text-slate-500 font-bold text-sm">₹</span>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={newItemData.MRP}
                    onChange={(e) => setNewItemData({ ...newItemData, MRP: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-7 pr-3 py-2.5 text-sm focus:outline-none focus:ring-4 focus:ring-sky-500/20 focus:border-sky-500 transition-all"
                    placeholder="0.00"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1 uppercase tracking-wider">Purchase Price</label>
                <div className="relative">
                  <span className="absolute left-3 top-[11px] text-slate-500 font-bold text-sm">₹</span>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={newItemData.PurchasePrice || ''}
                    onChange={(e) => setNewItemData({ ...newItemData, PurchasePrice: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-7 pr-3 py-2.5 text-sm focus:outline-none focus:ring-4 focus:ring-sky-500/20 focus:border-sky-500 transition-all"
                    placeholder="0.00"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1 uppercase tracking-wider">HSN Code</label>
                <input
                  type="text"
                  value={newItemData.HSN || ''}
                  onChange={(e) => setNewItemData({ ...newItemData, HSN: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-4 focus:ring-sky-500/20 focus:border-sky-500 transition-all"
                  placeholder="e.g. 6907"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1 uppercase tracking-wider">Initial Stock</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={newItemData.StockQty || ''}
                  onChange={(e) => setNewItemData({ ...newItemData, StockQty: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-4 focus:ring-sky-500/20 focus:border-sky-500 transition-all"
                  placeholder="0"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1 uppercase tracking-wider">UOM</label>
                <input
                  type="text"
                  value={newItemData.UOM || ''}
                  onChange={(e) => setNewItemData({ ...newItemData, UOM: e.target.value.toUpperCase() })}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-4 focus:ring-sky-500/20 focus:border-sky-500 transition-all"
                placeholder="e.g. PCS, BOX, SQFT"
              />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1 uppercase tracking-wider">Product Image (Optional)</label>
              <div className="flex items-center gap-3">
                <div className="w-20 h-20 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-400 flex-shrink-0 overflow-hidden">
                  {newItemData.ImageURL ? (
                    <img src={newItemData.ImageURL} alt="Preview" className="w-full h-full object-cover" />
                  ) : (
                    <ImageIcon size={24} />
                  )}
                </div>
                <input
                  type="text"
                  value={newItemData.ImageURL}
                  onChange={(e) => setNewItemData({ ...newItemData, ImageURL: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-4 focus:ring-sky-500/20 focus:border-sky-500 transition-all"
                  placeholder="Paste Image URL or Base64 here..."
                />
              </div>
              <p className="text-[10px] text-slate-400 mt-1.5 ml-12">Currently supports image URLs. Storage bucket configuration required for direct file uploads.</p>
            </div>

            <div className="pt-4 border-t border-slate-100">
              <div className="flex items-center justify-between mb-2">
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">Remarks History</label>
                <button
                  type="button"
                  onClick={() => setIsRemarksModalOpen(true)}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-sky-50 text-sky-700 hover:bg-sky-100 border border-sky-200/80 text-[11px] font-bold transition cursor-pointer"
                  title="View All Remarks History"
                >
                  <Eye size={13} />
                  <span>View</span>
                </button>
              </div>
              
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 h-32 overflow-y-auto mb-3 space-y-2">
                {(!newItemData.Remarks || newItemData.Remarks.length === 0) ? (
                  <p className="text-xs text-slate-400 text-center py-4">No remarks yet</p>
                ) : (
                  newItemData.Remarks.map((rmk, idx) => (
                    <div key={idx} className="bg-white p-2 rounded border border-slate-200 text-xs shadow-sm">
                      <div className="flex justify-between items-center mb-1">
                        <span className="font-bold text-slate-600">{new Date(rmk.date).toLocaleDateString()} {new Date(rmk.date).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}</span>
                      </div>
                      <p className="text-slate-800 whitespace-pre-wrap leading-relaxed">{rmk.text}</p>
                    </div>
                  ))
                )}
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={newRemarkTextAdd}
                  onChange={(e) => setNewRemarkTextAdd(e.target.value)}
                  className="flex-1 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-4 focus:ring-sky-500/20 focus:border-sky-500 transition-all"
                  placeholder="Type a remark..."
                  onKeyDown={(e) => {
                     if (e.key === 'Enter') {
                       e.preventDefault();
                       if (newRemarkTextAdd.trim()) {
                         setNewItemData(prev => ({
                           ...prev,
                           Remarks: [...(prev.Remarks || []), { text: newRemarkTextAdd.trim(), date: new Date().toISOString() }]
                         }));
                         setNewRemarkTextAdd('');
                       }
                     }
                  }}
                />
                <button
                  type="button"
                  onClick={() => {
                     if (newRemarkTextAdd.trim()) {
                       setNewItemData(prev => ({
                         ...prev,
                         Remarks: [...(prev.Remarks || []), { text: newRemarkTextAdd.trim(), date: new Date().toISOString() }]
                       }));
                       setNewRemarkTextAdd('');
                     }
                  }}
                  className="bg-sky-100 text-sky-700 hover:bg-sky-200 px-4 py-2 rounded-xl font-bold text-xs transition"
                >
                  Add
                </button>
              </div>
            </div>

          </div>
        </ModalForm>
      )}

      {isRemarksModalOpen && createPortal(
        <div
          className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs z-[10050] flex items-center justify-center p-4"
          onClick={() => setIsRemarksModalOpen(false)}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Eye size={16} className="text-sky-600" />
                <h3 className="text-sm font-black text-slate-900 uppercase tracking-wider">
                  Remarks History ({(editFormData.Remarks || []).length})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsRemarksModalOpen(false)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-white border border-transparent hover:border-slate-200 transition cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>
            <div className="p-4 max-h-[60vh] overflow-y-auto space-y-2.5 bg-slate-50/50">
              {(!editFormData.Remarks || editFormData.Remarks.length === 0) ? (
                <p className="text-xs text-slate-400 text-center py-8 font-medium">No remarks yet</p>
              ) : (
                editFormData.Remarks.map((rmk, idx) => (
                  <div key={idx} className="bg-white p-3 rounded-xl border border-slate-200/80 shadow-2xs text-xs">
                    <div className="flex items-center justify-between mb-1">
                      <span className="font-bold text-slate-600">
                        {new Date(rmk.date).toLocaleDateString()} {new Date(rmk.date).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                      <span className="text-[10px] font-bold text-slate-400">#{idx + 1}</span>
                    </div>
                    <p className="text-slate-800 whitespace-pre-wrap leading-relaxed">{rmk.text}</p>
                  </div>
                ))
              )}
            </div>
            <div className="px-5 py-3 bg-white border-t border-slate-200 flex justify-end">
              <button
                type="button"
                onClick={() => setIsRemarksModalOpen(false)}
                className="px-4 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Edit Product Modal */}
      {isEditModalOpen && (
        <ModalForm
          isOpen={isEditModalOpen}
          onClose={() => {
            setIsEditModalOpen(false);
            setIsResetStockMovement(false);
            setResetReason('');
          }}
          title="Edit Product"
          onSubmit={handleUpdateProduct}
          submitText={isSubmitting ? 'Updating...' : 'Update Product'}
          maxWidth="max-w-2xl"
        >
          <div className="space-y-4 pt-2">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1 uppercase tracking-wider">Item Code *</label>
              <input
                type="text"
                required
                value={editFormData.ItemCode}
                onChange={(e) => setEditFormData({ ...editFormData, ItemCode: e.target.value })}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-4 focus:ring-sky-500/20 focus:border-sky-500 transition-all"
                placeholder="e.g. ITM-1001"
              />
            </div>
            
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1 uppercase tracking-wider">Item Name *</label>
              <input
                type="text"
                required
                value={editFormData.ItemName}
                onChange={(e) => setEditFormData({ ...editFormData, ItemName: e.target.value })}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-4 focus:ring-sky-500/20 focus:border-sky-500 transition-all"
                placeholder="e.g. Premium Ceramic Tile"
              />
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div>
                <div className="flex justify-between items-center mb-1">
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">Brand *</label>
                  <button
                    type="button"
                    onClick={() => {
                      setShowBrandInput(!showBrandInput);
                      if (showBrandInput) setEditFormData(prev => ({ ...prev, BrandName: '' }));
                    }}
                    className="text-[10px] flex items-center gap-0.5 text-sky-600 hover:text-sky-800 font-bold bg-sky-50 px-1.5 py-0.5 rounded transition-colors"
                  >
                    {showBrandInput ? <X size={10} /> : <Plus size={10} />}
                    {showBrandInput ? 'Cancel' : 'Add New'}
                  </button>
                </div>
                {showBrandInput ? (
                  <input
                    type="text"
                    required
                    value={editFormData.BrandName}
                    onChange={(e) => setEditFormData({ ...editFormData, BrandName: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-4 focus:ring-sky-500/20 focus:border-sky-500 transition-all"
                    placeholder="Enter new brand name..."
                    autoFocus
                    disabled={isAddingBrand}
                  />
                ) : (
                  <select
                    value={editFormData.BrandName}
                    onChange={(e) => setEditFormData({ ...editFormData, BrandName: e.target.value })}
                    required
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-4 focus:ring-sky-500/20 focus:border-sky-500 transition-all"
                  >
                    <option value="">Select a brand *</option>
                    {brandsList.map((brand, idx) => (
                      <option key={idx} value={brand}>{brand}</option>
                    ))}
                  </select>
                )}
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1 uppercase tracking-wider">Unit Price</label>
                <div className="relative">
                  <span className="absolute left-3 top-[11px] text-slate-500 font-bold text-sm">₹</span>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={editFormData.MRP}
                    onChange={(e) => setEditFormData({ ...editFormData, MRP: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-7 pr-3 py-2.5 text-sm focus:outline-none focus:ring-4 focus:ring-sky-500/20 focus:border-sky-500 transition-all"
                    placeholder="0.00"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1 uppercase tracking-wider">Opening Stock</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={editFormData.StockQty || ''}
                  onChange={(e) => {
                    const newVal = e.target.value;
                    setEditFormData({ ...editFormData, StockQty: newVal });
                    const itemCodeKey = (editFormData.ItemCode || '').toString().trim().toLowerCase();
                    const card = stockByCode[itemCodeKey];
                    if (isResetStockMovement) {
                      setEditCurrentStock(Number(newVal || 0));
                    } else {
                      const baseCurrent = card?.current_qty !== undefined && card?.current_qty !== null
                        ? Number(card.current_qty)
                        : originalOpeningStock;
                      const diff = Number(newVal || 0) - originalOpeningStock;
                      setEditCurrentStock(Number((baseCurrent + diff).toFixed(1)));
                    }
                  }}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-4 focus:ring-sky-500/20 focus:border-sky-500 transition-all"
                  placeholder="0"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1 uppercase tracking-wider">Current Stock</label>
                <input
                  type="text"
                  disabled
                  readOnly
                  value={editCurrentStock}
                  className="w-full bg-indigo-50 border border-indigo-100 rounded-xl px-3 py-2.5 text-sm font-black text-indigo-700 cursor-not-allowed"
                />
              </div>
            </div>
            <p className="text-[10px] text-slate-400 -mt-2">Current Stock is auto-calculated from opening stock and stock movements. Not directly editable.</p>

            {isAdmin && (
              <div className="p-3.5 bg-amber-50/70 border border-amber-200/80 rounded-xl space-y-3 transition-all">
                <label className="flex items-center gap-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={isResetStockMovement}
                    onChange={(e) => handleResetMovementToggle(e.target.checked)}
                    className="w-4 h-4 rounded border-amber-300 text-amber-600 focus:ring-amber-500 cursor-pointer"
                  />
                  <div>
                    <span className="text-xs font-bold text-amber-900 block">
                      Reset Stock Movements as of Today (Admin Only)
                    </span>
                    <span className="text-[11px] text-amber-700 font-medium block">
                      Disregards all past stock movements prior to today. Opening stock will become the new current stock baseline.
                    </span>
                  </div>
                </label>

                {isResetStockMovement && (
                  <div className="pt-1.5 space-y-1.5 animate-in fade-in slide-in-from-top-1 duration-150">
                    <label className="block text-xs font-extrabold text-amber-900 uppercase tracking-wider">
                      Reset Reason <span className="text-red-500 font-black">*</span>
                    </label>
                    <textarea
                      required
                      rows={2}
                      value={resetReason}
                      onChange={(e) => setResetReason(e.target.value)}
                      placeholder="e.g. Physical stock audit reconciliation, opening count correction..."
                      className="w-full bg-white border border-amber-300 rounded-xl p-2.5 text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500 focus:border-amber-500 transition-all resize-none font-medium"
                    />
                    <p className="text-[10px] text-amber-800 font-semibold">
                      This explanation will be logged into the permanent reset history log.
                    </p>
                  </div>
                )}
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1 uppercase tracking-wider">UOM</label>
              <input
                type="text"
                value={editFormData.UOM || ''}
                onChange={(e) => setEditFormData({ ...editFormData, UOM: e.target.value.toUpperCase() })}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-4 focus:ring-sky-500/20 focus:border-sky-500 transition-all"
                placeholder="e.g. PCS, BOX, SQFT"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1 uppercase tracking-wider">Product Image (Optional)</label>
              <div className="flex items-center gap-3">
                <div className="w-20 h-20 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-400 flex-shrink-0 overflow-hidden">
                  {editFormData.ImageURL ? (
                    <img src={editFormData.ImageURL} alt="Preview" className="w-full h-full object-cover" />
                  ) : (
                    <ImageIcon size={24} />
                  )}
                </div>
                <input
                  type="text"
                  value={editFormData.ImageURL}
                  onChange={(e) => setEditFormData({ ...editFormData, ImageURL: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-4 focus:ring-sky-500/20 focus:border-sky-500 transition-all"
                  placeholder="Paste Image URL or Base64 here..."
                />
              </div>
            </div>

            <div className="pt-4 border-t border-slate-100">
              <div className="flex items-center justify-between mb-2">
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">Remarks History</label>
                <button
                  type="button"
                  onClick={() => setIsRemarksModalOpen(true)}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-sky-50 text-sky-700 hover:bg-sky-100 border border-sky-200/80 text-[11px] font-bold transition cursor-pointer"
                  title="View All Remarks History"
                >
                  <Eye size={13} />
                  <span>View</span>
                </button>
              </div>
              
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 h-32 overflow-y-auto mb-3 space-y-2">
                {(!editFormData.Remarks || editFormData.Remarks.length === 0) ? (
                  <p className="text-xs text-slate-400 text-center py-4">No remarks yet</p>
                ) : (
                  editFormData.Remarks.map((rmk, idx) => (
                    <div key={idx} className="bg-white p-2.5 rounded-lg border border-slate-200 text-xs shadow-sm">
                      <div className="flex justify-between items-center mb-1">
                        <span className="font-bold text-slate-600">{new Date(rmk.date).toLocaleDateString()} {new Date(rmk.date).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}</span>
                        <div className="flex items-center gap-1">
                          {editingRemarkIdx === idx ? (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  if (!editingRemarkText.trim()) return;
                                  setEditFormData(prev => ({
                                    ...prev,
                                    Remarks: (prev.Remarks || []).map((item, i) =>
                                      i === idx ? { ...item, text: editingRemarkText.trim() } : item
                                    )
                                  }));
                                  setEditingRemarkIdx(null);
                                  setEditingRemarkText('');
                                }}
                                className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200 font-bold text-[11px] cursor-pointer"
                              >
                                Save
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingRemarkIdx(null);
                                  setEditingRemarkText('');
                                }}
                                className="p-1 rounded bg-slate-100 text-slate-500 hover:bg-slate-200 cursor-pointer"
                                title="Cancel"
                              >
                                <X size={12} />
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingRemarkIdx(idx);
                                  setEditingRemarkText(rmk.text || '');
                                }}
                                className="p-1 rounded bg-sky-50 text-sky-600 hover:bg-sky-100 border border-sky-200/70 transition cursor-pointer"
                                title="Edit Remark"
                              >
                                <Edit size={12} />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditFormData(prev => ({
                                    ...prev,
                                    Remarks: (prev.Remarks || []).filter((_, i) => i !== idx)
                                  }));
                                  if (editingRemarkIdx === idx) {
                                    setEditingRemarkIdx(null);
                                    setEditingRemarkText('');
                                  }
                                }}
                                className="p-1 rounded bg-rose-50 text-rose-600 hover:bg-rose-100 border border-rose-200/70 transition cursor-pointer"
                                title="Delete Remark"
                              >
                                <Trash2 size={12} />
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                      {editingRemarkIdx === idx ? (
                        <input
                          type="text"
                          value={editingRemarkText}
                          onChange={(e) => setEditingRemarkText(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              if (!editingRemarkText.trim()) return;
                              setEditFormData(prev => ({
                                ...prev,
                                Remarks: (prev.Remarks || []).map((item, i) =>
                                  i === idx ? { ...item, text: editingRemarkText.trim() } : item
                                )
                              }));
                              setEditingRemarkIdx(null);
                              setEditingRemarkText('');
                            } else if (e.key === 'Escape') {
                              setEditingRemarkIdx(null);
                              setEditingRemarkText('');
                            }
                          }}
                          className="w-full bg-slate-50 border border-sky-300 rounded-lg px-2.5 py-1.5 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
                          autoFocus
                        />
                      ) : (
                        <p className="text-slate-800 whitespace-pre-wrap leading-relaxed">{rmk.text}</p>
                      )}
                    </div>
                  ))
                )}
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={newRemarkText}
                  onChange={(e) => setNewRemarkText(e.target.value)}
                  className="flex-1 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-4 focus:ring-sky-500/20 focus:border-sky-500 transition-all"
                  placeholder="Type a remark..."
                  onKeyDown={(e) => {
                     if (e.key === 'Enter') {
                       e.preventDefault();
                       if (newRemarkText.trim()) {
                         setEditFormData(prev => ({
                           ...prev,
                           Remarks: [...(prev.Remarks || []), { text: newRemarkText.trim(), date: new Date().toISOString() }]
                         }));
                         setNewRemarkText('');
                       }
                     }
                  }}
                />
                <button
                  type="button"
                  onClick={() => {
                     if (newRemarkText.trim()) {
                       setEditFormData(prev => ({
                         ...prev,
                         Remarks: [...(prev.Remarks || []), { text: newRemarkText.trim(), date: new Date().toISOString() }]
                       }));
                       setNewRemarkText('');
                     }
                  }}
                  className="bg-sky-100 text-sky-700 hover:bg-sky-200 px-4 py-2 rounded-xl font-bold text-xs transition"
                >
                  Add
                </button>
              </div>
            </div>

          </div>
        </ModalForm>
      )}

      {isRemarksModalOpen && createPortal(
        <div
          className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs z-[10050] flex items-center justify-center p-4"
          onClick={() => setIsRemarksModalOpen(false)}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Eye size={16} className="text-sky-600" />
                <h3 className="text-sm font-black text-slate-900 uppercase tracking-wider">
                  Remarks History ({(editFormData.Remarks || []).length})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsRemarksModalOpen(false)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-white border border-transparent hover:border-slate-200 transition cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>
            <div className="p-4 max-h-[60vh] overflow-y-auto space-y-2.5 bg-slate-50/50">
              {(!editFormData.Remarks || editFormData.Remarks.length === 0) ? (
                <p className="text-xs text-slate-400 text-center py-8 font-medium">No remarks yet</p>
              ) : (
                editFormData.Remarks.map((rmk, idx) => (
                  <div key={idx} className="bg-white p-3 rounded-xl border border-slate-200/80 shadow-2xs text-xs">
                    <div className="flex items-center justify-between mb-1">
                      <span className="font-bold text-slate-600">
                        {new Date(rmk.date).toLocaleDateString()} {new Date(rmk.date).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                      <span className="text-[10px] font-bold text-slate-400">#{idx + 1}</span>
                    </div>
                    <p className="text-slate-800 whitespace-pre-wrap leading-relaxed">{rmk.text}</p>
                  </div>
                ))
              )}
            </div>
            <div className="px-5 py-3 bg-white border-t border-slate-200 flex justify-end">
              <button
                type="button"
                onClick={() => setIsRemarksModalOpen(false)}
                className="px-4 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* View Reset History Modal (Admin only) */}
      {isResetHistoryOpen && createPortal(
        <div 
          className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 z-[99999] animate-in fade-in duration-200"
          onClick={() => setIsResetHistoryOpen(false)}
        >
          <div 
            className="bg-white rounded-2xl shadow-2xl w-full max-w-5xl xl:max-w-6xl max-h-[90vh] flex flex-col overflow-hidden border border-slate-200 animate-in zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50/70 flex-shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center flex-shrink-0 shadow-inner">
                  <History size={20} />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-slate-900">
                    Inventory Reset History
                  </h3>
                  <div className="flex flex-wrap items-center gap-2 mt-0.5 text-xs text-slate-600">
                    <span className="font-black text-sky-700 bg-sky-50 px-2 py-0.5 rounded border border-sky-200">
                      {selectedResetItem?.ItemCode}
                    </span>
                    <span className="font-bold text-slate-800">
                      {selectedResetItem?.ItemName}
                    </span>
                    {selectedResetItem?.BrandName && (
                      <span className="text-[11px] font-semibold text-slate-500 bg-slate-100 px-2 py-0.5 rounded">
                        {selectedResetItem?.BrandName}
                      </span>
                    )}
                  </div>
                </div>
              </div>
              <button
                onClick={() => setIsResetHistoryOpen(false)}
                className="p-2 hover:bg-slate-200/80 text-slate-500 hover:text-slate-800 rounded-xl transition cursor-pointer"
                title="Close"
              >
                <X size={18} />
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-6 space-y-4">
              {isFetchingResetHistory ? (
                <div className="py-16 text-center space-y-3">
                  <RefreshCw className="animate-spin text-amber-600 mx-auto" size={28} />
                  <p className="text-xs text-slate-500 font-bold">Fetching inventory reset records...</p>
                </div>
              ) : resetHistoryRecords.length === 0 ? (
                <div className="py-16 text-center space-y-2">
                  <div className="w-12 h-12 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
                    <History size={24} />
                  </div>
                  <p className="text-sm font-bold text-slate-800">No Reset Records Found</p>
                  <p className="text-xs text-slate-500">
                    This item has never had its opening stock reset or adjusted.
                  </p>
                </div>
              ) : (
                <div className="border border-slate-200 rounded-xl overflow-hidden shadow-2xs">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-slate-50 border-b border-slate-200 text-xs font-black text-slate-800 uppercase tracking-wider">
                      <tr>
                        <th className="py-3.5 px-4 !text-center w-12">#</th>
                        <th className="py-3.5 px-5 !text-left">Reset Date</th>
                        <th className="py-3.5 px-5 !text-right">Old Opening Qty</th>
                        <th className="py-3.5 px-5 !text-right">New Opening Qty</th>
                        <th className="py-3.5 px-5 !text-left">Reset Reason</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {resetHistoryRecords.map((rec, idx) => {
                        const oldQty = Number(rec.old_opening_qty || 0);
                        const newQty = Number(rec.new_opening_qty || 0);

                        return (
                          <tr key={rec.id || idx} className="hover:bg-amber-50/20 transition-colors">
                            <td className="py-3.5 px-4 text-center font-bold text-slate-400">
                              {idx + 1}
                            </td>
                            <td className="py-3.5 px-5 whitespace-nowrap text-slate-800 font-medium">
                              {rec.reset_date ? (
                                <>
                                  <span className="font-bold">
                                    {new Date(rec.reset_date).toLocaleDateString('en-IN', {
                                      day: 'numeric',
                                      month: 'short',
                                      year: 'numeric'
                                    })}
                                  </span>
                                  <span className="text-[11px] text-slate-500 ml-2">
                                    {new Date(rec.reset_date).toLocaleTimeString('en-IN', {
                                      hour: '2-digit',
                                      minute: '2-digit'
                                    })}
                                  </span>
                                </>
                              ) : '-'}
                            </td>
                            <td className="py-3.5 px-5 text-right font-mono font-bold text-slate-700 text-sm">
                              {oldQty}
                            </td>
                            <td className="py-3.5 px-5 text-right font-mono font-black text-slate-900 text-sm">
                              {newQty}
                            </td>
                            <td className="py-3.5 px-5 text-slate-700 font-medium break-words">
                              {rec.reset_reason ? (
                                <span className="text-slate-900">{rec.reset_reason}</span>
                              ) : (
                                <span className="text-slate-400 italic">No reason provided</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="px-6 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between flex-shrink-0">
              <span className="text-xs text-slate-500 font-medium">
                Total records: <b className="text-slate-800">{resetHistoryRecords.length}</b>
              </span>
              <button
                onClick={() => setIsResetHistoryOpen(false)}
                className="px-4 py-2 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-xl text-xs font-bold transition shadow-2xs active:scale-95 cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Delete Item Confirmation Modal (Admin only) */}
      {itemToDelete && createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-100 space-y-4">
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-2xl bg-rose-50 border border-rose-100 text-rose-600 flex items-center justify-center flex-shrink-0">
                <AlertTriangle size={24} />
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="text-base font-bold text-slate-900">Delete Item</h3>
                <p className="text-xs text-slate-500 mt-1">
                  Are you sure you want to delete this item? This action cannot be undone!
                </p>
              </div>
            </div>

            <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-3 text-xs space-y-1.5">
              <div className="flex justify-between items-center">
                <span className="text-slate-500 font-semibold">Item Code:</span>
                <span className="font-mono font-bold text-slate-800">{itemToDelete.ItemCode || itemToDelete.code}</span>
              </div>
              <div className="flex justify-between items-start gap-2">
                <span className="text-slate-500 font-semibold shrink-0">Item Name:</span>
                <span className="font-bold text-slate-800 text-right truncate">{itemToDelete.ItemName || itemToDelete.name}</span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setItemToDelete(null)}
                disabled={isDeletingItem}
                className="px-4 py-2 text-xs font-bold text-slate-600 hover:text-slate-800 hover:bg-slate-100 rounded-xl border border-slate-200 transition cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={isDeletingItem}
                className="px-4 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-xl shadow-md shadow-rose-600/20 transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {isDeletingItem ? (
                  <>
                    <Loader2 size={13} className="animate-spin" />
                    <span>Deleting...</span>
                  </>
                ) : (
                  <>
                    <Trash2 size={13} />
                    <span>Yes, Delete</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Image Preview Modal */}
      {previewImageItem && (
        <div
          onClick={() => setPreviewImageItem(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
              <div className="min-w-0">
                <span className="text-[11px] font-black text-sky-700 uppercase">{previewImageItem.ItemCode}</span>
                <h3 className="text-sm font-bold text-slate-800 truncate">{previewImageItem.ItemName}</h3>
              </div>
              <button
                type="button"
                onClick={() => setPreviewImageItem(null)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-white border border-transparent hover:border-slate-200"
              >
                <X size={18} />
              </button>
            </div>
            <div className="p-6 flex flex-col items-center justify-center bg-slate-50/40 min-h-[260px]">
              {previewImageItem.Thumbnail || previewImageItem.ImageURL || previewImageItem.product_image_url ? (
                <img
                  src={previewImageItem.Thumbnail || previewImageItem.ImageURL || previewImageItem.product_image_url}
                  alt={previewImageItem.ItemName}
                  className="max-h-72 w-auto object-contain rounded-xl shadow-sm"
                />
              ) : (
                <div className="flex flex-col items-center text-slate-400 gap-2">
                  <div className="w-16 h-16 rounded-2xl bg-slate-100 border border-slate-200 flex items-center justify-center">
                    <ImageIcon size={28} className="text-slate-300" />
                  </div>
                  <p className="text-xs font-semibold">No image uploaded for this product</p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
