import React, { useState, useEffect, useCallback } from 'react';
import { Search, Plus, Calendar, Filter, ChevronLeft, ChevronRight, UserCheck, Loader2, RefreshCw, Phone, MapPin, Building, Compass, FileText, Edit2, Trash2, Clock, CheckCircle2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { getClientWalkIns, deleteClientWalkIn } from '../../services/clientWalkInService';
import ClientWalkInFormModal from './ClientWalkInFormModal';

export default function ClientWalkInList() {
  const [walkIns, setWalkIns] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [datePreset, setDatePreset] = useState('All Time');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [page, setPage] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState(null);
  const [deletingId, setDeletingId] = useState(null);

  // Helper to format Date objects to YYYY-MM-DD string
  const formatDateStr = (dateObj) => {
    const year = dateObj.getFullYear();
    const month = String(dateObj.getMonth() + 1).padStart(2, '0');
    const day = String(dateObj.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  // Helper to calculate date range based on preset selection
  const handlePresetChange = (preset) => {
    setDatePreset(preset);
    setPage(1);

    const today = new Date();
    if (preset === 'Today') {
      const dateStr = formatDateStr(today);
      setFromDate(dateStr);
      setToDate(dateStr);
    } else if (preset === 'Yesterday') {
      const yest = new Date(today);
      yest.setDate(today.getDate() - 1);
      const dateStr = formatDateStr(yest);
      setFromDate(dateStr);
      setToDate(dateStr);
    } else if (preset === 'Last 3 Days') {
      const past = new Date(today);
      past.setDate(today.getDate() - 2);
      setFromDate(formatDateStr(past));
      setToDate(formatDateStr(today));
    } else if (preset === 'Last 7 Days') {
      const past = new Date(today);
      past.setDate(today.getDate() - 6);
      setFromDate(formatDateStr(past));
      setToDate(formatDateStr(today));
    } else if (preset === 'Last 15 Days') {
      const past = new Date(today);
      past.setDate(today.getDate() - 14);
      setFromDate(formatDateStr(past));
      setToDate(formatDateStr(today));
    } else if (preset === 'Last 30 Days') {
      const past = new Date(today);
      past.setDate(today.getDate() - 29);
      setFromDate(formatDateStr(past));
      setToDate(formatDateStr(today));
    } else if (preset === 'All Time') {
      setFromDate('');
      setToDate('');
    }
  };

  // Fetch walk-in records from service
  const fetchWalkIns = useCallback(async () => {
    setLoading(true);
    try {
      const res = await getClientWalkIns({
        page,
        limit: 50,
        searchQuery,
        fromDate,
        toDate
      });

      setWalkIns(res.data || []);
      setTotalCount(res.totalCount || 0);
      setTotalPages(res.totalPages || 1);
    } catch (err) {
      console.error('Error in fetchWalkIns:', err);
    } finally {
      setLoading(false);
    }
  }, [page, searchQuery, fromDate, toDate]);

  useEffect(() => {
    fetchWalkIns();
  }, [fetchWalkIns]);

  const handleCreateNew = () => {
    setEditingRecord(null);
    setIsModalOpen(true);
  };

  const handleEdit = (record) => {
    setEditingRecord(record);
    setIsModalOpen(true);
  };

  const handleDelete = async (record) => {
    if (!window.confirm(`Are you sure you want to delete walk-in visit "${record.visit_id}" for ${record.name}?`)) {
      return;
    }

    setDeletingId(record.id);
    try {
      const res = await deleteClientWalkIn(record.id);
      if (res.success) {
        toast.success(`Walk-in record ${record.visit_id} deleted successfully`);
        fetchWalkIns();
      } else {
        toast.error('Failed to delete walk-in record');
      }
    } catch (err) {
      console.error('Error deleting record:', err);
      toast.error('An error occurred while deleting.');
    } finally {
      setDeletingId(null);
    }
  };

  // Group fetched records by date of visit (visit_date)
  const groupedWalkIns = walkIns.reduce((acc, item) => {
    const dateKey = item.visit_date || 'Unknown Date';
    if (!acc[dateKey]) {
      acc[dateKey] = [];
    }
    acc[dateKey].push(item);
    return acc;
  }, {});

  // Format Date Header for UI display (e.g. 2026-09-25 -> Friday, 25 Sep 2026)
  const formatHeaderDate = (dateStr) => {
    if (!dateStr || dateStr === 'Unknown Date') return 'Unknown Date';
    try {
      const [y, m, d] = dateStr.split('-');
      const dateObj = new Date(parseInt(y), parseInt(m) - 1, parseInt(d));
      return dateObj.toLocaleDateString('en-US', {
        weekday: 'long',
        year: 'numeric',
        month: 'short',
        day: 'numeric'
      });
    } catch {
      return dateStr;
    }
  };

  return (
    <div className="w-full space-y-3 flex flex-col h-full min-h-0">
      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 shrink-0">
        <div className="bg-white px-4 py-3 rounded-2xl border border-sky-200/80 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-[10px] font-bold text-sky-700 uppercase tracking-wider">Total Walk-Ins</p>
            <p className="text-2xl font-black text-slate-800">{walkIns.length}</p>
          </div>
          <div className="w-9 h-9 rounded-xl bg-sky-50 border border-sky-100 text-sky-600 flex items-center justify-center">
            <UserCheck className="w-4 h-4" />
          </div>
        </div>

        <div className="bg-white px-4 py-3 rounded-2xl border border-indigo-200/80 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-[10px] font-bold text-indigo-700 uppercase tracking-wider">Today&apos;s Visits</p>
            <p className="text-2xl font-black text-slate-800">
              {walkIns.filter((w) => (w.visit_date || w.visitDate) === new Date().toISOString().split('T')[0]).length}
            </p>
          </div>
          <div className="w-9 h-9 rounded-xl bg-indigo-50 border border-indigo-100 text-indigo-600 flex items-center justify-center">
            <Calendar className="w-4 h-4" />
          </div>
        </div>

        <div className="bg-amber-50/40 px-4 py-3 rounded-2xl border border-amber-200/80 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-[10px] font-bold text-amber-700 uppercase tracking-wider">Follow Up</p>
            <p className="text-2xl font-black text-amber-700">
              {walkIns.filter((w) => (w.status || '').toLowerCase().includes('follow')).length}
            </p>
          </div>
          <div className="w-9 h-9 rounded-xl bg-amber-100/80 border border-amber-200 text-amber-700 flex items-center justify-center">
            <Clock className="w-4 h-4" />
          </div>
        </div>

        <div className="bg-emerald-50/40 px-4 py-3 rounded-2xl border border-emerald-200/80 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-[10px] font-bold text-emerald-700 uppercase tracking-wider">Converted</p>
            <p className="text-2xl font-black text-emerald-700">
              {walkIns.filter((w) => (w.status || '').toLowerCase() === 'converted').length}
            </p>
          </div>
          <div className="w-9 h-9 rounded-xl bg-emerald-100/80 border border-emerald-200 text-emerald-700 flex items-center justify-center">
            <CheckCircle2 className="w-4 h-4" />
          </div>
        </div>
      </div>

      {/* Single-Row Control & Action Toolbar */}
      <div className="shrink-0 bg-white p-2.5 rounded-2xl border border-slate-200/80 shadow-sm flex flex-col xl:flex-row xl:flex-nowrap items-stretch xl:items-center justify-between gap-2">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Search by client name, visit ID, phone, site..."
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setPage(1);
            }}
            className="w-full pl-9 pr-3 h-[36px] bg-slate-50/70 border border-slate-200 rounded-xl focus:bg-white focus:ring-4 focus:ring-sky-500/10 focus:border-sky-500 outline-none text-slate-700 text-xs sm:text-sm transition-all"
          />
        </div>

        <div className="flex flex-wrap xl:flex-nowrap items-center gap-2">
          <div className="flex items-center gap-1.5">
            <Filter className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
            <select
              value={datePreset}
              onChange={(e) => handlePresetChange(e.target.value)}
              className="px-2.5 h-[36px] bg-slate-50/70 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 focus:ring-2 focus:ring-sky-500/20 outline-none cursor-pointer"
            >
              <option value="All Time">All Time</option>
              <option value="Today">Today</option>
              <option value="Yesterday">Yesterday</option>
              <option value="Last 3 Days">Last 3 Days</option>
              <option value="Last 7 Days">Last 7 Days</option>
              <option value="Last 15 Days">Last 15 Days</option>
              <option value="Last 30 Days">Last 30 Days</option>
              <option value="Custom">Custom Range</option>
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-bold text-slate-400 uppercase">From</span>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => {
                setFromDate(e.target.value);
                setDatePreset('Custom');
                setPage(1);
              }}
              className="px-2.5 h-[36px] bg-slate-50/70 border border-slate-200 rounded-xl text-xs font-medium text-slate-700 focus:ring-2 focus:ring-sky-500/20 outline-none"
            />
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-bold text-slate-400 uppercase">To</span>
            <input
              type="date"
              value={toDate}
              onChange={(e) => {
                setToDate(e.target.value);
                setDatePreset('Custom');
                setPage(1);
              }}
              className="px-2.5 h-[36px] bg-slate-50/70 border border-slate-200 rounded-xl text-xs font-medium text-slate-700 focus:ring-2 focus:ring-sky-500/20 outline-none"
            />
          </div>

          <button
            onClick={fetchWalkIns}
            title="Refresh Data"
            className="flex items-center justify-center w-[36px] h-[36px] text-slate-600 hover:text-sky-600 hover:bg-slate-50 rounded-xl border border-slate-200 transition-colors flex-shrink-0"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-sky-600' : ''}`} />
          </button>

          <button
            onClick={handleCreateNew}
            className="flex items-center justify-center gap-1.5 px-3.5 h-[36px] bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold rounded-xl shadow-sm shadow-sky-600/20 transition-all whitespace-nowrap flex-shrink-0 active:scale-95"
          >
            <Plus className="w-4 h-4" />
            <span>New Walk-In</span>
          </button>
        </div>
      </div>

      {/* Main Content Area */}
      {loading ? (
        <div className="bg-white rounded-xl border border-slate-200 p-12 flex flex-col items-center justify-center text-slate-500 gap-3 shadow-sm">
          <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
          <p className="text-sm font-medium">Fetching client walk-in records...</p>
        </div>
      ) : Object.keys(groupedWalkIns).length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 p-12 text-center shadow-sm space-y-3">
          <UserCheck className="w-12 h-12 text-slate-300 mx-auto" />
          <h3 className="text-lg font-semibold text-slate-700">No Walk-In Records Found</h3>
          <p className="text-sm text-slate-500 max-w-md mx-auto">
            No client visits match your search criteria or date filters. Click "+ New Walk-In" to record a new visit.
          </p>
          <button
            onClick={handleCreateNew}
            className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 text-white font-medium text-sm rounded-lg hover:bg-blue-700 transition-colors"
          >
            <Plus className="w-4 h-4" /> Add New Walk-In
          </button>
        </div>
      ) : (
        <div className="space-y-6">
          {Object.entries(groupedWalkIns).map(([dateKey, items]) => (
            <div key={dateKey} className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
              {/* Date Section Header */}
              <div className="bg-slate-100 border-b border-slate-200 px-5 py-3 flex items-center justify-between">
                <div className="flex items-center gap-2 text-slate-800 font-bold">
                  <Calendar className="w-4 h-4 text-blue-600" />
                  <span>{formatHeaderDate(dateKey)}</span>
                </div>
                <span className="text-xs font-semibold px-2.5 py-1 bg-blue-50 text-blue-700 rounded-full border border-blue-200">
                  {items.length} {items.length === 1 ? 'Visit' : 'Visits'}
                </span>
              </div>

              {/* Data Table */}
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 text-slate-600 text-xs font-semibold uppercase tracking-wider border-b border-slate-200">
                      <th className="py-3 px-4">Visit ID</th>
                      <th className="py-3 px-4">Client Name</th>
                      <th className="py-3 px-4">Contact Number</th>
                      <th className="py-3 px-4">Attended By</th>
                      <th className="py-3 px-4">Architect / Interior</th>
                      <th className="py-3 px-4">Stage of Site</th>
                      <th className="py-3 px-4">Site Address</th>
                      <th className="py-3 px-4">Client Requirement</th>
                      <th className="py-3 px-4 text-center">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-sm text-slate-700">
                    {items.map((row) => (
                      <tr key={row.id || row.visit_id} className="hover:bg-blue-50/50 transition-colors">
                        {/* Visit ID */}
                        <td className="py-3.5 px-4 font-mono font-semibold text-blue-700 whitespace-nowrap">
                          <span className="px-2.5 py-1 bg-blue-50 text-blue-700 rounded-md border border-blue-200">
                            {row.visit_id}
                          </span>
                        </td>

                        {/* Client Name */}
                        <td className="py-3.5 px-4 font-semibold text-slate-900 whitespace-nowrap">
                          {row.name || '-'}
                        </td>

                        {/* Contact Number */}
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          {row.contact_number ? (
                            <a href={`tel:${row.contact_number}`} className="flex items-center gap-1.5 text-slate-700 hover:text-blue-600 font-medium">
                              <Phone className="w-3.5 h-3.5 text-slate-400" />
                              {row.contact_number}
                            </a>
                          ) : (
                            <span className="text-slate-400">-</span>
                          )}
                        </td>

                        {/* Attended By */}
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          {row.attended_by ? (
                            <span className="px-2.5 py-1 bg-indigo-50 text-indigo-700 border border-indigo-200 rounded-md text-xs font-semibold inline-flex items-center gap-1">
                              <UserCheck className="w-3 h-3 text-indigo-600" />
                              {row.attended_by}
                            </span>
                          ) : (
                            <span className="text-slate-400">-</span>
                          )}
                        </td>

                        {/* Architect / Interior */}
                        <td className="py-3.5 px-4">
                          {row.architect_interior ? (
                            <div className="flex items-center gap-1.5">
                              <Compass className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              <span>{row.architect_interior}</span>
                            </div>
                          ) : (
                            <span className="text-slate-400">-</span>
                          )}
                        </td>

                        {/* Stage of Site */}
                        <td className="py-3.5 px-4">
                          {row.stage_of_site ? (
                            <span className="px-2.5 py-1 bg-amber-50 text-amber-800 border border-amber-200 rounded-md text-xs font-medium inline-flex items-center gap-1">
                              <Building className="w-3 h-3 text-amber-600" />
                              {row.stage_of_site}
                            </span>
                          ) : (
                            <span className="text-slate-400">-</span>
                          )}
                        </td>

                        {/* Site Address */}
                        <td className="py-3.5 px-4 max-w-xs truncate" title={row.site_address}>
                          {row.site_address ? (
                            <div className="flex items-center gap-1.5 text-slate-600">
                              <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              <span className="truncate">{row.site_address}</span>
                            </div>
                          ) : (
                            <span className="text-slate-400">-</span>
                          )}
                        </td>

                        {/* Client Requirement */}
                        <td className="py-3.5 px-4 max-w-xs truncate" title={row.client_requirement}>
                          {row.client_requirement ? (
                            <div className="flex items-center gap-1.5 text-slate-600">
                              <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              <span className="truncate">{row.client_requirement}</span>
                            </div>
                          ) : (
                            <span className="text-slate-400">-</span>
                          )}
                        </td>

                        {/* Actions (Edit / Delete) */}
                        <td className="py-3.5 px-4 text-center whitespace-nowrap">
                          <div className="flex items-center justify-center gap-2">
                            <button
                              onClick={() => handleEdit(row)}
                              title="Edit Walk-In Record"
                              className="p-1.5 text-blue-600 hover:text-blue-800 hover:bg-blue-100 rounded-lg transition-colors"
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() => handleDelete(row)}
                              disabled={deletingId === row.id}
                              title="Delete Walk-In Record"
                              className="p-1.5 text-red-600 hover:text-red-800 hover:bg-red-100 rounded-lg transition-colors disabled:opacity-50"
                            >
                              {deletingId === row.id ? (
                                <Loader2 className="w-4 h-4 animate-spin text-red-600" />
                              ) : (
                                <Trash2 className="w-4 h-4" />
                              )}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Pagination Controls Footer */}
      {!loading && totalCount > 0 && (
        <div className="bg-white px-5 py-4 rounded-xl border border-slate-200 shadow-sm flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="text-sm text-slate-600">
            Showing <span className="font-semibold text-slate-800">{Math.min((page - 1) * 50 + 1, totalCount)}</span> to{' '}
            <span className="font-semibold text-slate-800">{Math.min(page * 50, totalCount)}</span> of{' '}
            <span className="font-semibold text-slate-800">{totalCount}</span> records
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page === 1}
              className="px-3.5 py-2 border border-slate-300 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1 transition-colors"
            >
              <ChevronLeft className="w-4 h-4" /> Previous
            </button>
            <span className="text-sm font-medium text-slate-700 px-3 py-1 bg-slate-100 rounded-lg border border-slate-200">
              Page {page} of {totalPages}
            </span>
            <button
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={page >= totalPages}
              className="px-3.5 py-2 border border-slate-300 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1 transition-colors"
            >
              Next <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Form Modal */}
      <ClientWalkInFormModal
        isOpen={isModalOpen}
        onClose={() => {
          setIsModalOpen(false);
          setEditingRecord(null);
        }}
        onSuccess={fetchWalkIns}
        initialData={editingRecord}
      />
    </div>
  );
}
