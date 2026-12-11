import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X, PlusCircle, IndianRupee, Calendar, Clock, User, Phone, Loader2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { getSalesPersons } from '../../services/paymentService';

export default function AddPaymentLogModal({ isOpen, onClose, progressData, onSave }) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [salesPersons, setSalesPersons] = useState([]);

  const [formData, setFormData] = useState({
    amount: '',
    paymentDate: '',
    paymentTime: '',
    followUpBy: '',
    clientName: '',
    clientContact: '',
    contactPersonName: '',
    contactPersonNumber: ''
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
    if (isOpen && progressData) {
      const now = new Date();
      const dateStr = now.toISOString().split('T')[0];
      const timeStr = now.toTimeString().split(' ')[0].substring(0, 5); // HH:MM

      setFormData({
        amount: '',
        paymentDate: dateStr,
        paymentTime: timeStr,
        followUpBy: localStorage.getItem('user_name') || '',
        clientName: progressData.client_name || '',
        clientContact: progressData.client_contact || '',
        contactPersonName: progressData.contact_person_name || '',
        contactPersonNumber: progressData.contact_person_number || ''
      });
    }
  }, [isOpen, progressData]);

  if (!isOpen || !progressData) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();

    const amtNum = Number(formData.amount);
    if (isNaN(amtNum) || amtNum <= 0) {
      toast.error('Please enter a valid payment amount greater than 0');
      return;
    }

    if (!formData.followUpBy.trim()) {
      toast.error('Please enter who handled the payment follow-up');
      return;
    }

    // Combine date and time
    let combinedTimestamp = new Date().toISOString();
    if (formData.paymentDate) {
      const timePart = formData.paymentTime ? `${formData.paymentTime}:00` : '00:00:00';
      const parsed = new Date(`${formData.paymentDate}T${timePart}`);
      if (!isNaN(parsed.getTime())) {
        combinedTimestamp = parsed.toISOString();
      }
    }

    setIsSubmitting(true);
    try {
      await onSave({
        quotation_no: progressData.challan_no || progressData.quotation_no,
        challan_no: progressData.challan_no,
        payment_amount: amtNum,
        follow_up_by: formData.followUpBy.trim(),
        client_name: formData.clientName.trim(),
        client_contact: formData.clientContact.trim(),
        contact_person_name: formData.contactPersonName.trim(),
        contact_person_number: formData.contactPersonNumber.trim(),
        payment_timestamp: combinedTimestamp
      });
      toast.success('Payment log added successfully!');
      onClose();
    } catch (err) {
      console.error('Error adding payment log:', err);
      toast.error(err.message || 'Failed to add payment log');
    } finally {
      setIsSubmitting(false);
    }
  };

  const isChallan = Boolean(progressData.challan_no);
  const docNo = progressData.challan_no || progressData.quotation_no;
  const totalAmt = isChallan ? Number(progressData.final_total_amt || 0) : Number(progressData.final_negotiated_amount || 0);
  const advanceAmt = Number(progressData.advance_amt || 0);
  const afterAdv = isChallan ? Number(progressData.after_advance_amt || 0) : Number(progressData.after_advance_payment || 0);
  const totalPaid = advanceAmt + afterAdv;
  const pendingDue = Math.max(0, totalAmt - totalPaid);

  return createPortal(
    <div className="fixed inset-0 z-[99999] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
      <div 
        className="bg-white rounded-2xl shadow-2xl border border-slate-100 w-full max-w-lg overflow-hidden flex flex-col max-h-[92vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-gradient-to-r from-sky-50 via-indigo-50 to-white">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-sky-600 text-white flex items-center justify-center shadow-md shadow-sky-500/20">
              <PlusCircle size={20} />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-800">Add Payment Log</h2>
              <p className="text-xs text-slate-500 font-medium">Record payment against {isChallan ? `Challan ${docNo}` : `Quotation ${docNo}`}</p>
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
          {/* Summary Banner */}
          <div className="grid grid-cols-3 gap-2.5 p-3 bg-slate-50 rounded-xl border border-slate-200/70 text-xs">
            <div>
              <span className="text-slate-400 font-bold block uppercase tracking-wider text-[10px]">{isChallan ? 'Challan No' : 'Quotation No'}</span>
              <span className="font-extrabold text-slate-800 text-sm">{docNo}</span>
            </div>
            <div>
              <span className="text-slate-400 font-bold block uppercase tracking-wider text-[10px]">{isChallan ? 'Final Total' : 'Negotiated Total'}</span>
              <span className="font-extrabold text-slate-800 text-sm">₹{totalAmt.toLocaleString('en-IN')}</span>
            </div>
            <div>
              <span className="text-slate-400 font-bold block uppercase tracking-wider text-[10px]">Pending Due</span>
              <span className={`font-extrabold text-sm ${pendingDue > 0 ? 'text-amber-600' : 'text-emerald-600'}`}>
                ₹{pendingDue.toLocaleString('en-IN')}
              </span>
            </div>
          </div>

          {/* Amount to be entered */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5 flex items-center gap-1.5">
              <IndianRupee size={14} className="text-sky-600" /> Payment Amount <span className="text-rose-500">*</span>
            </label>
            <div className="relative">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-base">₹</span>
              <input
                type="number"
                step="any"
                required
                autoFocus
                value={formData.amount}
                onChange={(e) => setFormData(prev => ({ ...prev, amount: e.target.value }))}
                placeholder="0.00"
                className="w-full pl-9 pr-4 py-2.5 bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 outline-none text-base font-bold text-slate-800 shadow-sm"
              />
            </div>
          </div>

          {/* Date & Time */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5 flex items-center gap-1.5">
                <Calendar size={14} className="text-slate-500" /> Date
              </label>
              <input
                type="date"
                required
                value={formData.paymentDate}
                onChange={(e) => setFormData(prev => ({ ...prev, paymentDate: e.target.value }))}
                className="w-full px-3.5 py-2 bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 outline-none text-xs font-semibold text-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5 flex items-center gap-1.5">
                <Clock size={14} className="text-slate-500" /> Time
              </label>
              <input
                type="time"
                value={formData.paymentTime}
                onChange={(e) => setFormData(prev => ({ ...prev, paymentTime: e.target.value }))}
                className="w-full px-3.5 py-2 bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 outline-none text-xs font-semibold text-slate-800"
              />
            </div>
          </div>

          {/* Follow-up By */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5 flex items-center gap-1.5">
              <User size={14} className="text-slate-500" /> Followed Up By <span className="text-rose-500">*</span>
            </label>
            <select
              required
              value={formData.followUpBy}
              onChange={(e) => setFormData(prev => ({ ...prev, followUpBy: e.target.value }))}
              className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 outline-none text-xs font-medium text-slate-800 cursor-pointer"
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

          {/* Client Details (Pre-filled) */}
          <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-100">
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Client Name</label>
              <input
                type="text"
                value={formData.clientName}
                onChange={(e) => setFormData(prev => ({ ...prev, clientName: e.target.value }))}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 focus:bg-white outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Client Contact</label>
              <input
                type="text"
                value={formData.clientContact}
                onChange={(e) => setFormData(prev => ({ ...prev, clientContact: e.target.value }))}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 focus:bg-white outline-none"
              />
            </div>
          </div>

          {/* Contact Person Details (Pre-filled) */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1 flex items-center gap-1">
                <User size={12} className="text-sky-600" /> Contact Person
              </label>
              <input
                type="text"
                value={formData.contactPersonName}
                onChange={(e) => setFormData(prev => ({ ...prev, contactPersonName: e.target.value }))}
                placeholder="Contact person name"
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 focus:bg-white outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1 flex items-center gap-1">
                <Phone size={12} className="text-sky-600" /> Contact Person No.
              </label>
              <input
                type="text"
                value={formData.contactPersonNumber}
                onChange={(e) => setFormData(prev => ({ ...prev, contactPersonNumber: e.target.value }))}
                placeholder="Phone number"
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 focus:bg-white outline-none"
              />
            </div>
          </div>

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
              className="px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold shadow-lg shadow-sky-600/20 flex items-center gap-2 transition-all cursor-pointer disabled:opacity-50"
            >
              {isSubmitting ? (
                <>
                  <Loader2 size={14} className="animate-spin" /> Saving...
                </>
              ) : (
                <>
                  <PlusCircle size={15} /> Save Payment Log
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
