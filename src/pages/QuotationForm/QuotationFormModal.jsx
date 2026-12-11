import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import toast from 'react-hot-toast';
import { PackageSearch, Users, Copy, Trash2, X, Undo2, Image as ImageIcon, Edit, ChevronDown, ChevronUp, Save } from 'lucide-react';
import ModalForm from '../../components/ModalForm';
import useDataStore from '../../store/dataStore';
import { createQuotation, updateQuotation, updateOrderModeQuotation, saveReplacedItemLog, getReplacedQuotationItems } from '../../services/quotationService';
import { getAllocationsByQuotationNo, upsertAllocation, bulkUpsertAllocations, deleteAllocation, getUninvoicedChallanQtyForQuotationItem } from '../../services/allocationService';
import NewCustomerModal from './NewCustomerModal';
import CatalogModal from './CatalogModal';
import OtherInformationTab from '../../components/OtherInformationTab';
import CustomerDetailsSection from '../../components/sales/CustomerDetailsSection';
import SalesTabs from '../../components/sales/SalesTabs';
import ItemLinesTable from '../../components/sales/ItemLinesTable';
import SummaryCard from '../../components/sales/SummaryCard';
import DispatchFormModal from '../Sales/DispatchFormModal';
import { ShoppingCart } from 'lucide-react';
import PremiumQuotationPrint from '../../components/sales/PremiumQuotationPrint';
import emailjs from '@emailjs/browser';
import BrandDiscountModal from './BrandDiscountModal';
import BulkFieldModal from './BulkFieldModal';
import QuotationFollowUpModal from './QuotationFollowUpModal';
import ProformaInvoiceModal from '../../components/sales/ProformaInvoiceModal';
import ConfirmFollowUpModal from './ConfirmFollowUpModal';
import { createPaymentProgress, createPaymentLog } from '../../services/paymentService';
import { computeOrderProgress, deriveOrderStatus } from '../../utils/orderProgress';

// Selecting an item code on the last row auto-appends a fresh blank line so the
// user can keep typing (see handleItemCodeSelect). That trailing blank must not
// be persisted as a real item line. Section / sub-section rows are titles and
// are always kept. Mirrors the filter PremiumQuotationPrint already applies.
const hasItemContent = (item) =>
  item.type === 'section' ||
  item.type === 'subsection' ||
  Boolean((item.itemCode || '').trim()) ||
  Boolean((item.description || '').trim());

// Statuses whose order progress is re-derived on save. 'Challan Submitted' is a
// legacy value that older records still carry.
const ORDER_TRACKED_STATUSES = ['Confirmed', 'In Progress', 'Challan Submitted'];

let lineIdSeq = 0;
/**
 * Unique id for a new item line. The previous `Date.now() + Math.random()` looked
 * unique but wasn't: at ~1.78e12 consecutive doubles are ~2.4e-4 apart, so two of
 * the lines a single copy-section / catalog-add produces in the same millisecond
 * collapse onto one value often enough to matter. `quotation_items.id` is the
 * primary key, so one duplicate fails the save for every line.
 *
 * Date.now() * 1000 stays inside Number.MAX_SAFE_INTEGER, keeping ids exact
 * integers in the same numeric shape as the existing ones.
 */
const newLineId = () => Date.now() * 1000 + (lineIdSeq++ % 1000);

