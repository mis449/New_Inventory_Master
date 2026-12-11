import React, { useState, useEffect } from 'react';
import toast from 'react-hot-toast';
import { X, Edit, Check, RefreshCw, Layers, Trash2, Loader2, Plus, Search } from 'lucide-react';
import ModalForm from '../../components/ModalForm';
import {
  getAllocationsByItemCode,
  upsertAllocation,
  deleteAllocation,
  searchQuotationsByCustomer,
  generateNextDirectQuotationNumber,
  getUninvoicedChallanQtyForQuotationItem
} from '../../services/allocationService';
import useDataStore from '../../store/dataStore';

export default function ViewAllocationsModal({ isOpen, onClose, itemCode, itemName }) {
  const [allocations, setAllocations] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [editingRowId, setEditingRowId] = useState(null);
  const [editAllocValue, setEditAllocValue] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [deletingRowId, setDeletingRowId] = useState(null);

  // Add Allocation Form state
  const [showAddForm, setShowAddForm] = useState(false);
  const [addCustomerName, setAddCustomerName] = useState('');
  const [addQuotationNo, setAddQuotationNo] = useState('DIRECT');
  const [addRequestedQty, setAddRequestedQty] = useState('');
  const [addAllocatedQty, setAddAllocatedQty] = useState('');
  const [quotationOptions, setQuotationOptions] = useState([]);
  const [isSearchingQuotations, setIsSearchingQuotations] = useState(false);
  const [isSubmittingAdd, setIsSubmittingAdd] = useState(false);

  // Table filter state
  const [tableSearchQuery, setTableSearchQuery] = useState('');

  const fetchInventorySummary = useDataStore(state => state.fetchInventorySummary);
  const inventorySummary = useDataStore(state => state.inventorySummary);
  const inventoryItems = useDataStore(state => state.items);

  const loadAllocations = async () => {
    if (!itemCode) return;
    setIsLoading(true);
    try {
      let data = await getAllocationsByItemCode(itemCode);
      const codeKey = itemCode.trim().toLowerCase();
      const matchedInv = (inventoryItems || []).find(i => (i.ItemCode || i.code || '').toString().trim().toLowerCase() === codeKey);
      if (matchedInv && matchedInv.reset_at) {
        const resetTime = new Date(matchedInv.reset_at).getTime();
        data = (data || []).filter(a => {
          const t = a.created_at || a.updated_at ? new Date(a.created_at || a.updated_at).getTime() : Infinity;
          return t >= resetTime;
        });
      }
      setAllocations(data || []);
    } catch (err) {
      toast.error('Failed to load item allocations');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen && itemCode) {
      loadAllocations();
      setEditingRowId(null);
      resetAddForm();
      setTableSearchQuery('');
    } else {
      setAllocations([]);
      resetAddForm();
      setTableSearchQuery('');
    }
  }, [isOpen, itemCode]);

  const resetAddForm = () => {
    setShowAddForm(false);
    setAddCustomerName('');
    setAddQuotationNo('DIRECT');
    setAddRequestedQty('');
    setAddAllocatedQty('');
    setQuotationOptions([]);
    setIsSearchingQuotations(false);
    setIsSubmittingAdd(false);
  };

  // Search database for quotations by customer name
  const handleCustomerNameChange = async (e) => {
    const val = e.target.value;
    setAddCustomerName(val);
    if (!val.trim()) {
      setQuotationOptions([]);
      setAddQuotationNo('DIRECT');
      return;
    }

    setIsSearchingQuotations(true);
    try {
      const results = await searchQuotationsByCustomer(val, itemCode);
      setQuotationOptions(results || []);
    } catch (err) {
      console.error('Customer search error:', err);
    } finally {
      setIsSearchingQuotations(false);
    }
  };

  // Handle selection of quotation dropdown with duplicate allocation check
  const handleQuotationSelectChange = (e) => {
    const selectedVal = e.target.value;

    if (selectedVal !== 'DIRECT') {
      const existingAllocation = allocations.find(a =>
        (a.quotation_number || '').trim().toLowerCase() === selectedVal.trim().toLowerCase()
      );
      if (existingAllocation) {
        toast.error('The item has already been partially or fully allocated for this quotation number, kindly edit the allocation');
      }
    }

    setAddQuotationNo(selectedVal);

    if (selectedVal === 'DIRECT') {
      return;
    }

    // Auto-fill requested qty from selected quotation
    const found = quotationOptions.find(q => q.quotation_no === selectedVal);
    if (found) {
      if (found.customer_name && !addCustomerName) {
        setAddCustomerName(found.customer_name);
      }
      setAddRequestedQty(found.requested_qty || 0);
    }
  };

  // Compute available stock for validation
  const codeKey = (itemCode || '').trim().toLowerCase();
  const matchedInv = (inventoryItems || []).find(i => (i.ItemCode || i.code || '').toString().trim().toLowerCase() === codeKey);
  const summary = (inventorySummary || []).find(s => (s.item_code || '').toString().trim().toLowerCase() === codeKey);

  let currentAvailableStock = 0;
  if (matchedInv) {
    const opening = Number(matchedInv.opening_qty ?? matchedInv.StockQty ?? 0);
    const netMovement = summary ? Number(summary.closing_qty || 0) : 0;
    const totalAllocated = summary ? Number(summary.allocated_qty || 0) : 0;
    currentAvailableStock = Math.max(0, opening + netMovement - totalAllocated);
  }

  const handleAddSubmit = async (e) => {
    if (e && e.preventDefault) e.preventDefault();

    // 1. Edge case check: prevent duplicate allocation for the same quotation number on this item code
    if (addQuotationNo !== 'DIRECT') {
      const existingAllocation = allocations.find(a =>
        (a.quotation_number || '').trim().toLowerCase() === addQuotationNo.trim().toLowerCase()
      );
      if (existingAllocation) {
        toast.error('The item has already been partially or fully allocated for this quotation number, kindly edit the allocation');
        return;
      }
    }

    // 2. Validate input fields
    const reqQty = Number(addRequestedQty);
    const allocQty = Number(addAllocatedQty);

    if (!addRequestedQty || isNaN(reqQty) || reqQty <= 0) {
      toast.error('Please enter a requested quantity greater than 0');
      return;
    }

    if (!addAllocatedQty || isNaN(allocQty) || allocQty <= 0) {
      toast.error('Please enter an allocated quantity greater than 0');
      return;
    }

    if (allocQty > currentAvailableStock) {
      toast.error(`Allocated quantity (${allocQty}) cannot exceed current available stock (${currentAvailableStock})`);
      return;
    }

    if (allocQty > reqQty) {
      toast.error(`Allocated quantity (${allocQty}) cannot exceed requested quantity (${reqQty})`);
      return;
    }

    setIsSubmittingAdd(true);
    try {
      let finalQuotationNo = addQuotationNo;
      if (addQuotationNo === 'DIRECT') {
        finalQuotationNo = await generateNextDirectQuotationNumber();
      }

      const pendQty = Math.max(0, reqQty - allocQty);

      const res = await upsertAllocation({
        quotation_number: finalQuotationNo,
        item_code: itemCode,
        item_name: itemName || '',
        requested_qty: reqQty,
        allocated_qty: allocQty,
        pending_qty: pendQty,
        customer_name: addCustomerName || (addQuotationNo === 'DIRECT' ? 'Direct Customer' : '')
      });

      if (res.success) {
        toast.success(`Allocation created for ${finalQuotationNo}`);
        resetAddForm();
        fetchInventorySummary(true).catch(err => console.warn(err));
        await loadAllocations();
      } else {
        toast.error(res.error || 'Failed to create allocation');
      }
    } catch (err) {
      console.error('Error submitting allocation form:', err);
      toast.error('Failed to create allocation');
    } finally {
      setIsSubmittingAdd(false);
    }
  };

  const handleEditClick = (row) => {
    setEditingRowId(row.id);
    setEditAllocValue(row.allocated_qty || 0);
  };

  const handleDeleteClick = async (row) => {
    if (!row || !row.quotation_number || !row.item_code) return;

    // Prevent deletion if an active (un-invoiced) challan exists for this item
    const uninvoicedChallanQty = await getUninvoicedChallanQtyForQuotationItem(
      row.quotation_number,
      row.item_code,
      row.item_line_id
    );
    if (uninvoicedChallanQty > 0) {
      toast.error(`Allocation cannot be deleted as a challan for ${uninvoicedChallanQty} unit(s) has already been generated`);
      return;
    }

    setDeletingRowId(row.id);
    try {
      const res = await deleteAllocation(row.quotation_number, row.item_code, row.item_line_id, row.id);
      if (res.success) {
        toast.success(`Allocation deleted for ${row.quotation_number}`);
        fetchInventorySummary(true).catch(err => console.warn(err));
        await loadAllocations();
      } else {
        toast.error(res.error || 'Failed to delete allocation');
      }
    } catch (err) {
      toast.error('Failed to delete allocation');
    } finally {
      setDeletingRowId(null);
    }
  };

  const handleSaveClick = async (row) => {
    const newAllocQty = Number(editAllocValue);
    const reqQty = Number(row.requested_qty || 0);

    const rowCodeKey = (row.item_code || '').trim().toLowerCase();
    const rowMatchedInv = (inventoryItems || []).find(i => (i.ItemCode || i.code || '').toString().trim().toLowerCase() === rowCodeKey);
    const rowSummary = (inventorySummary || []).find(s => (s.item_code || '').toString().trim().toLowerCase() === rowCodeKey);

    let maxAvailable = reqQty;
    if (rowMatchedInv) {
      const opening = Number(rowMatchedInv.opening_qty ?? rowMatchedInv.StockQty ?? 0);
      const netMovement = rowSummary ? Number(rowSummary.closing_qty || 0) : 0;
      const totalAllocated = rowSummary ? Number(rowSummary.allocated_qty || 0) : 0;
      const existingAlloc = Number(row.allocated_qty || 0);
      maxAvailable = Math.max(0, opening + netMovement - (totalAllocated - existingAlloc));
    }

    if (isNaN(newAllocQty) || newAllocQty <= 0) {
      toast.error('Allocation quantity must be greater than 0');
      return;
    }

    if (newAllocQty > maxAvailable) {
      toast.error(`Allocated quantity (${newAllocQty}) cannot exceed current available stock (${maxAvailable})`);
      return;
    }

    if (newAllocQty > reqQty) {
      toast.error(`Allocated quantity cannot exceed requested quantity (${reqQty})`);
      return;
    }

    const uninvoicedChallanQty = await getUninvoicedChallanQtyForQuotationItem(
      row.quotation_number,
      row.item_code,
      row.item_line_id
    );
    if (newAllocQty < uninvoicedChallanQty) {
      toast.error(`Allocation cannot be reduced as challan for ${uninvoicedChallanQty} quantities have already been generated`);
      return;
    }

    setIsSaving(true);
    try {
      const res = await upsertAllocation({
        id: row.id,
        quotation_number: row.quotation_number,
        item_code: row.item_code,
        item_name: row.item_name || itemName || '',
        item_line_id: row.item_line_id || null,
        requested_qty: reqQty,
        allocated_qty: newAllocQty,
        pending_qty: Math.max(0, reqQty - newAllocQty)
      });

      if (res.success) {
        toast.success(`Allocation updated for ${row.quotation_number}`);
        setEditingRowId(null);
        fetchInventorySummary(true).catch(err => console.warn(err));
        await loadAllocations();
      } else {
        toast.error(res.error || 'Failed to update allocation');
      }
    } catch (err) {
      toast.error('Failed to update allocation');
    } finally {
      setIsSaving(false);
    }
  };

  const addPendingQty = Math.max(0, (Number(addRequestedQty) || 0) - (Number(addAllocatedQty) || 0));
  const isAddAllocExceedingStock = Number(addAllocatedQty) > currentAvailableStock;

  // Filter allocations list using tableSearchQuery
  const filteredAllocations = allocations.filter(row => {
    if (!tableSearchQuery.trim()) return true;
    const q = tableSearchQuery.toLowerCase().trim();
    const quotNo = (row.quotation_number || '').toLowerCase();
    const custName = (row.customer_name || '').toLowerCase();
    return quotNo.includes(q) || custName.includes(q);
  });

  return (
    <ModalForm
      isOpen={isOpen}
      onClose={onClose}
      title={`Allocations — ${itemCode} ${itemName ? `(${itemName})` : ''}`}
      maxWidth="w-screen"
      hideSubmit={true}
    >
      <div className="space-y-5 py-3">
        {/* Header Action Bar */}
        <div className="flex flex-wrap justify-between items-center bg-slate-50 p-4 rounded-xl border border-slate-200 gap-3">
          <div className="flex items-center gap-2.5">
            <Layers className="text-sky-600" size={22} />
            <span className="text-sm md:text-base font-bold text-slate-700">
              Active Quotation Allocations for <span className="text-sky-700 font-black">{itemCode}</span>
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowAddForm(prev => !prev)}
              className={`px-3 py-1.5 text-xs font-bold rounded-lg flex items-center gap-1.5 shadow-sm cursor-pointer transition-colors ${showAddForm
                  ? 'bg-amber-100 text-amber-800 border border-amber-300 hover:bg-amber-200'
                  : 'bg-sky-600 text-white hover:bg-sky-700 border border-sky-600'
                }`}
            >
              {showAddForm ? <X size={14} /> : <Plus size={14} />}
              <span>{showAddForm ? 'Cancel Form' : 'Add new allocation'}</span>
            </button>

            <button
              type="button"
              onClick={loadAllocations}
              disabled={isLoading}
              className="px-3 py-1.5 text-xs font-bold text-slate-600 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg flex items-center gap-1.5 shadow-sm cursor-pointer"
            >
              <RefreshCw size={14} className={isLoading ? 'animate-spin' : ''} /> Refresh
            </button>
          </div>
        </div>

        {/* Add Allocation Form Card */}
        {showAddForm && (
          <div className="bg-sky-50/60 p-4 rounded-xl border border-sky-200 space-y-4 shadow-sm">
            <div className="flex items-center justify-between border-b border-sky-200 pb-2">
              <h4 className="text-sm font-bold text-sky-900 flex items-center gap-2">
                <Plus size={16} className="text-sky-600" />
                New Allocation Form
              </h4>
              <span className="text-xs font-semibold text-slate-500">
                Available Stock: <strong className="text-emerald-700">{currentAvailableStock}</strong>
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* Item Code & Item Name (Pre-filled) */}
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">Item Code / Name</label>
                <input
                  type="text"
                  disabled
                  value={`${itemCode} — ${itemName || ''}`}
                  className="w-full px-3 py-1.5 text-xs font-bold bg-slate-100 border border-slate-300 rounded-lg text-slate-600"
                />
              </div>

              {/* Customer Name */}
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">Customer Name</label>
                <div className="relative">
                  <input
                    type="text"
                    placeholder="Type customer name to search..."
                    value={addCustomerName}
                    onChange={handleCustomerNameChange}
                    className="w-full px-3 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-400"
                  />
                  {isSearchingQuotations && (
                    <Loader2 size={13} className="animate-spin text-sky-600 absolute right-2.5 top-2.5" />
                  )}
                </div>
              </div>

              {/* Quotation Number Dropdown */}
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">Quotation Number</label>
                <select
                  value={addQuotationNo}
                  onChange={handleQuotationSelectChange}
                  className="w-full px-3 py-1.5 text-xs font-bold bg-white border border-slate-300 rounded-lg outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-400"
                >
                  <option value="DIRECT">DIRECT (Auto Direct Allocation)</option>
                  {quotationOptions.map(q => (
                    <option key={q.quotation_no} value={q.quotation_no}>
                      {q.quotation_no} {q.customer_name ? `(${q.customer_name})` : ''} {q.requested_qty ? `[Req: ${q.requested_qty}]` : ''}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* Requested Quantity */}
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">Requested Qty</label>
                <input
                  type="number"
                  min="1"
                  step="any"
                  placeholder="Requested quantity"
                  value={addRequestedQty}
                  onChange={(e) => setAddRequestedQty(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs font-bold bg-white border border-slate-300 rounded-lg outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-400"
                />
              </div>

              {/* Allocated Quantity */}
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">Allocated Qty</label>
                <input
                  type="number"
                  min="1"
                  step="any"
                  placeholder="Allocated quantity"
                  value={addAllocatedQty}
                  onChange={(e) => setAddAllocatedQty(e.target.value)}
                  className={`w-full px-3 py-1.5 text-xs font-bold rounded-lg outline-none ${isAddAllocExceedingStock
                      ? 'bg-rose-50 text-rose-800 border border-rose-500 focus:ring-2 focus:ring-rose-500/20'
                      : 'bg-white border border-slate-300 focus:ring-2 focus:ring-sky-500/20 focus:border-sky-400'
                    }`}
                />
                {isAddAllocExceedingStock && (
                  <p className="text-[11px] font-bold text-rose-600 mt-1">
                    Exceeds available stock ({currentAvailableStock})
                  </p>
                )}
              </div>

              {/* Pending Quantity (Calculated) */}
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">Pending Qty (Auto)</label>
                <input
                  type="number"
                  disabled
                  value={addPendingQty}
                  className="w-full px-3 py-1.5 text-xs font-bold bg-amber-50 text-amber-800 border border-amber-200 rounded-lg"
                />
              </div>
            </div>

            {/* Form Actions */}
            <div className="flex justify-end items-center gap-2 pt-2 border-t border-sky-200">
              <button
                type="button"
                onClick={resetAddForm}
                className="px-3 py-1.5 text-xs font-bold text-slate-600 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleAddSubmit}
                disabled={isSubmittingAdd}
                className={`px-4 py-1.5 text-xs font-bold rounded-lg flex items-center gap-1.5 shadow-sm transition-colors ${isSubmittingAdd
                    ? 'bg-slate-200 text-slate-400 border border-slate-300 cursor-not-allowed'
                    : 'bg-emerald-600 text-white hover:bg-emerald-700 cursor-pointer'
                  }`}
              >
                {isSubmittingAdd ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
                <span>{isSubmittingAdd ? 'Saving Allocation...' : 'Save Allocation'}</span>
              </button>
            </div>
          </div>
        )}

        {/* Search Bar for Existing Allocations List (Below Form, Above Table) */}
        <div className="relative">
          <Search size={14} className="text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="Search allocations list by quotation # or customer name..."
            value={tableSearchQuery}
            onChange={(e) => setTableSearchQuery(e.target.value)}
            className="w-full pl-9 pr-3 py-1.5 text-xs font-semibold bg-white border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-400 shadow-sm"
          />
        </div>

        {/* Allocations Table */}
        {isLoading ? (
          <div className="p-12 text-center text-sm font-semibold text-slate-400">Loading allocations...</div>
        ) : filteredAllocations.length === 0 ? (
          <div className="p-12 text-center text-sm font-medium text-slate-400 bg-slate-50/50 rounded-xl border border-dashed border-slate-200">
            {tableSearchQuery.trim()
              ? `No allocations matching "${tableSearchQuery}" found.`
              : 'No active allocations found for this item across quotations.'}
          </div>
        ) : (
          <div className="border border-slate-200 rounded-xl overflow-hidden shadow-sm">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-100/90 font-bold uppercase tracking-wider text-slate-700 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">Item Code</th>
                  <th className="px-4 py-3">Quotation #</th>
                  <th className="px-4 py-3">Customer Name</th>
                  <th className="px-4 py-3 text-right">Requested Qty</th>
                  <th className="px-4 py-3 text-right">Allocated Qty</th>
                  <th className="px-4 py-3 text-right">Pending Qty</th>
                  <th className="px-4 py-3 text-center">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {filteredAllocations.map((row) => {
                  const isEditing = editingRowId === row.id;
                  const pendQty = Math.max(0, (Number(row.requested_qty) || 0) - (isEditing ? (Number(editAllocValue) || 0) : (Number(row.allocated_qty) || 0)));

                  const rowCodeKey = (row.item_code || '').trim().toLowerCase();
                  const rowMatchedInv = (inventoryItems || []).find(i => (i.ItemCode || i.code || '').toString().trim().toLowerCase() === rowCodeKey);
                  const rowSummary = (inventorySummary || []).find(s => (s.item_code || '').toString().trim().toLowerCase() === rowCodeKey);

                  let maxAvailable = Number(row.requested_qty || 0);
                  if (rowMatchedInv) {
                    const opening = Number(rowMatchedInv.opening_qty ?? rowMatchedInv.StockQty ?? 0);
                    const netMovement = rowSummary ? Number(rowSummary.closing_qty || 0) : 0;
                    const totalAllocated = rowSummary ? Number(rowSummary.allocated_qty || 0) : 0;
                    const existingAlloc = Number(row.allocated_qty || 0);
                    maxAvailable = Math.max(0, opening + netMovement - (totalAllocated - existingAlloc));
                  }
                  const isExceedingStock = Number(editAllocValue) > maxAvailable;

                  return (
                    <tr key={row.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="px-4 py-3 font-bold text-slate-800 whitespace-nowrap">{row.item_code}</td>
                      <td className="px-4 py-3 font-bold text-sky-700 whitespace-nowrap">{row.quotation_number}</td>
                      <td className="px-4 py-3 font-semibold text-slate-700 truncate max-w-[300px]" title={row.customer_name}>
                        {row.customer_name}
                      </td>
                      <td className="px-4 py-3 text-right font-bold text-slate-800">{row.requested_qty || 0}</td>
                      <td className="px-4 py-3 text-right">
                        {isEditing ? (
                          <input
                            type="number"
                            min="1"
                            max={row.requested_qty}
                            step="any"
                            value={editAllocValue}
                            onChange={(e) => setEditAllocValue(e.target.value)}
                            className={`w-20 px-2 py-1 border rounded-lg text-center text-sm font-bold outline-none ${isExceedingStock
                                ? 'bg-rose-50 text-rose-800 border-rose-500 focus:ring-2 focus:ring-rose-500/20'
                                : 'border-sky-400 text-sky-800 bg-sky-50 focus:ring-2 focus:ring-sky-500/20'
                              }`}
                            title={isExceedingStock ? `Allocation quantity cannot exceed current available stock (${maxAvailable})` : ''}
                            autoFocus
                          />
                        ) : (
                          <span className="inline-block px-2.5 py-1 rounded-lg text-xs font-bold bg-emerald-100 text-emerald-800">
                            {row.allocated_qty || 0}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-bold text-amber-700">{pendQty}</td>
                      <td className="px-4 py-3 text-center">
                        {isEditing ? (
                          <div className="flex items-center justify-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleSaveClick(row)}
                              disabled={isSaving || Number(editAllocValue) <= 0 || isNaN(Number(editAllocValue)) || isExceedingStock}
                              className={`px-3 py-1.5 text-xs font-bold rounded-lg flex items-center gap-1 shadow-sm transition-colors ${isSaving || Number(editAllocValue) <= 0 || isNaN(Number(editAllocValue)) || isExceedingStock
                                  ? 'bg-slate-200 text-slate-400 border border-slate-300 cursor-not-allowed'
                                  : 'bg-emerald-600 text-white hover:bg-emerald-700 cursor-pointer'
                                }`}
                              title={isExceedingStock ? `Allocation quantity cannot exceed current available stock (${maxAvailable})` : ''}
                            >
                              {isSaving ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />}
                              <span>{isSaving ? 'Saving...' : 'Save'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingRowId(null)}
                              className="p-1.5 text-slate-500 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
                              title="Cancel"
                            >
                              <X size={14} />
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center justify-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleEditClick(row)}
                              disabled={deletingRowId === row.id || isSaving}
                              className="px-3 py-1.5 text-xs font-bold bg-white text-slate-700 border border-slate-200 hover:bg-slate-100 rounded-lg flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer disabled:opacity-50"
                            >
                              <Edit size={13} /> Edit Allocation
                            </button>
                            <button
                              type="button"
                              disabled={deletingRowId === row.id || isSaving}
                              onClick={() => handleDeleteClick(row)}
                              className="px-3 py-1.5 text-xs font-bold bg-rose-50 text-rose-600 border border-rose-200 hover:bg-rose-100 rounded-lg flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer disabled:opacity-50"
                              title="Delete Allocation"
                            >
                              {deletingRowId === row.id ? (
                                <>
                                  <Loader2 size={13} className="animate-spin" />
                                  <span>Deleting...</span>
                                </>
                              ) : (
                                <>
                                  <Trash2 size={13} />
                                  <span>Delete</span>
                                </>
                              )}
                            </button>
                          </div>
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
    </ModalForm>
  );
}
