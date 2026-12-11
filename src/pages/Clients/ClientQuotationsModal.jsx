import React, { useState, useEffect, useCallback } from 'react';
import {
  X,
  Search,
  Calendar,
  FileText,
  ExternalLink,
  ChevronLeft,
  ChevronRight,
  Phone,
  MapPin,
  Building,
  RefreshCw,
  Hash,
  IndianRupee,
  Clock
} from 'lucide-react';
import { fetchQuotationsByClient, getQuotationById } from '../../services/quotationService';
import toast from 'react-hot-toast';

export default function ClientQuotationsModal({ isOpen, onClose, client, onOpenQuotation }) {
  const [quotations, setQuotations] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [totalCount, setTotalCount] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize] = useState(10);
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [openingQuotId, setOpeningQuotId] = useState(null);

  // Debounce search
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery);
      setCurrentPage(1);
    }, 350);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const loadQuotations = useCallback(async () => {
    if (!client) return;
    setIsLoading(true);
    try {
      const { data, count } = await fetchQuotationsByClient({
        clientId: client.id,
        customerName: client.name,
        page: currentPage,
        limit: pageSize,
        searchQuery: debouncedSearch,
        fromDate: fromDate || null,
        toDate: toDate || null
      });

      let filteredData = data || [];
      if (statusFilter !== 'All') {
        filteredData = filteredData.filter(q => (q.status || '').toLowerCase() === statusFilter.toLowerCase());
      }

      setQuotations(filteredData);
      setTotalCount(count || 0);
    } catch (err) {
      console.error('Failed to load client quotations:', err);
      toast.error('Failed to load client quotations');
    } finally {
      setIsLoading(false);
    }
  }, [client, currentPage, pageSize, debouncedSearch, fromDate, toDate, statusFilter]);

  useEffect(() => {
    if (isOpen && client) {
      loadQuotations();
    }
  }, [isOpen, client, loadQuotations]);

  if (!isOpen || !client) return null;

  const totalPages = Math.ceil(totalCount / pageSize) || 1;

  const getStatusBadge = (status) => {
    const s = (status || 'Active').trim();
    switch (s) {
      case 'Active':
        return <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-sky-50 text-sky-700 border border-sky-200">Active</span>;
      case 'Accepted':
        return <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">Accepted</span>;
      case 'Confirmed':
        return <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200">Confirmed</span>;
      case 'In Progress':
        return <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-purple-50 text-purple-700 border border-purple-200">In Progress</span>;
      case 'Completed':
      case 'Final':
        return <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-teal-50 text-teal-700 border border-teal-200">Completed</span>;
      case 'Rejected':
        return <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200">Rejected</span>;
      case 'Challan Submitted':
        return <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">Challan Submitted</span>;
      default:
        return <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-200">{s}</span>;
    }
  };

  const handleOpenQuotation = async (quot) => {
    setOpeningQuotId(quot.id);
    try {
      const full = await getQuotationById(quot.id);
      if (full && onOpenQuotation) {
        onOpenQuotation(full);
      }
    } catch (err) {
      toast.error('Failed to load full quotation');
    } finally {
      setOpeningQuotId(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 md:p-6 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200">
        
        {/* Header */}
        <div className="p-5 border-b border-slate-100 bg-gradient-to-r from-sky-50/50 via-white to-slate-50 flex flex-col md:flex-row md:items-center justify-between gap-4 flex-shrink-0">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-xl bg-sky-600 text-white flex items-center justify-center font-bold text-lg shadow-md shadow-sky-500/20 flex-shrink-0">
              {(client.name || 'C').charAt(0).toUpperCase()}
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-lg font-bold text-slate-800 leading-tight">
                  {client.name}
                </h2>
                {client.company && (
                  <span className="text-xs bg-slate-100 text-slate-600 px-2 py-0.5 rounded-md font-medium border border-slate-200 flex items-center gap-1">
                    <Building size={11} /> {client.company}
                  </span>
                )}
                <span className="text-xs font-bold bg-sky-100 text-sky-800 px-2.5 py-0.5 rounded-full">
                  {totalCount} {totalCount === 1 ? 'Quotation' : 'Quotations'}
                </span>
              </div>
              <div className="flex items-center gap-4 text-xs text-slate-500 mt-1 flex-wrap">
                {client.mobile && client.mobile !== '-' && (
                  <span className="flex items-center gap-1 font-medium text-slate-600">
                    <Phone size={12} className="text-sky-600" /> {client.mobile}
                  </span>
                )}
                {client.cityState && client.cityState !== '-' && (
                  <span className="flex items-center gap-1 font-medium text-slate-600">
                    <MapPin size={12} className="text-sky-600" /> {client.cityState}
                  </span>
                )}
                {client.gstin && (
                  <span className="text-slate-400 font-mono text-[11px]">
                    GSTIN: {client.gstin}
                  </span>
                )}
              </div>
            </div>
          </div>

          <button
            onClick={onClose}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors self-end md:self-auto"
            title="Close"
          >
            <X size={20} />
          </button>
        </div>

        {/* Filter Toolbar */}
        <div className="p-4 border-b border-slate-100 bg-slate-50/50 flex flex-wrap gap-3 items-center justify-between flex-shrink-0">
          <div className="flex items-center gap-2 flex-1 min-w-[220px] max-w-sm">
            <div className="relative w-full">
              <Search className="absolute left-3 top-2.5 text-slate-400" size={15} />
              <input
                type="text"
                placeholder="Search by Quotation # or Name..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs md:text-sm focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 transition-all placeholder:text-slate-400"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600"
                >
                  <X size={14} />
                </button>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-xl px-2.5 py-1 text-xs text-slate-600 shadow-sm">
              <Calendar size={13} className="text-slate-400" />
              <input
                type="date"
                value={fromDate}
                onChange={(e) => {
                  setFromDate(e.target.value);
                  setCurrentPage(1);
                }}
                className="bg-transparent text-xs outline-none"
                title="From Date"
              />
              <span className="text-slate-300">to</span>
              <input
                type="date"
                value={toDate}
                onChange={(e) => {
                  setToDate(e.target.value);
                  setCurrentPage(1);
                }}
                className="bg-transparent text-xs outline-none"
                title="To Date"
              />
              {(fromDate || toDate) && (
                <button
                  onClick={() => {
                    setFromDate('');
                    setToDate('');
                  }}
                  className="text-slate-400 hover:text-slate-600 ml-1"
                  title="Clear dates"
                >
                  <X size={12} />
                </button>
              )}
            </div>

            <button
              onClick={loadQuotations}
              disabled={isLoading}
              className="p-1.5 bg-white border border-slate-200 text-slate-600 rounded-xl hover:bg-slate-50 transition shadow-sm"
              title="Refresh"
            >
              <RefreshCw size={14} className={isLoading ? 'animate-spin text-sky-600' : ''} />
            </button>
          </div>
        </div>

        {/* Status Filter Chips */}
        <div className="px-5 py-2.5 border-b border-slate-100 flex items-center gap-1.5 overflow-x-auto flex-shrink-0 bg-white">
          <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mr-1">Status:</span>
          {['All', 'Active', 'Accepted', 'Confirmed', 'In Progress', 'Completed', 'Rejected'].map(st => (
            <button
              key={st}
              onClick={() => {
                setStatusFilter(st);
                setCurrentPage(1);
              }}
              className={`px-3 py-1 rounded-lg text-xs font-semibold transition-all whitespace-nowrap ${
                statusFilter === st
                  ? 'bg-sky-600 text-white shadow-sm shadow-sky-500/20'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
              }`}
            >
              {st}
            </button>
          ))}
        </div>

        {/* Quotations Table */}
        <div className="flex-1 overflow-y-auto min-h-[260px] p-4">
          {isLoading ? (
            <div className="flex flex-col items-center justify-center h-52 text-slate-400 gap-2">
              <RefreshCw className="animate-spin text-sky-600" size={24} />
              <span className="text-xs font-semibold">Loading quotations...</span>
            </div>
          ) : quotations.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-52 text-slate-400 gap-2">
              <FileText size={36} className="text-slate-300" />
              <p className="text-sm font-semibold text-slate-600">No quotations found</p>
              <p className="text-xs text-slate-400">
                {searchQuery || fromDate || toDate || statusFilter !== 'All'
                  ? 'Try clearing the search or filters'
                  : 'This client does not have any quotations yet'}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-600 uppercase tracking-wider">
                    <th className="py-3 px-4">Quotation #</th>
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4">Quotation Name / Type</th>
                    <th className="py-3 px-4 text-right">Total Amount</th>
                    <th className="py-3 px-4 text-center">Status</th>
                    <th className="py-3 px-4 text-center">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {quotations.map((quot) => (
                    <tr
                      key={quot.id}
                      className="hover:bg-sky-50/40 transition-colors group cursor-pointer"
                      onClick={() => handleOpenQuotation(quot)}
                    >
                      <td className="py-3 px-4 font-bold text-sky-700 whitespace-nowrap">
                        <span className="flex items-center gap-1.5">
                          <Hash size={13} className="text-sky-500" />
                          {quot.quotationNo || `QUOT-${quot.id}`}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-600 whitespace-nowrap font-medium">
                        {quot.date || '-'}
                      </td>
                      <td className="py-3 px-4 text-slate-700 font-medium">
                        {quot.type_of_quotation || <span className="text-slate-400 italic">Standard</span>}
                      </td>
                      <td className="py-3 px-4 text-right font-black text-slate-800 whitespace-nowrap">
                        ₹{Number(quot.totalAmount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                      <td className="py-3 px-4 text-center whitespace-nowrap">
                        {getStatusBadge(quot.status)}
                      </td>
                      <td className="py-3 px-4 text-center whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                        <button
                          onClick={() => handleOpenQuotation(quot)}
                          disabled={openingQuotId === quot.id}
                          className="px-3 py-1 bg-white hover:bg-sky-50 text-sky-600 border border-sky-200 rounded-lg text-xs font-bold transition shadow-sm inline-flex items-center gap-1"
                        >
                          {openingQuotId === quot.id ? (
                            <RefreshCw size={11} className="animate-spin" />
                          ) : (
                            <ExternalLink size={11} />
                          )}
                          <span>Open</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Footer with Pagination */}
        <div className="p-4 border-t border-slate-100 bg-slate-50/50 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500 flex-shrink-0">
          <div>
            Showing <span className="font-bold text-slate-700">{quotations.length}</span> of <span className="font-bold text-slate-700">{totalCount}</span> quotations
          </div>

          {totalPages > 1 && (
            <div className="flex items-center gap-2">
              <button
                onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                disabled={currentPage === 1 || isLoading}
                className="p-1.5 border border-slate-200 rounded-lg hover:bg-white disabled:opacity-40 disabled:cursor-not-allowed transition"
                title="Previous Page"
              >
                <ChevronLeft size={16} />
              </button>
              <span className="text-xs font-semibold text-slate-700 px-2">
                Page {currentPage} of {totalPages}
              </span>
              <button
                onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
                disabled={currentPage === totalPages || isLoading}
                className="p-1.5 border border-slate-200 rounded-lg hover:bg-white disabled:opacity-40 disabled:cursor-not-allowed transition"
                title="Next Page"
              >
                <ChevronRight size={16} />
              </button>
            </div>
          )}
        </div>

      </div>
    </div>
  );
}
