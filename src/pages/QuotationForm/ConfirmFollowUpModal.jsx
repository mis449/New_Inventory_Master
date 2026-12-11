import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X, CheckCircle, IndianRupee, User, Phone, ShieldCheck, Loader2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { getSalesPersons } from '../../services/paymentService';

export default function ConfirmFollowUpModal({ isOpen, onClose, quotationData, onConfirm }) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [salesPersons, setSalesPersons] = useState([]);

  const [formData, setFormData] = useState({
    finalNegotiatedAmount: '',
    contactPersonName: '',
    contactPersonNumber: '',
    hasAdvance: 'no', // 'yes' | 'no'
    advanceAmount: '',
    followUpBy: ''
  });

  useEffect(() => {
    const loadSalesPersons = async () => {
      try {
        const list = await getSalesPersons();
        setSalesPersons(list || []);
      } catch (e) {
        console.error('Failed to load sales persons:', e);
      }
    };
    loadSalesPersons();
  }, []);

  useEffect(() => {
    if (isOpen && quotationData) {
      setFormData({
        finalNegotiatedAmount: quotationData.totalAmount !== undefined ? String(quotationData.totalAmount) : '',
        contactPersonName: quotationData.contactPersonName || '',
        contactPersonNumber: quotationData.contactPersonNumber || '',
        hasAdvance: 'no',
        advanceAmount: '',
        followUpBy: quotationData.salesPerson || localStorage.getItem('user_name') || ''
      });
    }
  }, [isOpen, quotationData]);

  if (!isOpen || !quotationData) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();

    const negotiatedNum = Number(formData.finalNegotiatedAmount);
    if (isNaN(negotiatedNum) || negotiatedNum <= 0) {
      toast.error('Please enter a valid final negotiated amount');
      return;
    }

    if (!formData.contactPersonName.trim()) {
      toast.error('Please enter the contact person name');
      return;
    }

    if (!formData.contactPersonNumber.trim()) {
      toast.error('Please enter the contact person number');
      return;
    }

    const hasAdv = formData.hasAdvance === 'yes';
    const advNum = Number(formData.advanceAmount) || 0;

    if (hasAdv && advNum <= 0) {
      toast.error('Please enter a valid advance payment amount');
      return;
    }

    if (hasAdv && !formData.followUpBy.trim()) {
      toast.error('Please enter who handled the payment follow-up');
      return;
    }

    setIsSubmitting(true);
    try {
      await onConfirm({
        finalNegotiatedAmount: negotiatedNum,
        contactPersonName: formData.contactPersonName.trim(),
        contactPersonNumber: formData.contactPersonNumber.trim(),
        hasAdvance: hasAdv,
        advanceAmount: hasAdv ? advNum : 0,
        followUpBy: formData.followUpBy.trim()
      });
      toast.success('Order confirmed and payment progress initialized!');
      onClose();
    } catch (err) {
      console.error('Error in ConfirmFollowUpModal:', err);
      toast.error(err.message || 'Failed to confirm order');
    } finally {
      setIsSubmitting(false);
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-[99999] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
      <div 
        className="bg-white rounded-2xl shadow-2xl border border-slate-100 w-full max-w-lg overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-gradient-to-r from-emerald-50 via-teal-50 to-white">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-md shadow-emerald-500/20">
              <CheckCircle size={20} />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-800">Confirm Order Details</h2>
              <p className="text-xs text-slate-500 font-medium">Record site contact & advance payment</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-4">
          {/* Readonly info bar */}
          <div className="grid grid-cols-2 gap-3 p-3.5 bg-slate-50 rounded-xl border border-slate-200/70 text-xs">
            <div>
              <span className="text-slate-400 font-semibold block uppercase tracking-wider text-[10px]">Quotation No</span>
              <span className="font-bold text-slate-800 text-sm">{(quotationData.quotationNo || '').replace(/-R\d+$/i, '') || '-'}</span>
            </div>
            <div>
              <span className="text-slate-400 font-semibold block uppercase tracking-wider text-[10px]">Client Name</span>
              <span className="font-bold text-slate-800 truncate block text-sm" title={quotationData.clientName}>{quotationData.clientName || '-'}</span>
            </div>
            <div className="col-span-2 pt-1 border-t border-slate-200/50 flex justify-between items-center">
              <span className="text-slate-500 font-medium">Client Contact:</span>
              <span className="font-semibold text-slate-700">{quotationData.clientContact || '-'}</span>
            </div>
          </div>

          {/* Final Negotiated Amount */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5 flex items-center gap-1.5">
              <IndianRupee size={14} className="text-emerald-600" /> Final Negotiated Amount <span className="text-rose-500">*</span>
            </label>
            <div className="relative">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 font-bold">₹</span>
              <input
                type="number"
                step="any"
                required
                value={formData.finalNegotiatedAmount}
                onChange={(e) => setFormData(prev => ({ ...prev, finalNegotiatedAmount: e.target.value }))}
                placeholder="0.00"
                className="w-full pl-8 pr-4 py-2.5 bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 outline-none text-sm font-semibold text-slate-800"
              />
            </div>
          </div>

          {/* Site Contact Person Details */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5 flex items-center gap-1.5">
                <User size={14} className="text-sky-600" /> Contact Person Name <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                value={formData.contactPersonName}
                onChange={(e) => setFormData(prev => ({ ...prev, contactPersonName: e.target.value }))}
                placeholder="e.g. Site Supervisor"
                className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 outline-none text-sm text-slate-800 font-medium"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5 flex items-center gap-1.5">
                <Phone size={14} className="text-sky-600" /> Contact Person Number <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                value={formData.contactPersonNumber}
                onChange={(e) => setFormData(prev => ({ ...prev, contactPersonNumber: e.target.value }))}
                placeholder="Mobile number"
                className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 outline-none text-sm text-slate-800 font-medium"
              />
            </div>
          </div>

          {/* Advance Payment Made Dropdown */}
          <div className="pt-2 border-t border-slate-100">
            <label className="block text-xs font-bold text-slate-700 mb-1.5 flex items-center gap-1.5">
              <ShieldCheck size={14} className="text-amber-500" /> Advance Payment Made?
            </label>
            <select
              value={formData.hasAdvance}
              onChange={(e) => setFormData(prev => ({ ...prev, hasAdvance: e.target.value }))}
              className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 outline-none text-sm text-slate-800 font-semibold cursor-pointer"
            >
              <option value="no">No</option>
              <option value="yes">Yes</option>
            </select>
          </div>

          {/* Conditional Advance Fields */}
          {formData.hasAdvance === 'yes' && (
            <div className="p-4 bg-amber-50/60 rounded-xl border border-amber-200/70 space-y-3 animate-in fade-in slide-in-from-top-2 duration-200">
              <div>
                <label className="block text-xs font-bold text-amber-900 mb-1">
                  Advance Amount <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 font-bold">₹</span>
                  <input
                    type="number"
                    step="any"
                    required={formData.hasAdvance === 'yes'}
                    value={formData.advanceAmount}
                    onChange={(e) => setFormData(prev => ({ ...prev, advanceAmount: e.target.value }))}
                    placeholder="Enter advance amount"
                    className="w-full pl-8 pr-4 py-2 bg-white border border-amber-300 rounded-lg focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 outline-none text-sm font-semibold text-slate-800"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-amber-900 mb-1">
                  Payment Follow-Up Done By <span className="text-rose-500">*</span>
                </label>
                <select
                  required={formData.hasAdvance === 'yes'}
                  value={formData.followUpBy}
                  onChange={(e) => setFormData(prev => ({ ...prev, followUpBy: e.target.value }))}
                  className="w-full px-3.5 py-2 bg-white border border-amber-300 rounded-lg focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 outline-none text-sm text-slate-800 font-medium cursor-pointer"
                >
                  <option value="">-- Select Sales Person --</option>
                  {salesPersons.map(sp => (
                    <option key={sp.id} value={sp.sales_person}>
                      {sp.sales_person}
                    </option>
                  ))}
                  {formData.followUpBy && !salesPersons.some(sp => sp.sales_person === formData.followUpBy) && (
                    <option value={formData.followUpBy}>{formData.followUpBy}</option>
                  )}
                </select>
              </div>
            </div>
          )}

          {/* Modal Footer */}
          <div className="pt-4 flex items-center justify-end gap-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs font-bold transition-all cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-lg shadow-emerald-600/20 flex items-center gap-2 transition-all cursor-pointer disabled:opacity-50"
            >
              {isSubmitting ? (
                <>
                  <Loader2 size={14} className="animate-spin" /> Confirming...
                </>
              ) : (
                <>
                  <CheckCircle size={15} /> Confirm Order
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}
