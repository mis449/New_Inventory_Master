import React, { useState, useEffect, useRef, useMemo } from 'react';
import { X, Save, Printer, Eye, Download, Trash2, ChevronDown, ArrowLeft } from 'lucide-react';
import { createChallan, updateChallan, generateNextChallanNo } from '../../services/ChallanService';
import { getInvoicesByChallanId } from '../../services/InvoiceService';
import { createChallanPaymentProgress, createPaymentLog } from '../../services/paymentService';
import ChallanAdvancePaymentModal from './ChallanAdvancePaymentModal';
import NewCustomerModal from '../QuotationForm/NewCustomerModal';
import SearchableDropdown from '../../components/SearchableDropdown';
import useDataStore from '../../store/dataStore';
import { toJpeg } from 'html-to-image';
import { jsPDF } from 'jspdf';
import toast from 'react-hot-toast';

const formatDisplayDate = (dateStr) => {
  if (!dateStr) return '';
  const parts = dateStr.split('-');
  if (parts.length === 3 && parts[0].length === 4) {
    return `${parts[2]}-${parts[1]}-${parts[0]}`;
  }
  return dateStr;
};

export default function ChallanFormModal({ isOpen, onClose, initialData, onSave, defaultToPreview = false, autoDownload = false }) {
  const { items: inventoryItems, fetchItems, getSummaryCardsByCodes, customers, fetchCustomers, addCustomer } = useDataStore();
  const [activeCodeDropdownId, setActiveCodeDropdownId] = useState(null);
  const [activeDescDropdownId, setActiveDescDropdownId] = useState(null);
  const [codeSearchTerms, setCodeSearchTerms] = useState({});
  const [isCustomerModalOpen, setIsCustomerModalOpen] = useState(false);
  const [customerToEdit, setCustomerToEdit] = useState(null);
  const codeDropdownRefs = useRef({});
  const descDropdownRefs = useRef({});

  const inventoryMap = useMemo(() => {
    const map = new Map();
    (inventoryItems || []).forEach(i => {
      const code = (i.ItemCode || i.code || '').toString().trim().toLowerCase();
      if (code && !map.has(code)) {
        map.set(code, i);
      }
    });
    return map;
  }, [inventoryItems]);

  const [formData, setFormData] = useState({
    challan_no: '',
    challan_date: new Date().toISOString().split('T')[0],
    customer_name: '',
    person_name: '',
    address: '',
    gstin: '',
    order_no: '',
    order_date: '',
    through: '',
    pipe: '',
    box: '',
    bag: '',
    bdls: '',
    total: '',
    status: 'Active',
    freight_amount: '',
    items: [{ id: Date.now(), type: 'item', description: '', quantity: 1, unit: 'Nos' }]
  });
  
  const [isPreview, setIsPreview] = useState(defaultToPreview);
  const [showRateAndAmount, setShowRateAndAmount] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isAdvanceModalOpen, setIsAdvanceModalOpen] = useState(false);
  const printRef = useRef(null);
  const autoDownloadDone = useRef(false);

  useEffect(() => {
    if (isOpen) {
      fetchItems();
      fetchCustomers();
      setShowRateAndAmount(true);
    } else {
      // Re-arm for the next open, and reset the view to whatever the caller asked for.
      autoDownloadDone.current = false;
      setIsPreview(defaultToPreview);
    }
  }, [isOpen, fetchItems, fetchCustomers, defaultToPreview]);

  // "Download PDF" straight from the challan list: render the same print layout
  // this modal already uses, generate the file, then close. Reusing it avoids a
  // second PDF implementation that could drift from the on-screen challan.
  useEffect(() => {
    if (!isOpen || !autoDownload || autoDownloadDone.current) return;
    if (!isPreview || !printRef.current) return;

    autoDownloadDone.current = true;
    let cancelled = false;
    // One frame so the print layout is laid out before it is rasterised.
    const timer = setTimeout(async () => {
      await handleDownloadPDF();
      if (!cancelled && onClose) onClose();
    }, 250);

    return () => { cancelled = true; clearTimeout(timer); };
  }, [isOpen, autoDownload, isPreview, formData.challan_no]);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (activeCodeDropdownId !== null) {
        const ref = codeDropdownRefs.current[activeCodeDropdownId];
        if (ref && !ref.contains(e.target)) {
          setActiveCodeDropdownId(null);
        }
      }
      if (activeDescDropdownId !== null) {
        const ref = descDropdownRefs.current[activeDescDropdownId];
        if (ref && !ref.contains(e.target)) {
          setActiveDescDropdownId(null);
        }
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [activeCodeDropdownId, activeDescDropdownId]);

  const fetchCurrQtyForItems = async (itemsList) => {
    const codes = (itemsList || []).map(i => i.itemCode).filter(Boolean);
    if (!codes.length || !getSummaryCardsByCodes) return;
    try {
      const cardMap = await getSummaryCardsByCodes(codes);
      if (cardMap && Object.keys(cardMap).length > 0) {
        setFormData(prev => ({
          ...prev,
          items: (prev.items || []).map(item => {
            const codeKey = (item.itemCode || '').trim().toLowerCase();
            const card = cardMap[codeKey];
            if (card && card.current_qty !== undefined && card.current_qty !== null) {
              return { ...item, current_qty: card.current_qty };
            }
            return item;
          })
        }));
      }
    } catch (err) {
      console.warn('Failed to fetch summary cards for challan items:', err);
    }
  };

  useEffect(() => {
    if (!isOpen) return;

    const initForm = async () => {
      if (initialData) {
        let items = initialData.items?.length > 0 ? [...initialData.items] : [{ id: Date.now(), itemCode: '', description: '', quantity: 1, rate: '', unit: 'Nos', current_qty: '-' }];
        
        // Match challan ID in invoice table and set QTY = orderedQty - dispatchedQty
        if (initialData.id && !defaultToPreview) {
          try {
            const invoices = await getInvoicesByChallanId(initialData.id);
            if (invoices && invoices.length > 0) {
              const invoice = invoices[0];
              items = items.map(item => {
                const invItem = invoice.items?.find(i => 
                  (i.itemCode && item.itemCode && i.itemCode === item.itemCode) || 
                  (i.id && item.id && String(i.id) === String(item.id))
                );
                if (invItem) {
                  const ordered = Number(invItem.orderedQty !== undefined ? invItem.orderedQty : (invItem.quantity || 0));
                  const dispatched = Number(invItem.dispatchedQty || 0);
                  const pending = Math.max(0, ordered - dispatched);
                  return { ...item, quantity: pending };
                }
                return item;
              });
            }
          } catch (error) {
            console.error("Error fetching linked invoice:", error);
          }
        }

        // Normalize items: separate itemCode and description, resolve rate
        items = items.map(item => {
          let code = item.itemCode || item.item_code || item.code || '';
          let desc = item.description || '';
          if (!code && desc && desc.includes(' - ')) {
            const parts = desc.split(' - ');
            code = parts[0].trim();
            desc = parts.slice(1).join(' - ').trim();
          }

          let rate = (item.rate !== undefined && item.rate !== null && item.rate !== '')
            ? item.rate
            : ((item.unitPrice !== undefined && item.unitPrice !== null && item.unitPrice !== '')
                ? item.unitPrice
                : (item.unit_price ?? item.price ?? item.MRP ?? item.mrp ?? ''));

          if ((rate === '' || rate === 0) && inventoryItems && inventoryItems.length > 0) {
            const cleanCode = String(code || '').trim().toLowerCase();
            const cleanDesc = String(desc || '').trim().toLowerCase();
            const found = inventoryItems.find(inv => {
              const invCode = String(inv.ItemCode || inv.code || '').trim().toLowerCase();
              const invName = String(inv.ItemName || inv.name || inv.description || '').trim().toLowerCase();
              return (cleanCode && invCode === cleanCode) || (cleanDesc && invName === cleanDesc);
            });
            if (found) {
              rate = found.MRP ?? found.price ?? found.ItmQtyRate ?? rate;
              if (!code) code = found.ItemCode || found.code || '';
            }
          }

          const qty = Number(item.quantity || 0);
          const numRate = Number(rate || 0);
          const netAmt = (item.netAmount !== undefined && item.netAmount !== null && item.netAmount !== '')
            ? item.netAmount
            : ((qty > 0 && numRate > 0) ? Number((qty * numRate).toFixed(2)) : '');

          return {
            ...item,
            itemCode: code,
            description: desc,
            rate: rate !== '' && rate !== null && rate !== undefined ? rate : '',
            netAmount: netAmt,
            amount: netAmt,
            current_qty: item.current_qty !== undefined ? item.current_qty : '-'
          };
        });
        
        const customerVal = initialData.customer_name || initialData.customerName || '';
        const personVal = initialData.person_name || initialData.personName || customerVal;

        setFormData({
          ...initialData,
          customer_name: customerVal,
          person_name: personVal,
          client_contact: initialData.client_contact || initialData.mobile || (customers || []).find(c => c.name === customerVal)?.mobile || '',
          freight_amount: (initialData.freight_amount !== undefined && initialData.freight_amount !== null) ? initialData.freight_amount : '',
          items
        });
        fetchCurrQtyForItems(items);
      } else {
        const nextNo = await generateNextChallanNo();
        setFormData({
          challan_no: nextNo,
          challan_date: new Date().toISOString().split('T')[0],
          customer_name: '',
          person_name: '',
          address: '',
          gstin: '',
          order_no: '',
          order_date: '',
          through: '',
          pipe: '',
          box: '',
          bag: '',
          bdls: '',
          total: '',
          freight_amount: '',
          status: 'Active',
          items: [{ id: Date.now(), type: 'item', itemCode: '', description: '', quantity: 1, rate: '', unit: 'Nos', current_qty: '-' }]
        });
      }
    };
    
    initForm();
  }, [isOpen, initialData, defaultToPreview]);

  // Backfill rate/code once inventoryItems are loaded if they were initially missing
  useEffect(() => {
    if (!isOpen || !inventoryItems || inventoryItems.length === 0) return;
    setFormData(prev => {
      let changed = false;
      const updated = (prev.items || []).map(item => {
        let code = item.itemCode || '';
        let desc = item.description || '';
        if (!code && desc && desc.includes(' - ')) {
          const parts = desc.split(' - ');
          code = parts[0].trim();
          desc = parts.slice(1).join(' - ').trim();
          changed = true;
        }

        let rate = item.rate;
        if (rate === undefined || rate === null || rate === '' || Number(rate) === 0) {
          const cleanCode = String(code || '').trim().toLowerCase();
          const cleanDesc = String(desc || '').trim().toLowerCase();
          const found = inventoryItems.find(inv => {
            const invCode = String(inv.ItemCode || inv.code || '').trim().toLowerCase();
            const invName = String(inv.ItemName || inv.name || inv.description || '').trim().toLowerCase();
            return (cleanCode && invCode === cleanCode) || (cleanDesc && invName === cleanDesc);
          });
          if (found) {
            const foundRate = found.MRP ?? found.price ?? found.ItmQtyRate ?? '';
            if (foundRate) {
              rate = foundRate;
              if (!code) code = found.ItemCode || found.code || '';
              changed = true;
            }
          }
        }

        if (changed) {
          return { ...item, itemCode: code, description: desc, rate: rate ?? '' };
        }
        return item;
      });

      if (changed) {
        fetchCurrQtyForItems(updated);
        return { ...prev, items: updated };
      }
      return prev;
    });
  }, [isOpen, inventoryItems]);

  if (!isOpen) return null;

  const handleItemChange = (id, field, value) => {
    setFormData(prev => ({
      ...prev,
      items: prev.items.map(item => {
        if (item.id !== id) return item;
        const updated = { ...item, [field]: value };
        if (field === 'quantity' || field === 'rate') {
          const qty = field === 'quantity' ? Number(value || 0) : Number(item.quantity || 0);
          const rate = field === 'rate' ? Number(value || 0) : Number(item.rate || 0);
          const calcNet = (qty > 0 && rate > 0) ? Number((qty * rate).toFixed(2)) : '';
          updated.netAmount = calcNet;
          updated.amount = calcNet;
        }
        return updated;
      })
    }));
  };

  const handleSelectItem = async (rowId, selectedItem) => {
    const desc = selectedItem.ItemName || selectedItem.description || selectedItem.name || '';
    const code = selectedItem.ItemCode || selectedItem.code || '';
    const rate = selectedItem.MRP ?? selectedItem.price ?? selectedItem.ItmQtyRate ?? '';
    const uom = selectedItem.uom || selectedItem.UOM || selectedItem.ItmQtyUOM || selectedItem.unit || '';

    setFormData(prev => ({
      ...prev,
      items: prev.items.map(item => item.id === rowId ? {
        ...item,
        description: desc,
        itemCode: code,
        rate: rate !== '' ? rate : (item.rate || ''),
        uom: uom || item.uom || item.unit || ''
      } : item)
    }));
    setActiveCodeDropdownId(null);
    setActiveDescDropdownId(null);
    setCodeSearchTerms(prev => ({ ...prev, [rowId]: code }));

    // Fetch current_qty from item_tracker_summary_cards
    if (code && getSummaryCardsByCodes) {
      try {
        const cardMap = await getSummaryCardsByCodes([code]);
        const card = cardMap ? cardMap[code.toLowerCase()] : null;
        const currentQty = (card && card.current_qty !== undefined && card.current_qty !== null) ? card.current_qty : 0;
        setFormData(prev => ({
          ...prev,
          items: prev.items.map(item => item.id === rowId ? {
            ...item,
            current_qty: currentQty
          } : item)
        }));
      } catch (err) {
        console.error('Error fetching current_qty for item:', err);
      }
    }
  };

  const addItem = () => {
    setFormData(prev => ({
      ...prev,
      items: [...prev.items, { id: Date.now(), itemCode: '', description: '', quantity: 1, rate: '', unit: 'Nos', current_qty: '-' }]
    }));
  };

  const removeItem = (id) => {
    setFormData(prev => ({
      ...prev,
      items: prev.items.filter(item => item.id !== id)
    }));
  };

  const isConvertedOrder = Boolean(formData.order_no || initialData?.order_no || initialData?.quotation_id);

  const handleCustomerNameChange = (val) => {
    setFormData(prev => ({
      ...prev,
      customer_name: val,
      person_name: isConvertedOrder ? prev.person_name : val
    }));
  };

  const computedChallanTotal = useMemo(() => {
    const itemsTotal = (formData.items || []).reduce((acc, it) => {
      const qty = Number(it.quantity || 0);
      const rate = Number(it.rate || 0);
      const net = (it.netAmount !== undefined && it.netAmount !== null && it.netAmount !== '')
        ? Number(it.netAmount)
        : (qty * rate);
      return acc + (Number(net) || 0);
    }, 0);
    const freight = Number(formData.freight_amount) || 0;
    const computed = itemsTotal + freight;
    return computed > 0 ? Number(computed.toFixed(2)) : (Number(formData.total) || 0);
  }, [formData.items, formData.freight_amount, formData.total]);

  const buildDataToSave = () => {
    const dataToSave = { 
      ...formData,
      person_name: formData.person_name || formData.customer_name,
      freight_amount: (formData.freight_amount !== '' && formData.freight_amount !== null && formData.freight_amount !== undefined)
        ? Number(formData.freight_amount)
        : 0,
      items: (formData.items || []).map(it => {
        const qty = Number(it.quantity || 0);
        const rate = Number(it.rate || 0);
        const netAmt = (it.netAmount !== undefined && it.netAmount !== null && it.netAmount !== '')
          ? Number(it.netAmount)
          : Number((qty * rate).toFixed(2));
        return {
          ...it,
          rate,
          netAmount: netAmt,
          amount: netAmt,
          thumbnail: it.thumbnail_supabase_url || it.thumbnail || ''
        };
      })
    };
    // Not a challan column; the link to the order is kept in order_no.
    delete dataToSave.quotation_id;
    delete dataToSave.id;
    delete dataToSave.created_at;
    delete dataToSave.updated_at;
    delete dataToSave.client_contact;
    return dataToSave;
  };

  const handleSave = async () => {
    if (!formData.customer_name) {
      toast.error('Customer Name is required');
      return;
    }
    
    // If editing an existing challan, update directly
    if (initialData && initialData.id) {
      setIsSubmitting(true);
      try {
        const dataToSave = buildDataToSave();
        const saved = await updateChallan(initialData.id, dataToSave);
        toast.success('Challan updated successfully');
        onSave(saved);
      } catch (error) {
        toast.error('Failed to update challan');
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    // New challan -> open advance payment modal
    setIsAdvanceModalOpen(true);
  };

  const handleAdvanceConfirm = async (paymentDetails) => {
    setIsSubmitting(true);
    try {
      const dataToSave = buildDataToSave();
      if (paymentDetails.client_name) {
        dataToSave.customer_name = paymentDetails.client_name;
      }
      if (paymentDetails.alternate_name) {
        dataToSave.person_name = paymentDetails.alternate_name;
      }

      const saved = await createChallan(dataToSave);
      const challanNo = saved?.challan_no || formData.challan_no;

      // 1. Insert row into challan_payment_progress
      await createChallanPaymentProgress({
        challan_no: challanNo,
        final_total_amt: paymentDetails.final_total_amt,
        total_invoiced_amt: 0,
        advance_amt: paymentDetails.advance_paid ? paymentDetails.advance_amount : 0,
        after_advance_amt: 0,
        client_name: paymentDetails.client_name,
        client_contact: paymentDetails.client_contact,
        contact_person_name: paymentDetails.contact_person_name,
        contact_person_number: paymentDetails.contact_person_number,
        alternate_name: paymentDetails.alternate_name,
        status: (paymentDetails.advance_paid && paymentDetails.advance_amount >= paymentDetails.final_total_amt) ? 'completed' : 'pending'
      });

      // 2. If advance paid, insert row into payment_logs (challan_no in quotation_no column)
      if (paymentDetails.advance_paid && paymentDetails.advance_amount > 0) {
        await createPaymentLog({
          quotation_no: challanNo,
          payment_amount: paymentDetails.advance_amount,
          is_advance: true,
          follow_up_by: paymentDetails.follow_up_by,
          client_name: paymentDetails.client_name,
          client_contact: paymentDetails.client_contact,
          contact_person_name: paymentDetails.contact_person_name,
          contact_person_number: paymentDetails.contact_person_number,
          payment_timestamp: new Date().toISOString()
        });
      }

      toast.success('Challan created and payment progress recorded!');
      onSave(saved);
    } catch (error) {
      console.error('Error creating challan with payment progress:', error);
      toast.error('Failed to create challan');
    } finally {
      setIsSubmitting(false);
    }
  };

  const pages = useMemo(() => {
    const rawItems = formData.items && formData.items.length > 0 ? formData.items : [];
    const hasFreight = Boolean(
      formData.freight_amount !== '' && 
      formData.freight_amount !== null && 
      formData.freight_amount !== undefined && 
      Number(formData.freight_amount) > 0
    );

    const allRows = rawItems.map((item) => ({
      ...item,
      rowType: 'item'
    }));

    if (hasFreight) {
      allRows.push({
        id: '__freight_row__',
        rowType: 'freight',
        description: 'Freight',
        quantity: '',
        rate: '',
        amount: formData.freight_amount
      });
    }

    if (allRows.length === 0) {
      return [{
        pageNum: 1,
        items: [],
        emptyCount: 12
      }];
    }

    // Dynamic height calculation per row
    const getItemHeight = (item) => {
      if (item.rowType === 'freight') return 28;

      const code = String(item.itemCode || (item.description && item.description.includes(' - ') ? item.description.split(' - ')[0] : ''));
      const desc = String((code && item.description && item.description.startsWith(code + ' - ')) 
        ? item.description.substring(code.length + 3) 
        : (item.description || ''));

      // Check wrapping lines for item code (~10 chars per line in 90px column)
      const codeLines = Math.max(1, Math.ceil((code.length || 0) / 10));
      // Check wrapping lines for description (~28 chars per line in 210px column)
      const descLines = Math.max(1, Math.ceil((desc.length || 0) / 28));
      const maxLines = Math.max(codeLines, descLines);

      if (maxLines === 1) return 28;
      if (maxLines === 2) return 42;
      if (maxLines === 3) return 56;
      return 28 + (maxLines - 1) * 14;
    };

    // Maximum safe height in pixels for table rows on an A5 page
    const MAX_PAGE_TABLE_HEIGHT = 355;

    const result = [];
    let currentSlice = [];
    let currentHeight = 0;

    for (let i = 0; i < allRows.length; i++) {
      const row = allRows[i];
      const h = getItemHeight(row);

      // If adding this row exceeds the page height limit, wrap to next page
      if (currentSlice.length > 0 && (currentHeight + h > MAX_PAGE_TABLE_HEIGHT)) {
        const remainingSpace = Math.max(0, MAX_PAGE_TABLE_HEIGHT - currentHeight);
        const emptyCount = Math.floor(remainingSpace / 28);
        result.push({
          pageNum: result.length + 1,
          items: currentSlice,
          emptyCount
        });
        currentSlice = [row];
        currentHeight = h;
      } else {
        currentSlice.push(row);
        currentHeight += h;
      }
    }

    if (currentSlice.length > 0) {
      const remainingSpace = Math.max(0, MAX_PAGE_TABLE_HEIGHT - currentHeight);
      const emptyCount = Math.floor(remainingSpace / 28);
      result.push({
        pageNum: result.length + 1,
        items: currentSlice,
        emptyCount
      });
    }

    return result;
  }, [formData.items, formData.freight_amount]);

  const handleDownloadPDF = async () => {
    if (!printRef.current) return;
    
    try {
      toast.loading('Generating PDF...', { id: 'pdf-toast' });
      
      const pageElements = printRef.current.querySelectorAll('.challan-print-page');
      const targetPages = (pageElements && pageElements.length > 0) ? Array.from(pageElements) : [printRef.current];

      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: [148, 210] // Exact standard A5 portrait
      });

      for (let i = 0; i < targetPages.length; i++) {
        const pageEl = targetPages[i];
        const imgData = await toJpeg(pageEl, { 
          quality: 1.0, 
          pixelRatio: 2,
          skipFonts: true // Prevents SecurityError on cross-origin CSS fonts
        });
        
        if (i > 0) {
          pdf.addPage([148, 210], 'portrait');
        }
        pdf.addImage(imgData, 'JPEG', 0, 0, 148, 210);
      }
      
      pdf.save(`Challan_${formData.challan_no || 'Document'}.pdf`);

      toast.success('PDF Downloaded Successfully!', { id: 'pdf-toast' });
    } catch (err) {
      console.error('PDF Error:', err);
      toast.error('Failed to generate PDF: ' + (err.message || 'Unknown error'), { id: 'pdf-toast' });
    }
  };

  const getUomForItem = (item) => {
    if (item.rowType === 'freight') return '';

    if (item.uom && String(item.uom).trim()) {
      return String(item.uom).trim();
    }
    if (item.UOM && String(item.UOM).trim()) {
      return String(item.UOM).trim();
    }

    const code = item.itemCode || (item.description && item.description.includes(' - ') ? item.description.split(' - ')[0] : '');
    const cleanCode = code ? String(code).trim().toLowerCase() : '';

    if (cleanCode && inventoryItems && inventoryItems.length > 0) {
      const found = inventoryItems.find(inv => {
        const invCode = String(inv.ItemCode || inv.code || '').trim().toLowerCase();
        return invCode === cleanCode;
      });
      if (found) {
        const foundUom = found.uom || found.UOM || found.ItmQtyUOM || '';
        if (String(foundUom).trim()) {
          return String(foundUom).trim();
        }
      }
    }

    if (item.unit && String(item.unit).trim() && String(item.unit).trim().toLowerCase() !== 'nos') {
      return String(item.unit).trim();
    }

    return '';
  };

  const printPreviewContent = (
    <div ref={printRef} className="flex flex-col gap-6 items-center w-full">
      {pages.map((pageData, pageIdx) => (
        <div key={pageIdx} className="flex flex-col items-center">
          {pages.length > 1 && (
            <div className="text-xs font-bold text-slate-500 mb-1.5 select-none bg-slate-200/80 px-3 py-0.5 rounded-full">
              Page {pageData.pageNum} of {pages.length}
            </div>
          )}
          <div 
            className="challan-print-page bg-white shadow-xl font-sans text-black flex flex-col shrink-0 p-2.5 pb-2" 
            style={{ 
              width: '148mm', 
              height: '210mm', 
              minWidth: '148mm', 
              maxWidth: '148mm', 
              minHeight: '210mm', 
              maxHeight: '210mm',
              boxSizing: 'border-box',
              overflow: 'hidden'
            }}
          >
            {/* 4-Sided Outer Border Box Enclosing the Entire Page */}
            <div className="border-[2.5px] border-black flex-1 flex flex-col min-h-0">

              {/* Header */}
              <div className="p-2 pb-1.5 flex flex-col shrink-0">
                <div className="relative flex justify-between items-start text-xs font-bold mb-1 px-1 shrink-0">
                  <div className="tracking-wide text-[11px]">GSTIN : 22AAKFP3460D1ZL</div>
                  <div className="absolute left-1/2 -translate-x-1/2 text-xl font-black uppercase tracking-widest border-b-2 border-black px-4 leading-none pb-0.5">
                    CHALLAN
                  </div>
                  <div className="text-right leading-tight tracking-wide text-[10px]">
                    H.O : 4700501<br/>
                    B.O : 4900603
                  </div>
                </div>

                <div className="text-center mt-1 mb-1 shrink-0">
                  <h1 className="text-[22px] leading-tight font-black tracking-wider font-serif whitespace-nowrap" style={{ transform: 'scaleY(1.1)' }}>
                    PAREKH SANITARY STORES
                  </h1>
                  <div className="mt-0.5 text-[11px] font-bold leading-tight">
                    <p>H.O. : C-1,3 & 4, Rishabh Complex, M.G. Road, Raipur (C.G.)</p>
                    <p>B.O. : Opp. Colours Mall, Pachpedi Naka, Raipur (C.G.)</p>
                  </div>
                </div>

                <div className="flex items-center text-xs font-bold pt-1 px-1 shrink-0">
                  <span className="mr-2 tracking-wide text-[10.5px] shrink-0">Distributer :</span>
                  <div className="flex-1 text-[9px] font-bold tracking-tight whitespace-nowrap uppercase">
                    TOTO, LAUFEN, ROCA, PARRYWARE, DELTA, GEBERIT, VIEGA, FRANKE, JAYNA, GROHE, AO-SMITH
                  </div>
                </div>
              </div>

              {/* Horizontal Divider between Header and Form Details */}
              <div className="border-b-[2.5px] border-black shrink-0"></div>

              {/* Form Details */}
              <div className="p-2 pb-1.5 text-sm font-bold flex flex-col gap-2 shrink-0">
                {/* Row 1 */}
                <div className="flex justify-between items-end">
                  <div className="flex w-1/2 items-end">
                    <span className="mr-2 pb-0.5 text-xs">No. PG/</span>
                    <span className="flex-1 border-b-[1.5px] border-black text-red-600 font-normal px-2 text-xl leading-none text-center pb-0.5 font-serif italic">{formData.challan_no}</span>
                  </div>
                  <div className="flex w-1/3 items-end">
                    <span className="mr-2 pb-0.5 text-xs">Date</span>
                    <span className="flex-1 border-b-[1.5px] border-black font-normal px-2 text-base leading-none text-center pb-0.5">{formatDisplayDate(formData.challan_date)}</span>
                  </div>
                </div>
                
                {/* Row 2 */}
                <div className="flex items-end">
                  <span className="mr-2 pb-0.5 text-xs">M/s.</span>
                  <span className="flex-1 border-b-[1.5px] border-black font-normal px-2 text-base leading-none pb-0.5 truncate">{formData.customer_name}</span>
                </div>
                
                {/* Row 3 (Address) */}
                <div className="flex items-end">
                  <span className="flex-1 border-b-[1.5px] border-black font-normal px-2 text-sm leading-none pb-0.5 min-h-[22px] text-right pr-6 truncate">{formData.address}</span>
                </div>

                {/* Row 4 */}
                <div className="flex justify-between items-end">
                  <div className="flex flex-1 items-end">
                    <span className="mr-2 pb-0.5 text-xs">Order No.</span>
                    <span className="flex-1 border-b-[1.5px] border-black font-normal px-2 leading-none pb-0.5 text-center text-xs truncate">{formData.order_no || '\u00A0'}</span>
                  </div>
                  <div className="flex flex-1 mx-2 items-end">
                    <span className="mr-2 pb-0.5 text-xs">Date</span>
                    <span className="flex-1 border-b-[1.5px] border-black font-normal px-2 leading-none pb-0.5 text-center text-xs">{formData.order_date ? formatDisplayDate(formData.order_date) : '\u00A0'}</span>
                  </div>
                  <div className="flex flex-[1.2] items-end">
                    <span className="mr-2 pb-0.5 text-xs">Through</span>
                    <span className="flex-1 border-b-[1.5px] border-black font-normal px-2 leading-none pb-0.5 text-center text-sm truncate">{formData.through || '\u00A0'}</span>
                  </div>
                </div>
              </div>

              {/* Table with its own clean top and bottom borders */}
              <div className="border-t-[2.5px] border-b-[2.5px] border-black flex-1 flex flex-col min-h-0">
                <div className="flex border-b-[2px] border-black text-xs font-bold text-center shrink-0 bg-white">
                  <div className="w-[12%] border-r-[2.5px] border-black py-1">Qty.</div>
                  <div className="w-[17%] border-r-[2.5px] border-black py-1">Item Code</div>
                  <div className="flex-1 border-r-[2.5px] border-black py-1">Descriptions Of Material</div>
                  <div className="w-[14%] border-r-[2.5px] border-black py-1">Rate</div>
                  <div className="w-[17%] py-1">Net Amount</div>
                </div>
                
                <div className="flex-1 flex flex-col min-h-0">
                  {pageData.items.map((item) => {
                    if (item.rowType === 'freight') {
                      return (
                        <div key="__freight_row__" className="flex border-b-[1.5px] border-black text-xs min-h-[28px] items-stretch shrink-0 last:border-b-0">
                          <div className="w-[12%] border-r-[2.5px] border-black px-1 py-1 text-center font-bold flex items-center justify-center"></div>
                          <div className="w-[17%] border-r-[2.5px] border-black px-1 py-1 font-bold text-center flex items-center justify-center"></div>
                          <div className="flex-1 border-r-[2.5px] border-black px-2 py-1 font-bold flex items-center">Freight</div>
                          <div className="w-[14%] border-r-[2.5px] border-black px-1 py-1 text-center font-bold flex items-center justify-center"></div>
                          <div className="w-[17%] px-1 py-1 text-center font-bold flex items-center justify-center">{showRateAndAmount ? (item.amount || '') : ''}</div>
                        </div>
                      );
                    }

                    const code = item.itemCode || (item.description && item.description.includes(' - ') ? item.description.split(' - ')[0] : '');
                    const desc = (code && item.description && item.description.startsWith(code + ' - ')) 
                      ? item.description.substring(code.length + 3) 
                      : item.description;

                    const itemUom = getUomForItem(item);

                    return (
                      <div key={item.id} className="flex border-b-[1.5px] border-black text-xs min-h-[28px] items-stretch shrink-0 last:border-b-0">
                        <div className="w-[12%] border-r-[2.5px] border-black px-1 py-1 text-center font-bold flex items-center justify-center text-[10.5px] leading-tight break-words">
                          {item.quantity}{itemUom ? ` ${itemUom}` : ''}
                        </div>
                        <div className="w-[17%] border-r-[2.5px] border-black px-1 py-1 font-bold text-center break-words leading-tight flex items-center justify-center text-[10.5px]">{code}</div>
                        <div className="flex-1 border-r-[2.5px] border-black px-2 py-1 font-bold whitespace-normal break-words leading-tight flex items-center text-[11px]">{desc}</div>
                        <div className="w-[14%] border-r-[2.5px] border-black px-1 py-1 text-center font-bold flex items-center justify-center">{showRateAndAmount ? (item.rate || '') : ''}</div>
                        <div className="w-[17%] px-1 py-1 text-center font-bold flex items-center justify-center">{showRateAndAmount ? ((item.quantity && item.rate) ? Number((Number(item.quantity) * Number(item.rate)).toFixed(2)) : (item.netAmount || '')) : ''}</div>
                      </div>
                    );
                  })}

                  {/* Fill empty rows */}
                  {[...Array(pageData.emptyCount)].map((_, i) => (
                    <div key={`empty-${i}`} className="flex border-b-[1.5px] border-black text-xs h-[28px] min-h-[28px] shrink-0 last:border-b-0">
                      <div className="w-[12%] h-full border-r-[2.5px] border-black"></div>
                      <div className="w-[17%] h-full border-r-[2.5px] border-black"></div>
                      <div className="flex-1 h-full border-r-[2.5px] border-black"></div>
                      <div className="w-[14%] h-full border-r-[2.5px] border-black"></div>
                      <div className="w-[17%] h-full"></div>
                    </div>
                  ))}

                  {/* Fill remaining empty space seamlessly down to the bottom border */}
                  <div className="flex flex-1 min-h-0">
                    <div className="w-[12%] h-full border-r-[2.5px] border-black"></div>
                    <div className="w-[17%] h-full border-r-[2.5px] border-black"></div>
                    <div className="flex-1 h-full border-r-[2.5px] border-black"></div>
                    <div className="w-[14%] h-full border-r-[2.5px] border-black"></div>
                    <div className="w-[17%] h-full"></div>
                  </div>
                </div>
              </div>

              {/* Footer Summary - directly attached below table with zero gap */}
              <div className="flex flex-col text-xs font-bold shrink-0 bg-white">
                <div className="flex items-center justify-between p-1.5 border-b-[2px] border-black px-3">
                  <div className="flex items-center gap-1.5">Pipe <div className="w-10 h-5 border-[1.5px] border-black text-center font-bold text-xs flex items-center justify-center leading-none">{formData.pipe}</div></div>
                  <div className="flex items-center gap-1.5">Box <div className="w-10 h-5 border-[1.5px] border-black text-center font-bold text-xs flex items-center justify-center leading-none">{formData.box}</div></div>
                  <div className="flex items-center gap-1.5">Bag <div className="w-10 h-5 border-[1.5px] border-black text-center font-bold text-xs flex items-center justify-center leading-none">{formData.bag}</div></div>
                  <div className="flex items-center gap-1.5">Bdls. <div className="w-10 h-5 border-[1.5px] border-black text-center font-bold text-xs flex items-center justify-center leading-none">{formData.bdls}</div></div>
                  <div className="flex items-center gap-1.5">Total <div className="w-16 h-5 border-[1.5px] border-black text-center font-bold text-xs flex items-center justify-center leading-none">{formData.total}</div></div>
                </div>

                <div className="p-2 px-3 flex justify-between items-end relative min-h-[68px]">
                  <div className="text-[10.5px] leading-tight">
                    <div className="flex items-start gap-1 font-bold mb-0.5"><span className="text-sm leading-none mt-[-2px]">●</span> <span>Received the above item in good condition.</span></div>
                    <div className="flex items-start gap-1 font-bold"><span className="text-sm leading-none mt-[-2px]">●</span> <span>Goods once sold will not be taken back. E.& O.E.</span></div>
                    <div className="mt-4 ml-2">Customer's Signature</div>
                  </div>
                  <div className="absolute bottom-1.5 left-[48%] -translate-x-1/2 text-center text-[10px] font-bold text-slate-700 pb-0.5 whitespace-nowrap">
                    page {pageData.pageNum} out of {pages.length}
                  </div>
                  <div className="text-right pb-0.5">
                    <div className="font-bold text-xs tracking-wide">For, PAREKH SANITARY STORES</div>
                  </div>
                </div>
              </div>

            </div>
          </div>
        </div>
      ))}
    </div>
  );

  return (
    <div className="absolute inset-0 z-50 flex flex-col bg-white rounded-2xl overflow-hidden">
      <div className="w-full h-full flex flex-col overflow-hidden">
        
        {/* Content */}
        <div className="flex-1 overflow-auto bg-slate-50 p-4 md:p-6 pb-24 relative">
          {/* Floating Close Button */}
          <button 
            onClick={onClose} 
            className="absolute top-4 right-4 z-10 p-2 bg-white text-slate-400 hover:bg-red-50 hover:text-red-500 rounded-full shadow-sm border border-slate-200 transition-colors"
          >
            <X size={20} />
          </button>
          {isPreview ? (
            <div className="w-full overflow-x-auto pb-8">
              <div className="w-fit mx-auto">
                {printPreviewContent}
              </div>
            </div>
          ) : (
            <div className="w-full">
              <div className="bg-white p-6 md:p-8 rounded-xl border border-slate-200 shadow-sm flex flex-col gap-8 w-full">
                
                {/* Top Fields */}
                <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-bold text-emerald-700 uppercase">Customer Name *</label>
                      {formData.customer_name && (
                        <button 
                          type="button" 
                          onClick={() => {
                            const matchedCustomer = (customers || []).find(c => c.name === formData.customer_name);
                            if (matchedCustomer) {
                              setCustomerToEdit(matchedCustomer);
                              setIsCustomerModalOpen(true);
                            }
                          }}
                          className="text-[10px] font-bold bg-white text-emerald-700 border border-emerald-200 px-1.5 py-0.5 rounded flex items-center gap-1 hover:bg-emerald-50 shadow-xs transition cursor-pointer"
                          title="Edit Customer Details"
                        >
                          Edit
                        </button>
                      )}
                    </div>
                    <SearchableDropdown
                      options={(customers || []).map(c => ({ value: c.name, label: c.name }))}
                      value={formData.customer_name || ''}
                      onChange={(val) => {
                        const matchedCustomer = (customers || []).find(c => c.name === val);
                        setFormData(prev => ({
                          ...prev,
                          customer_name: val,
                          client_contact: matchedCustomer?.mobile || prev.client_contact || '',
                          person_name: isConvertedOrder ? prev.person_name : (prev.person_name === prev.customer_name || !prev.person_name ? val : prev.person_name),
                          address: matchedCustomer ? (matchedCustomer.address || matchedCustomer.areaPinCode || prev.address) : prev.address,
                          gstin: matchedCustomer ? (matchedCustomer.gstin || matchedCustomer.gst || prev.gstin) : prev.gstin
                        }));
                      }}
                      onAdd={() => {
                        setCustomerToEdit(null);
                        setIsCustomerModalOpen(true);
                      }}
                      placeholder="-- Select Customer --"
                      className="w-full"
                      height="h-[40px]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-emerald-700 uppercase mb-1">Person Name *</label>
                    <input 
                      type="text" 
                      value={formData.person_name || ''} 
                      onChange={e => setFormData({...formData, person_name: e.target.value})} 
                      disabled={isConvertedOrder}
                      title={isConvertedOrder ? "Person Name is pre-filled from quotation customer name" : ""}
                      className={`w-full p-2 border border-slate-300 rounded focus:border-emerald-500 outline-none ${
                        isConvertedOrder ? 'bg-slate-100 text-slate-500 cursor-not-allowed font-medium' : ''
                      }`} 
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-emerald-700 uppercase mb-1">Address</label>
                    <input type="text" value={formData.address} onChange={e => setFormData({...formData, address: e.target.value})} className="w-full p-2 border border-slate-300 rounded focus:border-emerald-500 outline-none" />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-emerald-700 uppercase mb-1">Challan Date</label>
                    <input type="date" value={formData.challan_date} onChange={e => setFormData({...formData, challan_date: e.target.value})} className="w-full p-2 border border-slate-300 rounded focus:border-emerald-500 outline-none" />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-emerald-700 uppercase mb-1">Order Date <span className="text-red-500">*</span></label>
                    <input type="date" value={formData.order_date || ''} onChange={e => setFormData({...formData, order_date: e.target.value})} className="w-full p-2 border border-slate-300 rounded focus:border-emerald-500 outline-none" />
                  </div>
                  <div className="md:col-span-3">
                    <label className="block text-xs font-bold text-emerald-700 uppercase mb-1">Through</label>
                    <input type="text" value={formData.through} onChange={e => setFormData({...formData, through: e.target.value})} className="w-full p-2 border border-slate-300 rounded focus:border-emerald-500 outline-none" placeholder="e.g. Courier, Transport Name" />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-emerald-700 uppercase mb-1">Freight Amount</label>
                    <input 
                      type="number" 
                      placeholder="0" 
                      value={formData.freight_amount ?? ''} 
                      onChange={e => setFormData(prev => ({ ...prev, freight_amount: e.target.value }))} 
                      className="w-full p-2 border border-slate-300 rounded focus:border-emerald-500 outline-none" 
                    />
                  </div>
                </div>

                {/* Items Delivery */}
                <div>
                  <h3 className="text-sm font-bold text-emerald-800 mb-4 border-b pb-2">Items Delivery</h3>
                  <div className="space-y-3">
                    <div className="flex gap-3 items-center text-xs font-bold text-slate-500 uppercase px-1 mb-2 border-b pb-2">
                      <div className="w-10 text-center">SN</div>
                      <div className="w-32">Item Code</div>
                      <div className="flex-1">Description of Material</div>
                      <div className="w-20 text-center">Curr Qty</div>
                      <div className="w-20 text-center">Qty</div>
                      <div className="w-24 text-center">Rate</div>
                      <div className="w-28 text-center">Net Amount</div>
                      <div className="w-8"></div>
                    </div>
                    {formData.items.map((item, idx) => (
                      <div key={item.id} className="flex gap-3 items-start">
                        <div className="w-10 pt-2 text-center text-sm font-bold text-slate-400">{idx + 1}</div>
                        
                        {/* Item Code with Search Dropdown */}
                        <div className="w-32 relative" ref={el => codeDropdownRefs.current[item.id] = el}>
                          <input 
                            type="text" 
                            placeholder="Item code" 
                            value={activeCodeDropdownId === item.id ? (codeSearchTerms[item.id] ?? item.itemCode ?? '') : (item.itemCode || '')} 
                            onChange={e => {
                              const codeVal = e.target.value;
                              setCodeSearchTerms(prev => ({ ...prev, [item.id]: codeVal }));
                              handleItemChange(item.id, 'itemCode', codeVal);
                              setActiveCodeDropdownId(item.id);
                              setActiveDescDropdownId(null);
                            }} 
                            onFocus={() => {
                              setActiveCodeDropdownId(item.id);
                              setActiveDescDropdownId(null);
                              setCodeSearchTerms(prev => ({ ...prev, [item.id]: item.itemCode || '' }));
                            }}
                            onBlur={() => {
                              const term = (codeSearchTerms[item.id] ?? item.itemCode ?? '').trim().toLowerCase();
                              const match = inventoryMap.get(term);
                              if (match) {
                                const canonicalCode = match.ItemCode || match.code;
                                if (item.itemCode !== canonicalCode) {
                                  handleSelectItem(item.id, match);
                                }
                              }
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                const term = (codeSearchTerms[item.id] ?? item.itemCode ?? '').trim().toLowerCase();
                                const match = inventoryMap.get(term);
                                if (match) {
                                  handleSelectItem(item.id, match);
                                  setActiveCodeDropdownId(null);
                                  setTimeout(() => document.getElementById(`qty-${item.id}`)?.focus(), 10);
                                }
                              } else if (e.key === 'Escape') {
                                setActiveCodeDropdownId(null);
                              }
                            }}
                            className="w-full p-2 border border-slate-300 rounded focus:border-emerald-500 outline-none text-sm font-medium" 
                            autoComplete="off"
                          />

                          {activeCodeDropdownId === item.id && (() => {
                            const term = (codeSearchTerms[item.id] ?? '').toLowerCase().trim();
                            const filtered = (inventoryItems || []).filter(inv => {
                              const code = (inv.ItemCode || inv.code || '').toLowerCase();
                              const name = (inv.ItemName || inv.name || inv.description || '').toLowerCase();
                              return !term || code.includes(term) || name.includes(term);
                            }).slice(0, 100);

                            if (filtered.length === 0) return null;

                            return (
                              <div className="absolute left-0 top-full mt-1 bg-white border border-slate-200 rounded-xl shadow-2xl z-[200] min-w-[360px] sm:min-w-[440px] max-w-[90vw] overflow-hidden animate-in fade-in zoom-in-95 duration-100">
                                <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                                  {filtered.map((inv, iIdx) => {
                                    const code = inv.ItemCode || inv.code;
                                    const name = inv.ItemName || inv.name || inv.description;
                                    const price = inv.MRP ?? inv.price ?? inv.ItmQtyRate;
                                    const isSelected = item.itemCode === code;

                                    return (
                                      <div
                                        key={inv.ItmID || inv.id || iIdx}
                                        onMouseDown={(e) => {
                                          e.preventDefault();
                                          handleSelectItem(item.id, inv);
                                          setTimeout(() => document.getElementById(`qty-${item.id}`)?.focus(), 10);
                                        }}
                                        className={`px-3 py-2 cursor-pointer hover:bg-emerald-50/70 border-b border-slate-50 last:border-0 flex justify-between items-center transition-colors ${
                                          isSelected ? 'bg-emerald-50/90 font-semibold' : ''
                                        }`}
                                      >
                                        <div className="flex flex-col pr-3 min-w-0">
                                          <span className="text-xs font-bold text-slate-800">
                                            {code}
                                          </span>
                                          {name && (
                                            <span className="text-[11px] text-slate-500 whitespace-normal mt-0.5 line-clamp-2">
                                              {name}
                                            </span>
                                          )}
                                        </div>
                                        {price > 0 && (
                                          <span className="font-semibold text-emerald-700 text-xs shrink-0 ml-2">
                                            ₹{price}
                                          </span>
                                        )}
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            );
                          })()}
                        </div>

                        {/* Description of Material with Enlarged Dropdown */}
                        <div className="flex-1 relative" ref={el => descDropdownRefs.current[item.id] = el}>
                          <div className="relative flex items-center">
                            <input 
                              type="text" 
                              placeholder="Description of material" 
                              value={item.description || ''} 
                              onChange={e => {
                                handleItemChange(item.id, 'description', e.target.value);
                                setActiveDescDropdownId(item.id);
                                setActiveCodeDropdownId(null);
                              }} 
                              onFocus={() => {
                                setActiveDescDropdownId(item.id);
                                setActiveCodeDropdownId(null);
                              }}
                              className="w-full p-2 pr-8 border border-slate-300 rounded focus:border-emerald-500 outline-none text-sm" 
                            />
                            <ChevronDown size={16} className="absolute right-2 text-slate-400 pointer-events-none" />
                          </div>

                          {activeDescDropdownId === item.id && (() => {
                            const term = `${item.itemCode || ''} ${item.description || ''}`.toLowerCase().trim();
                            const filtered = (inventoryItems || []).filter(inv => {
                              const code = (inv.ItemCode || inv.code || '').toLowerCase();
                              const name = (inv.ItemName || inv.name || inv.description || '').toLowerCase();
                              const brand = (inv.BrandName || inv.brand || '').toLowerCase();
                              return !term || code.includes(term) || name.includes(term) || brand.includes(term) || term.includes(code);
                            }).slice(0, 100);

                            if (filtered.length === 0) return null;

                            return (
                              <div className="absolute left-0 top-full mt-1 bg-white border border-slate-200 rounded-xl shadow-2xl z-[200] min-w-[500px] md:min-w-[680px] max-w-[92vw] overflow-hidden animate-in fade-in zoom-in-95 duration-100">
                                <div className="max-h-84 overflow-y-auto divide-y divide-slate-100">
                                  {filtered.map((inv, iIdx) => {
                                    const code = inv.ItemCode || inv.code;
                                    const name = inv.ItemName || inv.name || inv.description;
                                    const brand = inv.BrandName || inv.brand;
                                    const price = inv.MRP ?? inv.price ?? inv.ItmQtyRate;

                                    return (
                                      <div
                                        key={inv.ItmID || inv.id || iIdx}
                                        onMouseDown={(e) => {
                                          e.preventDefault();
                                          handleSelectItem(item.id, inv);
                                          setTimeout(() => document.getElementById(`qty-${item.id}`)?.focus(), 10);
                                        }}
                                        className="p-3 cursor-pointer hover:bg-emerald-50/70 transition-colors flex justify-between items-start gap-3"
                                      >
                                        <div className="flex flex-col min-w-0 flex-1">
                                          <div className="flex items-center gap-2 flex-wrap mb-1">
                                            {code && (
                                              <span className="font-extrabold text-emerald-800 bg-emerald-100/70 px-2 py-0.5 rounded text-xs">
                                                {code}
                                              </span>
                                            )}
                                            {brand && (
                                              <span className="text-[10px] uppercase font-bold text-slate-500 bg-slate-100 px-2 py-0.5 rounded">
                                                {brand}
                                              </span>
                                            )}
                                          </div>
                                          <span className="text-xs text-slate-800 font-medium whitespace-normal break-words leading-relaxed">
                                            {name}
                                          </span>
                                        </div>
                                        {price > 0 && (
                                          <div className="text-right shrink-0">
                                            <span className="font-bold text-emerald-700 text-sm">
                                              ₹{Number(price).toLocaleString('en-IN')}
                                            </span>
                                          </div>
                                        )}
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            );
                          })()}
                        </div>

                        {/* Curr Qty Column (Form Modal only - not in PDF) */}
                        <div className="w-20">
                          <div 
                            className="w-full p-2 bg-slate-50 border border-slate-200 text-sm rounded text-center text-indigo-700 font-bold select-none" 
                            title="Current available stock in inventory"
                          >
                            {item.current_qty !== undefined && item.current_qty !== null ? item.current_qty : '-'}
                          </div>
                        </div>

                        <div className="w-20">
                          <input 
                            id={`qty-${item.id}`} 
                            type="number" 
                            placeholder="Qty" 
                            value={item.quantity} 
                            onChange={e => handleItemChange(item.id, 'quantity', e.target.value)} 
                            className="w-full p-2 border border-slate-300 rounded focus:border-emerald-500 outline-none text-sm text-center" 
                          />
                        </div>
                        <div className="w-24">
                          <input type="number" placeholder="Rate" value={item.rate ?? ''} onChange={e => handleItemChange(item.id, 'rate', e.target.value)} className="w-full p-2 border border-slate-300 rounded focus:border-emerald-500 outline-none text-sm text-center" />
                        </div>
                        <div className="w-28">
                          <input type="number" placeholder="Net Amount" value={((item.quantity !== '' && item.rate !== '' && item.rate !== undefined && item.rate !== null) ? Number((Number(item.quantity || 0) * Number(item.rate || 0)).toFixed(2)) : (item.netAmount || ''))} readOnly className="w-full p-2 border border-slate-300 bg-slate-50 rounded focus:border-emerald-500 outline-none text-sm text-center font-semibold" />
                        </div>
                        <button onClick={() => removeItem(item.id)} className="p-2 text-red-400 hover:bg-red-50 hover:text-red-600 rounded">
                          <Trash2 size={18} />
                        </button>
                      </div>
                    ))}

                    {/* Freight Row */}
                    <div className="flex gap-3 items-center bg-slate-50/70 p-1 rounded-lg border border-slate-200/80">
                      <div className="w-10 text-center text-sm font-bold text-slate-500">
                        {formData.items.length + 1}
                      </div>
                      <div className="w-32">
                        <input
                          type="text"
                          disabled
                          value=""
                          className="w-full p-2 border border-transparent bg-transparent text-sm text-center cursor-not-allowed"
                        />
                      </div>
                      <div className="flex-1">
                        <input
                          type="text"
                          readOnly
                          value="Freight"
                          className="w-full p-2 border border-slate-200 bg-white/70 rounded text-sm font-semibold text-slate-700 cursor-default outline-none"
                        />
                      </div>
                      <div className="w-20">
                        <input
                          type="text"
                          disabled
                          value=""
                          className="w-full p-2 border border-transparent bg-transparent text-sm text-center cursor-not-allowed"
                        />
                      </div>
                      <div className="w-20">
                        <input
                          type="text"
                          disabled
                          value=""
                          className="w-full p-2 border border-transparent bg-transparent text-sm text-center cursor-not-allowed"
                        />
                      </div>
                      <div className="w-24">
                        <input
                          type="text"
                          disabled
                          value=""
                          className="w-full p-2 border border-transparent bg-transparent text-sm text-center cursor-not-allowed"
                        />
                      </div>
                      <div className="w-28">
                        <input
                          type="text"
                          readOnly
                          placeholder=""
                          value={formData.freight_amount || ''}
                          className="w-full p-2 border border-slate-300 bg-slate-50 rounded text-sm text-center font-semibold cursor-default outline-none"
                        />
                      </div>
                      <div className="w-8"></div>
                    </div>
                    
                    <div className="pt-2">
                      <button 
                        onClick={addItem}
                        type="button"
                        className="flex items-center gap-1.5 text-xs font-bold text-emerald-600 hover:text-emerald-700 bg-emerald-50 hover:bg-emerald-100 px-3 py-2 rounded-lg transition-colors"
                      >
                        + Add Item
                      </button>
                    </div>
                  </div>
                </div>

                {/* Bottom Summary Edit Boxes */}
                <div className="flex flex-wrap items-center gap-4 text-sm font-bold text-slate-700 pt-2 border-t border-slate-100">
                  <div className="flex items-center gap-2"><span>Pipe</span> <input type="text" value={formData.pipe} onChange={e => setFormData({...formData, pipe: e.target.value})} className="w-16 p-1 border border-slate-300 rounded outline-none text-center focus:border-emerald-500" /></div>
                  <div className="flex items-center gap-2"><span>Box</span> <input type="text" value={formData.box} onChange={e => setFormData({...formData, box: e.target.value})} className="w-16 p-1 border border-slate-300 rounded outline-none text-center focus:border-emerald-500" /></div>
                  <div className="flex items-center gap-2"><span>Bag</span> <input type="text" value={formData.bag} onChange={e => setFormData({...formData, bag: e.target.value})} className="w-16 p-1 border border-slate-300 rounded outline-none text-center focus:border-emerald-500" /></div>
                  <div className="flex items-center gap-2"><span>Bdls.</span> <input type="text" value={formData.bdls} onChange={e => setFormData({...formData, bdls: e.target.value})} className="w-16 p-1 border border-slate-300 rounded outline-none text-center focus:border-emerald-500" /></div>
                  <div className="flex items-center gap-2 ml-auto"><span>Total</span> <input type="text" value={formData.total} onChange={e => setFormData({...formData, total: e.target.value})} className="w-20 p-1 border border-slate-300 bg-slate-50 rounded outline-none text-center focus:border-emerald-500" /></div>
                </div>

              </div>
            </div>
          )}
        </div>

        {/* Footer (Sticky at Bottom) */}
        <div className="border-t border-slate-200 p-4 px-6 bg-white flex justify-between items-center gap-3">
          <button 
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-sm font-bold transition-colors flex items-center gap-1.5 cursor-pointer shadow-xs"
          >
            <ArrowLeft size={16} /> Back
          </button>
          
          <div className="flex items-center gap-3">
            <button 
              type="button"
              onClick={() => setIsPreview(!isPreview)}
              className="px-4 py-2 bg-white text-emerald-700 border border-emerald-200 hover:bg-emerald-100 rounded-lg text-sm font-bold transition-colors flex items-center gap-2 cursor-pointer"
            >
              {isPreview ? 'Edit Form' : <><Eye size={16} /> Preview</>}
            </button>
          
          {isPreview ? (
            <div className="flex items-center gap-3">
              <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer select-none border border-slate-200 bg-slate-50 px-3 py-2 rounded-lg hover:bg-slate-100 transition-colors">
                <input
                  type="checkbox"
                  checked={showRateAndAmount}
                  onChange={(e) => setShowRateAndAmount(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                />
                <span>Show rate and net amount</span>
              </label>
              <button 
                onClick={handleDownloadPDF}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-sm font-bold transition-colors flex items-center gap-2 shadow-sm shadow-emerald-200"
              >
                <Download size={16} /> Download PDF
              </button>
            </div>
          ) : (
            <button 
              onClick={handleSave}
              disabled={isSubmitting}
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-sm font-bold transition-colors flex items-center gap-2 disabled:opacity-50 shadow-sm shadow-emerald-200"
            >
              <Save size={16} /> {isSubmitting ? 'Saving...' : 'Save Challan'}
            </button>
          )}
          </div>
        </div>
      </div>

      {/* Challan Advance Payment Follow-Up Modal */}
      {isAdvanceModalOpen && (
        <ChallanAdvancePaymentModal
          isOpen={isAdvanceModalOpen}
          onClose={() => setIsAdvanceModalOpen(false)}
          challanData={{
            clientName: formData.customer_name || '',
            alternateName: formData.person_name || formData.customer_name || '',
            clientContact: formData.client_contact || (customers || []).find(c => c.name === formData.customer_name)?.mobile || '',
            contactPersonName: '',
            contactPersonNumber: '',
            finalAmount: computedChallanTotal,
            salesPerson: (customers || []).find(c => c.name === formData.customer_name)?.salesPerson || ''
          }}
          onConfirm={handleAdvanceConfirm}
        />
      )}

      {/* New Customer / Edit Customer Modal */}
      {isCustomerModalOpen && (
        <NewCustomerModal
          isOpen={isCustomerModalOpen}
          initialData={customerToEdit}
          onClose={() => {
            setIsCustomerModalOpen(false);
            setCustomerToEdit(null);
          }}
          onSave={async (customerData) => {
            const custName = customerData.company || customerData.customer || customerData.name || 'New Customer';
            await addCustomer(customerData);
            setFormData(prev => ({
              ...prev,
              customer_name: custName,
              client_contact: customerData.mobile || prev.client_contact || '',
              person_name: isConvertedOrder ? prev.person_name : (prev.person_name === prev.customer_name || !prev.person_name ? custName : prev.person_name),
              address: customerData.address || prev.address,
              gstin: customerData.gstin || prev.gstin
            }));
            await fetchCustomers(true);
            setIsCustomerModalOpen(false);
            setCustomerToEdit(null);
          }}
        />
      )}
    </div>
  );
}
