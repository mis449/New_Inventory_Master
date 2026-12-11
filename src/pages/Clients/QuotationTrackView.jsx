import React, { useState, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import {
  Search,
  Truck,
  Receipt,
  CreditCard,
  Eye,
  RefreshCw,
  Hash,
  X,
  ChevronLeft,
  ChevronRight,
  User
} from 'lucide-react';
import toast from 'react-hot-toast';
import { fetchChallansByQuotationNo } from '../../services/ChallanService';
import { fetchInvoicesByQuotationNo } from '../../services/InvoiceService';
import { fetchPaymentLogsByQuotationPaginated } from '../../services/paymentService';

export default function QuotationTrackView({
  quotation,
  client,
  initialTab = 'challans',
  onClose,
  onBack
}) {
  const navigate = useNavigate();
  const handleClose = onClose || onBack;
  const [activeTab, setActiveTab] = useState(initialTab); // 'challans' | 'invoices' | 'payments'

  // Tab 1: Challans state
  const [challans, setChallans] = useState([]);
  const [challanLoading, setChallanLoading] = useState(false);
  const [challanCount, setChallanCount] = useState(0);
  const [challanPage, setChallanPage] = useState(1);
  const [challanSearch, setChallanSearch] = useState('');

  // Tab 2: Invoices state
  const [invoices, setInvoices] = useState([]);
  const [invoiceLoading, setInvoiceLoading] = useState(false);
  const [invoiceCount, setInvoiceCount] = useState(0);
  const [invoicePage, setInvoicePage] = useState(1);
  const [invoiceSearch, setInvoiceSearch] = useState('');

  // Tab 3: Payments state
  const [paymentLogs, setPaymentLogs] = useState([]);
  const [paymentLoading, setPaymentLoading] = useState(false);
  const [paymentCount, setPaymentCount] = useState(0);
  const [paymentPage, setPaymentPage] = useState(1);
  const [paymentSearch, setPaymentSearch] = useState('');

  const quotationNo = quotation?.quotationNo || `QUOT-${quotation?.id || ''}`;

  const handleViewChallan = (ch) => {
    navigate('/ims/order', {
      state: {
        targetTab: 'Challan',
        openChallanNo: ch.challan_no,
        openChallanId: ch.id,
        returnTo: {
          path: '/ims/clients',
          state: {
            client,
            selectedClient: client,
            initialTrackingContext: {
              quotation,
              initialTab: 'challans'
            }
          }
        }
      }
    });
  };

  const handleViewInvoice = (inv) => {
    navigate('/ims/order', {
      state: {
        targetTab: 'Invoice',
        openInvoiceNo: inv.invoiceNo || inv.invoice_no,
        openInvoiceId: inv.id,
        returnTo: {
          path: '/ims/clients',
          state: {
            client,
            selectedClient: client,
            initialTrackingContext: {
              quotation,
              initialTab: 'invoices'
            }
          }
        }
      }
    });
  };

  // 1. Fetch Challans
  const loadChallans = useCallback(async () => {
    if (!quotationNo) return;
    setChallanLoading(true);
    try {
      const { data, count } = await fetchChallansByQuotationNo({
        quotationNo,
        page: challanPage,
        limit: 50,
        searchQuery: challanSearch
      });
      setChallans(data || []);
      setChallanCount(count || 0);
    } catch (err) {
      console.error('Failed to load challans:', err);
      toast.error('Failed to load challans');
    } finally {
      setChallanLoading(false);
    }
  }, [quotationNo, challanPage, challanSearch]);

  // 2. Fetch Invoices
  const loadInvoices = useCallback(async () => {
    if (!quotationNo) return;
    setInvoiceLoading(true);
    try {
      const { data, count } = await fetchInvoicesByQuotationNo({
        quotationNo,
        page: invoicePage,
        limit: 50,
        searchQuery: invoiceSearch
      });
      setInvoices(data || []);
      setInvoiceCount(count || 0);
    } catch (err) {
      console.error('Failed to load invoices:', err);
      toast.error('Failed to load invoices');
    } finally {
      setInvoiceLoading(false);
    }
  }, [quotationNo, invoicePage, invoiceSearch]);

  // 3. Fetch Payment Logs
  const loadPayments = useCallback(async () => {
    if (!quotationNo) return;
    setPaymentLoading(true);
    try {
      const { data, count } = await fetchPaymentLogsByQuotationPaginated({
        quotationNo,
        page: paymentPage,
        limit: 50,
        searchQuery: paymentSearch
      });
      setPaymentLogs(data || []);
      setPaymentCount(count || 0);
    } catch (err) {
      console.error('Failed to load payment logs:', err);
      toast.error('Failed to load payment logs');
    } finally {
      setPaymentLoading(false);
    }
  }, [quotationNo, paymentPage, paymentSearch]);

  useEffect(() => {
    if (activeTab === 'challans') loadChallans();
  }, [activeTab, loadChallans]);

  useEffect(() => {
    if (activeTab === 'invoices') loadInvoices();
  }, [activeTab, loadInvoices]);

  useEffect(() => {
    if (activeTab === 'payments') loadPayments();
  }, [activeTab, loadPayments]);

  const formatInr = (val) => {
    return `₹${Number(val || 0).toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    })}`;
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-3 md:p-6 animate-in fade-in duration-150"
      onClick={handleClose}
    >
      <div
        className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-4xl max-h-[88vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3 bg-slate-50/80 flex-shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-sky-100 text-sky-700 flex items-center justify-center flex-shrink-0">
              {activeTab === 'challans' && <Truck size={20} />}
              {activeTab === 'invoices' && <Receipt size={20} />}
              {activeTab === 'payments' && <CreditCard size={20} />}
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base font-bold text-slate-800">
                  {activeTab === 'challans' && 'Challans'}
                  {activeTab === 'invoices' && 'Invoices'}
                  {activeTab === 'payments' && 'Payment Logs'}
                </h2>
                <span className="text-xs font-bold bg-sky-100 text-sky-800 px-2 py-0.5 rounded-full flex items-center gap-1">
                  <Hash size={11} /> {quotationNo}
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Client:{' '}
                <span className="font-semibold text-slate-700">
                  {client?.name || quotation?.customerName || 'Client'}
                </span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                if (activeTab === 'challans') loadChallans();
                if (activeTab === 'invoices') loadInvoices();
                if (activeTab === 'payments') loadPayments();
              }}
              className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-200/60 rounded-xl transition cursor-pointer"
              title="Refresh"
            >
              <RefreshCw
                size={16}
                className={
                  challanLoading || invoiceLoading || paymentLoading
                    ? 'animate-spin text-sky-600'
                    : ''
                }
              />
            </button>
            <button
              onClick={handleClose}
              className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 rounded-xl transition cursor-pointer"
              title="Close"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Tab Switcher & Search Bar */}
        <div className="px-5 py-3 border-b border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-3 bg-white flex-shrink-0">
          <div className="flex items-center gap-1.5 bg-slate-100/80 p-1 rounded-xl w-full sm:w-auto">
            <button
              onClick={() => setActiveTab('challans')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'challans'
                  ? 'bg-white text-sky-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-800'
              }`}
            >
              <Truck size={13} />
              <span>Challans</span>
              <span
                className={`px-1.5 py-0.2 rounded-full text-[10px] font-black ${
                  activeTab === 'challans'
                    ? 'bg-sky-100 text-sky-800'
                    : 'bg-slate-200 text-slate-600'
                }`}
              >
                {challanCount}
              </span>
            </button>

            <button
              onClick={() => setActiveTab('invoices')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'invoices'
                  ? 'bg-white text-sky-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-800'
              }`}
            >
              <Receipt size={13} />
              <span>Invoices</span>
              <span
                className={`px-1.5 py-0.2 rounded-full text-[10px] font-black ${
                  activeTab === 'invoices'
                    ? 'bg-sky-100 text-sky-800'
                    : 'bg-slate-200 text-slate-600'
                }`}
              >
                {invoiceCount}
              </span>
            </button>

            <button
              onClick={() => setActiveTab('payments')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'payments'
                  ? 'bg-white text-emerald-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-800'
              }`}
            >
              <CreditCard size={13} />
              <span>Payments</span>
              <span
                className={`px-1.5 py-0.2 rounded-full text-[10px] font-black ${
                  activeTab === 'payments'
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-slate-200 text-slate-600'
                }`}
              >
                {paymentCount}
              </span>
            </button>
          </div>

          {/* Search field */}
          <div className="relative w-full sm:w-64">
            <Search className="absolute left-3 top-2.5 text-slate-400" size={14} />
            {activeTab === 'challans' && (
              <input
                type="text"
                placeholder="Search challan #..."
                value={challanSearch}
                onChange={(e) => {
                  setChallanSearch(e.target.value);
                  setChallanPage(1);
                }}
                className="w-full pl-8 pr-7 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500"
              />
            )}
            {activeTab === 'invoices' && (
              <input
                type="text"
                placeholder="Search invoice #..."
                value={invoiceSearch}
                onChange={(e) => {
                  setInvoiceSearch(e.target.value);
                  setInvoicePage(1);
                }}
                className="w-full pl-8 pr-7 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500"
              />
            )}
            {activeTab === 'payments' && (
              <input
                type="text"
                placeholder="Search follow up by / client..."
                value={paymentSearch}
                onChange={(e) => {
                  setPaymentSearch(e.target.value);
                  setPaymentPage(1);
                }}
                className="w-full pl-8 pr-7 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500"
              />
            )}
            {(challanSearch || invoiceSearch || paymentSearch) && (
              <button
                onClick={() => {
                  if (activeTab === 'challans') setChallanSearch('');
                  if (activeTab === 'invoices') setInvoiceSearch('');
                  if (activeTab === 'payments') setPaymentSearch('');
                }}
                className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X size={12} />
              </button>
            )}
          </div>
        </div>

        {/* Modal Body - Plain List */}
        <div className="flex-1 flex flex-col min-h-0 overflow-hidden bg-slate-50/30">
          {/* ================= TAB 1: CHALLANS ================= */}
          {activeTab === 'challans' && (
            <div className="flex-1 flex flex-col min-h-0">
              <div className="flex-1 overflow-x-auto overflow-y-auto min-h-0">
                {challanLoading ? (
                  <div className="flex flex-col items-center justify-center h-48 text-slate-400 gap-2">
                    <RefreshCw className="animate-spin text-sky-600" size={24} />
                    <span className="text-xs font-semibold">Loading challans...</span>
                  </div>
                ) : challans.length === 0 ? (
                  <div className="flex flex-col items-center justify-center h-48 text-slate-400 gap-2">
                    <Truck size={34} className="text-slate-300" />
                    <p className="text-xs font-semibold text-slate-600">No challans found</p>
                    <p className="text-[11px] text-slate-400">
                      No challans exist for quotation {quotationNo}.
                    </p>
                  </div>
                ) : (
                  <table className="w-full text-left border-collapse min-w-[620px]">
                    <thead className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-600 uppercase tracking-wider">
                      <tr>
                        <th className="py-3 px-5 whitespace-nowrap">Challan No</th>
                        <th className="py-3 px-4 whitespace-nowrap">Date</th>
                        <th className="py-3 px-4 text-center whitespace-nowrap">Challan Qty</th>
                        <th className="py-3 px-4 text-center whitespace-nowrap">Status</th>
                        <th className="py-3 px-5 text-center whitespace-nowrap">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white text-xs">
                      {challans.map((ch) => (
                        <tr key={ch.id} className="hover:bg-sky-50/40 transition-colors">
                          <td className="py-3 px-5 font-bold text-sky-700 whitespace-nowrap">
                            <span className="flex items-center gap-1.5">
                              <Truck size={13} className="text-sky-500" />
                              {ch.challan_no}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-slate-600 whitespace-nowrap font-medium">
                            {ch.challan_date || ch.date || '-'}
                          </td>
                          <td className="py-3 px-4 text-center font-bold text-slate-800 whitespace-nowrap">
                            <span className="inline-block bg-slate-100 px-2.5 py-0.5 rounded-md font-mono text-xs">
                              {ch.totalQty ?? 0}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-center whitespace-nowrap">
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                              {ch.status || 'Active'}
                            </span>
                          </td>
                          <td className="py-3 px-5 text-center whitespace-nowrap">
                            <button
                              onClick={() => handleViewChallan(ch)}
                              className="px-2.5 py-1 bg-sky-50 hover:bg-sky-600 text-sky-700 hover:text-white border border-sky-200 hover:border-sky-600 rounded-lg text-xs font-semibold transition inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Eye size={12} />
                              <span>View Challan</span>
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>

              {/* Challans Pagination */}
              <div className="px-5 py-2.5 border-t border-slate-100 bg-white flex items-center justify-between text-xs text-slate-500 flex-shrink-0">
                <div>
                  Showing <span className="font-bold text-slate-700">{challans.length}</span> of{' '}
                  <span className="font-bold text-slate-700">{challanCount}</span> challans
                </div>
                {Math.ceil(challanCount / 50) > 1 && (
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setChallanPage((p) => Math.max(1, p - 1))}
                      disabled={challanPage === 1 || challanLoading}
                      className="p-1 border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-40 transition cursor-pointer"
                    >
                      <ChevronLeft size={14} />
                    </button>
                    <span className="font-semibold text-slate-700">
                      Page {challanPage} of {Math.ceil(challanCount / 50)}
                    </span>
                    <button
                      onClick={() =>
                        setChallanPage((p) =>
                          Math.min(Math.ceil(challanCount / 50), p + 1)
                        )
                      }
                      disabled={
                        challanPage >= Math.ceil(challanCount / 50) || challanLoading
                      }
                      className="p-1 border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-40 transition cursor-pointer"
                    >
                      <ChevronRight size={14} />
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ================= TAB 2: INVOICES ================= */}
          {activeTab === 'invoices' && (
            <div className="flex-1 flex flex-col min-h-0">
              <div className="flex-1 overflow-x-auto overflow-y-auto min-h-0">
                {invoiceLoading ? (
                  <div className="flex flex-col items-center justify-center h-48 text-slate-400 gap-2">
                    <RefreshCw className="animate-spin text-sky-600" size={24} />
                    <span className="text-xs font-semibold">Loading invoices...</span>
                  </div>
                ) : invoices.length === 0 ? (
                  <div className="flex flex-col items-center justify-center h-48 text-slate-400 gap-2">
                    <Receipt size={34} className="text-slate-300" />
                    <p className="text-xs font-semibold text-slate-600">No invoices found</p>
                    <p className="text-[11px] text-slate-400">
                      No invoices have been billed for quotation {quotationNo} yet.
                    </p>
                  </div>
                ) : (
                  <table className="w-full text-left border-collapse min-w-[620px]">
                    <thead className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-600 uppercase tracking-wider">
                      <tr>
                        <th className="py-3 px-6 whitespace-nowrap">Invoice No</th>
                        <th className="py-3 px-6 whitespace-nowrap">Date</th>
                        <th className="py-3 px-6 text-right whitespace-nowrap">Amount</th>
                        <th className="py-3 px-6 text-center whitespace-nowrap">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white text-xs">
                      {invoices.map((inv) => (
                        <tr key={inv.id} className="hover:bg-sky-50/40 transition-colors">
                          <td className="py-3.5 px-6 font-bold text-sky-700 whitespace-nowrap">
                            <span className="flex items-center gap-1.5">
                              <Receipt size={14} className="text-sky-500" />
                              {inv.invoiceNo || inv.invoice_no}
                            </span>
                          </td>
                          <td className="py-3.5 px-6 text-slate-600 whitespace-nowrap font-medium">
                            {inv.date || '-'}
                          </td>
                          <td className="py-3.5 px-6 text-right font-black text-slate-800 whitespace-nowrap text-sm">
                            {formatInr(inv.totalAmount || inv.total_amount)}
                          </td>
                          <td className="py-3.5 px-6 text-center whitespace-nowrap">
                            <button
                              onClick={() => handleViewInvoice(inv)}
                              className="px-2.5 py-1 bg-sky-50 hover:bg-sky-600 text-sky-700 hover:text-white border border-sky-200 hover:border-sky-600 rounded-lg text-xs font-semibold transition inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Eye size={12} />
                              <span>View Invoice</span>
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>

              {/* Invoices Pagination */}
              <div className="px-5 py-2.5 border-t border-slate-100 bg-white flex items-center justify-between text-xs text-slate-500 flex-shrink-0">
                <div>
                  Showing <span className="font-bold text-slate-700">{invoices.length}</span> of{' '}
                  <span className="font-bold text-slate-700">{invoiceCount}</span> invoices
                </div>
                {Math.ceil(invoiceCount / 50) > 1 && (
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setInvoicePage((p) => Math.max(1, p - 1))}
                      disabled={invoicePage === 1 || invoiceLoading}
                      className="p-1 border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-40 transition cursor-pointer"
                    >
                      <ChevronLeft size={14} />
                    </button>
                    <span className="font-semibold text-slate-700">
                      Page {invoicePage} of {Math.ceil(invoiceCount / 50)}
                    </span>
                    <button
                      onClick={() =>
                        setInvoicePage((p) =>
                          Math.min(Math.ceil(invoiceCount / 50), p + 1)
                        )
                      }
                      disabled={
                        invoicePage >= Math.ceil(invoiceCount / 50) || invoiceLoading
                      }
                      className="p-1 border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-40 transition cursor-pointer"
                    >
                      <ChevronRight size={14} />
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ================= TAB 3: PAYMENT LOGS ================= */}
          {activeTab === 'payments' && (
            <div className="flex-1 flex flex-col min-h-0">
              <div className="flex-1 overflow-x-auto overflow-y-auto min-h-0">
                {paymentLoading ? (
                  <div className="flex flex-col items-center justify-center h-48 text-slate-400 gap-2">
                    <RefreshCw className="animate-spin text-sky-600" size={24} />
                    <span className="text-xs font-semibold">Loading payment logs...</span>
                  </div>
                ) : paymentLogs.length === 0 ? (
                  <div className="flex flex-col items-center justify-center h-48 text-slate-400 gap-2">
                    <CreditCard size={34} className="text-slate-300" />
                    <p className="text-xs font-semibold text-slate-600">No payment logs found</p>
                    <p className="text-[11px] text-slate-400">
                      No payment entries have been logged for quotation {quotationNo} yet.
                    </p>
                  </div>
                ) : (
                  <table className="w-full text-left border-collapse min-w-[620px]">
                    <thead className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-600 uppercase tracking-wider">
                      <tr>
                        <th className="py-3 px-5 text-right whitespace-nowrap">Amount</th>
                        <th className="py-3 px-4 whitespace-nowrap">Timestamp</th>
                        <th className="py-3 px-4 whitespace-nowrap">Follow Up By</th>
                        <th className="py-3 px-5 text-center whitespace-nowrap">Payment Type</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white text-xs">
                      {paymentLogs.map((log) => (
                        <tr key={log.id} className="hover:bg-sky-50/40 transition-colors">
                          <td className="py-3 px-5 text-right font-black text-emerald-700 whitespace-nowrap">
                            {formatInr(log.payment_amount)}
                          </td>
                          <td className="py-3 px-4 text-slate-600 whitespace-nowrap font-medium">
                            {log.payment_timestamp
                              ? new Date(log.payment_timestamp).toLocaleString('en-IN', {
                                  dateStyle: 'medium',
                                  timeStyle: 'short'
                                })
                              : '-'}
                          </td>
                          <td className="py-3 px-4 text-slate-700 font-medium whitespace-nowrap">
                            <span className="flex items-center gap-1.5">
                              <User size={13} className="text-slate-400" />
                              {log.follow_up_by || '-'}
                            </span>
                          </td>
                          <td className="py-3 px-5 text-center whitespace-nowrap">
                            {log.is_advance ? (
                              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-sky-50 text-sky-700 border border-sky-200">
                                Advance
                              </span>
                            ) : (
                              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                Post Advance
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>

              {/* Payment Logs Pagination */}
              <div className="px-5 py-2.5 border-t border-slate-100 bg-white flex items-center justify-between text-xs text-slate-500 flex-shrink-0">
                <div>
                  Showing <span className="font-bold text-slate-700">{paymentLogs.length}</span> of{' '}
                  <span className="font-bold text-slate-700">{paymentCount}</span> payment entries
                </div>
                {Math.ceil(paymentCount / 50) > 1 && (
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setPaymentPage((p) => Math.max(1, p - 1))}
                      disabled={paymentPage === 1 || paymentLoading}
                      className="p-1 border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-40 transition cursor-pointer"
                    >
                      <ChevronLeft size={14} />
                    </button>
                    <span className="font-semibold text-slate-700">
                      Page {paymentPage} of {Math.ceil(paymentCount / 50)}
                    </span>
                    <button
                      onClick={() =>
                        setPaymentPage((p) =>
                          Math.min(Math.ceil(paymentCount / 50), p + 1)
                        )
                      }
                      disabled={
                        paymentPage >= Math.ceil(paymentCount / 50) || paymentLoading
                      }
                      className="p-1 border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-40 transition cursor-pointer"
                    >
                      <ChevronRight size={14} />
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
