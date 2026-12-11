import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Plus, Search, FileText, Eye, Trash2, ShoppingCart, Undo2, Copy, Download, CheckCircle2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { getChallans, getChallanById, getChallanByNo, deleteChallan, generateNextChallanNo } from '../../services/ChallanService';
import { getAllocationsByQuotationNo } from '../../services/allocationService';
import { getInvoicesByChallanId } from '../../services/InvoiceService';
import ChallanFormModal from './ChallanFormModal';
import DispatchFormModal from '../Sales/DispatchFormModal';
import { getRemainingItemsToChallan } from '../../utils/orderProgress';

// A challan's item lines live in the `items` JSON column. Section / sub-section
// rows are headings and carry no quantity.
const getChallanLines = (challan) =>
  (challan?.items || []).filter(l => l && l.type !== 'section' && l.type !== 'subsection');

const getChallanQty = (challan) =>
  getChallanLines(challan).reduce((sum, l) => sum + (Number(l.quantity || 0) || 0), 0);

const getChallanLineCount = (challan) => getChallanLines(challan).length;

export default function ChallanList({ conversionContext, clearConversionContext, onConvertToInvoice }) {
  const navigate = useNavigate();
  const [challans, setChallans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  
  const [showFormModal, setShowFormModal] = useState(false);
  const [selectedChallan, setSelectedChallan] = useState(null);
  const [showDispatchModal, setShowDispatchModal] = useState(false);
  const [selectedDispatchChallan, setSelectedDispatchChallan] = useState(null);
  const [previewChallan, setPreviewChallan] = useState(null);
  const [downloadChallan, setDownloadChallan] = useState(null);

  const location = useLocation();
  const autoOpenedRef = useRef(null);
  const returnToRef = useRef(null);

  useEffect(() => {
    if (location.state?.returnTo) {
      returnToRef.current = location.state.returnTo;
    }
    const targetId = location.state?.openChallanId;
    const targetNo = location.state?.openChallanNo;
    if (!targetId && !targetNo) return;
    if (loading) return;

    const targetKey = `${targetId || ''}_${targetNo || ''}`;
    if (autoOpenedRef.current === targetKey) return;
    autoOpenedRef.current = targetKey;

    const handleAutoOpen = async () => {
      let found = challans.find(c =>
        (targetId && String(c.id) === String(targetId)) ||
        (targetNo && c.challan_no === targetNo)
      );

      if (!found && targetId) {
        found = await getChallanById(targetId);
      }
      if (!found && targetNo) {
        found = await getChallanByNo(targetNo);
      }

      if (found) {
        setPreviewChallan(found);
      }
    };

    handleAutoOpen();
  }, [location.state, challans, loading]);

  useEffect(() => {
    fetchChallans();
  }, []);

  useEffect(() => {
    if (!conversionContext || !conversionContext.data) return;
    if (loading) return;

    let isMounted = true;

    const prepareChallanConversion = async () => {
      const rawOrderNo = conversionContext.data.quotationNo || conversionContext.data.quotation_no || '';
      const orderNo = rawOrderNo.replace(/-R\d+$/i, '').trim();

      // 1. Fetch allocations for this quotation
      const allocations = await getAllocationsByQuotationNo(orderNo);
      const allocLineMap = new Map();
      const allocCodeMap = new Map();
      (allocations || []).forEach(a => {
        if (a.item_line_id) {
          allocLineMap.set(String(a.item_line_id).trim(), Number(a.allocated_qty || 0));
        } else if (a.item_code) {
          allocCodeMap.set(a.item_code.trim().toLowerCase(), Number(a.allocated_qty || 0));
        }
      });

      // 2. Fetch past active challans for this quotation
      const pastChallans = challans.filter(c => (c.order_no || '').trim() === orderNo.trim() && c.status !== 'Cancelled');

      // 3. Check which past challans have been invoiced
      const invoicedChallanIds = new Set();
      for (const pc of pastChallans) {
        if (pc.id) {
          try {
            const invs = await getInvoicesByChallanId(pc.id);
            if (invs && invs.length > 0) {
              invoicedChallanIds.add(String(pc.id));
            }
          } catch (e) {
            console.warn('Error checking invoice for challan:', e);
          }
        }
      }

      // 4. Calculate uninvoiced challan quantities per line id and per item code
      const uninvoicedLineQtyMap = new Map();
      const uninvoicedCodeQtyMap = new Map();
      pastChallans.forEach(pc => {
        const isInvoiced = invoicedChallanIds.has(String(pc.id)) || pc.status === 'Completed';
        if (!isInvoiced) {
          const pItems = pc.items || [];
          pItems.forEach(pi => {
            if (!pi.type || pi.type === 'item') {
              const lineId = pi.id !== undefined && pi.id !== null ? String(pi.id).trim() : '';
              const code = (pi.itemCode || pi.item_code || '').trim().toLowerCase();
              const qty = Number(pi.quantity || pi.dispatchQty || 0);
              if (lineId) {
                uninvoicedLineQtyMap.set(lineId, (uninvoicedLineQtyMap.get(lineId) || 0) + qty);
              }
              if (code) {
                uninvoicedCodeQtyMap.set(code, (uninvoicedCodeQtyMap.get(code) || 0) + qty);
              }
            }
          });
        }
      });

      // 5. Build items for the new Challan based on allocated_qty - uninvoicedChallanQty
      const quotationItems = conversionContext.data.details?.items || conversionContext.data.items || [];
      const challanItems = [];

      quotationItems.forEach(item => {
        // Skip sections and subsections - Challan only contains actual items
        if (item.type && item.type !== 'item') {
          return;
        }

        const lineId = item.id !== undefined && item.id !== null ? String(item.id).trim() : '';
        const codeKey = (item.itemCode || item.item_code || '').trim().toLowerCase();

        // Prefer line-level allocation; fallback to code-level
        let allocQty = 0;
        let uninvoicedQty = 0;
        if (lineId && allocLineMap.has(lineId)) {
          allocQty = allocLineMap.get(lineId) || 0;
          uninvoicedQty = uninvoicedLineQtyMap.get(lineId) || 0;
        } else if (codeKey && allocCodeMap.has(codeKey)) {
          allocQty = allocCodeMap.get(codeKey) || 0;
          uninvoicedQty = uninvoicedCodeQtyMap.get(codeKey) || 0;
        }

        const newChallanQty = Math.max(0, allocQty - uninvoicedQty);

        if (newChallanQty > 0) {
          const origQty = Number(item.quantity) || Number(item.orderedQty) || 0;
          const unitPrice = Number(item.unitPrice ?? item.price ?? item.mrp ?? item.MRP ?? item.rate ?? 0);
          const disc = Number(item.discountPercent || 0);
          const addDisc = Number(item.addDiscount || 0);
          const tax = Number(item.taxPercent || 0);

          // Calculate exact unit net rate
          let unitNetRate;
          if (item.netRate !== undefined && item.netRate !== null && item.netRate !== '') {
            unitNetRate = Number(item.netRate);
          } else if (item.netAmount && origQty > 0) {
            unitNetRate = Math.round((Number(item.netAmount) / origQty) * 100) / 100;
          } else {
            const rowGross = 1 * unitPrice;
            const afterFirst = rowGross - rowGross * (disc / 100);
            const afterAdd = afterFirst - afterFirst * (addDisc / 100);
            const withTax = afterAdd + afterAdd * (tax / 100);
            unitNetRate = Math.round(withTax * 100) / 100;
          }

          // Exact net amount for newChallanQty
          const exactNetAmount = (newChallanQty === origQty && item.netAmount !== undefined && item.netAmount !== null)
            ? Number(item.netAmount)
            : Math.round(unitNetRate * newChallanQty * 100) / 100;

          challanItems.push({
            ...item,
            itemCode: item.itemCode || item.item_code || item.code || '',
            unitPrice: unitPrice,
            rate: unitNetRate,
            netRate: unitNetRate,
            netAmount: exactNetAmount,
            amount: exactNetAmount,
            thumbnail: item.thumbnail_supabase_url || item.thumbnail || '',
            thumbnail_supabase_url: item.thumbnail_supabase_url || '',
            quantity: newChallanQty,
            orderedQty: Number(item.orderedQty !== undefined ? item.orderedQty : (item.quantity || 0))
          });
        }
      });

      const hasSomethingToSend = challanItems.length > 0;

      if (!isMounted) return;

      if (clearConversionContext) {
        clearConversionContext();
      }

      if (!hasSomethingToSend) {
        toast.error('No un-challaned allocated items available for Challan generation.');
        return;
      }

      // Auto-open modal for conversion
      const nextChallanNo = await generateNextChallanNo();
      const newChallan = {
        challan_no: nextChallanNo,
        challan_date: new Date().toISOString().split('T')[0],
        customer_name: conversionContext.data.details?.basicInfo?.customer || conversionContext.data.customerName || '',
        person_name: conversionContext.data.details?.basicInfo?.customer || conversionContext.data.customerName || '',
        address: conversionContext.data.details?.basicInfo?.address || '',
        order_no: orderNo,
        quotation_id: conversionContext.data.id || '',
        order_date: conversionContext.data.date || '',
        through: '',
        items: challanItems,
        pipe: '',
        box: '',
        bag: '',
        bdls: '',
        total: '',
        status: 'Active'
      };

      setSelectedChallan(newChallan);
      setShowFormModal(true);
    };

    prepareChallanConversion();

    return () => {
      isMounted = false;
    };
  }, [conversionContext, clearConversionContext, challans, loading]);

  const fetchChallans = async () => {
    try {
      setLoading(true);
      const data = await getChallans();
      setChallans(data);
    } catch (error) {
      toast.error('Failed to load challans');
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id) => {
    if (window.confirm('Are you sure you want to delete this challan?')) {
      try {
        await deleteChallan(id);
        setChallans(prev => prev.filter(c => c.id !== id));
        toast.success('Challan deleted successfully');
      } catch (error) {
        toast.error('Failed to delete challan');
      }
    }
  };

  const [activeTab, setActiveTab] = useState('Active'); // 'Active' or 'Completed'

  const activeCount = challans.filter(c => c.status !== 'Completed').length;
  const completedCount = challans.filter(c => c.status === 'Completed').length;

  const filteredChallans = challans.filter(c => {
    const matchesTab = activeTab === 'Completed' ? c.status === 'Completed' : c.status !== 'Completed';
    const matchesSearch =
      (c.challan_no?.toLowerCase() || '').includes(searchQuery.toLowerCase()) ||
      (c.customer_name?.toLowerCase() || '').includes(searchQuery.toLowerCase()) ||
      (c.person_name?.toLowerCase() || '').includes(searchQuery.toLowerCase());
    return matchesTab && matchesSearch;
  });

  return (
    <div className="h-full flex flex-col bg-white rounded-2xl relative">
      <div className="p-4 md:p-6 border-b border-slate-100 flex flex-col md:flex-row gap-4 justify-between items-center bg-slate-50/50 rounded-t-2xl">
        <div className="flex flex-wrap items-center gap-3 flex-1 w-full">
          <div className="flex items-center gap-1.5 bg-slate-200/70 p-1 rounded-xl border border-slate-200">
            <button
              type="button"
              onClick={() => setActiveTab('Active')}
              className={`px-4 py-2 rounded-lg text-xs md:text-sm font-bold transition-all flex items-center gap-2 cursor-pointer ${
                activeTab === 'Active'
                  ? 'bg-white text-emerald-800 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <span>Active</span>
              <span className={`px-2 py-0.5 rounded-full text-[11px] font-extrabold ${
                activeTab === 'Active' ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-300 text-slate-700'
              }`}>
                {activeCount}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('Completed')}
              className={`px-4 py-2 rounded-lg text-xs md:text-sm font-bold transition-all flex items-center gap-2 cursor-pointer ${
                activeTab === 'Completed'
                  ? 'bg-white text-emerald-800 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <span>Completed</span>
              <span className={`px-2 py-0.5 rounded-full text-[11px] font-extrabold ${
                activeTab === 'Completed' ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-300 text-slate-700'
              }`}>
                {completedCount}
              </span>
            </button>
          </div>

          <div className="flex-1 min-w-[200px] relative group">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-emerald-500 transition-colors" size={15} />
            <input
              type="text"
              placeholder="Search by challan no, customer..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 h-[38px] bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 outline-none transition-all shadow-sm text-xs sm:text-sm"
            />
          </div>
        </div>
        
        <button
          onClick={() => {
            setSelectedChallan(null);
            setShowFormModal(true);
          }}
          className="w-full md:w-auto px-4 h-[38px] bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-semibold text-xs transition-all shadow-sm shadow-emerald-600/20 flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap flex-shrink-0"
        >
          <Plus size={16} /> Create Challan
        </button>
      </div>

      <div className="flex-1 overflow-auto p-4 md:p-6">
        {loading ? (
          <div className="flex items-center justify-center h-40">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-emerald-600"></div>
          </div>
        ) : filteredChallans.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-64 text-slate-400">
            <FileText size={48} className="mb-4 opacity-20" />
            <p className="text-lg font-medium">No challans found</p>
            <p className="text-sm">Create a new challan to get started.</p>
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[800px]">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs uppercase font-black text-slate-500 tracking-wider">
                    <th className="px-4 py-3 text-center w-16">SN</th>
                    <th className="px-4 py-3">Challan No</th>
                    <th className="px-4 py-3">Customer Name</th>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Order No</th>
                    <th className="px-4 py-3 text-center">Challan Qty</th>
                    <th className="px-4 py-3 text-center">Status</th>
                    <th className="px-4 py-3 text-center">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredChallans.map((challan, idx) => (
                    <tr 
                      key={challan.id} 
                      className="hover:bg-emerald-50/30 transition-colors group cursor-pointer" 
                      onClick={() => { setSelectedChallan(challan); setShowFormModal(true); }}
                    >
                      <td className="px-4 py-3 text-center text-sm font-bold text-slate-400">
                        {idx + 1}
                      </td>
                      <td className="px-4 py-3">
                        <span className="text-sm font-black text-emerald-800 bg-emerald-50 px-2 py-1 rounded">{challan.challan_no}</span>
                      </td>
                      <td className="px-4 py-3 text-sm font-bold text-slate-800">
                        {challan.customer_name}
                      </td>
                      <td className="px-4 py-3 text-sm font-semibold text-slate-600">
                        {challan.challan_date}
                      </td>
                      <td className="px-4 py-3 text-sm font-semibold text-slate-600">
                        {challan.order_no ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              navigate('/ims/sales', {
                                state: { openQuotationNo: challan.order_no }
                              });
                            }}
                            className="text-sky-700 font-bold hover:text-sky-950 hover:underline cursor-pointer transition-all duration-150 inline-flex items-center"
                            title={`Open Quotation ${challan.order_no} in Quotations view`}
                          >
                            {challan.order_no}
                          </button>
                        ) : (
                          '-'
                        )}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <span className="text-sm font-black text-sky-700 bg-sky-50 px-2.5 py-1 rounded">
                          {getChallanQty(challan)}
                        </span>
                        <div className="text-[10px] text-slate-400 font-bold mt-0.5">
                          {getChallanLineCount(challan)} {getChallanLineCount(challan) === 1 ? 'item' : 'items'}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-center">
                        <span className={`text-[10px] font-bold px-2 py-1 rounded-md uppercase whitespace-nowrap ${
                          challan.status === 'Completed' 
                            ? 'bg-emerald-100 text-emerald-700' 
                            : challan.status === 'In Progress'
                              ? 'bg-sky-100 text-sky-700'
                              : challan.status === 'Active' 
                                ? 'bg-amber-100 text-amber-700' 
                                : 'bg-slate-100 text-slate-600'
                        }`}>
                          {challan.status || 'Active'}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-center gap-2">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setPreviewChallan(challan);
                            }}
                            className="flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-200 hover:bg-slate-50 hover:border-slate-300 text-slate-700 rounded-lg text-xs font-bold transition-all whitespace-nowrap shadow-sm"
                            title="Preview challan"
                          >
                            <Eye size={14} /> Preview
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setDownloadChallan(challan);
                            }}
                            className="flex items-center gap-1.5 px-3 py-1.5 bg-sky-50 border border-sky-100 hover:bg-sky-600 hover:text-white text-sky-700 rounded-lg text-xs font-bold transition-all whitespace-nowrap shadow-sm"
                            title="Download challan PDF"
                          >
                            <Download size={14} /> PDF
                          </button>
                          {activeTab === 'Completed' || challan.status === 'Completed' ? (
                            <button
                              type="button"
                              disabled
                              onClick={(e) => e.stopPropagation()}
                              className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 border border-slate-200 text-slate-400 rounded-lg text-xs font-bold whitespace-nowrap shadow-sm opacity-70 cursor-not-allowed"
                              title="This challan is fully dispatched"
                            >
                              <CheckCircle2 size={14} className="text-emerald-500" /> Fully Dispatched
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedDispatchChallan(challan);
                                setShowDispatchModal(true);
                              }}
                              className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 border border-emerald-100 hover:bg-emerald-600 hover:text-white text-emerald-700 rounded-lg text-xs font-bold transition-all whitespace-nowrap shadow-sm cursor-pointer"
                            >
                              <ShoppingCart size={14} /> Dispatch
                            </button>
                          )}
                          <button 
                            onClick={(e) => { e.stopPropagation(); handleDelete(challan.id); }}
                            className="p-1.5 text-red-400 hover:text-red-600 hover:bg-red-50 rounded-md transition-colors"
                            title="Delete"
                          >
                            <Trash2 size={16} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Read-only preview of an existing challan (same print layout as the PDF) */}
      {previewChallan && (
        <ChallanFormModal
          isOpen={true}
          initialData={previewChallan}
          defaultToPreview={true}
          onClose={() => {
            setPreviewChallan(null);
            const returnTo = returnToRef.current || location.state?.returnTo;
            if (returnTo) {
              returnToRef.current = null;
              navigate(returnTo.path || '/ims/clients', {
                state: returnTo.state
              });
            }
          }}
          onSave={(savedChallan) => {
            setChallans(prev => prev.map(c => String(c.id) === String(savedChallan.id) ? savedChallan : c));
            setPreviewChallan(null);
          }}
        />
      )}

      {/* Download straight from the row: renders the print layout, saves the PDF, closes itself */}
      {downloadChallan && (
        <ChallanFormModal
          isOpen={true}
          initialData={downloadChallan}
          defaultToPreview={true}
          autoDownload={true}
          onClose={() => setDownloadChallan(null)}
          onSave={() => setDownloadChallan(null)}
        />
      )}

      {showFormModal && (
        <ChallanFormModal
          isOpen={showFormModal}
          initialData={selectedChallan}
          onClose={() => {
            setShowFormModal(false);
            setSelectedChallan(null);
            const returnTo = returnToRef.current || location.state?.returnTo;
            if (returnTo) {
              returnToRef.current = null;
              navigate(returnTo.path || '/ims/clients', {
                state: returnTo.state
              });
            }
          }}
          onSave={(savedChallan) => {
            setChallans(prev => {
              const idx = prev.findIndex(c => c.id === savedChallan.id);
              if (idx !== -1) {
                const newArr = [...prev];
                newArr[idx] = savedChallan;
                return newArr;
              }
              return [savedChallan, ...prev];
            });
            setShowFormModal(false);
            setSelectedChallan(null);
            toast.success('Challan saved successfully');
          }}
        />
      )}

      {showDispatchModal && (
        <DispatchFormModal
          isOpen={showDispatchModal}
          initialData={{
            ...selectedDispatchChallan,
            details: {
              ...(selectedDispatchChallan?.details || {}),
              items: selectedDispatchChallan?.items || selectedDispatchChallan?.details?.items || []
            }
          }}
          onClose={() => {
            setShowDispatchModal(false);
            setSelectedDispatchChallan(null);
          }}
          onConvertToInvoice={(data) => {
            setShowDispatchModal(false);
            setSelectedDispatchChallan(null);
            
            const convertedItems = (data.items || data.details?.items || []).map(item => {
              const unitPrice = (item.unitPrice !== undefined && item.unitPrice !== null && item.unitPrice !== '')
                ? Number(item.unitPrice)
                : Number(item.rate ?? item.unit_price ?? item.price ?? item.MRP ?? item.mrp ?? 0);
              const qty = Number(item.quantity !== undefined ? item.quantity : (item.dispatchQty || 0));
              const rowGross = qty * unitPrice;
              const rowDisc = rowGross * (Number(item.discountPercent || 0) / 100);
              const afterDisc = rowGross - rowDisc;
              const rowTax = afterDisc * (Number(item.taxPercent || 0) / 100);
              const rowNet = Math.round(afterDisc + rowTax);
              return {
                ...item,
                unitPrice,
                rate: unitPrice,
                quantity: qty,
                amount: rowGross,
                netAmount: rowNet
              };
            });
            const totalNet = convertedItems.reduce((acc, it) => acc + (it.type === 'item' ? (Number(it.netAmount) || 0) : 0), 0);
            const totalGross = convertedItems.reduce((acc, it) => acc + (it.type === 'item' ? (Number(it.amount) || 0) : 0), 0);
            const mappedInvoiceData = {
              ...data,
              total_amount: totalNet,
              totalAmount: totalNet,
              challan_id: data.id,
              challan_no: data.challan_no,
              invoiceNo: '',
              date: new Date().toISOString().split('T')[0],
              items: convertedItems,
              details: {
                ...(data.details || {}),
                items: convertedItems,
                basicInfo: {
                  customer: data.customer_name || '',
                  address: data.address || '',
                  ...((data.details && data.details.basicInfo) ? data.details.basicInfo : {})
                },
                otherInfo: {
                  referenceNumber: data.challan_no || '',
                  ...((data.details && data.details.otherInfo) ? data.details.otherInfo : {})
                }
              }
            };

            if (onConvertToInvoice) {
              onConvertToInvoice(mappedInvoiceData);
            }
          }}
        />
      )}
    </div>
  );
}
