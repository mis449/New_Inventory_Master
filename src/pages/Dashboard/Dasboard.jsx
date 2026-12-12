import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Box,
  Package,
  Layers,
  TrendingUp,
  ArrowRight,
  RefreshCw,
  ShoppingCart,
  FileText,
  CreditCard,
  Activity
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend
} from 'recharts';
import useDataStore from '../../store/dataStore';
import { fetchDashboardKPIs } from '../../services/DashboardService';
import { getDeadStockSummaryCounts } from '../../services/deadStockService';
import { getQuotations } from '../../services/quotationService';
import { getInvoices } from '../../services/InvoiceService';
import { getPurchases } from '../../services/PurchaseService';

const STOCK_COLORS = ['#10b981', '#f59e0b', '#ef4444'];
const MOVEMENT_COLORS = ['#0ea5e9', '#f59e0b', '#f43f5e'];

export default function Dasboard() {
  const navigate = useNavigate();
  const { items, inventorySummary, quotations: storeQuotations } = useDataStore();

  const [kpis, setKpis] = useState({
    totalProducts: 0,
    lowStockAlerts: 0,
    allItemsTotalMrp: 0,
    brandTotalValue: null
  });
  const [deadStockCounts, setDeadStockCounts] = useState({ total: 0, fast: 0, slow: 0, dead: 0 });
  const [moduleStats, setModuleStats] = useState({ quotations: 0, invoices: 0, purchases: 0 });
  const [isLoading, setIsLoading] = useState(true);

  const loadDashboardData = async () => {
    setIsLoading(true);
    try {
      const [kpiRes, deadRes, quotRes, invRes, purRes] = await Promise.all([
        fetchDashboardKPIs(),
        getDeadStockSummaryCounts(),
        getQuotations({ limit: 500 }),
        getInvoices(),
        getPurchases()
      ]);
      setKpis(kpiRes);
      setDeadStockCounts(deadRes);
      setModuleStats({
        quotations: quotRes?.count || quotRes?.data?.length || 0,
        invoices: Array.isArray(invRes) ? invRes.length : 0,
        purchases: Array.isArray(purRes) ? purRes.length : 0
      });
    } catch (err) {
      console.error('Error loading dashboard:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadDashboardData();
  }, [items.length, inventorySummary.length]);

  // Stock Health Donut Data
  const stockHealthData = useMemo(() => {
    const summaryMap = new Map(
      (inventorySummary || []).map((s) => [String(s.item_code || '').trim().toLowerCase(), s])
    );
    let full = 0;
    let low = 0;
    let out = 0;

    (items || []).forEach((item) => {
      const key = String(item.ItemCode || item.code || '').trim().toLowerCase();
      const qty = Number(summaryMap.get(key)?.closing_qty ?? item.StockQty ?? 0);
      if (qty >= 50) full++;
      else if (qty > 0) low++;
      else out++;
    });

    if (full === 0 && low === 0 && out === 0) {
      return [
        { name: 'Stock Full', value: 0 },
        { name: 'Low Stock', value: 0 },
        { name: 'Out of Stock', value: 0 }
      ];
    }
    return [
      { name: 'Stock Full', value: full },
      { name: 'Low Stock', value: low },
      { name: 'Out of Stock', value: out }
    ];
  }, [items, inventorySummary]);

  // Stock Movement Donut Data
  const movementData = useMemo(
    () => [
      { name: 'Fast Moving', value: deadStockCounts.fast || 0 },
      { name: 'Slow Moving', value: deadStockCounts.slow || 0 },
      { name: 'Dead Stock', value: deadStockCounts.dead || 0 }
    ],
    [deadStockCounts]
  );

  // Top Brands Bar Chart Data
  const brandChartData = useMemo(() => {
    const map = new Map();
    (items || []).forEach((item) => {
      const brand = (item.BrandName || item.ITMBrandName || 'Other').trim() || 'Other';
      const val = Number(item.MRP ?? item.ItmQtyRate ?? 0);
      const prev = map.get(brand) || { brand, count: 0, value: 0 };
      prev.count += 1;
      prev.value += val;
      map.set(brand, prev);
    });
    return Array.from(map.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 7);
  }, [items]);

  // Monthly Activity Trend (computed from local summary or clean baseline)
  const monthlyTrendData = useMemo(() => {
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'];
    const totalSales = (inventorySummary || []).reduce((s, r) => s + Number(r.sales_qty || 0), 0);
    const totalPurch = (inventorySummary || []).reduce((s, r) => s + Number(r.purchase_qty || 0), 0);
    return months.map((month, idx) => ({
      month,
      Purchases: idx === months.length - 1 ? totalPurch : 0,
      Sales: idx === months.length - 1 ? totalSales : 0
    }));
  }, [inventorySummary]);

  return (
    <div className="space-y-4 flex flex-col h-full overflow-y-auto pb-4">
      {/* Top Action Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base sm:text-lg font-bold text-slate-900">Executive Overview</h2>
          <p className="text-xs text-slate-500">Real-time inventory health, brand distribution & module activity</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={loadDashboardData}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs font-semibold shadow-sm transition-all"
          >
            <RefreshCw size={14} className={isLoading ? 'animate-spin text-sky-600' : ''} />
            <span>Refresh</span>
          </button>
          <button
            onClick={() => navigate('/create-indent')}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold shadow-sm shadow-sky-600/20 transition-all"
          >
            <span>Open Inventory</span>
            <ArrowRight size={14} />
          </button>
        </div>
      </div>

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-gradient-to-br from-sky-600 via-sky-500 to-blue-600 rounded-2xl p-4 text-white shadow-sm flex items-center justify-between">
          <div>
            <span className="text-sky-100 text-[11px] font-bold uppercase tracking-wider">Total Products</span>
            <p className="text-3xl font-extrabold mt-1 leading-none">
              {isLoading ? '...' : kpis.totalProducts.toLocaleString('en-IN')}
            </p>
          </div>
          <div className="w-11 h-11 rounded-2xl bg-white/15 border border-white/20 flex items-center justify-center">
            <Box size={20} />
          </div>
        </div>

        <div className="bg-gradient-to-br from-rose-600 via-rose-500 to-pink-600 rounded-2xl p-4 text-white shadow-sm flex items-center justify-between">
          <div>
            <span className="text-rose-100 text-[11px] font-bold uppercase tracking-wider">Low Stock Alerts</span>
            <p className="text-3xl font-extrabold mt-1 leading-none">
              {isLoading ? '...' : kpis.lowStockAlerts.toLocaleString('en-IN')}
            </p>
          </div>
          <div className="w-11 h-11 rounded-2xl bg-white/15 border border-white/20 flex items-center justify-center">
            <Package size={20} />
          </div>
        </div>

        <div className="bg-gradient-to-br from-indigo-600 via-indigo-500 to-violet-600 rounded-2xl p-4 text-white shadow-sm flex items-center justify-between">
          <div className="min-w-0">
            <span className="text-indigo-100 text-[11px] font-bold uppercase tracking-wider">Total Catalog Value</span>
            <p className="text-2xl sm:text-3xl font-extrabold mt-1 leading-none truncate">
              {isLoading ? '...' : `₹${Math.round(kpis.allItemsTotalMrp).toLocaleString('en-IN')}`}
            </p>
          </div>
          <div className="w-11 h-11 rounded-2xl bg-white/15 border border-white/20 flex items-center justify-center flex-shrink-0">
            <Layers size={20} />
          </div>
        </div>

        <div className="bg-gradient-to-br from-emerald-600 via-emerald-500 to-teal-600 rounded-2xl p-4 text-white shadow-sm flex items-center justify-between">
          <div>
            <span className="text-emerald-100 text-[11px] font-bold uppercase tracking-wider">Active Quotations</span>
            <p className="text-3xl font-extrabold mt-1 leading-none">
              {isLoading ? '...' : moduleStats.quotations.toLocaleString('en-IN')}
            </p>
          </div>
          <div className="w-11 h-11 rounded-2xl bg-white/15 border border-white/20 flex items-center justify-center">
            <TrendingUp size={20} />
          </div>
        </div>
      </div>

      {/* Charts Row 1: Area Trend + Stock Health Pie */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200/80 shadow-sm p-4 flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Purchase vs Sales Trend</h3>
              <p className="text-[11px] text-slate-500">Monthly stock movement comparison</p>
            </div>
            <span className="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-sky-50 text-sky-700 border border-sky-100">
              Units
            </span>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={monthlyTrendData} margin={{ top: 10, right: 16, left: -12, bottom: 0 }}>
                <defs>
                  <linearGradient id="colorPurch" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#0ea5e9" stopOpacity={0.25} />
                    <stop offset="95%" stopColor="#0ea5e9" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="colorSales" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10b981" stopOpacity={0.25} />
                    <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ borderRadius: '12px', border: '1px solid #e2e8f0', fontSize: '12px' }} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Area type="monotone" dataKey="Purchases" stroke="#0ea5e9" strokeWidth={2.5} fillOpacity={1} fill="url(#colorPurch)" />
                <Area type="monotone" dataKey="Sales" stroke="#10b981" strokeWidth={2.5} fillOpacity={1} fill="url(#colorSales)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200/80 shadow-sm p-4 flex flex-col">
          <div className="mb-3">
            <h3 className="text-sm font-bold text-slate-900">Stock Health Distribution</h3>
            <p className="text-[11px] text-slate-500">Breakdown by stock availability</p>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={stockHealthData}
                  cx="50%"
                  cy="45%"
                  innerRadius={52}
                  outerRadius={80}
                  paddingAngle={4}
                  dataKey="value"
                >
                  {stockHealthData.map((_, idx) => (
                    <Cell key={idx} fill={STOCK_COLORS[idx % STOCK_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip contentStyle={{ borderRadius: '12px', border: '1px solid #e2e8f0', fontSize: '12px' }} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Charts Row 2: Top Brands Bar + Stock Movement Pie + Quick Module Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200/80 shadow-sm p-4 flex flex-col">
          <div className="mb-3">
            <h3 className="text-sm font-bold text-slate-900">Top Brands by Product Count</h3>
            <p className="text-[11px] text-slate-500">Catalog distribution across brands</p>
          </div>
          <div className="h-60 w-full">
            {brandChartData.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-400">
                No brand data available yet. Add products in Item Details.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={brandChartData} margin={{ top: 10, right: 12, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                  <XAxis dataKey="brand" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ borderRadius: '12px', border: '1px solid #e2e8f0', fontSize: '12px' }} />
                  <Bar dataKey="count" name="Products" fill="#0284c7" radius={[8, 8, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200/80 shadow-sm p-4 flex flex-col">
          <div className="mb-3">
            <h3 className="text-sm font-bold text-slate-900">Stock Aging & Movement</h3>
            <p className="text-[11px] text-slate-500">Fast, Slow & Dead Stock ratio</p>
          </div>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={movementData}
                  cx="50%"
                  cy="45%"
                  innerRadius={45}
                  outerRadius={74}
                  paddingAngle={4}
                  dataKey="value"
                >
                  {movementData.map((_, idx) => (
                    <Cell key={idx} fill={MOVEMENT_COLORS[idx % MOVEMENT_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip contentStyle={{ borderRadius: '12px', border: '1px solid #e2e8f0', fontSize: '12px' }} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-3 bg-white rounded-2xl border border-slate-200/80 shadow-sm p-4 flex flex-col justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Module Activity</h3>
            <p className="text-[11px] text-slate-500">Quick navigation & counts</p>
          </div>

          <div className="space-y-2.5 flex-1 flex flex-col justify-center">
            <button
              onClick={() => navigate('/purchase')}
              className="w-full p-3 rounded-xl bg-slate-50 hover:bg-sky-50 border border-slate-200/70 hover:border-sky-200 flex items-center justify-between transition-all text-left"
            >
              <div className="flex items-center gap-2.5">
                <ShoppingCart size={16} className="text-sky-600" />
                <span className="text-xs font-bold text-slate-700">Purchases</span>
              </div>
              <span className="text-sm font-extrabold text-slate-900">{moduleStats.purchases}</span>
            </button>

            <button
              onClick={() => navigate('/sales')}
              className="w-full p-3 rounded-xl bg-slate-50 hover:bg-emerald-50 border border-slate-200/70 hover:border-emerald-200 flex items-center justify-between transition-all text-left"
            >
              <div className="flex items-center gap-2.5">
                <FileText size={16} className="text-emerald-600" />
                <span className="text-xs font-bold text-slate-700">Quotations</span>
              </div>
              <span className="text-sm font-extrabold text-slate-900">{moduleStats.quotations}</span>
            </button>

            <button
              onClick={() => navigate('/payments')}
              className="w-full p-3 rounded-xl bg-slate-50 hover:bg-indigo-50 border border-slate-200/70 hover:border-indigo-200 flex items-center justify-between transition-all text-left"
            >
              <div className="flex items-center gap-2.5">
                <CreditCard size={16} className="text-indigo-600" />
                <span className="text-xs font-bold text-slate-700">Invoices</span>
              </div>
              <span className="text-sm font-extrabold text-slate-900">{moduleStats.invoices}</span>
            </button>

            <button
              onClick={() => navigate('/item-summary')}
              className="w-full p-3 rounded-xl bg-slate-50 hover:bg-rose-50 border border-slate-200/70 hover:border-rose-200 flex items-center justify-between transition-all text-left"
            >
              <div className="flex items-center gap-2.5">
                <Activity size={16} className="text-rose-600" />
                <span className="text-xs font-bold text-slate-700">Dead Stock</span>
              </div>
              <span className="text-sm font-extrabold text-slate-900">{deadStockCounts.dead}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Quotations & Orders Status Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-4">
          <div className="mb-3">
            <h3 className="text-sm font-bold text-slate-900">Quotations Status</h3>
            <p className="text-[11px] text-slate-500">Active, Follow Ups, Accepted &amp; Rejected</p>
          </div>
          <div className="h-[210px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={[
                  { name: 'Active', count: (storeQuotations || []).filter(q => !q.status || q.status === 'Active' || q.status === 'Pending').length },
                  { name: 'Follow Ups', count: (storeQuotations || []).filter(q => q.status === 'Follow Ups').length },
                  { name: 'Accepted', count: (storeQuotations || []).filter(q => q.status === 'Accepted').length },
                  { name: 'Rejected', count: (storeQuotations || []).filter(q => q.status === 'Rejected').length },
                ]}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                <Tooltip contentStyle={{ borderRadius: '12px', border: '1px solid #e2e8f0', fontSize: '12px' }} />
                <Bar dataKey="count" fill="#0284c7" radius={[8, 8, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-4">
          <div className="mb-3">
            <h3 className="text-sm font-bold text-slate-900">Orders Status</h3>
            <p className="text-[11px] text-slate-500">Confirmed, In Progress &amp; Completed</p>
          </div>
          <div className="h-[210px]">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={[
                    { name: 'Confirmed', value: (storeQuotations || []).filter(q => q.status === 'Confirmed' || q.status === 'Challan Submitted').length },
                    { name: 'In Progress', value: (storeQuotations || []).filter(q => q.status === 'In Progress').length },
                    { name: 'Completed', value: (storeQuotations || []).filter(q => q.status === 'Completed' || q.status === 'Final').length },
                  ]}
                  cx="50%"
                  cy="45%"
                  innerRadius={45}
                  outerRadius={72}
                  paddingAngle={4}
                  dataKey="value"
                >
                  <Cell fill="#0ea5e9" />
                  <Cell fill="#f59e0b" />
                  <Cell fill="#10b981" />
                </Pie>
                <Tooltip contentStyle={{ borderRadius: '12px', border: '1px solid #e2e8f0', fontSize: '12px' }} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
}
