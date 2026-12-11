import React, { useState, useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  Search,
  Calendar,
  Filter,
  Download,
  Printer,
  PackageSearch,
  Box,
  TrendingUp,
  TrendingDown,
  Clock,
  User,
  Hash,
  RefreshCw,
  Layers,
  PackagePlus,
  SlidersHorizontal,
  Plus,
  Edit,
  Trash2,
  AlertTriangle,
  Loader2,
  X,
  ImageIcon
} from 'lucide-react';
import { format } from 'date-fns';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import toast from 'react-hot-toast';
import useDataStore from '../../store/dataStore';
import SearchableDropdown from '../../components/SearchableDropdown';
import ModalForm from '../../components/ModalForm';
import { useAuth } from '../../context/AuthContext';
import { getQuotationsByItemCode } from '../../services/quotationService';
import { getInvoicesByItemCode } from '../../services/InvoiceService';
import { getSalesReturnsByItemCode } from '../../services/SalesReturnService';
import { getPurchasesByItemCode } from '../../services/PurchaseService';
import { getPurchaseOrdersByItemCode } from '../../services/PurchaseOrderService';
import { getPurchaseReturnsByItemCode } from '../../services/PurchaseReturnService';
import { getStockInsByItemCode } from '../../services/StockInService';
import ViewAllocationsModal from './ViewAllocationsModal';