export default function QuotationFormModal({ isOpen, onClose, onSave, initialData, onConvertToInvoice, onConvertToChallan, onDelete, onCopy, defaultToPrintPreview, onAddNewQuotation, hideAcceptReject, mode = 'sales', activeOrderTab }) {
  console.log('QuotationFormModal rendering with mode:', mode, 'quotationStatus:', initialData?.status);
  const [activeTab, setActiveTab] = useState('ItemLines'); // 'ItemLines', 'OtherInfo', 'Notes'
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isCustomerModalOpen, setIsCustomerModalOpen] = useState(false);
  const [customerToEdit, setCustomerToEdit] = useState(null);
  const [isCatalogOpen, setIsCatalogOpen] = useState(false);
  const [isDispatchModalOpen, setIsDispatchModalOpen] = useState(false);
  const [isConfirmOrderModalOpen, setIsConfirmOrderModalOpen] = useState(false);
  const [quotationStatus, setQuotationStatus] = useState('Active');
  const [supplyStatus, setSupplyStatus] = useState('-');

  const isConfirmedOrder = mode === 'orders' && (
    activeOrderTab === 'Confirmed' ||
    activeOrderTab === 'In Progress' ||
    quotationStatus === 'Confirmed' ||
    quotationStatus === 'In Progress' ||
    initialData?.status === 'Confirmed' ||
    initialData?.status === 'In Progress' ||
    initialData?.status === 'Challan Submitted'
  );

  const [printOrientation, setPrintOrientation] = useState('Portrait');
  const [isPrintPreviewOpen, setIsPrintPreviewOpen] = useState(defaultToPrintPreview || false);
  const [isProformaModalOpen, setIsProformaModalOpen] = useState(false);
  const [isEmailModalOpen, setIsEmailModalOpen] = useState(false);
  const [isBrandDiscountOpen, setIsBrandDiscountOpen] = useState(false);
  const [isBulkAddDiscountOpen, setIsBulkAddDiscountOpen] = useState(false);
  const [isBulkTaxOpen, setIsBulkTaxOpen] = useState(false);
  const [isFollowUpModalOpen, setIsFollowUpModalOpen] = useState(false);
  const [showAddDiscount, setShowAddDiscount] = useState(true);
  const [printBrandWiseSummary, setPrintBrandWiseSummary] = useState(false);
  const [emailForm, setEmailForm] = useState({ to: '', subject: '', body: '' });
  const [expandedStockCategory, setExpandedStockCategory] = useState(null);
  const [quotationAllocations, setQuotationAllocations] = useState({});
  const [editingAllocRows, setEditingAllocRows] = useState({});
  const [isAllocatingAll, setIsAllocatingAll] = useState(false);
  const [loadingRowAction, setLoadingRowAction] = useState({});
  const [editSummaryLogs, setEditSummaryLogs] = useState([]);

  const baseQuotationNo = React.useMemo(() => {
    return (initialData?.quotationNo || initialData?.quotation_no || '').replace(/-R\d+$/i, '').trim();
  }, [initialData?.quotationNo, initialData?.quotation_no]);

  const { items: inventoryItems, fetchItems, inventorySummary, fetchInventorySummary, getItemsByCodes, getSummaryCardsByCodes, addCustomer, customers } = useDataStore();
  const [summaryCardsMap, setSummaryCardsMap] = useState({});

  const fetchSummaryCardsForCodes = React.useCallback(async (codes, force = false) => {
    const clean = Array.from(new Set((codes || []).map(c => String(c || '').trim()).filter(Boolean)));
    if (clean.length === 0) return;

    const codesToFetch = force ? clean : clean.filter(c => !summaryCardsMap[c.toLowerCase()]);
    if (codesToFetch.length === 0) return;

    try {
      if (getSummaryCardsByCodes) {
        const fetchedMap = await getSummaryCardsByCodes(codesToFetch);
        if (fetchedMap && Object.keys(fetchedMap).length > 0) {
          setSummaryCardsMap(prev => ({ ...prev, ...fetchedMap }));
        }
      }
    } catch (err) {
      console.warn('Failed to fetch summary cards for codes:', err);
    }
  }, [getSummaryCardsByCodes, summaryCardsMap]);

  const fetchEditSummaryLogs = React.useCallback(async () => {
    if (mode === 'orders' && initialData && baseQuotationNo) {
      try {
        const logs = await getReplacedQuotationItems(baseQuotationNo);
        setEditSummaryLogs(logs || []);
      } catch (err) {
        console.warn('Failed to fetch edit summary logs:', err);
      }
    } else {
      setEditSummaryLogs([]);
    }
  }, [mode, initialData, baseQuotationNo]);

  useEffect(() => {
    if (isOpen && initialData && baseQuotationNo) {
      getAllocationsByQuotationNo(baseQuotationNo).then(allocs => {
        const map = {};
        (allocs || []).forEach(a => {
          const key = a.item_line_id ? String(a.item_line_id).trim() : (a.item_code ? a.item_code.trim().toLowerCase() : null);
          if (key) map[key] = a;
        });
        setQuotationAllocations(map);
      });
      fetchEditSummaryLogs();
    } else {
      setQuotationAllocations({});
      setEditSummaryLogs([]);
    }
    setEditingAllocRows({});
    setLoadingRowAction({});
  }, [isOpen, initialData, baseQuotationNo, fetchEditSummaryLogs]);

  const handleAllocateItem = async ({ itemCode, itemName, requestedQty, allocationQty, itemLineId }) => {
    if (!initialData || !baseQuotationNo) {
      toast.error('Quotation number is required to allocate items');
      return;
    }

    const codeKey = (itemCode || '').trim().toLowerCase();
    const lineKey = itemLineId ? String(itemLineId).trim() : codeKey;
    const allocQty = Number(allocationQty) || 0;
    const reqQty = Number(requestedQty) || 0;
    const existingAlloc = (quotationAllocations[lineKey] || quotationAllocations[codeKey])?.allocated_qty || 0;

    const itemInOrder = items.find(i => (itemLineId ? String(i.id).trim() === String(itemLineId).trim() : (i.itemCode || i.code || '').trim().toLowerCase() === codeKey));
    const invoicedQty = Number(itemInOrder?.invoicedQty || 0);
    const maxUninvoiced = Math.max(0, reqQty - invoicedQty);

    const card = summaryCardsMap ? (summaryCardsMap[codeKey] || summaryCardsMap[itemCode]) : null;
    let availableStock = 0;
    if (card && card.current_qty !== undefined && card.current_qty !== null) {
      availableStock = Math.max(0, Number(card.current_qty) + Number(existingAlloc));
    } else {
      const matchedInv = inventoryMap.get(codeKey);
      if (matchedInv) {
        const opening = Number(matchedInv.opening_qty ?? matchedInv.StockQty ?? 0);
        const summary = summaryMap.get(codeKey);
        const netMovement = summary ? Number(summary.closing_qty || 0) : 0;
        const totalAllocated = summary ? Number(summary.allocated_qty || 0) : 0;
        availableStock = Math.max(0, opening + netMovement - (totalAllocated - existingAlloc));
      } else {
        availableStock = maxUninvoiced;
      }
    }
    const maxAvailable = Math.min(maxUninvoiced, availableStock);

    if (allocQty <= 0) {
      toast.error('Allocation quantity must be greater than 0');
      return;
    }

    if (allocQty > maxAvailable) {
      toast.error(`Allocation quantity (${allocQty}) cannot exceed available stock / un-invoiced balance (${maxAvailable})`);
      return;
    }

    if (allocQty > maxUninvoiced) {
      toast.error(`Allocation quantity (${allocQty}) cannot exceed remaining un-invoiced quantity (${maxUninvoiced})`);
      return;
    }

    const uninvoicedChallanQty = await getUninvoicedChallanQtyForQuotationItem(baseQuotationNo, itemCode, itemLineId);
    if (allocQty < uninvoicedChallanQty) {
      toast.error(`Allocation cannot be reduced as challan for ${uninvoicedChallanQty} quantities have already been generated`);
      return;
    }

    setLoadingRowAction(prev => ({ ...prev, [lineKey]: 'saving' }));
    try {
      const res = await upsertAllocation({
        quotation_number: baseQuotationNo,
        item_code: itemCode,
        item_name: itemName,
        item_line_id: itemLineId,
        requested_qty: reqQty,
        allocated_qty: allocQty,
        pending_qty: Math.max(0, reqQty - allocQty)
      });

      if (res.success) {
        setQuotationAllocations(prev => ({ ...prev, [lineKey]: res.data }));
        setEditingAllocRows(prev => ({ ...prev, [lineKey]: false }));
        toast.success(`Allocated ${allocQty} units for ${itemCode}`);
        fetchSummaryCardsForCodes([itemCode], true);
        fetchInventorySummary(true).catch(err => console.warn('Summary refresh error:', err));
      } else {
        toast.error(res.error || 'Failed to allocate item');
      }
    } catch (err) {
      toast.error('Failed to allocate item');
    } finally {
      setLoadingRowAction(prev => ({ ...prev, [lineKey]: null }));
    }
  };

  const handleDeleteAllocation = async ({ itemCode, itemLineId }) => {
    if (!initialData || !baseQuotationNo || (!itemCode && !itemLineId)) return;

    const codeKey = (itemCode || '').trim().toLowerCase();
    const lineKey = itemLineId ? String(itemLineId).trim() : codeKey;

    // Prevent deletion if an active (un-invoiced) challan exists for this item line
    const uninvoicedChallanQty = await getUninvoicedChallanQtyForQuotationItem(baseQuotationNo, itemCode, itemLineId);
    if (uninvoicedChallanQty > 0) {
      toast.error(`Allocation cannot be deleted as a challan for ${uninvoicedChallanQty} unit(s) has already been generated`);
      return;
    }

    setLoadingRowAction(prev => ({ ...prev, [lineKey]: 'deleting' }));
    try {
      const res = await deleteAllocation(baseQuotationNo, itemCode, itemLineId);

      if (res.success) {
        setQuotationAllocations(prev => {
          const next = { ...prev };
          delete next[lineKey];
          delete next[codeKey];
          return next;
        });
        setEditingAllocRows(prev => ({ ...prev, [lineKey]: false }));
        toast.success(`Allocation deleted for ${itemCode}`);
        fetchSummaryCardsForCodes([itemCode], true);
        fetchInventorySummary(true).catch(err => console.warn('Summary refresh error:', err));
      } else {
        toast.error(res.error || 'Failed to delete allocation');
      }
    } catch (err) {
      toast.error('Failed to delete allocation');
    } finally {
      setLoadingRowAction(prev => ({ ...prev, [lineKey]: null }));
    }
  };

  const handleAllocateAllItems = async () => {
    if (!initialData || !initialData.quotationNo) {
      toast.error('Quotation number is required to allocate items');
      return;
    }

    const validItems = items.filter(hasItemContent).filter(i => (!i.type || i.type === 'item') && (i.itemCode || '').trim());
    if (validItems.length === 0) {
      toast.error('No items available to allocate');
      return;
    }

    setIsAllocatingAll(true);
    const toastId = toast.loading('Allocating items in bulk...');

    try {
      let skippedCount = 0;
      const payloadList = [];

      // Track running stock per item_code across sections in this quotation
      const runningStockMap = new Map();

      validItems.forEach(item => {
        const codeKey = (item.itemCode || '').trim().toLowerCase();
        const lineKey = item.id ? String(item.id).trim() : codeKey;

        let availableStock = 0;
        if (!runningStockMap.has(codeKey)) {
          let quotExistingAllocForCode = 0;
          Object.values(quotationAllocations || {}).forEach(a => {
            if ((a.item_code || '').trim().toLowerCase() === codeKey) {
              quotExistingAllocForCode += Number(a.allocated_qty || 0);
            }
          });

          const card = summaryCardsMap ? (summaryCardsMap[codeKey] || summaryCardsMap[item.itemCode]) : null;
          if (card && card.current_qty !== undefined && card.current_qty !== null) {
            availableStock = Math.max(0, Number(card.current_qty) + quotExistingAllocForCode);
          } else {
            const matchedInv = inventoryMap.get(codeKey);
            if (matchedInv) {
              const opening = Number(matchedInv.opening_qty ?? matchedInv.StockQty ?? 0);
              const summary = summaryMap.get(codeKey);
              const netMovement = summary ? Number(summary.closing_qty || 0) : 0;
              const totalAllocated = summary ? Number(summary.allocated_qty || 0) : 0;
              availableStock = Math.max(0, opening + netMovement - (totalAllocated - quotExistingAllocForCode));
            } else if (item.stock !== undefined && item.stock !== null && !isNaN(Number(item.stock))) {
              availableStock = Number(item.stock);
            }
          }
          runningStockMap.set(codeKey, availableStock);
        }

        const currentStock = runningStockMap.get(codeKey) || 0;
        const reqQty = Number(item.quantity) || 0;
        const prefillQty = Math.max(0, Math.min(reqQty, currentStock));

        if (prefillQty > 0) {
          runningStockMap.set(codeKey, Math.max(0, currentStock - prefillQty));
          payloadList.push({
            quotation_number: baseQuotationNo,
            item_code: item.itemCode,
            item_name: item.description || '',
            item_line_id: item.id ? String(item.id).trim() : null,
            requested_qty: reqQty,
            allocated_qty: prefillQty,
            pending_qty: Math.max(0, reqQty - prefillQty)
          });
        } else {
          skippedCount++;
        }
      });

      if (payloadList.length === 0) {
        toast.error('No items could be allocated as all items have 0 available quantity', { id: toastId });
        return;
      }

      const res = await bulkUpsertAllocations(payloadList);
      if (res.success) {
        const map = {};
        (res.data || []).forEach(a => {
          const key = a.item_line_id ? String(a.item_line_id).trim() : (a.item_code ? a.item_code.trim().toLowerCase() : null);
          if (key) map[key] = a;
        });
        setQuotationAllocations(prev => ({ ...prev, ...map }));
        setEditingAllocRows({});
        toast.success(`Bulk allocated ${res.data.length} items`, { id: toastId });
        if (skippedCount > 0) {
          toast('Some items have not been allocated as 0 quantities cannot be allocated', {
            icon: '⚠️',
            duration: 4000
          });
        }
        const allAllocCodes = validItems.map(i => i.itemCode).filter(Boolean);
        fetchSummaryCardsForCodes(allAllocCodes, true);
        fetchInventorySummary(true).catch(err => console.warn('Summary refresh error:', err));
      } else {
        toast.error(res.error || 'Failed to bulk allocate items', { id: toastId });
      }
    } catch (err) {
      toast.error('Failed to bulk allocate items', { id: toastId });
    } finally {
      setIsAllocatingAll(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      fetchItems();
      fetchInventorySummary();
      if (initialData && initialData.details) {
        setBasicInfo({
          clientId: initialData.client_id || initialData.clientId || initialData.details?.basicInfo?.clientId || '',
          customer: '',
          address: '',
          validityDate: '',
          priceList: 'Standard',
          paymentTerms: 'Net 30',
          cityState: '',
          email: '',
          mobile: '',
          typeOfQuotation: '',
          architectName: initialData.architect_name || initialData.architectName || initialData.details?.basicInfo?.architectName || '',
          freightAmount: initialData.freight_amount ?? initialData.details?.basicInfo?.freightAmount ?? '',
          ...(initialData.details.basicInfo || {})
        });
        // `?.length` not just truthiness: a saved quotation with no item lines
        // yields [], which must still open with one blank row to edit.
        let loadedItems = (initialData.details.items?.length ? JSON.parse(JSON.stringify(initialData.details.items)) : [getEmptyItem()]).map(item => {
          if (item.type !== 'item') return item;
          const qty = Number(item.quantity || 0);
          const dispQty = item.dispatchQty !== undefined ? Number(item.dispatchQty) : qty;
          const prevDisp = Number(item.dispatchedQty || 0);
          return {
            ...item,
            originalItemCode: item.originalItemCode || item.itemCode || '',
            originalQuantity: item.originalQuantity !== undefined ? Number(item.originalQuantity) : qty,
            stock: item.stock !== undefined ? Number(item.stock) : 0,
            orderedQty: item.orderedQty !== undefined ? Number(item.orderedQty) : qty,
            dispatchQty: dispQty,
            dispatchedQty: prevDisp,
            thumbnail: item.thumbnail_supabase_url || item.thumbnail || ''
          };
        });

        if (mode !== 'orders') {
          loadedItems = loadedItems.filter(item =>
            item.type === 'section' ||
            item.type === 'subsection' ||
            (!item.isAdded && !item.is_added && !item.addedOnReplacement && !item.added_on_replacement)
          );
          if (loadedItems.length === 0) {
            loadedItems = [getEmptyItem()];
          }
        }

        setItems(loadedItems);
        setOtherInfo(initialData.details.otherInfo || {
          salesPerson: '',
          salesNumber: '',
          referenceNumber: '',
          customerReference: '',
          expectedDeliveryDate: '',
          internalNotes: ''
        });
        setNotes(initialData.details.notes || {
          remarks: '',
          termsAndConditions: '',
          additionalNotes: ''
        });
        setShowAddDiscount(initialData.details.showAddDiscount !== undefined ? initialData.details.showAddDiscount : true);
        setPrintBrandWiseSummary(initialData.details.printBrandWiseSummary || false);
        setQuotationStatus(initialData.status === 'Draft' ? 'Active' : initialData.status || 'Active');
        setSupplyStatus(initialData.supplyStatus || '-');
      } else {
        setBasicInfo({
          clientId: '',
          customer: '',
          address: '',
          validityDate: '',
          priceList: 'Standard',
          paymentTerms: 'Net 30',
          cityState: '',
          email: '',
          mobile: '',
          typeOfQuotation: '',
          architectName: ''
        });
        setItems([getEmptyItem()]);
        setOtherInfo({
          salesPerson: '',
          salesNumber: '',
          referenceNumber: '',
          customerReference: '',
          expectedDeliveryDate: '',
          internalNotes: ''
        });
        setNotes({
          remarks: '',
          termsAndConditions: '',
          additionalNotes: ''
        });
        setShowAddDiscount(true);
        setPrintBrandWiseSummary(false);
        setQuotationStatus('Active');
        setSupplyStatus('-');
      }
    }
  }, [isOpen, fetchItems, initialData]);

  // Basic Info State
  const [basicInfo, setBasicInfo] = useState({
    clientId: '',
    customer: '',
    address: '',
    validityDate: '',
    priceList: 'Standard',
    paymentTerms: 'Net 30',
    cityState: '',
    email: '',
    mobile: '',
    typeOfQuotation: '',
    architectName: '',
    freightAmount: ''
  });

  // Item Lines State
  const getEmptyItem = (type = 'item') => ({
    id: newLineId(),
    type,
    itemCode: '',
    description: '',
    quantity: 1,
    unitPrice: 0,
    discountPercent: 0,
    taxPercent: 18,
    netAmount: 0,
    stock: 0,
    orderedQty: 1,
    dispatchQty: 1,
    dispatchedQty: 0,
    thumbnail: ''
  });
  const [items, setItems] = useState([getEmptyItem()]);

  useEffect(() => {
    if (isOpen) {
      const codes = items
        .filter(i => (!i.type || i.type === 'item') && i.itemCode)
        .map(i => i.itemCode);
      if (codes.length > 0) {
        fetchSummaryCardsForCodes(codes);
      }
    }
  }, [isOpen, items, fetchSummaryCardsForCodes]);

  // Other Info State
  const [otherInfo, setOtherInfo] = useState({
    salesPerson: '',
    salesNumber: '',
    quortPerson: '',
    quortMobile: '',
    referenceNumber: '',
    customerReference: '',
    expectedDeliveryDate: '',
    internalNotes: '',
    mobile: '',
    state: ''
  });

  // Notes State
  const [notes, setNotes] = useState({
    remarks: '',
    termsAndConditions: '',
    additionalNotes: ''
  });

  // Hash Map for O(1) inventory lookup
  const inventoryMap = React.useMemo(() => {
    const map = new Map();
    (inventoryItems || []).forEach(i => {
      const code = (i.ItemCode || i.code || '').toString().trim().toLowerCase();
      if (code && !map.has(code)) {
        map.set(code, i);
      }
    });
    return map;
  }, [inventoryItems]);

  const brandTotals = React.useMemo(() => {
    const totals = {};
    items.forEach(item => {
      if ((!item.type || item.type === 'item') && item.itemCode) {
        const codeKey = (item.itemCode || '').toString().trim().toLowerCase();
        const invItem = inventoryMap.get(codeKey);
        let brand = 'Other';
        if (invItem && (invItem.BrandName || invItem.brand)) {
          brand = (invItem.BrandName || invItem.brand).trim() || 'Other';
        }
        if (!totals[brand]) totals[brand] = { qty: 0, amount: 0 };

        const rowGross = (Number(item.quantity) || 0) * (Number(item.unitPrice) || 0);
        const rowDiscount = rowGross * ((Number(item.discountPercent) || 0) / 100);
        const afterFirstDiscount = rowGross - rowDiscount;
        const rowAddDiscount = afterFirstDiscount * ((Number(item.addDiscount) || 0) / 100);
        const afterDiscount = afterFirstDiscount - rowAddDiscount;
        const rowTax = afterDiscount * ((Number(item.taxPercent) || 0) / 100);
        const net = afterDiscount + rowTax;

        totals[brand].qty += Number(item.quantity || 0);
        totals[brand].amount += net;
      }
    });
    return Object.entries(totals).map(([brand, data]) => ({ brand, ...data })).sort((a, b) => b.amount - a.amount);
  }, [items, inventoryMap]);

  // Calculate Net Amount for each row and Overall Summary in a single memoized pass
  const summary = React.useMemo(() => {
    let gross = 0;
    let totalDiscount = 0;
    let totalTax = 0;

    items.forEach(item => {
      if (item.type && item.type !== 'item') return;
      const rowGross = (Number(item.quantity) || 0) * (Number(item.unitPrice) || 0);
      const rowDiscount = rowGross * ((Number(item.discountPercent) || 0) / 100);
      const afterFirstDiscount = rowGross - rowDiscount;
      const rowAddDiscount = afterFirstDiscount * ((Number(item.addDiscount) || 0) / 100);
      const afterDiscount = afterFirstDiscount - rowAddDiscount;
      const rowTax = afterDiscount * ((Number(item.taxPercent) || 0) / 100);

      gross += rowGross;
      totalDiscount += (rowDiscount + rowAddDiscount);
      totalTax += rowTax;
    });

    const total = gross - totalDiscount + totalTax;
    const roundedTotal = Math.round(total);
    const roundOff = roundedTotal - total;

    return {
      grossAmount: gross,
      discountAmount: totalDiscount,
      taxAmount: totalTax,
      roundOffAmount: roundOff,
      totalAmount: roundedTotal
    };
  }, [items]);

  // Hash Map for O(1) summary lookup
  const summaryMap = React.useMemo(() => {
    const map = new Map();
    (inventorySummary || []).forEach(s => {
      const code = (s.item_code || '').toString().trim().toLowerCase();
      if (code && !map.has(code)) {
        map.set(code, s);
      }
    });
    return map;
  }, [inventorySummary]);

  // Calculate remaining stock summary categorized into 3 buckets:
  // 1. remainingQty <= 0: out of stock (red)
  // 2. remainingQty <= 5: low in stock (yellow)
  // 3. remainingQty > 5: sufficient (green)
  const stockSummary = React.useMemo(() => {
    const sufficient = [];
    const low = [];
    const out = [];

    items.forEach(item => {
      if ((!item.type || item.type === 'item') && (item.itemCode || '').trim()) {
        const codeKey = (item.itemCode || '').toString().trim().toLowerCase();
        const invItem = inventoryMap.get(codeKey);

        const card = summaryCardsMap ? (summaryCardsMap[codeKey] || summaryCardsMap[item.itemCode]) : null;

        let currentStock = 0;
        if (card && card.current_qty !== undefined && card.current_qty !== null) {
          currentStock = Number(card.current_qty);
        } else if (invItem) {
          const opening = Number(invItem.opening_qty ?? invItem.StockQty ?? 0);
          const summary = summaryMap.get(codeKey);
          const netMovement = summary ? Number(summary.closing_qty || 0) : 0;
          currentStock = Number((opening + netMovement).toFixed(1));
        } else if (item.stock !== undefined && item.stock !== null && !isNaN(Number(item.stock))) {
          currentStock = Number(item.stock);
        }

        const qty = Number(item.quantity || 0);
        const remainingQty = currentStock - qty;

        const itemSummary = {
          id: item.id || codeKey,
          itemCode: item.itemCode,
          description: item.description || invItem?.ItemName || invItem?.name || invItem?.Description || '-',
          remainingQty,
          currentStock,
          qty
        };

        if (remainingQty <= 0) {
          out.push(itemSummary);
        } else if (remainingQty <= 5) {
          low.push(itemSummary);
        } else {
          sufficient.push(itemSummary);
        }
      }
    });

    return { sufficient, low, out };
  }, [items, inventoryMap, summaryMap]);

  const handleItemChange = (id, field, value) => {
    setItems(prev => prev.map(item => {
      if (item.id === id) {
        const updated = { ...item, [field]: value };
        if (field === 'itemCode') {
          const prevCode = (item.itemCode || '').toString().trim().toLowerCase();
          const newCode = (value || '').toString().trim().toLowerCase();
          if (newCode !== prevCode) {
            updated.thumbnail = '';
            updated.thumbnail_supabase_url = '';
          }
          if (mode === 'orders') {
            const prevCodeKey = (item.originalItemCode || item.itemCode || '').toString().trim().toLowerCase();
            const newCodeKey = newCode;
            const allocRecord = (quotationAllocations && prevCodeKey) ? quotationAllocations[prevCodeKey] : null;
            const allocQty = allocRecord ? Number(allocRecord.allocated_qty || 0) : 0;
            const origQty = item.originalQuantity !== undefined ? Number(item.originalQuantity) : Number(item.quantity || 0);

            if (allocQty > 0 && newCodeKey !== prevCodeKey) {
              const targetQty = Math.max(0, origQty - allocQty);
              updated.quantity = targetQty;
              updated.orderedQty = targetQty;
              updated.dispatchQty = targetQty;
            }
          }
        }
        if (field === 'quantity') {
          const numVal = Number(value) || 0;
          updated.orderedQty = numVal;
          if (updated.dispatchQty === undefined || Number(updated.dispatchQty) === Number(item.quantity)) {
            updated.dispatchQty = numVal;
          }
        }
        return updated;
      }
      return item;
    }));
  };

  const handleItemCodeSelect = (code, rowId) => {
    const codeKey = (code || '').toString().trim().toLowerCase();
    const item = inventoryMap.get(codeKey);
    if (item) {
      const canonicalCode = item.ItemCode || item.code || code;
      const cachedImg = item.Thumbnail || item.product_image_supabase_url || item.product_image_url || undefined;

      setItems(prev => {
        const newItems = prev.map(p => {
          if (p.id === rowId) {
            const prevCodeKey = (p.originalItemCode || p.itemCode || '').toString().trim().toLowerCase();
            const allocRecord = (mode === 'orders' && quotationAllocations && prevCodeKey) 
              ? quotationAllocations[prevCodeKey] 
              : null;
            const allocQty = allocRecord ? Number(allocRecord.allocated_qty || 0) : 0;
            const origQty = p.originalQuantity !== undefined ? Number(p.originalQuantity) : Number(p.quantity || 0);

            // Pre-fill REQ QTY with remaining unallocated qty if replacing an item with active allocation
            const targetQty = (allocQty > 0 && code.toLowerCase() !== prevCodeKey)
              ? Math.max(0, origQty - allocQty)
              : (Number(p.quantity) || origQty || 1);

            return {
              ...p,
              itemCode: canonicalCode,
              description: item.ItemName || item.name || '',
              quantity: targetQty,
              unitPrice: Number(item.MRP || item.price || 0),
              thumbnail: cachedImg || '',
              thumbnail_supabase_url: item.product_image_supabase_url || item.product_image_url || '',
              stock: Number((item.StockQty || 0).toFixed(1)),
              orderedQty: targetQty,
              dispatchQty: targetQty,
              dispatchedQty: Number(p.dispatchedQty || 0)
            };
          }
          return p;
        });

        // Auto-add new row if the modified row is the last one
        if (prev[prev.length - 1].id === rowId) {
          newItems.push(getEmptyItem('item'));
        }
        return newItems;
      });

      fetchSummaryCardsForCodes([canonicalCode]);

      // Async fetch thumbnail for this single item code if missing from memory
      if (!cachedImg && canonicalCode && getItemsByCodes) {
        getItemsByCodes([canonicalCode]).then(fetched => {
          const found = fetched && fetched[0];
          if (found) {
            const imgUrl = found.Thumbnail || found.product_image_supabase_url || found.product_image_url || '';
            setItems(prev => prev.map(p => p.id === rowId ? {
              ...p,
              thumbnail: imgUrl,
              thumbnail_supabase_url: found.product_image_supabase_url || found.product_image_url || ''
            } : p));
          } else {
            setItems(prev => prev.map(p => p.id === rowId ? {
              ...p,
              thumbnail: '',
              thumbnail_supabase_url: ''
            } : p));
          }
        }).catch(err => console.warn('Thumbnail fetch error:', err));
      }
    }
  };

  const handleCatalogSubmit = (cartItems) => {
    if (cartItems.length === 0) return;

    setItems(prev => {
      let newItems = [...prev];
      let insertIndex = newItems.findIndex(i => i.type === 'item' && !i.itemCode);

      cartItems.forEach(cartItem => {
        const newItem = {
          id: newLineId(),
          type: 'item',
          itemCode: cartItem.ItemCode || cartItem.code,
          description: cartItem.ItemName || cartItem.name || '',
          quantity: cartItem.selectedQty,
          unitPrice: Number(cartItem.MRP || cartItem.price || 0),
          discountPercent: 0,
          taxPercent: 18,
          netAmount: 0,
          stock: Number((cartItem.StockQty || 0).toFixed(1)),
          orderedQty: Number(cartItem.selectedQty || 1),
          dispatchQty: Number(cartItem.selectedQty || 1),
          dispatchedQty: 0,
          thumbnail: cartItem.Thumbnail || cartItem.product_image_supabase_url || cartItem.product_image_url || ''
        };

        if (insertIndex !== -1) {
          newItems[insertIndex] = newItem;
          insertIndex = -1;
        } else {
          newItems.push(newItem);
        }
      });

      newItems.push(getEmptyItem('item'));
      return newItems;
    });
  };

  const handleApplyBrandDiscount = (brandDiscounts) => {
    setItems(prev => {
      const updatedItems = prev.map(item => {
        if (item.type === 'item' && item.itemCode) {
          const codeKey = (item.itemCode || '').toString().trim().toLowerCase();
          const invItem = inventoryMap.get(codeKey);
          let rawBrand = invItem ? (invItem.BrandName || invItem.brand || '') : '';
          if (typeof rawBrand === 'string') rawBrand = rawBrand.trim();
          const brand = rawBrand ? rawBrand : 'NO BRAND';

          if (brandDiscounts.hasOwnProperty(brand)) {
            return { ...item, discountPercent: brandDiscounts[brand] };
          }
        }
        return item;
      });
      return updatedItems;
    });
    toast.success("Brand-wise discounts applied successfully");
  };

  const handleApplyBulkAddDiscount = (valuesToApply) => {
    setItems(prev => prev.map(item => {
      if (item.type === 'item' && valuesToApply.hasOwnProperty(item.id)) {
        return { ...item, addDiscount: valuesToApply[item.id] };
      }
      return item;
    }));
    toast.success("Bulk additional discount applied successfully");
  };

  const handleApplyBulkTaxPercent = (valuesToApply) => {
    setItems(prev => prev.map(item => {
      if (item.type === 'item' && valuesToApply.hasOwnProperty(item.id)) {
        return { ...item, taxPercent: valuesToApply[item.id] };
      }
      return item;
    }));
    toast.success("Bulk tax % applied successfully");
  };

  const addItemLine = (index, position = 'below') => setItems(prev => {
    const newItem = getEmptyItem('item');
    if (typeof index === 'number') {
      const newItems = [...prev];
      const insertAt = position === 'above' ? index : index + 1;
      newItems.splice(insertAt, 0, newItem);
      return newItems;
    }
    return [...prev, newItem];
  });
  const addSection = () => setItems(prev => [...prev, getEmptyItem('section')]);
  const addSubSection = (index) => setItems(prev => {
    const newItem = getEmptyItem('subsection');
    if (typeof index === 'number') {
      const newItems = [...prev];
      newItems.splice(index + 1, 0, newItem);
      return newItems;
    }
    return [...prev, newItem];
  });
  const copySection = (sectionId) => {
    setItems(prev => {
      const sectionIndex = prev.findIndex(i => i.id === sectionId);
      if (sectionIndex === -1) return prev;

      const sectionType = prev[sectionIndex].type;
      let endIndex = sectionIndex + 1;
      while (endIndex < prev.length) {
        if (sectionType === 'section' && prev[endIndex].type === 'section') break;
        if (sectionType === 'subsection' && (prev[endIndex].type === 'section' || prev[endIndex].type === 'subsection')) break;
        endIndex++;
      }

      const itemsToCopy = prev.slice(sectionIndex, endIndex).map(item => ({
        ...item,
        id: newLineId(),
        description: item.id === sectionId ? `${item.description} (Copy)` : item.description
      }));

      const newItems = [...prev];
      newItems.splice(endIndex, 0, ...itemsToCopy);
      return newItems;
    });
  };

  const removeItemLine = (id) => {
    setItems(prev => {
      if (mode === 'orders') {
        return prev.map(item => {
          if (item.id === id) {
            return { ...item, is_deleted: true, isDeleted: true };
          }
          return item;
        });
      }
      if (prev.length > 1) {
        return prev.filter(item => item.id !== id);
      }
      return prev;
    });
  };

  const handleSubmit = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    if (isSubmitting) return;
    if (!basicInfo.customer) {
      toast.error('Customer name is required');
      return;
    }

    setIsSubmitting(true);
    try {
      let finalStatus = quotationStatus;

      // Ignore the trailing auto-added blank line everywhere below: it carries a
      // default quantity of 1 with nothing invoiced, which would otherwise keep
      // the order pending forever and block the Completed status.
      const contentItems = items.filter(hasItemContent);

      // Re-derive the order status from INVOICED quantity, so editing a quoted
      // qty here (5 -> 4) immediately re-classifies the order. Challan and
      // dispatch quantities deliberately have no effect.
      if (mode === 'orders' && ORDER_TRACKED_STATUSES.includes(quotationStatus)) {
        finalStatus = deriveOrderStatus(computeOrderProgress(contentItems));
      }

      const formattedItems = contentItems.map(item => {
        if (item.type !== 'item') return item;
        const qty = Number(item.quantity || 0);
        const codeKey = (item.itemCode || '').toString().trim().toLowerCase();
        const invItem = inventoryMap.get(codeKey);
        const dispQty = item.dispatchQty !== undefined ? Number(item.dispatchQty) : qty;
        const prevDisp = Number(item.dispatchedQty || 0);
        return {
          ...item,
          stock: item.stock !== undefined ? Number(item.stock) : (invItem ? Number((invItem.StockQty || 0).toFixed(1)) : 0),
          orderedQty: item.orderedQty !== undefined ? Number(item.orderedQty) : qty,
          dispatchQty: dispQty,
          dispatchedQty: prevDisp,
          thumbnail: item.thumbnail_supabase_url || (item.thumbnail !== undefined ? item.thumbnail : (invItem ? (invItem.Thumbnail || invItem.product_image_supabase_url || invItem.product_image_url || '') : ''))
        };
      });

      const quotationData = {
        quotationNo: initialData ? initialData.quotationNo : `QT-${Math.floor(1000 + Math.random() * 9000)}`,
        date: initialData ? initialData.date : new Date().toISOString().split('T')[0],
        clientId: basicInfo.clientId || initialData?.client_id || initialData?.clientId || null,
        customerName: basicInfo.customer,
        architectName: basicInfo.architectName || '',
        architect_name: basicInfo.architectName || '',
        mobileNumber: basicInfo.mobile || otherInfo.mobile || '-',
        state: basicInfo.cityState ? (basicInfo.cityState.includes('/') ? basicInfo.cityState.split('/')[1]?.trim() : basicInfo.cityState) : (otherInfo.state || '-'),
        salesPerson: otherInfo.salesPerson || 'Admin',
        totalAmount: summary.totalAmount,
        freight_amount: Number(basicInfo.freightAmount || 0),
        status: finalStatus,
        supplyStatus: supplyStatus,
        details: { basicInfo, items: formattedItems, otherInfo, notes, summary, showAddDiscount, printBrandWiseSummary }
      };

      let saved;
      if (initialData && initialData.id) {
        if (mode === 'orders') {
          const initialItemsList = (initialData.details?.items || []).filter(hasItemContent);
          saved = await updateOrderModeQuotation({
            id: initialData.id,
            quotationNo: initialData.quotationNo,
            quotationData,
            initialItems: initialItemsList,
            updatedItems: formattedItems,
            quotationAllocations
          });
        } else {
          saved = await updateQuotation(initialData.id, quotationData, true);
        }
      } else {
        saved = await createQuotation(quotationData);
      }
      onSave(saved);
    } catch (error) {
      toast.error('Failed to save quotation');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleQuickStatusUpdate = async (newStatus) => {
    if (!basicInfo.customer) {
      toast.error('Customer name is required before accepting/rejecting.');
      return;
    }

    setQuotationStatus(newStatus);
    setIsSubmitting(true);
    try {
      const formattedItems = items.filter(hasItemContent).map(item => {
        if (item.type !== 'item') return item;
        const qty = Number(item.quantity || 0);
        const invItem = inventoryItems?.find(i => (i.ItemCode || i.code) === item.itemCode);
        const dispQty = item.dispatchQty !== undefined ? Number(item.dispatchQty) : qty;
        const prevDisp = Number(item.dispatchedQty || 0);
        return {
          ...item,
          stock: item.stock !== undefined ? Number(item.stock) : (invItem ? Number((invItem.StockQty || 0).toFixed(1)) : 0),
          orderedQty: item.orderedQty !== undefined ? Number(item.orderedQty) : qty,
          dispatchQty: dispQty,
          dispatchedQty: prevDisp,
          thumbnail: item.thumbnail_supabase_url || (item.thumbnail !== undefined ? item.thumbnail : (invItem ? (invItem.Thumbnail || invItem.product_image_supabase_url || invItem.product_image_url || '') : ''))
        };
      });

      const quotationData = {
        quotationNo: initialData ? initialData.quotationNo : `QT-${Math.floor(1000 + Math.random() * 9000)}`,
        date: initialData ? initialData.date : new Date().toISOString().split('T')[0],
        clientId: basicInfo.clientId || initialData?.client_id || initialData?.clientId || null,
        customerName: basicInfo.customer,
        mobileNumber: basicInfo.mobile || otherInfo.mobile || '-',
        state: basicInfo.cityState ? (basicInfo.cityState.includes('/') ? basicInfo.cityState.split('/')[1]?.trim() : basicInfo.cityState) : (otherInfo.state || '-'),
        salesPerson: otherInfo.salesPerson || 'Admin',
        totalAmount: summary.totalAmount,
        status: newStatus,
        supplyStatus: supplyStatus,
        details: { basicInfo, items: formattedItems, otherInfo, notes, summary, showAddDiscount, printBrandWiseSummary }
      };

      let saved;
      if (initialData && initialData.id) {
        if (mode === 'orders') {
          const initialItemsList = (initialData.details?.items || []).filter(hasItemContent);
          saved = await updateOrderModeQuotation({
            id: initialData.id,
            quotationNo: initialData.quotationNo,
            quotationData,
            initialItems: initialItemsList,
            updatedItems: formattedItems,
            quotationAllocations
          });
        } else {
          saved = await updateQuotation(initialData.id, quotationData, false);
        }
      } else {
        saved = await createQuotation(quotationData);
      }

      toast.success(`Quotation marked as ${newStatus}`);

      if (newStatus === 'Accepted' || newStatus === 'Confirmed') {
        onSave(saved, false); // Pass false to prevent closing
      } else {
        onSave(saved, true);
      }
    } catch (error) {
      toast.error('Failed to update status');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCopy = () => {
    if (!basicInfo.customer) {
      toast.error("Nothing to copy yet.");
      return;
    }
    const formattedItems = items.filter(hasItemContent).map(item => {
      if (item.type !== 'item') return { ...item, id: newLineId() };
      const qty = Number(item.quantity || 0);
      const invItem = inventoryItems?.find(i => (i.ItemCode || i.code) === item.itemCode);
      const dispQty = item.dispatchQty !== undefined ? Number(item.dispatchQty) : qty;
      const prevDisp = Number(item.dispatchedQty || 0);
      return {
        ...item,
        id: newLineId(),
        stock: item.stock !== undefined ? Number(item.stock) : (invItem ? Number((invItem.StockQty || 0).toFixed(1)) : 0),
        orderedQty: item.orderedQty !== undefined ? Number(item.orderedQty) : qty,
        dispatchQty: dispQty,
        dispatchedQty: prevDisp,
        thumbnail: item.thumbnail_supabase_url || (item.thumbnail !== undefined ? item.thumbnail : (invItem ? (invItem.Thumbnail || invItem.product_image_supabase_url || invItem.product_image_url || '') : ''))
      };
    });

    const copyData = {
      quotationNo: `QT-${Math.floor(1000 + Math.random() * 9000)}`,
      date: new Date().toISOString().split('T')[0],
      customerName: basicInfo.customer,
      mobileNumber: basicInfo.mobile || otherInfo.mobile || '-',
      state: basicInfo.cityState ? (basicInfo.cityState.includes('/') ? basicInfo.cityState.split('/')[1]?.trim() : basicInfo.cityState) : (otherInfo.state || '-'),
      salesPerson: otherInfo.salesPerson || 'Admin',
      totalAmount: summary.totalAmount,
      status: 'Draft',
      supplyStatus: '-',
      details: { basicInfo, items: formattedItems, otherInfo, notes, summary, showAddDiscount, printBrandWiseSummary }
    };
    if (onCopy) onCopy(copyData);
  };

  const handleDelete = () => {
    if (!initialData || !initialData.id) {
      toast.error("Cannot delete an unsaved quotation.");
      return;
    }
    if (onDelete) onDelete(initialData.id);
  };

  const handleSaveOrderEdits = async () => {
    if (!initialData || !initialData.quotationNo) {
      toast.error("Quotation number is required to save order changes.");
      return;
    }

    setIsSubmitting(true);
    const toastId = toast.loading("Saving order changes...");

    try {
      const contentItems = items.filter(hasItemContent);
      const initialItemsList = (initialData.details?.items || []).filter(hasItemContent);

      let finalStatus = quotationStatus;
      if (mode === 'orders' && ORDER_TRACKED_STATUSES.includes(quotationStatus)) {
        finalStatus = deriveOrderStatus(computeOrderProgress(contentItems));
      }

      const formattedItems = contentItems.map(item => {
        if (item.type !== 'item') return item;
        const qty = Number(item.quantity || 0);
        const codeKey = (item.itemCode || '').toString().trim().toLowerCase();
        const invItem = inventoryMap.get(codeKey);
        const dispQty = item.dispatchQty !== undefined ? Number(item.dispatchQty) : qty;
        const prevDisp = Number(item.dispatchedQty || 0);
        return {
          ...item,
          stock: item.stock !== undefined ? Number(item.stock) : (invItem ? Number((invItem.StockQty || 0).toFixed(1)) : 0),
          orderedQty: item.orderedQty !== undefined ? Number(item.orderedQty) : qty,
          dispatchQty: dispQty,
          dispatchedQty: prevDisp,
          thumbnail: item.thumbnail_supabase_url || (item.thumbnail !== undefined ? item.thumbnail : (invItem ? (invItem.Thumbnail || invItem.product_image_supabase_url || invItem.product_image_url || '') : '')),
          isAdded: Boolean(item.isAdded || item.is_added),
          isDeleted: Boolean(item.isDeleted || item.is_deleted),
          isReplaced: Boolean(item.isReplaced || item.is_replaced),
          addedOnReplacement: Boolean(item.addedOnReplacement || item.added_on_replacement)
        };
      });

      const quotationData = {
        quotationNo: initialData.quotationNo,
        date: initialData.date || new Date().toISOString().split('T')[0],
        customerName: basicInfo.customer,
        architectName: basicInfo.architectName || '',
        architect_name: basicInfo.architectName || '',
        mobileNumber: basicInfo.mobile || otherInfo.mobile || '-',
        state: basicInfo.cityState ? (basicInfo.cityState.includes('/') ? basicInfo.cityState.split('/')[1]?.trim() : basicInfo.cityState) : (otherInfo.state || '-'),
        salesPerson: otherInfo.salesPerson || 'Admin',
        totalAmount: summary.totalAmount,
        status: finalStatus,
        supplyStatus: supplyStatus,
        details: { basicInfo, items: formattedItems, otherInfo, notes, summary, showAddDiscount, printBrandWiseSummary }
      };

      const saved = await updateOrderModeQuotation({
        id: initialData.id,
        quotationNo: initialData.quotationNo,
        quotationData,
        initialItems: initialItemsList,
        updatedItems: formattedItems,
        quotationAllocations
      });

      toast.success("Order changes saved successfully!", { id: toastId });
      fetchEditSummaryLogs();
      onSave(saved);
    } catch (error) {
      console.error("Failed to save order edits:", error);
      toast.error("Failed to save order changes", { id: toastId });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <>
      <ModalForm
        isOpen={isOpen}
        onClose={onClose}
        title={initialData
          ? `${quotationStatus === 'Accepted' || quotationStatus === 'Completed' || quotationStatus === 'Final' ? "View / Edit Quotation" : "Edit Quotation"} — ${initialData.quotationNo}${basicInfo.typeOfQuotation ? ` (${basicInfo.typeOfQuotation})` : ''}`
          : "Quotation Form"}
        onSubmit={handleSubmit}
        submitText={isSubmitting ? 'Saving...' : (initialData ? 'Update Quotation' : 'Save Quotation')}
        hideSubmit={hideAcceptReject}
        loading={isSubmitting}
        disabled={isSubmitting}
        maxWidth="max-w-[98vw] w-[98vw]"
      >
        <div className="space-y-6">

          {/* Top Action Bar */}
          <div className="flex flex-wrap justify-between items-center bg-slate-50 p-2 rounded-lg border border-slate-100 gap-2">
            <div className="flex gap-4 items-center flex-wrap">
              <button
                type="button"
                onClick={() => {
                  setEmailForm({
                    to: basicInfo.email || '',
                    subject: `Quotation details - ${initialData?.quotationNo || 'Draft'}`,
                    body: `Dear Customer,\n\nPlease find the summary of your quotation below:\n\nQuotation No: ${initialData?.quotationNo || 'Draft'}\nTotal Amount: ₹${summary.totalAmount}\nValidity Date: ${basicInfo.validityDate || '-'}\nPayment Terms: ${basicInfo.paymentTerms || '-'}\n\nBest regards,\nParekh Gallerium Team`
                  });
                  setIsEmailModalOpen(true);
                }}
                className="text-[11px] font-bold text-slate-600 hover:text-slate-900 transition-colors"
              >
                Send by Email
              </button>
              <button
                type="button"
                onClick={() => setIsPrintPreviewOpen(true)}
                className="text-[11px] font-bold text-slate-600 hover:text-slate-900 transition-colors"
              >
                Print Preview
              </button>
              <select
                value={printOrientation}
                onChange={(e) => setPrintOrientation(e.target.value)}
                className="text-[11px] font-bold text-slate-600 bg-transparent border-none outline-none cursor-pointer"
              >
                <option value="Horizontal">Horizontal</option>
                <option value="Vertical">Vertical</option>
              </select>
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setIsProformaModalOpen(true);
                }}
                className="text-[11px] font-bold text-sky-700 bg-sky-50 hover:bg-sky-100 border border-sky-200 px-2.5 py-1 rounded flex items-center gap-1 shadow-sm transition-all active:scale-95 cursor-pointer"
              >
                Generate Proforma Invoice
              </button>

            </div>
            <div className="flex gap-3 items-center flex-wrap">
              {(quotationStatus === 'Active' && !hideAcceptReject) && (
                <>
                  <button
                    type="button"
                    onClick={() => setIsFollowUpModalOpen(true)}
                    className="text-[11px] font-bold bg-white text-sky-700 border border-sky-200 px-2.5 py-1 rounded flex items-center gap-1 hover:bg-sky-50 shadow-sm transition-all active:scale-95 cursor-pointer"
                  >
                    Follow-Up
                  </button>
                  <div className="flex gap-1 flex-wrap">
                    <button
                      type="button"
                      onClick={() => handleQuickStatusUpdate('Accepted')}
                      className="text-[11px] font-bold bg-white text-emerald-700 border border-emerald-200 px-2 py-1 rounded flex items-center gap-1 hover:bg-emerald-50 shadow-sm"
                    >
                      Accept
                    </button>
                    <button
                      type="button"
                      onClick={() => handleQuickStatusUpdate('Rejected')}
                      className="text-[11px] font-bold bg-white text-rose-700 border border-rose-200 px-2 py-1 rounded flex items-center gap-1 hover:bg-rose-50 shadow-sm"
                    >
                      Reject
                    </button>
                  </div>
                </>
              )}

              {(quotationStatus === 'Accepted' || quotationStatus === 'Confirmed' || quotationStatus === 'In Progress' || (quotationStatus === 'Active' && hideAcceptReject)) && (
                <div className="flex gap-1.5 items-center">
                  {quotationStatus === 'Accepted' && (
                    <button
                      type="button"
                      onClick={() => setIsConfirmOrderModalOpen(true)}
                      className="text-[10px] bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-3 py-1.5 rounded uppercase tracking-wider mr-2 shadow-sm transition-colors cursor-pointer"
                    >
                      Confirm Order
                    </button>
                  )}
                  {quotationStatus === 'Confirmed' && (
                    <span className="text-[10px] bg-emerald-100 text-emerald-700 font-bold px-2.5 py-1 rounded uppercase tracking-wider mr-1 border border-emerald-200">
                      Confirmed
                    </span>
                  )}
                  {mode === 'orders' ? (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleSaveOrderEdits}
                        disabled={isSubmitting}
                        className="text-[11px] font-bold bg-sky-600 hover:bg-sky-700 disabled:bg-sky-300 text-white px-3 py-1 rounded flex items-center gap-1 shadow-sm transition-colors cursor-pointer"
                      >
                        <Save size={13} /> {isSubmitting ? 'Saving...' : 'Save Changes'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (onConvertToChallan) {
                            const validItems = (items || []).filter(item => !item.type || item.type === 'item').map(item => {
                              const qty = Number(item.quantity) || 0;
                              const unitPrice = Number(item.unitPrice) || 0;
                              const discountPercent = Number(item.discountPercent) || 0;
                              const addDiscount = Number(item.addDiscount) || 0;
                              const taxPercent = Number(item.taxPercent) || 0;

                              const rowGross = qty * unitPrice;
                              const rowDiscount = rowGross * (discountPercent / 100);
                              const afterFirstDiscount = rowGross - rowDiscount;
                              const rowAddDiscount = afterFirstDiscount * (addDiscount / 100);
                              const afterDiscount = afterFirstDiscount - rowAddDiscount;
                              const rowTax = afterDiscount * (taxPercent / 100);
                              const net = Math.round((afterDiscount + rowTax) * 100) / 100;
                              const unitNetRate = qty > 0 ? Math.round((net / qty) * 100) / 100 : 0;

                              return {
                                ...item,
                                netAmount: net,
                                netRate: unitNetRate,
                                rate: unitNetRate
                              };
                            });
                            const payload = {
                              ...(initialData || {}),
                              details: {
                                ...(initialData?.details || {}),
                                basicInfo,
                                items: validItems,
                                otherInfo,
                                notes,
                                summary
                              }
                            };
                            onConvertToChallan(payload);
                            onClose();
                          } else {
                            toast.error("Challan conversion not setup");
                          }
                        }}
                        className="text-[11px] font-bold bg-white text-emerald-700 border border-emerald-200 px-3 py-1 rounded flex items-center gap-1 hover:bg-emerald-50 shadow-sm transition-colors"
                      >
                        Convert to Challan
                      </button>
                    </div>
                  ) : (
                    (quotationStatus !== 'Accepted' && quotationStatus !== 'Confirmed' || hideAcceptReject) && (
                      <>
                        <button
                          type="button"
                          onClick={() => setIsDispatchModalOpen(true)}
                          className="text-[11px] font-bold bg-white text-slate-700 border border-slate-200 px-3 py-1 rounded flex items-center gap-1 hover:bg-slate-50 shadow-sm transition-colors"
                        >
                          Dispatch Material <ShoppingCart size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleQuickStatusUpdate('Active')}
                          className="text-[11px] font-bold bg-white text-amber-700 border border-amber-200 px-2 py-1 rounded flex items-center gap-1 hover:bg-amber-50 shadow-sm transition-colors"
                          title="Undo Accept - Revert to Active"
                        >
                          <Undo2 size={13} /> Undo
                        </button>
                      </>
                    )
                  )}
                </div>
              )}

              <button type="button" onClick={handleDelete} className="text-red-400 hover:text-red-600" title="Delete"><Trash2 size={13} /></button>
            </div>
          </div>

          {/* Customer Details */}
          <CustomerDetailsSection
            basicInfo={basicInfo}
            setBasicInfo={setBasicInfo}
            onOpenCustomerModal={() => {
              setCustomerToEdit(null);
              setIsCustomerModalOpen(true);
            }}
            onEditCustomer={() => {
              const matchedCustomer = customers.find(c => c.name === basicInfo.customer);
              if (matchedCustomer) {
                setCustomerToEdit(matchedCustomer);
                setIsCustomerModalOpen(true);
              } else {
                toast.error("Customer details not found.");
              }
            }}
            onCustomerSelect={(custObj) => {
              if (!custObj) return;
              setBasicInfo(prev => ({
                ...prev,
                clientId: custObj.id || prev.clientId || '',
                customer: custObj.name,
                address: custObj.address || prev.address,
                priceList: custObj.priceList || prev.priceList,
                areaPinCode: custObj.areaPinCode || '',
                cityState: custObj.cityState || '',
                email: custObj.email || '',
                mobile: custObj.mobile || ''
              }));
              setOtherInfo(prev => ({
                ...prev,
                salesPerson: custObj.salesPerson || prev.salesPerson,
                salesNumber: custObj.salesNo || prev.salesNumber,
                quortPerson: custObj.quortPerson || prev.quortPerson,
                quortMobile: custObj.quortMobileNumber || prev.quortMobile,
                mobile: custObj.mobile || prev.mobile,
                state: custObj.cityState ? custObj.cityState.split('/')[1]?.trim() : prev.state
              }));
            }}
          />
          {/* Custom Tab Navigation */}
          <div className="min-h-[250px] py-4 space-y-4">
            <SalesTabs activeTab={activeTab} setActiveTab={setActiveTab} showOnlyItemLines={true} />

            {activeTab === 'ItemLines' && (
              <>
                <ItemLinesTable
                  items={items}
                  initialItems={initialData?.details?.items || []}
                  inventoryItems={inventoryItems}
                  summaryCardsMap={summaryCardsMap}
                  handleItemChange={handleItemChange}
                  handleItemCodeSelect={handleItemCodeSelect}
                  removeItemLine={removeItemLine}
                  addItemLine={addItemLine}
                  addSection={addSection}
                  addSubSection={addSubSection}
                  copySection={copySection}
                  setIsCatalogOpen={setIsCatalogOpen}
                  deductPendingQty={false}
                  alwaysEditable={true}
                  reorderItemLines={(dragIndex, dropIndex) => {
                    setItems(prev => {
                      const newItems = [...prev];
                      const draggedItem = newItems[dragIndex];
                      newItems.splice(dragIndex, 1);
                      newItems.splice(dropIndex, 0, draggedItem);
                      return newItems;
                    });
                  }}
                  showStatus={initialData && initialData.status === 'In Progress'}
                  openBrandDiscount={() => setIsBrandDiscountOpen(true)}
                  openAddDiscount={() => setIsBulkAddDiscountOpen(true)}
                  openTaxPercent={() => setIsBulkTaxOpen(true)}
                  showAddDiscount={showAddDiscount}
                  setShowAddDiscount={setShowAddDiscount}
                  showAllocationControls={isConfirmedOrder}
                  quotationAllocations={quotationAllocations}
                  editingAllocRows={editingAllocRows}
                  setEditingAllocRows={setEditingAllocRows}
                  onAllocateItem={handleAllocateItem}
                  onAllocateAllItems={handleAllocateAllItems}
                  onDeleteAllocation={handleDeleteAllocation}
                  isAllocatingAll={isAllocatingAll}
                  loadingRowAction={loadingRowAction}
                  documentNo={initialData?.quotationNo || initialData?.docNo || ''}
                />
                <div className="space-y-4 pt-4">
                  {/* Top row: Brand-Wise Summary & SummaryCard */}
                  <div className="flex flex-col md:flex-row justify-between gap-4 items-stretch">
                    <div className="w-full md:w-2/3 flex flex-col">
                      {brandTotals.length > 0 && (
                        <div className="bg-slate-50/50 rounded-xl border border-slate-200 overflow-hidden flex-1 flex flex-col min-h-full">
                          <div className="bg-slate-100/50 border-b border-slate-200 px-4 py-2 font-bold text-slate-700 text-[13px] uppercase tracking-wider flex justify-between items-center">
                            <span>Brand-Wise Summary</span>
                            <label className="flex items-center gap-1.5 cursor-pointer text-xs font-medium text-slate-600 normal-case tracking-normal">
                              <input
                                type="checkbox"
                                checked={printBrandWiseSummary}
                                onChange={(e) => setPrintBrandWiseSummary(e.target.checked)}
                                className="w-3.5 h-3.5 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                              />
                              Print on Quotation
                            </label>
                          </div>
                          <div className="p-4 grid grid-cols-2 md:grid-cols-3 gap-3 overflow-y-auto max-h-[300px] content-start flex-1">
                            {brandTotals.map(bt => (
                              <div key={bt.brand} className="bg-white border border-slate-200 p-2.5 rounded-lg flex flex-col shadow-sm">
                                <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wide truncate mb-1" title={bt.brand}>{bt.brand}</span>
                                <div className="flex justify-between items-end mt-auto gap-2">
                                  <span className="text-xs font-semibold text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded">{bt.qty} Qty</span>
                                  <span className="text-sm font-black text-sky-700 truncate">₹{bt.amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                    <div className="w-full md:w-1/3 flex justify-end">
                      <div className="w-full">
                        <SummaryCard
                          summary={summary}
                          onFinalAmountChange={(val) => setSummary(prev => ({ ...prev, finalAmount: val }))}
                          className="flex justify-end"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Bottom row: Current Stock Summary rendered full width below */}
                  {isConfirmedOrder && (
                    <div className="bg-slate-50/50 rounded-xl border border-slate-200 overflow-hidden flex flex-col p-4 space-y-3">
                      <div className="font-bold text-slate-700 text-[13px] uppercase tracking-wider">
                        Current Stock Summary
                      </div>
                      <div className="flex flex-wrap gap-4">
                        {/* Sufficient Card */}
                        <div className="w-44 h-44 aspect-square bg-emerald-600 text-white shadow-md rounded-xl p-3.5 flex flex-col justify-between transition-all hover:shadow-lg">
                          <div>
                            <span className="text-[11px] font-black uppercase text-emerald-950 bg-white shadow-sm px-2.5 py-0.5 rounded-md inline-block mb-1 tracking-wider border border-white/80">
                              Sufficient
                            </span>
                            <div className="text-3xl font-black text-white my-1 tracking-tight">
                              {stockSummary.sufficient.length}
                            </div>
                            <div className="text-[12px] font-semibold text-white/95 leading-tight">
                              {stockSummary.sufficient.length === 1 ? 'item' : 'items'} in sufficient quantity
                            </div>
                          </div>
                          <div className="flex justify-end pt-1">
                            <button
                              type="button"
                              onClick={() => setExpandedStockCategory(prev => prev === 'sufficient' ? null : 'sufficient')}
                              className="px-2.5 py-1 rounded-lg text-[11px] font-bold text-white bg-white/20 hover:bg-white/35 active:bg-white/45 border border-white/30 shadow-sm backdrop-blur-sm transition-all flex items-center gap-1 cursor-pointer"
                            >
                              <span>View Items</span>
                              {expandedStockCategory === 'sufficient' ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                            </button>
                          </div>
                        </div>

                        {/* Low Stock Card */}
                        <div className="w-44 h-44 aspect-square bg-amber-500 text-white shadow-md rounded-xl p-3.5 flex flex-col justify-between transition-all hover:shadow-lg">
                          <div>
                            <span className="text-[11px] font-black uppercase text-amber-950 bg-white shadow-sm px-2.5 py-0.5 rounded-md inline-block mb-1 tracking-wider border border-white/80">
                              Low in Stock
                            </span>
                            <div className="text-3xl font-black text-white my-1 tracking-tight">
                              {stockSummary.low.length}
                            </div>
                            <div className="text-[12px] font-semibold text-white/95 leading-tight">
                              {stockSummary.low.length === 1 ? 'item' : 'items'} running low in stock
                            </div>
                          </div>
                          <div className="flex justify-end pt-1">
                            <button
                              type="button"
                              onClick={() => setExpandedStockCategory(prev => prev === 'low' ? null : 'low')}
                              className="px-2.5 py-1 rounded-lg text-[11px] font-bold text-white bg-white/20 hover:bg-white/35 active:bg-white/45 border border-white/30 shadow-sm backdrop-blur-sm transition-all flex items-center gap-1 cursor-pointer"
                            >
                              <span>View Items</span>
                              {expandedStockCategory === 'low' ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                            </button>
                          </div>
                        </div>

                        {/* Out of Stock Card */}
                        <div className="w-44 h-44 aspect-square bg-rose-600 text-white shadow-md rounded-xl p-3.5 flex flex-col justify-between transition-all hover:shadow-lg">
                          <div>
                            <span className="text-[11px] font-black uppercase text-rose-950 bg-white shadow-sm px-2.5 py-0.5 rounded-md inline-block mb-1 tracking-wider border border-white/80">
                              Out of Stock
                            </span>
                            <div className="text-3xl font-black text-white my-1 tracking-tight">
                              {stockSummary.out.length}
                            </div>
                            <div className="text-[12px] font-semibold text-white/95 leading-tight">
                              {stockSummary.out.length === 1 ? 'item' : 'items'} running out of stock
                            </div>
                          </div>
                          <div className="flex justify-end pt-1">
                            <button
                              type="button"
                              onClick={() => setExpandedStockCategory(prev => prev === 'out' ? null : 'out')}
                              className="px-2.5 py-1 rounded-lg text-[11px] font-bold text-white bg-white/20 hover:bg-white/35 active:bg-white/45 border border-white/30 shadow-sm backdrop-blur-sm transition-all flex items-center gap-1 cursor-pointer"
                            >
                              <span>View Items</span>
                              {expandedStockCategory === 'out' ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                            </button>
                          </div>
                        </div>
                      </div>

                      {/* Expanded Items Table */}
                      {expandedStockCategory && (
                        <div className={`border rounded-xl overflow-hidden mt-3 shadow-sm max-w-2xl transition-all ${
                          expandedStockCategory === 'sufficient' ? 'bg-emerald-50/30 border-emerald-200' :
                          expandedStockCategory === 'low' ? 'bg-amber-50/30 border-amber-200' :
                          'bg-rose-50/30 border-rose-200'
                        }`}>
                          <div className={`px-3 py-2 border-b flex justify-between items-center ${
                            expandedStockCategory === 'sufficient' ? 'bg-emerald-100/70 border-emerald-200' :
                            expandedStockCategory === 'low' ? 'bg-amber-100/70 border-amber-200' :
                            'bg-rose-100/70 border-rose-200'
                          }`}>
                            <span className={`text-xs font-bold uppercase tracking-wider ${
                              expandedStockCategory === 'sufficient' ? 'text-emerald-900' :
                              expandedStockCategory === 'low' ? 'text-amber-900' :
                              'text-rose-900'
                            }`}>
                              {expandedStockCategory === 'sufficient' && 'Sufficient Quantity Items'}
                              {expandedStockCategory === 'low' && 'Low in Stock Items'}
                              {expandedStockCategory === 'out' && 'Out of Stock Items'}
                            </span>
                            <button
                              type="button"
                              onClick={() => setExpandedStockCategory(null)}
                              className={`p-0.5 rounded transition-colors ${
                                expandedStockCategory === 'sufficient' ? 'text-emerald-700 hover:text-emerald-950 hover:bg-emerald-200/60' :
                                expandedStockCategory === 'low' ? 'text-amber-700 hover:text-amber-950 hover:bg-amber-200/60' :
                                'text-rose-700 hover:text-rose-950 hover:bg-rose-200/60'
                              }`}
                            >
                              <X size={14} />
                            </button>
                          </div>
                          {stockSummary[expandedStockCategory].length === 0 ? (
                            <div className="p-4 text-center text-xs font-medium text-slate-400">
                              No items in this category.
                            </div>
                          ) : (
                            <div className="max-h-[220px] overflow-y-auto">
                              <table className="w-full text-left text-xs">
                                <thead className={`font-bold uppercase tracking-wider sticky top-0 border-b ${
                                  expandedStockCategory === 'sufficient' ? 'bg-emerald-100/90 text-emerald-950 border-emerald-200' :
                                  expandedStockCategory === 'low' ? 'bg-amber-100/90 text-amber-950 border-amber-200' :
                                  'bg-rose-100/90 text-rose-950 border-rose-200'
                                }`}>
                                  <tr>
                                    <th className="px-3 py-2">Item Code</th>
                                    <th className="px-3 py-2">Description</th>
                                    <th className="px-3 py-2 text-right">Remaining Qty</th>
                                  </tr>
                                </thead>
                                <tbody className={`divide-y ${
                                  expandedStockCategory === 'sufficient' ? 'divide-emerald-100/80' :
                                  expandedStockCategory === 'low' ? 'divide-amber-100/80' :
                                  'divide-rose-100/80'
                                }`}>
                                  {stockSummary[expandedStockCategory].map((rowItem, idx) => (
                                    <tr key={rowItem.id || idx} className={`transition-colors ${
                                      expandedStockCategory === 'sufficient' ? 'hover:bg-emerald-100/50 bg-emerald-50/20' :
                                      expandedStockCategory === 'low' ? 'hover:bg-amber-100/50 bg-amber-50/20' :
                                      'hover:bg-rose-100/50 bg-rose-50/20'
                                    }`}>
                                      <td className={`px-3 py-2 font-bold whitespace-nowrap ${
                                        expandedStockCategory === 'sufficient' ? 'text-emerald-950' :
                                        expandedStockCategory === 'low' ? 'text-amber-950' :
                                        'text-rose-950'
                                      }`}>{rowItem.itemCode}</td>
                                      <td className="px-3 py-2 font-medium text-slate-800">{rowItem.description}</td>
                                      <td className="px-3 py-2 text-right font-black whitespace-nowrap">
                                        <span className={`inline-block px-2 py-0.5 rounded text-[11px] font-bold ${
                                          expandedStockCategory === 'sufficient' ? 'bg-emerald-200/70 text-emerald-950' :
                                          expandedStockCategory === 'low' ? 'bg-amber-200/70 text-amber-950' :
                                          'bg-rose-200/70 text-rose-950'
                                        }`}>
                                          {rowItem.remainingQty}
                                        </span>
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Item Lines Edit Summary Table (Order Mode only) */}
                  {mode === 'orders' && (
                    <div className="bg-white rounded-2xl border border-slate-200/90 shadow-md p-5 md:p-6 space-y-4 mt-6">
                      <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                        <div className="flex items-center gap-2.5">
                          <div className="w-3.5 h-3.5 rounded-full bg-sky-500 animate-pulse"></div>
                          <h3 className="text-lg md:text-xl font-extrabold text-slate-900 uppercase tracking-wide">
                            Item Lines Edit Summary
                          </h3>
                          <span className="bg-slate-100 text-slate-700 text-xs md:text-sm font-black px-3 py-1 rounded-full shadow-sm">
                            {editSummaryLogs.length} {editSummaryLogs.length === 1 ? 'log' : 'logs'}
                          </span>
                        </div>
                      </div>

                      {editSummaryLogs.length === 0 ? (
                        <div className="p-6 text-center text-xs md:text-sm font-medium text-slate-400 bg-slate-50/50 rounded-xl border border-dashed border-slate-200">
                          No item line edit history recorded for this order yet.
                        </div>
                      ) : (
                        <div className="overflow-x-auto border border-slate-200 rounded-xl shadow-2xs">
                          <table className="w-full text-left text-xs md:text-sm border-collapse">
                            <thead>
                              <tr className="bg-slate-100 text-slate-600 font-extrabold uppercase tracking-wider text-[11px] md:text-xs border-b border-slate-200">
                                <th className="py-3 px-4 text-left border-r border-slate-200">Previous Item</th>
                                <th className="py-3 px-4 text-left border-r border-slate-200">New Item</th>
                                <th className="py-3 px-4 text-center border-r border-slate-200">Quantity</th>
                                <th className="py-3 px-4 text-center border-r border-slate-200">Action</th>
                                <th className="py-3 px-4 text-right">Date</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200/60 font-medium">
                              {editSummaryLogs.map((log) => {
                                const act = (log.action || 'replaced').toLowerCase();
                                const isReplaced = act === 'replaced';
                                const isAdded = act === 'added';
                                const isDeleted = act === 'deleted';

                                const prevCode = (log.previous_item_code || '').trim();
                                const newCode = (log.new_item_code || '').trim();

                                const prevInv = inventoryMap.get(prevCode.toLowerCase());
                                const newInv = inventoryMap.get(newCode.toLowerCase());

                                const prevDesc = prevInv ? (prevInv.ItemName || prevInv.name || prevInv.Description || '') : '';
                                const newDesc = newInv ? (newInv.ItemName || newInv.name || newInv.Description || '') : '';

                                const prevLabel = prevCode ? `${prevCode}${prevDesc ? ` — ${prevDesc}` : ''}` : '-';
                                const newLabel = newCode ? `${newCode}${newDesc ? ` — ${newDesc}` : ''}` : '-';

                                const rowBg = isReplaced 
                                  ? 'bg-amber-50/70 hover:bg-amber-100/50 text-amber-950' 
                                  : isDeleted 
                                  ? 'bg-rose-50/70 hover:bg-rose-100/50 text-rose-950' 
                                  : 'bg-emerald-50/70 hover:bg-emerald-100/50 text-emerald-950';

                                const cellBorder = isReplaced
                                  ? 'border-r border-amber-200/50'
                                  : isDeleted
                                  ? 'border-r border-rose-200/50'
                                  : 'border-r border-emerald-200/50';

                                const badgeStyle = isReplaced
                                  ? 'bg-amber-100 text-amber-900 border-amber-300/80'
                                  : isDeleted
                                  ? 'bg-rose-100 text-rose-900 border-rose-300/80'
                                  : 'bg-emerald-100 text-emerald-900 border-emerald-300/80';

                                const formattedDate = log.created_at ? new Date(log.created_at).toLocaleString('en-IN', {
                                  day: '2-digit', month: 'short', year: 'numeric',
                                  hour: '2-digit', minute: '2-digit', hour12: true
                                }) : '-';

                                return (
                                  <tr key={log.id} className={`transition-colors border-b ${rowBg}`}>
                                    {isReplaced ? (
                                      <>
                                        <td className={`py-3 px-4 font-bold text-slate-800 ${cellBorder}`}>{prevLabel}</td>
                                        <td className={`py-3 px-4 font-bold text-slate-800 ${cellBorder}`}>{newLabel}</td>
                                      </>
                                    ) : (
                                      <td colSpan={2} className={`py-3 px-4 font-bold text-slate-800 ${cellBorder}`}>
                                        {isAdded ? newLabel : prevLabel}
                                      </td>
                                    )}
                                    <td className={`py-3 px-4 text-center font-black text-slate-900 ${cellBorder}`}>
                                      {log.replaced_qty ?? log.quantity ?? 0}
                                    </td>
                                    <td className={`py-3 px-4 text-center whitespace-nowrap ${cellBorder}`}>
                                      <span className={`inline-block px-2.5 py-1 text-[11px] font-extrabold uppercase tracking-wider rounded-md border shadow-2xs ${badgeStyle}`}>
                                        {act}
                                      </span>
                                    </td>
                                    <td className="py-3 px-4 text-right text-xs font-semibold text-slate-600 whitespace-nowrap">
                                      {formattedDate}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </>
            )}

            {activeTab === 'OtherInfo' && (
              <OtherInformationTab
                otherInfo={otherInfo}
                setOtherInfo={setOtherInfo}
              />
            )}

            {activeTab === 'Notes' && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-5 px-2 py-4">
                <div className="space-y-1.5">
                  <label className="block text-sm md:text-base text-slate-700 font-semibold uppercase tracking-wider">Remarks</label>
                  <textarea
                    value={notes.remarks || ''}
                    onChange={(e) => setNotes(prev => ({ ...prev, remarks: e.target.value }))}
                    className="w-full p-3 border border-slate-200 rounded-xl focus:outline-none focus:ring-4 focus:ring-sky-500/10 focus:border-sky-500 text-sm bg-white outline-none"
                    rows={4}
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-sm md:text-base text-slate-700 font-semibold uppercase tracking-wider">Terms &amp; Conditions</label>
                  <textarea
                    value={notes.termsAndConditions || ''}
                    onChange={(e) => setNotes(prev => ({ ...prev, termsAndConditions: e.target.value }))}
                    className="w-full p-3 border border-slate-200 rounded-xl focus:outline-none focus:ring-4 focus:ring-sky-500/10 focus:border-sky-500 text-sm bg-white outline-none"
                    rows={4}
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-sm md:text-base text-slate-700 font-semibold uppercase tracking-wider">Additional Notes</label>
                  <textarea
                    value={notes.additionalNotes || ''}
                    onChange={(e) => setNotes(prev => ({ ...prev, additionalNotes: e.target.value }))}
                    className="w-full p-3 border border-slate-200 rounded-xl focus:outline-none focus:ring-4 focus:ring-sky-500/10 focus:border-sky-500 text-sm bg-white outline-none"
                    rows={4}
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      </ModalForm>

      {/* Nested Modals */}
      <NewCustomerModal
        isOpen={isCustomerModalOpen}
        initialData={customerToEdit}
        onClose={() => {
          setIsCustomerModalOpen(false);
          setCustomerToEdit(null);
        }}
        onSave={async (customerData) => {
          const custName = customerData.company || customerData.customer || 'New Customer';
          const res = await addCustomer(customerData);
          const savedId = res?.customer?.id || customerData.id || '';
          setBasicInfo(prev => ({
            ...prev,
            clientId: savedId || prev.clientId || '',
            customer: custName,
            address: customerData.address || prev.address,
            priceList: customerData.priceList || prev.priceList,
            areaPinCode: customerData.areaPinCode || '',
            cityState: customerData.cityState || '',
            email: customerData.email || '',
            mobile: customerData.mobile || ''
          }));
          setOtherInfo(prev => ({
            ...prev,
            salesPerson: customerData.salesPerson || prev.salesPerson,
            salesNumber: customerData.salesNo || prev.salesNumber,
            quortPerson: customerData.quortPerson || prev.quortPerson,
            quortMobile: customerData.quortMobileNumber || prev.quortMobile,
            mobile: customerData.mobile || prev.mobile,
            state: customerData.cityState ? customerData.cityState.split('/')[1]?.trim() : prev.state
          }));
        }}
      />
      <CatalogModal
        isOpen={isCatalogOpen}
        onClose={() => setIsCatalogOpen(false)}
        onSubmitCart={handleCatalogSubmit}
      />
      <DispatchFormModal
        isOpen={isDispatchModalOpen}
        initialData={{ ...initialData, details: { basicInfo, items, otherInfo, notes, summary } }}
        onClose={() => setIsDispatchModalOpen(false)}
        onSave={(updated) => {
          // Here we could handle partial saves if needed
          setIsDispatchModalOpen(false);
        }}
        onConvertToInvoice={(dispatchedData) => {
          setIsDispatchModalOpen(false);
          onClose(); // Close quotation modal
          if (onConvertToInvoice) {
            onConvertToInvoice(dispatchedData);
          } else {
            toast.success("Ready for Billing conversion (No handler provided)");
          }
        }}
      />

      <BrandDiscountModal
        isOpen={isBrandDiscountOpen}
        onClose={() => setIsBrandDiscountOpen(false)}
        items={items}
        inventoryItems={inventoryItems}
        onApply={handleApplyBrandDiscount}
        alwaysEditable={true}
      />

      <BulkFieldModal
        isOpen={isBulkAddDiscountOpen}
        onClose={() => setIsBulkAddDiscountOpen(false)}
        items={items}
        fieldType="addDiscount"
        title="Bulk Add Discount (%)"
        onApply={handleApplyBulkAddDiscount}
        alwaysEditable={true}
      />

      <BulkFieldModal
        isOpen={isBulkTaxOpen}
        onClose={() => setIsBulkTaxOpen(false)}
        items={items}
        fieldType="taxPercent"
        title="Bulk Tax (%)"
        onApply={handleApplyBulkTaxPercent}
        alwaysEditable={true}
      />

      {/* Print Preview Modal */}
      {isPrintPreviewOpen && createPortal(
        <div className="print-preview-modal-portal fixed inset-0 bg-[#0B1010]/80 backdrop-blur-sm z-[150] flex flex-col p-4 md:p-8 overflow-hidden pointer-events-auto justify-center items-center" style={{ zIndex: 10000 }}>
          <style>
            {`
            @media print {
              @page {
                size: ${printOrientation === 'Horizontal' ? 'landscape' : 'portrait'};
                margin: 0;
              }

              /* Hide everything in body except the print preview portal during printing */
              body > *:not(.print-preview-modal-portal) {
                display: none !important;
              }

              html, body {
                margin: 0 !important;
                padding: 0 !important;
                height: auto !important;
                min-height: 0 !important;
                background: #fff !important;
                overflow: visible !important;
              }

              /* Unconstrain print portal wrapper */
              .print-preview-modal-portal {
                position: static !important;
                display: block !important;
                width: 100% !important;
                height: auto !important;
                min-height: 0 !important;
                max-height: none !important;
                overflow: visible !important;
                background: #fff !important;
                padding: 0 !important;
                margin: 0 !important;
              }

              .print-preview-modal-portal > div {
                max-height: none !important;
                max-width: 100% !important;
                box-shadow: none !important;
                border: none !important;
                margin: 0 !important;
                padding: 0 !important;
                height: auto !important;
                overflow: visible !important;
              }

              /* Hide top control bar in print */
              .print-no-print {
                display: none !important;
              }

              #quotation-print-area {
                height: auto !important;
                max-height: none !important;
                overflow: visible !important;
                position: static !important;
                margin: 0 !important;
                padding: 0 !important;
              }

              .break-after-page {
                page-break-after: always !important;
                break-after: page !important;
                margin-bottom: 0 !important;
                margin-top: 0 !important;
              }
            }
          `}
          </style>

          {/* Unified Print Preview Container */}
          <div className={`w-full mx-auto flex flex-col min-h-0 my-auto max-h-[90vh] shadow-2xl rounded-2xl ${printOrientation === 'Horizontal' ? 'max-w-[315mm]' : 'max-w-[220mm]'
            }`}>

            {/* Top Control Bar */}
            <div className="print-no-print w-full bg-[#FBFAF7] rounded-t-2xl border border-[#D8D3C9] p-4 px-6 md:px-8 flex justify-between items-center z-50 flex-shrink-0 shadow-md">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-[#152326] uppercase tracking-wider">Print Preview</span>
                <select
                  value={printOrientation}
                  onChange={e => setPrintOrientation(e.target.value)}
                  className="ml-4 text-xs border border-[#D8D3C9] bg-[#FBFAF7] text-[#242827] rounded px-2 py-1 outline-none"
                >
                  <option value="Portrait">Portrait</option>
                  <option value="Horizontal">Landscape</option>
                </select>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="bg-[#152326] hover:bg-[#0B1010] text-[#F5F1E8] font-bold py-1.5 px-4 rounded-xl text-xs transition shadow-sm"
                >
                  Print / Save PDF
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (defaultToPrintPreview) {
                      onClose();
                    } else {
                      setIsPrintPreviewOpen(false);
                    }
                  }}
                  className="bg-[#EBE6DC] hover:bg-[#D8D3C9] text-[#242827] font-bold py-1.5 px-4 rounded-xl text-xs transition"
                >
                  Close
                </button>
              </div>
            </div>

            {/* Document Sheet Scrollable Area */}
            <div className="flex-1 w-full overflow-y-auto min-h-0 rounded-b-2xl bg-[#F5F2EB]" id="quotation-print-area">
              <PremiumQuotationPrint
                initialData={initialData}
                basicInfo={basicInfo}
                otherInfo={otherInfo}
                items={items}
                summary={summary}
                notes={notes}
                inventoryItems={inventoryItems}
                inventoryMap={inventoryMap}
                showAddDiscount={showAddDiscount}
                brandTotals={brandTotals}
                printBrandWiseSummary={printBrandWiseSummary}
              />
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Send Email Modal */}
      {isEmailModalOpen && createPortal(
        <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm z-[150] flex items-center justify-center p-4 pointer-events-auto" style={{ zIndex: 10000 }}>
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg border border-slate-100 flex flex-col overflow-hidden animate-in zoom-in-95 duration-200">

            {/* Header */}
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-800 uppercase tracking-wider">Send Quotation by Email</h3>
              <button
                type="button"
                onClick={() => setIsEmailModalOpen(false)}
                className="p-1.5 hover:bg-slate-55 text-slate-400 hover:text-slate-600 rounded-lg transition-colors"
              >
                <X size={16} />
              </button>
            </div>

            {/* Form */}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!emailForm.to) {
                  toast.error("Recipient email address is required");
                  return;
                }

                setIsSubmitting(true);
                const toastId = toast.loading("Preparing email...");

                try {
                  const templateParams = {
                    to_email: emailForm.to,
                    subject: emailForm.subject,
                    message: emailForm.body,
                  };

                  await emailjs.send(
                    'service_epijhnc',
                    'template_no2qi7d',
                    templateParams,
                    'ETji2pBwCS52Ja0OU'
                  );

                  toast.success("Email sent successfully!", { id: toastId });
                  setIsEmailModalOpen(false);
                } catch (err) {
                  console.error("Email send failed:", err);
                  toast.error("Failed to send email. Ensure API keys are set.", { id: toastId });
                } finally {
                  setIsSubmitting(false);
                }
              }}
              className="p-6 space-y-4 text-left"
            >
              <div className="space-y-1">
                <label className="block text-[11px] text-slate-700 font-bold uppercase tracking-wider">Recipient Email (To) *</label>
                <input
                  type="email"
                  required
                  placeholder="customer@example.com"
                  value={emailForm.to}
                  onChange={(e) => setEmailForm({ ...emailForm, to: e.target.value })}
                  className="w-full px-4 py-2 border border-slate-200 rounded-xl focus:outline-none focus:ring-4 focus:ring-sky-500/10 focus:border-sky-500 text-xs md:text-sm h-[38px] bg-white outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] text-slate-700 font-bold uppercase tracking-wider">Subject</label>
                <input
                  type="text"
                  placeholder="Subject"
                  value={emailForm.subject}
                  onChange={(e) => setEmailForm({ ...emailForm, subject: e.target.value })}
                  className="w-full px-4 py-2 border border-slate-200 rounded-xl focus:outline-none focus:ring-4 focus:ring-sky-500/10 focus:border-sky-500 text-xs md:text-sm h-[38px] bg-white outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] text-slate-700 font-bold uppercase tracking-wider">Message Body</label>
                <textarea
                  rows="6"
                  placeholder="Message details..."
                  value={emailForm.body}
                  onChange={(e) => setEmailForm({ ...emailForm, body: e.target.value })}
                  className="w-full px-4 py-2 border border-slate-200 rounded-xl focus:outline-none focus:ring-4 focus:ring-sky-500/10 focus:border-sky-500 text-xs md:text-sm bg-white outline-none font-mono"
                />
              </div>

              {/* Footer buttons */}
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 mt-4">
                <button
                  type="button"
                  onClick={() => setIsEmailModalOpen(false)}
                  className="px-4 py-2 border border-slate-200 rounded-xl text-xs font-bold text-slate-650 hover:bg-slate-50 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2 bg-sky-600 hover:bg-sky-700 disabled:bg-sky-400 text-white rounded-xl text-xs font-bold transition-all shadow-md shadow-sky-100"
                >
                  {isSubmitting ? 'Sending...' : 'Send Email'}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.getElementById('erp-main-container') || document.body
      )}

      {/* Follow-Up Form Modal */}
      {isFollowUpModalOpen && (
        <QuotationFollowUpModal
          isOpen={isFollowUpModalOpen}
          onClose={() => setIsFollowUpModalOpen(false)}
          quotationData={{
            quotationNumber: initialData?.quotationNo || initialData?.quotation_no || (initialData?.id ? `QUOT-${initialData.id}` : 'QUOT-DRAFT'),
            customerName: basicInfo.customer || initialData?.customerName || initialData?.customer_name || '-',
            quotationDate: initialData?.date || basicInfo.validityDate || new Date().toISOString().split('T')[0]
          }}
          onSuccess={() => {
            toast.success('Follow-up record added successfully');
          }}
        />
      )}

      {/* Proforma Invoice Form Modal */}
      {isProformaModalOpen && (
        <ProformaInvoiceModal
          isOpen={isProformaModalOpen}
          onClose={() => setIsProformaModalOpen(false)}
          basicInfo={basicInfo}
          items={items}
          quotationNo={initialData?.quotationNo || initialData?.quotation_no || (initialData?.id ? `QUOT-${initialData.id}` : 'QUOT-DRAFT')}
          date={initialData?.date || basicInfo?.validityDate || new Date().toISOString().split('T')[0]}
          inventoryMap={inventoryMap}
        />
      )}

      {/* Confirm Order & Payment Follow-Up Modal */}
      {isConfirmOrderModalOpen && (
        <ConfirmFollowUpModal
          isOpen={isConfirmOrderModalOpen}
          onClose={() => setIsConfirmOrderModalOpen(false)}
          quotationData={{
            quotationNo: baseQuotationNo || (initialData?.id ? `QUOT-${initialData.id}` : 'QUOT-DRAFT'),
            clientName: basicInfo.customer || initialData?.customerName || initialData?.customer_name || '-',
            clientContact: basicInfo.mobile || otherInfo.mobile || '-',
            totalAmount: summary.totalAmount || 0,
            salesPerson: otherInfo.salesPerson || 'Admin'
          }}
          onConfirm={async ({ finalNegotiatedAmount, contactPersonName, contactPersonNumber, hasAdvance, advanceAmount, followUpBy }) => {
            const quotNo = baseQuotationNo || (initialData?.id ? `QUOT-${initialData.id}` : 'QUOT-DRAFT');
            const clientName = basicInfo.customer || initialData?.customerName || initialData?.customer_name || '-';
            const clientContact = basicInfo.mobile || otherInfo.mobile || '-';

            // 1. Create or initialize quotation_payment_progress
            await createPaymentProgress({
              quotation_no: quotNo,
              final_negotiated_amount: finalNegotiatedAmount,
              advance_amt: hasAdvance ? advanceAmount : 0,
              total_invoice_amt: 0,
              after_advance_payment: 0,
              client_name: clientName,
              client_contact: clientContact,
              contact_person_name: contactPersonName,
              contact_person_number: contactPersonNumber,
              status: (hasAdvance && advanceAmount >= finalNegotiatedAmount) ? 'completed' : 'pending'
            });

            // 2. If advance payment made, create entry in payment_logs
            if (hasAdvance && advanceAmount > 0) {
              await createPaymentLog({
                quotation_no: quotNo,
                payment_amount: advanceAmount,
                is_advance: true,
                follow_up_by: followUpBy,
                client_name: clientName,
                client_contact: clientContact,
                contact_person_name: contactPersonName,
                contact_person_number: contactPersonNumber,
                payment_timestamp: new Date().toISOString()
              });
            }

            // 3. Complete normal quotation status transition to Confirmed
            await handleQuickStatusUpdate('Confirmed');
          }}
        />
      )}
    </>
  );
}
