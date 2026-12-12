import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Search, Plus, RotateCcw, Filter, RefreshCw, Download, Edit, Eye, Trash2, FileText, ChevronLeft, ChevronRight } from 'lucide-react';
import DataTable from '../../components/DataTable';
import { TabSwitcher } from '../../components/StandardButtons';
import InvoiceFormModal from './InvoiceFormModal';
import { getInvoicesPaginated, deleteInvoice, createInvoice, updateInvoice, getInvoicesByChallanId, getInvoiceByNumber } from '../../services/InvoiceService';
import { updateQuotation, getQuotationById, getQuotationByNo } from '../../services/quotationService';
import { updateChallan, getChallanById } from '../../services/ChallanService';
import { exportToExcel, exportToPDF } from '../../utils/exportUtils';
import { creditInvoiceToOrder } from '../../utils/orderProgress';
import { deductAllocationOnInvoice } from '../../services/allocationService';
import { syncInvoiceAmountToProgress, syncInvoiceAmountToChallanProgress } from '../../services/paymentService';
import useDataStore from '../../store/dataStore';

/**
 * Find the order (quotation) an invoice should be credited against.
 * The Order flow is quotation -> challan -> invoice, so the link is often one hop
 * away: the invoice carries challan_id, and challan.order_no is the quotation no.
 * Always re-reads the order so the credit is applied to current stored data
 * rather than a stale snapshot carried in conversionContext.
 */
const resolveSourceOrder = async (conversionContext, invoice) => {
  const source = conversionContext?.source;

  if ((source === 'Quotation' || source === 'Order') && conversionContext?.data?.id) {
    const byId = await getQuotationById(conversionContext.data.id).catch(() => null);
    if (byId) return byId;
  }

  const challanId = invoice?.challan_id
    || (source === 'Challan' ? conversionContext?.data?.id : null);
  if (challanId) {
    const challan = await getChallanById(challanId);
    if (challan?.order_no) {
      const byNo = await getQuotationByNo(challan.order_no);
      if (byNo) return byNo;
    }
  }

  // Invoices raised straight off a quotation stamp the quotation no here.
  const ref = String(invoice?.details?.otherInfo?.referenceNumber || '').trim();
  if (/^QUOT-/i.test(ref)) {
    const byRef = await getQuotationByNo(ref);
    if (byRef) return byRef;
  }

  return null;
};

