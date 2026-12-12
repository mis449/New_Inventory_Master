 import React, { useState, useRef, useEffect, useMemo } from 'react';
import { Plus, Trash2, FileText, Image as ImageIcon, Copy, Box, Move, Tag, Edit, X, Upload, Clipboard, Loader2, Download, MoreVertical, ArrowUp, ArrowDown, Eye } from 'lucide-react';

import toast from 'react-hot-toast';
import useDataStore from '../../store/dataStore';
import AddProductModal from '../AddProductModal';
import { useAuth } from '../../context/AuthContext';
import { exportToCSV } from '../../utils/exportUtils';

export default function ItemLinesTable({
  items,
  initialItems = [],
  inventoryItems,
  handleItemChange,
  handleItemCodeSelect,
  removeItemLine,
  addItemLine,
  addSection,
  addSubSection,
  copySection,
  setIsCatalogOpen,
  reorderItemLines,
  showStatus = false,
  showUploadAndRemark = false,
  deductPendingQty = false,
  openBrandDiscount,
  openAddDiscount,
  openTaxPercent,
  showAddDiscount: externalShowAddDiscount,
  setShowAddDiscount: externalSetShowAddDiscount,
  alwaysEditable = false,
  showAllocationControls = false,
  quotationAllocations = {},
  editingAllocRows = {},
  setEditingAllocRows,
  onAllocateItem,
  onAllocateAllItems,
  onDeleteAllocation,
  isAllocatingAll = false,
  loadingRowAction = {},
  documentNo = '',
  summaryCardsMap = {},
  priceLabel = 'Unit Price'
}) {
  const [localShowAddDiscount, setLocalShowAddDiscount] = useState(true);
  const showAddDiscount = externalShowAddDiscount !== undefined ? externalShowAddDiscount : localShowAddDiscount;
  const setShowAddDiscount = externalSetShowAddDiscount || setLocalShowAddDiscount;

  const { imsPermissions } = useAuth();
  const canEditPricing = alwaysEditable || !!imsPermissions?.canEdit;

  const updateItemImage = useDataStore(state => state.updateItemImage);
  const inventorySummary = useDataStore(state => state.inventorySummary);
  const fetchInventorySummary = useDataStore(state => state.fetchInventorySummary);
  const getItemsByCodes = useDataStore(state => state.getItemsByCodes);
  const getSummaryCardsByCodes = useDataStore(state => state.getSummaryCardsByCodes);

  const [internalSummaryCards, setInternalSummaryCards] = useState({});

  useEffect(() => {
    const codes = (items || [])
      .filter(i => (!i.type || i.type === 'item') && i.itemCode)
      .map(i => String(i.itemCode).trim())
      .filter(Boolean);
    const uniqueCodes = Array.from(new Set(codes));
    const missing = uniqueCodes.filter(c => !summaryCardsMap[c.toLowerCase()] && !summaryCardsMap[c] && !internalSummaryCards[c.toLowerCase()] && !internalSummaryCards[c]);
    if (missing.length > 0 && getSummaryCardsByCodes) {
      getSummaryCardsByCodes(missing).then(cardMap => {
        if (cardMap && Object.keys(cardMap).length > 0) {
          setInternalSummaryCards(prev => ({ ...prev, ...cardMap }));
        }
      });
    }
  }, [items, summaryCardsMap, internalSummaryCards, getSummaryCardsByCodes]);

  const activeSummaryCardsMap = useMemo(() => ({
    ...internalSummaryCards,
    ...summaryCardsMap
  }), [internalSummaryCards, summaryCardsMap]);

  useEffect(() => {
    fetchInventorySummary();
  }, [fetchInventorySummary]);


  const [isAddProductOpen, setIsAddProductOpen] = useState(false);
  const [productToEdit, setProductToEdit] = useState(null);
  const [editingImageItem, setEditingImageItem] = useState(null);
  const [tempImageUrl, setTempImageUrl] = useState('');
  const [isUploadingImage, setIsUploadingImage] = useState(false);

  const uploadImageFile = async (fileOrBlob) => {
    if (!fileOrBlob) return null;
    setIsUploadingImage(true);
    const toastId = toast.loading("Processing image...");
    try {
      const url = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error('Failed to read image file'));
        reader.readAsDataURL(fileOrBlob);
      });
      setTempImageUrl(url);
      toast.success("Image loaded successfully!", { id: toastId });
      return url;
    } catch (err) {
      console.error('Image processing failed:', err);
      toast.error('Failed to process image: ' + err.message, { id: toastId });
      return null;
    } finally {
      setIsUploadingImage(false);
    }
  };
  const [draggedIndex, setDraggedIndex] = useState(null);
  const [dragOverIndex, setDragOverIndex] = useState(null);
  const [draggableItemId, setDraggableItemId] = useState(null);
  const [activeDropdownId, setActiveDropdownId] = useState(null);
  const [searchTerms, setSearchTerms] = useState({});
  const dropdownRefs = useRef({});

  const handleDragStart = (e, index) => {
    setDraggedIndex(index);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', index);
  };

  const handleDragOver = (e, index) => {
    e.preventDefault();
    if (dragOverIndex !== index) {
      setDragOverIndex(index);
    }
  };

  const handleDrop = (e, index) => {
    e.preventDefault();
    if (reorderItemLines && draggedIndex !== null && draggedIndex !== index) {
      reorderItemLines(draggedIndex, index);
    }
    setDraggedIndex(null);
    setDragOverIndex(null);
  };

  const handleDragEnd = () => {
    setDraggedIndex(null);
    setDragOverIndex(null);
  };

  // Close dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (activeDropdownId !== null) {
        const ref = dropdownRefs.current[activeDropdownId];
        if (ref && !ref.contains(e.target)) {
          setActiveDropdownId(null);
        }
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [activeDropdownId]);

  const preventScroll = (e) => {
    e.preventDefault();
  };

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

  // Helper to preserve section/sub-section headers above items
  const getFilteredItemsList = (itemList, filterFn) => {
    const result = [];
    let pendingHeaders = [];

    (itemList || []).forEach(item => {
      if (item.type === 'section' || item.type === 'subsection') {
        pendingHeaders.push(item);
      } else {
        if (filterFn(item)) {
          if (pendingHeaders.length > 0) {
            result.push(...pendingHeaders);
            pendingHeaders = [];
          }
          result.push(item);
        }
      }
    });

    return result;
  };

  const allocatedItemList = React.useMemo(() => {
    if (!showAllocationControls) return [];
    return getFilteredItemsList(items, item => {
      const codeKey = (item.itemCode || '').toString().trim().toLowerCase();
      const lineKey = item.id ? String(item.id).trim() : codeKey;
      const existingAlloc = quotationAllocations ? (quotationAllocations[lineKey] || quotationAllocations[codeKey]) : null;
      const allocQty = existingAlloc && existingAlloc.allocated_qty !== undefined ? Number(existingAlloc.allocated_qty) : 0;
      return allocQty > 0;
    });
  }, [items, quotationAllocations, showAllocationControls]);

  const pendingItemList = React.useMemo(() => {
    if (!showAllocationControls) return items;
    return getFilteredItemsList(items, item => {
      if (item.isDeleted || item.is_deleted || item.isReplaced || item.is_replaced) return false;
      const codeKey = (item.itemCode || '').toString().trim().toLowerCase();
      const lineKey = item.id ? String(item.id).trim() : codeKey;
      const existingAlloc = quotationAllocations ? (quotationAllocations[lineKey] || quotationAllocations[codeKey]) : null;
      const allocQty = existingAlloc && existingAlloc.allocated_qty !== undefined ? Number(existingAlloc.allocated_qty) : 0;
      const reqQty = Number(item.quantity) || 0;
      return allocQty < reqQty;
    });
  }, [items, quotationAllocations, showAllocationControls]);

  const allocatedItemCount = React.useMemo(() => {
    return allocatedItemList.filter(i => i.type !== 'section' && i.type !== 'subsection').length;
  }, [allocatedItemList]);

  const pendingItemCount = React.useMemo(() => {
    return pendingItemList.filter(i => i.type !== 'section' && i.type !== 'subsection').length;
  }, [pendingItemList]);

  const handleExportAllocatedCSV = () => {
    const headers = ['Item Code', 'Description', 'Requested Qty', 'Allocated Qty'];
    const rows = allocatedItemList
      .filter(i => i.type !== 'section' && i.type !== 'subsection')
      .map(item => {
        const codeKey = (item.itemCode || '').toString().trim().toLowerCase();
        const lineKey = item.id ? String(item.id).trim() : codeKey;
        const existingAlloc = quotationAllocations ? (quotationAllocations[lineKey] || quotationAllocations[codeKey]) : null;
        const allocQty = existingAlloc && existingAlloc.allocated_qty !== undefined ? Number(existingAlloc.allocated_qty) : 0;
        return [
          item.itemCode || '',
          item.description || item.itemName || '',
          Number(item.quantity) || 0,
          allocQty
        ];
      });
    exportToCSV(rows, headers, `Allocated_Items_${documentNo || 'Export'}`);
    toast.success('Exported allocated items to CSV');
  };

  const handleExportPendingCSV = () => {
    const headers = ['Item Code', 'Description', 'Requested Qty', 'Allocated Qty', 'Pending Qty'];
    const rows = pendingItemList
      .filter(i => i.type !== 'section' && i.type !== 'subsection')
      .map(item => {
        const codeKey = (item.itemCode || '').toString().trim().toLowerCase();
        const lineKey = item.id ? String(item.id).trim() : codeKey;
        const existingAlloc = quotationAllocations ? (quotationAllocations[lineKey] || quotationAllocations[codeKey]) : null;
        const allocQty = existingAlloc && existingAlloc.allocated_qty !== undefined ? Number(existingAlloc.allocated_qty) : 0;
        const reqQty = Number(item.quantity) || 0;
        const pendingQty = Math.max(0, reqQty - allocQty);
        return [
          item.itemCode || '',
          item.description || item.itemName || '',
          reqQty,
          allocQty,
          pendingQty
        ];
      });
    exportToCSV(rows, headers, `Pending_Items_${documentNo || 'Export'}`);
    toast.success('Exported pending items to CSV');
  };

  const renderItemListRows = (itemListToRender, isPendingSection = false) => {
    return itemListToRender.map((item, index) => {
      if (item.type === 'section' || item.type === 'subsection') {
        const isSub = item.type === 'subsection';
        return (
          <div 
            key={`${item.id}-${isPendingSection ? 'pending' : 'allocated'}`} 
            draggable={reorderItemLines && draggableItemId === item.id}
            onDragStart={(e) => handleDragStart(e, index)}
            onDragOver={(e) => handleDragOver(e, index)}
            onDrop={(e) => handleDrop(e, index)}
            onDragEnd={handleDragEnd}
            className={`flex items-center gap-2 p-2 md:px-2 md:py-3 rounded-xl md:rounded-none md:border-b shadow-sm md:shadow-none bg-white border border-slate-100 ${isSub ? 'ml-4 border-l-2 border-l-slate-300' : 'border-l-4 border-l-sky-500 bg-sky-50/40'} ${draggedIndex === index ? 'opacity-50' : ''} ${dragOverIndex === index && draggedIndex !== index ? 'ring-2 ring-sky-400/50 bg-sky-50/30 transition-all' : ''}`}
          >
            {reorderItemLines && (
              <div 
                className="cursor-grab hover:text-sky-600 text-slate-400"
                onMouseDown={() => setDraggableItemId(item.id)}
                onMouseUp={() => setDraggableItemId(null)}
                onMouseLeave={() => setDraggableItemId(null)}
              >
                <Move size={16} />
              </div>
            )}
            <div className="flex-1 pl-2">
              <input type="text" value={item.description} onChange={(e) => handleItemChange(item.id, 'description', e.target.value)} className={`w-full bg-transparent outline-none font-bold placeholder-slate-400 ${isSub ? 'text-slate-600 text-sm' : 'text-sky-800 text-sm'}`} placeholder={isSub ? "Enter Sub-Section Title..." : "Enter Section Title..."} />
            </div>
            <button 
              type="button" 
              onClick={() => addItemLine(index)} 
              className="text-[11px] font-bold bg-sky-50 text-sky-600 hover:bg-sky-100 px-2 py-1 rounded flex items-center gap-1 transition-colors"
              title="Add Item Line below"
            >
              <Plus size={12} /> Add Item
            </button>
            <button 
              type="button" 
              onClick={() => addSubSection(index)} 
              className="text-[11px] font-bold bg-indigo-50 text-indigo-600 hover:bg-indigo-100 px-2 py-1 rounded flex items-center gap-1 transition-colors"
              title="Add Sub-Section below"
            >
              <Plus size={12} /> Add Sub-Section
            </button>
            {copySection && (
              <button type="button" onClick={() => copySection(item.id)} className="p-1.5 text-sky-500 hover:text-sky-700 hover:bg-sky-100 rounded transition-colors" title="Duplicate">
                <Copy size={14} />
              </button>
            )}
            <button type="button" onClick={() => removeItemLine(item.id)} className="p-1.5 text-red-400 hover:text-red-650 hover:bg-red-50 rounded transition-colors">
              <Trash2 size={14} />
            </button>
          </div>
        );
      }

      return (
        <ItemRow
          priceLabel={priceLabel}
          key={`${item.id}-${isPendingSection ? 'pending' : 'allocated'}`}
          item={item}
          index={index}
          isPendingSection={isPendingSection}
          inventoryMap={inventoryMap}
          summaryMap={summaryMap}
          initialItems={initialItems}
          items={items}
          handleItemChange={handleItemChange}
          handleItemCodeSelect={handleItemCodeSelect}
          removeItemLine={removeItemLine}
          addItemLine={addItemLine}
          addSubSection={addSubSection}
          copySection={copySection}
          reorderItemLines={reorderItemLines}
          draggableItemId={draggableItemId}
          setDraggableItemId={setDraggableItemId}
          draggedIndex={draggedIndex}
          dragOverIndex={dragOverIndex}
          handleDragStart={handleDragStart}
          handleDragOver={handleDragOver}
          handleDrop={handleDrop}
          handleDragEnd={handleDragEnd}
          activeDropdownId={activeDropdownId}
          setActiveDropdownId={setActiveDropdownId}
          dropdownRefs={dropdownRefs}
          searchTerms={searchTerms}
          setSearchTerms={setSearchTerms}
          inventoryItems={inventoryItems}
          showStatus={showStatus}
          showUploadAndRemark={showUploadAndRemark}
          deductPendingQty={deductPendingQty}
          canEditPricing={canEditPricing}
          setEditingImageItem={setEditingImageItem}
          setTempImageUrl={setTempImageUrl}
          setProductToEdit={setProductToEdit}
          setIsAddProductOpen={setIsAddProductOpen}
          getItemsByCodes={getItemsByCodes}
          preventScroll={preventScroll}
          showAllocationControls={showAllocationControls}
          quotationAllocations={quotationAllocations}
          editingAllocRows={editingAllocRows}
          setEditingAllocRows={setEditingAllocRows}
          onAllocateItem={onAllocateItem}
          onDeleteAllocation={onDeleteAllocation}
          summaryCardsMap={activeSummaryCardsMap}
          loadingRowAction={loadingRowAction}
        />
      );
    });
  };

  return (
    <div className="space-y-4">
      <style>{`
        @keyframes fadeInDown {
          from { opacity: 0; transform: translateY(-4px); }
          to { opacity: 1; transform: translateY(0); }
        }
      `}</style>
      <div className="sticky top-0 z-30 flex flex-wrap gap-2 mb-2 bg-white/95 backdrop-blur-sm py-2 md:py-3 -mt-2 -mx-2 px-2 border-b border-slate-100 shadow-sm rounded-t-lg">
         <button type="button" onClick={addItemLine} className="text-sm font-bold bg-sky-50 text-sky-600 px-3 py-1.5 rounded-lg flex items-center gap-1 hover:bg-sky-100 shadow-sm"><Plus size={14}/> Add Item Line</button>
         <button type="button" onClick={addSection} className="text-sm font-bold bg-white text-slate-600 px-3 py-1.5 rounded-lg flex items-center gap-1 hover:bg-slate-50 border border-slate-200 shadow-sm"><Plus size={14}/> Add Section</button>
         <button type="button" onClick={addSubSection} className="text-sm font-bold bg-white text-slate-600 px-3 py-1.5 rounded-lg flex items-center gap-1 hover:bg-slate-50 border border-slate-200 shadow-sm"><Plus size={14}/> Add Sub-Section</button>
         <button type="button" onClick={() => setIsCatalogOpen(true)} className="text-sm font-bold bg-white text-slate-600 px-3 py-1.5 rounded-lg flex items-center gap-1 hover:bg-slate-50 border border-slate-200 shadow-sm"><FileText size={14}/> Catalog</button>
         <button type="button" onClick={() => { setProductToEdit(null); setIsAddProductOpen(true); }} className="text-sm font-bold bg-sky-600 text-white px-3 py-1.5 rounded-lg flex items-center gap-1 hover:bg-sky-700 shadow-sm"><Box size={14}/> Add Product</button>
         {showAllocationControls && onAllocateAllItems && (
           <button 
             type="button" 
             onClick={onAllocateAllItems} 
             disabled={isAllocatingAll}
             className="text-sm font-bold bg-emerald-600 text-white px-3 py-1.5 rounded-lg flex items-center gap-1 hover:bg-emerald-700 shadow-sm disabled:opacity-50"
           >
             {isAllocatingAll ? (
               <><Loader2 size={14} className="animate-spin" /> Allocating...</>
             ) : (
               <><Box size={14} /> Allocate All</>
             )}
           </button>
         )}
         {openBrandDiscount && (
           <button type="button" onClick={openBrandDiscount} className="text-sm font-bold bg-purple-50 text-purple-700 px-3 py-1.5 rounded-lg flex items-center gap-1 hover:bg-purple-100 border border-purple-100 shadow-sm ml-auto"><Tag size={14}/> Brand Discount</button>
         )}
         {openAddDiscount && (
           <button type="button" onClick={openAddDiscount} className="text-sm font-bold bg-indigo-50 text-indigo-700 px-3 py-1.5 rounded-lg flex items-center gap-1 hover:bg-indigo-100 border border-indigo-100 shadow-sm"><Tag size={14}/> Add Discount</button>
         )}
         {openTaxPercent && (
           <button type="button" onClick={openTaxPercent} className="text-sm font-bold bg-amber-50 text-amber-700 px-3 py-1.5 rounded-lg flex items-center gap-1 hover:bg-amber-100 border border-amber-100 shadow-sm"><Tag size={14}/> Tax %</button>
         )}
         <label className={`flex items-center gap-1.5 text-sm font-bold bg-white text-slate-600 px-3 py-1.5 rounded-lg border border-slate-200 shadow-sm cursor-pointer hover:bg-slate-50 ${!openBrandDiscount ? 'ml-auto' : ''}`}>
           <input 
             type="checkbox" 
             checked={showAddDiscount}
             onChange={(e) => setShowAddDiscount(e.target.checked)}
             className="w-4 h-4 text-sky-600 border-slate-300 rounded focus:ring-sky-500"
           />
           Print "Add Disc %"
         </label>
      </div>

      {/* Main Tables Container */}
      {showAllocationControls ? (
        <div className="space-y-10 pb-52">
          {/* Section 1: Pending Items */}
          <div className="bg-white rounded-2xl border border-amber-200/90 shadow-md p-5 md:p-6 space-y-4 bg-amber-50/10">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3.5 border-b border-amber-200/70">
              <div className="flex items-center gap-3">
                <div className="w-3.5 h-3.5 rounded-full bg-amber-500 animate-pulse"></div>
                <h3 className="text-lg md:text-xl font-extrabold text-amber-950 uppercase tracking-wide">Pending Items</h3>
                <span className="bg-amber-100 text-amber-900 text-xs md:text-sm font-black px-3 py-1 rounded-full shadow-sm">
                  {pendingItemCount} {pendingItemCount === 1 ? 'item' : 'items'}
                </span>
              </div>
              {pendingItemCount > 0 && (
                <button
                  type="button"
                  onClick={handleExportPendingCSV}
                  className="flex items-center gap-2 px-3.5 py-1.5 bg-amber-50 text-amber-900 hover:bg-amber-100 border border-amber-300/80 rounded-xl text-xs font-bold transition shadow-sm cursor-pointer"
                >
                  <Download size={14} /> Export CSV
                </button>
              )}
            </div>

            {pendingItemList.length === 0 ? (
              <div className="p-6 text-center text-xs md:text-sm font-bold text-emerald-700 bg-emerald-50/70 rounded-xl border border-emerald-200 shadow-sm">
                ✓ All items have been fully allocated!
              </div>
            ) : (
              <div className="overflow-x-auto">
                <div className="min-w-[1550px] space-y-3">
                  <div className={`hidden md:grid gap-2 px-2 text-xs font-extrabold text-slate-500 uppercase tracking-wider text-center bg-slate-100/70 py-2.5 rounded-xl border border-slate-200/60 items-center ${
                    showStatus ? 'md:grid-cols-[repeat(21,minmax(0,1fr))]' : 'md:grid-cols-[repeat(20,minmax(0,1fr))]'
                  }`}>
                    <div className="col-span-2 text-left pl-1">Item Code</div>
                    <div className="col-span-1 text-center">Image</div>
                    <div className="col-span-3 text-left pl-1">Description</div>
                    <div className="col-span-1 text-center leading-tight">Current<br/>Stock</div>
                    <div className="col-span-1 text-center leading-tight">Req<br/>Qty</div>
                    <div className="col-span-1 text-center text-emerald-700 font-bold leading-tight">Alloc<br/>Qty</div>
                    <div className="col-span-1 text-center text-amber-700 font-bold leading-tight">Pending<br/>Qty</div>
                    <div className="col-span-3 text-center text-emerald-700 font-bold">Allocation</div>
                    {showStatus && (
                      <>
                        <div className="col-span-1 text-center leading-tight">Act<br/>Disp</div>
                        <div className="col-span-1 text-center leading-tight">Rem<br/>Qty</div>
                      </>
                    )}
                    <div className={`text-center leading-tight ${showStatus ? 'col-span-1' : 'col-span-2'}`}>Unit<br/>Price</div>
                    <div className="col-span-1 text-center leading-tight">Disc %</div>
                    <div className="col-span-1 text-center leading-tight">Add<br/>Disc %</div>
                    <div className="col-span-1 text-center leading-tight">Tax %</div>
                    <div className="col-span-1 text-right pr-1">Net Amt</div>
                    {(showStatus || showAllocationControls) && <div className="col-span-1"></div>}
                  </div>
                  {renderItemListRows(pendingItemList, true)}
                </div>
              </div>
            )}
          </div>

          {/* Section 2: Allocated Items */}
          <div className="bg-white rounded-2xl border border-emerald-200/90 shadow-md p-5 md:p-6 space-y-4 bg-emerald-50/10">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3.5 border-b border-emerald-200/70">
              <div className="flex items-center gap-3">
                <div className="w-3.5 h-3.5 rounded-full bg-emerald-500 animate-pulse"></div>
                <h3 className="text-lg md:text-xl font-extrabold text-emerald-950 uppercase tracking-wide">Allocated Items</h3>
                <span className="bg-emerald-100 text-emerald-900 text-xs md:text-sm font-black px-3 py-1 rounded-full shadow-sm">
                  {allocatedItemCount} {allocatedItemCount === 1 ? 'item' : 'items'}
                </span>
              </div>
              {allocatedItemCount > 0 && (
                <button
                  type="button"
                  onClick={handleExportAllocatedCSV}
                  className="flex items-center gap-2 px-3.5 py-1.5 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 border border-emerald-300/80 rounded-xl text-xs font-bold transition shadow-sm cursor-pointer"
                >
                  <Download size={14} /> Export CSV
                </button>
              )}
            </div>

            {allocatedItemList.length === 0 ? (
              <div className="p-6 text-center text-xs md:text-sm font-medium text-slate-500 bg-slate-50/60 rounded-xl border border-dashed border-slate-200">
                No items allocated yet. Allocate items from the Pending Items section above.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <div className="min-w-[1550px] space-y-3">
                  <div className={`hidden md:grid gap-2 px-2 text-xs font-extrabold text-slate-500 uppercase tracking-wider text-center bg-slate-100/70 py-2.5 rounded-xl border border-slate-200/60 items-center ${
                    showStatus ? 'md:grid-cols-[repeat(20,minmax(0,1fr))]' : 'md:grid-cols-[repeat(19,minmax(0,1fr))]'
                  }`}>
                    <div className="col-span-2 text-left pl-1">Item Code</div>
                    <div className="col-span-1 text-center">Image</div>
                    <div className="col-span-3 text-left pl-1">Description</div>
                    <div className="col-span-1 text-center leading-tight">Current<br/>Stock</div>
                    <div className="col-span-1 text-center leading-tight">Req<br/>Qty</div>
                    <div className="col-span-1 text-center text-emerald-700 font-bold leading-tight">Alloc<br/>Qty</div>
                    <div className="col-span-3 text-center text-emerald-700 font-bold">Allocation</div>
                    {showStatus && (
                      <>
                        <div className="col-span-1 text-center leading-tight">Act<br/>Disp</div>
                        <div className="col-span-1 text-center leading-tight">Rem<br/>Qty</div>
                      </>
                    )}
                    <div className={`text-center leading-tight ${showStatus ? 'col-span-1' : 'col-span-2'}`}>Unit<br/>Price</div>
                    <div className="col-span-1 text-center leading-tight">Disc %</div>
                    <div className="col-span-1 text-center leading-tight">Add<br/>Disc %</div>
                    <div className="col-span-1 text-center leading-tight">Tax %</div>
                    <div className="col-span-1 text-right pr-1">Net Amt</div>
                    {(showStatus || showAllocationControls) && <div className="col-span-1"></div>}
                  </div>
                  {renderItemListRows(allocatedItemList, false)}
                </div>
              </div>
            )}
          </div>
        </div>
      ) : (
        /* Unified Table for standard Quotation Mode */
        <div className="overflow-x-auto pb-36">
          <div className={`space-y-2 ${showStatus || showUploadAndRemark ? 'min-w-[1550px]' : 'min-w-[1050px]'}`}>
            {/* Header */}
            <div className={`hidden md:grid gap-2 px-2 text-sm md:text-sm font-bold text-slate-500 uppercase tracking-wider text-center bg-slate-50 py-2 rounded-lg ${
              showStatus || showUploadAndRemark
                ? 'grid-cols-[repeat(18,minmax(0,1fr))]'
                : 'grid-cols-[repeat(16,minmax(0,1fr))]'
            }`}>
              <div className="col-span-3 text-left">Item Code</div>
              <div className="col-span-1 text-center">Image</div>
              {showStatus ? (
                <>
                  <div className="col-span-2 text-left">Description</div>
                  <div className="col-span-1 text-center">Current Stock</div>
                  <div className="col-span-1">Qty</div>
                  <div className="col-span-1">Act Disp</div>
                  <div className="col-span-1">Rem Qty</div>
                  <div className="col-span-1">{priceLabel}</div>
                  <div className="col-span-1">Disc %</div>
                  <div className="col-span-1">Add Disc %</div>
                  <div className="col-span-1 text-right">Tax %</div>
                  <div className="col-span-1 text-right">Net Amt</div>
                  <div className="col-span-2 text-center">Status</div>
                  <div className="col-span-1">Action</div>
                </>
              ) : showUploadAndRemark ? (
                <>
                  <div className="col-span-2 text-left">Description</div>
                  <div className="col-span-1 text-center">Current Stock</div>
                  <div className="col-span-1">Qty</div>
                  <div className="col-span-1">{priceLabel}</div>
                  <div className="col-span-1">Disc %</div>
                  <div className="col-span-1">Add Disc %</div>
                  <div className="col-span-1">Tax %</div>
                  <div className="col-span-1 text-right">Net Amt</div>
                  <div className="col-span-2 text-center">Remark</div>
                  <div className="col-span-2 text-center">Upload Image</div>
                  <div className="col-span-1">Action</div>
                </>
              ) : (
                <>
                  <div className="col-span-3 text-left">Description</div>
                  <div className="col-span-1 text-center">Current Stock</div>
                  <div className="col-span-1">Qty</div>
                  <div className="col-span-2">{priceLabel}</div>
                  <div className="col-span-1">Disc %</div>
                  <div className="col-span-1">Add Disc %</div>
                  <div className="col-span-1">Tax %</div>
                  <div className="col-span-1 text-right">Net Amt</div>
                  <div className="col-span-1">Action</div>
                </>
              )}
            </div>
            {renderItemListRows(items, false)}
          </div>
        </div>
      )}
      {/* Add Product Modal */}
      <AddProductModal 
        isOpen={isAddProductOpen} 
        initialData={productToEdit}
        onClose={() => {
          setIsAddProductOpen(false);
          setProductToEdit(null);
        }} 
      />

      {/* Edit Image Modal with live preview */}
      {editingImageItem && (
        <div 
          onPaste={async (e) => {
            const items = e.clipboardData?.items;
            if (items) {
              for (let i = 0; i < items.length; i++) {
                if (items[i].type.indexOf('image') !== -1) {
                  const file = items[i].getAsFile();
                  if (file) {
                    e.preventDefault();
                    await uploadImageFile(file);
                    break;
                  }
                }
              }
            }
          }}
          className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-[9999] p-4"
        >
          <div className="bg-white rounded-2xl border border-slate-100 shadow-2xl max-w-md w-full overflow-hidden animate-in fade-in zoom-in-95 duration-200">
            {/* Header */}
            <div className="flex justify-between items-center px-6 py-4 border-b border-slate-100 bg-slate-50/50">
              <div>
                <h3 className="text-sm font-bold text-slate-800">Update Product Image</h3>
                <p className="text-[11px] text-slate-500 font-medium mt-0.5">Item Code: <span className="text-sky-600 font-semibold">{editingImageItem.itemCode}</span></p>
              </div>
              <button 
                type="button" 
                onClick={() => setEditingImageItem(null)} 
                className="text-slate-400 hover:text-slate-600 p-1.5 hover:bg-slate-100 rounded-lg transition"
              >
                <X size={16} />
              </button>
            </div>

            {/* Body */}
            <div className="p-6 space-y-4">
              {/* Preview Area */}
              <div className="flex flex-col items-center justify-center border border-dashed border-slate-200 rounded-xl p-2 bg-slate-50/50 min-h-[240px]">
                {tempImageUrl ? (
                  <div className="flex flex-col items-center justify-center w-full">
                    <img 
                      src={tempImageUrl} 
                      alt="Preview" 
                      className="max-h-[200px] w-auto max-w-full rounded-lg object-contain border border-slate-200 bg-white p-1"
                      onError={(e) => {
                        e.target.style.display = 'none';
                        const element = document.getElementById('preview-error-msg');
                        if (element) element.style.display = 'flex';
                      }}
                      onLoad={(e) => {
                        e.target.style.display = 'block';
                        const element = document.getElementById('preview-error-msg');
                        if (element) element.style.display = 'none';
                      }}
                    />
                    <div id="preview-error-msg" className="hidden flex-col items-center justify-center text-rose-500">
                      <ImageIcon size={48} className="text-rose-400 stroke-[1.5]" />
                      <span className="text-[11px] font-medium mt-1">Invalid Image Link</span>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col items-center justify-center text-slate-400 p-4 text-center">
                    <ImageIcon size={48} className="stroke-[1.5] mb-2" />
                    <span className="text-xs font-bold text-slate-600">No Image</span>
                    <span className="text-[10px] text-slate-400 mt-1">Upload a file, paste image URL, or copy an image and press Ctrl+V directly to paste</span>
                  </div>
                )}
              </div>

              {/* Upload & Paste Buttons */}
              <div className="grid grid-cols-2 gap-3">
                <label className="flex items-center justify-center gap-1.5 cursor-pointer px-3 py-2 bg-sky-50 hover:bg-sky-100 border border-sky-100 rounded-lg text-xs font-bold text-sky-700 transition shadow-sm">
                  {isUploadingImage ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
                  {isUploadingImage ? "Uploading..." : "Upload Image"}
                  <input
                    type="file"
                    accept="image/*"
                    disabled={isUploadingImage}
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        await uploadImageFile(file);
                      }
                    }}
                    className="hidden"
                  />
                </label>
                <button
                  type="button"
                  disabled={isUploadingImage}
                  onClick={async () => {
                    try {
                      const clipboardItems = await navigator.clipboard.read();
                      for (const clipboardItem of clipboardItems) {
                        for (const type of clipboardItem.types) {
                          if (type.startsWith('image/')) {
                            const blob = await clipboardItem.getType(type);
                            await uploadImageFile(blob);
                            return;
                          }
                        }
                      }
                      toast.error("No image found in clipboard. Copy an image file/screenshot first.");
                    } catch (err) {
                      toast.error("Clipboard permission denied. Please use Ctrl+V to paste the image directly.");
                    }
                  }}
                  className="flex items-center justify-center gap-1.5 px-3 py-2 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg text-xs font-bold text-slate-700 transition shadow-sm"
                >
                  <Clipboard size={14} />
                  Paste Clipboard
                </button>
              </div>

              {/* Input */}
              <div className="space-y-1.5">
                <label className="block text-[11px] text-slate-500 font-bold uppercase tracking-wider">Image URL</label>
                <textarea
                  value={tempImageUrl}
                  onChange={(e) => setTempImageUrl(e.target.value)}
                  placeholder="Paste your image URL here..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-4 focus:ring-sky-500/10 focus:border-sky-500 text-xs md:text-sm h-[80px] resize-none bg-white outline-none"
                />
              </div>
            </div>

            {/* Footer */}
            <div className="flex justify-end gap-2 px-6 py-4 border-t border-slate-100 bg-slate-50/50">
              <button
                type="button"
                onClick={() => setEditingImageItem(null)}
                className="px-3 py-1.5 text-xs font-bold text-slate-500 hover:text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const finalUrl = tempImageUrl.trim();
                  handleItemChange(editingImageItem.id, 'thumbnail', finalUrl);
                  handleItemChange(editingImageItem.id, 'thumbnail_supabase_url', finalUrl);
                  updateItemImage(editingImageItem.itemCode, finalUrl);
                  setEditingImageItem(null);
                  toast.success("Image updated successfully!");
                }}
                className="px-3 py-1.5 text-xs font-bold text-white bg-sky-600 hover:bg-sky-700 rounded-lg shadow-sm transition"
              >
                Save
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const ItemRow = React.memo(({
  item,
  index,
  isPendingSection = false,
  inventoryMap,
  summaryMap,
  initialItems,
  items,
  handleItemChange,
  handleItemCodeSelect,
  removeItemLine,
  addItemLine,
  addSubSection,
  copySection,
  reorderItemLines,
  draggableItemId,
  setDraggableItemId,
  draggedIndex,
  dragOverIndex,
  handleDragStart,
  handleDragOver,
  handleDrop,
  handleDragEnd,
  activeDropdownId,
  setActiveDropdownId,
  dropdownRefs,
  searchTerms,
  setSearchTerms,
  inventoryItems,
  showStatus,
  showUploadAndRemark,
  deductPendingQty,
  canEditPricing,
  setEditingImageItem,
  priceLabel = 'Unit Price',
  setTempImageUrl,
  setProductToEdit,
  setIsAddProductOpen,
  getItemsByCodes,
  preventScroll,
  showAllocationControls = false,
  quotationAllocations = {},
  editingAllocRows = {},
  setEditingAllocRows,
  onAllocateItem,
  onDeleteAllocation,
  loadingRowAction = {},
  summaryCardsMap = {}
}) => {
  const rowGross = (Number(item.quantity) || 0) * (Number(item.unitPrice) || 0);
  const rowDiscount = rowGross * ((Number(item.discountPercent) || 0) / 100);
  const afterFirstDiscount = rowGross - rowDiscount;
  const rowAddDiscount = afterFirstDiscount * ((Number(item.addDiscount) || 0) / 100);
  const afterDiscount = afterFirstDiscount - rowAddDiscount;
  const rowTax = afterDiscount * ((Number(item.taxPercent) || 0) / 100);
  const net = afterDiscount + rowTax;

  const invoiced = Number(item.invoicedQty || 0);
  const dispatched = Number(item.dispatchedQty || 0);
  const ordered = Number(item.quantity || 0);
  const isCompleted = ordered > 0 && (invoiced >= ordered || dispatched >= ordered);
  const remaining = Math.max(0, ordered - invoiced);

  const codeKey = (item.itemCode || '').toString().trim().toLowerCase();
  const matchedInventoryItem = codeKey ? inventoryMap.get(codeKey) : null;
  const defaultImageUrl = matchedInventoryItem ? (matchedInventoryItem.Thumbnail || matchedInventoryItem.product_image_supabase_url || matchedInventoryItem.product_image_url) : '';
  const imageUrl = item.thumbnail_supabase_url || item.thumbnail || defaultImageUrl;

  const card = summaryCardsMap ? (summaryCardsMap[codeKey] || summaryCardsMap[(item.itemCode || '').trim()]) : null;
  let currentStockQty = '-';
  if (card && card.current_qty !== undefined && card.current_qty !== null) {
    let pendingSiblingQty = 0;
    if (deductPendingQty) {
      pendingSiblingQty = items.reduce((sum, other) => {
        if (other.id === item.id || other.type !== 'item') return sum;
        const otherCode = (other.itemCode || '').toString().trim().toLowerCase();
        return otherCode === codeKey ? sum + (Number(other.quantity) || 0) : sum;
      }, 0);
    }
    currentStockQty = Number((Number(card.current_qty) - pendingSiblingQty).toFixed(1));
  } else if (matchedInventoryItem && (matchedInventoryItem.ClosingQty !== undefined || matchedInventoryItem.CurrentStock !== undefined || matchedInventoryItem.current_qty !== undefined || matchedInventoryItem.stock !== undefined)) {
    const liveStock = matchedInventoryItem.ClosingQty ?? matchedInventoryItem.CurrentStock ?? matchedInventoryItem.current_qty ?? matchedInventoryItem.stock;
    currentStockQty = Number(liveStock) || 0;
  } else if (item.stock !== undefined && item.stock !== null && !isNaN(Number(item.stock))) {
    currentStockQty = Number(item.stock);
  }

  const lineKey = item.id ? String(item.id).trim() : codeKey;
  const existingAlloc = quotationAllocations ? (quotationAllocations[lineKey] || quotationAllocations[codeKey]) : null;
  const isAllocated = Boolean(existingAlloc && existingAlloc.allocated_qty !== undefined);
  const isEditingAlloc = Boolean(editingAllocRows && (editingAllocRows[lineKey] || editingAllocRows[codeKey]));

  const rowAction = loadingRowAction ? (loadingRowAction[lineKey] || loadingRowAction[codeKey]) : null;
  const isRowSaving = rowAction === 'saving';
  const isRowDeleting = rowAction === 'deleting';

  const currentStockNum = typeof currentStockQty === 'number' ? currentStockQty : Number(currentStockQty) || 0;
  const requestedQtyNum = Number(item.quantity) || 0;
  const invoicedQtyNum = Number(item.invoicedQty || 0);
  const maxUninvoicedQty = Math.max(0, requestedQtyNum - invoicedQtyNum);

  const defaultPrefill = Math.max(0, Math.min(maxUninvoicedQty, currentStockNum));
  const displayAllocVal = isAllocated ? existingAlloc.allocated_qty : defaultPrefill;

  const [rowAllocInput, setRowAllocInput] = useState(displayAllocVal);

  const [rowMenuOpen, setRowMenuOpen] = useState(false);
  const rowMenuRef = useRef(null);

  useEffect(() => {
    if (!rowMenuOpen) return;
    const handleClickOutside = (e) => {
      if (rowMenuRef.current && !rowMenuRef.current.contains(e.target)) {
        setRowMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [rowMenuOpen]);

  useEffect(() => {
    setRowAllocInput(displayAllocVal);
  }, [displayAllocVal, isAllocated]);

  const maxAvailableAlloc = isEditingAlloc && existingAlloc ? Math.min(maxUninvoicedQty, currentStockNum + Number(existingAlloc.allocated_qty || 0)) : Math.min(maxUninvoicedQty, currentStockNum);
  const isExceedingStock = Number(rowAllocInput) > maxAvailableAlloc;

  const originalItem = initialItems.find(i => (i.id && item.id && i.id === item.id) || (i.itemCode && item.itemCode && i.itemCode === item.itemCode));
  const isRevisionMode = initialItems.length > 0;
  const isNewItem = isRevisionMode && !originalItem;
  const qtyChanged = isRevisionMode && originalItem && Number(originalItem.quantity || 0) !== Number(item.quantity || 0);
  const priceChanged = isRevisionMode && originalItem && Number(originalItem.unitPrice || 0) !== Number(item.unitPrice || 0);
  const discChanged = isRevisionMode && originalItem && Number(originalItem.discountPercent || 0) !== Number(item.discountPercent || 0);
  const addDiscChanged = isRevisionMode && originalItem && Number(originalItem.addDiscount || 0) !== Number(item.addDiscount || 0);
  const isEdited = qtyChanged || priceChanged || discChanged || addDiscChanged;

  return (
    <div 
      key={item.id} 
      draggable={reorderItemLines && draggableItemId === item.id}
      onDragStart={(e) => handleDragStart(e, index)}
      onDragOver={(e) => handleDragOver(e, index)}
      onDrop={(e) => handleDrop(e, index)}
      onDragEnd={handleDragEnd}
      className={`relative grid gap-3 md:gap-2 items-center bg-white border md:border-b p-4 md:p-2 rounded-xl md:rounded-none shadow-sm md:shadow-none grid-cols-2 ${
        showAllocationControls
          ? isPendingSection
            ? showStatus ? 'md:grid-cols-[repeat(21,minmax(0,1fr))]' : 'md:grid-cols-[repeat(20,minmax(0,1fr))]'
            : showStatus ? 'md:grid-cols-[repeat(20,minmax(0,1fr))]' : 'md:grid-cols-[repeat(19,minmax(0,1fr))]'
          : showStatus || showUploadAndRemark
          ? 'md:grid-cols-[repeat(18,minmax(0,1fr))]'
          : 'md:grid-cols-[repeat(16,minmax(0,1fr))]'
      } ${draggedIndex === index ? 'opacity-50' : ''} ${dragOverIndex === index && draggedIndex !== index ? 'ring-2 ring-sky-400/50 bg-sky-50/30 transition-all' : ''} ${isNewItem ? 'bg-emerald-50/40 border-l-4 border-l-emerald-400' : isEdited ? 'border-l-4 border-l-amber-400 bg-amber-50/10' : 'border-slate-100'}`}
    >
      {isNewItem && <div className="absolute -left-2 -top-2 bg-emerald-500 text-white text-[9px] font-black px-1.5 py-0.5 rounded shadow-sm z-10">NEW</div>}
      {isEdited && !isNewItem && <div className="absolute -left-2 -top-2 bg-amber-500 text-white text-[9px] font-black px-1.5 py-0.5 rounded shadow-sm z-10">MODIFIED</div>}
      <div className={`col-span-2 ${showAllocationControls ? 'md:col-span-2' : 'md:col-span-3'} space-y-1`}>
        <div className="md:hidden text-sm md:text-sm font-bold text-slate-500 uppercase">Item Code</div>
        <div className="flex gap-1 items-center">
          {reorderItemLines && (
            <div 
              className="cursor-grab hover:text-sky-600 text-slate-400 hidden md:block"
              onMouseDown={() => setDraggableItemId(item.id)}
              onMouseUp={() => setDraggableItemId(null)}
              onMouseLeave={() => setDraggableItemId(null)}
            >
              <Move size={16} />
            </div>
          )}
          <div className="flex-1 min-w-0 relative" ref={el => dropdownRefs.current[item.id] = el}>
            <input
              type="text"
              value={activeDropdownId === item.id ? (searchTerms[item.id] ?? item.itemCode ?? '') : (item.itemCode || '')}
              onChange={(e) => {
                const val = e.target.value;
                setSearchTerms(prev => ({...prev, [item.id]: val}));
                handleItemChange(item.id, 'itemCode', val);
                setActiveDropdownId(item.id);
              }}
              onFocus={() => {
                setActiveDropdownId(item.id);
                setSearchTerms(prev => ({...prev, [item.id]: item.itemCode || ''}));
              }}
              onBlur={() => {
                const term = (searchTerms[item.id] ?? item.itemCode ?? '').trim().toLowerCase();
                const match = inventoryMap.get(term);
                if (match) {
                  const canonicalCode = match.ItemCode || match.code;
                  if (item.itemCode !== canonicalCode) {
                    handleItemCodeSelect(canonicalCode, item.id);
                    handleItemChange(item.id, 'itemCode', canonicalCode);
                  }
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  const term = (searchTerms[item.id] ?? item.itemCode ?? '').trim().toLowerCase();
                  const match = inventoryMap.get(term);
                  if (match) {
                    const canonicalCode = match.ItemCode || match.code;
                    handleItemCodeSelect(canonicalCode, item.id);
                    handleItemChange(item.id, 'itemCode', canonicalCode);
                    setActiveDropdownId(null);
                    setTimeout(() => document.getElementById(`qty-${item.id}`)?.focus(), 10);
                  }
                } else if (e.key === 'Escape') {
                  setActiveDropdownId(null);
                }
              }}
              className="w-full border border-slate-200 text-xs md:text-sm px-1.5 py-1.5 rounded outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/15 transition-all"
              placeholder="Search Code..."
              autoComplete="off"
            />
            {activeDropdownId === item.id && (() => {
              const term = (searchTerms[item.id] ?? '').toLowerCase();
              const filtered = inventoryItems.filter(i => {
                const code = (i.ItemCode || i.code || '').toLowerCase();
                const name = (i.ItemName || i.name || '').toLowerCase();
                return code.includes(term) || name.includes(term);
              }).slice(0, 100);
              if (filtered.length === 0) return null;
              return (
                <div className="absolute left-0 top-full mt-1 bg-white border border-slate-200 rounded-lg shadow-xl z-[200] min-w-[350px] sm:min-w-[450px] max-w-[90vw] overflow-hidden" style={{animation: 'fadeInDown 0.15s ease-out'}}>
                  <div className="max-h-84 overflow-y-auto">
                    {filtered.map((inv) => {
                      const code = inv.ItemCode || inv.code;
                      const name = inv.ItemName || inv.name;
                      const isSelected = item.itemCode === code;
                      return (
                        <div
                          key={code}
                          onMouseDown={(e) => {
                            e.preventDefault();
                            const canonicalCode = inv.ItemCode || inv.code;
                            handleItemCodeSelect(canonicalCode, item.id);
                            handleItemChange(item.id, 'itemCode', canonicalCode);
                            setActiveDropdownId(null);
                            setSearchTerms(prev => ({...prev, [item.id]: canonicalCode}));
                            setTimeout(() => document.getElementById(`qty-${item.id}`)?.focus(), 10);
                          }}
                          className={`px-3 py-2 cursor-pointer relative flex items-center transition-colors border-b border-slate-50 last:border-0 ${
                            isSelected ? 'bg-sky-50' : 'hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex flex-col pr-6 w-full">
                            <span className="text-[11px] text-slate-800 font-bold">
                              {code}
                            </span>
                            {name && (
                              <span className="text-[10px] text-slate-500 whitespace-normal mt-0.5 line-clamp-2">
                                {name}
                              </span>
                            )}
                          </div>
                          {isSelected && <span className="absolute right-3 text-sky-600 text-sm font-bold">✓</span>}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })()}
          </div>
          {item.itemCode && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                navigator.clipboard.writeText(item.itemCode);
                toast.success('Item code copied!');
              }}
              title="Copy Item Code"
              className="flex-shrink-0 w-[22px] h-[22px] flex items-center justify-center bg-slate-50 border border-slate-200 rounded hover:bg-slate-100 text-slate-500 hover:text-sky-600 transition-colors"
            >
              <Copy size={11} />
            </button>
          )}
        </div>
      </div>

      <div 
        className="col-span-1 md:col-span-1 flex flex-col items-center justify-center space-y-1 cursor-pointer hover:opacity-80 transition-opacity"
        title="Click to update image URL"
        onClick={async () => {
          if (!item.itemCode) return;
          let activeImg = imageUrl;
          if (!activeImg) {
            const fetched = await getItemsByCodes([item.itemCode]);
            if (fetched && fetched[0]) activeImg = fetched[0].Thumbnail || fetched[0].product_image_supabase_url || fetched[0].product_image_url;
          }
          setEditingImageItem({ id: item.id, itemCode: item.itemCode, imageUrl: activeImg });
          setTempImageUrl(activeImg || '');
        }}
      >
        <div className="md:hidden text-sm md:text-sm font-bold text-slate-500 uppercase w-full text-center">Image</div>
        {imageUrl ? (
          <img src={imageUrl} alt="product" className="w-12 h-12 rounded object-cover border border-slate-200 bg-slate-50" />
        ) : (
          <div className="w-12 h-12 rounded bg-slate-50 border border-slate-100 flex items-center justify-center text-slate-400">
            <ImageIcon size={20} />
          </div>
        )}
      </div>

      <div className={`col-span-2 ${
        showAllocationControls
          ? 'md:col-span-3'
          : (showStatus || showUploadAndRemark)
          ? 'md:col-span-2'
          : 'md:col-span-3'
      } space-y-1`}>
        <div className="md:hidden text-sm md:text-sm font-bold text-slate-500 uppercase">Description</div>
        <input type="text" value={item.description} onChange={(e) => handleItemChange(item.id, 'description', e.target.value)} className="w-full border border-slate-200 text-sm px-2 py-1.5 rounded outline-none" placeholder="Description" />
      </div>
      
      <div className="col-span-1 md:col-span-1 space-y-1 text-center md:text-center">
        <div className="md:hidden text-sm md:text-sm font-bold text-slate-500 uppercase">Current Stock</div>
        <div className="w-full bg-slate-50 border border-slate-200 text-sm px-1 py-1.5 rounded text-center text-indigo-700 font-bold select-none">{currentStockQty}</div>
      </div>

      <div className="col-span-1 md:col-span-1 space-y-1 text-center md:text-center">
        <div className="md:hidden text-sm md:text-sm font-bold text-slate-500 uppercase">Qty</div>
        <input 
          id={`qty-${item.id}`} 
          type="number" 
          min="0" 
          step="any" 
          value={item.quantity} 
          onFocus={(e) => e.target.addEventListener('wheel', preventScroll, { passive: false })}
          onBlur={(e) => e.target.removeEventListener('wheel', preventScroll)}
          onChange={(e) => handleItemChange(item.id, 'quantity', e.target.value)} 
          className={`w-full border ${qtyChanged ? 'border-amber-400 bg-amber-100/50 text-amber-800' : 'border-sky-200 text-sky-700'} font-bold text-sm px-2 py-1.5 rounded outline-none text-center transition-colors`} 
        />
      </div>

      {showAllocationControls && (
        <>
          <div className="col-span-1 md:col-span-1 space-y-1 text-center md:text-center">
            <div className="md:hidden text-xs font-bold text-slate-500 uppercase">Alloc Qty</div>
            <div className="w-full bg-emerald-50 border border-emerald-200 text-xs py-1.5 rounded text-center text-emerald-700 font-bold select-none">
              {existingAlloc && existingAlloc.allocated_qty !== undefined ? Number(existingAlloc.allocated_qty) : 0}
            </div>
          </div>
          {isPendingSection && (
            <div className="col-span-1 md:col-span-1 space-y-1 text-center md:text-center">
              <div className="md:hidden text-xs font-bold text-slate-500 uppercase">Pending Qty</div>
              <div className="w-full bg-amber-50 border border-amber-200 text-xs py-1.5 rounded text-center text-amber-800 font-bold select-none">
                {Math.max(0, maxUninvoicedQty - (existingAlloc && existingAlloc.allocated_qty !== undefined ? Number(existingAlloc.allocated_qty) : 0))}
              </div>
            </div>
          )}
        </>
      )}

      {showAllocationControls && (
        <div className="col-span-3 md:col-span-3 space-y-1 text-center flex flex-col items-center justify-center min-w-0 px-1">
          {item.itemCode ? (
            <>
              <div className="md:hidden text-xs font-bold text-slate-500 uppercase">Allocation</div>
              <div className="flex items-center gap-1 w-full justify-center min-w-0">
                <input
                  type="number"
                  min="0"
                  max={maxAvailableAlloc}
                  step="any"
                  disabled={isAllocated && !isEditingAlloc}
                  value={rowAllocInput}
                  onChange={(e) => setRowAllocInput(e.target.value)}
                  className={`w-16 h-8 text-center text-xs font-bold px-1.5 py-1 rounded-lg border outline-none shrink-0 ${
                    isExceedingStock
                      ? 'bg-rose-50 text-rose-800 border-rose-400 focus:ring-2 focus:ring-rose-500/20'
                      : isAllocated && !isEditingAlloc
                      ? 'bg-slate-100 text-slate-600 border-slate-200'
                      : 'bg-emerald-50 text-emerald-800 border-emerald-300 focus:ring-2 focus:ring-emerald-500/20'
                  }`}
                  title={isExceedingStock ? `Allocation quantity cannot exceed current available stock (${maxAvailableAlloc})` : ''}
                />
                {isAllocated && !isEditingAlloc ? (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={isRowDeleting || isRowSaving}
                      onClick={() => setEditingAllocRows && setEditingAllocRows(prev => ({ ...prev, [lineKey]: true }))}
                      className="px-2 py-1 h-8 text-xs font-bold bg-amber-50 text-amber-700 border border-amber-200 hover:bg-amber-100 rounded-lg shadow-sm whitespace-nowrap cursor-pointer flex items-center justify-center gap-1 disabled:opacity-50"
                      title="Edit Allocation Qty"
                    >
                      <Edit size={12} />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      disabled={isRowDeleting || isRowSaving}
                      onClick={() => {
                        if (onDeleteAllocation) {
                          onDeleteAllocation({
                            itemCode: item.itemCode,
                            itemLineId: item.id
                          });
                        }
                      }}
                      className="px-2 py-1 h-8 text-xs font-bold bg-rose-50 text-rose-600 border border-rose-200 hover:bg-rose-100 rounded-lg shadow-sm whitespace-nowrap cursor-pointer flex items-center justify-center gap-1 disabled:opacity-50"
                      title="Delete Allocation"
                    >
                      {isRowDeleting ? (
                        <>
                          <Loader2 size={12} className="animate-spin" />
                          <span>Deleting...</span>
                        </>
                      ) : (
                        <>
                          <Trash2 size={12} />
                          <span>Delete</span>
                        </>
                      )}
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={isRowSaving || isRowDeleting || Number(rowAllocInput) <= 0 || isNaN(Number(rowAllocInput)) || isExceedingStock}
                      onClick={() => {
                        if (onAllocateItem) {
                          onAllocateItem({
                            itemCode: item.itemCode,
                            itemName: item.description || '',
                            requestedQty: Number(item.quantity) || 0,
                            allocationQty: Number(rowAllocInput) || 0,
                            itemLineId: item.id
                          });
                        }
                      }}
                      className={`px-3 py-1 h-8 text-xs font-bold rounded-lg shadow-sm whitespace-nowrap transition-colors flex items-center justify-center gap-1 ${
                        isRowSaving || isRowDeleting || Number(rowAllocInput) <= 0 || isNaN(Number(rowAllocInput)) || isExceedingStock
                          ? 'bg-slate-200 text-slate-400 border border-slate-300 cursor-not-allowed'
                          : 'bg-emerald-600 text-white hover:bg-emerald-700 cursor-pointer'
                      }`}
                      title={isExceedingStock ? `Allocation quantity cannot exceed current available stock (${maxAvailableAlloc})` : ''}
                    >
                      {isRowSaving ? (
                        <>
                          <Loader2 size={12} className="animate-spin" />
                          <span>{isEditingAlloc ? 'Saving...' : 'Allocating...'}</span>
                        </>
                      ) : (
                        <span>{isEditingAlloc ? 'Save' : 'Allocate'}</span>
                      )}
                    </button>
                    {isEditingAlloc && (
                      <button
                        type="button"
                        onClick={() => setEditingAllocRows && setEditingAllocRows(prev => ({ ...prev, [lineKey]: false }))}
                        className="p-1.5 h-8 text-slate-500 hover:text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg shadow-sm cursor-pointer flex items-center justify-center"
                        title="Cancel Editing"
                      >
                        <X size={12} />
                      </button>
                    )}
                  </div>
                )}
              </div>
            </>
          ) : null}
        </div>
      )}

      {showStatus && (
        <>
          <div className="col-span-1 md:col-span-1 space-y-1 text-center md:text-center">
            <div className="md:hidden text-sm md:text-sm font-bold text-slate-500 uppercase">Act Disp</div>
            <input 
              type="number" 
              min="0"
              step="any"
              value={item.invoicedQty !== undefined && item.invoicedQty !== null && item.invoicedQty !== '' ? item.invoicedQty : (item.dispatchedQty || '')}
              onFocus={(e) => e.target.addEventListener('wheel', preventScroll, { passive: false })}
              onBlur={(e) => e.target.removeEventListener('wheel', preventScroll)}
              onChange={(e) => {
                handleItemChange(item.id, 'invoicedQty', e.target.value);
                handleItemChange(item.id, 'dispatchedQty', e.target.value);
              }}
              className="w-full border border-sky-200 bg-sky-50/30 text-sm px-1 py-1 rounded outline-none text-center text-sky-700 font-bold focus:border-sky-500 transition-colors"
              placeholder="0"
            />
          </div>
          <div className="col-span-1 md:col-span-1 flex flex-col items-center justify-center h-full pt-1 md:pt-0">
            <div className="md:hidden text-sm md:text-sm font-bold text-slate-500 uppercase mb-1">Rem Qty</div>
            <span className={`inline-block px-2 py-0.5 rounded text-[12px] font-black ${
              remaining > 0 ? 'bg-amber-100 text-amber-700' : 'bg-emerald-100 text-emerald-700'
            }`}>
              {remaining}
            </span>
            <div className="text-[9px] text-slate-400 font-bold leading-none whitespace-nowrap mt-1">
              {invoiced}/{ordered} inv
            </div>
          </div>
        </>
      )}

      <div className={`col-span-1 ${showStatus ? 'md:col-span-1' : showUploadAndRemark ? 'md:col-span-1' : 'md:col-span-2'} space-y-1 text-center md:text-center`}>
        <div className="md:hidden text-sm md:text-sm font-bold text-slate-500 uppercase">{priceLabel}</div>
        <input
          type="number"
          step="any"
          value={item.unitPrice}
          disabled={!canEditPricing}
          onFocus={(e) => e.target.addEventListener('wheel', preventScroll, { passive: false })}
          onBlur={(e) => e.target.removeEventListener('wheel', preventScroll)}
          onChange={(e) => handleItemChange(item.id, 'unitPrice', e.target.value)}
          className={`w-full border ${priceChanged ? 'border-amber-400 bg-amber-100/50 text-amber-800' : 'border-slate-200 text-slate-700'} font-bold text-sm px-2 py-1.5 rounded outline-none text-center transition-colors disabled:bg-slate-100 disabled:text-slate-400 disabled:cursor-not-allowed`}
        />
      </div>
      <div className="col-span-1 md:col-span-1 space-y-1 text-center md:text-center">
        <div className="md:hidden text-sm md:text-sm font-bold text-slate-500 uppercase">Disc %</div>
        <input
          type="number"
          step="any"
          value={item.discountPercent}
          disabled={!canEditPricing}
          onFocus={(e) => e.target.addEventListener('wheel', preventScroll, { passive: false })}
          onBlur={(e) => e.target.removeEventListener('wheel', preventScroll)}
          onChange={(e) => handleItemChange(item.id, 'discountPercent', e.target.value)}
          className={`w-full border ${discChanged ? 'border-amber-400 bg-amber-100/50 text-amber-800' : 'border-slate-200 text-slate-700'} font-bold text-sm px-2 py-1.5 rounded outline-none text-center transition-colors disabled:bg-slate-100 disabled:text-slate-400 disabled:cursor-not-allowed`}
        />
      </div>
      <div className="col-span-1 md:col-span-1 space-y-1 text-center md:text-center">
        <div className="md:hidden text-sm md:text-sm font-bold text-slate-500 uppercase">Add Disc %</div>
        <input
          type="number"
          step="any"
          value={item.addDiscount ?? ''}
          disabled={!canEditPricing}
          onFocus={(e) => e.target.addEventListener('wheel', preventScroll, { passive: false })}
          onBlur={(e) => e.target.removeEventListener('wheel', preventScroll)}
          onChange={(e) => handleItemChange(item.id, 'addDiscount', e.target.value)}
          className={`w-full border ${addDiscChanged ? 'border-amber-400 bg-amber-100/50 text-amber-800' : 'border-slate-200 text-slate-700'} font-bold text-sm px-2 py-1.5 rounded outline-none text-center transition-colors disabled:bg-slate-100 disabled:text-slate-400 disabled:cursor-not-allowed`}
        />
      </div>
      <div className="col-span-1 md:col-span-1 space-y-1 text-center md:text-center">
        <div className="md:hidden text-sm md:text-sm font-bold text-slate-500 uppercase">Tax %</div>
        <input
          type="number"
          step="any"
          value={item.taxPercent ?? 18}
          disabled={true}
          readOnly={true}
          className="w-full border border-slate-200 bg-slate-100 text-slate-600 font-bold text-sm px-2 py-1.5 rounded outline-none text-center cursor-not-allowed select-none"
        />
      </div>
      <div className="col-span-1 md:col-span-1 text-left md:text-right font-bold text-emerald-700 text-sm md:pr-1 pt-1 md:pt-0">
        <div className="md:hidden text-sm md:text-sm font-bold text-slate-500 uppercase">Net Amount</div>
        <div className="flex items-center justify-end py-1.5">
          <span className="mr-1 text-emerald-600">₹</span>
          <span className="w-full max-w-[80px] text-right text-emerald-700 text-[13px]">
            {net ? Number(net).toFixed(2) : '0.00'}
          </span>
        </div>
      </div>

      {showUploadAndRemark && (
        <>
          <div className="col-span-2 md:col-span-2 space-y-1 text-center md:text-center">
            <div className="md:hidden text-sm md:text-sm font-bold text-slate-500 uppercase">Remark</div>
            <input type="text" value={item.remark || ''} onChange={(e) => handleItemChange(item.id, 'remark', e.target.value)} className="w-full border border-slate-200 text-sm px-2 py-1.5 rounded outline-none h-[30px]" placeholder="Remark" />
          </div>
          <div className="col-span-1 md:col-span-2 space-y-1 text-center md:text-center">
            <div className="md:hidden text-sm md:text-sm font-bold text-slate-500 uppercase">Upload Image</div>
            <div className="flex items-center gap-1">
              <label className="flex items-center justify-center cursor-pointer flex-1 min-w-0 border border-slate-200 text-sm md:text-sm px-2 rounded outline-none h-[30px] bg-sky-50 text-sky-700 hover:bg-sky-100 font-bold transition-colors">
                <span className="truncate">{item.image ? (item.image.name || 'Image') : 'Upload Image'}</span>
                <input type="file" accept="image/*" onChange={(e) => handleItemChange(item.id, 'image', e.target.files[0])} className="hidden" />
              </label>
              {item.image && (
                <button
                  type="button"
                  onClick={() => {
                    const url =
                      typeof item.image === 'string'
                        ? item.image
                        : item.image instanceof Blob
                        ? URL.createObjectURL(item.image)
                        : item.image?.url || item.image?.preview || '';
                    if (url) {
                      window.dispatchEvent(
                        new CustomEvent('ims-preview-uploaded-image', {
                          detail: { url, title: item.image?.name || item.itemCode || 'Uploaded Image' },
                        })
                      );
                    } else {
                      toast.error('Image preview not available — please re-upload');
                    }
                  }}
                  className="h-[30px] w-[30px] flex items-center justify-center rounded border border-sky-200 bg-white hover:bg-sky-50 text-sky-600 flex-shrink-0 transition cursor-pointer"
                  title="View Uploaded Image"
                >
                  <Eye size={14} />
                </button>
              )}
            </div>
          </div>
        </>
      )}
      
      {/* Status Column */}
      {(showStatus || showAllocationControls) && (
        <div className={`col-span-1 ${showAllocationControls ? 'md:col-span-1' : 'md:col-span-2'} space-y-1 text-left md:text-center flex flex-col items-start md:items-center justify-center pt-1 md:pt-0`}>
          <div className="md:hidden text-sm md:text-sm font-bold text-slate-500 uppercase">Status</div>
          {isCompleted ? (
            <span className="px-1.5 py-0.5 rounded text-[8px] uppercase font-black bg-emerald-100 text-emerald-700 border border-emerald-200 shadow-sm">
              Completed
            </span>
          ) : (
            <span className="px-1.5 py-0.5 rounded text-[8px] uppercase font-black bg-amber-100 text-amber-700 border border-amber-200 shadow-sm">
              Pending
            </span>
          )}
        </div>
      )}

      <div className="col-span-2 md:col-span-1 flex justify-end md:justify-center pt-2 md:pt-0 border-t border-slate-100 md:border-0 mt-2 md:mt-0 gap-1 items-center">
        {addItemLine && (
          <div className="relative" ref={rowMenuRef}>
            <button 
              type="button" 
              onClick={() => setRowMenuOpen(prev => !prev)} 
              className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded transition-colors"
              title="Line Options"
            >
              <MoreVertical size={14} />
            </button>
            {rowMenuOpen && (
              <div className="absolute right-0 top-full mt-1 w-44 bg-white border border-slate-200 rounded-xl shadow-xl py-1 z-[150] text-xs">
                <button
                  type="button"
                  onClick={() => {
                    addItemLine(index, 'above');
                    setRowMenuOpen(false);
                  }}
                  className="w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-sky-50 text-slate-700 hover:text-sky-600 transition-colors font-medium"
                >
                  <ArrowUp size={14} className="text-sky-500" />
                  <span>Add item line above</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    addItemLine(index, 'below');
                    setRowMenuOpen(false);
                  }}
                  className="w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-sky-50 text-slate-700 hover:text-sky-600 transition-colors font-medium"
                >
                  <ArrowDown size={14} className="text-sky-500" />
                  <span>Add item line below</span>
                </button>
              </div>
            )}
          </div>
        )}
        <button 
          type="button" 
          onClick={() => {
            if (!item.itemCode) {
              toast.error("Please select an item code first.");
              return;
            }
            const codeKey = (item.itemCode || '').toString().trim().toLowerCase();
            const matchedInventoryItem = inventoryMap.get(codeKey);
            if (matchedInventoryItem) {
              setProductToEdit(matchedInventoryItem);
              setIsAddProductOpen(true);
            } else {
              toast.error("Product details not found.");
            }
          }} 
          className="p-1.5 text-sky-500 hover:text-sky-700 hover:bg-sky-50 rounded transition-colors"
          title="Edit Product"
        >
          <Edit size={14} />
        </button>
        <button type="button" onClick={() => removeItemLine(item.id)} disabled={items.length === 1} className="p-1.5 text-red-400 hover:text-red-650 hover:bg-red-50 rounded transition-colors disabled:opacity-30" title="Delete Line">
          <Trash2 size={14} />
        </button>
      </div>
    </div>
  );
});