export default function ItemTracker() {
  const {
    itemsLite, fetchItemsLite, inventorySummary, fetchInventorySummary, isLoading,
    addStockIn, fetchItemsPage, getItemsByCodes, updateItem, brands, fetchBrands
  } = useDataStore();
  const { user, role, imsPermissions } = useAuth();
  const isAdmin = (role?.toLowerCase() === 'admin') || (typeof window !== 'undefined' && localStorage.getItem('role')?.toLowerCase() === 'admin');
  const canEditMaster = !!imsPermissions?.canEdit || isAdmin;
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedItemCode, setSelectedItemCode] = useState('');
  const [selectedItemMeta, setSelectedItemMeta] = useState(null);
  const [summaryCardRow, setSummaryCardRow] = useState(null);
  const [localTransactions, setLocalTransactions] = useState([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState(true);
  const [showAllHistory, setShowAllHistory] = useState(false);
  const [isStockInModalOpen, setIsStockInModalOpen] = useState(false);
  const [isAllocationsModalOpen, setIsAllocationsModalOpen] = useState(false);
  const [isSubmittingStockIn, setIsSubmittingStockIn] = useState(false);
  const [stockInForm, setStockInForm] = useState({ qty: '', remark: '', reference: '', date: '' });
  const [isStockAdjustmentModalOpen, setIsStockAdjustmentModalOpen] = useState(false);
  const [isSubmittingAdjustment, setIsSubmittingAdjustment] = useState(false);
  const [stockAdjustmentForm, setStockAdjustmentForm] = useState({ type: 'add', qty: '', remark: '', reference: '', date: '' });

  // Edit / Delete Item from Search Dropdown
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isSubmittingEdit, setIsSubmittingEdit] = useState(false);
  const [originalItemCode, setOriginalItemCode] = useState('');
  const [showBrandInput, setShowBrandInput] = useState(false);
  const [editFormData, setEditFormData] = useState({
    id: '',
    ItemCode: '',
    ItemName: '',
    BrandName: '',
    Category: '',
    SubCategory: '',
    Series: '',
    Finish: '',
    HSN: '',
    MRP: '',
    StockQty: '',
    UOM: '',
    ImageURL: '',
    Remarks: []
  });
  const [itemToDelete, setItemToDelete] = useState(null);
  const [isDeletingItem, setIsDeletingItem] = useState(false);

  const handleOpenEditOption = async (opt) => {
    try {
      const code = String(opt.value || '').trim().toLowerCase();
      const allItems = useDataStore.getState().items || [];
      const data = allItems.find(
        (it) => String(it.ItemCode || it.code || '').trim().toLowerCase() === code
      );

      if (!data) {
        toast.error('Item details not found');
        return;
      }

      setOriginalItemCode(data.ItemCode || data.code || '');
      setEditFormData({
        id: data.id,
        ItemCode: data.ItemCode || data.code || '',
        ItemName: data.ItemName || data.name || '',
        BrandName: data.ITMBrandName || data.BrandName || data.brand || '',
        Category: data.category || data.Category || '',
        SubCategory: data.sub_category || data.SubCategory || '',
        Series: data.series || data.Series || '',
        Finish: data.finish || data.Finish || '',
        HSN: data.HSN || '',
        MRP: Number(data.ItmQtyRate ?? data.MRP ?? data.mrp ?? 0),
        StockQty: Number(data.opening_qty ?? data.StockQty ?? data.stock ?? 0),
        UOM: data.uom || data.UOM || '',
        ImageURL: data.Thumbnail || data.product_image_url || '',
        Remarks: data.remarks || data.Remarks || []
      });
      setShowBrandInput(false);
      if (fetchBrands) fetchBrands();
      setIsEditModalOpen(true);
    } catch (err) {
      console.error('Error fetching item for edit:', err);
      toast.error('Failed to load item for edit');
    }
  };

  const handleUpdateItem = async (e) => {
    e.preventDefault();
    if (!editFormData.ItemCode || !editFormData.ItemName || !editFormData.BrandName) {
      toast.error('Item Code, Item Name and Brand are required');
      return;
    }

    setIsSubmittingEdit(true);
    try {
      const payload = { ...editFormData };
      const res = await updateItem(editFormData.id, payload);

      if (res.success) {
        toast.success('Item updated successfully in database!');
        setIsEditModalOpen(false);

        // Update local options & refresh active tracker if this item is selected
        setItemOptions(prev => prev.map(opt => 
          opt.value === originalItemCode || opt.value === editFormData.ItemCode
            ? { value: editFormData.ItemCode, label: `${editFormData.ItemCode} - ${editFormData.ItemName}` }
            : opt
        ));

        if (selectedItemCode === originalItemCode || selectedItemCode === editFormData.ItemCode) {
          setSelectedItemCode(editFormData.ItemCode);
          fetchItemsLite(true).catch(e => console.warn(e));
          loadItemOptions(itemOptionsQuery, 1, false);
        }
      } else {
        toast.error(res.error || 'Failed to update item');
      }
    } catch (err) {
      console.error('Error updating item:', err);
      toast.error('Failed to update item');
    } finally {
      setIsSubmittingEdit(false);
    }
  };

  const handleOpenDeleteOption = (opt) => {
    setItemToDelete({
      ItemCode: opt.value,
      ItemName: opt.label.replace(`${opt.value} - `, '')
    });
  };

  const handleConfirmDelete = async () => {
    if (!itemToDelete) return;
    const itemCode = itemToDelete.ItemCode;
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

      toast.success(`Item "${itemCode}" deleted`);
      
      // If deleted item was currently selected, clear it
      if (selectedItemCode === itemCode) {
        setSelectedItemCode('');
        setSearchTerm('');
        setSelectedItemMeta(null);
        setSummaryCardRow(null);
        setLocalTransactions([]);
      }

      // Remove from dropdown options
      setItemOptions(prev => prev.filter(opt => opt.value !== itemCode));
      setItemToDelete(null);

      // Refresh stores
      useDataStore.getState().fetchInventorySummary(true).catch(e => console.warn(e));
      useDataStore.getState().fetchItemsLite(true).catch(e => console.warn(e));
    } catch (err) {
      console.error('Delete item error:', err);
      toast.error(err.message || 'Failed to delete item');
    } finally {
      setIsDeletingItem(false);
    }
  };

  // Item search dropdown: paginated + server-searched instead of loading the
  // whole ~20k-item catalog into the dropdown up front.
  const ITEM_OPTIONS_PAGE_SIZE = 50;
  const [itemOptions, setItemOptions] = useState([]);
  const [itemOptionsQuery, setItemOptionsQuery] = useState('');
  const [itemOptionsPageNum, setItemOptionsPageNum] = useState(1);
  const [itemOptionsHasMore, setItemOptionsHasMore] = useState(true);
  const [itemOptionsLoading, setItemOptionsLoading] = useState(false);
  const itemOptionsLoadingRef = useRef(false);
  const itemOptionsHasMoreRef = useRef(true);
  const itemOptionsPageRef = useRef(1);
  const itemSearchDebounceRef = useRef(null);

  const loadItemOptions = async (query, page, append) => {
    if (itemOptionsLoadingRef.current) return;
    itemOptionsLoadingRef.current = true;
    setItemOptionsLoading(true);
    try {
      const { data, count } = await fetchItemsPage({
        page,
        limit: ITEM_OPTIONS_PAGE_SIZE,
        searchQuery: query,
        selectFields: 'id, ItemCode, ItemName'
      });
      const rows = data || [];
      const mapped = rows.map(i => ({ value: i.ItemCode, label: `${i.ItemCode} - ${i.ItemName}` }));
      
      setItemOptions(prev => {
        if (!append) return mapped;
        // Avoid duplicate keys
        const existingCodes = new Set(prev.map(p => p.value));
        const newOnes = mapped.filter(m => !existingCodes.has(m.value));
        return [...prev, ...newOnes];
      });

      // Continue as long as rows were returned in this batch or count indicates more
      const hasMoreRows = rows.length === ITEM_OPTIONS_PAGE_SIZE || (count && page * ITEM_OPTIONS_PAGE_SIZE < count);
      itemOptionsHasMoreRef.current = hasMoreRows;
      setItemOptionsHasMore(hasMoreRows);

      itemOptionsPageRef.current = page;
      setItemOptionsPageNum(page);
    } catch (err) {
      console.error('Failed to load item options:', err);
    } finally {
      itemOptionsLoadingRef.current = false;
      setItemOptionsLoading(false);
    }
  };

  const handleItemSearchChange = (query) => {
    setItemOptionsQuery(query);

    if (itemSearchDebounceRef.current) clearTimeout(itemSearchDebounceRef.current);

    itemSearchDebounceRef.current = setTimeout(() => {
      loadItemOptions(query, 1, false);
    }, 250);
  };

  const handleItemOptionsLoadMore = () => {
    if (itemOptionsLoadingRef.current || !itemOptionsHasMoreRef.current) return;
    loadItemOptions(itemOptionsQuery, itemOptionsPageRef.current + 1, true);
  };

  useEffect(() => {
    loadItemOptions('', 1, false);
    return () => {
      if (itemSearchDebounceRef.current) clearTimeout(itemSearchDebounceRef.current);
    };
  }, []);
  
  // Filters
  const [dateRange, setDateRange] = useState({ start: '', end: '' });
  const [typeFilter, setTypeFilter] = useState('All');
  const [partyFilter, setPartyFilter] = useState('');
  
  // Analytics view state ('none', 'top', 'slow')
  const [activeAnalyticsView, setActiveAnalyticsView] = useState('none');
  
  const handleClearFilters = () => {
    setSearchTerm('');
    setSelectedItemCode('');
    setDateRange({ start: '', end: '' });
    setTypeFilter('All');
    setPartyFilter('');
    setActiveAnalyticsView('none');
    setItemOptionsQuery('');
    loadItemOptions('', 1, false);
  };

  useEffect(() => {
    fetchInventorySummary();
  }, [fetchInventorySummary]);

  // The full ~20k-item catalog (itemsLite) is only needed by the Top
  // Selling / Slow Moving analytics view below, not by the per-item lookup —
  // so it's fetched lazily, only if that view is actually opened, instead of
  // on every page load.
  useEffect(() => {
    if (activeAnalyticsView !== 'none') fetchItemsLite();
  }, [activeAnalyticsView, fetchItemsLite]);

  // Fetch just the selected item's own transaction history, server-side
  // filtered per document type — instead of sweeping every quotation,
  // invoice, purchase, purchase order, sales return and purchase return in
  // the whole system on every page load and filtering client-side.
  useEffect(() => {
    if (!selectedItemCode) {
      setLocalTransactions([]);
      setSelectedItemMeta(null);
      setSummaryCardRow(null);
      setIsLoadingHistory(false);
      return;
    }

    let cancelled = false;
    setIsLoadingHistory(true);

    const getItemTrackerSummaryCard = async () => null;

    const fetchItemHistory = async () => {
      try {
        const [
          quotations, invoices, salesReturns,
          purchases, purchaseOrders, purchaseReturns, stockIns,
          itemMetaRows, cardData
        ] = await Promise.all([
          getQuotationsByItemCode(selectedItemCode),
          getInvoicesByItemCode(selectedItemCode),
          getSalesReturnsByItemCode(selectedItemCode),
          getPurchasesByItemCode(selectedItemCode),
          getPurchaseOrdersByItemCode(selectedItemCode),
          getPurchaseReturnsByItemCode(selectedItemCode),
          getStockInsByItemCode(selectedItemCode),
          getItemsByCodes([selectedItemCode]),
          getItemTrackerSummaryCard(selectedItemCode)
        ]);

        if (!cancelled) {
          setSelectedItemMeta(itemMetaRows?.[0] || null);
          setSummaryCardRow(cardData || null);
        }

        const mapped = [];

        // Helper: extract items from a record with proper field mapping per source
        // Falls back to top-level item_code/item_quantity columns if items array is empty
        const extractFrom = (records, type, getParty, getRef, getItemsList) => {
          (records || []).forEach(record => {
            let itemsList = getItemsList(record);

            // Fallback: if items array is empty but record has top-level item_code column
            if ((!itemsList || itemsList.length === 0) && record.item_code) {
              itemsList = [{
                itemCode: record.item_code,
                description: record.item_description || '',
                quantity: Number(record.item_quantity) || 0,
                type: 'item'
              }];
            }

            if (!itemsList || itemsList.length === 0) return;

            itemsList.forEach(item => {
              if (!item) return;
              const code = item.itemCode || item.code || item.item_code || item.ItemCode || '';
              if (!code) return;
              if (item.type === 'heading' || item.type === 'section' || item.type === 'subsection') return;
              
              const ref = getRef(record);
              const extractText = (val) => {
                if (!val) return '';
                if (typeof val === 'string') return val.trim();
                if (typeof val === 'number') return String(val);
                if (Array.isArray(val)) return val.map(extractText).filter(Boolean).join(', ');
                if (typeof val === 'object') {
                  const candidate = val.text || val.remark || val.remarks || val.note || val.notes || val.reason || val.description || '';
                  if (typeof candidate === 'string') return candidate.trim();
                  if (candidate && typeof candidate === 'object') return extractText(candidate);
                  return '';
                }
                return '';
              };
              const recRemarks = extractText(record.remarks) || extractText(record.remark) || extractText(record.notes) || extractText(record.note) || extractText(item.remarks) || extractText(item.remark);
              const finalRemarks = recRemarks ? (ref ? `${ref} | ${recRemarks}` : recRemarks) : ref;

              mapped.push({
                id: `${record.id}-${item.id || Math.random()}`,
                date: record.date || record.invoiceDate || record.orderDate || record.docDate || '',
                createdAt: record.created_at || record.date || '',
                type,
                itemCode: code,
                itemName: item.description || item.itemName || item.item_description || item.ItemName || '',
                vendorName: getParty(record),
                qty: Number(item.quantity || item.qty || item.dispatchQty || item.item_quantity || 0),
                remarks: finalRemarks
              });
            });
          });
        };

        // Sales Orders (Quotations) — items: record.items (top-level, already extracted by mapQuotationRow)
        extractFrom(quotations, 'Quotation',
          r => r.customerName || r.customer || r.company || '',
          r => r.quotationNo || r.docNo || r.id || '',
          r => r.items || r.details?.items || []
        );

        // Sales Invoices — items in record.items or record.details.items
        extractFrom(invoices, 'Billing Memo',
          r => r.customerName || r.customer || r.company || '',
          r => r.invoiceNo || r.docNo || r.id || '',
          r => r.items || r.details?.items || []
        );

        // Sales Returns — items in record.items or record.details.items
        extractFrom(salesReturns, 'Return Memo',
          r => r.customerName || r.customer || r.company || '',
          r => r.SalesReturnNo || r.return_no || r.docNo || r.id || '',
          r => r.items || r.details?.items || []
        );

        // Purchases — items stored in record.details.items (mapped from purchase_items relational table)
        extractFrom(purchases, 'Purchase',
          r => r.vendorName || r.vendor || r.company || '',
          r => r.purchaseNo || r.docNo || r.id || '',
          r => r.details?.items || r.items || []
        );

        // Purchase Orders — items in record.details.items or record.items
        extractFrom(purchaseOrders, 'Purchase Order',
          r => r.vendorName || r.vendor || r.company || '',
          r => r.purchaseOrderNo || r.docNo || r.id || '',
          r => r.details?.items || r.items || []
        );

        // Purchase Returns — items in record.details.items or record.items
        extractFrom(purchaseReturns, 'Purchase Return',
          r => r.vendorName || r.vendor || r.company || '',
          r => r.purchaseReturnNo || r.docNo || r.id || '',
          r => r.details?.items || r.items || []
        );

        // Stock In — manual receipts, one item per row (not a line-item document)
        (stockIns || []).forEach(si => {
          if (!si.item_code) return;
          mapped.push({
            id: `stockin-${si.id}`,
            date: si.date || '',
            createdAt: si.created_at || si.date || '',
            type: 'Stock In',
            itemCode: si.item_code,
            itemName: si.item_name || '',
            vendorName: si.added_by || '',
            qty: Number(si.qty) || 0,
            remarks: si.remark || si.reference || ''
          });
        });

        if (!cancelled) setLocalTransactions(mapped);
      } catch (e) {
        console.error("Error loading item transaction history", e);
      } finally {
        if (!cancelled) setIsLoadingHistory(false);
      }
    };
    fetchItemHistory();

    return () => { cancelled = true; };
  }, [selectedItemCode]);

  // Use only localTransactions (service-fetched from invoice/purchase/etc tables)
  // to avoid double-counting with inventory_transactions store
  const allTransactions = useMemo(() => {
    return localTransactions;
  }, [localTransactions]);

  // Derive unique transaction types and parties for filters
  const uniqueTypes = useMemo(() => {
    const types = new Set(allTransactions.map(t => t.type));
    return ['All', ...Array.from(types).filter(Boolean)];
  }, [allTransactions]);

  const uniqueParties = useMemo(() => {
    const parties = new Set(allTransactions.map(t => t.vendorName || t.customerName || t.company || t.customer));
    return Array.from(parties).filter(Boolean);
  }, [allTransactions]);

  // Handle Item Selection from search — the dropdown always hands back a
  // real item code directly, since it's now backed by a server-side search.
  const handleItemSelect = (inputStr) => {
    if (!inputStr) {
      setSelectedItemCode('');
      setSearchTerm('');
      return;
    }
    setSelectedItemCode(inputStr);
    setSearchTerm(inputStr);
  };

  // Filter and Calculate Stock
  const trackerData = useMemo(() => {
    if (!selectedItemCode) return { history: [], summary: {} };

    // 1. Get all transactions for this item
    let itemTx = allTransactions.filter(t => t.itemCode?.toLowerCase() === selectedItemCode.toLowerCase());
    
    // Filter out transactions created before the reset_at timestamp (if set and showAllHistory is false)
    if (selectedItemMeta?.reset_at && !showAllHistory) {
      const resetTime = new Date(selectedItemMeta.reset_at).getTime();
      itemTx = itemTx.filter(t => {
        const txTime = t.createdAt || t.date ? new Date(t.createdAt || t.date).getTime() : 0;
        return txTime >= resetTime;
      });
    }

    // If invoice or dispatch has occurred for this item, filter out quotation / sales order
    const hasInvoiceOrDispatch = itemTx.some(t => {
      const type = (t.type || '').toLowerCase();
      return type === 'billing memo' || type === 'sales invoice' || type.includes('dispatch');
    });

    if (hasInvoiceOrDispatch) {
      itemTx = itemTx.filter(t => {
        const type = (t.type || '').toLowerCase();
        return type !== 'quotation' && type !== 'sales order';
      });
    }

    // 2. Sort Oldest to Newest to calculate running balance
    const sortedTx = [...itemTx].sort((a, b) => new Date(a.date) - new Date(b.date));
    
    let balance = 0;
    let totalPurchased = 0;
    let totalSold = 0;
    let totalStockIn = 0;

    const enriched = sortedTx.map(tx => {
      const qty = Number(tx.qty || 0);
      let change = 0;
      const type = (tx.type || '').toLowerCase();

      // Normalize type to handle all variants from different sources
      const isPurchase = type === 'purchase';
      const isPurchaseOrder = type === 'purchase order';
      const isPurchaseReturn = type === 'purchase return' || type === 'purchase_return';
      const isSalesInvoice = type === 'sales invoice' || type === 'sales' || type === 'billing memo';
      const isSalesOrder = type === 'sales order' || type === 'quotation';
      const isSalesReturn = type === 'return memo' || type === 'sales_return';
      const isStockIn = type === 'stock in';

      if (isPurchase) {
        // Purchase adds stock
        change = qty;
        totalPurchased += qty;
      } else if (isStockIn) {
        // Manual Stock In receipt adds stock, tracked separately from Purchase Qty
        change = qty;
        totalStockIn += qty;
      } else if (isPurchaseOrder) {
        // Purchase Order is pending — does NOT affect actual stock
        change = 0;
      } else if (isPurchaseReturn) {
        // Purchase Return reduces stock
        change = -qty;
        totalPurchased = Math.max(0, totalPurchased - qty);
      } else if (isSalesInvoice) {
        // Sales Invoice reduces stock
        change = -qty;
        totalSold += qty;
      } else if (isSalesOrder) {
        // Sales Order is pending — does NOT affect actual stock
        change = 0;
      } else if (isSalesReturn) {
        // Sales Return adds stock back
        change = qty;
        totalSold = Math.max(0, totalSold - qty);
      } else if (type.includes('dispatch')) {
        change = -qty;
        totalSold += qty;
      }
      
      balance += change;
      
      return {
        ...tx,
        change,
        currentStock: balance
      };
    });
    
    // 3. Reverse for display (Newest First)
    enriched.reverse();

    // 4. Apply Secondary Filters
    let filtered = enriched;
    
    // Always hide quotation and sales order from the table view
    filtered = filtered.filter(t => {
      const type = (t.type || '').toLowerCase();
      return type !== 'quotation' && type !== 'sales order';
    });
    
    if (dateRange.start) {
      filtered = filtered.filter(t => new Date(t.date) >= new Date(dateRange.start));
    }
    if (dateRange.end) {
      filtered = filtered.filter(t => new Date(t.date) <= new Date(dateRange.end));
    }
    if (typeFilter !== 'All') {
      filtered = filtered.filter(t => t.type === typeFilter);
    }
    if (partyFilter) {
      filtered = filtered.filter(t => {
        const party = t.vendorName || t.customerName || t.company || t.customer || '';
        return party.toLowerCase().includes(partyFilter.toLowerCase());
      });
    }

    // Calculate pending orders quantity
    const totalPendingOrders = sortedTx
      .filter(tx => {
        const typeL = (tx.type || '').toLowerCase();
        return typeL === 'sales order' || typeL === 'quotation';
      })
      .reduce((sum, tx) => sum + Number(tx.qty || 0), 0);

    const lastActualTx = enriched.find(tx => {
      const t = (tx.type || '').toLowerCase();
      return t !== 'sales order' && t !== 'quotation' && t !== 'purchase order';
    });
    const lastTx = enriched.length > 0 ? enriched[0] : null;

    const itemCodeLower = selectedItemCode.toString().trim().toLowerCase();
    const itemDetails = selectedItemMeta;

    const dbSummary = (inventorySummary || []).find(s =>
      s.item_code?.toString().trim().toLowerCase() === itemCodeLower
    ) || {};

    // Source from item_tracker_summary_cards table if available, with legacy dbSummary fallback
    const openingStockVal = summaryCardRow?.opening_qty !== undefined && summaryCardRow?.opening_qty !== null
      ? Number(summaryCardRow.opening_qty)
      : (itemDetails ? Number(itemDetails.opening_qty ?? itemDetails.OpeningQty ?? itemDetails.openingQty ?? 0) : 0);

    const purchaseQtyVal = summaryCardRow?.purchase_qty !== undefined && summaryCardRow?.purchase_qty !== null
      ? Number(summaryCardRow.purchase_qty)
      : (dbSummary.purchase_qty !== undefined ? Number((dbSummary.purchase_qty || 0).toFixed(1)) : totalPurchased);

    const salesQtyVal = summaryCardRow?.sales_qty !== undefined && summaryCardRow?.sales_qty !== null
      ? Number(summaryCardRow.sales_qty)
      : (dbSummary.sales_qty !== undefined ? Number((dbSummary.sales_qty || 0).toFixed(1)) : totalSold);

    const purchaseReturnQtyVal = summaryCardRow?.purchase_return_qty !== undefined && summaryCardRow?.purchase_return_qty !== null
      ? Number(summaryCardRow.purchase_return_qty)
      : (dbSummary.purchase_return_qty !== undefined ? Number((dbSummary.purchase_return_qty || 0).toFixed(1)) : 0);

    const salesReturnQtyVal = summaryCardRow?.sales_return_qty !== undefined && summaryCardRow?.sales_return_qty !== null
      ? Number(summaryCardRow.sales_return_qty)
      : (dbSummary.sales_return_qty !== undefined ? Number((dbSummary.sales_return_qty || 0).toFixed(1)) : 0);

    const stockInQtyVal = summaryCardRow?.stock_in_qty !== undefined && summaryCardRow?.stock_in_qty !== null
      ? Number(summaryCardRow.stock_in_qty)
      : (dbSummary.stock_in_qty !== undefined ? Number((dbSummary.stock_in_qty || 0).toFixed(1)) : totalStockIn);

    const allocatedQtyVal = summaryCardRow?.allocated_qty !== undefined && summaryCardRow?.allocated_qty !== null
      ? Number(summaryCardRow.allocated_qty)
      : (dbSummary.allocated_qty !== undefined ? Number((dbSummary.allocated_qty || 0).toFixed(1)) : 0);

    const currentStockVal = summaryCardRow?.current_qty !== undefined && summaryCardRow?.current_qty !== null
      ? Number(summaryCardRow.current_qty)
      : (itemDetails ? Number((openingStockVal + (dbSummary.closing_qty || 0) - allocatedQtyVal).toFixed(1)) : 0);

    return {
      history: filtered,
      summary: {
        openingStock: openingStockVal,
        totalPurchased: purchaseQtyVal,
        totalStockIn: stockInQtyVal,
        totalSold: salesQtyVal,
        totalPurchaseReturn: purchaseReturnQtyVal,
        totalSalesReturn: salesReturnQtyVal,
        totalAllocated: allocatedQtyVal,
        currentStock: currentStockVal,
        totalPendingOrders,
        lastTransactionDate: lastActualTx ? lastActualTx.date : (lastTx ? lastTx.date : null)
      }
    };
  }, [selectedItemCode, allTransactions, dateRange, typeFilter, partyFilter, selectedItemMeta, inventorySummary, summaryCardRow]);

  const { history, summary } = trackerData;
  const selectedItemDetails = selectedItemMeta;

  // Analytics Data for default view (when no item is selected)
  const { topSellingProducts, slowMovingProducts } = useMemo(() => {
    if (!inventorySummary || inventorySummary.length === 0) return { topSellingProducts: [], slowMovingProducts: [] };

    // Create a Map for O(1) lookups to prevent performance hang
    const itemsDict = new Map();
    if (itemsLite && itemsLite.length > 0) {
      for (const i of itemsLite) {
        const code = (i.itemCode || i.code || i.ItemCode || '').toString().trim().toLowerCase();
        if (code) {
          itemsDict.set(code, i);
        }
      }
    }

    // Enrich with names and brand
    const enriched = inventorySummary.map(s => {
      const codeToFind = (s.item_code || '').toString().trim().toLowerCase();
      const match = itemsDict.get(codeToFind);
      return {
        ...s,
        item_name: match ? (match.description || match.ItemName || match.name) : s.item_name,
        brand: match ? (match.brand || match.BrandName || match.Brand || match.brandName) : ''
      };
    });

    const topSelling = [...enriched]
      .filter(i => (i.sales_qty || 0) > 0)
      .sort((a, b) => (b.sales_qty || 0) - (a.sales_qty || 0))
      .slice(0, 15);

    const slowMoving = [...enriched]
      .filter(i => {
        const stock = i.closing_qty || 0;
        const sales = i.sales_qty || 0;
        if (stock <= 0) return false;
        const totalHandled = stock + sales;
        const salesPercent = totalHandled > 0 ? (sales / totalHandled) * 100 : 0;
        return stock > 5 && salesPercent <= 15;
      })
      .sort((a, b) => (b.closing_qty || 0) - (a.closing_qty || 0))
      .slice(0, 15);

    return { topSellingProducts: topSelling, slowMovingProducts: slowMoving };
  }, [inventorySummary, itemsLite]);

  // --- PDF Export Logic ---
  const generatePdfDoc = () => {
    const doc = new jsPDF('landscape', 'mm', 'a4');
    const pageWidth = doc.internal.pageSize.getWidth();
    
    // Company Header
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(22);
    doc.setTextColor(15, 23, 42); 
    doc.text('PAREKH GALLERIUM', 14, 20);
    
    doc.setFontSize(10);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(2, 132, 199); 
    doc.text('PREMIUM INVENTORY MANAGEMENT SYSTEM', 14, 26);
    
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(100, 116, 139);
    doc.setFontSize(9);
    doc.text('VIP Road, Raipur, Chhattisgarh - 492001', 14, 32);
    doc.text('Phone: +91 98765 43210', 14, 37);
    doc.text('Email: contact@parekhgallerium.com', 14, 42);
    
    // Report Title
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(24);
    doc.setTextColor(148, 163, 184); 
    doc.text('ITEM TRACKER', pageWidth - 14, 20, { align: 'right' });
    
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.text(`Generated:`, pageWidth - 45, 28, { align: 'right' });
    doc.setFont('helvetica', 'normal');
    doc.text(format(new Date(), 'dd-MMM-yyyy HH:mm'), pageWidth - 14, 28, { align: 'right' });

    // Item Details Box
    doc.setDrawColor(226, 232, 240);
    doc.setFillColor(248, 250, 252);
    doc.roundedRect(14, 48, pageWidth - 28, 25, 2, 2, 'FD');
    
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.setFontSize(10);
    doc.text('Selected Item Information', 18, 54);
    
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text(`Item Code: ${selectedItemCode || '-'}`, 18, 62);
    doc.text(`Description: ${selectedItemDetails?.description || '-'}`, 18, 68);
    
    doc.text(`Current Stock: ${summary.currentStock || 0}`, pageWidth / 2, 62);
    doc.text(`Total Purchased: ${summary.totalPurchased || 0}`, pageWidth / 2, 68);
    
    doc.text(`Total Sold: ${summary.totalSold || 0}`, pageWidth - 20, 62, { align: 'right' });
    doc.text(`Brand: ${selectedItemDetails?.brand || '-'}`, pageWidth - 20, 68, { align: 'right' });

    // Table
    autoTable(doc, {
      startY: 78,
      head: [['Date', 'Transaction Type', 'Party', 'Qty', 'Stock Balance', 'Remarks']],
      body: history.map(row => [
        format(new Date(row.date), 'dd-MMM-yyyy'),
        row.type || '-',
        row.vendorName || row.customerName || row.company || row.customer || '-',
        row.qty,
        row.currentStock,
        row.remarks || '-'
      ]),
      theme: 'grid',
      headStyles: { fillColor: [30, 41, 59], textColor: [255, 255, 255], fontSize: 9, fontStyle: 'bold', halign: 'center' },
      bodyStyles: { fontSize: 8, textColor: [51, 65, 85] },
      columnStyles: {
        0: { halign: 'center', cellWidth: 25 },
        1: { halign: 'center', cellWidth: 35 },
        2: { halign: 'left' },
        3: { halign: 'center', cellWidth: 20, fontStyle: 'bold' },
        4: { halign: 'center', cellWidth: 25, fontStyle: 'bold', textColor: [15, 23, 42] },
        5: { halign: 'left' }
      },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      margin: { top: 20, left: 14, right: 14, bottom: 20 },
      didDrawPage: function (data) {
        doc.setFontSize(8);
        doc.setTextColor(148, 163, 184);
        doc.text(`Page ${doc.internal.getNumberOfPages()}`, pageWidth / 2, doc.internal.pageSize.getHeight() - 10, { align: 'center' });
      }
    });

    return doc;
  };

  const handlePdfDownload = () => {
    if (!selectedItemCode) return;
    const doc = generatePdfDoc();
    doc.save(`ItemTracker_${selectedItemCode}_${format(new Date(), 'ddMMyyyy')}.pdf`);
  };

  const handlePrint = () => {
    if (!selectedItemCode) return;
    const doc = generatePdfDoc();
    const pdfUrl = doc.output('bloburl');
    window.open(pdfUrl, '_blank');
  };

  const openStockAdjustmentModal = () => {
    setStockAdjustmentForm({ type: 'add', qty: '', remark: '', reference: '', date: format(new Date(), 'yyyy-MM-dd') });
    setIsStockAdjustmentModalOpen(true);
  };

  const handleStockAdjustment = async (e) => {
    e.preventDefault();
    const rawQty = Number(stockAdjustmentForm.qty);
    if (stockAdjustmentForm.qty === '' || isNaN(rawQty) || (stockAdjustmentForm.type === 'set' ? rawQty < 0 : rawQty <= 0)) {
      toast.error('Enter a valid quantity');
      return;
    }
    if (!stockAdjustmentForm.remark.trim()) {
      toast.error('A reason/remark is required for stock adjustment');
      return;
    }

    let signedQty = 0;
    let prefix = '';
    if (stockAdjustmentForm.type === 'set') {
      const currentSys = Number(summary?.currentStock || 0);
      signedQty = rawQty - currentSys;
      if (signedQty === 0) {
        toast('Physical stock already matches System Current Qty');
        return;
      }
      prefix = `[Physical Stock Update: ${currentSys} → ${rawQty}]`;
    } else {
      signedQty = stockAdjustmentForm.type === 'deduct' ? -Math.abs(rawQty) : Math.abs(rawQty);
      prefix = stockAdjustmentForm.type === 'deduct' ? '[Stock Adjustment -]' : '[Stock Adjustment +]';
    }

    setIsSubmittingAdjustment(true);
    const res = await addStockIn({
      itemCode: selectedItemCode,
      itemName: selectedItemDetails?.ItemName || selectedItemDetails?.description || '',
      qty: signedQty,
      remark: `${prefix} ${stockAdjustmentForm.remark.trim()}`,
      reference: stockAdjustmentForm.reference,
      date: stockAdjustmentForm.date,
      addedBy: user || ''
    });
    setIsSubmittingAdjustment(false);

    if (res.success) {
      toast.success('Stock Adjustment recorded');
      setIsStockAdjustmentModalOpen(false);
      const row = res.data;
      if (row) {
        setLocalTransactions(prev => [...prev, {
          id: `stockin-${row.id}`,
          date: row.date || '',
          type: 'Stock In',
          itemCode: row.item_code,
          itemName: row.item_name || '',
          vendorName: row.added_by || '',
          qty: Number(row.qty) || 0,
          remarks: row.remark || row.reference || ''
        }]);
      }
      if (selectedItemCode) {
        fetchItemSummaryCard(selectedItemCode).then(cardRow => {
          if (cardRow) setSummaryCardRow(cardRow);
        });
      }
    } else {
      toast.error(res.error || 'Failed to record stock adjustment');
    }
  };

  const openStockInModal = () => {
    setStockInForm({ qty: '', remark: '', reference: '', date: format(new Date(), 'yyyy-MM-dd') });
    setIsStockInModalOpen(true);
  };

  const handleAddStockIn = async (e) => {
    e.preventDefault();
    if (!stockInForm.qty || Number(stockInForm.qty) <= 0) {
      toast.error('Enter a valid quantity');
      return;
    }
    if (!stockInForm.remark.trim()) {
      toast.error('A remark is required so this receipt has an audit trail');
      return;
    }

    setIsSubmittingStockIn(true);
    const res = await addStockIn({
      itemCode: selectedItemCode,
      itemName: selectedItemDetails?.ItemName || selectedItemDetails?.description || '',
      qty: stockInForm.qty,
      remark: stockInForm.remark,
      reference: stockInForm.reference,
      date: stockInForm.date,
      addedBy: user || ''
    });
    setIsSubmittingStockIn(false);

    if (res.success) {
      toast.success('Stock In recorded');
      setIsStockInModalOpen(false);
      const row = res.data;
      if (row) {
        // Optimistic update so the new receipt shows up immediately in this
        // session's history table without waiting on a full page remount.
        setLocalTransactions(prev => [...prev, {
          id: `stockin-${row.id}`,
          date: row.date || '',
          type: 'Stock In',
          itemCode: row.item_code,
          itemName: row.item_name || '',
          vendorName: row.added_by || '',
          qty: Number(row.qty) || 0,
          remarks: row.remark || row.reference || ''
        }]);
      }
    } else {
      toast.error(res.error || 'Failed to record Stock In');
    }
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 w-full h-full overflow-y-auto bg-slate-50/50 pb-12">
      
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-8">
        <div>
          <h1 className="text-2xl font-black text-slate-900 tracking-tight flex items-center gap-2">
            <PackageSearch className="text-sky-600" size={28} />
            Item Tracker
          </h1>
          <p className="text-sm text-slate-500 font-medium mt-1">Audit complete transaction history and stock movement</p>
        </div>
        
        <div className="flex gap-2 w-full sm:w-auto">
          <button 
            onClick={handlePdfDownload}
            disabled={!selectedItemCode || history.length === 0}
            className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 py-2 bg-white border border-rose-200 text-rose-600 rounded-lg hover:bg-rose-50 font-bold transition-colors disabled:opacity-50 shadow-sm"
          >
            <Download size={18} /> <span className="hidden sm:inline">Export PDF</span>
          </button>
          <button 
            onClick={handlePrint}
            disabled={!selectedItemCode || history.length === 0}
            className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 py-2 bg-sky-600 text-white rounded-lg hover:bg-sky-700 font-bold transition-colors disabled:opacity-50 shadow-sm shadow-sky-200"
          >
            <Printer size={18} /> <span className="hidden sm:inline">Print Report</span>
          </button>
        </div>
      </div>

      {/* Main Controls Panel - Single Row on Desktop */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200/80 p-3 mb-4">
        <div className="flex flex-col lg:flex-row lg:flex-nowrap items-stretch lg:items-end gap-3">
          
          {/* Item Search */}
          <div className="flex-[3] min-w-[220px] relative">
            <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">Search Item</label>
            <div className="relative">
              <SearchableDropdown
                options={itemOptions}
                value={selectedItemCode}
                onChange={(val) => handleItemSelect(val)}
                onEditOption={canEditMaster ? handleOpenEditOption : undefined}
                onDeleteOption={isAdmin ? handleOpenDeleteOption : undefined}
                isAsync
                onSearchChange={handleItemSearchChange}
                onLoadMore={handleItemOptionsLoadMore}
                hasMore={itemOptionsHasMore}
                isLoadingMore={itemOptionsLoading}
                placeholder="Type Item Code or Name..."
                className="w-full"
                height="h-[38px]"
                rounded="rounded-xl"
              />
            </div>
            {searchTerm && !selectedItemCode && (
              <p className="absolute -bottom-5 left-0 text-xs text-amber-600 font-medium whitespace-nowrap">Please select an item from the list to view history.</p>
            )}
          </div>

          {/* Date Filters */}
          <div className="flex-[3] min-w-[250px]">
            <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">Date Range</label>
            <div className="flex items-center gap-1.5">
              <input
                type="date"
                value={dateRange.start}
                onChange={(e) => setDateRange(prev => ({ ...prev, start: e.target.value }))}
                className="flex-1 min-w-0 px-2.5 h-[38px] bg-slate-50/70 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 text-xs font-medium outline-none"
              />
              <span className="text-slate-400 text-xs font-semibold">to</span>
              <input
                type="date"
                value={dateRange.end}
                onChange={(e) => setDateRange(prev => ({ ...prev, end: e.target.value }))}
                className="flex-1 min-w-0 px-2.5 h-[38px] bg-slate-50/70 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 text-xs font-medium outline-none"
              />
            </div>
          </div>

          {/* Type Filter */}
          <div className="flex-[1.5] min-w-[140px]">
            <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">Transaction Type</label>
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="w-full px-3 h-[38px] bg-slate-50/70 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 text-xs font-semibold text-slate-700 outline-none cursor-pointer"
            >
              {uniqueTypes.map(type => (
                <option key={type} value={type}>{type}</option>
              ))}
            </select>
          </div>

          {/* Clear Filters & History View Buttons */}
          <div className="flex items-center gap-2 flex-shrink-0">
            <button 
              onClick={handleClearFilters}
              title="Clear all filters"
              className="flex justify-center items-center w-[38px] h-[38px] bg-slate-50 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-colors border border-slate-200 hover:border-rose-200 shadow-sm"
            >
              <RefreshCw size={15} />
            </button>

            {selectedItemMeta?.reset_at && (
              <button
                type="button"
                onClick={() => setShowAllHistory(prev => !prev)}
                className={`h-[38px] px-3 rounded-xl text-xs font-bold border transition-all whitespace-nowrap flex items-center gap-1.5 shadow-sm ${
                  showAllHistory
                    ? 'bg-amber-500 text-white border-amber-600 shadow-amber-200'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
                title={showAllHistory ? 'Showing all historical records (including pre-stock reset)' : 'Showing records since stock reset date'}
              >
                <Clock size={14} />
                <span>{showAllHistory ? 'All History' : 'Since Reset'}</span>
              </button>
            )}
          </div>
          
        </div>
      </div>

      {/* Item Information & Summary Cards */}
      {selectedItemCode && (
        <>
          {selectedItemDetails && (
            <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-4 mb-6 flex items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                {(() => {
                  const itemImg = selectedItemDetails.Thumbnail || selectedItemDetails.product_image_supabase_url || selectedItemDetails.product_image_url;
                  return itemImg ? (
                    <img
                      src={itemImg}
                      alt={selectedItemDetails.ItemName || selectedItemCode}
                      className="w-14 h-14 rounded-lg object-cover border border-slate-200 bg-slate-50 shrink-0"
                    />
                  ) : (
                    <div className="p-3 bg-sky-50 rounded-lg shrink-0">
                      <Box size={24} className="text-sky-600" />
                    </div>
                  );
                })()}
                <div>
                  <h3 className="text-lg font-black text-slate-800">{selectedItemDetails.ItemName || selectedItemDetails.description || 'Unknown Item'}</h3>
                  <div className="flex items-center gap-4 mt-1 text-sm text-slate-500 font-medium">
                    <span className="flex items-center gap-1"><Hash size={14} /> {selectedItemCode}</span>
                    {(selectedItemDetails.BrandName || selectedItemDetails.brand) && <span className="flex items-center gap-1"><Filter size={14} /> {selectedItemDetails.BrandName || selectedItemDetails.brand}</span>}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setIsAllocationsModalOpen(true)}
                  className="flex-shrink-0 flex items-center gap-2 px-4 py-2.5 bg-amber-600 text-white rounded-lg hover:bg-amber-700 font-bold text-sm transition-colors shadow-sm shadow-amber-200 cursor-pointer"
                >
                  <Layers size={16} /> <span className="hidden sm:inline">View Allocations</span>
                </button>
                <button
                  onClick={openStockAdjustmentModal}
                  className="flex-shrink-0 flex items-center gap-2 px-4 py-2.5 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 font-bold text-sm transition-colors shadow-sm shadow-emerald-200 cursor-pointer"
                >
                  <SlidersHorizontal size={16} /> <span className="hidden sm:inline">Stock Adjustment</span>
                </button>
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8 gap-3 mb-5">
            {/* Opening Qty */}
            <div className="bg-white p-3.5 rounded-2xl shadow-sm border border-slate-200/80 hover:border-slate-300 hover:shadow-md transition-all flex flex-col justify-between">
              <div className="flex items-center justify-between gap-1.5 mb-2">
                <span className="text-[10px] font-bold text-slate-600 uppercase tracking-wider truncate">Opening Qty</span>
                <div className="w-7 h-7 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center flex-shrink-0">
                  <Layers size={14} />
                </div>
              </div>
              <p className="text-xl font-black text-slate-800 tracking-tight">{summary.openingStock ?? 0}</p>
            </div>
            
            {/* Purchase Qty */}
            <div className="bg-emerald-50/40 p-3.5 rounded-2xl shadow-sm border border-emerald-200/80 hover:border-emerald-300 hover:shadow-md transition-all flex flex-col justify-between">
              <div className="flex items-center justify-between gap-1.5 mb-2">
                <span className="text-[10px] font-bold text-emerald-700 uppercase tracking-wider truncate">Purchase Qty</span>
                <div className="w-7 h-7 rounded-lg bg-emerald-100/80 text-emerald-600 flex items-center justify-center flex-shrink-0">
                  <TrendingUp size={14} />
                </div>
              </div>
              <p className="text-xl font-black text-emerald-700 tracking-tight">{summary.totalPurchased ?? 0}</p>
            </div>

            {/* Stock Adj. Qty */}
            <div className="bg-indigo-50/40 p-3.5 rounded-2xl shadow-sm border border-indigo-200/80 hover:border-indigo-300 hover:shadow-md transition-all flex flex-col justify-between">
              <div className="flex items-center justify-between gap-1.5 mb-2">
                <span className="text-[10px] font-bold text-indigo-700 uppercase tracking-wider truncate" title="Stock Adjustment Qty">Stock Adj. Qty</span>
                <div className="w-7 h-7 rounded-lg bg-indigo-100/80 text-indigo-600 flex items-center justify-center flex-shrink-0">
                  <PackagePlus size={14} />
                </div>
              </div>
              <p className="text-xl font-black text-indigo-700 tracking-tight">{summary.totalStockIn ?? 0}</p>
            </div>

            {/* Sales Qty */}
            <div className="bg-rose-50/40 p-3.5 rounded-2xl shadow-sm border border-rose-200/80 hover:border-rose-300 hover:shadow-md transition-all flex flex-col justify-between">
              <div className="flex items-center justify-between gap-1.5 mb-2">
                <span className="text-[10px] font-bold text-rose-700 uppercase tracking-wider truncate">Sales Qty</span>
                <div className="w-7 h-7 rounded-lg bg-rose-100/80 text-rose-600 flex items-center justify-center flex-shrink-0">
                  <TrendingDown size={14} />
                </div>
              </div>
              <p className="text-xl font-black text-rose-700 tracking-tight">{summary.totalSold ?? 0}</p>
            </div>

            {/* Purchase Return Qty */}
            <div className="bg-amber-50/40 p-3.5 rounded-2xl shadow-sm border border-amber-200/80 hover:border-amber-300 hover:shadow-md transition-all flex flex-col justify-between">
              <div className="flex items-center justify-between gap-1.5 mb-2">
                <span className="text-[10px] font-bold text-amber-700 uppercase tracking-wider truncate">Pur Return Qty</span>
                <div className="w-7 h-7 rounded-lg bg-amber-100/80 text-amber-600 flex items-center justify-center flex-shrink-0">
                  <TrendingDown size={14} />
                </div>
              </div>
              <p className="text-xl font-black text-amber-700 tracking-tight">{summary.totalPurchaseReturn ?? 0}</p>
            </div>

            {/* Sales Return Qty */}
            <div className="bg-teal-50/40 p-3.5 rounded-2xl shadow-sm border border-teal-200/80 hover:border-teal-300 hover:shadow-md transition-all flex flex-col justify-between">
              <div className="flex items-center justify-between gap-1.5 mb-2">
                <span className="text-[10px] font-bold text-teal-700 uppercase tracking-wider truncate">Return Memo</span>
                <div className="w-7 h-7 rounded-lg bg-teal-100/80 text-teal-600 flex items-center justify-center flex-shrink-0">
                  <TrendingUp size={14} />
                </div>
              </div>
              <p className="text-xl font-black text-teal-700 tracking-tight">{summary.totalSalesReturn ?? 0}</p>
            </div>

            {/* Allocated Qty */}
            <div className="bg-purple-50/40 p-3.5 rounded-2xl shadow-sm border border-purple-200/80 hover:border-purple-300 hover:shadow-md transition-all cursor-pointer flex flex-col justify-between" onClick={() => setIsAllocationsModalOpen(true)}>
              <div className="flex items-center justify-between gap-1.5 mb-2">
                <span className="text-[10px] font-bold text-purple-700 uppercase tracking-wider truncate">Allocated Qty</span>
                <div className="w-7 h-7 rounded-lg bg-purple-100/80 text-purple-600 flex items-center justify-center flex-shrink-0">
                  <Layers size={14} />
                </div>
              </div>
              <p className="text-xl font-black text-purple-700 tracking-tight">{summary.totalAllocated ?? 0}</p>
            </div>

            {/* Current Qty */}
            <div className="bg-sky-50/40 p-3.5 rounded-2xl shadow-sm border border-sky-200/80 hover:border-sky-300 hover:shadow-md transition-all flex flex-col justify-between">
              <div className="flex items-center justify-between gap-1.5 mb-2">
                <span className="text-[10px] font-bold text-sky-700 uppercase tracking-wider truncate">Current Qty</span>
                <div className="w-7 h-7 rounded-lg bg-sky-100/80 text-sky-600 flex items-center justify-center flex-shrink-0">
                  <Box size={14} />
                </div>
              </div>
              <p className={`text-xl font-black tracking-tight ${summary.currentStock < 0 ? 'text-rose-600' : summary.currentStock === 0 ? 'text-slate-400' : 'text-sky-700'}`}>
                {summary.currentStock ?? 0}
              </p>
            </div>
          </div>

          {/* Master Item Remarks */}
          {selectedItemDetails?.Remarks && selectedItemDetails.Remarks.length > 0 && (
            <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-4 mb-6">
              <h4 className="text-sm font-black text-slate-800 uppercase tracking-wider mb-3">Item Remarks History</h4>
              <div className="space-y-2 max-h-40 overflow-y-auto pr-2">
                {selectedItemDetails.Remarks.map((rmk, idx) => (
                  <div key={idx} className="bg-slate-50 p-3 rounded-lg border border-slate-100 text-xs shadow-sm">
                    <div className="flex justify-between items-center mb-1">
                      <span className="font-bold text-slate-500 uppercase tracking-wider text-[10px]">{new Date(rmk.date).toLocaleDateString()} {new Date(rmk.date).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}</span>
                    </div>
                    <p className="text-slate-700 whitespace-pre-wrap leading-relaxed font-medium">{rmk.text}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Timeline / Data Table */}
          <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
            <div className="overflow-x-auto overflow-y-auto max-h-[60vh]">
              <table className="w-full text-center text-sm">
                <thead className="sticky top-0 z-10">
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold uppercase tracking-wider text-xs">
                    <th className="px-6 py-4 text-center">Date</th>
                    <th className="px-6 py-4 text-center">Type</th>
                    <th className="px-6 py-4 text-center">Party</th>
                    <th className="px-6 py-4 text-center">Qty</th>
                    <th className="px-6 py-4 text-center">Remarks/Ref</th>
                  </tr>
                </thead>
                 <tbody className="divide-y divide-slate-100">
                  {isLoadingHistory ? (
                    <tr>
                      <td colSpan="5" className="px-6 py-12 text-center text-slate-500">
                        <div className="flex flex-col items-center gap-2">
                          <RefreshCw size={28} className="text-sky-500 animate-spin" />
                          <p className="font-medium">Loading transaction history...</p>
                        </div>
                      </td>
                    </tr>
                  ) : history.length > 0 ? (
                    history.map((tx, idx) => {
                      const typeL = (tx.type || '').toLowerCase();
                      const badgeColor = typeL === 'purchase' ? 'bg-emerald-100 text-emerald-700 border border-emerald-200'
                        : typeL === 'stock in' ? 'bg-indigo-100 text-indigo-700 border border-indigo-200'
                        : typeL === 'purchase order' ? 'bg-cyan-100 text-cyan-700 border border-cyan-200'
                        : typeL === 'purchase return' ? 'bg-amber-100 text-amber-700 border border-amber-200'
                        : (typeL === 'sales invoice' || typeL === 'billing memo') ? 'bg-rose-100 text-rose-700 border border-rose-200'
                        : (typeL === 'sales order' || typeL === 'quotation') ? 'bg-pink-100 text-pink-700 border border-pink-200'
                        : (typeL === 'return memo' || typeL === 'sales return') ? 'bg-teal-100 text-teal-700 border border-teal-200'
                        : 'bg-sky-100 text-sky-700 border border-sky-200';
                      
                      return (
                        <tr key={idx} className="hover:bg-slate-50/50 transition-colors">
                          <td className="px-6 py-3 whitespace-nowrap text-slate-600 font-medium text-center">
                            {tx.date ? format(new Date(tx.date), 'dd-MMM-yyyy') : '-'}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap text-center">
                            <span className={`px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider ${badgeColor}`}>
                              {typeL === 'stock in' ? 'Stock Adjustment' : (tx.type || 'Unknown')}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-center">
                            <div className="font-semibold text-slate-800 text-sm">{tx.vendorName || '-'}</div>
                            {tx.itemName && <div className="text-slate-400 text-xs mt-0.5 truncate max-w-[180px] mx-auto">{tx.itemName}</div>}
                          </td>
                          <td className="px-4 py-3 text-center">
                            <span className="font-bold text-slate-800 text-sm">
                              {tx.qty !== undefined && tx.qty !== null ? tx.qty : 0}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-center">
                            <span className="text-sky-600 font-semibold text-xs bg-sky-50 px-2 py-1 rounded">
                              {tx.remarks || '-'}
                            </span>
                          </td>
                        </tr>
                      );
                    })
                  ) : (
                    <tr>
                      <td colSpan="5" className="px-6 py-12 text-center text-slate-500">
                        <div className="flex flex-col items-center gap-2">
                          <PackageSearch size={32} className="text-slate-300" />
                          <p className="font-medium">No transactions found for this item with current filters.</p>
                        </div>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* Empty State / Analytics Dashboard */}
      {/* Empty State / Analytics Dashboard */}
      {!selectedItemCode && (
        <div className="mt-4 flex flex-col items-center w-full">

          {/* Original Empty State */}
          {activeAnalyticsView === 'none' && (
            <div className="flex flex-col items-center justify-center text-slate-400 mt-4">
              <div className="w-24 h-24 bg-slate-100 rounded-full flex items-center justify-center mb-4">
                <PackageSearch size={40} className="text-slate-300" />
              </div>
              <h2 className="text-xl font-bold text-slate-600 mb-2">Track Item History</h2>
              <p className="text-sm font-medium text-center max-w-md">
                Search and select an item code above to view its complete chronological transaction history, stock movements, and export detailed audit reports.
              </p>
            </div>
          )}

          {/* Top Selling Products Table */}
          {activeAnalyticsView === 'top' && (
            <div className="w-full bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden animate-in fade-in slide-in-from-bottom-4 duration-300">
              <div className="p-5 border-b border-slate-100 flex items-center gap-3 bg-sky-50/50">
                <div className="w-10 h-10 rounded-xl bg-sky-100 text-sky-600 flex items-center justify-center">
                  <TrendingUp size={20} />
                </div>
                <div>
                  <h3 className="text-sm font-black text-slate-800 uppercase tracking-widest">Top Selling Products</h3>
                  <p className="text-[10px] text-slate-500 font-medium uppercase tracking-wider">Based on total sales quantity</p>
                </div>
              </div>
              <div className="p-0 overflow-y-auto max-h-[60vh] relative">
                <table className="w-full text-left text-xs whitespace-nowrap">
                  <thead className="bg-slate-50 text-slate-500 font-bold uppercase sticky top-0 z-10 shadow-sm">
                    <tr>
                      <th className="px-4 py-3 border-b border-slate-100">Item Name</th>
                      <th className="px-4 py-3 border-b border-slate-100">Brand</th>
                      <th className="px-4 py-3 border-b border-slate-100 text-center">Sales Qty</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {topSellingProducts.length > 0 ? topSellingProducts.map((p, i) => (
                      <tr key={i} className="hover:bg-slate-50/50 transition-colors">
                        <td className="px-4 py-3">
                          <div className="font-bold text-slate-700 whitespace-normal line-clamp-1">{p.item_name || p.item_code}</div>
                          <div className="flex flex-wrap items-center gap-2 mt-0.5">
                            <span className="text-[10px] text-slate-400 font-medium">{p.item_code}</span>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          {p.brand ? <span className="text-[11px] font-bold text-slate-600 uppercase tracking-wider">{p.brand}</span> : <span className="text-slate-300">-</span>}
                        </td>
                        <td className="px-4 py-3 text-center">
                          <span className="inline-block bg-sky-100 text-sky-700 font-black px-2 py-1 rounded text-xs">{p.sales_qty || 0}</span>
                        </td>
                      </tr>
                    )) : (
                      <tr><td colSpan="2" className="px-4 py-8 text-center text-slate-400">No data available</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Slow Moving Products Table */}
          {activeAnalyticsView === 'slow' && (
            <div className="w-full bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden animate-in fade-in slide-in-from-bottom-4 duration-300">
              <div className="p-5 border-b border-slate-100 flex items-center gap-3 bg-rose-50/50">
                <div className="w-10 h-10 rounded-xl bg-rose-100 text-rose-600 flex items-center justify-center">
                  <TrendingDown size={20} />
                </div>
                <div>
                  <h3 className="text-sm font-black text-slate-800 uppercase tracking-widest">Slow Moving Products</h3>
                  <p className="text-[10px] text-slate-500 font-medium uppercase tracking-wider">High Stock, Low Sales (&le; 15%)</p>
                </div>
              </div>
              <div className="p-0 overflow-y-auto max-h-[60vh] relative">
                <table className="w-full text-left text-xs whitespace-nowrap">
                  <thead className="bg-slate-50 text-slate-500 font-bold uppercase sticky top-0 z-10 shadow-sm">
                    <tr>
                      <th className="px-4 py-3 border-b border-slate-100">Item Name</th>
                      <th className="px-4 py-3 border-b border-slate-100">Brand</th>
                      <th className="px-4 py-3 border-b border-slate-100 text-center">Current Stock</th>
                      <th className="px-4 py-3 border-b border-slate-100 text-center">Sales Qty</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {slowMovingProducts.length > 0 ? slowMovingProducts.map((p, i) => (
                      <tr key={i} className="hover:bg-slate-50/50 transition-colors">
                        <td className="px-4 py-3">
                          <div className="font-bold text-slate-700 whitespace-normal line-clamp-1">{p.item_name || p.item_code}</div>
                          <div className="flex flex-wrap items-center gap-2 mt-0.5">
                            <span className="text-[10px] text-slate-400 font-medium">{p.item_code}</span>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          {p.brand ? <span className="text-[11px] font-bold text-slate-600 uppercase tracking-wider">{p.brand}</span> : <span className="text-slate-300">-</span>}
                        </td>
                        <td className="px-4 py-3 text-center">
                          <span className="inline-block bg-rose-100 text-rose-700 font-black px-2 py-1 rounded text-xs">{p.closing_qty || 0}</span>
                        </td>
                        <td className="px-4 py-3 text-center font-bold text-slate-500">
                          {p.sales_qty || 0}
                        </td>
                      </tr>
                    )) : (
                      <tr><td colSpan="3" className="px-4 py-8 text-center text-slate-400">No data available</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Add Stock In Modal */}
      {isStockInModalOpen && (
        <ModalForm
          isOpen={isStockInModalOpen}
          onClose={() => setIsStockInModalOpen(false)}
          title="Add Stock In"
          onSubmit={handleAddStockIn}
          submitText={isSubmittingStockIn ? 'Saving...' : 'Save Stock In'}
          maxWidth="max-w-md"
        >
          <div className="space-y-4 pt-2">
            <div className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm">
              <span className="text-slate-400 uppercase text-[10px] tracking-wider font-bold block mb-0.5">Item</span>
              <span className="font-bold text-slate-800">{selectedItemCode} — {selectedItemDetails?.ItemName || selectedItemDetails?.description || ''}</span>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1 uppercase tracking-wider">Quantity Received *</label>
              <input
                type="number"
                min="0.01"
                step="0.01"
                required
                autoFocus
                value={stockInForm.qty}
                onChange={(e) => setStockInForm({ ...stockInForm, qty: e.target.value })}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-4 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all"
                placeholder="e.g. 20"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1 uppercase tracking-wider">Date</label>
              <input
                type="date"
                value={stockInForm.date}
                onChange={(e) => setStockInForm({ ...stockInForm, date: e.target.value })}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-4 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1 uppercase tracking-wider">Remark *</label>
              <input
                type="text"
                required
                value={stockInForm.remark}
                onChange={(e) => setStockInForm({ ...stockInForm, remark: e.target.value })}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-4 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all"
                placeholder="e.g. Stock received without invoice, physical count correction..."
              />
              <p className="text-[10px] text-slate-400 mt-1">Required — explains where this stock came from, since it isn't tied to a Purchase entry.</p>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1 uppercase tracking-wider">Reference (Optional)</label>
              <input
                type="text"
                value={stockInForm.reference}
                onChange={(e) => setStockInForm({ ...stockInForm, reference: e.target.value })}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-4 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all"
                placeholder="e.g. challan number, courier ref..."
              />
            </div>
          </div>
        </ModalForm>
      )}

      {/* Stock Adjustment Modal */}
      {isStockAdjustmentModalOpen && (
        <ModalForm
          isOpen={isStockAdjustmentModalOpen}
          onClose={() => setIsStockAdjustmentModalOpen(false)}
          title="Stock Adjustment"
          onSubmit={handleStockAdjustment}
          submitText={isSubmittingAdjustment ? 'Saving...' : 'Save Adjustment'}
          maxWidth="max-w-md"
        >
          <div className="space-y-4 pt-2">
            <div className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm">
              <span className="text-slate-400 uppercase text-[10px] tracking-wider font-bold block mb-0.5">Item</span>
              <span className="font-bold text-slate-800">{selectedItemCode} — {selectedItemDetails?.ItemName || selectedItemDetails?.description || ''}</span>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1 uppercase tracking-wider">Adjustment Type *</label>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => setStockAdjustmentForm({ ...stockAdjustmentForm, type: 'add' })}
                  className={`py-2 px-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                    stockAdjustmentForm.type === 'add'
                      ? 'bg-emerald-50 border-emerald-500 text-emerald-700 ring-2 ring-emerald-500/20'
                      : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  + Add Stock
                </button>
                <button
                  type="button"
                  onClick={() => setStockAdjustmentForm({ ...stockAdjustmentForm, type: 'deduct' })}
                  className={`py-2 px-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                    stockAdjustmentForm.type === 'deduct'
                      ? 'bg-rose-50 border-rose-500 text-rose-700 ring-2 ring-rose-500/20'
                      : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  - Deduct Stock
                </button>
                <button
                  type="button"
                  onClick={() => setStockAdjustmentForm({ ...stockAdjustmentForm, type: 'set' })}
                  className={`py-2 px-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                    stockAdjustmentForm.type === 'set'
                      ? 'bg-sky-50 border-sky-500 text-sky-700 ring-2 ring-sky-500/20'
                      : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  Set Current Qty
                </button>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                  {stockAdjustmentForm.type === 'set' ? 'Actual Physical Qty *' : 'Quantity *'}
                </label>
                {stockAdjustmentForm.type === 'set' && (
                  <span className="text-[11px] font-bold text-sky-600">
                    System Current Qty: {summary?.currentStock ?? 0}
                  </span>
                )}
              </div>
              <input
                type="number"
                min={stockAdjustmentForm.type === 'set' ? '0' : '0.01'}
                step="0.01"
                required
                autoFocus
                value={stockAdjustmentForm.qty}
                onChange={(e) => setStockAdjustmentForm({ ...stockAdjustmentForm, qty: e.target.value })}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-4 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all"
                placeholder={stockAdjustmentForm.type === 'set' ? 'Enter actual physical stock...' : 'e.g. 5'}
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1 uppercase tracking-wider">Date *</label>
              <input
                type="date"
                required
                value={stockAdjustmentForm.date}
                onChange={(e) => setStockAdjustmentForm({ ...stockAdjustmentForm, date: e.target.value })}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-4 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1 uppercase tracking-wider">Reason / Remark *</label>
              <input
                type="text"
                required
                value={stockAdjustmentForm.remark}
                onChange={(e) => setStockAdjustmentForm({ ...stockAdjustmentForm, remark: e.target.value })}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-4 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all"
                placeholder="e.g. Damaged stock, physical count mismatch..."
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1 uppercase tracking-wider">Reference (Optional)</label>
              <input
                type="text"
                value={stockAdjustmentForm.reference}
                onChange={(e) => setStockAdjustmentForm({ ...stockAdjustmentForm, reference: e.target.value })}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-4 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all"
                placeholder="e.g. audit ref, slip number..."
              />
            </div>
          </div>
        </ModalForm>
      )}

      {/* View Allocations Modal */}
      <ViewAllocationsModal
        isOpen={isAllocationsModalOpen}
        onClose={() => setIsAllocationsModalOpen(false)}
        itemCode={selectedItemCode}
        itemName={selectedItemDetails?.ItemName || selectedItemDetails?.description || ''}
      />

      {/* Edit Product Modal */}
      {isEditModalOpen && (
        <ModalForm
          isOpen={isEditModalOpen}
          onClose={() => setIsEditModalOpen(false)}
          title="Edit Product Details"
          onSubmit={handleUpdateItem}
          submitText={isSubmittingEdit ? 'Saving...' : 'Save Changes'}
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
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm font-bold text-slate-800 focus:outline-none focus:ring-4 focus:ring-sky-500/20 focus:border-sky-500 transition-all font-mono"
                placeholder="Item Code"
              />
            </div>
            
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1 uppercase tracking-wider">Item Name *</label>
              <input
                type="text"
                required
                value={editFormData.ItemName}
                onChange={(e) => setEditFormData({ ...editFormData, ItemName: e.target.value })}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-4 focus:ring-sky-500/20 focus:border-sky-500 transition-all font-medium"
                placeholder="Item Name"
              />
            </div>

            <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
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
                    {showBrandInput ? 'List' : 'Custom'}
                  </button>
                </div>
                {showBrandInput ? (
                  <input
                    type="text"
                    required
                    value={editFormData.BrandName}
                    onChange={(e) => setEditFormData({ ...editFormData, BrandName: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-4 focus:ring-sky-500/20 focus:border-sky-500 transition-all"
                    placeholder="Enter brand name..."
                  />
                ) : (
                  <select
                    value={editFormData.BrandName}
                    onChange={(e) => setEditFormData({ ...editFormData, BrandName: e.target.value })}
                    required
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-4 focus:ring-sky-500/20 focus:border-sky-500 transition-all"
                  >
                    <option value="">Select a brand *</option>
                    {(brands || []).map((b, idx) => {
                      const bName = typeof b === 'string' ? b : (b.name || b.BrandName);
                      return <option key={idx} value={bName}>{bName}</option>;
                    })}
                  </select>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1 uppercase tracking-wider">Unit Price (MRP)</label>
                <div className="relative">
                  <span className="absolute left-3 top-[11px] text-slate-500 font-bold text-sm">₹</span>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={editFormData.MRP}
                    onChange={(e) => setEditFormData({ ...editFormData, MRP: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-7 pr-3 py-2.5 text-sm focus:outline-none focus:ring-4 focus:ring-sky-500/20 focus:border-sky-500 transition-all font-medium"
                    placeholder="0.00"
                  />
                </div>
              </div>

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
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1 uppercase tracking-wider">Category</label>
                <input
                  type="text"
                  value={editFormData.Category || ''}
                  onChange={(e) => setEditFormData({ ...editFormData, Category: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs focus:outline-none focus:ring-4 focus:ring-sky-500/20 focus:border-sky-500 transition-all"
                  placeholder="e.g. Sanitary, Faucet"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1 uppercase tracking-wider">Sub Category</label>
                <input
                  type="text"
                  value={editFormData.SubCategory || ''}
                  onChange={(e) => setEditFormData({ ...editFormData, SubCategory: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs focus:outline-none focus:ring-4 focus:ring-sky-500/20 focus:border-sky-500 transition-all"
                  placeholder="e.g. Hand Shower, Basin"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1 uppercase tracking-wider">Series</label>
                <input
                  type="text"
                  value={editFormData.Series || ''}
                  onChange={(e) => setEditFormData({ ...editFormData, Series: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs focus:outline-none focus:ring-4 focus:ring-sky-500/20 focus:border-sky-500 transition-all"
                  placeholder="e.g. G Series"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1 uppercase tracking-wider">Finish</label>
                <input
                  type="text"
                  value={editFormData.Finish || ''}
                  onChange={(e) => setEditFormData({ ...editFormData, Finish: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs focus:outline-none focus:ring-4 focus:ring-sky-500/20 focus:border-sky-500 transition-all"
                  placeholder="e.g. Chrome, Matte Black"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1 uppercase tracking-wider">Opening Stock</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={editFormData.StockQty || ''}
                  onChange={(e) => setEditFormData({ ...editFormData, StockQty: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-4 focus:ring-sky-500/20 focus:border-sky-500 transition-all font-medium"
                  placeholder="0"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1 uppercase tracking-wider">HSN Code</label>
                <input
                  type="text"
                  value={editFormData.HSN || ''}
                  onChange={(e) => setEditFormData({ ...editFormData, HSN: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-4 focus:ring-sky-500/20 focus:border-sky-500 transition-all"
                  placeholder="e.g. 69101000"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1 uppercase tracking-wider">Product Image (Optional)</label>
              <div className="flex items-center gap-3">
                <div className="w-16 h-16 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-400 flex-shrink-0 overflow-hidden">
                  {editFormData.ImageURL ? (
                    <img src={editFormData.ImageURL} alt="Preview" className="w-full h-full object-cover" />
                  ) : (
                    <ImageIcon size={22} />
                  )}
                </div>
                <input
                  type="text"
                  value={editFormData.ImageURL}
                  onChange={(e) => setEditFormData({ ...editFormData, ImageURL: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-4 focus:ring-sky-500/20 focus:border-sky-500 transition-all"
                  placeholder="Paste Image URL here..."
                />
              </div>
            </div>
          </div>
        </ModalForm>
      )}

      {/* Delete Item Confirmation Modal (Admin only) */}
      {itemToDelete && createPortal(
        <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-100 space-y-4">
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-2xl bg-rose-50 border border-rose-100 text-rose-600 flex items-center justify-center flex-shrink-0">
                <AlertTriangle size={24} />
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="text-base font-bold text-slate-900">Delete Item Permanently</h3>
                <p className="text-xs text-slate-500 mt-1">
                  Are you sure you want to delete this item? It will be permanently removed from the database!
                </p>
              </div>
            </div>

            <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-3 text-xs space-y-1.5">
              <div className="flex justify-between items-center">
                <span className="text-slate-500 font-semibold">Item Code:</span>
                <span className="font-mono font-bold text-slate-800">{itemToDelete.ItemCode}</span>
              </div>
              <div className="flex justify-between items-start gap-2">
                <span className="text-slate-500 font-semibold shrink-0">Item Name:</span>
                <span className="font-bold text-slate-800 text-right truncate">{itemToDelete.ItemName}</span>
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

    </div>
  );
}
