import React, { useState, useEffect, useMemo, useRef } from 'react';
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
  Plus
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

/**
 * LEGACY BACKUP FILE: ItemTracker.legacyBackup.jsx
 * This file contains the exact original implementation of ItemTracker
 * which dynamically calculates summary card values from memory/tables.
 */
export default function ItemTrackerLegacyBackup() {
  const {
    itemsLite, fetchItemsLite, inventorySummary, fetchInventorySummary, isLoading,
    addStockIn, fetchItemsPage, getItemsByCodes
  } = useDataStore();
  const { user } = useAuth();
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedItemCode, setSelectedItemCode] = useState('');
  const [selectedItemMeta, setSelectedItemMeta] = useState(null);
  const [localTransactions, setLocalTransactions] = useState([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState(true);
  const [isStockInModalOpen, setIsStockInModalOpen] = useState(false);
  const [isAllocationsModalOpen, setIsAllocationsModalOpen] = useState(false);
  const [isSubmittingStockIn, setIsSubmittingStockIn] = useState(false);
  const [stockInForm, setStockInForm] = useState({ qty: '', remark: '', reference: '', date: '' });

  // Item search dropdown: paginated + server-searched instead of loading the
  // whole ~20k-item catalog into the dropdown up front.
  const ITEM_OPTIONS_PAGE_SIZE = 30;
  const [itemOptions, setItemOptions] = useState([]);
  const [itemOptionsQuery, setItemOptionsQuery] = useState('');
  const [itemOptionsPageNum, setItemOptionsPageNum] = useState(1);
  const [itemOptionsHasMore, setItemOptionsHasMore] = useState(true);
  const [itemOptionsLoading, setItemOptionsLoading] = useState(false);
  const itemSearchDebounceRef = useRef(null);

  const loadItemOptions = async (query, page, append) => {
    setItemOptionsLoading(true);
    try {
      const { data, count } = await fetchItemsPage({
        page,
        limit: ITEM_OPTIONS_PAGE_SIZE,
        searchQuery: query,
        selectFields: 'id, ItemCode, ItemName'
      });
      const mapped = data.map(i => ({ value: i.ItemCode, label: `${i.ItemCode} - ${i.ItemName}` }));
      setItemOptions(prev => append ? [...prev, ...mapped] : mapped);
      setItemOptionsHasMore(page * ITEM_OPTIONS_PAGE_SIZE < count);
      setItemOptionsPageNum(page);
    } finally {
      setItemOptionsLoading(false);
    }
  };

  const handleItemSearchChange = (query) => {
    setItemOptionsQuery(query);

    if (itemSearchDebounceRef.current) clearTimeout(itemSearchDebounceRef.current);

    itemSearchDebounceRef.current = setTimeout(() => {
      // min length gate = 3 (but allow empty string through, to reset to unfiltered view)
      if (query.length === 0 || query.length >= 3) {
        loadItemOptions(query, 1, false);
      }
    }, 300);
  };

  const handleItemOptionsLoadMore = () => {
    if (itemOptionsLoading || !itemOptionsHasMore) return;
    loadItemOptions(itemOptionsQuery, itemOptionsPageNum + 1, true);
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

  useEffect(() => {
    if (activeAnalyticsView !== 'none') fetchItemsLite();
  }, [activeAnalyticsView, fetchItemsLite]);

  useEffect(() => {
    if (!selectedItemCode) {
      setLocalTransactions([]);
      setSelectedItemMeta(null);
      setIsLoadingHistory(false);
      return;
    }

    let cancelled = false;
    setIsLoadingHistory(true);

    const fetchItemHistory = async () => {
      try {
        const [
          quotations, invoices, salesReturns,
          purchases, purchaseOrders, purchaseReturns, stockIns,
          itemMetaRows
        ] = await Promise.all([
          getQuotationsByItemCode(selectedItemCode),
          getInvoicesByItemCode(selectedItemCode),
          getSalesReturnsByItemCode(selectedItemCode),
          getPurchasesByItemCode(selectedItemCode),
          getPurchaseOrdersByItemCode(selectedItemCode),
          getPurchaseReturnsByItemCode(selectedItemCode),
          getStockInsByItemCode(selectedItemCode),
          getItemsByCodes([selectedItemCode])
        ]);

        if (!cancelled) setSelectedItemMeta(itemMetaRows?.[0] || null);

        const mapped = [];

        const extractFrom = (records, type, getParty, getRef, getItemsList) => {
          (records || []).forEach(record => {
            let itemsList = getItemsList(record);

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
              const recRemarks = record.remarks || record.remark || record.notes || record.note || item.remarks || item.remark || '';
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

        extractFrom(quotations, 'Quotation',
          r => r.customerName || r.customer || r.company || '',
          r => r.quotationNo || r.docNo || r.id || '',
          r => r.items || r.details?.items || []
        );

        extractFrom(invoices, 'Billing Memo',
          r => r.customerName || r.customer || r.company || '',
          r => r.invoiceNo || r.docNo || r.id || '',
          r => r.items || r.details?.items || []
        );

        extractFrom(salesReturns, 'Return Memo',
          r => r.customerName || r.customer || r.company || '',
          r => r.SalesReturnNo || r.return_no || r.docNo || r.id || '',
          r => r.items || r.details?.items || []
        );

        extractFrom(purchases, 'Purchase',
          r => r.vendorName || r.vendor || r.company || '',
          r => r.purchaseNo || r.docNo || r.id || '',
          r => r.details?.items || r.items || []
        );

        extractFrom(purchaseOrders, 'Purchase Order',
          r => r.vendorName || r.vendor || r.company || '',
          r => r.purchaseOrderNo || r.docNo || r.id || '',
          r => r.details?.items || r.items || []
        );

        extractFrom(purchaseReturns, 'Purchase Return',
          r => r.vendorName || r.vendor || r.company || '',
          r => r.purchaseReturnNo || r.docNo || r.id || '',
          r => r.details?.items || r.items || []
        );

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

  const allTransactions = useMemo(() => {
    return localTransactions;
  }, [localTransactions]);

  const trackerData = useMemo(() => {
    if (!selectedItemCode) return { history: [], summary: {} };

    let itemTx = allTransactions.filter(t => t.itemCode?.toLowerCase() === selectedItemCode.toLowerCase());
    
    if (selectedItemMeta?.reset_at) {
      const resetTime = new Date(selectedItemMeta.reset_at).getTime();
      itemTx = itemTx.filter(t => {
        const txTime = t.createdAt || t.date ? new Date(t.createdAt || t.date).getTime() : 0;
        return txTime >= resetTime;
      });
    }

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

    const sortedTx = [...itemTx].sort((a, b) => new Date(a.date) - new Date(b.date));
    
    let balance = 0;
    let totalPurchased = 0;
    let totalSold = 0;
    let totalStockIn = 0;

    const enriched = sortedTx.map(tx => {
      const qty = Number(tx.qty || 0);
      let change = 0;
      const type = (tx.type || '').toLowerCase();

      const isPurchase = type === 'purchase';
      const isPurchaseOrder = type === 'purchase order';
      const isPurchaseReturn = type === 'purchase return' || type === 'purchase_return';
      const isSalesInvoice = type === 'sales invoice' || type === 'sales' || type === 'billing memo';
      const isSalesOrder = type === 'sales order' || type === 'quotation';
      const isSalesReturn = type === 'return memo' || type === 'sales_return';
      const isStockIn = type === 'stock in';

      if (isPurchase) {
        change = qty;
        totalPurchased += qty;
      } else if (isStockIn) {
        change = qty;
        totalStockIn += qty;
      } else if (isPurchaseOrder) {
        change = 0;
      } else if (isPurchaseReturn) {
        change = -qty;
        totalPurchased = Math.max(0, totalPurchased - qty);
      } else if (isSalesInvoice) {
        change = -qty;
        totalSold += qty;
      } else if (isSalesOrder) {
        change = 0;
      } else if (isSalesReturn) {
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
    
    enriched.reverse();

    let filtered = enriched;
    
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

    const openingStockVal = itemDetails
      ? Number(itemDetails.opening_qty ?? itemDetails.OpeningQty ?? itemDetails.openingQty ?? 0)
      : 0;

    const purchaseQtyVal = dbSummary.purchase_qty !== undefined
      ? Number((dbSummary.purchase_qty || 0).toFixed(1))
      : totalPurchased;

    const salesQtyVal = dbSummary.sales_qty !== undefined
      ? Number((dbSummary.sales_qty || 0).toFixed(1))
      : totalSold;

    const purchaseReturnQtyVal = dbSummary.purchase_return_qty !== undefined
      ? Number((dbSummary.purchase_return_qty || 0).toFixed(1))
      : 0;

    const salesReturnQtyVal = dbSummary.sales_return_qty !== undefined
      ? Number((dbSummary.sales_return_qty || 0).toFixed(1))
      : 0;

    const stockInQtyVal = dbSummary.stock_in_qty !== undefined
      ? Number((dbSummary.stock_in_qty || 0).toFixed(1))
      : totalStockIn;

    const allocatedQtyVal = dbSummary.allocated_qty !== undefined
      ? Number((dbSummary.allocated_qty || 0).toFixed(1))
      : 0;

    const currentStockVal = itemDetails
      ? Number((openingStockVal + (dbSummary.closing_qty || 0) - allocatedQtyVal).toFixed(1))
      : 0;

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
  }, [selectedItemCode, allTransactions, dateRange, typeFilter, partyFilter, selectedItemMeta, inventorySummary]);

  const { history, summary } = trackerData;
  const selectedItemDetails = selectedItemMeta;

  return (
    <div className="p-6">
      <h2>Item Tracker Legacy Backup Component</h2>
    </div>
  );
}
