import React, { useState, useMemo, useEffect } from 'react';
import { BookOpen, Search, FileText, Download, Printer, Users, Package, Landmark, Receipt } from 'lucide-react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import toast from 'react-hot-toast';
import useDataStore from '../../store/dataStore';

const readStoreList = (key) => {
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch (_) {
    return [];
  }
};

export default function LedgerPage() {
  const { items, customers, vendors, quotations, inventorySummary } = useDataStore();

  const [activeTab, setActiveTab] = useState('party'); // 'party' | 'item' | 'cashbank' | 'salespurchase'
  const [searchQuery, setSearchQuery] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [selectedParty, setSelectedParty] = useState('All');
  const [selectedItemCode, setSelectedItemCode] = useState('All');
  const [cashBankMode, setCashBankMode] = useState('All'); // 'All' | 'Cash' | 'Bank'

  const [purchases, setPurchases] = useState([]);
  const [paymentLogs, setPaymentLogs] = useState([]);
  const [paymentProgress, setPaymentProgress] = useState([]);

  useEffect(() => {
    setPurchases(readStoreList('ims_purchases'));
    setPaymentLogs(readStoreList('ims_payment_logs'));
    setPaymentProgress(readStoreList('ims_quotation_payment_progress'));
  }, [activeTab]);

  const inDateRange = (dateStr) => {
    if (!dateStr) return true;
    const d = String(dateStr).slice(0, 10);
    if (fromDate && d < fromDate) return false;
    if (toDate && d > toDate) return false;
    return true;
  };

  // 1. PARTY LEDGER
  const partyOptions = useMemo(() => {
    const set = new Set();
    (customers || []).forEach(c => c.name && set.add(c.name));
    (vendors || []).forEach(v => v.name && set.add(v.name));
    return ['All', ...Array.from(set).sort()];
  }, [customers, vendors]);

  const partyRows = useMemo(() => {
    const raw = [];
    (quotations || []).forEach(q => {
      if (['Confirmed', 'In Progress', 'Completed', 'Accepted'].includes(q.status)) {
        raw.push({
          date: q.date || '',
          party: q.customerName || '-',
          ref: q.quotationNo || '-',
          type: 'Sales / Order',
          debit: Number(q.totalAmount || 0),
          credit: 0,
        });
      }
    });
    purchases.forEach(p => {
      raw.push({
        date: p.docDate || p.date || '',
        party: p.vendor || p.vendorName || '-',
        ref: p.docNo || p.purchaseNo || '-',
        type: 'Purchase',
        debit: 0,
        credit: Number(p.amount || p.totalAmount || 0),
      });
    });
    paymentLogs.forEach(l => {
      raw.push({
        date: (l.payment_date || l.payment_timestamp || '').slice(0, 10),
        party: l.client_name || l.customer_name || '-',
        ref: l.quotation_no || '-',
        type: `Receipt (${l.payment_mode || 'Cash'})`,
        debit: 0,
        credit: Number(l.amount || l.payment_amount || 0),
      });
    });

    const filtered = raw
      .filter(r => inDateRange(r.date))
      .filter(r => selectedParty === 'All' || r.party === selectedParty)
      .filter(r => !searchQuery || r.party.toLowerCase().includes(searchQuery.toLowerCase()) || r.ref.toLowerCase().includes(searchQuery.toLowerCase()))
      .sort((a, b) => String(a.date).localeCompare(String(b.date)));

    let running = 0;
    return filtered.map(r => {
      running += r.debit - r.credit;
      return { ...r, balance: running };
    });
  }, [quotations, purchases, paymentLogs, fromDate, toDate, selectedParty, searchQuery]);

  // 2. ITEM LEDGER
  const itemRows = useMemo(() => {
    const summaryMap = {};
    (inventorySummary || []).forEach(s => {
      if (s.item_code) summaryMap[s.item_code.toLowerCase()] = s;
    });
    return (items || [])
      .filter(i => selectedItemCode === 'All' || i.ItemCode === selectedItemCode)
      .filter(i => !searchQuery || (i.ItemCode || '').toLowerCase().includes(searchQuery.toLowerCase()) || (i.ItemName || '').toLowerCase().includes(searchQuery.toLowerCase()))
      .map(i => {
        const s = summaryMap[(i.ItemCode || '').toLowerCase()] || {};
        const opening = Number(i.OpeningQty || 0);
        const purchase = Number(s.purchase_qty || 0);
        const sales = Number(s.sales_qty || 0);
        const purRet = Number(s.purchase_return_qty || 0);
        const salRet = Number(s.sales_return_qty || 0);
        const closing = opening + purchase - sales - purRet + salRet;
        return {
          code: i.ItemCode,
          name: i.ItemName,
          brand: i.BrandName || '-',
          opening,
          purchase,
          sales,
          returns: salRet - purRet,
          closing,
        };
      });
  }, [items, inventorySummary, selectedItemCode, searchQuery]);

  // 3. CASH & BANK LEDGER
  const cashBankRows = useMemo(() => {
    const raw = paymentLogs.map(l => {
      const mode = l.payment_mode || 'Cash';
      const isCash = mode.toLowerCase() === 'cash';
      return {
        date: (l.payment_date || l.payment_timestamp || '').slice(0, 10),
        ref: l.quotation_no || '-',
        party: l.client_name || l.customer_name || '-',
        mode,
        channel: isCash ? 'Cash' : 'Bank',
        receipt: Number(l.amount || l.payment_amount || 0),
        payment: 0,
      };
    });

    const filtered = raw
      .filter(r => inDateRange(r.date))
      .filter(r => cashBankMode === 'All' || r.channel === cashBankMode)
      .filter(r => !searchQuery || r.party.toLowerCase().includes(searchQuery.toLowerCase()) || r.ref.toLowerCase().includes(searchQuery.toLowerCase()))
      .sort((a, b) => String(a.date).localeCompare(String(b.date)));

    let running = 0;
    return filtered.map(r => {
      running += r.receipt - r.payment;
      return { ...r, balance: running };
    });
  }, [paymentLogs, fromDate, toDate, cashBankMode, searchQuery]);

  // 4. SALES & PURCHASE LEDGER
  const salesPurchaseRows = useMemo(() => {
    const progMap = {};
    paymentProgress.forEach(p => {
      if (p.quotation_no) progMap[p.quotation_no] = p;
    });

    const rows = [];
    (quotations || []).forEach(q => {
      const prog = progMap[q.quotationNo] || {};
      const total = Number(q.totalAmount || 0);
      const paid = Number(prog.total_payment_made || prog.paid_amount || 0);
      const pending = Math.max(0, total - paid);
      rows.push({
        date: q.date || '',
        docNo: q.quotationNo || '-',
        type: 'Sales',
        party: q.customerName || '-',
        total,
        paid,
        pending,
        status: pending === 0 && total > 0 ? 'Paid' : paid > 0 ? 'Partial' : 'Pending',
      });
    });

    purchases.forEach(p => {
      const total = Number(p.amount || p.totalAmount || 0);
      rows.push({
        date: p.docDate || p.date || '',
        docNo: p.docNo || p.purchaseNo || '-',
        type: 'Purchase',
        party: p.vendor || p.vendorName || '-',
        total,
        paid: total,
        pending: 0,
        status: 'Paid',
      });
    });

    return rows
      .filter(r => inDateRange(r.date))
      .filter(r => !searchQuery || r.docNo.toLowerCase().includes(searchQuery.toLowerCase()) || r.party.toLowerCase().includes(searchQuery.toLowerCase()))
      .sort((a, b) => String(b.date).localeCompare(String(a.date)));
  }, [quotations, purchases, paymentProgress, fromDate, toDate, searchQuery]);

  const handleExportExcel = () => {
    const dataMap = {
      party: partyRows,
      item: itemRows,
      cashbank: cashBankRows,
      salespurchase: salesPurchaseRows,
    };
    const rows = dataMap[activeTab] || [];
    if (rows.length === 0) {
      toast.error('No records to export');
      return;
    }
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, activeTab.toUpperCase());
    XLSX.writeFile(wb, `Ledger_${activeTab}_${new Date().toISOString().slice(0, 10)}.xlsx`);
    toast.success('Exported to Excel');
  };

  const handleExportPDF = () => {
    const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
    doc.setFontSize(14);
    doc.text(`Ledger Report — ${activeTab.toUpperCase()}`, 40, 36);
    const bodyMap = {
      party: partyRows.map(r => [r.date, r.party, r.ref, r.type, r.debit, r.credit, r.balance]),
      item: itemRows.map(r => [r.code, r.name, r.brand, r.opening, r.purchase, r.sales, r.returns, r.closing]),
      cashbank: cashBankRows.map(r => [r.date, r.ref, r.party, r.mode, r.receipt, r.payment, r.balance]),
      salespurchase: salesPurchaseRows.map(r => [r.date, r.docNo, r.type, r.party, r.total, r.paid, r.pending, r.status]),
    };
    const headMap = {
      party: [['Date', 'Party', 'Ref', 'Type', 'Debit', 'Credit', 'Balance']],
      item: [['Code', 'Item Name', 'Brand', 'Opening', 'Purchase', 'Sales', 'Returns', 'Closing']],
      cashbank: [['Date', 'Ref', 'Party', 'Mode', 'Receipt', 'Payment', 'Balance']],
      salespurchase: [['Date', 'Doc #', 'Type', 'Party', 'Total', 'Paid', 'Pending', 'Status']],
    };
    autoTable(doc, { startY: 52, head: headMap[activeTab], body: bodyMap[activeTab], styles: { fontSize: 8 } });
    doc.save(`Ledger_${activeTab}_${new Date().toISOString().slice(0, 10)}.pdf`);
    toast.success('Exported to PDF');
  };

  const tabs = [
    { id: 'party', label: 'Party Ledger', icon: Users },
    { id: 'item', label: 'Item Ledger', icon: Package },
    { id: 'cashbank', label: 'Cash & Bank Ledger', icon: Landmark },
    { id: 'salespurchase', label: 'Sales & Purchase Ledger', icon: Receipt },
  ];

  return (
    <div className="w-full h-full flex flex-col min-h-0 space-y-3">
      {/* Top Tabs & Export Toolbar */}
      <div className="bg-white p-3 rounded-2xl border border-slate-200/80 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-3 shrink-0">
        <div className="flex flex-wrap gap-1.5 bg-slate-100 p-1 rounded-xl">
          {tabs.map(t => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
                activeTab === t.id ? 'bg-white text-sky-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <t.icon size={14} />
              <span>{t.label}</span>
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <button onClick={handleExportPDF} className="px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer">
            <FileText size={14} /> PDF
          </button>
          <button onClick={handleExportExcel} className="px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer">
            <Download size={14} /> Excel
          </button>
          <button onClick={() => window.print()} className="px-3 py-1.5 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer">
            <Printer size={14} /> Print
          </button>
        </div>
      </div>

      {/* Filters Row */}
      <div className="bg-white p-2.5 rounded-2xl border border-slate-200/80 shadow-sm flex flex-wrap items-center gap-2 shrink-0">
        <div className="relative flex-1 min-w-[200px]">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Search party, item, doc #..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full h-9 pl-9 pr-3 rounded-xl border border-slate-200 bg-slate-50/70 text-xs focus:outline-none focus:border-sky-500"
          />
        </div>

        {activeTab === 'party' && (
          <select value={selectedParty} onChange={(e) => setSelectedParty(e.target.value)} className="h-9 px-3 rounded-xl border border-slate-200 bg-slate-50/70 text-xs font-semibold">
            {partyOptions.map(p => <option key={p} value={p}>{p === 'All' ? 'All Parties' : p}</option>)}
          </select>
        )}

        {activeTab === 'item' && (
          <select value={selectedItemCode} onChange={(e) => setSelectedItemCode(e.target.value)} className="h-9 px-3 rounded-xl border border-slate-200 bg-slate-50/70 text-xs font-semibold">
            <option value="All">All Items</option>
            {(items || []).map(i => <option key={i.ItemCode} value={i.ItemCode}>{i.ItemCode} - {i.ItemName}</option>)}
          </select>
        )}

        {activeTab === 'cashbank' && (
          <select value={cashBankMode} onChange={(e) => setCashBankMode(e.target.value)} className="h-9 px-3 rounded-xl border border-slate-200 bg-slate-50/70 text-xs font-semibold">
            <option value="All">All (Cash &amp; Bank)</option>
            <option value="Cash">Cash Only</option>
            <option value="Bank">Bank / UPI / NEFT</option>
          </select>
        )}

        <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="h-9 px-2.5 rounded-xl border border-slate-200 bg-slate-50/70 text-xs font-semibold" />
        <span className="text-xs text-slate-400">-</span>
        <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="h-9 px-2.5 rounded-xl border border-slate-200 bg-slate-50/70 text-xs font-semibold" />
      </div>

      {/* Ledger Table */}
      <div className="flex-1 min-h-0 bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-auto">
        {activeTab === 'party' && (
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-100 border-b border-slate-200 text-[11px] font-bold text-slate-700 uppercase [&_th]:text-left">
              <tr>
                <th className="py-2.5 px-4">Ref #</th>
                <th className="py-2.5 px-4">Date</th>
                <th className="py-2.5 px-4">Party</th>
                <th className="py-2.5 px-4">Type</th>
                <th className="py-2.5 px-4">Debit</th>
                <th className="py-2.5 px-4">Credit</th>
                <th className="py-2.5 px-4">Balance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {partyRows.map((r, i) => (
                <tr key={i} className="hover:bg-sky-50/40">
                  <td className="py-2.5 px-4">
                    <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-sky-50 text-sky-700 border border-sky-200/80 font-mono font-bold text-[11px] shadow-2xs">
                      {r.ref}
                    </span>
                  </td>
                  <td className="py-2.5 px-4 font-semibold text-slate-600">{r.date || '-'}</td>
                  <td className="py-2.5 px-4 font-bold text-slate-800">{r.party}</td>
                  <td className="py-2.5 px-4 text-slate-600">{r.type}</td>
                  <td className="py-2.5 px-4 font-bold text-rose-600">{r.debit > 0 ? `₹${r.debit.toLocaleString('en-IN')}` : '-'}</td>
                  <td className="py-2.5 px-4 font-bold text-emerald-700">{r.credit > 0 ? `₹${r.credit.toLocaleString('en-IN')}` : '-'}</td>
                  <td className="py-2.5 px-4 font-black text-slate-900">₹{r.balance.toLocaleString('en-IN')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {activeTab === 'item' && (
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-100 border-b border-slate-200 text-[11px] font-bold text-slate-700 uppercase [&_th]:text-left">
              <tr>
                <th className="py-2.5 px-4">Item Code</th>
                <th className="py-2.5 px-4">Item Name</th>
                <th className="py-2.5 px-4">Brand</th>
                <th className="py-2.5 px-4">Opening</th>
                <th className="py-2.5 px-4">Purchase</th>
                <th className="py-2.5 px-4">Sales</th>
                <th className="py-2.5 px-4">Returns</th>
                <th className="py-2.5 px-4">Closing</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {itemRows.map((r, i) => (
                <tr key={i} className="hover:bg-sky-50/40">
                  <td className="py-2.5 px-4">
                    <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-sky-50 text-sky-700 border border-sky-200/80 font-mono font-bold text-[11px] shadow-2xs">
                      {r.code}
                    </span>
                  </td>
                  <td className="py-2.5 px-4 font-bold text-slate-800">{r.name}</td>
                  <td className="py-2.5 px-4 text-slate-600">{r.brand}</td>
                  <td className="py-2.5 px-4 font-bold">{r.opening}</td>
                  <td className="py-2.5 px-4 font-bold text-emerald-700">+{r.purchase}</td>
                  <td className="py-2.5 px-4 font-bold text-rose-600">-{r.sales}</td>
                  <td className="py-2.5 px-4 font-bold text-amber-700">{r.returns}</td>
                  <td className="py-2.5 px-4 font-black text-sky-700">{r.closing}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {activeTab === 'cashbank' && (
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-100 border-b border-slate-200 text-[11px] font-bold text-slate-700 uppercase [&_th]:text-left">
              <tr>
                <th className="py-2.5 px-4">Ref #</th>
                <th className="py-2.5 px-4">Date</th>
                <th className="py-2.5 px-4">Party</th>
                <th className="py-2.5 px-4">Mode</th>
                <th className="py-2.5 px-4">Receipt</th>
                <th className="py-2.5 px-4">Payment</th>
                <th className="py-2.5 px-4">Balance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {cashBankRows.map((r, i) => (
                <tr key={i} className="hover:bg-sky-50/40">
                  <td className="py-2.5 px-4">
                    <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-sky-50 text-sky-700 border border-sky-200/80 font-mono font-bold text-[11px] shadow-2xs">
                      {r.ref}
                    </span>
                  </td>
                  <td className="py-2.5 px-4 font-semibold text-slate-600">{r.date || '-'}</td>
                  <td className="py-2.5 px-4 font-bold text-slate-800">{r.party}</td>
                  <td className="py-2.5 px-4 font-semibold text-indigo-700">{r.mode}</td>
                  <td className="py-2.5 px-4 font-bold text-emerald-700">₹{r.receipt.toLocaleString('en-IN')}</td>
                  <td className="py-2.5 px-4 font-bold text-rose-600">{r.payment > 0 ? `₹${r.payment.toLocaleString('en-IN')}` : '-'}</td>
                  <td className="py-2.5 px-4 font-black text-slate-900">₹{r.balance.toLocaleString('en-IN')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {activeTab === 'salespurchase' && (
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-100 border-b border-slate-200 text-[11px] font-bold text-slate-700 uppercase [&_th]:text-left">
              <tr>
                <th className="py-2.5 px-4">Doc #</th>
                <th className="py-2.5 px-4">Date</th>
                <th className="py-2.5 px-4">Type</th>
                <th className="py-2.5 px-4">Party</th>
                <th className="py-2.5 px-4">Total Amt</th>
                <th className="py-2.5 px-4">Paid Amt</th>
                <th className="py-2.5 px-4">Pending Amt</th>
                <th className="py-2.5 px-4">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {salesPurchaseRows.map((r, i) => (
                <tr key={i} className="hover:bg-sky-50/40">
                  <td className="py-2.5 px-4">
                    <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-sky-50 text-sky-700 border border-sky-200/80 font-mono font-bold text-[11px] shadow-2xs">
                      {r.docNo}
                    </span>
                  </td>
                  <td className="py-2.5 px-4 font-semibold text-slate-600">{r.date || '-'}</td>
                  <td className="py-2.5 px-4 font-bold">{r.type}</td>
                  <td className="py-2.5 px-4 font-bold text-slate-800">{r.party}</td>
                  <td className="py-2.5 px-4 font-bold">₹{r.total.toLocaleString('en-IN')}</td>
                  <td className="py-2.5 px-4 font-bold text-emerald-700">₹{r.paid.toLocaleString('en-IN')}</td>
                  <td className="py-2.5 px-4 font-bold text-rose-600">₹{r.pending.toLocaleString('en-IN')}</td>
                  <td className="py-2.5 px-4">
                    <span className={`px-2 py-0.5 rounded text-[10px] font-black uppercase ${
                      r.status === 'Paid' ? 'bg-emerald-100 text-emerald-700' : r.status === 'Partial' ? 'bg-amber-100 text-amber-700' : 'bg-rose-100 text-rose-700'
                    }`}>
                      {r.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