export default function InvoiceList({ conversionContext, clearConversionContext, onCreateSalesReturn }) {
  const [Invoices, setInvoices] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  
  const [showMobileFilters, setShowMobileFilters] = useState(false);
  const [showFormModal, setShowFormModal] = useState(false);
  const [selectedInvoice, setSelectedInvoice] = useState(null);

  const navigate = useNavigate();
  const location = useLocation();
  const autoOpenedRef = useRef(null);
  const returnToRef = useRef(null);

  useEffect(() => {
    if (location.state?.returnTo) {
      returnToRef.current = location.state.returnTo;
    }
    const targetId = location.state?.openInvoiceId;
    const targetNo = location.state?.openInvoiceNo;
    if (!targetId && !targetNo) return;
    if (isLoading) return;

    const targetKey = `${targetId || ''}_${targetNo || ''}`;
    if (autoOpenedRef.current === targetKey) return;
    autoOpenedRef.current = targetKey;

    const handleAutoOpen = async () => {
      let found = Invoices.find(inv => 
        (targetId && String(inv.id) === String(targetId)) ||
        (targetNo && (inv.invoiceNo === targetNo || inv.invoice_no === targetNo))
      );
      if (!found && targetNo) {
        found = await getInvoiceByNumber(targetNo);
      }
      if (found) {
        setSelectedInvoice(found);
        setShowFormModal(true);
      }
    };
    handleAutoOpen();
  }, [location.state, Invoices, isLoading]);

  const [filters, setFilters] = useState({
    searchQuery: ''
  });

  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(50);

  // Debounce search input to avoid hitting database on every keystroke
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(filters.searchQuery);
      setCurrentPage(1);
    }, 350);
    return () => clearTimeout(timer);
  }, [filters.searchQuery]);

  // Fetch Invoices page by page from server
  const fetchInvoicesData = useCallback(async () => {
    setIsLoading(true);
    try {
      const { data, count } = await getInvoicesPaginated({
        page: currentPage,
        limit: itemsPerPage,
        searchQuery: debouncedSearch
      });
      setInvoices(data || []);
      setTotalCount(count || 0);
    } catch (error) {
      toast.error('Failed to fetch Billing Memos');
    } finally {
      setIsLoading(false);
    }
  }, [currentPage, itemsPerPage, debouncedSearch]);

  useEffect(() => {
    fetchInvoicesData();
  }, [fetchInvoicesData]);

  useEffect(() => {
    if (conversionContext && (conversionContext.source === 'Quotation' || conversionContext.source === 'Challan')) {
      setShowFormModal(true);
    }
  }, [conversionContext]);

  const handleClearFilters = () => {
    setFilters({ searchQuery: '' });
    setCurrentPage(1);
    toast.success('Filters cleared');
  };

  const handleRefresh = () => {
    fetchInvoicesData();
    toast.success('Data refreshed');
  };

  const handleDelete = async (id) => {
    if (confirm('Are you sure you want to delete this Billing Memo?')) {
      try {
        await deleteInvoice(id);
        fetchInvoicesData();
        
        // Force refresh of the dataStore so inventory correctly reflects the deleted invoice immediately
        useDataStore.getState().fetchAllInvoices(true);
        useDataStore.getState().fetchInventorySummary(true);

        toast.success('Billing Memo deleted successfully');
      } catch (error) {
        toast.error('Failed to delete Billing Memo');
      }
    }
  };

  const getExportData = () => {
    return Invoices.map(item => [
      item.invoiceNo || '-',
      item.date || '-',
      item.customerName || '-',
      item.state || '-',
      item.mobileNumber || '-',
      item.salesPerson || '-',
      `Rs. ${Number(item.totalAmount || 0).toLocaleString('en-IN')}`
    ]);
  };

  const exportHeaders = ["Doc #", "Doc Date", "Customer", "State", "Mobile", "Sales Person", "Amount"];

  const handleExportPdf = () => {
    exportToPDF(getExportData(), exportHeaders, 'Billing Memos', 'invoices');
    toast.success('Exported to PDF successfully!');
  };

  const handleExportExcel = () => {
    exportToExcel(getExportData(), exportHeaders, 'invoices');
    toast.success('Exported to Excel successfully!');
  };

  const handleView = (item) => {
    setSelectedInvoice(item);
    setShowFormModal(true);
  };

  const totalPages = Math.ceil(totalCount / itemsPerPage) || 1;
  const startItem = totalCount > 0 ? (currentPage - 1) * itemsPerPage + 1 : 0;
  const endItem = Math.min(currentPage * itemsPerPage, totalCount);


  const getStatusColor = (status) => {
    const colors = {
      'Active': 'bg-sky-100 text-sky-700',
      'Accepted': 'bg-emerald-100 text-emerald-700',
      'Rejected': 'bg-rose-100 text-rose-700',
      'In Progress': 'bg-amber-100 text-amber-700',
      'Completed': 'bg-indigo-100 text-indigo-700',
      'Final': 'bg-indigo-100 text-indigo-700'
    };
    return colors[status] || 'bg-slate-100 text-slate-700';
  };

  const tableHeaders = [
    "Doc #", "Doc Date", "Customer", "State", 
    "Mobile", "Sales Person", "Amount", "Action"
  ];

  const renderRow = (item, idx) => (
    <tr 
      key={item.id || idx} 
      onClick={() => handleView(item)}
      className="hover:bg-sky-50/50 transition-colors border-b border-slate-100 cursor-pointer"
    >
      <td className="px-4 py-3 text-center whitespace-nowrap">
        <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-sky-50 text-sky-700 border border-sky-200/80 font-mono font-bold text-xs shadow-2xs">
          {item.invoiceNo || '-'}
        </span>
      </td>
      <td className="px-4 py-3 text-center text-[14px] text-slate-700 font-bold whitespace-nowrap">{item.date || '-'}</td>
      <td className="px-6 py-4 text-center text-[15px] font-black text-slate-900 whitespace-nowrap min-w-[250px]">{item.customerName || '-'}</td>
      <td className="px-4 py-3 text-center text-[14px] font-bold text-slate-800 whitespace-nowrap">{item.state || '-'}</td>
      <td className="px-4 py-3 text-center text-[14px] font-bold text-slate-800 whitespace-nowrap">{item.mobileNumber || '-'}</td>
      <td className="px-4 py-3 text-center text-[14px] font-bold text-slate-800 whitespace-nowrap">{item.salesPerson || '-'}</td>
      <td className="px-4 py-3 text-center text-[16px] text-emerald-700 font-black whitespace-nowrap">₹{Number(item.totalAmount || 0).toLocaleString('en-IN')}</td>
      <td className="px-4 py-3 text-center text-xs whitespace-nowrap flex items-center justify-center gap-2">
        <button 
          onClick={(e) => {
            e.stopPropagation();
            handleDelete(item.id);
          }} 
          className="p-1 bg-red-50 text-red-600 hover:bg-red-500 hover:text-white rounded transition shadow-sm" 
          title="Delete"
        >
          <Trash2 size={14} />
        </button>
      </td>
    </tr>
  );

  const renderCard = (item, idx) => (
    <div 
      key={item.id || idx} 
      onClick={() => handleView(item)}
      className="bg-white rounded-xl border border-slate-100 shadow-sm p-4 space-y-3 transition-all hover:shadow-md hover:border-sky-100 cursor-pointer"
    >
      <div className="flex justify-between items-center pb-2 border-b border-slate-50">
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold text-slate-900 uppercase truncate max-w-[150px]">{item.customerName || '-'}</span>
        </div>
        <span className="bg-sky-50 text-sky-700 border border-sky-100 px-2 py-0.5 rounded text-[8px] font-black uppercase">
          {item.invoiceNo || '-'}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2 text-[11px] bg-slate-50 rounded-lg p-2 border border-slate-100/50">
        <div>
          <span className="text-slate-400 block uppercase text-[8px] tracking-tight">Date</span>
          <span className="text-slate-700 font-medium">{item.date || '-'}</span>
        </div>
        <div>
          <span className="text-slate-400 block uppercase text-[8px] tracking-tight">Status</span>
          <span className={`px-1.5 py-0.5 rounded text-[8px] uppercase font-bold inline-block ${getStatusColor(item.status)}`}>
            {item.status === 'Final' ? 'Completed' : (item.status || 'Draft')}
          </span>
        </div>
        <div>
          <span className="text-slate-400 block uppercase text-[8px] tracking-tight">Sales Person</span>
          <span className="text-slate-700 font-medium">{item.salesPerson || '-'}</span>
        </div>
        <div>
          <span className="text-slate-400 block uppercase text-[8px] tracking-tight">Total Amount</span>
          <span className="text-emerald-600 font-bold">₹{Number(item.totalAmount || 0).toLocaleString('en-IN')}</span>
        </div>
      </div>

      <div className="flex justify-end items-center border-t border-slate-100 pt-2">
        <button 
          onClick={(e) => {
            e.stopPropagation();
            handleDelete(item.id);
          }} 
          className="text-xs font-black text-red-600 hover:text-red-800"
        >
          Delete
        </button>
      </div>
    </div>
  );

  return (
    <div className="space-y-3 flex flex-col h-full min-h-0">
      
      {/* Single-Row Header Filters & Add Button */}
      <div className="shrink-0 bg-white rounded-2xl border border-slate-200/80 shadow-sm p-2.5 flex flex-col lg:flex-row lg:flex-nowrap justify-between items-stretch lg:items-center gap-2 w-full">
        <div className="flex flex-col lg:flex-row lg:flex-nowrap flex-1 w-full gap-2 items-stretch lg:items-center">
          
          <div className="flex items-center gap-2 flex-1 min-w-[160px]">
            <div className="flex-1 w-full relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
              <input
                type="text"
                placeholder="Search Billing Memos..."
                value={filters.searchQuery}
                onChange={(e) => {
                  setFilters({ ...filters, searchQuery: e.target.value });
                  setCurrentPage(1);
                }}
                className="w-full bg-slate-50/70 border border-slate-200 rounded-xl pl-9 pr-3 py-1.5 focus:bg-white focus:outline-none focus:ring-4 focus:ring-sky-500/10 focus:border-sky-500 text-xs sm:text-sm h-[36px] transition-all outline-none"
              />
            </div>
            <button
               onClick={() => setShowMobileFilters(!showMobileFilters)}
               className={`lg:hidden flex items-center justify-center rounded-xl shadow-sm h-[38px] w-[38px] flex-shrink-0 transition-all ${showMobileFilters ? 'bg-sky-50 text-sky-700 border border-sky-200' : 'bg-white border border-slate-200 text-slate-650 hover:bg-slate-50'}`}
               title="Toggle Filters"
            >
              <Filter size={15} />
            </button>
            <button
              onClick={() => setShowFormModal(true)}
              className="lg:hidden flex items-center justify-center bg-sky-600 text-white rounded-xl h-[38px] w-[38px] flex-shrink-0 shadow-md shadow-sky-100 active:scale-95"
              title="Add Billing Memo"
            >
              <Plus size={18} />
            </button>
            <button
              onClick={handleClearFilters}
              className="lg:hidden flex items-center justify-center bg-slate-50 text-slate-500 border border-slate-200 rounded-xl h-[38px] w-[38px] flex-shrink-0 shadow-sm active:scale-95"
              title="Clear Filters"
            >
              <RotateCcw size={15} />
            </button>
          </div>

          <div className="flex flex-wrap lg:flex-nowrap gap-1.5 items-center justify-end">

            <button
              onClick={handleRefresh}
              className="flex items-center justify-center gap-1.5 bg-white text-slate-600 hover:bg-slate-50 border border-slate-200 rounded-xl px-3 h-[36px] transition-colors shadow-sm text-xs font-semibold whitespace-nowrap flex-shrink-0"
              title="Refresh"
            >
              <RefreshCw size={14} /> <span>Refresh</span>
            </button>
            
            {/* Custom Server Pagination */}
            <div className="hidden md:flex items-center gap-1.5 bg-slate-50 border border-slate-200 px-2 rounded-xl shadow-sm h-[36px] flex-shrink-0">
              <select
                value={itemsPerPage}
                onChange={(e) => { setItemsPerPage(Number(e.target.value)); setCurrentPage(1); }}
                className="px-1.5 py-0.5 bg-white border border-slate-200 rounded-lg text-xs font-semibold outline-none focus:ring-1 focus:ring-sky-500 cursor-pointer"
              >
                {[20, 50, 100].map(val => (
                  <option key={val} value={val}>{val}</option>
                ))}
              </select>
              <span className="text-[11px] text-slate-500 font-medium px-1 whitespace-nowrap hidden xl:inline">
                {startItem}-{endItem} of {totalCount}
              </span>
              <button
                onClick={() => setCurrentPage(c => Math.max(1, c - 1))}
                disabled={currentPage === 1 || isLoading}
                className="p-1 bg-white border border-slate-200 rounded-lg disabled:opacity-40 hover:bg-slate-100 text-sky-600"
              >
                <ChevronLeft size={13} />
              </button>
              <span className="text-[11px] font-bold text-slate-600 px-1 whitespace-nowrap">{currentPage} / {totalPages || 1}</span>
              <button
                onClick={() => setCurrentPage(c => Math.min(totalPages, c + 1))}
                disabled={currentPage >= totalPages || totalPages === 0 || isLoading}
                className="p-1 bg-white border border-slate-200 rounded-lg disabled:opacity-40 hover:bg-slate-100 text-sky-600"
              >
                <ChevronRight size={13} />
              </button>
            </div>

            <button
              onClick={handleExportPdf}
              className="flex items-center justify-center gap-1.5 bg-rose-50 text-rose-700 hover:bg-rose-100 border border-rose-200/80 rounded-xl px-3 h-[36px] transition-colors shadow-sm text-xs font-semibold whitespace-nowrap flex-shrink-0"
              title="Export PDF"
            >
              <FileText size={14} /> <span>PDF</span>
            </button>
            <button
              onClick={handleExportExcel}
              className="flex items-center justify-center gap-1.5 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200/80 rounded-xl px-3 h-[36px] transition-colors shadow-sm text-xs font-semibold whitespace-nowrap flex-shrink-0"
              title="Export Excel"
            >
              <Download size={14} /> <span>Excel</span>
            </button>
            <button
              onClick={handleClearFilters}
              className="hidden lg:flex items-center justify-center bg-slate-50 text-slate-500 border border-slate-200 rounded-xl w-[36px] h-[36px] hover:bg-slate-100 hover:text-slate-700 transition-colors shadow-sm flex-shrink-0"
              title="Clear Filters"
            >
              <RotateCcw size={14} />
            </button>
          </div>
        </div>

        <button
          onClick={() => { setSelectedInvoice(null); setShowFormModal(true); }}
          className="hidden lg:flex bg-sky-600 hover:bg-sky-700 text-white rounded-xl items-center justify-center gap-1.5 transition shadow-sm shadow-sky-600/20 h-[36px] px-3.5 flex-shrink-0 text-xs font-semibold whitespace-nowrap active:scale-95"
          title="Add Invoice"
        >
          <Plus size={15} /> Billing Memo Form
        </button>
      </div>

      {/* Main DataTable */}
      <div className="flex-1 min-h-0 bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden flex flex-col">
        {isLoading ? (
          <div className="flex-1 flex items-center justify-center">
            <span className="text-slate-500">Loading Billing Memos...</span>
          </div>
        ) : (
          <DataTable
            headers={tableHeaders}
            data={Invoices}
            renderRow={renderRow}
            renderCard={renderCard}
            minWidth="1000px"
            currentPage={currentPage}
            totalPages={totalPages}
            itemsPerPage={itemsPerPage}
            onPageChange={setCurrentPage}
            onItemsPerPageChange={(val) => { setItemsPerPage(val); setCurrentPage(1); }}
            totalResults={totalCount}
            itemsPerPageOptions={[20, 50, 100]}
            hidePagination={true}
          />
        )}
      </div>

      {/* Pop-up Form Modal */}
      {showFormModal && (
        <InvoiceFormModal
          isOpen={showFormModal}
          onClose={() => {
            setShowFormModal(false);
            setSelectedInvoice(null);
            if (clearConversionContext) clearConversionContext();
            const returnTo = returnToRef.current || location.state?.returnTo;
            if (returnTo) {
              returnToRef.current = null;
              navigate(returnTo.path || '/ims/clients', {
                state: returnTo.state
              });
            }
          }}
          onSave={async (newInvoice) => {
            const isEdit = !!newInvoice.id;
            try {
              let saved;
              if (isEdit) {
                saved = await updateInvoice(newInvoice.id, newInvoice);
                setInvoices(prev => prev.map(inv => String(inv.id) === String(newInvoice.id) ? saved : inv));
              } else {
                saved = await createInvoice(newInvoice);
                setInvoices(prev => [...prev, saved]);
              }
              
              // Credit the invoiced quantities back to the source order, then
              // re-derive its status: Confirmed -> In Progress -> Completed.
              // Pending is quoted qty minus INVOICED qty; challan qty is ignored.
              if (!isEdit) {
                try {
                  const order = await resolveSourceOrder(conversionContext, saved || newInvoice);
                  if (order) {
                    const invoiceLines = (saved || newInvoice)?.details?.items || [];
                    const rawQuotNo = order.quotation_no || order.quotationNo || order.order_no;
                    const quotNo = (rawQuotNo || '').replace(/-R\d+$/i, '').trim();

                    if (quotNo && Array.isArray(invoiceLines)) {
                      for (const invLine of invoiceLines) {
                        if (invLine.type === 'item' || invLine.itemCode || invLine.item_code) {
                          const code = invLine.itemCode || invLine.item_code;
                          const invQty = Number(invLine.quantity || invLine.item_quantity || invLine.dispatchQty || 0);
                          const lineId = invLine.id !== undefined && invLine.id !== null ? String(invLine.id).trim() : null;
                          if (code && invQty > 0) {
                            await deductAllocationOnInvoice(quotNo, code, invQty, lineId);
                          }
                        }
                      }
                      if (useDataStore.getState().fetchAllAllocations) {
                        useDataStore.getState().fetchAllAllocations(true);
                      }
                    }

                    const { items, status } = creditInvoiceToOrder(order.details?.items || order.items || [], invoiceLines);

                    await updateQuotation(order.id, {
                      details: { ...(order.details || {}), items },
                      status
                    });

                    // Sync billed amount to quotation_payment_progress
                    const invAmt = Number((saved || newInvoice)?.total_amount ?? (saved || newInvoice)?.details?.summary?.totalAmount ?? 0);
                    if (quotNo && invAmt > 0) {
                      await syncInvoiceAmountToProgress(quotNo, invAmt);
                    }
                  }
                } catch (err) {
                  console.error("Failed to credit invoiced qty to the source order", err);
                }
              }

              // Update Challan status: Completed if ALL items on the Challan are fully invoiced/dispatched, otherwise In Progress
              const challanIdToUpdate = newInvoice.challan_id || (conversionContext?.source === 'Challan' ? conversionContext?.data?.id : null);
              const directChallanNo = newInvoice.challan_no || (conversionContext?.source === 'Challan' ? (conversionContext?.data?.challan_no || conversionContext?.data?.challanNo) : null);
              if (challanIdToUpdate || directChallanNo) {
                try {
                  const targetChallan = challanIdToUpdate ? await getChallanById(challanIdToUpdate) : null;
                  const finalChallanNo = targetChallan?.challan_no || directChallanNo;
                  if (finalChallanNo && !isEdit) {
                    let invoiceBilledAmt = Number((saved || newInvoice)?.total_amount ?? (saved || newInvoice)?.totalAmount ?? (saved || newInvoice)?.details?.summary?.totalAmount ?? 0);
                    if (invoiceBilledAmt <= 0) {
                      const invItems = (saved || newInvoice)?.details?.items || (saved || newInvoice)?.items || [];
                      invoiceBilledAmt = invItems.reduce((acc, it) => {
                        const q = Number(it.quantity || it.dispatchQty || 0);
                        const p = Number(it.unitPrice ?? it.rate ?? it.unit_price ?? it.price ?? 0);
                        const net = Number(it.netAmount || it.amount || (q * p)) || 0;
                        return acc + net;
                      }, 0);
                      invoiceBilledAmt = Math.round(invoiceBilledAmt);
                    }
                    if (invoiceBilledAmt > 0) {
                      await syncInvoiceAmountToChallanProgress(finalChallanNo, invoiceBilledAmt);
                    }
                  }
                  if (targetChallan) {
                    // Fetch all invoices created for this challan
                    const pastInvoices = await getInvoicesByChallanId(challanIdToUpdate);
                    const allInvoicesMap = new Map();
                    (pastInvoices || []).forEach(inv => allInvoicesMap.set(String(inv.id), inv));
                    if (saved && saved.id) {
                      allInvoicesMap.set(String(saved.id), saved);
                    } else if (newInvoice && newInvoice.id) {
                      allInvoicesMap.set(String(newInvoice.id), newInvoice);
                    }
                    const allInvoices = Array.from(allInvoicesMap.values()).filter(inv => inv.status !== 'Returned');

                    // Aggregate invoiced quantities per item code / id
                    const invoicedQtyMap = new Map();
                    allInvoices.forEach(inv => {
                      const invItems = inv.details?.items || inv.items || [];
                      invItems.forEach(item => {
                        if (!item.type || item.type === 'item') {
                          const code = (item.itemCode || item.item_code || item.id || '').toString().trim().toLowerCase();
                          const qty = Number(item.quantity || item.dispatchQty || 0);
                          if (code) {
                            invoicedQtyMap.set(code, (invoicedQtyMap.get(code) || 0) + qty);
                          }
                        }
                      });
                    });

                    const challanItems = targetChallan.items || targetChallan.details?.items || [];
                    let isFullyDispatched = true;
                    let hasItems = false;

                    challanItems.forEach(cItem => {
                      if (!cItem.type || cItem.type === 'item') {
                        hasItems = true;
                        const code = (cItem.itemCode || cItem.item_code || cItem.id || '').toString().trim().toLowerCase();
                        const challanQty = Number(cItem.quantity || 0);
                        const totalInvoiced = invoicedQtyMap.get(code) || 0;

                        if (totalInvoiced < challanQty) {
                          isFullyDispatched = false;
                        }
                      }
                    });

                    if (hasItems) {
                      await updateChallan(challanIdToUpdate, {
                        status: isFullyDispatched ? 'Completed' : 'In Progress'
                      });
                    }
                  }
                } catch (err) {
                  console.error("Failed to update challan status based on invoice", err);
                }
              }

              setShowFormModal(false);
              if (clearConversionContext) clearConversionContext();
              
              // Force refresh of the dataStore so inventory correctly reflects the updated invoice immediately
              useDataStore.getState().fetchAllInvoices(true);
              useDataStore.getState().fetchInventorySummary(true);

              toast.success(isEdit ? 'Billing Memo updated successfully' : 'Billing Memo saved successfully');
            } catch (err) {
              toast.error(isEdit ? 'Failed to update billing memo' : 'Failed to save billing memo');
            }
          }}
          initialData={selectedInvoice || conversionContext?.data}
          onCreateSalesReturn={onCreateSalesReturn}
        />
      )}

    </div>
  );
}
