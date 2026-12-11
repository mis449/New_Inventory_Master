import React, { useState, useEffect, useCallback } from 'react';
import { 
  CreditCard, Search, RefreshCw, PlusCircle, ArrowUpRight, ArrowDownLeft, 
  IndianRupee, CheckCircle2, Clock, Calendar, User, Phone, FileText, 
  Filter, Download, ChevronLeft, ChevronRight, AlertCircle, X
} from 'lucide-react';
import toast from 'react-hot-toast';
import { 
  getPaymentProgressPaginated,
  getAllPaymentCounts,
  getPaymentLogsPaginated,
  getPaymentSummaryMetrics,
  addPaymentToProgress,
  getChallanPaymentProgressPaginated,
  addPaymentToChallanProgress,
  getAllChallanPaymentCounts,
  getChallanSummaryMetrics
} from '../../services/paymentService';
import AddPaymentLogModal from './AddPaymentLogModal';
import { exportToExcel } from '../../utils/exportUtils';

export default function PaymentsPage() {
  const [activeTab, setActiveTab] = useState('progress'); // 'progress' | 'logs'
  const [isLoading, setIsLoading] = useState(false);

  // Overall KPI Summary
  const [metrics, setMetrics] = useState({
    totalNegotiated: 0,
    totalCollected: 0,
    totalAdvance: 0,
    totalPostPaid: 0,
    totalBilled: 0,
    overallBalance: 0,
    totalPending: 0,
    count: 0
  });

  // Total counts across entire database tables (fetched on page load)
  const [tableCounts, setTableCounts] = useState({
    progressTotal: 0,
    progressPending: 0,
    progressCompleted: 0,
    logsTotal: 0
  });

  // Tab 1: Payment Progress State
  const [progressDocType, setProgressDocType] = useState('quotation'); // 'quotation' | 'challan'
  const [progressSubTab, setProgressSubTab] = useState('pending'); // 'pending' | 'completed'
  const [progressBalanceFilter, setProgressBalanceFilter] = useState('all'); // 'all' | 'positive' | 'negative'
  const [progressData, setProgressData] = useState([]);
  const [progressPage, setProgressPage] = useState(1);
  const [progressTotalCount, setProgressTotalCount] = useState(0);
  const [progressTotalPages, setProgressTotalPages] = useState(1);
  const [progressSearch, setProgressSearch] = useState('');

  // Challan Metrics & Table Counts
  const [challanMetrics, setChallanMetrics] = useState({
    totalNegotiated: 0,
    totalCollected: 0,
    totalAdvance: 0,
    totalPostPaid: 0,
    totalBilled: 0,
    overallBalance: 0,
    totalPending: 0,
    count: 0
  });

  const [challanTableCounts, setChallanTableCounts] = useState({
    progressTotal: 0,
    progressPending: 0,
    progressCompleted: 0
  });

  // Tab 2: Payment Logs State
  const [logsData, setLogsData] = useState([]);
  const [logsPage, setLogsPage] = useState(1);
  const [logsTotalCount, setLogsTotalCount] = useState(0);
  const [logsTotalPages, setLogsTotalPages] = useState(1);
  const [logsSearch, setLogsSearch] = useState('');
  const [logsFromDate, setLogsFromDate] = useState('');
  const [logsToDate, setLogsToDate] = useState('');
  const [logsTypeFilter, setLogsTypeFilter] = useState('all'); // 'all' | 'advance' | 'post'

  // Modal State
  const [selectedProgressForPayment, setSelectedProgressForPayment] = useState(null);

  const PAGE_LIMIT = 50;

  // 1. Fetch Summary Metrics & Total Table Counts
  const loadMetricsAndCounts = async () => {
    try {
      const [kpiData, counts, chMetrics, chCounts] = await Promise.all([
        getPaymentSummaryMetrics(),
        getAllPaymentCounts(),
        getChallanSummaryMetrics(),
        getAllChallanPaymentCounts()
      ]);
      setMetrics(kpiData);
      setTableCounts(counts);
      setChallanMetrics(chMetrics);
      setChallanTableCounts(chCounts);
    } catch (err) {
      console.error('Error fetching metrics/counts:', err);
    }
  };

  // 2. Fetch Paginated Payment Progress
  const fetchProgress = useCallback(async () => {
    setIsLoading(true);
    try {
      const fetchFn = progressDocType === 'challan' ? getChallanPaymentProgressPaginated : getPaymentProgressPaginated;
      const res = await fetchFn({
        page: progressPage,
        limit: PAGE_LIMIT,
        searchQuery: progressSearch,
        status: progressSubTab,
        balanceFilter: progressSubTab === 'pending' ? progressBalanceFilter : 'all'
      });

      if (res.error) {
        toast.error(`Failed to load ${progressDocType === 'challan' ? 'challan' : 'quotation'} payment progress`);
      } else {
        setProgressData(res.data);
        setProgressTotalCount(res.totalCount);
        setProgressTotalPages(res.totalPages);
      }
    } catch (err) {
      console.error('Error fetching progress:', err);
      toast.error('Failed to load payment progress');
    } finally {
      setIsLoading(false);
    }
  }, [progressPage, progressSearch, progressSubTab, progressBalanceFilter, progressDocType]);

  // 3. Fetch Paginated Payment Logs
  const fetchLogs = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await getPaymentLogsPaginated({
        page: logsPage,
        limit: PAGE_LIMIT,
        searchQuery: logsSearch,
        fromDate: logsFromDate,
        toDate: logsToDate,
        typeFilter: logsTypeFilter
      });

      if (res.error) {
        toast.error('Failed to load payment logs');
      } else {
        setLogsData(res.data);
        setLogsTotalCount(res.totalCount);
        setLogsTotalPages(res.totalPages);
      }
    } catch (err) {
      console.error('Error fetching logs:', err);
      toast.error('Failed to load payment logs');
    } finally {
      setIsLoading(false);
    }
  }, [logsPage, logsSearch, logsFromDate, logsToDate, logsTypeFilter]);

  // Load KPI metrics on mount
  useEffect(() => {
    loadMetricsAndCounts();
  }, []);

  // Trigger progress fetch when tab is 'progress' and params change
  useEffect(() => {
    if (activeTab === 'progress') {
      const debounceTimer = setTimeout(() => {
        fetchProgress();
      }, 250);
      return () => clearTimeout(debounceTimer);
    }
  }, [activeTab, fetchProgress]);

  // Trigger logs fetch when tab is 'logs' and params change
  useEffect(() => {
    if (activeTab === 'logs') {
      const debounceTimer = setTimeout(() => {
        fetchLogs();
      }, 250);
      return () => clearTimeout(debounceTimer);
    }
  }, [activeTab, fetchLogs]);

  // Manual Refresh
  const handleRefresh = () => {
    loadMetricsAndCounts();
    if (activeTab === 'progress') {
      fetchProgress();
    } else {
      fetchLogs();
    }
  };

  // Handle saving payment log from modal
  const handleSavePaymentLog = async (paymentData) => {
    if (selectedProgressForPayment?.challan_no || progressDocType === 'challan') {
      await addPaymentToChallanProgress({
        challan_no: paymentData.challan_no || selectedProgressForPayment?.challan_no || paymentData.quotation_no,
        payment_amount: paymentData.payment_amount,
        follow_up_by: paymentData.follow_up_by,
        client_name: paymentData.client_name,
        client_contact: paymentData.client_contact,
        contact_person_name: paymentData.contact_person_name,
        contact_person_number: paymentData.contact_person_number,
        payment_timestamp: paymentData.payment_timestamp
      });
    } else {
      await addPaymentToProgress(paymentData);
    }
    loadMetricsAndCounts();
    if (activeTab === 'progress') {
      fetchProgress();
    } else {
      fetchLogs();
    }
  };

  // Export to Excel (Export current page or visible records)
  const handleExport = () => {
    if (activeTab === 'progress') {
      const isChallan = progressDocType === 'challan';
      const exportData = progressData.map(p => {
        const adv = Number(p.advance_amt || 0);
        const post = Number(isChallan ? (p.after_advance_amt || 0) : (p.after_advance_payment || 0));
        const totalPaid = adv + post;
        const billed = Number(isChallan ? (p.total_invoiced_amt || 0) : (p.total_invoice_amt || 0));
        const bal = totalPaid - billed;

        if (isChallan) {
          return {
            'Challan No': p.challan_no,
            'Client Name': p.client_name || '',
            'Person Name (Alternate)': p.alternate_name || '',
            'Client Contact': p.client_contact || '',
            'Contact Person Name': p.contact_person_name || '',
            'Contact Person Number': p.contact_person_number || '',
            'Final Total (₹)': Number(p.final_total_amt || 0),
            'Total Invoiced Amount (₹)': billed,
            'Advance Amount (₹)': adv,
            'Payment Amount (₹)': post,
            'Total Payment Made (₹)': totalPaid,
            'Balance (₹)': bal,
            'Status': p.status || 'pending'
          };
        }

        return {
          'Quotation No': p.quotation_no,
          'Client Name': p.client_name || '',
          'Client Contact': p.client_contact || '',
          'Contact Person Name': p.contact_person_name || '',
          'Contact Person Number': p.contact_person_number || '',
          'Final Negotiated (₹)': Number(p.final_negotiated_amount || 0),
          'Total Invoiced Amount (₹)': billed,
          'Advance Amount (₹)': adv,
          'Payment Amount (₹)': post,
          'Total Payment Made (₹)': totalPaid,
          'Balance (₹)': bal,
          'Status': p.status || 'pending'
        };
      });
      exportToExcel(exportData, `${isChallan ? 'Challan' : 'Quotation'}_Progress_${progressSubTab}_Page${progressPage}_${new Date().toISOString().split('T')[0]}`);
    } else {
      const exportData = logsData.map(l => ({
        'Quotation / Challan No': l.quotation_no,
        'Client Name': l.client_name || '',
        'Client Contact': l.client_contact || '',
        'Contact Person Name': l.contact_person_name || '',
        'Contact Person Number': l.contact_person_number || '',
        'Amount (₹)': Number(l.payment_amount || 0),
        'Type': l.is_advance ? 'Advance' : 'Subsequent',
        'Date & Time': l.payment_timestamp ? new Date(l.payment_timestamp).toLocaleString('en-IN') : '',
        'Followed Up By': l.follow_up_by || ''
      }));
      exportToExcel(exportData, `Payment_Logs_Page${logsPage}_${new Date().toISOString().split('T')[0]}`);
    }
  };

  // Reset Logs Dates
  const clearDates = () => {
    setLogsFromDate('');
    setLogsToDate('');
    setLogsPage(1);
  };

  const isChallanProgress = activeTab === 'progress' && progressDocType === 'challan';
  const activeMetrics = isChallanProgress ? challanMetrics : metrics;
  const activeCounts = isChallanProgress ? challanTableCounts : tableCounts;
  const docLabel = isChallanProgress ? 'Challans' : 'Quotations';
  const docSingleLabel = isChallanProgress ? 'Challan' : 'Quotation';

  return (
    <div className="h-full flex-1 min-h-0 flex flex-col bg-slate-50/50 rounded-2xl relative overflow-y-auto overflow-x-hidden border border-slate-200/80 shadow-xs">
      {/* Top Header & Collapsible Summary Cards */}
      <div className="p-3 md:p-4 bg-white border-b border-slate-200/80 rounded-t-2xl space-y-2.5 shrink-0">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
          <div>
            <h1 className="text-xl md:text-2xl font-black text-slate-800 flex items-center gap-2.5 tracking-tight">
              <span className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-lg shadow-emerald-500/20">
                <CreditCard size={20} />
              </span>
              Payments & Ledger
            </h1>
            <p className="text-sm text-slate-500 font-medium mt-0.5">
              Track {isChallanProgress ? 'individual challan' : 'quotation'} advance deposits, billing progress & payment history
            </p>
          </div>

          <div className="flex items-center gap-2.5 w-full md:w-auto">
            <button
              onClick={handleRefresh}
              disabled={isLoading}
              className="px-3.5 py-2 bg-white border border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-50 rounded-xl text-sm font-bold transition-all shadow-sm flex items-center gap-1.5 cursor-pointer active:scale-95"
              title="Refresh Data"
            >
              <RefreshCw size={15} className={isLoading ? 'animate-spin' : ''} />
              <span>Refresh</span>
            </button>
            <button
              onClick={handleExport}
              className="px-3.5 py-2 bg-white border border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-50 rounded-xl text-sm font-bold transition-all shadow-sm flex items-center gap-1.5 cursor-pointer active:scale-95"
              title="Export Current Page to Excel"
            >
              <Download size={15} />
              <span>Export</span>
            </button>
          </div>
        </div>

        {/* 5 Overall Metric Cards */}
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-2.5">
          <div className="px-3 py-2 bg-gradient-to-br from-slate-50 to-white rounded-xl border border-slate-200/80 shadow-xs">
            <div className="flex items-center justify-between text-slate-400 mb-0.5">
              <span className="text-[11px] font-bold uppercase tracking-wider">{isChallanProgress ? 'Final Total Amt' : 'Total Negotiated'}</span>
              <FileText size={15} className="text-slate-400" />
            </div>
            <div className="text-lg font-black text-slate-800 leading-tight">
              ₹{(activeMetrics.totalNegotiated || 0).toLocaleString('en-IN')}
            </div>
            <span className="text-[11px] text-slate-500 font-semibold">{activeCounts.progressTotal} {docLabel}</span>
          </div>

          <div className="px-3 py-2 bg-gradient-to-br from-teal-50/50 to-white rounded-xl border border-teal-100 shadow-xs">
            <div className="flex items-center justify-between text-teal-600 mb-0.5">
              <span className="text-[11px] font-bold uppercase tracking-wider">Total Collected</span>
              <ArrowDownLeft size={15} className="text-teal-600" />
            </div>
            <div className="text-lg font-black text-teal-700 leading-tight">
              ₹{(activeMetrics.totalCollected || 0).toLocaleString('en-IN')}
            </div>
            <span className="text-[11px] text-teal-600/80 font-semibold">
              Adv: ₹{(activeMetrics.totalAdvance || 0).toLocaleString('en-IN')} | Post: ₹{(activeMetrics.totalPostPaid || 0).toLocaleString('en-IN')}
            </span>
          </div>

          <div className="px-3 py-2 bg-gradient-to-br from-sky-50/50 to-white rounded-xl border border-sky-100 shadow-xs">
            <div className="flex items-center justify-between text-sky-600 mb-0.5">
              <span className="text-[11px] font-bold uppercase tracking-wider">Total Invoiced</span>
              <ArrowUpRight size={15} className="text-sky-600" />
            </div>
            <div className="text-lg font-black text-sky-700 leading-tight">
              ₹{(activeMetrics.totalBilled || 0).toLocaleString('en-IN')}
            </div>
            <span className="text-[11px] text-sky-600/80 font-semibold">Invoices Raised to Date</span>
          </div>

          <div className="px-3 py-2 bg-gradient-to-br from-indigo-50/50 to-white rounded-xl border border-indigo-100 shadow-xs">
            <div className="flex items-center justify-between text-indigo-600 mb-0.5">
              <span className="text-[11px] font-bold uppercase tracking-wider">Net Balance</span>
              <IndianRupee size={15} className="text-indigo-600" />
            </div>
            <div className={`text-lg font-black leading-tight ${(activeMetrics.overallBalance || 0) >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
              {(activeMetrics.overallBalance || 0) >= 0 ? '+' : ''}₹{(activeMetrics.overallBalance || 0).toLocaleString('en-IN')}
            </div>
            <span className="text-[11px] text-slate-500 font-semibold">
              {(activeMetrics.overallBalance || 0) >= 0 ? 'Surplus / Advance on Hand' : 'Outstanding Receivable'}
            </span>
          </div>

          <div className="px-3 py-2 bg-gradient-to-br from-rose-50/50 to-white rounded-xl border border-rose-100 shadow-xs">
            <div className="flex items-center justify-between text-rose-600 mb-0.5">
              <span className="text-[11px] font-bold uppercase tracking-wider">Total Pending</span>
              <Clock size={15} className="text-rose-600" />
            </div>
            <div className="text-lg font-black text-rose-700 leading-tight">
              ₹{(activeMetrics.totalPending !== undefined ? activeMetrics.totalPending : Math.max(0, (activeMetrics.totalNegotiated || 0) - (activeMetrics.totalCollected || 0))).toLocaleString('en-IN')}
            </div>
            <span className="text-[11px] text-rose-600/80 font-semibold">
              {activeCounts.progressPending} Pending {docLabel}
            </span>
          </div>
        </div>

        {/* 3 Status Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {/* Card 1: Total */}
          <div 
            role="button"
            tabIndex={0}
            onClick={() => {
              setActiveTab('progress');
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                setActiveTab('progress');
              }
            }}
            className={`p-2.5 bg-gradient-to-br from-indigo-50/40 via-white to-slate-50 rounded-xl border transition-all cursor-pointer hover:shadow-md active:scale-[0.99] ${
              activeTab === 'progress'
                ? 'border-indigo-200/90 shadow-xs'
                : 'border-slate-200/80 hover:border-slate-300'
            }`}
            title="View Payment Progress"
          >
            <div className="flex items-center justify-between text-indigo-700 mb-1">
              <span className="text-xs font-bold uppercase tracking-wider">Total {docLabel}</span>
              <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center border border-indigo-100">
                <FileText size={16} />
              </div>
            </div>
            <div className="text-2xl font-black text-slate-800">
              {activeCounts.progressTotal}
            </div>
            <span className="text-xs text-slate-500 font-semibold mt-0.5 block">
              Total of Pending ({activeCounts.progressPending}) + Completed ({activeCounts.progressCompleted})
            </span>
          </div>

          {/* Card 2: Pending Payments */}
          <div 
            role="button"
            tabIndex={0}
            onClick={() => {
              setActiveTab('progress');
              setProgressSubTab('pending');
              setProgressPage(1);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                setActiveTab('progress');
                setProgressSubTab('pending');
                setProgressPage(1);
              }
            }}
            className={`p-3.5 bg-gradient-to-br rounded-xl border transition-all cursor-pointer hover:shadow-md active:scale-[0.99] ${
              activeTab === 'progress' && progressSubTab === 'pending'
                ? 'from-amber-50/80 via-white to-amber-50/30 border-amber-400 ring-2 ring-amber-400/30 shadow-sm'
                : 'from-amber-50/50 via-white to-slate-50 border-amber-200/70 hover:border-amber-300'
            }`}
            title="Switch to Pending Payments"
          >
            <div className="flex items-center justify-between text-amber-700 mb-1">
              <span className="text-xs font-bold uppercase tracking-wider">{docLabel} with Pending Payments</span>
              <div className={`w-8 h-8 rounded-lg flex items-center justify-center border transition-colors ${
                activeTab === 'progress' && progressSubTab === 'pending'
                  ? 'bg-amber-100 text-amber-700 border-amber-300'
                  : 'bg-amber-50 text-amber-600 border-amber-200/60'
              }`}>
                <Clock size={16} />
              </div>
            </div>
            <div className="text-2xl font-black text-amber-800">
              {activeCounts.progressPending}
            </div>
            <span className="text-xs text-amber-700/80 font-semibold mt-0.5 block">
              Awaiting full payment or completion
            </span>
          </div>

          {/* Card 3: Completed Payments */}
          <div 
            role="button"
            tabIndex={0}
            onClick={() => {
              setActiveTab('progress');
              setProgressSubTab('completed');
              setProgressPage(1);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                setActiveTab('progress');
                setProgressSubTab('completed');
                setProgressPage(1);
              }
            }}
            className={`p-3.5 bg-gradient-to-br rounded-xl border transition-all cursor-pointer hover:shadow-md active:scale-[0.99] ${
              activeTab === 'progress' && progressSubTab === 'completed'
                ? 'from-emerald-50/80 via-white to-emerald-50/30 border-emerald-400 ring-2 ring-emerald-400/30 shadow-sm'
                : 'from-emerald-50/50 via-white to-slate-50 border-emerald-200/70 hover:border-emerald-300'
            }`}
            title="Switch to Completed Payments"
          >
            <div className="flex items-center justify-between text-emerald-700 mb-1">
              <span className="text-xs font-bold uppercase tracking-wider">{docLabel} with Completed Payments</span>
              <div className={`w-8 h-8 rounded-lg flex items-center justify-center border transition-colors ${
                activeTab === 'progress' && progressSubTab === 'completed'
                  ? 'bg-emerald-100 text-emerald-700 border-emerald-300'
                  : 'bg-emerald-50 text-emerald-600 border-emerald-200/60'
              }`}>
                <CheckCircle2 size={16} />
              </div>
            </div>
            <div className="text-2xl font-black text-emerald-800">
              {activeCounts.progressCompleted}
            </div>
            <span className="text-xs text-emerald-700/80 font-semibold mt-0.5 block">
              Fully settled & completed {docLabel.toLowerCase()}
            </span>
          </div>
        </div>
      </div>

      {/* Sticky Tab Switcher & Filters Bar */}
      <div className="sticky top-0 z-30 bg-white/95 backdrop-blur-md px-4 md:px-6 py-3 border-b border-slate-200/80 shadow-sm space-y-3 shrink-0">
        {/* Main Tab Switcher */}
        <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl border border-slate-200 w-fit">
          <button
            type="button"
            onClick={() => { setActiveTab('progress'); }}
            className={`px-4 py-2 rounded-lg text-sm font-bold transition-all flex items-center gap-2 cursor-pointer ${
              activeTab === 'progress'
                ? 'bg-white text-emerald-800 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <span>Payment Progress</span>
            <span className={`px-2 py-0.5 rounded-full text-xs font-extrabold ${
              activeTab === 'progress' ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-700'
            }`}>
              {tableCounts.progressTotal}
            </span>
          </button>

          <button
            type="button"
            onClick={() => { setActiveTab('logs'); }}
            className={`px-4 py-2 rounded-lg text-sm font-bold transition-all flex items-center gap-2 cursor-pointer ${
              activeTab === 'logs'
                ? 'bg-white text-emerald-800 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <span>Payment Logs</span>
            <span className={`px-2 py-0.5 rounded-full text-xs font-extrabold ${
              activeTab === 'logs' ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-700'
            }`}>
              {tableCounts.logsTotal}
            </span>
          </button>
        </div>

        {/* Tab-Specific Control Bar */}
        {activeTab === 'progress' ? (
          /* TAB 1 CONTROLS: Sub-tabs (Pending vs Completed), Balance Filter & Search */
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-1">
            {/* Left Group: Sub-tabs + Balance Filter */}
            <div className="flex flex-wrap items-center gap-3">
              {/* Sub-tabs: Pending & Completed */}
              <div className="flex items-center gap-1 bg-slate-50 p-1 rounded-xl border border-slate-200">
                <button
                  type="button"
                  onClick={() => {
                    setProgressSubTab('pending');
                    setProgressPage(1);
                  }}
                  className={`px-3.5 py-1.5 rounded-lg text-sm font-bold transition-all flex items-center gap-2 cursor-pointer ${
                    progressSubTab === 'pending'
                      ? 'bg-amber-500 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                  }`}
                >
                  <Clock size={14} />
                  <span>Pending</span>
                  <span className={`px-1.5 py-0.2 rounded-full text-[11px] font-black ${
                    progressSubTab === 'pending' ? 'bg-amber-600 text-white' : 'bg-slate-200 text-slate-700'
                  }`}>
                    {activeCounts.progressPending}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setProgressSubTab('completed');
                    setProgressPage(1);
                  }}
                  className={`px-3.5 py-1.5 rounded-lg text-sm font-bold transition-all flex items-center gap-2 cursor-pointer ${
                    progressSubTab === 'completed'
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                  }`}
                >
                  <CheckCircle2 size={14} />
                  <span>Completed</span>
                  <span className={`px-1.5 py-0.2 rounded-full text-[11px] font-black ${
                    progressSubTab === 'completed' ? 'bg-emerald-700 text-white' : 'bg-slate-200 text-slate-700'
                  }`}>
                    {activeCounts.progressCompleted}
                  </span>
                </button>
              </div>

              {/* Document Type Toggle: Quotations vs Individual Challans */}
              <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200 shadow-xs">
                <button
                  type="button"
                  onClick={() => {
                    setProgressDocType('quotation');
                    setProgressPage(1);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                    progressDocType === 'quotation'
                      ? 'bg-white text-indigo-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <FileText size={13} />
                  <span>Quotations</span>
                  <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-extrabold ${
                    progressDocType === 'quotation' ? 'bg-indigo-100 text-indigo-800' : 'bg-slate-200 text-slate-600'
                  }`}>
                    {tableCounts.progressTotal}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setProgressDocType('challan');
                    setProgressPage(1);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                    progressDocType === 'challan'
                      ? 'bg-white text-emerald-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <CreditCard size={13} />
                  <span>Individual Challans</span>
                  <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-extrabold ${
                    progressDocType === 'challan' ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'
                  }`}>
                    {challanTableCounts.progressTotal}
                  </span>
                </button>
              </div>

              {/* Balance Filter Dropdown (immediately beside Pending/Completed) */}
              {progressSubTab === 'pending' && (
                <div className="flex items-center gap-2 bg-white border border-slate-200 rounded-xl px-3 py-1.5 shadow-xs">
                  <span className="text-xs font-bold text-slate-500 whitespace-nowrap">Balance:</span>
                  <select
                    value={progressBalanceFilter}
                    onChange={(e) => {
                      setProgressBalanceFilter(e.target.value);
                      setProgressPage(1);
                    }}
                    className={`text-xs font-bold rounded-lg px-2.5 py-1 outline-none cursor-pointer border transition-colors ${
                      progressBalanceFilter === 'positive'
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                        : progressBalanceFilter === 'negative'
                        ? 'bg-rose-50 text-rose-700 border-rose-300'
                        : 'bg-white text-slate-700 border-slate-200'
                    }`}
                  >
                    <option value="all" className="bg-white text-slate-800 font-medium">All</option>
                    <option value="positive" className="bg-emerald-50 text-emerald-700 font-bold">Positive</option>
                    <option value="negative" className="bg-rose-50 text-rose-700 font-bold">Negative</option>
                  </select>
                </div>
              )}
            </div>

            {/* Server Search */}
            <div className="relative flex-1 max-w-md">
              <Search size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Search quotation, client, phone, contact person..."
                value={progressSearch}
                onChange={(e) => {
                  setProgressSearch(e.target.value);
                  setProgressPage(1);
                }}
                className="w-full pl-9 pr-4 py-2 bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 outline-none text-sm font-medium text-slate-800 shadow-xs"
              />
              {progressSearch && (
                <button
                  onClick={() => { setProgressSearch(''); setProgressPage(1); }}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  <X size={15} />
                </button>
              )}
            </div>
          </div>
        ) : (
          /* TAB 2 CONTROLS: Date Range, Type Filter & Search - Single Row */
          <div className="flex flex-col xl:flex-row xl:flex-nowrap items-stretch xl:items-center justify-between gap-2 pt-1">
            {/* Search */}
            <div className="relative flex-1 min-w-[200px]">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Search quotation, client, staff, contact..."
                value={logsSearch}
                onChange={(e) => {
                  setLogsSearch(e.target.value);
                  setLogsPage(1);
                }}
                className="w-full pl-9 pr-8 h-[36px] bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 outline-none text-xs sm:text-sm font-medium text-slate-800 shadow-xs"
              />
              {logsSearch && (
                <button
                  onClick={() => { setLogsSearch(''); setLogsPage(1); }}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  <X size={14} />
                </button>
              )}
            </div>

            {/* Date Range & Type Filter */}
            <div className="flex flex-wrap xl:flex-nowrap items-center gap-2">
              <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-xl px-2.5 h-[36px] shadow-xs">
                <Calendar size={14} className="text-slate-400" />
                <span className="text-[11px] font-bold text-slate-500">From:</span>
                <input
                  type="date"
                  value={logsFromDate}
                  onChange={(e) => {
                    setLogsFromDate(e.target.value);
                    setLogsPage(1);
                  }}
                  className="text-xs font-semibold text-slate-700 outline-none bg-transparent cursor-pointer"
                />
              </div>

              <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-xl px-2.5 h-[36px] shadow-xs">
                <Calendar size={14} className="text-slate-400" />
                <span className="text-[11px] font-bold text-slate-500">To:</span>
                <input
                  type="date"
                  value={logsToDate}
                  onChange={(e) => {
                    setLogsToDate(e.target.value);
                    setLogsPage(1);
                  }}
                  className="text-xs font-semibold text-slate-700 outline-none bg-transparent cursor-pointer"
                />
              </div>

              {(logsFromDate || logsToDate) && (
                <button
                  type="button"
                  onClick={clearDates}
                  className="px-2.5 h-[36px] text-xs text-rose-600 hover:bg-rose-50 rounded-xl border border-rose-200 font-bold flex items-center gap-1 transition-all cursor-pointer whitespace-nowrap"
                  title="Clear Date Filters"
                >
                  <X size={13} />
                  <span>Clear</span>
                </button>
              )}

              <select
                value={logsTypeFilter}
                onChange={(e) => {
                  setLogsTypeFilter(e.target.value);
                  setLogsPage(1);
                }}
                className="px-3 h-[36px] bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-700 outline-none focus:ring-2 focus:ring-emerald-500/20 cursor-pointer shadow-xs"
              >
                <option value="all">All Types</option>
                <option value="advance">Advance Only</option>
                <option value="post">Subsequent Only</option>
              </select>
            </div>
          </div>
        )}
      </div>

      {/* Main Table Content Area */}
      <div className="p-4 md:p-6 flex flex-col justify-between">
        <div>
          {isLoading ? (
            <div className="flex flex-col items-center justify-center h-64 gap-3 text-slate-400">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-emerald-600"></div>
              <p className="text-sm font-semibold">Loading records from server...</p>
            </div>
          ) : activeTab === 'progress' ? (
            /* TAB 1: Payment Progress Table */
            progressData.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-64 text-slate-400 bg-white rounded-2xl border border-slate-200/80 p-8 shadow-xs">
                <CreditCard size={44} className="mb-3 opacity-20" />
                <p className="text-base font-bold text-slate-700">
                  No {progressSubTab} {docLabel.toLowerCase()} payment progress records found
                </p>
                <p className="text-sm text-slate-400 mt-1">
                  {progressSearch ? 'Try adjusting your search criteria.' : `${docSingleLabel} payment progress records are initialized when a ${docSingleLabel.toLowerCase()} is created.`}
                </p>
              </div>
            ) : (
              <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse min-w-[1400px]">
                    <thead>
                      <tr className="bg-slate-50/80 border-b border-slate-200 text-xs uppercase font-black text-slate-500 tracking-wider">
                        <th className="py-3 px-4">{isChallanProgress ? 'Challan Number' : 'Quotation Number'}</th>
                        <th className="py-3 px-4">Client Name</th>
                        {isChallanProgress && <th className="py-3 px-4">Person Name (Alternate)</th>}
                        <th className="py-3 px-4">Client Contact</th>
                        <th className="py-3 px-4">Contact Person Name</th>
                        <th className="py-3 px-4">Contact Person Number</th>
                        <th className="py-3 px-4 text-right">{isChallanProgress ? 'Final Amount' : 'Negotiated Amount'}</th>
                        <th className="py-3 px-4 text-right">Total Invoiced Amount</th>
                        <th className="py-3 px-4 text-right">Advance Amount</th>
                        <th className="py-3 px-4 text-right">Payment Amount</th>
                        <th className="py-3 px-4 text-right">Total Payment Made</th>
                        <th className="py-3 px-4 text-right">Balance</th>
                        <th className="py-3 px-4 text-center">Status</th>
                        <th className="py-3 px-4 text-center">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-[13px]">
                      {progressData.map(row => {
                        const isChallanRow = Boolean(row.challan_no);
                        const advance = Number(row.advance_amt || 0);
                        const billed = Number(isChallanRow ? row.total_invoiced_amt : row.total_invoice_amt || 0);
                        const postPayment = Number(isChallanRow ? (row.after_advance_amt || 0) : (row.after_advance_payment || 0));
                        const totalPaid = advance + postPayment;
                        const balance = totalPaid - billed; // green if >= 0, red if < 0

                        return (
                          <tr key={row.id} className="hover:bg-slate-50/80 transition-colors">
                            {/* Document No */}
                            <td className="py-3 px-4 font-bold text-slate-900 whitespace-nowrap">
                              <span className="font-mono text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200/50 text-[13px]">
                                {row.challan_no || row.quotation_no}
                              </span>
                            </td>

                            {/* Client Name */}
                            <td className="py-3 px-4 font-bold text-slate-800 text-[13px]">
                              {row.client_name || '-'}
                            </td>

                            {/* Alternate Name (only when Challan) */}
                            {isChallanProgress && (
                              <td className="py-3 px-4 font-medium text-slate-600 text-[13px]">
                                {row.alternate_name || '-'}
                              </td>
                            )}

                            {/* Client Contact */}
                            <td className="py-3 px-4 font-medium text-slate-600 whitespace-nowrap text-[13px]">
                              {row.client_contact || '-'}
                            </td>

                            {/* Contact Person Name */}
                            <td className="py-3 px-4 font-semibold text-slate-800 text-[13px]">
                              {row.contact_person_name || '-'}
                            </td>

                            {/* Contact Person Number */}
                            <td className="py-3 px-4 font-medium text-slate-600 whitespace-nowrap text-[13px]">
                              {row.contact_person_number || '-'}
                            </td>

                            {/* Final / Negotiated Amount */}
                            <td className="py-3 px-4 text-right font-extrabold text-slate-800 whitespace-nowrap text-[13px]">
                              ₹{Number(row.final_total_amt || row.final_negotiated_amount || 0).toLocaleString('en-IN')}
                            </td>

                            {/* Total Billed Amount */}
                            <td className="py-3 px-4 text-right font-bold text-slate-700 whitespace-nowrap text-[13px]">
                              ₹{billed.toLocaleString('en-IN')}
                            </td>

                            {/* Advance Amount */}
                            <td className="py-3 px-4 text-right font-bold text-slate-700 whitespace-nowrap text-[13px]">
                              {advance > 0 ? (
                                <span className="text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded">
                                  ₹{advance.toLocaleString('en-IN')}
                                </span>
                              ) : (
                                <span className="text-slate-400 font-medium">₹0</span>
                              )}
                            </td>

                            {/* Payment Amount (after advance) */}
                            <td className="py-3 px-4 text-right font-bold text-slate-700 whitespace-nowrap text-[13px]">
                              ₹{postPayment.toLocaleString('en-IN')}
                            </td>

                            {/* Total Payment Made */}
                            <td className="py-3 px-4 text-right font-extrabold text-slate-900 bg-slate-50/50 whitespace-nowrap text-[13px]">
                              ₹{totalPaid.toLocaleString('en-IN')}
                            </td>

                            {/* Balance (green if >= 0, red if < 0) */}
                            <td className="py-3 px-4 text-right font-black whitespace-nowrap">
                              <span className={`inline-block px-2.5 py-1 rounded-lg text-xs font-black ${
                                balance >= 0 
                                  ? 'bg-emerald-100 text-emerald-800 border border-emerald-200' 
                                  : 'bg-rose-100 text-rose-800 border border-rose-200'
                              }`}>
                                {balance >= 0 ? '+' : ''}₹{balance.toLocaleString('en-IN')}
                              </span>
                            </td>

                            {/* Status */}
                            <td className="py-3 px-4 text-center whitespace-nowrap">
                              <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-black uppercase tracking-wider ${
                                row.status === 'completed'
                                  ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                                  : 'bg-amber-100 text-amber-800 border border-amber-200'
                              }`}>
                                {row.status === 'completed' ? (
                                  <><CheckCircle2 size={12} /> Completed</>
                                ) : (
                                  <><Clock size={12} /> Pending</>
                                )}
                              </span>
                            </td>

                            {/* Action Button */}
                            <td className="py-3 px-4 text-center whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => setSelectedProgressForPayment(row)}
                                className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold shadow-sm shadow-emerald-600/20 flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap active:scale-95"
                              >
                                <PlusCircle size={14} />
                                <span>Add Payment Log</span>
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )
          ) : (
            /* TAB 2: Payment Logs Table */
            logsData.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-64 text-slate-400 bg-white rounded-2xl border border-slate-200/80 p-8 shadow-xs">
                <Clock size={44} className="mb-3 opacity-20" />
                <p className="text-base font-bold text-slate-700">No payment logs found</p>
                <p className="text-sm text-slate-400 mt-1">
                  {logsSearch || logsFromDate || logsToDate ? 'Try adjusting your filters.' : 'Payments logged against quotations and challans will appear here chronologically.'}
                </p>
              </div>
            ) : (
              <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse min-w-[1100px]">
                    <thead>
                      <tr className="bg-slate-50/80 border-b border-slate-200 text-xs uppercase font-black text-slate-500 tracking-wider">
                        <th className="py-3 px-4">Doc No</th>
                        <th className="py-3 px-4">Client Name</th>
                        <th className="py-3 px-4">Client Contact</th>
                        <th className="py-3 px-4">Contact Person Name</th>
                        <th className="py-3 px-4">Contact Person Number</th>
                        <th className="py-3 px-4">Amount</th>
                        <th className="py-3 px-4">Timestamp</th>
                        <th className="py-3 px-4">Followed Up By</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-[13px]">
                      {logsData.map(log => {
                        const amount = Number(log.payment_amount || 0);
                        const isChallanLog = (log.quotation_no || '').startsWith('CH');
                        const dateObj = log.payment_timestamp ? new Date(log.payment_timestamp) : null;
                        const formattedDate = dateObj && !isNaN(dateObj.getTime())
                          ? dateObj.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
                          : '-';
                        const formattedTime = dateObj && !isNaN(dateObj.getTime())
                          ? dateObj.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true })
                          : '';

                        return (
                          <tr key={log.id} className="hover:bg-slate-50/80 transition-colors">
                            {/* Document / Quotation No */}
                            <td className="py-3 px-4 font-bold text-slate-900 font-mono text-[13px] whitespace-nowrap">
                              <span className={`px-2 py-0.5 rounded border ${
                                isChallanLog 
                                  ? 'text-teal-800 bg-teal-50 border-teal-200 font-bold' 
                                  : 'text-indigo-800 bg-indigo-50 border-indigo-200 font-bold'
                              }`}>
                                {log.quotation_no}
                              </span>
                            </td>

                            {/* Client Name */}
                            <td className="py-3 px-4 font-bold text-slate-800 text-[13px]">
                              {log.client_name || '-'}
                            </td>

                            {/* Client Contact */}
                            <td className="py-3 px-4 font-medium text-slate-600 whitespace-nowrap text-[13px]">
                              {log.client_contact || '-'}
                            </td>

                            {/* Contact Person Name */}
                            <td className="py-3 px-4 font-semibold text-slate-800 text-[13px]">
                              {log.contact_person_name || '-'}
                            </td>

                            {/* Contact Person Number */}
                            <td className="py-3 px-4 font-medium text-slate-600 whitespace-nowrap text-[13px]">
                              {log.contact_person_number || '-'}
                            </td>

                            {/* Amount with Advance Tag */}
                            <td className="py-3 px-4 whitespace-nowrap">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="font-extrabold text-slate-900 text-sm">
                                  ₹{amount.toLocaleString('en-IN')}
                                </span>
                                {log.is_advance && (
                                  <span className="px-2 py-0.5 rounded text-[11px] font-black uppercase tracking-wider bg-amber-100 text-amber-800 border border-amber-300">
                                    Advance
                                  </span>
                                )}
                              </div>
                            </td>

                            {/* Timestamp */}
                            <td className="py-3 px-4 whitespace-nowrap">
                              <div className="font-semibold text-slate-700 text-[13px]">{formattedDate}</div>
                              {formattedTime && (
                                <div className="text-xs text-slate-400 font-medium">{formattedTime}</div>
                              )}
                            </td>

                            {/* Followed Up By */}
                            <td className="py-3 px-4 font-semibold text-slate-800 whitespace-nowrap text-[13px]">
                              {log.follow_up_by || '-'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )
          )}
        </div>

        {/* Pagination Footer */}
        {((activeTab === 'progress' && progressTotalCount > 0) || (activeTab === 'logs' && logsTotalCount > 0)) && (
          <div className="mt-2.5 flex flex-col sm:flex-row items-center justify-between gap-2 bg-white py-2 px-3.5 rounded-xl border border-slate-200/80 shadow-xs">
            <div className="text-xs text-slate-500 font-medium">
              {activeTab === 'progress' ? (
                <>
                  Showing{' '}
                  <span className="font-bold text-slate-700">
                    {Math.min((progressPage - 1) * PAGE_LIMIT + 1, progressTotalCount)}
                  </span>{' '}
                  to{' '}
                  <span className="font-bold text-slate-700">
                    {Math.min(progressPage * PAGE_LIMIT, progressTotalCount)}
                  </span>{' '}
                  of <span className="font-bold text-slate-800">{progressTotalCount}</span> {progressSubTab} entries (50 per page)
                </>
              ) : (
                <>
                  Showing{' '}
                  <span className="font-bold text-slate-700">
                    {Math.min((logsPage - 1) * PAGE_LIMIT + 1, logsTotalCount)}
                  </span>{' '}
                  to{' '}
                  <span className="font-bold text-slate-700">
                    {Math.min(logsPage * PAGE_LIMIT, logsTotalCount)}
                  </span>{' '}
                  of <span className="font-bold text-slate-800">{logsTotalCount}</span> logs (50 per page)
                </>
              )}
            </div>

            <div className="flex items-center gap-2">
              {activeTab === 'progress' ? (
                <>
                  <button
                    type="button"
                    onClick={() => setProgressPage(prev => Math.max(prev - 1, 1))}
                    disabled={progressPage <= 1 || isLoading}
                    className="px-3.5 py-1.5 rounded-lg border border-slate-200 text-sm font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1 cursor-pointer transition-all"
                  >
                    <ChevronLeft size={16} />
                    <span>Prev</span>
                  </button>

                  <span className="text-sm font-bold text-slate-700 px-2">
                    Page {progressPage} of {progressTotalPages}
                  </span>

                  <button
                    type="button"
                    onClick={() => setProgressPage(prev => Math.min(prev + 1, progressTotalPages))}
                    disabled={progressPage >= progressTotalPages || isLoading}
                    className="px-3.5 py-1.5 rounded-lg border border-slate-200 text-sm font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1 cursor-pointer transition-all"
                  >
                    <span>Next</span>
                    <ChevronRight size={16} />
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => setLogsPage(prev => Math.max(prev - 1, 1))}
                    disabled={logsPage <= 1 || isLoading}
                    className="px-3.5 py-1.5 rounded-lg border border-slate-200 text-sm font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1 cursor-pointer transition-all"
                  >
                    <ChevronLeft size={16} />
                    <span>Prev</span>
                  </button>

                  <span className="text-sm font-bold text-slate-700 px-2">
                    Page {logsPage} of {logsTotalPages}
                  </span>

                  <button
                    type="button"
                    onClick={() => setLogsPage(prev => Math.min(prev + 1, logsTotalPages))}
                    disabled={logsPage >= logsTotalPages || isLoading}
                    className="px-3.5 py-1.5 rounded-lg border border-slate-200 text-sm font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1 cursor-pointer transition-all"
                  >
                    <span>Next</span>
                    <ChevronRight size={16} />
                  </button>
                </>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Add Payment Log Modal */}
      {selectedProgressForPayment && (
        <AddPaymentLogModal
          isOpen={Boolean(selectedProgressForPayment)}
          onClose={() => setSelectedProgressForPayment(null)}
          progressData={selectedProgressForPayment}
          onSave={handleSavePaymentLog}
        />
      )}
    </div>
  );
}
