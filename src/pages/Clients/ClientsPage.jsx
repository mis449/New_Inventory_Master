import React, { useState, useEffect, useCallback } from 'react';
import { useLocation } from 'react-router-dom';
import {
  Users,
  Search,
  Phone,
  MapPin,
  FileText,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  X,
  Building,
  UserPlus
} from 'lucide-react';
import { fetchCustomersPaginated } from '../../services/customerService';
import ClientQuotationsView from './ClientQuotationsView';
import NewCustomerModal from '../QuotationForm/NewCustomerModal';
import NewVendorModal from '../../components/purchase/NewVendorModal';
import useDataStore from '../../store/dataStore';
import toast from 'react-hot-toast';

export default function ClientsPage() {
  const location = useLocation();
  const [clients, setClients] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [totalCount, setTotalCount] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(50); // Default to 50
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  // Selected client for full-screen quotations view
  const [selectedClient, setSelectedClient] = useState(
    location.state?.selectedClient || location.state?.client || null
  );

  useEffect(() => {
    if (location.state?.selectedClient || location.state?.client) {
      setSelectedClient(location.state.selectedClient || location.state.client);
    }
  }, [location.state]);

  // New Customer / Vendor modals & directory tab
  const [activeDirTab, setActiveDirTab] = useState('clients'); // 'clients' | 'vendors'
  const [isNewCustomerOpen, setIsNewCustomerOpen] = useState(false);
  const [isNewVendorOpen, setIsNewVendorOpen] = useState(false);
  const { vendors, fetchVendors } = useDataStore();

  // Debounce search input
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery);
      setCurrentPage(1);
    }, 350);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const loadClients = useCallback(async () => {
    setIsLoading(true);
    try {
      const { data, count } = await fetchCustomersPaginated({
        page: currentPage,
        limit: pageSize,
        searchQuery: debouncedSearch
      });
      setClients(data || []);
      setTotalCount(count || 0);
    } catch (err) {
      console.error('Failed to load clients:', err);
      toast.error('Failed to load clients');
    } finally {
      setIsLoading(false);
    }
  }, [currentPage, pageSize, debouncedSearch]);

  useEffect(() => {
    loadClients();
  }, [loadClients]);

  const totalPages = Math.ceil(totalCount / pageSize) || 1;

  return (
    <div className="w-full h-full flex flex-col min-h-0 bg-slate-50 p-2 sm:p-4 md:p-6 overflow-hidden">
      {/* If a client is selected, show ClientQuotationsView occupying the entire space */}
      {selectedClient ? (
        <ClientQuotationsView
          client={selectedClient}
          onBack={() => setSelectedClient(null)}
        />
      ) : (
        /* Otherwise, show the Clients directory */
        <div className="w-full flex-1 flex flex-col min-h-0 space-y-4">
          
          {/* Page Header */}
          <div className="bg-white p-4 md:p-5 rounded-2xl shadow-sm border border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4 flex-shrink-0">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-sky-600 to-sky-400 text-white flex items-center justify-center shadow-md shadow-sky-500/20 flex-shrink-0">
                <Users size={20} />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-lg md:text-xl font-bold text-slate-800">Clients</h1>
                  <span className="text-xs bg-sky-100 text-sky-800 font-bold px-2.5 py-0.5 rounded-full">
                    {totalCount} Total
                  </span>
                </div>
                <p className="text-xs text-slate-500">
                  Directory of customers and their quotation lifecycle
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl text-xs font-bold mr-1">
                <button
                  type="button"
                  onClick={() => setActiveDirTab('clients')}
                  className={`px-3 py-1.5 rounded-lg transition cursor-pointer ${
                    activeDirTab === 'clients' ? 'bg-white text-sky-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Clients ({totalCount})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveDirTab('vendors')}
                  className={`px-3 py-1.5 rounded-lg transition cursor-pointer ${
                    activeDirTab === 'vendors' ? 'bg-white text-sky-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Vendors ({(vendors || []).length})
                </button>
              </div>
              {activeDirTab === 'clients' ? (
                <button
                  onClick={() => setIsNewCustomerOpen(true)}
                  className="px-3.5 py-2 bg-sky-600 hover:bg-sky-700 text-white rounded-xl text-xs font-bold transition shadow-sm shadow-sky-500/20 flex items-center gap-1.5 cursor-pointer"
                >
                  <UserPlus size={14} /> Add Customer
                </button>
              ) : (
                <button
                  onClick={() => setIsNewVendorOpen(true)}
                  className="px-3.5 py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-xl text-xs font-bold transition shadow-sm shadow-teal-500/20 flex items-center gap-1.5 cursor-pointer"
                >
                  <UserPlus size={14} /> Add Vendor
                </button>
              )}
              <button
                onClick={() => { loadClients(); if (fetchVendors) fetchVendors(); }}
                disabled={isLoading}
                className="p-2 border border-slate-200 text-slate-600 bg-white hover:bg-slate-50 rounded-xl transition shadow-sm cursor-pointer"
                title="Refresh"
              >
                <RefreshCw size={15} className={isLoading ? 'animate-spin text-sky-600' : ''} />
              </button>
            </div>
          </div>

          {/* KPI Summary Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 flex-shrink-0">
            <div className="bg-white p-3.5 rounded-2xl border border-sky-200/80 shadow-sm flex items-center justify-between transition-all hover:shadow-md hover:border-sky-300">
              <div>
                <p className="text-[10px] font-bold text-sky-700 uppercase tracking-wider mb-0.5">Total Clients</p>
                <p className="text-2xl font-black text-slate-800 tracking-tight">{totalCount}</p>
              </div>
              <div className="w-9 h-9 rounded-xl bg-sky-50 border border-sky-100 text-sky-600 flex items-center justify-center">
                <Users size={18} />
              </div>
            </div>

            <div className="bg-white p-3.5 rounded-2xl border border-emerald-200/80 shadow-sm flex items-center justify-between transition-all hover:shadow-md hover:border-emerald-300">
              <div>
                <p className="text-[10px] font-bold text-emerald-700 uppercase tracking-wider mb-0.5">With Mobile</p>
                <p className="text-2xl font-black text-slate-800 tracking-tight">
                  {clients.filter((c) => c.mobile || c.phone).length}
                </p>
              </div>
              <div className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-100 text-emerald-600 flex items-center justify-center">
                <Phone size={18} />
              </div>
            </div>

            <div className="bg-white p-3.5 rounded-2xl border border-indigo-200/80 shadow-sm flex items-center justify-between transition-all hover:shadow-md hover:border-indigo-300">
              <div>
                <p className="text-[10px] font-bold text-indigo-700 uppercase tracking-wider mb-0.5">Cities Covered</p>
                <p className="text-2xl font-black text-slate-800 tracking-tight">
                  {new Set(clients.map((c) => (c.city || '').trim()).filter(Boolean)).size}
                </p>
              </div>
              <div className="w-9 h-9 rounded-xl bg-indigo-50 border border-indigo-100 text-indigo-600 flex items-center justify-center">
                <MapPin size={18} />
              </div>
            </div>

            <div className="bg-white p-3.5 rounded-2xl border border-amber-200/80 shadow-sm flex items-center justify-between transition-all hover:shadow-md hover:border-amber-300">
              <div>
                <p className="text-[10px] font-bold text-amber-700 uppercase tracking-wider mb-0.5">With GSTIN</p>
                <p className="text-2xl font-black text-slate-800 tracking-tight">
                  {clients.filter((c) => c.gstin || c.gst).length}
                </p>
              </div>
              <div className="w-9 h-9 rounded-xl bg-amber-50 border border-amber-100 text-amber-600 flex items-center justify-center">
                <Building size={18} />
              </div>
            </div>
          </div>

          {/* Search & Filter Bar */}
          <div className="bg-white p-3.5 rounded-2xl shadow-sm border border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-3 flex-shrink-0">
            <div className="relative w-full sm:max-w-md">
              <Search className="absolute left-3.5 top-2.5 text-slate-400" size={16} />
              <input
                type="text"
                placeholder="Search by client name, mobile, or city..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-10 pr-9 py-2 bg-slate-50/70 border border-slate-200 rounded-xl text-xs md:text-sm focus:outline-none focus:ring-4 focus:ring-sky-500/10 focus:border-sky-500 transition-all placeholder:text-slate-400"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600"
                >
                  <X size={15} />
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 text-xs text-slate-500 w-full sm:w-auto justify-end">
              <span>Per page:</span>
              <select
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setCurrentPage(1);
                }}
                className="border border-slate-200 rounded-lg px-2 py-1 bg-white text-xs text-slate-700 outline-none"
              >
                <option value={25}>25</option>
                <option value={50}>50</option>
                <option value={100}>100</option>
              </select>
            </div>
          </div>

          {/* Table Container - Fills the rest of the available height and width */}
          <div className="bg-white rounded-2xl shadow-sm border border-slate-100 flex-1 flex flex-col min-h-0 overflow-hidden">
            <div className="flex-1 overflow-y-auto min-h-0">
              {activeDirTab === 'vendors' ? (
                (() => {
                  const q = searchQuery.trim().toLowerCase();
                  const filteredVendors = (vendors || []).filter(v =>
                    !q ||
                    (v.name || '').toLowerCase().includes(q) ||
                    (v.mobile || '').toLowerCase().includes(q) ||
                    (v.city || '').toLowerCase().includes(q)
                  );
                  if (filteredVendors.length === 0) {
                    return (
                      <div className="flex flex-col items-center justify-center h-64 text-slate-400 gap-2">
                        <Building size={38} className="text-slate-300" />
                        <p className="text-sm font-semibold text-slate-600">No vendors found</p>
                      </div>
                    );
                  }
                  return (
                    <table className="w-full text-left border-collapse">
                      <thead className="bg-slate-50/95 border-b border-slate-200 text-[11px] font-bold text-slate-600 uppercase tracking-wider">
                        <tr>
                          <th className="py-3.5 px-6 text-left">Vendor Name</th>
                          <th className="py-3.5 px-6 text-left">Mobile</th>
                          <th className="py-3.5 px-6 text-left">City</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-xs">
                        {filteredVendors.map((v, idx) => (
                          <tr key={v.id || idx} className="hover:bg-teal-50/40 transition-colors">
                            <td className="py-3 px-6 text-left font-bold text-slate-800">{v.name || '-'}</td>
                            <td className="py-3 px-6 text-left text-slate-600 font-semibold">{v.mobile || '-'}</td>
                            <td className="py-3 px-6 text-left text-slate-600">{v.city || '-'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  );
                })()
              ) : isLoading ? (
                <div className="flex flex-col items-center justify-center h-64 text-slate-400 gap-2">
                  <RefreshCw className="animate-spin text-sky-600" size={26} />
                  <span className="text-xs font-semibold">Loading clients directory...</span>
                </div>
              ) : clients.length === 0 ? (
                <div className="flex flex-col items-center justify-center h-64 text-slate-400 gap-2">
                  <Users size={38} className="text-slate-300" />
                  <p className="text-sm font-semibold text-slate-600">No clients found</p>
                  <p className="text-xs text-slate-400">
                    {searchQuery ? 'Try clearing your search query' : 'No customer records available'}
                  </p>
                </div>
              ) : (
                <table className="w-full text-left border-collapse">
                  <thead className="sticky top-0 z-10 bg-slate-50/95 backdrop-blur-sm border-b border-slate-200 text-[11px] font-bold text-slate-600 uppercase tracking-wider">
                    <tr>
                      <th className="py-3.5 px-6">Name</th>
                      <th className="py-3.5 px-6">Mobile</th>
                      <th className="py-3.5 px-6">City / State</th>
                      <th className="py-3.5 px-6 text-center">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {clients.map((client) => (
                      <tr
                        key={client.id}
                        className="hover:bg-sky-50/40 transition-colors group cursor-pointer"
                        onClick={() => setSelectedClient(client)}
                      >
                        {/* Name Column */}
                        <td className="py-3.5 px-6">
                          <div className="flex items-center gap-3">
                            <div className="w-8 h-8 rounded-lg bg-sky-100 text-sky-700 font-bold flex items-center justify-center text-xs flex-shrink-0">
                              {(client.name || 'C').charAt(0).toUpperCase()}
                            </div>
                            <div>
                              <div className="font-bold text-slate-800 text-sm group-hover:text-sky-700 transition-colors">
                                {client.name}
                              </div>
                              {client.company && client.company !== client.name && (
                                <div className="text-[11px] text-slate-500 flex items-center gap-1">
                                  <Building size={11} className="text-slate-400" /> {client.company}
                                </div>
                              )}
                            </div>
                          </div>
                        </td>

                        {/* Mobile Column */}
                        <td className="py-3.5 px-6 whitespace-nowrap">
                          {client.mobile && client.mobile !== '-' ? (
                            <div className="flex items-center gap-1.5 font-medium text-slate-700">
                              <Phone size={13} className="text-sky-500" />
                              <span>{client.mobile}</span>
                            </div>
                          ) : (
                            <span className="text-slate-400">-</span>
                          )}
                        </td>

                        {/* City / State Column */}
                        <td className="py-3.5 px-6">
                          {client.cityState && client.cityState !== '-' ? (
                            <div className="flex items-center gap-1.5 text-slate-700 font-medium">
                              <MapPin size={13} className="text-emerald-500 flex-shrink-0" />
                              <span className="truncate max-w-xs">{client.cityState}</span>
                            </div>
                          ) : (
                            <span className="text-slate-400">-</span>
                          )}
                        </td>

                        {/* Action Column */}
                        <td className="py-3.5 px-6 text-center whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                          <button
                            onClick={() => setSelectedClient(client)}
                            className="px-3.5 py-1.5 bg-sky-50 hover:bg-sky-600 text-sky-700 hover:text-white border border-sky-200 hover:border-sky-600 rounded-xl text-xs font-bold transition-all shadow-sm inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <FileText size={13} />
                            <span>View Quotations</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            {/* Pagination Footer */}
            <div className="p-4 border-t border-slate-100 bg-slate-50/50 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500 flex-shrink-0">
              <div>
                Showing <span className="font-bold text-slate-700">{clients.length}</span> of <span className="font-bold text-slate-700">{totalCount}</span> clients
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
      )}

      {/* Add Customer Modal */}
      {isNewCustomerOpen && (
        <NewCustomerModal
          isOpen={isNewCustomerOpen}
          onClose={() => setIsNewCustomerOpen(false)}
          onSave={() => {
            setIsNewCustomerOpen(false);
            loadClients();
          }}
        />
      )}

      {/* Add Vendor Modal */}
      {isNewVendorOpen && (
        <NewVendorModal
          isOpen={isNewVendorOpen}
          onClose={() => {
            setIsNewVendorOpen(false);
            if (fetchVendors) fetchVendors();
          }}
        />
      )}
    </div>
  );
}
