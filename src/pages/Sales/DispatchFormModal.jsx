import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Calendar, Search, ChevronDown, Check } from 'lucide-react';
import toast from 'react-hot-toast';
import ModalForm from '../../components/ModalForm';
import useDataStore from '../../store/dataStore';
import { getInvoicesByChallanId } from '../../services/InvoiceService';

export default function DispatchFormModal({ isOpen, onClose, initialData, onSave, onConvertToInvoice }) {
  const [items, setItems] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [activeDispatchItem, setActiveDispatchItem] = useState(null);
  const [tempQty, setTempQty] = useState(0);

  const { items: inventoryItems, fetchItems, updateItemPrice, inventorySummary, fetchInventorySummary } = useDataStore();

  useEffect(() => {
    if (isOpen) {
      fetchItems();
      fetchInventorySummary();
    }
  }, [isOpen, fetchItems, fetchInventorySummary]);

  const getItemCode = (obj) => (
    obj?.itemCode || obj?.code || obj?.ItemCode || obj?.item_code || obj?.ITMCode || obj?.ItmCd || ''
  ).toString().trim();

  useEffect(() => {
    if (!initialData || !initialData.details || !initialData.details.items) return;

    const loadRealDispatchQty = async () => {
      let invoicedItemsMap = {};
      
      // Only fetch invoices if this is a Challan with an ID
      if (initialData.id && initialData.challan_no) {
        try {
          const invoices = await getInvoicesByChallanId(initialData.id);
          // invoices are returned, now loop through their items and sum the quantities
          invoices.forEach(inv => {
            if (inv.status !== 'Returned') { // ignore cancelled/returned invoices if needed
              (inv.items || []).forEach(invItem => {
                const invCode = getItemCode(invItem);
                if (invItem.type !== 'section' && invItem.type !== 'subsection' && invCode) {
                  invoicedItemsMap[invCode.toLowerCase()] = (invoicedItemsMap[invCode.toLowerCase()] || 0) + Number(invItem.quantity || 0);
                }
              });
            }
          });
        } catch (error) {
          console.error("Failed to load invoices for dispatch calculation", error);
        }
      }

      setItems(prevItems => {
        return initialData.details.items.map(item => {
          if (item.type === 'section' || item.type === 'subsection') return item;
          
          const itemCodeVal = getItemCode(item);
          const codeKey = itemCodeVal.toLowerCase();

          const isChallan = Boolean(initialData.challan_no);
          const ordered = Number(item.orderedQty !== undefined ? item.orderedQty : item.quantity || 0);
          const challanQty = isChallan ? Number(item.quantity !== undefined ? item.quantity : ordered) : ordered;
          
          // Use dynamically calculated dispatched qty if available, otherwise fallback to stored one
          let dispatched = Number(item.dispatchedQty || 0);
          if (isChallan && invoicedItemsMap[codeKey] !== undefined) {
             dispatched = invoicedItemsMap[codeKey];
          }

          const baseTargetQty = isChallan ? challanQty : ordered;
          const pending = Math.max(0, baseTargetQty - dispatched);

          // Find corresponding inventory item and summary to calculate live dynamic stock
          const invItem = (inventoryItems || []).find(i => getItemCode(i).toLowerCase() === codeKey);
          const summary = (inventorySummary || []).find(s => (s.item_code || s.itemCode || s.ItemCode || '').toString().trim().toLowerCase() === codeKey);

          let opening = Number(invItem?.opening_qty ?? invItem?.OpeningQty ?? invItem?.StockQty ?? invItem?.stock ?? invItem?.current_stock ?? 0);
          let netMovement = Number(summary?.closing_qty || 0);
          let stock = (invItem || summary)
            ? Math.max(0, opening + netMovement)
            : Number(item.stock !== undefined ? item.stock : 0);

          // Default dispatch quantity: always default to remaining pending quantity (REM QTY)
          let defaultDispatchQty = pending;

          // Preserve user-modified dispatchQty if the item already exists in state and ordered/challan quantity hasn't changed
          const existingItem = prevItems.find(i => i.id === item.id);
          const didQuantityChange = existingItem 
            ? (existingItem.orderedQty !== ordered || existingItem.challanQty !== challanQty) 
            : true;
          const currentDispatchQty = (!didQuantityChange && existingItem && existingItem.dispatchQty !== undefined)
                                       ? existingItem.dispatchQty 
                                       : defaultDispatchQty;

          return {
            ...item,
            itemCode: itemCodeVal || item.itemCode || '',
            orderedQty: ordered,
            challanQty: challanQty,
            dispatchedQty: dispatched,
            dispatchQty: currentDispatchQty,
            stock: stock
          };
        });
      });
    };

    loadRealDispatchQty();
  }, [initialData, inventoryItems, inventorySummary]);

  useEffect(() => {
    if (isOpen) {
      setSearchTerm('');
      setActiveDispatchItem(null);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleUpdateDispatchQty = (itemId, delta) => {
    const item = items.find(i => i.id === itemId);
    if (!item) return;

    let newQty = Number(item.dispatchQty) + delta;
    const maxStock = Number(item.stock || 0);
    const isChallan = Boolean(initialData?.challan_no);
    const challanQty = Number(item.challanQty !== undefined ? item.challanQty : (isChallan ? (item.quantity || 0) : (item.orderedQty || item.quantity || 0)));
    
    if (newQty < 0) newQty = 0;

    if (newQty > maxStock && maxStock < challanQty) {
      toast.error(`Quantity cannot exceed available stock (${maxStock})`);
      newQty = maxStock;
    } else if (newQty > challanQty) {
      toast.error(`Quantity cannot exceed challaned quantity (${challanQty})`);
      newQty = Math.min(maxStock, challanQty);
    } else if (newQty > maxStock) {
      toast.error(`Quantity cannot exceed available stock (${maxStock})`);
      newQty = maxStock;
    }

    setItems(prev => prev.map(i => i.id === itemId ? { ...i, dispatchQty: newQty } : i));
  };

  const setExactDispatchQty = (itemId, val) => {
    const item = items.find(i => i.id === itemId);
    if (!item) return;

    if (val === '') {
      setItems(prev => prev.map(i => i.id === itemId ? { ...i, dispatchQty: '' } : i));
      return;
    }

    let newQty = Number(val);
    const maxStock = Number(item.stock || 0);
    const isChallan = Boolean(initialData?.challan_no);
    const challanQty = Number(item.challanQty !== undefined ? item.challanQty : (isChallan ? (item.quantity || 0) : (item.orderedQty || item.quantity || 0)));
    
    if (isNaN(newQty)) newQty = 0;
    if (newQty < 0) newQty = 0;

    if (newQty > maxStock && maxStock < challanQty) {
      toast.error(`Quantity cannot exceed available stock (${maxStock})`);
      newQty = maxStock;
    } else if (newQty > challanQty) {
      toast.error(`Quantity cannot exceed challaned quantity (${challanQty})`);
      newQty = Math.min(maxStock, challanQty);
    } else if (newQty > maxStock) {
      toast.error(`Quantity cannot exceed available stock (${maxStock})`);
      newQty = maxStock;
    }

    setItems(prev => prev.map(i => i.id === itemId ? { ...i, dispatchQty: newQty } : i));
  };

  const handleSaveDispatch = async () => {
    if (!initialData || !initialData.id) {
      toast.error('No record to save dispatch for');
      return;
    }

    const isChallan = Boolean(initialData.challan_no);
    const updatedQuotationItems = items.map(item => {
      if (item.type === 'item') {
        const currentDispatch = Number(item.dispatchQty || 0);
        const prevDispatched = Number(item.dispatchedQty || 0);
        const newDispatchedQty = prevDispatched + currentDispatch;
        return {
          ...item,
          quantity: item.challanQty !== undefined ? Number(item.challanQty) : (isChallan ? Number(item.quantity || 0) : (item.orderedQty !== undefined ? Number(item.orderedQty) : Number(item.quantity || 0))),
          orderedQty: item.orderedQty !== undefined ? Number(item.orderedQty) : Number(item.quantity || 0),
          challanQty: item.challanQty !== undefined ? Number(item.challanQty) : (isChallan ? Number(item.quantity || 0) : undefined),
          dispatchQty: currentDispatch,
          dispatchedQty: newDispatchedQty,
          stock: item.stock !== undefined ? item.stock : 0
        };
      }
      return item;
    });

    // Dispatching records dispatchedQty but must NOT advance the order status:
    // Confirmed / In Progress / Completed are driven by invoiced qty only, so a
    // dispatch or challan with no invoice leaves the order where it is.
    const updatedData = {
      ...initialData,
      status: initialData.status,
      details: {
        ...initialData.details,
        items: updatedQuotationItems
      }
    };

    try {
      let saved;
      if (isChallan) {
        const { updateChallan } = await import('../../services/ChallanService.js');
        saved = await updateChallan(initialData.id, {
          items: updatedQuotationItems
        });
      } else {
        const { updateQuotation } = await import('../../services/quotationService');
        saved = await updateQuotation(initialData.id, updatedData);
      }
      toast.success('Dispatch quantities updated successfully!');
      if (onSave) onSave(saved);
      onClose();
    } catch (err) {
      console.error('Error saving dispatch:', err);
      toast.error('Failed to save dispatch');
    }
  };

  const handleConvertToInvoice = () => {
    const isChallan = Boolean(initialData?.challan_no);
    const convertedItems = items.filter(item => item.type === 'section' || item.type === 'subsection' || item.dispatchQty > 0).map(item => {
      if (item.type !== 'item') return item;
      const currentDispatch = Number(item.dispatchQty || 0);
      const prevDispatched = Number(item.dispatchedQty || 0);
      const newDispatchedQty = prevDispatched + currentDispatch;
      const resolvedPrice = (item.unitPrice !== undefined && item.unitPrice !== null && item.unitPrice !== '') ? Number(item.unitPrice) : Number(item.rate ?? item.unit_price ?? item.price ?? item.MRP ?? item.mrp ?? 0);
      const rowGross = currentDispatch * resolvedPrice;
      const rowDisc = rowGross * (Number(item.discountPercent || 0) / 100);
      const afterDisc = rowGross - rowDisc;
      const rowTax = afterDisc * (Number(item.taxPercent || 0) / 100);
      const rowNet = Math.round(afterDisc + rowTax);
      return {
        ...item,
        unitPrice: resolvedPrice,
        rate: resolvedPrice,
        quantity: currentDispatch,
        amount: rowGross,
        netAmount: rowNet,
        orderedQty: item.orderedQty !== undefined ? Number(item.orderedQty) : Number(item.quantity || 0),
        challanQty: item.challanQty !== undefined ? Number(item.challanQty) : (isChallan ? Number(item.quantity || 0) : undefined),
        dispatchQty: currentDispatch,
        dispatchedQty: newDispatchedQty,
        stock: item.stock !== undefined ? item.stock : 0
      };
    });

    const totalDispatchGross = convertedItems.reduce((acc, it) => acc + (it.type === 'item' ? (Number(it.amount) || 0) : 0), 0);
    const totalDispatchNet = convertedItems.reduce((acc, it) => acc + (it.type === 'item' ? (Number(it.netAmount) || 0) : 0), 0);

    const dispatchedData = {
      ...initialData,
      total_amount: totalDispatchNet,
      totalAmount: totalDispatchNet,
      items: convertedItems,
      details: {
        ...initialData.details,
        items: convertedItems,
        summary: {
          ...(initialData.details?.summary || {}),
          grossAmount: totalDispatchGross,
          totalAmount: totalDispatchNet
        }
      },
      originalQuotationItems: items.map(item => {
        if (item.type === 'item') {
          const currentDispatch = Number(item.dispatchQty || 0);
          const prevDispatched = Number(item.dispatchedQty || 0);
          const newDispatchedQty = prevDispatched + currentDispatch;
          return {
            ...item,
            quantity: item.orderedQty !== undefined ? Number(item.orderedQty) : Number(item.quantity || 0),
            challanQty: item.challanQty !== undefined ? Number(item.challanQty) : (isChallan ? Number(item.quantity || 0) : undefined),
            orderedQty: item.orderedQty !== undefined ? Number(item.orderedQty) : Number(item.quantity || 0),
            dispatchQty: currentDispatch,
            dispatchedQty: newDispatchedQty,
            stock: item.stock !== undefined ? item.stock : 0
          };
        }
        return item;
      })
    };
    onConvertToInvoice(dispatchedData);
  };

  const getItemRate = (item) => {
    const code = getItemCode(item);
    const matchedInv = (inventoryItems || []).find(i => (i.ItemCode || i.code) === code);
    return Number(item.unitPrice || item.rate || item.netRate || matchedInv?.MRP || 0);
  };

  const totalQty = items.reduce((sum, item) => sum + Number(item.dispatchQty || 0), 0);
  const totalItemAmt = items.reduce((sum, item) => sum + (Number(item.dispatchQty || 0) * getItemRate(item)), 0);
  const totalDisc = items.reduce((sum, item) => sum + (Number(item.dispatchQty || 0) * getItemRate(item) * (Number(item.discountPercent || 0) / 100)), 0);
  const totalTax = items.reduce((sum, item) => {
    const amtAfterDisc = (Number(item.dispatchQty || 0) * getItemRate(item)) * (1 - (Number(item.discountPercent || 0) / 100));
    return sum + (amtAfterDisc * (Number(item.taxPercent || 0) / 100));
  }, 0);
  
  const totalNetRaw = totalItemAmt - totalDisc + totalTax;
  const totalNet = Math.round(totalNetRaw);
  const roundoff = (totalNet - totalNetRaw).toFixed(2);

  // Search filter logic
  const filteredItems = items.filter((item, index) => {
    if (!searchTerm.trim()) return true;
    
    const query = searchTerm.toLowerCase().trim();
    
    // For items, check code and description
    if (item.type !== 'section' && item.type !== 'subsection') {
      const itemCode = getItemCode(item);
      return (
        (itemCode && itemCode.toLowerCase().includes(query)) ||
        (item.description && item.description.toLowerCase().includes(query))
      );
    }
    
    // For sections/subsections, check if any item belongs to it that matches the query
    let hasMatchingItem = false;
    for (let i = index + 1; i < items.length; i++) {
      const nextItem = items[i];
      if (nextItem.type === 'section' || nextItem.type === 'subsection') {
        break; // reached next section/subsection
      }
      const nextCode = getItemCode(nextItem);
      const matches = (
        (nextCode && nextCode.toLowerCase().includes(query)) ||
        (nextItem.description && nextItem.description.toLowerCase().includes(query))
      );
      if (matches) {
        hasMatchingItem = true;
        break;
      }
    }
    
    return hasMatchingItem || (item.description && item.description.toLowerCase().includes(query));
  });

  const showStatusColumn = initialData && initialData.status === 'In Progress';

  return (
    <>
      <ModalForm
        isOpen={isOpen}
        onClose={onClose}
        title="Dispatch Material"
        hideFooter={true}
        maxWidth="max-w-[98vw] w-[98vw]"
      >
      <div className="flex flex-col space-y-4 -mt-2">
        {/* Customer Details Strip */}
        {initialData && (
          <div className="bg-slate-50/80 border border-slate-200/80 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
              <div>
                <span className="text-slate-400 font-semibold uppercase text-[10px] mr-1.5">Customer:</span>
                <span className="font-black text-slate-800">
                  {initialData.customer_name || initialData.customerName || initialData.details?.basicInfo?.customer || '-'}
                </span>
              </div>
              <div>
                <span className="text-slate-400 font-semibold uppercase text-[10px] mr-1.5">Mobile:</span>
                <span className="font-bold text-slate-700">
                  {initialData.customer_mobile || initialData.customerMobile || initialData.mobile || initialData.details?.basicInfo?.mobile || '-'}
                </span>
              </div>
              <div>
                <span className="text-slate-400 font-semibold uppercase text-[10px] mr-1.5">Address:</span>
                <span className="font-semibold text-slate-600">
                  {initialData.customer_address || initialData.customerAddress || initialData.details?.basicInfo?.address || '-'}
                </span>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <span className="px-2.5 py-1 rounded-lg bg-sky-50 border border-sky-200 text-sky-700 font-black text-[11px]">
                {initialData.challan_no || initialData.quotationNo || '-'}
              </span>
              {initialData.date && (
                <span className="text-slate-500 font-semibold">{initialData.date}</span>
              )}
            </div>
          </div>
        )}

        {/* Action & KPI Summary Cards */}
        <div className="flex flex-col lg:flex-row justify-between items-stretch lg:items-center gap-3">
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 flex-1">
            <div className="bg-white px-3 py-2 rounded-xl border border-slate-200/80 shadow-xs">
              <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Selected</p>
              <p className="text-base font-black text-slate-800">{items.filter(i => i.dispatchQty > 0).length}</p>
            </div>
            <div className="bg-sky-50/40 px-3 py-2 rounded-xl border border-sky-200/80 shadow-xs">
              <p className="text-[10px] font-bold text-sky-700 uppercase tracking-wider">Total Qty</p>
              <p className="text-base font-black text-sky-700">{totalQty}</p>
            </div>
            <div className="bg-white px-3 py-2 rounded-xl border border-slate-200/80 shadow-xs">
              <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Item Amt</p>
              <p className="text-base font-black text-slate-800">₹{totalItemAmt.toLocaleString()}</p>
            </div>
            <div className="bg-amber-50/40 px-3 py-2 rounded-xl border border-amber-200/80 shadow-xs">
              <p className="text-[10px] font-bold text-amber-700 uppercase tracking-wider">Discount</p>
              <p className="text-base font-black text-amber-700">₹{Math.round(totalDisc).toLocaleString()}</p>
            </div>
            <div className="bg-indigo-50/40 px-3 py-2 rounded-xl border border-indigo-200/80 shadow-xs">
              <p className="text-[10px] font-bold text-indigo-700 uppercase tracking-wider">Tax</p>
              <p className="text-base font-black text-indigo-700">₹{Math.round(totalTax).toLocaleString()}</p>
            </div>
            <div className="bg-emerald-50/50 px-3 py-2 rounded-xl border border-emerald-200/80 shadow-xs">
              <p className="text-[10px] font-bold text-emerald-700 uppercase tracking-wider">Total Net</p>
              <p className="text-base font-black text-emerald-700">₹{totalNet.toLocaleString()}</p>
            </div>
          </div>
          <div className="flex shrink-0">
            <button
              type="button"
              onClick={handleConvertToInvoice}
              disabled={totalQty === 0}
              className="px-5 py-2 bg-emerald-600 text-white hover:bg-emerald-700 rounded-lg font-bold flex items-center gap-2 transition-all disabled:opacity-50 text-sm shadow-sm"
            >
              <Calendar size={16} /> Convert to Billing
            </button>
          </div>
        </div>

        {/* Search Input */}
        <div className="relative">
          <Search className="absolute left-3.5 top-[12px] text-slate-400" size={16} />
          <input
            type="text"
            placeholder="Search items by code or description..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-12 py-2 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-4 focus:ring-sky-500/10 focus:border-sky-500 text-xs md:text-sm h-[40px] outline-none shadow-sm"
          />
          {searchTerm && (
            <button 
              type="button" 
              onClick={() => setSearchTerm('')} 
              className="absolute right-3.5 top-[12px] text-xs font-bold text-slate-400 hover:text-slate-600 transition"
            >
              Clear
            </button>
          )}
        </div>

        {/* Table Content */}
        <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto shadow-sm">
          <table className="w-full min-w-[1200px] text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 text-slate-600 text-[10px] font-black uppercase tracking-wider">
                <th className="p-3 border-b border-slate-200 w-12 text-center">#</th>
                <th className="p-3 border-b border-slate-200">Item Code</th>
                <th className="p-3 border-b border-slate-200 w-64">Item Name</th>
                {showStatusColumn && <th className="p-3 border-b border-slate-200 text-center">Status</th>}
                <th className="p-3 border-b border-slate-200 text-center">Ord Qty</th>
                <th className="p-3 border-b border-slate-200 text-center">Challaned Qty</th>
                <th className="p-3 border-b border-slate-200 text-center">Disp Qty</th>
                <th className="p-3 border-b border-slate-200 text-center">Rem Qty</th>
                <th className="p-3 border-b border-slate-200 text-center">Stock</th>
                <th className="p-3 border-b border-slate-200 text-center w-36">Actual Dispatch</th>
                <th className="p-3 border-b border-slate-200 text-right">Rate</th>
                <th className="p-3 border-b border-slate-200 text-right">Amount</th>
                <th className="p-3 border-b border-slate-200 text-center">Disc %</th>
                <th className="p-3 border-b border-slate-200 text-right">Disc Amt</th>
                <th className="p-3 border-b border-slate-200 text-center">Tax %</th>
                <th className="p-3 border-b border-slate-200 text-right">Tax Amt</th>
                <th className="p-3 border-b border-slate-200 text-right w-32">Net Amt</th>
                <th className="p-3 border-b border-slate-200 text-center w-36">Action</th>
              </tr>
            </thead>
            <tbody className="text-xs font-semibold text-slate-700">
              {filteredItems.map((item, idx) => {
                if (item.type === 'section' || item.type === 'subsection') {
                  return (
                    <tr key={item.id || idx} className={`${item.type === 'section' ? 'bg-sky-50/50' : 'bg-slate-50'} border-b border-slate-200`}>
                      <td colSpan={showStatusColumn ? "18" : "17"} className={`p-2 px-4 font-bold uppercase tracking-wider text-[11px] ${item.type === 'section' ? 'text-sky-700' : 'text-slate-600 pl-8'}`}>
                        {item.type === 'section' ? `SECTION: ${item.description}` : `SUB-SECTION: ${item.description}`}
                      </td>
                    </tr>
                  );
                }

                const matchedInv = (inventoryItems || []).find(i => (i.ItemCode || i.code) === getItemCode(item));
                const rate = Number(item.unitPrice || item.rate || item.netRate || matchedInv?.MRP || 0);
                const amount = Number(item.dispatchQty || 0) * rate;
                const discPct = Number(item.discountPercent || 0);
                const discAmt = amount * (discPct / 100);
                const taxPct = Number(item.taxPercent || 0);
                const taxAmt = (amount - discAmt) * (taxPct / 100);
                const netAmt = amount - discAmt + taxAmt;

                const isChallan = Boolean(initialData?.challan_no);
                const targetQty = isChallan
                  ? Number(item.challanQty !== undefined ? item.challanQty : (item.quantity || 0))
                  : Number(item.orderedQty !== undefined ? item.orderedQty : (item.quantity || 0));
                const dispatched = Number(item.dispatchedQty || 0);
                const remQty = Math.max(0, targetQty - dispatched);

                return (
                  <tr key={item.id || idx} className="border-b border-slate-100 hover:bg-sky-50/30 transition-colors">
                    <td className="p-3 text-center text-slate-400">{idx + 1}</td>
                    <td className="p-3 font-bold text-sky-700 whitespace-nowrap">{getItemCode(item)}</td>
                    <td className="p-3 truncate max-w-[200px]" title={item.description}>{item.description}</td>
                    {showStatusColumn && (
                      <td className="p-3 text-center">
                        {dispatched >= targetQty ? (
                          <span className="px-2 py-0.5 rounded text-[9px] uppercase font-bold bg-emerald-100 text-emerald-700 border border-emerald-250">
                            Completed
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded text-[9px] uppercase font-bold bg-amber-100 text-amber-700 border border-amber-250">
                            Pending
                          </span>
                        )}
                      </td>
                    )}
                    <td className="p-3 text-center">{item.orderedQty !== undefined ? item.orderedQty : (item.quantity || 0)}</td>
                    <td className="p-3 text-center text-sky-700 font-bold">{item.challanQty !== undefined ? item.challanQty : (isChallan ? (item.quantity || 0) : (item.orderedQty || item.quantity || 0))}</td>
                    <td className="p-3 text-center text-emerald-600 font-bold">{dispatched}</td>
                    <td className="p-3 text-center text-amber-600 font-bold">{remQty}</td>
                    <td className="px-4 py-3 text-center text-xs text-sky-600 font-bold whitespace-nowrap bg-sky-50/30">
                      {item.stock}
                    </td>
                    
                    {/* Dispatch Qty Controls */}
                    <td className="p-3 text-center">
                      <div className="flex items-center justify-center bg-white border border-slate-200 rounded-lg overflow-hidden h-7 shadow-sm">
                        <button type="button" onClick={() => handleUpdateDispatchQty(item.id, -1)} className="w-7 h-full text-slate-500 hover:bg-slate-100 flex items-center justify-center border-r border-slate-200 font-black">-</button>
                        <input 
                          type="number"
                          min="0"
                          max={Math.min(Number(item.stock || 0), targetQty)}
                          step="any"
                          value={item.dispatchQty}
                          onChange={(e) => setExactDispatchQty(item.id, e.target.value)}
                          className="w-10 h-full text-center text-xs font-bold text-sky-700 focus:outline-none focus:bg-sky-50"
                        />
                        <button type="button" onClick={() => handleUpdateDispatchQty(item.id, 1)} className="w-7 h-full text-slate-500 hover:bg-slate-100 flex items-center justify-center border-l border-slate-200 font-black">+</button>
                        <button type="button" onClick={() => setExactDispatchQty(item.id, '')} className="w-7 h-full text-red-500 hover:bg-red-50 flex items-center justify-center border-l border-slate-200 font-black text-[10px]">X</button>
                      </div>
                    </td>

                    <td className="p-3 text-right">{rate.toLocaleString()}</td>
                    <td className="p-3 text-right">{Math.round(amount).toLocaleString()}</td>
                    <td className="p-3 text-center">{discPct}</td>
                    <td className="p-3 text-right">{Math.round(discAmt).toLocaleString()}</td>
                    <td className="p-3 text-center">{taxPct}</td>
                    <td className="p-3 text-right">{Math.round(taxAmt).toLocaleString()}</td>
                    <td className="p-3 text-right font-black text-slate-900">
                      <div className="flex items-center justify-end text-emerald-700">
                        <span className="mr-1">₹</span>
                        <span>{netAmt ? Math.round(netAmt).toLocaleString() : '0'}</span>
                      </div>
                    </td>
                    <td className="p-3 text-center">
                      <button
                        type="button"
                        onClick={() => {
                          setActiveDispatchItem(item);
                          setTempQty(item.dispatchQty);
                        }}
                        className="px-3 py-1.5 text-[11px] font-bold rounded-lg border border-slate-200 text-slate-700 bg-white hover:bg-slate-50 hover:border-slate-300 transition-all duration-150 inline-flex items-center justify-center gap-1 shadow-sm active:scale-95 whitespace-nowrap"
                      >
                        Partial Dispatch
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {filteredItems.length === 0 && (
            <div className="p-8 text-center text-slate-400 font-medium">No items found for dispatch.</div>
          )}
        </div>
      </div>
      </ModalForm>

      {/* Centered Sub-modal for Partial Dispatch to avoid table overflow clipping and z-index issues */}
      {activeDispatchItem && createPortal(
        <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200" style={{ zIndex: 10000 }}>
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md p-6 space-y-4 animate-in zoom-in-95 duration-200">
            
            {/* Header */}
            <div className="flex justify-between items-start border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-black text-slate-800 uppercase tracking-wide">Partial Dispatch</h3>
                <p className="text-[11px] text-slate-500 font-bold mt-0.5">{getItemCode(activeDispatchItem)}</p>
              </div>
              <button
                type="button"
                onClick={() => setActiveDispatchItem(null)}
                className="text-slate-400 hover:text-slate-650 transition-colors p-1 hover:bg-slate-50 rounded-lg text-xs"
              >
                ✕
              </button>
            </div>

            {/* Item Details Info Card */}
            <div className="bg-slate-50 rounded-xl p-3 border border-slate-200 text-xs space-y-2.5 shadow-sm">
              <div className="font-semibold text-slate-800 leading-snug">{activeDispatchItem.description}</div>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-x-4 gap-y-2.5 pt-2.5 border-t border-slate-200 text-[11px]">
                <div>
                  <span className="text-slate-400 block uppercase font-black text-[8px] tracking-wider">Ordered Qty</span>
                  <span className="text-slate-800 font-bold text-xs">
                    {activeDispatchItem.orderedQty !== undefined ? activeDispatchItem.orderedQty : (activeDispatchItem.quantity || 0)} pcs
                  </span>
                </div>
                {initialData?.challan_no && (
                  <div>
                    <span className="text-slate-400 block uppercase font-black text-[8px] tracking-wider">Challaned Qty</span>
                    <span className="text-sky-700 font-bold text-xs">
                      {activeDispatchItem.challanQty !== undefined ? activeDispatchItem.challanQty : (activeDispatchItem.quantity || 0)} pcs
                    </span>
                  </div>
                )}
                <div>
                  <span className="text-slate-400 block uppercase font-black text-[8px] tracking-wider">Already Invoiced</span>
                  <span className="text-emerald-600 font-bold text-xs">
                    {activeDispatchItem.dispatchedQty || 0} pcs
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block uppercase font-black text-[8px] tracking-wider">Pending Qty</span>
                  <span className="text-amber-600 font-bold text-xs">
                    {Math.max(0, Number(activeDispatchItem.challanQty !== undefined ? activeDispatchItem.challanQty : (initialData?.challan_no ? (activeDispatchItem.quantity || 0) : (activeDispatchItem.orderedQty || activeDispatchItem.quantity || 0))) - Number(activeDispatchItem.dispatchedQty || 0))} pcs
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block uppercase font-black text-[8px] tracking-wider">Available Stock</span>
                  <span className="text-sm font-black text-slate-800">
                    {activeDispatchItem.stock}
                  </span>
                </div>
              </div>
            </div>

            {/* Input fields */}
            <div className="space-y-3">
              <div className="space-y-1">
                <label className="block text-[10px] text-slate-500 uppercase font-black tracking-wide">Actual Dispatch Quantity</label>
                <div className="relative">
                  <input 
                    type="number"
                    min="0"
                    max={Math.min(Number(activeDispatchItem.stock || 0), Number(activeDispatchItem.challanQty !== undefined ? activeDispatchItem.challanQty : (initialData?.challan_no ? (activeDispatchItem.quantity || 0) : (activeDispatchItem.orderedQty || activeDispatchItem.quantity || 0))))}
                    step="any"
                    value={tempQty}
                    onChange={(e) => {
                      const val = e.target.value;
                      setTempQty(val === '' ? '' : Number(val));
                    }}
                    className="w-full bg-white border border-slate-250 rounded-xl py-2.5 px-3.5 pr-10 text-sm text-sky-700 font-black focus:outline-none focus:border-sky-500 focus:ring-4 focus:ring-sky-500/10 transition-all outline-none"
                    placeholder="Enter dispatch qty..."
                    autoFocus
                  />
                  <span className="absolute right-3.5 top-[11px] text-xs font-bold text-slate-400">pcs</span>
                </div>
              </div>

              <div className="space-y-1">
                <label className="block text-[10px] text-slate-500 uppercase font-black tracking-wide">Remaining Quantity</label>
                <div className="w-full bg-amber-50/50 border border-amber-100 rounded-xl px-3.5 py-2.5 text-xs font-bold text-amber-700 flex justify-between items-center">
                  <span>{initialData?.challan_no ? 'Remaining Challan Qty:' : 'Pending Order Qty:'}</span>
                  <span className="text-sm font-black">
                    {Math.max(0, Number(activeDispatchItem.challanQty !== undefined ? activeDispatchItem.challanQty : (initialData?.challan_no ? (activeDispatchItem.quantity || 0) : (activeDispatchItem.orderedQty || activeDispatchItem.quantity || 0))) - Number(tempQty || 0) - Number(activeDispatchItem.dispatchedQty || 0))} pcs
                  </span>
                </div>
              </div>
            </div>

            {/* Actions */}
            <div className="flex gap-3 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setActiveDispatchItem(null)}
                className="flex-1 py-2 md:py-2.5 border border-slate-250 text-slate-650 hover:text-slate-800 rounded-xl text-xs font-bold hover:bg-slate-50 transition-all active:scale-[0.98]"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  setExactDispatchQty(activeDispatchItem.id, tempQty);
                  setActiveDispatchItem(null);
                }}
                className="flex-1 py-2 md:py-2.5 bg-sky-600 hover:bg-sky-700 text-white rounded-xl text-xs font-extrabold transition-all shadow-md shadow-sky-100 hover:shadow-lg active:scale-[0.98] flex items-center justify-center gap-1.5"
              >
                <Check size={14} />
                Save Settings
              </button>
            </div>

          </div>
        </div>,
        document.getElementById('erp-main-container') || document.body
      )}
    </>
  );
}
