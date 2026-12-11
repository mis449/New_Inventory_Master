import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  ArrowLeft,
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
  X,
  Truck,
  Receipt,
  CreditCard
} from 'lucide-react';
import { fetchQuotationsByClient } from '../../services/quotationService';
import { fetchPaymentProgressMap } from '../../services/paymentService';
import { fetchStandaloneInvoicesByClient } from '../../services/InvoiceService';
import { fetchClientRecordCounts } from '../../services/customerService';
import QuotationTrackView from './QuotationTrackView';
import toast from 'react-hot-toast';

export default function ClientQuotationsView({ client, onBack }) {
  const navigate = useNavigate();
  const location = useLocation();

  // Mode: 'quotations' | 'invoices'
  const [viewMode, setViewMode] = useState(
    location.state?.initialTab === 'invoices' || location.state?.initialTab === 'challans'
      ? 'invoices'
      : 'quotations'
  );

  // --- Quotations State ---
  const [quotations, setQuotations] = useState([]);
  const [paymentProgressMap, setPaymentProgressMap] = useState({});
  const [isLoading, setIsLoading] = useState(false);
  const [totalCount, setTotalCount] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [openingQuotId, setOpeningQuotId] = useState(null);

  // --- Individual Invoices State ---
  const [invoices, setInvoices] = useState([]);
  const [invoiceLoading, setInvoiceLoading] = useState(false);
  const [invoiceCount, setInvoiceCount] = useState(0);
  const [invoicePage, setInvoicePage] = useState(1);
  const [invoicePageSize, setInvoicePageSize] = useState(50);
  const [invoiceSearch, setInvoiceSearch] = useState('');
  const [debouncedInvoiceSearch, setDebouncedInvoiceSearch] = useState('');
  const [invoiceFromDate, setInvoiceFromDate] = useState('');
  const [invoiceToDate, setInvoiceToDate] = useState('');
  const [openingInvoiceNo, setOpeningInvoiceNo] = useState(null);

  // Overview counts for top toggle tabs (fetched at once on client select)
  const [overviewCounts, setOverviewCounts] = useState({
    quotationsCount: 0,
    invoicesCount: 0
  });

  const loadOverviewCounts = useCallback(async () => {
    if (!client?.id && !client?.name) return;
    try {
      const counts = await fetchClientRecordCounts({
        clientId: client.id,
        clientName: client.name
      });
      if (counts) {
        setOverviewCounts(counts);
        setTotalCount((prev) => (prev === 0 ? counts.quotationsCount : prev));
        setInvoiceCount((prev) => (prev === 0 ? (counts.invoicesCount || counts.challansCount) : prev));
      }
    } catch (err) {
      console.error('Failed to load overview counts:', err);
    }
  }, [client]);

  useEffect(() => {
    loadOverviewCounts();
  }, [loadOverviewCounts]);

  // Records Modals
  const [trackingContext, setTrackingContext] = useState(
    location.state?.initialTrackingContext || null
  );

  useEffect(() => {
    if (location.state?.initialTrackingContext) {
      setTrackingContext(location.state.initialTrackingContext);
    }
    if (location.state?.initialTab === 'invoices' || location.state?.initialTab === 'challans') {
      setViewMode('invoices');
    }
  }, [location.state]);

  const handleCloseTracking = () => {
    setTrackingContext(null);
    if (location.state?.initialTrackingContext) {
      try {
        const nextState = { ...location.state };
        delete nextState.initialTrackingContext;
        window.history.replaceState({ ...window.history.state, usr: nextState }, document.title);
      } catch (_) {}
    }
  };

  // Debounce search for quotations
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery);
      setCurrentPage(1);
    }, 350);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Debounce search for invoices
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedInvoiceSearch(invoiceSearch);
      setInvoicePage(1);
    }, 350);
    return () => clearTimeout(timer);
  }, [invoiceSearch]);

  // Load Quotations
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
        filteredData = filteredData.filter(
          (q) => (q.status || '').toLowerCase() === statusFilter.toLowerCase()
        );
      }

      setQuotations(filteredData);
      setTotalCount(count || 0);
      if (!debouncedSearch && !fromDate && !toDate && statusFilter === 'All') {
        setOverviewCounts((prev) => ({ ...prev, quotationsCount: count || 0 }));
      }

      const quotNos = filteredData.map((q) => q.quotationNo || `QUOT-${q.id}`).filter(Boolean);
      if (quotNos.length > 0) {
        try {
          const progressMap = await fetchPaymentProgressMap(quotNos);
          setPaymentProgressMap(progressMap || {});
        } catch (err) {
          console.error('Error loading payment progress map:', err);
        }
      } else {
        setPaymentProgressMap({});
      }
    } catch (err) {
      console.error('Failed to load client quotations:', err);
      toast.error('Failed to load client quotations');
    } finally {
      setIsLoading(false);
    }
  }, [client, currentPage, pageSize, debouncedSearch, fromDate, toDate, statusFilter]);

  // Load Individual Invoices
  const loadInvoices = useCallback(async () => {
    if (!client) return;
    setInvoiceLoading(true);
    try {
      const { data, count } = await fetchStandaloneInvoicesByClient({
        clientName: client.name,
        page: invoicePage,
        limit: invoicePageSize,
        searchQuery: debouncedInvoiceSearch,
        fromDate: invoiceFromDate || null,
        toDate: invoiceToDate || null
      });

      setInvoices(data || []);
      setInvoiceCount(count || 0);
      if (!debouncedInvoiceSearch && !invoiceFromDate && !invoiceToDate) {
        setOverviewCounts((prev) => ({ ...prev, invoicesCount: count || 0 }));
      }
    } catch (err) {
      console.error('Failed to load client invoices:', err);
      toast.error('Failed to load client invoices');
    } finally {
      setInvoiceLoading(false);
    }
  }, [client, invoicePage, invoicePageSize, debouncedInvoiceSearch, invoiceFromDate, invoiceToDate]);

  useEffect(() => {
    if (client && viewMode === 'quotations') {
      loadQuotations();
    }
  }, [client, viewMode, loadQuotations]);

  useEffect(() => {
    if (client && viewMode === 'invoices') {
      loadInvoices();
    }
  }, [client, viewMode, loadInvoices]);

  if (!client) return null;

  const totalPages = Math.ceil(totalCount / pageSize) || 1;
  const totalInvoicePages = Math.ceil(invoiceCount / invoicePageSize) || 1;

  const getStatusBadge = (status) => {
    const s = (status || 'Active').trim();
    switch (s) {
      case 'Active':
        return (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-sky-50 text-sky-700 border border-sky-200">
            Active
          </span>
        );
      case 'Accepted':
        return (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
            Accepted
          </span>
        );
      case 'Confirmed':
        return (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200">
            Confirmed
          </span>
        );
      case 'In Progress':
        return (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-purple-50 text-purple-700 border border-purple-200">
            In Progress
          </span>
        );
      case 'Completed':
      case 'Final':
        return (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-teal-50 text-teal-700 border border-teal-200">
            Completed
          </span>
        );
      case 'Rejected':
        return (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200">
            Rejected
          </span>
        );
      case 'Challan Submitted':
        return (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
            Challan Submitted
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-200">
            {s}
          </span>
        );
    }
  };

  const handleOpenQuotation = (quot) => {
    if (!quot) return;
    setOpeningQuotId(quot.id);
    navigate('/ims/sales', {
      state: {
        openQuotationNo: quot.quotationNo || `QUOT-${quot.id}`,
        openQuotationId: quot.id,
        returnTo: {
          path: '/ims/clients',
          state: {
            client: client,
            selectedClient: client,
            initialTab: 'quotations'
          }
        }
      }
    });
  };

  const handleOpenInvoice = (inv) => {
    if (!inv) return;
    const invNo = inv.invoiceNo || inv.invoice_no;
    setOpeningInvoiceNo(invNo);
    navigate('/ims/order', {
      state: {
        targetTab: 'Invoice',
        openInvoiceNo: invNo,
        openInvoiceId: inv.id,
        returnTo: {
          path: '/ims/clients',
          state: {
            client: client,
            selectedClient: client,
            initialTab: 'invoices'
          }
        }
      }
    });
  };

  const formatInr = (val) => {
    return `₹${Number(val || 0).toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    })}`;
  };

  return (
    <div className="w-full h-full flex flex-col min-h-0 space-y-4">
      {/* Top Header Card */}
      <div className="bg-white p-4 md:p-5 rounded-2xl shadow-sm border border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-4 flex-shrink-0">
        <div className="flex items-start md:items-center gap-3">
          <button
            onClick={onBack}
            className="w-10 h-10 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 flex items-center justify-center transition shadow-xs flex-shrink-0 cursor-pointer"
            title="Back to Clients"
          >
            <ArrowLeft size={18} />
          </button>
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-sky-600 to-sky-400 text-white flex items-center justify-center font-bold text-lg shadow-md shadow-sky-500/20 flex-shrink-0">
            {client.name ? client.name.charAt(0).toUpperCase() : 'C'}
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-base md:text-lg font-bold text-slate-800">{client.name}</h1>
              {client.company && (
                <span className="text-xs bg-slate-100 text-slate-700 px-2 py-0.5 rounded-md font-medium flex items-center gap-1">
                  <Building size={11} /> {client.company}
                </span>
              )}
              {viewMode === 'quotations' ? (
                <span className="text-xs font-bold bg-sky-100 text-sky-800 px-2.5 py-0.5 rounded-full">
                  {overviewCounts.quotationsCount || totalCount}{' '}
                  {(overviewCounts.quotationsCount || totalCount) === 1 ? 'Quotation' : 'Quotations'}
                </span>
              ) : (
                <span className="text-xs font-bold bg-emerald-100 text-emerald-800 px-2.5 py-0.5 rounded-full border border-emerald-200">
                  {overviewCounts.invoicesCount || invoiceCount}{' '}
                  {(overviewCounts.invoicesCount || invoiceCount) === 1 ? 'Invoice' : 'Invoices'}
                </span>
              )}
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

        <div className="flex items-center gap-3 self-end md:self-auto flex-wrap">
          {/* Segmented Mode Switcher */}
          <div className="flex items-center gap-1.5 bg-slate-200/80 p-1.5 rounded-2xl border border-slate-300/80 shadow-inner">
            <button
              type="button"
              onClick={() => setViewMode('quotations')}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs md:text-sm font-extrabold transition-all cursor-pointer ${
                viewMode === 'quotations'
                  ? 'bg-sky-600 text-white shadow-md shadow-sky-600/30 ring-1 ring-sky-500/50 scale-[1.02]'
                  : 'text-slate-700 hover:text-slate-900 hover:bg-white/70'
              }`}
            >
              <FileText size={15} className={viewMode === 'quotations' ? 'text-white' : 'text-slate-500'} />
              <span>Quotations</span>
              <span
                className={`text-[10px] md:text-xs px-2 py-0.5 rounded-full font-black ${
                  viewMode === 'quotations'
                    ? 'bg-white/25 text-white'
                    : 'bg-slate-300/80 text-slate-700'
                }`}
              >
                {overviewCounts.quotationsCount || totalCount}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('invoices')}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs md:text-sm font-extrabold transition-all cursor-pointer ${
                viewMode === 'invoices'
                  ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/30 ring-1 ring-emerald-500/50 scale-[1.02]'
                  : 'text-slate-700 hover:text-slate-900 hover:bg-white/70'
              }`}
            >
              <Receipt size={15} className={viewMode === 'invoices' ? 'text-white' : 'text-slate-500'} />
              <span>Individual Invoices</span>
              <span
                className={`text-[10px] md:text-xs px-2 py-0.5 rounded-full font-black ${
                  viewMode === 'invoices'
                    ? 'bg-white/25 text-white'
                    : 'bg-slate-300/80 text-slate-700'
                }`}
              >
                {overviewCounts.invoicesCount || invoiceCount}
              </span>
            </button>
          </div>

          <button
            onClick={onBack}
            className="px-3.5 py-2 border border-slate-200 text-slate-700 bg-white hover:bg-slate-50 rounded-xl text-xs font-bold transition shadow-sm flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowLeft size={14} /> Back to Clients
          </button>
          <button
            onClick={() => {
              loadOverviewCounts();
              if (viewMode === 'quotations') loadQuotations();
              else loadInvoices();
            }}
            disabled={viewMode === 'quotations' ? isLoading : invoiceLoading}
            className="p-2 border border-slate-200 text-slate-600 bg-white hover:bg-slate-50 rounded-xl transition shadow-sm cursor-pointer"
            title="Refresh"
          >
            <RefreshCw
              size={15}
              className={
                (viewMode === 'quotations' ? isLoading : invoiceLoading)
                  ? 'animate-spin text-sky-600'
                  : ''
              }
            />
          </button>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="bg-white p-3.5 rounded-2xl shadow-sm border border-slate-100 flex flex-col md:flex-row items-center justify-between gap-3 flex-shrink-0">
        <div className="relative w-full md:max-w-md">
          <Search className="absolute left-3.5 top-2.5 text-slate-400" size={16} />
          {viewMode === 'quotations' ? (
            <input
              type="text"
              placeholder="Search by Quotation # or Name..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-10 pr-9 py-2 bg-slate-50/70 border border-slate-200 rounded-xl text-xs md:text-sm focus:outline-none focus:ring-4 focus:ring-sky-500/10 focus:border-sky-500 transition-all placeholder:text-slate-400"
            />
          ) : (
            <input
              type="text"
              placeholder="Search by Invoice #..."
              value={invoiceSearch}
              onChange={(e) => setInvoiceSearch(e.target.value)}
              className="w-full pl-10 pr-9 py-2 bg-slate-50/70 border border-slate-200 rounded-xl text-xs md:text-sm focus:outline-none focus:ring-4 focus:ring-emerald-500/10 focus:border-emerald-500 transition-all placeholder:text-slate-400"
            />
          )}
          {((viewMode === 'quotations' && searchQuery) || (viewMode === 'invoices' && invoiceSearch)) && (
            <button
              onClick={() => {
                if (viewMode === 'quotations') setSearchQuery('');
                else setInvoiceSearch('');
              }}
              className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600 cursor-pointer"
            >
              <X size={15} />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 flex-wrap w-full md:w-auto justify-end">
          {/* Status Dropdown Filter (Quotations only) */}
          {viewMode === 'quotations' && (
            <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 text-xs text-slate-600 shadow-sm">
              <span className="font-bold text-slate-500">Status:</span>
              <select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setCurrentPage(1);
                }}
                className="bg-transparent text-xs font-semibold text-slate-700 outline-none cursor-pointer"
              >
                <option value="All">All</option>
                <option value="Active">Active</option>
                <option value="Accepted">Accepted</option>
                <option value="Confirmed">Confirmed</option>
                <option value="In Progress">In Progress</option>
                <option value="Completed">Completed</option>
                <option value="Rejected">Rejected</option>
                <option value="Challan Submitted">Challan Submitted</option>
              </select>
            </div>
          )}

          {/* Date Range Filter */}
          <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1 text-xs text-slate-600 shadow-sm">
            <Calendar size={13} className="text-slate-400" />
            <input
              type="date"
              value={viewMode === 'quotations' ? fromDate : invoiceFromDate}
              onChange={(e) => {
                if (viewMode === 'quotations') {
                  setFromDate(e.target.value);
                  setCurrentPage(1);
                } else {
                  setInvoiceFromDate(e.target.value);
                  setInvoicePage(1);
                }
              }}
              className="bg-transparent text-xs outline-none"
              title="From Date"
            />
            <span className="text-slate-300">to</span>
            <input
              type="date"
              value={viewMode === 'quotations' ? toDate : invoiceToDate}
              onChange={(e) => {
                if (viewMode === 'quotations') {
                  setToDate(e.target.value);
                  setCurrentPage(1);
                } else {
                  setInvoiceToDate(e.target.value);
                  setInvoicePage(1);
                }
              }}
              className="bg-transparent text-xs outline-none"
              title="To Date"
            />
            {((viewMode === 'quotations' && (fromDate || toDate)) ||
              (viewMode === 'invoices' && (invoiceFromDate || invoiceToDate))) && (
              <button
                onClick={() => {
                  if (viewMode === 'quotations') {
                    setFromDate('');
                    setToDate('');
                  } else {
                    setInvoiceFromDate('');
                    setInvoiceToDate('');
                  }
                }}
                className="text-slate-400 hover:text-slate-600 ml-1 cursor-pointer"
                title="Clear dates"
              >
                <X size={12} />
              </button>
            )}
          </div>

          {/* Per Page Select */}
          <div className="flex items-center gap-1.5 text-xs text-slate-500">
            <span>Per page:</span>
            {viewMode === 'quotations' ? (
              <select
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setCurrentPage(1);
                }}
                className="bg-slate-50 border border-slate-200 rounded-xl px-2 py-1 text-xs text-slate-700 font-semibold outline-none shadow-sm cursor-pointer"
              >
                <option value={20}>20</option>
                <option value={50}>50</option>
                <option value={100}>100</option>
              </select>
            ) : (
              <select
                value={invoicePageSize}
                onChange={(e) => {
                  setInvoicePageSize(Number(e.target.value));
                  setInvoicePage(1);
                }}
                className="bg-slate-50 border border-slate-200 rounded-xl px-2 py-1 text-xs text-slate-700 font-semibold outline-none shadow-sm cursor-pointer"
              >
                <option value={20}>20</option>
                <option value={50}>50</option>
                <option value={100}>100</option>
              </select>
            )}
          </div>
        </div>
      </div>

      {/* Main Table Card */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-100 flex-1 flex flex-col min-h-0 overflow-hidden">
        <div className="flex-1 overflow-auto">
          {viewMode === 'quotations' ? (
            /* --- QUOTATIONS TABLE --- */
            isLoading ? (
              <div className="h-64 flex flex-col items-center justify-center text-slate-400 text-xs gap-2">
                <RefreshCw size={24} className="animate-spin text-sky-600" />
                <span>Loading quotations...</span>
              </div>
            ) : quotations.length === 0 ? (
              <div className="h-64 flex flex-col items-center justify-center text-slate-400 text-xs">
                <FileText size={36} className="text-slate-300 mb-2" />
                <p className="font-semibold text-slate-600">No Quotations Found</p>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Try adjusting your search query or filters.
                </p>
              </div>
            ) : (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50/70 border-b border-slate-100 text-[11px] font-bold text-slate-500 uppercase tracking-wider sticky top-0 z-10 backdrop-blur-xs">
                    <th className="py-4 px-6 min-w-[170px] whitespace-nowrap">Quotation #</th>
                    <th className="py-4 px-6 min-w-[120px] whitespace-nowrap">Date</th>
                    <th className="py-4 px-6 min-w-[160px] text-right whitespace-nowrap">Quoted (₹)</th>
                    <th className="py-4 px-6 min-w-[170px] text-right whitespace-nowrap">Negotiated (₹)</th>
                    <th className="py-4 px-6 min-w-[170px] text-right whitespace-nowrap">Total Paid (₹)</th>
                    <th className="py-4 px-6 min-w-[170px] text-right whitespace-nowrap">Remaining (₹)</th>
                    <th className="py-4 px-6 min-w-[140px] text-center whitespace-nowrap">Status</th>
                    <th className="py-4 px-6 min-w-[240px] text-center whitespace-nowrap">Actions &amp; Lifecycle</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {quotations.map((quot) => {
                    const quotNo = quot.quotationNo || `QUOT-${quot.id}`;
                    const progress =
                      paymentProgressMap[quotNo] ||
                      paymentProgressMap[quot.quotationNo] ||
                      paymentProgressMap[quotNo.replace(/-R\d+$/i, '')] ||
                      null;

                    const quotedAmt = Number(quot.totalAmount || 0);
                    const negotiatedAmt =
                      progress && progress.final_negotiated_amount !== undefined
                        ? Number(progress.final_negotiated_amount)
                        : quotedAmt;
                    const totalPaid = progress ? Number(progress.total_paid || 0) : 0;
                    const remaining =
                      progress && progress.remaining !== undefined
                        ? Number(progress.remaining)
                        : Math.max(0, negotiatedAmt - totalPaid);

                    return (
                      <tr
                        key={quot.id}
                        className="hover:bg-sky-50/40 transition-colors group"
                      >
                        <td
                          onClick={() => handleOpenQuotation(quot)}
                          className="py-4 px-6 font-bold text-sky-700 hover:text-sky-900 cursor-pointer whitespace-nowrap transition-colors"
                          title="Click to open Quotation"
                        >
                          <span className="flex items-center gap-1.5 text-sm hover:underline">
                            <Hash size={14} className="text-sky-500" />
                            {quotNo}
                          </span>
                        </td>
                        <td className="py-4 px-6 text-slate-600 whitespace-nowrap font-medium text-xs">
                          {quot.date || '-'}
                        </td>
                        <td className="py-4 px-6 text-right font-bold text-slate-700 whitespace-nowrap text-xs">
                          {formatInr(quotedAmt)}
                        </td>
                        <td className="py-4 px-6 text-right font-black text-sky-900 whitespace-nowrap text-xs">
                          {formatInr(negotiatedAmt)}
                        </td>
                        <td className="py-4 px-6 text-right font-black text-emerald-700 whitespace-nowrap text-xs">
                          {formatInr(totalPaid)}
                        </td>
                        <td className="py-4 px-6 text-right font-black text-amber-700 whitespace-nowrap text-xs">
                          {formatInr(remaining)}
                        </td>
                        <td className="py-4 px-6 text-center whitespace-nowrap">
                          {getStatusBadge(quot.status)}
                        </td>
                        <td className="py-4 px-6 text-center whitespace-nowrap">
                          <div className="inline-flex items-center gap-2 flex-nowrap whitespace-nowrap justify-center">
                            <button
                              onClick={() =>
                                setTrackingContext({
                                  quotation: quot,
                                  initialTab: 'challans'
                                })
                              }
                              className="flex-shrink-0 whitespace-nowrap px-3.5 py-1.5 bg-sky-50 hover:bg-sky-600 text-sky-700 hover:text-white border border-sky-200 hover:border-sky-600 rounded-lg text-xs font-bold transition shadow-xs flex items-center gap-1.5 cursor-pointer"
                              title="View records for this quotation"
                            >
                              <FileText size={13} />
                              <span>View Records</span>
                            </button>

                            <button
                              onClick={() => handleOpenQuotation(quot)}
                              disabled={openingQuotId === quot.id}
                              className="flex-shrink-0 whitespace-nowrap px-3 py-1.5 bg-slate-100 hover:bg-slate-700 text-slate-700 hover:text-white border border-slate-200 hover:border-slate-700 rounded-lg text-xs font-bold transition shadow-xs flex items-center gap-1.5 cursor-pointer"
                              title="Open full Quotation form"
                            >
                              {openingQuotId === quot.id ? (
                                <RefreshCw size={13} className="animate-spin" />
                              ) : (
                                <ExternalLink size={13} />
                              )}
                              <span>Open</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )
          ) : (
            /* --- INDIVIDUAL INVOICES TABLE --- */
            invoiceLoading ? (
              <div className="h-64 flex flex-col items-center justify-center text-slate-400 text-xs gap-2">
                <RefreshCw size={24} className="animate-spin text-emerald-600" />
                <span>Loading individual invoices...</span>
              </div>
            ) : invoices.length === 0 ? (
              <div className="h-64 flex flex-col items-center justify-center text-slate-400 text-xs">
                <Receipt size={36} className="text-slate-300 mb-2" />
                <p className="font-semibold text-slate-600">No Individual Invoices Found</p>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  No direct invoices found for this client without a quotation reference.
                </p>
              </div>
            ) : (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50/70 border-b border-slate-100 text-[11px] font-bold text-slate-500 uppercase tracking-wider sticky top-0 z-10 backdrop-blur-xs">
                    <th className="py-4 px-6 min-w-[180px] whitespace-nowrap">Invoice #</th>
                    <th className="py-4 px-6 min-w-[130px] whitespace-nowrap">Date</th>
                    <th className="py-4 px-6 min-w-[160px] text-right whitespace-nowrap">Total Amount (₹)</th>
                    <th className="py-4 px-6 min-w-[120px] text-center whitespace-nowrap">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {invoices.map((inv) => {
                    const invNo = inv.invoiceNo || inv.invoice_no;
                    const totalAmt = inv.totalAmount ?? inv.total_amount ?? 0;
                    const invDate = inv.date || (inv.created_at ? inv.created_at.split('T')[0] : '-');

                    return (
                      <tr
                        key={inv.id || invNo}
                        className="hover:bg-emerald-50/30 transition-colors group"
                      >
                        <td
                          onClick={() => handleOpenInvoice(inv)}
                          className="py-4 px-6 font-bold text-emerald-800 hover:text-emerald-950 cursor-pointer whitespace-nowrap transition-colors"
                          title="Click to open Invoice"
                        >
                          <span className="flex items-center gap-1.5 text-sm hover:underline">
                            <Hash size={14} className="text-emerald-600" />
                            {invNo}
                          </span>
                        </td>
                        <td className="py-4 px-6 text-slate-600 whitespace-nowrap font-medium text-xs">
                          {invDate}
                        </td>
                        <td className="py-4 px-6 text-right font-black text-slate-800 whitespace-nowrap text-xs">
                          {formatInr(totalAmt)}
                        </td>
                        <td className="py-4 px-6 text-center whitespace-nowrap">
                          <button
                            onClick={() => handleOpenInvoice(inv)}
                            disabled={openingInvoiceNo === invNo}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-slate-100 hover:bg-slate-700 text-slate-700 hover:text-white border border-slate-200 hover:border-slate-700 rounded-lg text-xs font-bold transition shadow-xs cursor-pointer"
                            title="Open Invoice"
                          >
                            {openingInvoiceNo === invNo ? (
                              <RefreshCw size={13} className="animate-spin" />
                            ) : (
                              <ExternalLink size={13} />
                            )}
                            <span>Open</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )
          )}
        </div>

        {/* Pagination Footer */}
        <div className="p-4 border-t border-slate-100 bg-slate-50/50 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500 flex-shrink-0">
          <div>
            Showing{' '}
            <span className="font-bold text-slate-700">
              {viewMode === 'quotations' ? quotations.length : invoices.length}
            </span>{' '}
            of{' '}
            <span className="font-bold text-slate-700">
              {viewMode === 'quotations' ? totalCount : invoiceCount}
            </span>{' '}
            {viewMode === 'quotations' ? 'quotations' : 'invoices'}
          </div>

          {(viewMode === 'quotations' ? totalPages > 1 : totalInvoicePages > 1) && (
            <div className="flex items-center gap-2">
              <button
                onClick={() => {
                  if (viewMode === 'quotations') {
                    setCurrentPage((prev) => Math.max(1, prev - 1));
                  } else {
                    setInvoicePage((prev) => Math.max(1, prev - 1));
                  }
                }}
                disabled={
                  (viewMode === 'quotations' ? currentPage === 1 || isLoading : invoicePage === 1 || invoiceLoading)
                }
                className="p-1.5 border border-slate-200 rounded-lg hover:bg-white disabled:opacity-40 disabled:cursor-not-allowed transition cursor-pointer"
                title="Previous Page"
              >
                <ChevronLeft size={16} />
              </button>
              <span className="text-xs font-semibold text-slate-700 px-2">
                Page {viewMode === 'quotations' ? currentPage : invoicePage} of{' '}
                {viewMode === 'quotations' ? totalPages : totalInvoicePages}
              </span>
              <button
                onClick={() => {
                  if (viewMode === 'quotations') {
                    setCurrentPage((prev) => Math.min(totalPages, prev + 1));
                  } else {
                    setInvoicePage((prev) => Math.min(totalInvoicePages, prev + 1));
                  }
                }}
                disabled={
                  (viewMode === 'quotations'
                    ? currentPage === totalPages || isLoading
                    : invoicePage === totalInvoicePages || invoiceLoading)
                }
                className="p-1.5 border border-slate-200 rounded-lg hover:bg-white disabled:opacity-40 disabled:cursor-not-allowed transition cursor-pointer"
                title="Next Page"
              >
                <ChevronRight size={16} />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Pop-up Modal Dialog for Quotation Records */}
      {trackingContext && (
        <QuotationTrackView
          quotation={trackingContext.quotation}
          client={client}
          initialTab={trackingContext.initialTab}
          onClose={handleCloseTracking}
        />
      )}
    </div>
  );
}
