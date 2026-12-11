import React, { useState, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import {
  Search,
  Receipt,
  CreditCard,
  RefreshCw,
  Hash,
  X,
  ExternalLink,
  User,
  Calendar,
  CheckCircle2,
  Clock
} from 'lucide-react';
import toast from 'react-hot-toast';
import { fetchInvoicesByChallan } from '../../services/InvoiceService';
import { fetchPaymentLogsByChallan } from '../../services/paymentService';
import { fetchChallanRecordCounts } from '../../services/ChallanService';

export default function ChallanRecordsModal({ challan, client, onClose }) {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState('invoices'); // 'invoices' | 'payments'

  // Tab 1: Invoices state
  const [invoices, setInvoices] = useState([]);
  const [invoiceLoading, setInvoiceLoading] = useState(false);
  const [invoiceSearch, setInvoiceSearch] = useState('');

  // Tab 2: Payments state
  const [paymentLogs, setPaymentLogs] = useState([]);
  const [paymentLoading, setPaymentLoading] = useState(false);
  const [paymentSearch, setPaymentSearch] = useState('');

  // Counts fetched upfront so both tab badges display immediately
  const [recordCounts, setRecordCounts] = useState({ invoicesCount: 0, paymentsCount: 0 });

  const challanNo = challan?.challan_no || '';
  const challanId = challan?.id ? String(challan.id) : null;

  const loadRecordCounts = useCallback(async () => {
    if (!challanNo && !challanId) return;
    try {
      const counts = await fetchChallanRecordCounts({ challanNo, challanId });
      if (counts) {
        setRecordCounts(counts);
      }
    } catch (err) {
      console.error('Failed to load challan record counts:', err);
    }
  }, [challanNo, challanId]);

  useEffect(() => {
    loadRecordCounts();
  }, [loadRecordCounts]);

  const loadInvoices = useCallback(async () => {
    if (!challanNo && !challanId) return;
    setInvoiceLoading(true);
    try {
      const data = await fetchInvoicesByChallan({ challanNo, challanId });
      setInvoices(data || []);
      setRecordCounts((prev) => ({
        ...prev,
        invoicesCount: Math.max(prev.invoicesCount, (data || []).length)
      }));
    } catch (err) {
      console.error('Failed to load invoices for challan:', err);
      toast.error('Failed to load invoices');
    } finally {
      setInvoiceLoading(false);
    }
  }, [challanNo, challanId]);

  const loadPayments = useCallback(async () => {
    if (!challanNo) return;
    setPaymentLoading(true);
    try {
      const data = await fetchPaymentLogsByChallan(challanNo);
      setPaymentLogs(data || []);
      setRecordCounts((prev) => ({
        ...prev,
        paymentsCount: Math.max(prev.paymentsCount, (data || []).length)
      }));
    } catch (err) {
      console.error('Failed to load payment logs for challan:', err);
      toast.error('Failed to load payment logs');
    } finally {
      setPaymentLoading(false);
    }
  }, [challanNo]);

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

  const handleOpenInvoice = (inv) => {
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
            initialTab: 'challans'
          }
        }
      }
    });
  };

  const filteredInvoices = invoices.filter((inv) => {
    if (!invoiceSearch.trim()) return true;
    const q = invoiceSearch.toLowerCase().trim();
    const invNo = (inv.invoiceNo || inv.invoice_no || '').toLowerCase();
    const status = (inv.status || '').toLowerCase();
    return invNo.includes(q) || status.includes(q);
  });

  const filteredPayments = paymentLogs.filter((p) => {
    if (!paymentSearch.trim()) return true;
    const q = paymentSearch.toLowerCase().trim();
    const follow = (p.follow_up_by || '').toLowerCase();
    const clientName = (p.client_name || '').toLowerCase();
    const amt = String(p.payment_amount || '');
    return follow.includes(q) || clientName.includes(q) || amt.includes(q);
  });

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-3 md:p-6 animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-4xl max-h-[88vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3 bg-slate-50/80 flex-shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center flex-shrink-0">
              {activeTab === 'invoices' ? <Receipt size={20} /> : <CreditCard size={20} />}
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base font-bold text-slate-800">
                  {activeTab === 'invoices' ? 'Invoices' : 'Payment Logs'}
                </h2>
                <span className="text-xs font-bold bg-emerald-100 text-emerald-800 px-2.5 py-0.5 rounded-full flex items-center gap-1 border border-emerald-200">
                  <Hash size={11} /> {challanNo}
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Client:{' '}
                <span className="font-semibold text-slate-700">
                  {client?.name || challan?.customer_name || challan?.person_name || 'Client'}
                </span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                loadRecordCounts();
                if (activeTab === 'invoices') loadInvoices();
                if (activeTab === 'payments') loadPayments();
              }}
              className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-200/60 rounded-xl transition cursor-pointer"
              title="Refresh"
            >
              <RefreshCw
                size={16}
                className={invoiceLoading || paymentLoading ? 'animate-spin text-emerald-600' : ''}
              />
            </button>
            <button
              onClick={onClose}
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
              onClick={() => setActiveTab('invoices')}
              className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                activeTab === 'invoices'
                  ? 'bg-white text-emerald-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Receipt size={14} />
              <span>Invoices</span>
              <span
                className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                  activeTab === 'invoices'
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-slate-200 text-slate-700'
                }`}
              >
                {invoiceSearch.trim()
                  ? filteredInvoices.length
                  : Math.max(recordCounts.invoicesCount, invoices.length)}
              </span>
            </button>

            <button
              onClick={() => setActiveTab('payments')}
              className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                activeTab === 'payments'
                  ? 'bg-white text-emerald-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <CreditCard size={14} />
              <span>Payments</span>
              <span
                className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                  activeTab === 'payments'
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-slate-200 text-slate-700'
                }`}
              >
                {paymentSearch.trim()
                  ? filteredPayments.length
                  : Math.max(recordCounts.paymentsCount, paymentLogs.length)}
              </span>
            </button>
          </div>

          {/* Search bar per tab */}
          <div className="relative w-full sm:w-64">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder={activeTab === 'invoices' ? 'Search invoices...' : 'Search payments...'}
              value={activeTab === 'invoices' ? invoiceSearch : paymentSearch}
              onChange={(e) => {
                if (activeTab === 'invoices') setInvoiceSearch(e.target.value);
                else setPaymentSearch(e.target.value);
              }}
              className="w-full pl-9 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition"
            />
          </div>
        </div>

        {/* Tab 1: Invoices Content */}
        {activeTab === 'invoices' && (
          <div className="flex-1 overflow-auto min-h-0 p-5">
            {invoiceLoading ? (
              <div className="py-16 text-center text-slate-400 text-xs flex flex-col items-center gap-2">
                <RefreshCw size={20} className="animate-spin text-emerald-600" />
                <span>Loading invoices...</span>
              </div>
            ) : filteredInvoices.length === 0 ? (
              <div className="py-16 text-center text-slate-400 text-xs">
                <Receipt size={32} className="mx-auto text-slate-300 mb-2" />
                <p className="font-semibold text-slate-600">No Invoices Found</p>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  No invoices have been generated against this challan yet.
                </p>
              </div>
            ) : (
              <div className="border border-slate-200/80 rounded-xl overflow-hidden shadow-xs">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50/80 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                      <th className="py-3 px-4">Invoice #</th>
                      <th className="py-3 px-4">Date</th>
                      <th className="py-3 px-4 text-right">Total Amount (₹)</th>
                      <th className="py-3 px-4 text-center">Status</th>
                      <th className="py-3 px-4 text-center">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredInvoices.map((inv) => (
                      <tr key={inv.id || inv.invoiceNo} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3 px-4 font-bold text-slate-800">
                          <span className="inline-flex items-center gap-1 font-mono text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200 text-xs">
                            <Hash size={11} className="text-emerald-600" />
                            {inv.invoiceNo || inv.invoice_no || '-'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-slate-600 font-medium">{inv.date || '-'}</td>
                        <td className="py-3 px-4 text-right font-black text-slate-800">
                          {formatInr(inv.total_amount || inv.totalAmount || inv.details?.summary?.totalAmount)}
                        </td>
                        <td className="py-3 px-4 text-center">
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                            {inv.status || 'Active'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-center">
                          <button
                            onClick={() => handleOpenInvoice(inv)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-100 hover:bg-slate-700 text-slate-700 hover:text-white rounded-lg text-[11px] font-bold transition cursor-pointer"
                          >
                            <ExternalLink size={12} />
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
        )}

        {/* Tab 2: Payments Content */}
        {activeTab === 'payments' && (
          <div className="flex-1 overflow-auto min-h-0 p-5">
            {paymentLoading ? (
              <div className="py-16 text-center text-slate-400 text-xs flex flex-col items-center gap-2">
                <RefreshCw size={20} className="animate-spin text-emerald-600" />
                <span>Loading payment logs...</span>
              </div>
            ) : filteredPayments.length === 0 ? (
              <div className="py-16 text-center text-slate-400 text-xs">
                <CreditCard size={32} className="mx-auto text-slate-300 mb-2" />
                <p className="font-semibold text-slate-600">No Payment Records Found</p>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  No advance or subsequent payments recorded for this challan yet.
                </p>
              </div>
            ) : (
              <div className="border border-slate-200/80 rounded-xl overflow-hidden shadow-xs">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50/80 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                      <th className="py-3 px-4">Receipt / Log #</th>
                      <th className="py-3 px-4">Date & Time</th>
                      <th className="py-3 px-4 text-right">Payment Amount (₹)</th>
                      <th className="py-3 px-4 text-center">Type</th>
                      <th className="py-3 px-4">Followed Up By</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredPayments.map((p, idx) => {
                      const isAdv = Boolean(p.is_advance);
                      const dt = p.payment_timestamp
                        ? new Date(p.payment_timestamp).toLocaleString('en-IN', {
                            dateStyle: 'medium',
                            timeStyle: 'short'
                          })
                        : '-';
                      return (
                        <tr key={p.id || idx} className="hover:bg-slate-50/70 transition-colors">
                          <td className="py-3 px-4 font-mono font-bold text-slate-700">
                            #{p.id || idx + 1}
                          </td>
                          <td className="py-3 px-4 text-slate-600 font-medium">{dt}</td>
                          <td className="py-3 px-4 text-right font-black text-emerald-700">
                            {formatInr(p.payment_amount)}
                          </td>
                          <td className="py-3 px-4 text-center">
                            {isAdv ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                                <CheckCircle2 size={11} className="text-amber-600" />
                                Advance
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-sky-50 text-sky-800 border border-sky-200">
                                <Clock size={11} className="text-sky-600" />
                                Payment
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-slate-700 font-semibold">
                            {p.follow_up_by ? (
                              <span className="inline-flex items-center gap-1.5 text-xs">
                                <User size={13} className="text-slate-400" />
                                {p.follow_up_by}
                              </span>
                            ) : (
                              '-'
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* Modal Footer */}
        <div className="px-5 py-3 border-t border-slate-100 bg-slate-50/60 flex items-center justify-between text-xs text-slate-500 flex-shrink-0">
          <div>
            Total:{' '}
            <span className="font-bold text-slate-700">
              {activeTab === 'invoices' ? filteredInvoices.length : filteredPayments.length}
            </span>{' '}
            {activeTab === 'invoices' ? 'invoice(s)' : 'payment record(s)'}
          </div>
          <button
            onClick={onClose}
            className="px-4 py-1.5 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-xl font-bold transition cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

