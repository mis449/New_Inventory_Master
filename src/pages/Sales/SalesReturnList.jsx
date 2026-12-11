import React, { useState, useMemo, useEffect } from 'react';
import toast from 'react-hot-toast';
import { Search, Plus, RotateCcw, Filter, RefreshCw, Download, Edit, Eye, Trash2, FileText } from 'lucide-react';
import DataTable from '../../components/DataTable';
import { TabSwitcher } from '../../components/StandardButtons';
import SalesReturnFormModal from './SalesReturnFormModal';
import CreateSalesReturnModal from './CreateSalesReturnModal';
import { getSalesReturns, deleteSalesReturn, createSalesReturn, updateSalesReturn } from '../../services/SalesReturnService';
import useDataStore from '../../store/dataStore';
import { updateInvoice } from '../../services/InvoiceService';
import { exportToExcel, exportToPDF } from '../../utils/exportUtils';

export default function SalesReturnList({ conversionContext, clearConversionContext }) {
  const [SalesReturns, setSalesReturns] = useState([]);
  const [isLoading, setIsLoading] = useState(false);

  const [showMobileFilters, setShowMobileFilters] = useState(false);
  const [showFormModal, setShowFormModal] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [selectedSalesReturn, setSelectedSalesReturn] = useState(null);


  const [filters, setFilters] = useState({
    searchQuery: ''
  });

  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(50);

  // Fetch SalesReturns
  const fetchSalesReturnsData = async () => {
    setIsLoading(true);
    try {
      const data = await getSalesReturns();
      setSalesReturns(data || []);
    } catch (error) {
      toast.error('Failed to fetch Return Memos');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchSalesReturnsData();
  }, []);

  useEffect(() => {
    if (conversionContext && conversionContext.source === 'Invoice') {
      setShowCreateModal(true);
    }
  }, [conversionContext]);

  const handleView = (item) => {
    setSelectedSalesReturn(item);
    setShowFormModal(true);
  };

  const handleClearFilters = () => {
    setFilters({ searchQuery: '' });
    setCurrentPage(1);
    toast.success('Filters cleared');
  };

  const handleRefresh = () => {
    fetchSalesReturnsData();
    toast.success('Data refreshed');
  };

  const handleDelete = async (id) => {
    if (confirm('Are you sure you want to delete this Return Memo?')) {
      try {
        await deleteSalesReturn(id);
        setSalesReturns(prev => prev.filter(q => String(q.id) !== String(id)));
        useDataStore.getState().fetchInventorySummary(true).catch(err => console.warn(err));
        toast.success('Return Memo deleted successfully');
      } catch (error) {
        toast.error('Failed to delete Return Memo');
      }
    }
  };

  const getExportData = () => {
    return filteredSalesReturns.map(item => [
      item.SalesReturnNo || '-',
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
    exportToPDF(getExportData(), exportHeaders, 'Return Memos', 'sales_returns');
    toast.success('Exported to PDF successfully!');
  };

  const handleExportExcel = () => {
    exportToExcel(getExportData(), exportHeaders, 'sales_returns');
    toast.success('Exported to Excel successfully!');
  };

  const filteredSalesReturns = useMemo(() => {
    return SalesReturns.filter(q => {
      // Filter by search query
      if (filters.searchQuery) {
        const query = filters.searchQuery.toLowerCase();
        return (
          (q.SalesReturnNo || '').toLowerCase().includes(query) ||
          (q.customerName || '').toLowerCase().includes(query) ||
          (q.mobileNumber || '').toLowerCase().includes(query) ||
          (q.salesPerson || '').toLowerCase().includes(query)
        );
      }
      return true;
  }).sort((a, b) => {
    const timeA = new Date(a.createdAt || a.created_at || a.date || 0).getTime();
    const timeB = new Date(b.createdAt || b.created_at || b.date || 0).getTime();
    if (!isNaN(timeA) && !isNaN(timeB) && timeA !== timeB) {
      return timeB - timeA;
    }
    const numA = parseInt((a.SalesReturnNo || '').replace(/\D+/g, ''), 10) || 0;
    const numB = parseInt((b.SalesReturnNo || '').replace(/\D+/g, ''), 10) || 0;
    if (numA !== numB) {
      return numB - numA;
    }
    return String(b.id || '').localeCompare(String(a.id || ''));
  });
}, [SalesReturns, filters]);

const totalPages = Math.ceil(filteredSalesReturns.length / itemsPerPage) || 1;
const paginatedSalesReturns = filteredSalesReturns.slice(
  (currentPage - 1) * itemsPerPage,
  currentPage * itemsPerPage
);

const getStatusColor = (status) => {
  const colors = {
    'Active': 'bg-sky-100 text-sky-700',
    'Accepted': 'bg-emerald-100 text-emerald-700',
    'Rejected': 'bg-rose-100 text-rose-700',
    'In Progress': 'bg-amber-100 text-amber-700',
    'Completed': 'bg-indigo-100 text-indigo-700'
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
    <td className="px-4 py-3 text-center text-[15px] text-sky-700 font-black whitespace-nowrap">{item.SalesReturnNo || '-'}</td>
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
        {item.SalesReturnNo || '-'}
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
          {item.status || 'Draft'}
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
  <div className="p-0 sm:p-2 md:p-6 space-y-4 md:space-y-6 flex flex-col h-full min-h-0">

    {/* Single-Row Header Filters & Add Button */}
    <div className="shrink-0 bg-white rounded-2xl border border-slate-200/80 shadow-sm p-2.5 flex flex-col lg:flex-row lg:flex-nowrap justify-between items-stretch lg:items-center gap-2 w-full">
      <div className="flex flex-col lg:flex-row lg:flex-nowrap flex-1 w-full gap-2 items-stretch lg:items-center">

        <div className="flex items-center gap-2 flex-1 min-w-[180px]">
          <div className="flex-1 w-full relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
            <input
              type="text"
              placeholder="Search Return Memos..."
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
            onClick={() => setShowFormModal(true)}
            className="lg:hidden flex items-center justify-center bg-sky-600 text-white rounded-xl h-[36px] w-[36px] flex-shrink-0 shadow-sm active:scale-95"
            title="Add Return Memo"
          >
            <Plus size={16} />
          </button>
          <button
            onClick={handleClearFilters}
            className="lg:hidden flex items-center justify-center bg-slate-50 text-slate-500 border border-slate-200 rounded-xl h-[36px] w-[36px] flex-shrink-0 shadow-sm active:scale-95"
            title="Clear Filters"
          >
            <RotateCcw size={14} />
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
        onClick={() => { setSelectedSalesReturn(null); setShowFormModal(true); }}
        className="hidden lg:flex bg-sky-600 hover:bg-sky-700 text-white rounded-xl items-center justify-center gap-1.5 transition shadow-sm shadow-sky-600/20 h-[36px] px-3.5 flex-shrink-0 text-xs font-semibold whitespace-nowrap active:scale-95"
        title="Add SalesReturn"
      >
        <Plus size={15} /> Return Memo Form
      </button>
    </div>



    {/* Main DataTable */}
    <div className="flex-1 min-h-0 bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden flex flex-col">
      {isLoading ? (
        <div className="flex-1 flex items-center justify-center">
          <span className="text-slate-500">Loading Return Memos...</span>
        </div>
      ) : (
        <DataTable
          headers={tableHeaders}
          data={paginatedSalesReturns}
          renderRow={renderRow}
          renderCard={renderCard}
          minWidth="1000px"
          currentPage={currentPage}
          totalPages={totalPages}
          itemsPerPage={itemsPerPage}
          onPageChange={setCurrentPage}
          onItemsPerPageChange={(val) => { setItemsPerPage(val); setCurrentPage(1); }}
          totalResults={filteredSalesReturns.length}
          itemsPerPageOptions={[20, 50, 100]}
        />
      )}
    </div>

    {/* View/Edit Existing Return Memo Modal */}
    {showFormModal && (
      <SalesReturnFormModal
        isOpen={showFormModal}
        onClose={() => {
          setShowFormModal(false);
          setSelectedSalesReturn(null);
        }}
        onSave={async (data) => {
          try {
            let saved;
            if (selectedSalesReturn?.id) {
              saved = await updateSalesReturn(selectedSalesReturn.id, data);
              setSalesReturns(prev => prev.map(r => String(r.id) === String(saved.id) ? saved : r));
              toast.success('Return Memo updated successfully');
            } else {
              saved = await createSalesReturn(data);
              setSalesReturns(prev => [saved, ...prev]);
              toast.success('Return Memo created successfully');
            }
            setShowFormModal(false);
            setSelectedSalesReturn(null);
            useDataStore.getState().fetchInventorySummary(true).catch(e => console.warn(e));
            return;
          } catch (err) {
            console.error('Failed to save Return Memo:', err);
            toast.error(err.message || 'Failed to save Return Memo');
            return;
          }


        }}
        initialData={selectedSalesReturn}
      />
    )}

    {/* Create New Return Memo from Billing Memo Modal */}
    {showCreateModal && (
      <CreateSalesReturnModal
        isOpen={showCreateModal}
        onClose={() => {
          setShowCreateModal(false);
          if (clearConversionContext) clearConversionContext();
        }}
        onSave={async (data) => {
          try {
            const created = await createSalesReturn(data);
            setSalesReturns(prev => [created, ...prev]);
            useDataStore.getState().fetchInventorySummary(true).catch(e => console.warn(e));

            if (conversionContext?.source === 'Invoice' && conversionContext?.data?.id) {
              try {
                // Determine whether the return is full or partial
                const originalItems = conversionContext.data.items || conversionContext.data.details?.items || [];
                const returnedItems = data.items || data.details?.items || [];

                const totalOriginalQty = originalItems.reduce((sum, it) => sum + (Number(it.quantity || it.dispatchQty || 0) || 0), 0);
                const totalReturnedQty = returnedItems.reduce((sum, it) => sum + (Number(it.quantity || 0) || 0), 0);

                const newStatus = (totalReturnedQty >= totalOriginalQty && totalOriginalQty > 0)
                  ? 'Returned'
                  : 'Partially Returned';

                await updateInvoice(conversionContext.data.id, {
                  ...conversionContext.data,
                  status: newStatus
                });
              } catch (e) {
                console.error('Failed to update invoice status:', e);
              }
            }

            setShowCreateModal(false);
            if (clearConversionContext) clearConversionContext();
            toast.success('Return Memo created successfully');
          } catch (err) {
            toast.error('Failed to create Return Memo');
          }
        }}
        initialData={conversionContext?.data}
      />
    )}

  </div>
);
}
