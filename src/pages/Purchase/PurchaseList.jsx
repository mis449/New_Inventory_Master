import React, { useState, useMemo, useEffect } from 'react';
import toast from 'react-hot-toast';
import { Search, Plus, RotateCcw, Filter, RefreshCw, Download, Eye, Trash2, ArrowLeftRight, FileText, ChevronLeft, ChevronRight, Calendar } from 'lucide-react';
import DataTable from '../../components/DataTable';
import PurchaseFormModal from './PurchaseFormModal';
import { getPurchases, deletePurchase } from '../../services/PurchaseService';
import { exportToExcel, exportToPDF } from '../../utils/exportUtils';

export default function PurchaseList({ conversionContext, clearConversionContext, onCreatePurchaseReturn }) {
  const [purchases, setPurchases] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  
  const [showMobileFilters, setShowMobileFilters] = useState(false);
  const [showFormModal, setShowFormModal] = useState(false);
  const [selectedPurchase, setSelectedPurchase] = useState(null);
  const [activeTab, setActiveTab] = useState('All');
  
  
  const [filters, setFilters] = useState({
    searchQuery: ''
  });

  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(50);

  const fetchPurchasesData = async () => {
    setIsLoading(true);
    try {
      const data = await getPurchases();
      setPurchases((data || []).filter(Boolean));
    } catch (error) {
      toast.error('Failed to fetch purchases');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchPurchasesData();
  }, []);

  useEffect(() => {
    if (conversionContext && conversionContext.source === 'Purchase Order') {
      setShowFormModal(true);
    }
  }, [conversionContext]);

  const handleClearFilters = () => {
    setFilters({ searchQuery: '' });
    setCurrentPage(1);
    toast.success('Filters cleared');
  };

  const handleRefresh = () => {
    fetchPurchasesData();
    toast.success('Data refreshed');
  };

  const handleDelete = async (id) => {
    if (confirm('Are you sure you want to delete this purchase?')) {
      try {
        await deletePurchase(id);
        setPurchases(prev => prev.filter(p => String(p.id) !== String(id)));
        toast.success('Purchase deleted successfully');
      } catch (error) {
        toast.error('Failed to delete purchase');
      }
    }
  };

  const getExportData = () => {
    return filteredPurchases.map(item => [
      item.docNo || '-',
      item.docDate || '-',
      item.vendor || '-',
      item.state || '-',
      item.mobile || '-',
      item.billNo || '-',
      item.billDate || '-',
      `Rs. ${Number(item.amount || 0).toLocaleString('en-IN')}`,
      item.acPostStatus || '0.00'
    ]);
  };

  const exportHeaders = ["Doc #", "Doc Date", "Vendor", "State", "Mobile", "Bill #", "Bill Date", "Amount", "A/c Post"];

  const handleExportPdf = () => {
    exportToPDF(getExportData(), exportHeaders, 'Purchases', 'purchases');
    toast.success('Exported to PDF successfully!');
  };

  const handleExportExcel = () => {
    exportToExcel(getExportData(), exportHeaders, 'purchases');
    toast.success('Exported to Excel successfully!');
  };

  const handleView = (item) => {
    setSelectedPurchase(item);
    setShowFormModal(true);
  };

  const filteredPurchases = useMemo(() => {
    return purchases.filter(p => {
      if (!p) return false;
      if (activeTab !== 'All' && p.status !== activeTab) return false;
      if (filters.searchQuery) {
        const query = filters.searchQuery.toLowerCase();
        return (
          (p.docNo || '').toLowerCase().includes(query) ||
          (p.vendor || '').toLowerCase().includes(query) ||
          (p.billNo || '').toLowerCase().includes(query)
        );
      }
      return true;
    }).sort((a, b) => {
      const timeA = new Date(a.createdAt || a.created_at || a.docDate || a.date || 0).getTime();
      const timeB = new Date(b.createdAt || b.created_at || b.docDate || b.date || 0).getTime();
      return timeB - timeA;
    });
  }, [purchases, filters, activeTab]);

  const totalPages = Math.ceil(filteredPurchases.length / itemsPerPage) || 1;
  const paginatedPurchases = filteredPurchases.slice(
    (currentPage - 1) * itemsPerPage,
    currentPage * itemsPerPage
  );

  const tableHeaders = [
    "Doc #", "Doc Date", "Vendor", "State", 
    "Mobile", "Bill #", "Bill Date", "Amount", "A/c Post", "Action"
  ];

  const renderRow = (item, idx) => (
    <tr 
      key={item.id || idx} 
      onClick={() => handleView(item)}
      className="hover:bg-teal-50/50 transition-colors border-b border-slate-100 cursor-pointer"
    >
      <td className="px-4 py-3 text-left whitespace-nowrap">
        <span className="inline-block px-2.5 py-0.5 rounded-lg bg-teal-50 text-teal-700 border border-teal-200/80 font-mono text-xs font-bold tracking-wide">
          {item.docNo || '-'}
        </span>
      </td>
      <td className="px-4 py-3 text-center whitespace-nowrap">
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white border border-slate-200/80 text-xs font-bold text-slate-700 shadow-2xs">
          <Calendar size={13} className="text-sky-600" />
          <span>{item.docDate ? (/^\d{4}-\d{2}-\d{2}$/.test(item.docDate) ? item.docDate.split('-').reverse().join('-') : item.docDate) : '-'}</span>
        </span>
      </td>
      <td className="px-6 py-4 text-center text-[15px] font-black text-slate-900 whitespace-nowrap min-w-[250px]">{item.vendor || '-'}</td>
      <td className="px-4 py-3 text-center text-[14px] font-bold text-slate-800 whitespace-nowrap">{item.state || '-'}</td>
      <td className="px-4 py-3 text-center text-[14px] font-bold text-slate-800 whitespace-nowrap">{item.mobile || '-'}</td>
      <td className="px-4 py-3 text-center text-[14px] font-bold text-slate-800 whitespace-nowrap">{item.billNo || '-'}</td>
      <td className="px-4 py-3 text-center text-[14px] font-bold text-slate-800 whitespace-nowrap">
        {item.billDate ? (/^\d{4}-\d{2}-\d{2}$/.test(item.billDate) ? item.billDate.split('-').reverse().join('-') : item.billDate) : '-'}
      </td>
      <td className="px-4 py-3 text-center text-[16px] text-emerald-700 font-black whitespace-nowrap">₹{Number(item.amount || 0).toLocaleString('en-IN')}</td>
      <td className="px-4 py-3 text-center text-[14px] font-bold text-slate-800 whitespace-nowrap">{item.acPostStatus || '0.00'}</td>
      <td className="px-4 py-3 text-center text-xs whitespace-nowrap flex items-center justify-center gap-2">
        <button 
          onClick={(e) => {
            e.stopPropagation();
            onCreatePurchaseReturn?.(item);
          }} 
          className="p-1 bg-amber-50 text-amber-600 hover:bg-amber-500 hover:text-white rounded transition shadow-sm" 
          title="Return"
        >
          <ArrowLeftRight size={14} />
        </button>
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
      className="bg-white rounded-xl border border-slate-100 shadow-sm p-4 space-y-3 transition-all hover:shadow-md hover:border-teal-100 cursor-pointer"
    >
      <div className="flex justify-between items-center pb-2 border-b border-slate-50">
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold text-slate-900 uppercase truncate max-w-[150px]">{item.vendor || '-'}</span>
        </div>
        <span className="bg-teal-50 text-teal-700 border border-teal-100 px-2 py-0.5 rounded text-[8px] font-black uppercase">
          {item.docNo || '-'}
        </span>
      </div>
      <div className="grid grid-cols-2 gap-2 text-[11px] bg-slate-50 rounded-lg p-2 border border-slate-100/50">
        <div>
          <span className="text-slate-400 block uppercase text-[8px] tracking-tight">Date</span>
          <span className="text-slate-700 font-medium">{item.docDate || '-'}</span>
        </div>
        <div>
          <span className="text-slate-400 block uppercase text-[8px] tracking-tight">State</span>
          <span className="text-slate-700 font-medium">{item.state || '-'}</span>
        </div>
        <div>
          <span className="text-slate-400 block uppercase text-[8px] tracking-tight">Mobile</span>
          <span className="text-slate-700 font-medium">{item.mobile || '-'}</span>
        </div>
        <div>
          <span className="text-slate-400 block uppercase text-[8px] tracking-tight">Bill #</span>
          <span className="text-slate-700 font-medium">{item.billNo || '-'}</span>
        </div>
        <div>
          <span className="text-slate-400 block uppercase text-[8px] tracking-tight">Bill Date</span>
          <span className="text-slate-700 font-medium">{item.billDate || '-'}</span>
        </div>
        <div>
          <span className="text-slate-400 block uppercase text-[8px] tracking-tight">Amount</span>
          <span className="text-emerald-600 font-bold">₹{Number(item.amount || 0).toLocaleString('en-IN')}</span>
        </div>
      </div>
      <div className="flex justify-end gap-2 pt-2 border-t border-slate-50 mt-2">
        <button 
          onClick={(e) => {
            e.stopPropagation();
            onCreatePurchaseReturn?.(item);
          }} 
          className="p-1.5 bg-amber-50 text-amber-600 hover:bg-amber-500 hover:text-white rounded transition shadow-sm" 
          title="Return"
        >
          <ArrowLeftRight size={14} />
        </button>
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
                placeholder="Search purchases..."
                value={filters.searchQuery}
                onChange={(e) => setFilters({ ...filters, searchQuery: e.target.value })}
                className="w-full bg-slate-50/70 border border-slate-200 rounded-xl pl-9 pr-3 py-1.5 focus:bg-white focus:outline-none focus:ring-4 focus:ring-teal-500/10 focus:border-teal-500 text-xs sm:text-sm h-[36px] transition-all outline-none"
              />
            </div>
            <button onClick={() => setShowMobileFilters(!showMobileFilters)} className="lg:hidden flex items-center justify-center rounded-xl shadow-sm h-[36px] w-[36px] flex-shrink-0 transition-all bg-white border border-slate-200">
              <Filter size={15} />
            </button>
            <button onClick={() => { setSelectedPurchase(null); setShowFormModal(true); }} className="lg:hidden flex items-center justify-center bg-teal-600 text-white rounded-xl h-[36px] w-[36px] flex-shrink-0 shadow-sm">
              <Plus size={16} />
            </button>
          </div>
          <div className="flex flex-wrap lg:flex-nowrap gap-1.5 items-center justify-end">
            <select
              value={activeTab}
              onChange={(e) => setActiveTab(e.target.value)}
              className="bg-slate-50/70 border border-slate-200 text-slate-700 rounded-xl px-2.5 h-[36px] text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-teal-500/15 cursor-pointer"
            >
              <option value="All">All ({purchases.length})</option>
            </select>
            <button onClick={handleRefresh} className="flex items-center justify-center gap-1.5 bg-white text-slate-600 hover:bg-slate-50 border border-slate-200 rounded-xl px-3 h-[36px] transition-colors shadow-sm text-xs font-semibold whitespace-nowrap flex-shrink-0">
              <RefreshCw size={14} /> <span>Refresh</span>
            </button>

            {/* Custom Pagination */}
            <div className="hidden md:flex items-center gap-1.5 bg-slate-50 border border-slate-200 px-2 rounded-xl shadow-sm h-[36px] flex-shrink-0">
              <select
                value={itemsPerPage}
                onChange={(e) => { setItemsPerPage(Number(e.target.value)); setCurrentPage(1); }}
                className="px-1.5 py-0.5 bg-white border border-slate-200 rounded-lg text-xs font-semibold outline-none focus:ring-1 focus:ring-teal-500"
              >
                {[20, 50, 100].map(val => (
                  <option key={val} value={val}>{val}</option>
                ))}
              </select>
              <span className="text-[11px] text-slate-500 font-medium px-1 whitespace-nowrap hidden xl:inline">
                {filteredPurchases.length > 0 ? ((currentPage - 1) * itemsPerPage) + 1 : 0}-{Math.min(currentPage * itemsPerPage, filteredPurchases.length)} of {filteredPurchases.length}
              </span>
              <button
                onClick={() => setCurrentPage(c => c - 1)}
                disabled={currentPage === 1}
                className="p-1 bg-white border border-slate-200 rounded-lg disabled:opacity-40 hover:bg-slate-100 text-teal-600"
              >
                <ChevronLeft size={13} />
              </button>
              <span className="text-[11px] font-bold text-slate-600 px-1 whitespace-nowrap">{currentPage} / {totalPages || 1}</span>
              <button
                onClick={() => setCurrentPage(c => c + 1)}
                disabled={currentPage === totalPages || totalPages === 0}
                className="p-1 bg-white border border-slate-200 rounded-lg disabled:opacity-40 hover:bg-slate-100 text-teal-600"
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
          onClick={() => { setSelectedPurchase(null); setShowFormModal(true); }}
          className="hidden lg:flex bg-teal-600 hover:bg-teal-700 text-white rounded-xl items-center justify-center gap-1.5 transition shadow-sm h-[36px] px-3.5 flex-shrink-0 text-xs font-semibold whitespace-nowrap active:scale-95"
        >
          <Plus size={15} /> New
        </button>
      </div>

      <div className="flex-1 min-h-0 bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden flex flex-col">
        {isLoading ? (
          <div className="flex-1 w-full p-6">
            <div className="space-y-4 w-full">
              {[...Array(6)].map((_, i) => (
                <div key={i} className="flex gap-4">
                  <div className="h-10 bg-slate-100 rounded-lg w-1/6 animate-pulse"></div>
                  <div className="h-10 bg-slate-100 rounded-lg w-1/6 animate-pulse"></div>
                  <div className="h-10 bg-slate-100 rounded-lg w-2/6 animate-pulse"></div>
                  <div className="h-10 bg-slate-100 rounded-lg w-1/6 animate-pulse"></div>
                  <div className="h-10 bg-slate-100 rounded-lg w-1/6 animate-pulse"></div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <DataTable
            headers={tableHeaders}
            data={paginatedPurchases}
            renderRow={renderRow}
            renderCard={renderCard}
            minWidth="1000px"
            currentPage={currentPage}
            totalPages={totalPages}
            itemsPerPage={itemsPerPage}
            onPageChange={setCurrentPage}
            onItemsPerPageChange={(val) => { setItemsPerPage(val); setCurrentPage(1); }}
            totalResults={filteredPurchases.length}
            itemsPerPageOptions={[20, 50, 100]}
            hidePagination={true}
          />
        )}
      </div>

      {showFormModal && (
        <PurchaseFormModal
          isOpen={showFormModal}
          initialData={selectedPurchase || conversionContext?.data || null}
          isConversion={!!conversionContext}
          onClose={() => {
            setShowFormModal(false);
            setSelectedPurchase(null);
            clearConversionContext?.();
          }}
          onSave={(newPurchase) => {
            if (selectedPurchase) {
              setPurchases(prev => prev.map(p => p.id === selectedPurchase.id ? { ...newPurchase, id: selectedPurchase.id } : p));
              toast.success('Purchase updated successfully');
            } else {
              setPurchases(prev => [newPurchase, ...prev]);
              toast.success('Purchase saved successfully');
            }
            setShowFormModal(false);
            setSelectedPurchase(null);
            clearConversionContext?.();
          }}
        />
      )}
    </div>
  );
}
