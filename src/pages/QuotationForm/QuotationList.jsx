import React, { useState, useMemo, useEffect, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Search, Plus, RotateCcw, Filter, RefreshCw, Download, Edit, Eye, Trash2, FileText, X, ChevronLeft, ChevronRight, ChevronUp, ChevronDown, Loader2, Calendar, BarChart2 } from 'lucide-react';
import DataTable from '../../components/DataTable';
import { TabSwitcher } from '../../components/StandardButtons';
import QuotationFormModal from './QuotationFormModal';
import QuotationFollowUpList from './QuotationFollowUpList';
import { getQuotations, getQuotationById, deleteQuotation, createQuotation, updateQuotation, getQuotationHistory, getQuotationCounts, getQuotationSummaryCounts } from '../../services/quotationService';
import { exportToExcel, exportToPDF } from '../../utils/exportUtils';
import useDataStore from '../../store/dataStore';

const formatDateStr = (d) => {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const getPresetDateRange = (presetKey) => {
  if (!presetKey || presetKey === 'all') {
    return { from: '', to: '' };
  }
  const today = new Date();
  const todayStr = formatDateStr(today);

  if (presetKey === 'today') {
    return { from: todayStr, to: todayStr };
  }
  if (presetKey === 'yesterday') {
    const y = new Date(today);
    y.setDate(y.getDate() - 1);
    const yStr = formatDateStr(y);
    return { from: yStr, to: yStr };
  }

  const getSubDays = (numDays) => {
    const d = new Date(today);
    d.setDate(d.getDate() - numDays);
    return formatDateStr(d);
  };

  if (presetKey === 'last3days') return { from: getSubDays(3), to: todayStr };
  if (presetKey === 'last7days') return { from: getSubDays(7), to: todayStr };
  if (presetKey === 'last15days') return { from: getSubDays(15), to: todayStr };
  if (presetKey === 'last30days') return { from: getSubDays(30), to: todayStr };

  return { from: '', to: '' };
};

export default function QuotationList({ onConvertToInvoice, onConvertToChallan, mode = 'sales' }) {
  const { quotations, setQuotations, customers, fetchCustomers } = useDataStore();
  const [isLoading, setIsLoading] = useState(false);

  const [showMobileFilters, setShowMobileFilters] = useState(false);
  const [showFormModal, setShowFormModal] = useState(false);
  const [selectedQuotation, setSelectedQuotation] = useState(null);
  const [activeTab, setActiveTab] = useState(mode === 'orders' ? 'Confirmed' : 'Active');
  const [selectedHistoryBaseNo, setSelectedHistoryBaseNo] = useState(null);
  const [isPreviewMode, setIsPreviewMode] = useState(false);

  // Date range filters state
  const [selectedPreset, setSelectedPreset] = useState('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [summaryCounts, setSummaryCounts] = useState({ total: 0, accepted: 0, rejected: 0, confirmed: 0, inProgress: 0, completed: 0 });
  const [isSummaryCollapsed, setIsSummaryCollapsed] = useState(false);

  const [filters, setFilters] = useState({
    searchQuery: ''
  });
  // Only the search box is debounced. Tab / page / page-size changes are
  // deliberate single actions and must fetch immediately.
  const [debouncedSearch, setDebouncedSearch] = useState('');

  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(50);

  const [historyData, setHistoryData] = useState([]);
  const [isHistoryLoading, setIsHistoryLoading] = useState(false);
  const [openingId, setOpeningId] = useState(null);
  const [totalResults, setTotalResults] = useState(0);
  const [tabCounts, setTabCounts] = useState({ Active: 0, 'Follow Ups': 0, Accepted: 0, Rejected: 0, Confirmed: 0, 'In Progress': 0, Completed: 0 });

  const navigate = useNavigate();
  const location = useLocation();
  const autoOpenedTargetRef = useRef(null);
  const returnToRef = useRef(null);

  // If navigated here with a target quotation to open (e.g. from Orders or Challan tabs)
  useEffect(() => {
    if (location.state?.returnTo) {
      returnToRef.current = location.state.returnTo;
    }
    const targetId = location.state?.openQuotationId;
    const targetNo = location.state?.openQuotationNo;

    if (mode !== 'sales' || (!targetId && !targetNo)) return;

    const targetKey = `${targetId || ''}_${targetNo || ''}`;
    if (autoOpenedTargetRef.current === targetKey) return;
    autoOpenedTargetRef.current = targetKey;

    const handleAutoOpen = async () => {
      try {
        let resolvedId = targetId;
        if (!resolvedId && targetNo) {
          const rawNo = String(targetNo).trim();
          const baseNo = rawNo.replace(/-R\d+$/i, '').trim();
          const list = quotations || (await getQuotations({ limit: 500 }))?.data || [];
          const exact = list.find((q) => (q.quotationNo || q.quotation_no) === rawNo);
          if (exact) {
            resolvedId = exact.id;
          } else {
            const siblings = list.filter((q) =>
              String(q.quotationNo || q.quotation_no || '').toLowerCase().startsWith(baseNo.toLowerCase())
            );
            const target = siblings.find((s) => s.latest === true) || siblings[0];
            if (target) resolvedId = target.id;
          }
        }

        if (resolvedId) {
          setOpeningId(resolvedId);
          const full = await getQuotationById(resolvedId);
          if (full) {
            setSelectedQuotation({ ...full, isRevisionMode: false });
            setIsPreviewMode(false);
            setShowFormModal(true);
          } else {
            toast.error('Quotation details could not be loaded');
          }
        } else {
          toast.error(`Quotation ${targetNo || ''} not found`);
        }
      } catch (err) {
        console.error('[QuotationList] Error auto-opening quotation from navigation:', err);
        toast.error('Failed to open quotation');
      } finally {
        setOpeningId(null);
        try {
          window.history.replaceState({}, document.title);
        } catch (_) {}
      }
    };

    handleAutoOpen();
  }, [location.state, mode]);

  const handleOpenQuotationByNumber = async (targetNo, targetId = null) => {
    try {
      let resolvedId = targetId;
      if (!resolvedId && targetNo) {
        const rawNo = String(targetNo).trim();
        const baseNo = rawNo.replace(/-R\d+$/i, '').trim();
        const list = quotations || (await getQuotations({ limit: 500 }))?.data || [];
        const exact = list.find((q) => (q.quotationNo || q.quotation_no) === rawNo);
        if (exact) {
          resolvedId = exact.id;
        } else {
          const siblings = list.filter((q) =>
            String(q.quotationNo || q.quotation_no || '').toLowerCase().startsWith(baseNo.toLowerCase())
          );
          const target = siblings.find((s) => s.latest === true) || siblings[0];
          if (target) resolvedId = target.id;
        }
      }

      if (resolvedId) {
        setOpeningId(resolvedId);
        const full = await getQuotationById(resolvedId);
        if (full) {
          setSelectedQuotation({ ...full, isRevisionMode: false });
          setIsPreviewMode(false);
          setShowFormModal(true);
        } else {
          toast.error('Quotation details could not be loaded');
        }
      } else {
        toast.error(`Quotation ${targetNo || ''} not found`);
      }
    } catch (err) {
      console.error('Error opening quotation:', err);
      toast.error('Failed to open quotation');
    } finally {
      setOpeningId(null);
    }
  };

  const handleTableScroll = (e) => {
    if (!e || !e.target) return;
    const scrollTop = e.target.scrollTop;
    if (scrollTop > 25 && !isSummaryCollapsed) {
      setIsSummaryCollapsed(true);
    } else if (scrollTop === 0 && isSummaryCollapsed) {
      setIsSummaryCollapsed(false);
    }
  };

  // Order tabs track invoiced progress: nothing invoiced -> Confirmed,
  // partly invoiced -> In Progress, fully invoiced -> Completed.
  const tabDefinitions = useMemo(() => (
    mode === 'orders'
      ? [
        { id: 'Confirmed', label: 'Confirmed' },
        { id: 'In Progress', label: 'In Progress' },
        { id: 'Completed', label: 'Completed' }
      ]
      : [
        { id: 'Active', label: 'Active' },
        { id: 'Follow Ups', label: 'Follow Ups' },
        { id: 'Accepted', label: 'Accepted' },
        { id: 'Rejected', label: 'Rejected' }
      ]
  ), [mode]);

  // Fetch quotations (Server-side paginated + Summary Cards + Tab Counts)
  const fetchQuotationsData = async () => {
    setIsLoading(true);
    try {
      if (activeTab === 'Follow Ups') {
        const [counts, summary] = await Promise.all([
          getQuotationCounts(debouncedSearch, tabDefinitions.map(t => t.id), fromDate, toDate),
          getQuotationSummaryCounts({ fromDate, toDate, searchQuery: debouncedSearch })
        ]);
        setTabCounts(counts || { Active: 0, 'Follow Ups': 0, Accepted: 0, Rejected: 0, Confirmed: 0, 'In Progress': 0, Completed: 0 });
        setSummaryCounts(summary || { total: 0, accepted: 0, rejected: 0, confirmed: 0, inProgress: 0, completed: 0 });
        setIsLoading(false);
        return;
      }

      const [{ data, count }, counts, summary] = await Promise.all([
        getQuotations({
          page: currentPage,
          limit: itemsPerPage,
          searchQuery: debouncedSearch,
          activeTab,
          fromDate,
          toDate
        }),
        getQuotationCounts(debouncedSearch, tabDefinitions.map(t => t.id), fromDate, toDate),
        getQuotationSummaryCounts({ fromDate, toDate, searchQuery: debouncedSearch })
      ]);
      setQuotations(data || []);
      setTotalResults(count || 0);
      setTabCounts(counts || { Active: 0, 'Follow Ups': 0, Accepted: 0, Rejected: 0, Confirmed: 0, 'In Progress': 0, Completed: 0 });
      setSummaryCounts(summary || { total: 0, accepted: 0, rejected: 0, confirmed: 0, inProgress: 0, completed: 0 });
    } catch (error) {
      toast.error('Failed to fetch quotations');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchCustomers();
  }, []);

  useEffect(() => {
    if (filters.searchQuery === debouncedSearch) return;
    const timer = setTimeout(() => {
      setDebouncedSearch(filters.searchQuery);
      setCurrentPage(1);
    }, 400);
    return () => clearTimeout(timer);
  }, [filters.searchQuery, debouncedSearch]);

  useEffect(() => {
    fetchQuotationsData();
  }, [currentPage, itemsPerPage, debouncedSearch, activeTab, fromDate, toDate]);

  const handlePresetChange = (presetKey) => {
    setSelectedPreset(presetKey);
    if (presetKey === 'custom') return;
    const range = getPresetDateRange(presetKey);
    setFromDate(range.from);
    setToDate(range.to);
    setCurrentPage(1);
  };

  const handleCustomFromDateChange = (val) => {
    setFromDate(val);
    setSelectedPreset('custom');
    setCurrentPage(1);
  };

  const handleCustomToDateChange = (val) => {
    setToDate(val);
    setSelectedPreset('custom');
    setCurrentPage(1);
  };

  const handleClearDateFilter = () => {
    setSelectedPreset('all');
    setFromDate('');
    setToDate('');
    setCurrentPage(1);
  };

  const handleClearFilters = () => {
    setFilters({ searchQuery: '' });
    setDebouncedSearch(''); // clear is an explicit action — don't wait out the debounce
    setSelectedPreset('all');
    setFromDate('');
    setToDate('');
    setCurrentPage(1);
    toast.success('Filters cleared');
  };

  const handleRefresh = () => {
    fetchQuotationsData();
    toast.success('Data refreshed');
  };

  const handleDelete = async (id) => {
    if (confirm('Are you sure you want to delete this quotation?')) {
      try {
        await deleteQuotation(id);
        setQuotations(prev => prev.filter(q => String(q.id) !== String(id)));
        toast.success('Quotation deleted successfully');
      } catch (error) {
        toast.error('Failed to delete quotation');
      }
    }
  };

  const getExportData = () => {
    return enrichedQuotations.map(item => [
      item.quotationNo || '-',
      item.type_of_quotation || '-',
      item.date || '-',
      item.customerName || '-',
      ...(mode === 'orders' ? [item.customerAddress || '-'] : []),
      item.state || '-',
      item.mobileNumber || '-',
      item.displaySalesPerson || '-',
      `Rs. ${Number(item.totalAmount || 0).toLocaleString('en-IN')}`,
      ...(mode === 'orders'
        ? [item.hasProgress ? `${item.pendingQty} (${item.invoicedQty}/${item.orderedQty} invoiced)` : '-']
        : []),
      item.status === 'Final' ? 'Completed' : (item.status || 'Draft')
    ]);
  };

  const exportHeaders = [
    "Quot #", "Quotation Name", "Quot Date", "Customer",
    ...(mode === 'orders' ? ["Address"] : []),
    "State", "Mobile", "Sales Person", "Amount",
    ...(mode === 'orders' ? ["Pending Qty"] : []),
    "Quot Status"
  ];

  const handleExportPdf = () => {
    exportToPDF(getExportData(), exportHeaders, 'Quotations', 'quotations');
    toast.success('Exported to PDF successfully!');
  };

  const handleExportExcel = () => {
    exportToExcel(getExportData(), exportHeaders, 'quotations');
    toast.success('Exported to Excel successfully!');
  };

  /**
   * List rows are light (no details / item lines) so a page of 50 stays small.
   * Hydrate the single record being opened before handing it to the form modal.
   */
  const openQuotation = async (item, { preview = false, revision = false } = {}) => {
    if (!item) return;
    setOpeningId(item.id);
    try {
      const full = item.isListRow ? await getQuotationById(item.id) : item;
      if (!full) {
        toast.error('Failed to load quotation');
        return;
      }
      setSelectedQuotation({ ...full, isRevisionMode: Boolean(revision) });
      setIsPreviewMode(preview);
      setShowFormModal(true);
    } catch (err) {
      toast.error('Failed to load quotation');
    } finally {
      setOpeningId(null);
    }
  };

  const handleView = (item) => openQuotation(item);

  // Filter Logic
  // Display logic
  const enrichedQuotations = useMemo(() => {
    return (Array.isArray(quotations) ? quotations : []).map(q => {
      const cust = customers.find(c =>
        (c.name === q.customerName) ||
        (c.company === q.customerName) ||
        (c.firstName && q.customerName.includes(c.firstName))
      );

      const customerKey = (q.customerName || 'Unknown Customer').trim().toUpperCase();
      const match = (q.quotationNo || '').match(/^(QUOT-\d+)(?:-R(\d+))?$/);
      let baseNo = q.quotationNo;
      let revNo = 0;
      if (match) {
        baseNo = match[1];
        revNo = match[2] ? parseInt(match[2], 10) : 0;
      }

      return {
        ...q,
        _revNo: revNo,
        _baseNo: baseNo,
        _customerKey: customerKey,
        displaySalesPerson: cust?.salesPerson || q.salesPerson
      };
    });
  }, [quotations, customers]);

  const totalPages = Math.ceil(totalResults / itemsPerPage) || 1;

  const formatDateHeader = (rawDate) => {
    if (!rawDate) return 'No Date';
    const str = String(rawDate).trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
      const [year, month, day] = str.slice(0, 10).split('-');
      return `${day}-${month}-${year}`;
    }
    if (/^\d{2}[-/]\d{2}[-/]\d{4}/.test(str)) {
      return str.replace(/\//g, '-');
    }
    return str;
  };

  const formatRevisionDate = (rev) => {
    if (rev?.created_at) {
      const d = new Date(rev.created_at);
      if (!isNaN(d.getTime())) {
        const year = d.getFullYear();
        const month = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        return `${year}-${month}-${day}`;
      }
    }
    return rev?.date || '-';
  };

  const paginatedQuotations = useMemo(() => {
    if (!Array.isArray(enrichedQuotations) || enrichedQuotations.length === 0) return [];
    // Datewise separation applies strictly to the Quotations page (mode === 'sales')
    if (mode !== 'sales') {
      return enrichedQuotations;
    }

    const result = [];
    let currentDate = null;

    enrichedQuotations.forEach(q => {
      const rawD = q.date || q.created_at || '';
      const formattedDate = formatDateHeader(rawD);
      if (formattedDate && formattedDate !== currentDate) {
        currentDate = formattedDate;
        result.push({
          isDateHeader: true,
          id: `date-header-${formattedDate}`,
          dateText: formattedDate
        });
      }
      result.push(q);
    });

    return result;
  }, [enrichedQuotations, mode]);

  const getStatusColor = (status) => {
    const colors = {
      'Active': 'bg-sky-100 text-sky-700',
      'Accepted': 'bg-emerald-100 text-emerald-700',
      'Rejected': 'bg-rose-100 text-rose-700',
      'In Progress': 'bg-amber-100 text-amber-700',
      'Completed': 'bg-indigo-100 text-indigo-700',
      'Final': 'bg-indigo-100 text-indigo-700' // Backward compatibility
    };
    return colors[status] || 'bg-slate-100 text-slate-700';
  };


  const isOrdersMode = mode === 'orders';

  const tableHeaders = isOrdersMode
    ? [
      "Quot #", "Quotation Name", "Quot Date", "Customer", "Address", "State",
      "Mobile", "Sales Person", "Amount", "Pending Qty", "Quot Status", "Actions"
    ]
    : [
      "Quot #", "Quotation Name", "Quot Date", "Customer", "State",
      "Mobile", "Sales Person", "Amount", "Quot Status", "Actions"
    ];

  // Pending is quoted qty minus invoiced qty. Orders saved before invoiced
  // tracking existed have no summary, so show '-' instead of a misleading 0.
  const renderPendingCell = (item) => (
    <td key="pending" className="px-4 py-3 text-center whitespace-nowrap">
      {item.hasProgress ? (
        <>
          <span className={`inline-block px-2.5 py-1 rounded text-[12px] font-black ${item.pendingQty > 0 ? 'bg-amber-100 text-amber-700' : 'bg-emerald-100 text-emerald-700'
            }`}>
            {item.pendingQty}
          </span>
          <div className="text-[10px] text-slate-400 font-bold mt-0.5">
            {item.invoicedQty}/{item.orderedQty} inv
          </div>
        </>
      ) : (
        <span className="text-[13px] text-slate-400 font-bold">-</span>
      )}
    </td>
  );

  const renderRow = (item, idx) => {
    if (item.isDateHeader) {
      return (
        <tr key={item.id} className="bg-slate-50/90 border-y border-slate-200/80">
          <td colSpan={tableHeaders.length} className="px-4 py-2 text-left font-bold text-slate-700 text-xs tracking-wide uppercase">
            <div className="inline-flex items-center gap-2 bg-white border border-slate-200/80 px-2.5 py-1 rounded-lg shadow-xs">
              <Calendar size={13} className="text-sky-600" />
              <span>{item.dateText}</span>
            </div>
          </td>
        </tr>
      );
    }

    return (
      <tr
        key={item.id || idx}
        onClick={() => handleView(item)}
        className={`${openingId === item.id ? 'bg-sky-50/90 border-sky-200 ring-1 ring-sky-300' : 'hover:bg-sky-50/50 border-b border-slate-100'} transition-colors cursor-pointer`}
      >
        <td className="px-4 py-3 text-center text-[14px] text-sky-700 font-bold whitespace-nowrap">
          <div className="flex items-center justify-center gap-1.5">
            {openingId === item.id && (
              <Loader2 size={13} className="animate-spin text-sky-600 flex-shrink-0" />
            )}
            {isOrdersMode ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  navigate('/ims/sales', {
                    state: {
                      openQuotationNo: item.quotationNo || item._baseNo,
                      openQuotationId: item.id
                    }
                  });
                }}
                className="text-sky-700 font-bold hover:text-sky-950 hover:underline cursor-pointer transition-all duration-150 inline-flex items-center gap-1.5"
                title={`Open Quotation ${item.quotationNo || item._baseNo} in Quotation view`}
              >
                <span className="inline-block px-2.5 py-0.5 rounded-lg bg-sky-50 text-sky-700 border border-sky-200/80 font-mono text-xs font-bold tracking-wide">
                  {item._baseNo || item.quotationNo || '-'}
                </span>
                {item._revNo > 0 && (
                  <span className="text-[10px] font-black px-1.5 py-0.5 rounded bg-sky-100 text-sky-700 tracking-wide">
                    R{item._revNo}
                  </span>
                )}
              </button>
            ) : (
              <>
                <span className="inline-block px-2.5 py-0.5 rounded-lg bg-sky-50 text-sky-700 border border-sky-200/80 font-mono text-xs font-bold tracking-wide">
                  {item._baseNo || item.quotationNo || '-'}
                </span>
                {item._revNo > 0 && (
                  <span className="text-[10px] font-black px-1.5 py-0.5 rounded bg-sky-100 text-sky-700 tracking-wide">
                    R{item._revNo}
                  </span>
                )}
              </>
            )}
          </div>
        </td>
        <td className="px-4 py-3 text-center text-[13px] text-slate-700 font-semibold whitespace-nowrap">{item.type_of_quotation || '-'}</td>
        <td className="px-4 py-3 text-center text-[14px] text-slate-700 font-bold whitespace-nowrap">
          {item.date ? (/^\d{4}-\d{2}-\d{2}$/.test(item.date) ? item.date.split('-').reverse().join('-') : item.date) : '-'}
        </td>
        <td className="px-6 py-4 text-center text-[15px] font-black text-slate-900 whitespace-nowrap min-w-[250px]">{item.customerName || '-'}</td>
        {isOrdersMode && (
          <td className="px-4 py-3 text-center text-[13px] text-slate-700 font-medium whitespace-nowrap max-w-[220px] truncate" title={item.customerAddress || '-'}>
            {item.customerAddress || '-'}
          </td>
        )}
        <td className="px-4 py-3 text-center text-[14px] font-bold text-slate-800 whitespace-nowrap">{item.state || '-'}</td>
        <td className="px-4 py-3 text-center text-[14px] font-bold text-slate-800 whitespace-nowrap">{item.mobileNumber || '-'}</td>
        <td className="px-4 py-3 text-center text-[14px] font-bold text-slate-800 whitespace-nowrap">{item.displaySalesPerson || '-'}</td>
        <td className="px-4 py-3 text-center text-[16px] text-emerald-700 font-black whitespace-nowrap">₹{Number(item.totalAmount || 0).toLocaleString('en-IN')}</td>
        {isOrdersMode && renderPendingCell(item)}
        <td className="px-4 py-3 text-center whitespace-nowrap text-sm">
          <span className={`px-3 py-1 rounded text-[11px] uppercase font-black tracking-wider shadow-sm ${getStatusColor(item.status)}`}>
            {item.status === 'Final' ? 'Completed' : (item.status || 'Draft')}
          </span>
        </td>
        <td className="px-4 py-3 text-left whitespace-nowrap flex items-center justify-start gap-2">
          {openingId === item.id ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold text-sky-700 bg-sky-100/90 border border-sky-300 animate-pulse shadow-sm">
              <Loader2 size={13} className="animate-spin text-sky-600" />
              Opening...
            </span>
          ) : (
            <>
              {activeTab === 'Active' && (
                <>
                  <button
                    onClick={(e) => { e.stopPropagation(); openQuotation(item, { preview: true }); }}
                    className="px-3 py-1 bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 hover:border-slate-400 rounded text-[11px] font-bold transition shadow-sm"
                  >
                    Preview
                  </button>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      handleOpenHistory(item._baseNo);
                    }}
                    className="px-3 py-1 bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 hover:border-slate-400 rounded text-[11px] font-bold transition shadow-sm"
                  >
                    Versions
                  </button>
                  <button
                    onClick={(e) => { e.stopPropagation(); openQuotation(item, { revision: true }); }}
                    className="px-3 py-1 bg-sky-600 text-white hover:bg-sky-700 rounded border border-sky-700 text-[11px] font-bold transition shadow-sm"
                  >
                    Revise
                  </button>
                </>
              )}
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  handleDelete(item.id);
                }}
                className="p-1 ml-1 bg-red-50 text-red-600 hover:bg-red-500 hover:text-white rounded transition shadow-sm"
                title="Delete"
              >
                <Trash2 size={14} />
              </button>
            </>
          )}
        </td>
      </tr>
    );
  };

  const renderCard = (item, idx) => {
    if (item.isDateHeader) {
      return (
        <div key={item.id} className="px-3.5 py-2 bg-slate-50 border border-slate-200/80 text-slate-700 font-bold text-xs rounded-xl tracking-wide uppercase flex items-center gap-2 shadow-xs my-1.5">
          <Calendar size={14} className="text-sky-600" />
          <span>{item.dateText}</span>
        </div>
      );
    }

    return (
      <div
        key={item.id || idx}
        onClick={() => handleView(item)}
        className="bg-white rounded-xl border border-slate-100 shadow-sm p-4 space-y-3 transition-all hover:shadow-md hover:border-sky-100 cursor-pointer"
      >
      <div className="flex justify-between items-center pb-2 border-b border-slate-50">
        <div className="flex items-center gap-2">
          {openingId === item.id ? (
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-bold text-sky-700 bg-sky-100 border border-sky-300 animate-pulse">
              <Loader2 size={11} className="animate-spin text-sky-600" />
              Opening...
            </span>
          ) : isOrdersMode ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                navigate('/ims/sales', {
                  state: {
                    openQuotationNo: item.quotationNo || item._baseNo,
                    openQuotationId: item.id
                  }
                });
              }}
              className="text-[10px] font-bold text-sky-700 hover:text-sky-950 hover:underline cursor-pointer transition-all duration-150"
              title={`Open Quotation ${item.quotationNo || item._baseNo} in Quotation view`}
            >
              #{item._baseNo || item.quotationNo}
            </button>
          ) : (
            <span className="text-[10px] font-bold text-sky-600">
              #{item._baseNo || item.quotationNo}
            </span>
          )}
          <span className={`px-2 py-0.5 rounded text-[9px] uppercase font-black ${getStatusColor(item.status)}`}>
            {item.status === 'Final' ? 'Completed' : (item.status || 'Draft')}
          </span>
        </div>
        <div className="flex gap-2">
          <button
            onClick={(e) => {
              e.stopPropagation();
              handleOpenHistory(item._baseNo);
            }}
            className="px-2 py-1 bg-slate-100 text-slate-600 text-[10px] font-bold uppercase rounded hover:bg-sky-100 hover:text-sky-700 transition flex items-center gap-1"
          >
            <RotateCcw size={10} /> History
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation();
              handleDelete(item.id);
            }}
            className="p-1.5 bg-red-50 text-red-600 rounded hover:bg-red-500 hover:text-white transition"
          >
            <Trash2 size={12} />
          </button>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-y-2 text-xs">
        <div><span className="text-slate-400 block text-[10px] uppercase font-bold">Customer</span> <span className="font-semibold text-slate-800">{item.customerName}</span></div>
        <div><span className="text-slate-400 block text-[10px] uppercase font-bold">Quotation Name</span> <span className="font-semibold text-slate-800">{item.type_of_quotation || '-'}</span></div>
        <div><span className="text-slate-400 block text-[10px] uppercase font-bold">Sales Person</span> <span className="text-slate-600">{item.displaySalesPerson}</span></div>
        <div><span className="text-slate-400 block text-[10px] uppercase font-bold">Amount</span> <span className="font-bold text-emerald-600">₹{Number(item.totalAmount || 0).toLocaleString('en-IN')}</span></div>
        {isOrdersMode && (
          <div>
            <span className="text-slate-400 block text-[10px] uppercase font-bold">Pending Qty</span>
            {item.hasProgress ? (
              <span className={`font-bold ${item.pendingQty > 0 ? 'text-amber-600' : 'text-emerald-600'}`}>
                {item.pendingQty} <span className="text-slate-400 font-semibold">({item.invoicedQty}/{item.orderedQty} inv)</span>
              </span>
            ) : (
              <span className="text-slate-400 font-bold">-</span>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

  const handleOpenHistory = async (baseNo) => {
    setSelectedHistoryBaseNo(baseNo);
    setIsHistoryLoading(true);
    try {
      const history = await getQuotationHistory(baseNo);
      setHistoryData(history);
    } catch (err) {
      toast.error('Failed to load history');
    } finally {
      setIsHistoryLoading(false);
    }
  };

  return (
    <div className="p-0 sm:p-2 md:p-6 flex flex-col h-full min-h-0 space-y-3">

      {/* Box 1: Summary Cards & Date Filter Box */}
      <div className={`transition-all duration-300 ease-in-out transform origin-top flex-shrink-0 ${
        isSummaryCollapsed 
          ? 'max-h-0 opacity-0 scale-y-95 overflow-hidden mb-0 pointer-events-none border-0 p-0' 
          : 'max-h-[600px] opacity-100 scale-y-100 bg-white p-4 rounded-2xl border border-slate-200 shadow-sm space-y-3'
      }`}>
        {!isSummaryCollapsed && (
          <>
            {/* Section Header & Date Range Filter Toolbar */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="p-2 bg-sky-50 text-sky-600 rounded-xl">
                  <FileText size={18} />
                </div>
                <div>
                  <h2 className="text-sm font-black text-slate-800 tracking-tight">Quotations Summary</h2>
                  <p className="text-[11px] text-slate-400 font-medium">Highlights & cumulative performance overview</p>
                </div>
              </div>

              {/* Date Range Controls */}
              <div className="flex flex-wrap items-center gap-2">
                {/* Preset Dropdown */}
                <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 shadow-sm">
                  <Calendar size={14} className="text-slate-400" />
                  <select
                    value={selectedPreset}
                    onChange={(e) => handlePresetChange(e.target.value)}
                    className="bg-transparent text-xs font-bold text-slate-700 outline-none cursor-pointer"
                  >
                    <option value="all">All Time</option>
                    <option value="today">Today</option>
                    <option value="yesterday">Yesterday</option>
                    <option value="last3days">Last 3 Days</option>
                    <option value="last7days">Last 7 Days</option>
                    <option value="last15days">Last 15 Days</option>
                    <option value="last30days">Last 30 Days</option>
                    <option value="custom">Custom Range</option>
                  </select>
                </div>

                {/* From Date */}
                <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 shadow-sm">
                  <span className="text-[10px] font-bold uppercase text-slate-400">From</span>
                  <input
                    type="date"
                    value={fromDate}
                    onChange={(e) => handleCustomFromDateChange(e.target.value)}
                    className="bg-transparent text-xs font-semibold text-slate-700 outline-none cursor-pointer"
                  />
                </div>

                {/* To Date */}
                <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 shadow-sm">
                  <span className="text-[10px] font-bold uppercase text-slate-400">To</span>
                  <input
                    type="date"
                    value={toDate}
                    onChange={(e) => handleCustomToDateChange(e.target.value)}
                    className="bg-transparent text-xs font-semibold text-slate-700 outline-none cursor-pointer"
                  />
                </div>

                {(fromDate || toDate || selectedPreset !== 'all') && (
                  <button
                    onClick={handleClearDateFilter}
                    className="p-1.5 bg-rose-50 text-rose-600 hover:bg-rose-100 border border-rose-200 rounded-xl transition text-xs font-bold"
                    title="Clear Date Filter"
                  >
                    <X size={14} />
                  </button>
                )}

                <button
                  onClick={() => setIsSummaryCollapsed(true)}
                  className="p-1.5 bg-slate-100 text-slate-600 hover:bg-slate-200 rounded-xl transition text-xs font-bold flex items-center gap-1"
                  title="Collapse Summary Box"
                >
                  <ChevronUp size={16} />
                </button>
              </div>
            </div>

            {/* Light Color Summary Cards Grid - Compact */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
              {/* 1. Total Quotations */}
              <div className="bg-slate-50/70 border border-slate-200/80 px-3.5 py-3 rounded-xl shadow-sm transition-all hover:shadow-md hover:border-slate-300 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <span className="text-[10px] uppercase tracking-wider font-extrabold text-slate-600 block truncate">Total</span>
                  <span className="text-[10px] text-slate-400 font-medium block truncate mt-0.5">Generated</span>
                </div>
                <div className="text-2xl font-black text-slate-800 flex-shrink-0">{summaryCounts.total}</div>
              </div>

              {/* 2. Accepted */}
              <div className="bg-emerald-50/50 border border-emerald-200/80 px-3.5 py-3 rounded-xl shadow-sm transition-all hover:shadow-md hover:border-emerald-300 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <span className="text-[10px] uppercase tracking-wider font-extrabold text-emerald-700 block truncate">Accepted</span>
                  <span className="text-[10px] text-emerald-600/80 font-medium block truncate mt-0.5">Passed</span>
                </div>
                <div className="text-2xl font-black text-emerald-700 flex-shrink-0">{summaryCounts.accepted}</div>
              </div>

              {/* 3. Rejected */}
              <div className="bg-rose-50/50 border border-rose-200/80 px-3.5 py-3 rounded-xl shadow-sm transition-all hover:shadow-md hover:border-rose-300 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <span className="text-[10px] uppercase tracking-wider font-extrabold text-rose-700 block truncate">Rejected</span>
                  <span className="text-[10px] text-rose-600/80 font-medium block truncate mt-0.5">Status</span>
                </div>
                <div className="text-2xl font-black text-rose-700 flex-shrink-0">{summaryCounts.rejected}</div>
              </div>

              {/* 4. Confirmed */}
              <div className="bg-sky-50/50 border border-sky-200/80 px-3.5 py-3 rounded-xl shadow-sm transition-all hover:shadow-md hover:border-sky-300 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <span className="text-[10px] uppercase tracking-wider font-extrabold text-sky-700 block truncate">Confirmed</span>
                  <span className="text-[10px] text-sky-600/80 font-medium block truncate mt-0.5">Passed</span>
                </div>
                <div className="text-2xl font-black text-sky-700 flex-shrink-0">{summaryCounts.confirmed}</div>
              </div>

              {/* 5. In Progress */}
              <div className="bg-amber-50/50 border border-amber-200/80 px-3.5 py-3 rounded-xl shadow-sm transition-all hover:shadow-md hover:border-amber-300 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <span className="text-[10px] uppercase tracking-wider font-extrabold text-amber-700 block truncate">In Progress</span>
                  <span className="text-[10px] text-amber-600/80 font-medium block truncate mt-0.5">Active</span>
                </div>
                <div className="text-2xl font-black text-amber-700 flex-shrink-0">{summaryCounts.inProgress}</div>
              </div>

              {/* 6. Completed */}
              <div className="bg-indigo-50/50 border border-indigo-200/80 px-3.5 py-3 rounded-xl shadow-sm transition-all hover:shadow-md hover:border-indigo-300 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <span className="text-[10px] uppercase tracking-wider font-extrabold text-indigo-700 block truncate">Completed</span>
                  <span className="text-[10px] text-indigo-600/80 font-medium block truncate mt-0.5">Invoiced</span>
                </div>
                <div className="text-2xl font-black text-indigo-700 flex-shrink-0">{summaryCounts.completed}</div>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Box 2: Quotations Table Box */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex-1 min-h-0 flex flex-col space-y-4 overflow-hidden">
        {/* Header Filters & Add Button - Single Row */}
        <div className="flex flex-col lg:flex-row lg:flex-nowrap justify-between items-stretch lg:items-center gap-2 w-full">
          <div className="flex flex-col lg:flex-row lg:flex-nowrap flex-1 w-full gap-2 items-stretch lg:items-center">

            {isSummaryCollapsed && (
              <button
                onClick={() => setIsSummaryCollapsed(false)}
                className="flex items-center gap-1.5 bg-sky-50 text-sky-700 hover:bg-sky-100 border border-sky-200 rounded-xl px-3 h-[38px] transition-colors shadow-sm text-xs font-bold flex-shrink-0"
                title="Show Summary Cards"
              >
                <BarChart2 size={15} /> <span className="hidden sm:inline">Show Summary</span>
              </button>
            )}

            <div className="flex items-center gap-2 w-full lg:w-auto lg:flex-[1.5]">
              <div className="flex-1 w-full relative min-w-[160px]">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
                <input
                  type="text"
                  placeholder="Search quotations..."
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
              {mode !== 'orders' && (
                <button
                  onClick={() => {
                    setSelectedQuotation(null);
                    setShowFormModal(true);
                  }}
                  className="lg:hidden flex items-center justify-center bg-sky-600 text-white rounded-xl h-[36px] w-[36px] flex-shrink-0 shadow-sm active:scale-95"
                  title="Add Quotation"
                >
                  <Plus size={16} />
                </button>
              )}
              <button
                onClick={handleClearFilters}
                className="lg:hidden flex items-center justify-center bg-slate-50 text-slate-500 border border-slate-200 rounded-xl h-[36px] w-[36px] flex-shrink-0 shadow-sm active:scale-95"
                title="Clear Filters"
              >
                <RotateCcw size={14} />
              </button>
            </div>

            <div className="flex flex-wrap lg:flex-nowrap items-center gap-1.5 w-full lg:w-auto overflow-visible justify-start lg:justify-end">
              <button
                onClick={handleRefresh}
                className="flex items-center justify-center gap-1.5 bg-white text-slate-600 hover:bg-slate-50 border border-slate-200 rounded-xl px-3 h-[36px] transition-colors shadow-sm text-xs font-semibold whitespace-nowrap flex-shrink-0"
                title="Refresh"
              >
                <RefreshCw size={14} /> <span>Refresh</span>
              </button>

              {/* Custom Pagination */}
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
                  {totalResults > 0 ? ((currentPage - 1) * itemsPerPage) + 1 : 0}-{Math.min(currentPage * itemsPerPage, totalResults)} of {totalResults}
                </span>
                <button
                  onClick={() => setCurrentPage(c => c - 1)}
                  disabled={currentPage === 1}
                  className="p-1 bg-white border border-slate-200 rounded-lg disabled:opacity-40 hover:bg-slate-100 text-sky-600"
                >
                  <ChevronLeft size={13} />
                </button>
                <span className="text-[11px] font-bold text-slate-600 px-1 whitespace-nowrap">{currentPage} / {totalPages || 1}</span>
                <button
                  onClick={() => setCurrentPage(c => c + 1)}
                  disabled={currentPage === totalPages || totalPages === 0}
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

          {mode !== 'orders' && (
            <button
              onClick={() => {
                setSelectedQuotation(null);
                setShowFormModal(true);
              }}
              className="hidden lg:flex bg-sky-600 hover:bg-sky-700 text-white rounded-xl items-center justify-center gap-1.5 transition shadow-sm shadow-sky-600/20 h-[36px] px-3.5 flex-shrink-0 text-xs font-semibold whitespace-nowrap active:scale-95"
              title="Add Quotation"
            >
              <Plus size={15} /> Quotation Form
            </button>
          )}
        </div>

        {/* Main DataTable Container */}
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          {activeTab === 'Follow Ups' ? (
            <div className="flex flex-col h-full">
              <div className="pb-2">
                <TabSwitcher
                  activeTab={activeTab}
                  onTabChange={(tab) => { setActiveTab(tab); setCurrentPage(1); }}
                  tabs={tabDefinitions.map(t => ({ ...t, count: tabCounts[t.id] || 0 }))}
                />
              </div>
              <QuotationFollowUpList
                searchQuery={debouncedSearch}
                onOpenQuotation={handleOpenQuotationByNumber}
              />
            </div>
          ) : isLoading ? (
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
              headerLeft={
                <TabSwitcher
                  activeTab={activeTab}
                  onTabChange={(tab) => { setActiveTab(tab); setCurrentPage(1); }}
                  tabs={tabDefinitions.map(t => ({ ...t, count: tabCounts[t.id] || 0 }))}
                />
              }
              headers={tableHeaders}
              data={paginatedQuotations}
              renderRow={renderRow}
              renderCard={renderCard}
              minWidth="1000px"
              currentPage={currentPage}
              totalPages={totalPages}
              itemsPerPage={itemsPerPage}
              onPageChange={setCurrentPage}
              onItemsPerPageChange={(val) => { setItemsPerPage(val); setCurrentPage(1); }}
              totalResults={totalResults}
              itemsPerPageOptions={[20, 50, 100]}
              hidePagination={true}
              onTableScroll={handleTableScroll}
            />
          )}
        </div>
      </div>

      {/* Pop-up Form Modal */}
      {showFormModal && (
        <QuotationFormModal
          isOpen={showFormModal}
          initialData={selectedQuotation}
          defaultToPrintPreview={isPreviewMode}
          mode={mode}
          activeOrderTab={activeTab}
          hideAcceptReject={isOrdersMode}
          onAddNewQuotation={() => {
            setSelectedQuotation(null);
            setIsPreviewMode(false);
          }}
          onClose={() => {
            setShowFormModal(false);
            setSelectedQuotation(null);
            setIsPreviewMode(false);
            const returnTo = returnToRef.current || location.state?.returnTo;
            if (returnTo) {
              returnToRef.current = null;
              navigate(returnTo.path || '/ims/clients', {
                state: returnTo.state
              });
            }
          }}
          onSave={(savedQuotation, closeModal = true) => {
            if (selectedQuotation) {
              setQuotations(prev => {
                const savedBase = (savedQuotation.quotationNo || savedQuotation.quotation_no || '').replace(/-R\d+$/i, '').trim();
                const existingIndex = prev.findIndex(q => {
                  if (String(q.id) === String(savedQuotation.id)) return true;
                  if (selectedQuotation && String(q.id) === String(selectedQuotation.id)) return true;
                  const qBase = (q.quotationNo || q.quotation_no || q._baseNo || '').replace(/-R\d+$/i, '').trim();
                  return Boolean(qBase && savedBase && qBase === savedBase);
                });

                if (existingIndex !== -1) {
                  const newArr = [...prev];
                  newArr[existingIndex] = savedQuotation;
                  // If status changed, also synchronize the status of any sibling versions currently in state
                  if (savedQuotation.status) {
                    for (let i = 0; i < newArr.length; i++) {
                      const curBase = (newArr[i].quotationNo || newArr[i].quotation_no || newArr[i]._baseNo || '').replace(/-R\d+$/i, '').trim();
                      if (curBase === savedBase) {
                        newArr[i] = { ...newArr[i], status: savedQuotation.status };
                      }
                    }
                  }
                  return newArr;
                }
                return [...prev, savedQuotation];
              });
              // Do not show double toast for Accept since QuotationFormModal handles it
              if (closeModal) toast.success('Quotation updated successfully');
            } else {
              setQuotations(prev => [...prev, savedQuotation]);
              if (closeModal) toast.success('Quotation saved successfully');
            }
            if (closeModal) {
              setShowFormModal(false);
              setSelectedQuotation(null);
            } else {
              // Keep modal open but update selectedQuotation so initialData has the saved id
              setSelectedQuotation({ ...savedQuotation, isRevisionMode: false });
            }
          }}
          onConvertToInvoice={onConvertToInvoice}
          onConvertToChallan={onConvertToChallan}
          onDelete={async (id) => {
            await handleDelete(id);
            setShowFormModal(false);
            setSelectedQuotation(null);
          }}
          onCopy={async (copiedData) => {
            try {
              const created = await createQuotation(copiedData);
              setQuotations(prev => [...prev, created]);
              toast.success('Quotation copied successfully');
              setSelectedQuotation(created);
            } catch (err) {
              toast.error('Failed to copy quotation');
            }
          }}
        />
      )}

      {/* Full-Screen / Centered "Opening..." Indicator */}
      {openingId && (
        <div className="fixed inset-0 bg-slate-900/30 backdrop-blur-[2px] z-[9990] flex items-center justify-center p-4 animate-in fade-in duration-150 pointer-events-auto">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl px-6 py-4 flex items-center gap-3.5 animate-in zoom-in-95 duration-150">
            <Loader2 size={24} className="animate-spin text-sky-600 flex-shrink-0" />
            <div className="flex flex-col">
              <span className="text-sm font-bold text-slate-800">Opening...</span>
              <span className="text-[11px] text-slate-500 font-medium">Loading items and quotation details</span>
            </div>
          </div>
        </div>
      )}

      {/* History Modal */}
      {selectedHistoryBaseNo && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4 md:py-12 md:px-8">
          <div className="bg-white rounded-2xl w-full max-w-2xl shadow-xl overflow-hidden flex flex-col max-h-[80vh] my-auto">
            <div className="flex items-center justify-between p-5 md:px-6 border-b border-slate-200 bg-slate-50/50">
              <h3 className="text-lg font-bold text-slate-800 flex items-center gap-2">
                <RotateCcw className="text-sky-600" size={20} />
                Quotations — {selectedHistoryBaseNo}
              </h3>
              <button
                onClick={() => {
                  setSelectedHistoryBaseNo(null);
                  setHistoryData([]);
                }}
                className="p-2 hover:bg-slate-200 rounded-lg transition-colors"
              >
                <X size={20} className="text-slate-500" />
              </button>
            </div>
            <div className="p-6 bg-slate-50/30 overflow-y-auto space-y-4">
              {isHistoryLoading ? (
                <div className="text-center p-6 text-slate-500 font-medium animate-pulse">Loading history...</div>
              ) : historyData.length === 0 ? (
                <div className="text-center p-6 text-slate-500 font-medium">No history found.</div>
              ) : (
                historyData.map((rev, index) => (
                  <div key={rev.id} className="border border-slate-200 bg-white rounded-xl p-5 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 hover:border-sky-300 hover:shadow-md transition-all shadow-sm">
                    <div>
                      <div className="flex items-center gap-3 mb-2">
                        <span className="text-[16px] font-black text-sky-800">
                          {selectedHistoryBaseNo || (rev.quotationNo ? rev.quotationNo.split('-R')[0] : rev.quotationNo)}
                        </span>
                        <span className={`text-[10px] px-2.5 py-0.5 rounded-full font-bold tracking-wider ${(rev.latest !== undefined ? rev.latest : index === 0) ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>
                          {(rev.latest !== undefined ? rev.latest : index === 0) ? 'LATEST' : 'PREVIOUS'}
                        </span>
                      </div>
                      <div className="text-xs text-slate-500 flex flex-col gap-1 mt-2">
                        <div className="flex flex-wrap gap-x-3 gap-y-1">
                          <span>Amount: <span className="font-bold text-slate-700 text-[13px]">₹{Number(rev.totalAmount || 0).toLocaleString('en-IN')}</span></span>
                          <span className="text-slate-300">|</span>
                          <span>Date: <span className="font-semibold text-slate-600">{formatRevisionDate(rev)}</span></span>
                          <span className="text-slate-300">|</span>
                          <span>Customer: <span className="font-semibold text-slate-600">{rev.customerName}</span></span>
                        </div>
                        <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] items-center">
                          <span>Quot. Person: <span className="font-semibold text-slate-600">{rev.quortPerson || rev.salesPerson || '-'}</span></span>
                          <span className="text-slate-300">|</span>
                          <span className="text-[13px] text-slate-800 font-bold">Quotation Name: <span className="font-black text-sky-800">{rev.type_of_quotation || 'Standard'}</span></span>
                        </div>
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <button
                        onClick={() => {
                          setSelectedHistoryBaseNo(null);
                          openQuotation(rev);
                        }}
                        className="px-4 py-1.5 bg-white border border-slate-200 hover:border-emerald-200 hover:bg-emerald-50 text-slate-700 hover:text-emerald-700 rounded-lg text-sm font-bold transition-all shadow-sm flex items-center gap-2 whitespace-nowrap"
                      >
                        <FileText size={16} /> Open
                      </button>
                      <button
                        onClick={() => {
                          setSelectedHistoryBaseNo(null);
                          openQuotation(rev, { preview: true });
                        }}
                        className="px-4 py-1.5 bg-white border border-slate-200 hover:border-sky-200 hover:bg-sky-50 text-slate-700 hover:text-sky-700 rounded-lg text-sm font-bold transition-all shadow-sm flex items-center gap-2 whitespace-nowrap"
                      >
                        <Eye size={16} /> Preview
                      </button>
                      <button
                        onClick={() => {
                          setSelectedHistoryBaseNo(null);
                          openQuotation(rev, { revision: true });
                        }}
                        className="px-4 py-1.5 bg-white border border-slate-200 hover:border-amber-200 hover:bg-amber-50 text-slate-700 hover:text-amber-700 rounded-lg text-sm font-bold transition-all shadow-sm flex items-center gap-2 whitespace-nowrap"
                      >
                        <RotateCcw size={16} /> Revise
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
