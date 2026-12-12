import React, { useState, useMemo, useEffect } from 'react';
import toast from 'react-hot-toast';
import { Search, Plus, RotateCcw, Filter, RefreshCw, Download, Eye, Trash2, FileText, ChevronLeft, ChevronRight } from 'lucide-react';
import DataTable from '../../components/DataTable';
import PurchaseReturnFormModal from './PurchaseReturnFormModal';
import { getPurchaseReturns, deletePurchaseReturn } from '../../services/PurchaseReturnService';
import { exportToExcel, exportToPDF } from '../../utils/exportUtils';

export default function PurchaseReturnList({ conversionContext, clearConversionContext }) {
  const [purchaseReturns, setPurchaseReturns] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  
  const [showMobileFilters, setShowMobileFilters] = useState(false);
  const [showFormModal, setShowFormModal] = useState(false);
  const [selectedPurchaseReturn, setSelectedPurchaseReturn] = useState(null);
  const [activeTab, setActiveTab] = useState('All');
  
  const [filters, setFilters] = useState({
    searchQuery: ''
  });

  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(50);

  const fetchPurchaseReturnsData = async () => {
    setIsLoading(true);
    try {
      const data = await getPurchaseReturns();
      setPurchaseReturns(data || []);
    } catch (error) {
      toast.error('Failed to fetch purchase returns');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchPurchaseReturnsData();
  }, []);

  useEffect(() => {
    if (conversionContext && conversionContext.source === 'Purchase') {
      setShowFormModal(true);
    }
  }, [conversionContext]);
  const handleView = (item) => {
    setSelectedPurchaseReturn(item);
    setShowFormModal(true);
  };


  const handleClearFilters = () => {
    setFilters({ searchQuery: '' });
    setCurrentPage(1);
    toast.success('Filters cleared');
  };

  const handleRefresh = () => {
    fetchPurchaseReturnsData();
    toast.success('Data refreshed');
  };

  const handleDelete = async (id) => {
    if (confirm('Are you sure you want to delete this purchase return?')) {
      try {
        await deletePurchaseReturn(id);
        setPurchaseReturns(prev => prev.filter(p => String(p.id) !== String(id)));
        toast.success('Purchase Return deleted successfully');
      } catch (error) {
        toast.error('Failed to delete purchase return');
      }
    }
  };

  const getExportData = () => {
    return filteredReturns.map(item => [
      item.returnNo || '-',
      item.date || '-',
      item.vendor || '-',
      item.mobile || '-',
      item.state || '-',
      `Rs. ${Number(item.amount || 0).toLocaleString('en-IN')}`,
      item.status || 'Draft'
    ]);
  };

  const exportHeaders = ["Return No", "Date", "Vendor", "Mobile", "State", "Amount", "Status"];

  const handleExportPdf = () => {
    exportToPDF(getExportData(), exportHeaders, 'Purchase Returns', 'purchase_returns');
    toast.success('Exported to PDF successfully!');
  };

  const handleExportExcel = () => {
    exportToExcel(getExportData(), exportHeaders, 'purchase_returns');
    toast.success('Exported to Excel successfully!');
  };

  const filteredReturns = useMemo(() => {
    return purchaseReturns.filter(p => {
      if (activeTab !== 'All' && p.status !== activeTab) return false;
      if (filters.searchQuery) {
        const query = filters.searchQuery.toLowerCase();
        return (
          (p.returnNo || '').toLowerCase().includes(query) ||
          (p.vendor || '').toLowerCase().includes(query)
        );
      }
      return true;
    }).sort((a, b) => {
      const timeA = new Date(a.createdAt || a.created_at || a.docDate || a.date || 0).getTime();
      const timeB = new Date(b.createdAt || b.created_at || b.docDate || b.date || 0).getTime();
      return timeB - timeA;
    });
  }, [purchaseReturns, filters, activeTab]);

  const totalPages = Math.ceil(filteredReturns.length / itemsPerPage) || 1;
  const paginatedReturns = filteredReturns.slice(
    (currentPage - 1) * itemsPerPage,
    currentPage * itemsPerPage
  );

  const getStatusColor = (status) => {
    const colors = {
      'Active': 'bg-sky-100 text-sky-700',
      'Completed': 'bg-emerald-100 text-emerald-700',
      'Draft': 'bg-slate-100 text-slate-700'
    };
    return colors[status] || 'bg-slate-100 text-slate-700';
  };

  const tableHeaders = [
    "Return No", "Date", "Vendor", "Mobile", "State", "Amount", "Status", "Action"
  ];

  const renderRow = (item, idx) => (
    <tr 
      key={item.id || idx} 
      onClick={() => handleView(item)}
      className="hover:bg-rose-50/50 transition-colors border-b border-slate-100 cursor-pointer"
    >
      <td className="px-4 py-3 text-left whitespace-nowrap">
        <span className="inline-block px-2.5 py-0.5 rounded-lg bg-rose-50 text-rose-700 border border-rose-200/80 font-mono text-xs font-bold tracking-wide">
          {item.returnNo || item.return_no || item.docNo || '-'}
        </span>
      </td>
      <td className="px-4 py-3 text-left text-[14px] text-slate-700 font-bold whitespace-nowrap">
        {item.date || item.docDate || '-'}
      </td>
      <td className="px-6 py-4 text-left text-[15px] font-black text-slate-900 whitespace-nowrap min-w-[250px]">
        {item.vendor || item.vendorName || item.details?.basicInfo?.vendor || '-'}
      </td>
      <td className="px-4 py-3 text-left text-[14px] font-bold text-slate-800 whitespace-nowrap">
        {item.mobile || item.details?.basicInfo?.mobile || '-'}
      </td>
      <td className="px-4 py-3 text-left text-[14px] font-bold text-slate-800 whitespace-nowrap">
        {item.state || item.details?.basicInfo?.state || '-'}
      </td>
      <td className="px-4 py-3 text-left text-[16px] text-emerald-700 font-black whitespace-nowrap">
        ₹{Number(item.amount || item.totalAmount || item.details?.summary?.totalAmount || 0).toLocaleString('en-IN')}
      </td>
      <td className="px-4 py-3 text-center whitespace-nowrap text-sm">
        <span className={`px-3 py-1 rounded text-[11px] uppercase font-black tracking-wider shadow-sm ${getStatusColor(item.status)}`}>
          {item.status || 'Draft'}
        </span>
      </td>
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
      className="bg-white rounded-xl border border-slate-100 shadow-sm p-4 space-y-3 transition-all hover:shadow-md hover:border-rose-100 cursor-pointer"
    >
      <div className="flex justify-between items-center pb-2 border-b border-slate-50">
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold text-slate-900 uppercase truncate max-w-[150px]">{item.vendor || '-'}</span>
        </div>
        <span className="bg-rose-50 text-rose-700 border border-rose-100 px-2 py-0.5 rounded text-[8px] font-black uppercase">
          {item.returnNo || '-'}
        </span>
      </div>
      <div className="grid grid-cols-2 gap-2 text-[11px] bg-slate-50 rounded-lg p-2 border border-slate-100/50">
        <div>
          <span className="text-slate-400 block uppercase text-[8px] tracking-tight">Date</span>
          <span className="text-slate-700 font-medium">{item.date || '-'}</span>
        </div>
        <div>
          <span className="text-slate-400 block uppercase text-[8px] tracking-tight">Mobile</span>
          <span className="text-slate-700 font-medium">{item.mobile || '-'}</span>
        </div>
        <div>
          <span className="text-slate-400 block uppercase text-[8px] tracking-tight">State</span>
          <span className="text-slate-700 font-medium">{item.state || '-'}</span>
        </div>
        <div>
          <span className="text-slate-400 block uppercase text-[8px] tracking-tight">Amount</span>
          <span className="text-emerald-600 font-bold">₹{Number(item.amount || 0).toLocaleString('en-IN')}</span>
        </div>
        <div className="col-span-2">
          <span className="text-slate-400 block uppercase text-[8px] tracking-tight">Status</span>
          <span className={`px-1.5 py-0.5 rounded text-[8px] uppercase font-bold inline-block ${getStatusColor(item.status)}`}>
            {item.status || 'Draft'}
          </span>
        </div>
      </div>
      <div className="flex justify-end gap-2 pt-2 border-t border-slate-50 mt-2">
        <button 
          onClick={(e) => {
            e.stopPropagation();
            handleDelete(item.id);
          }} 
          className="p-1.5 bg-red-50 text-red-600 hover:bg-red-500 hover:text-white rounded transition shadow-sm" 
          title="Delete"
        >
          <Trash2 size={14} />
        </button>
      </div>
    </div>
  );

  return (
    <div className="space-y-3 flex flex-col h-full min-h-0">
      <div className="shrink-0 bg-white rounded-2xl border border-slate-200/80 shadow-sm p-2.5 flex flex-col lg:flex-row lg:flex-nowrap justify-between items-stretch lg:items-center gap-2 w-full">
        <div className="flex flex-col lg:flex-row lg:flex-nowrap flex-1 w-full gap-2 items-stretch lg:items-center">
          <div className="flex items-center gap-2 flex-1 min-w-[160px]">
            <div className="flex-1 w-full relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
              <input
                type="text"
                placeholder="Search returns..."
                value={filters.searchQuery}
                onChange={(e) => setFilters({ ...filters, searchQuery: e.target.value })}
                className="w-full bg-slate-50/70 border border-slate-200 rounded-xl pl-9 pr-3 py-1.5 focus:bg-white focus:outline-none focus:ring-4 focus:ring-rose-500/10 focus:border-rose-500 text-xs sm:text-sm h-[36px] transition-all outline-none"
              />
            </div>
            <button onClick={() => setShowMobileFilters(!showMobileFilters)} className="lg:hidden flex items-center justify-center rounded-xl shadow-sm h-[36px] w-[36px] flex-shrink-0 transition-all bg-white border border-slate-200">
              <Filter size={15} />
            </button>
            <button onClick={() => { clearConversionContext?.(); setShowFormModal(true); }} className="lg:hidden flex items-center justify-center bg-rose-600 text-white rounded-xl h-[36px] w-[36px] flex-shrink-0 shadow-sm">
              <Plus size={16} />
            </button>
          </div>
          <div className="flex flex-wrap lg:flex-nowrap gap-1.5 items-center justify-end">
            <select
              value={activeTab}
              onChange={(e) => setActiveTab(e.target.value)}
              className="bg-slate-50/70 border border-slate-200 text-slate-700 rounded-xl px-2.5 h-[36px] text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-rose-500/15 cursor-pointer"
            >
              <option value="All">All ({purchaseReturns.length})</option>
            </select>
            <button onClick={handleRefresh} className="flex items-center justify-center gap-1.5 bg-white text-slate-600 hover:bg-slate-50 border border-slate-200 rounded-xl px-3 h-[36px] transition-colors shadow-sm text-xs font-semibold whitespace-nowrap flex-shrink-0">
              <RefreshCw size={14} /> <span>Refresh</span>
            </button>

            {/* Custom Pagination */}
            <div className="hidden md:flex items-center gap-1.5 bg-slate-50 border border-slate-200 px-2 rounded-xl shadow-sm h-[36px] flex-shrink-0">
              <select
                value={itemsPerPage}
                onChange={(e) => { setItemsPerPage(Number(e.target.value)); setCurrentPage(1); }}
                className="px-1.5 py-0.5 bg-white border border-slate-200 rounded-lg text-xs font-semibold outline-none focus:ring-1 focus:ring-rose-500"
              >
                {[20, 50, 100].map(val => (
                  <option key={val} value={val}>{val}</option>
                ))}
              </select>
              <span className="text-[11px] text-slate-500 font-medium px-1 whitespace-nowrap hidden xl:inline">
                {filteredReturns.length > 0 ? ((currentPage - 1) * itemsPerPage) + 1 : 0}-{Math.min(currentPage * itemsPerPage, filteredReturns.length)} of {filteredReturns.length}
              </span>
              <button
                onClick={() => setCurrentPage(c => c - 1)}
                disabled={currentPage === 1}
                className="p-1 bg-white border border-slate-200 rounded-lg disabled:opacity-40 hover:bg-slate-100 text-rose-600"
              >
                <ChevronLeft size={13} />
              </button>
              <span className="text-[11px] font-bold text-slate-600 px-1 whitespace-nowrap">{currentPage} / {totalPages || 1}</span>
              <button
                onClick={() => setCurrentPage(c => c + 1)}
                disabled={currentPage === totalPages || totalPages === 0}
                className="p-1 bg-white border border-slate-200 rounded-lg disabled:opacity-40 hover:bg-slate-100 text-rose-600"
              >
                <ChevronRight size={13} />
              </button>
            </div>

            <button onClick={handleExportPdf} className="flex items-center justify-center gap-1.5 bg-rose-50 text-rose-700 border border-rose-200/80 hover:bg-rose-100 rounded-xl px-3 h-[36px] transition-colors shadow-sm text-xs font-semibold whitespace-nowrap flex-shrink-0">
              <FileText size={14} /> <span>PDF</span>
            </button>
            <button onClick={handleExportExcel} className="flex items-center justify-center gap-1.5 bg-emerald-50 text-emerald-700 border border-emerald-200/80 hover:bg-emerald-100 rounded-xl px-3 h-[36px] transition-colors shadow-sm text-xs font-semibold whitespace-nowrap flex-shrink-0">
              <Download size={14} /> <span>Excel</span>
            </button>
          </div>
        </div>
        
        <button
          onClick={() => { clearConversionContext?.(); setShowFormModal(true); }}
          className="hidden lg:flex bg-rose-600 hover:bg-rose-700 text-white rounded-xl items-center justify-center gap-1.5 transition shadow-sm h-[36px] px-3.5 flex-shrink-0 text-xs font-semibold whitespace-nowrap active:scale-95"
        >
          <Plus size={15} /> New
        </button>
      </div>

      <div className="flex-1 min-h-0 bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden flex flex-col">
        {isLoading ? (
          <div className="flex-1 flex items-center justify-center">
            <span className="text-slate-500">Loading returns...</span>
          </div>
        ) : (
          <DataTable
            headers={tableHeaders}
            data={paginatedReturns}
            renderRow={renderRow}
            renderCard={renderCard}
            minWidth="1000px"
            currentPage={currentPage}
            totalPages={totalPages}
            itemsPerPage={itemsPerPage}
            onPageChange={setCurrentPage}
            onItemsPerPageChange={(val) => { setItemsPerPage(val); setCurrentPage(1); }}
            totalResults={filteredReturns.length}
            itemsPerPageOptions={[20, 50, 100]}
            hidePagination={true}
          />
        )}
      </div>

      {showFormModal && (
        <PurchaseReturnFormModal
          isOpen={showFormModal}
          onClose={() => { 
            setShowFormModal(false); 
            setSelectedPurchaseReturn(null);
            clearConversionContext?.(); 
          }}
          initialData={selectedPurchaseReturn || conversionContext?.data || null}
          isConversion={!!conversionContext}
          onSave={(newReturn) => {
            if (selectedPurchaseReturn) {
              setPurchaseReturns(prev => prev.map(p => p.id === selectedPurchaseReturn.id ? { ...newReturn, id: selectedPurchaseReturn.id } : p));
              toast.success('Purchase Return updated');
            } else {
              setPurchaseReturns(prev => [...prev, newReturn]);
              toast.success('Purchase Return saved');
            }
            setShowFormModal(false);
            setSelectedPurchaseReturn(null);
            clearConversionContext?.();
          }}
        />
      )}
    </div>
  );
}
