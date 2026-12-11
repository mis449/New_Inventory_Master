import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X, Calendar, User, MessageSquare, FileText, Send, Loader2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { createQuotationFollowUp, getUsersList } from '../../services/quotationFollowUpService';

const RESPONSE_OPTIONS = [
  'Interested',
  'Call back later',
  'No response',
  'Not interested',
  'Price issues'
];

export default function QuotationFollowUpModal({ isOpen, onClose, quotationData, onSuccess }) {
  const [users, setUsers] = useState([]);
  const [isLoadingUsers, setIsLoadingUsers] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [formData, setFormData] = useState({
    doneBy: '',
    response: '',
    remarks: '',
    nextFollowUp: ''
  });

  useEffect(() => {
    if (isOpen) {
      setFormData({
        doneBy: '',
        response: '',
        remarks: '',
        nextFollowUp: ''
      });
      loadUsers();
    }
  }, [isOpen]);

  const loadUsers = async () => {
    setIsLoadingUsers(true);
    try {
      const uList = await getUsersList();
      setUsers(uList);
      if (uList.length > 0) {
        setFormData(prev => ({ ...prev, doneBy: uList[0].user_name }));
      }
    } catch (err) {
      toast.error('Failed to load users');
    } finally {
      setIsLoadingUsers(false);
    }
  };

  if (!isOpen || !quotationData) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.doneBy) {
      toast.error('Please select who performed the follow-up');
      return;
    }

    setIsSubmitting(true);
    try {
      await createQuotationFollowUp({
        quotation_number: quotationData.quotationNumber,
        done_by: formData.doneBy,
        response: formData.response,
        remarks: formData.remarks,
        next_follow_up: formData.nextFollowUp || null
      });

      toast.success('Follow-up record added successfully!');
      onSuccess?.();
      onClose();
    } catch (err) {
      console.error(err);
      toast.error('Failed to add follow-up record');
    } finally {
      setIsSubmitting(false);
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-[99999] overflow-y-auto bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4 sm:p-6">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-100 w-full max-w-lg overflow-hidden animate-in fade-in zoom-in-95 duration-200 relative z-[100000]">
        
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50/50">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-sky-100 text-sky-600 flex items-center justify-center font-bold text-sm">
              <MessageSquare size={18} />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-800">Add Quotation Follow-Up</h3>
              <p className="text-xs text-slate-500">Record response and next follow-up details</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 p-1.5 rounded-lg hover:bg-slate-100 transition"
          >
            <X size={18} />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          
          {/* Read Only Context Info */}
          <div className="bg-sky-50/60 rounded-xl p-3.5 border border-sky-100 grid grid-cols-3 gap-3 text-xs">
            <div>
              <span className="text-slate-400 block font-medium">Quotation No</span>
              <span className="font-bold text-sky-900">{quotationData.quotationNumber}</span>
            </div>
            <div>
              <span className="text-slate-400 block font-medium">Customer Name</span>
              <span className="font-semibold text-slate-800 truncate block">{quotationData.customerName || '-'}</span>
            </div>
            <div>
              <span className="text-slate-400 block font-medium">Quotation Date</span>
              <span className="font-semibold text-slate-800">{quotationData.quotationDate || '-'}</span>
            </div>
          </div>

          {/* Done By Dropdown */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Done By <span className="text-rose-500">*</span>
            </label>
            <div className="relative">
              <User size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <select
                value={formData.doneBy}
                onChange={(e) => setFormData({ ...formData, doneBy: e.target.value })}
                disabled={isLoadingUsers}
                className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 disabled:bg-slate-50 transition"
                required
              >
                {isLoadingUsers ? (
                  <option value="">Loading users...</option>
                ) : (
                  users.map((u) => (
                    <option key={u.id || u.user_name} value={u.user_name}>
                      {u.user_name}
                    </option>
                  ))
                )}
              </select>
            </div>
          </div>

          {/* Response Dropdown */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Response</label>
            <div className="relative">
              <MessageSquare size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <select
                value={formData.response}
                onChange={(e) => setFormData({ ...formData, response: e.target.value })}
                className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 transition"
              >
                <option value="">Select</option>
                {RESPONSE_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Remarks Textarea */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Remarks</label>
            <div className="relative">
              <FileText size={16} className="absolute left-3 top-3 text-slate-400" />
              <textarea
                rows={3}
                placeholder="Additional notes or conversation summary..."
                value={formData.remarks}
                onChange={(e) => setFormData({ ...formData, remarks: e.target.value })}
                className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 transition"
              />
            </div>
          </div>

          {/* Next Follow Up Date */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Next Follow Up Date</label>
            <div className="relative">
              <Calendar size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="date"
                value={formData.nextFollowUp}
                onChange={(e) => setFormData({ ...formData, nextFollowUp: e.target.value })}
                className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 transition"
              />
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-800 hover:bg-slate-100 rounded-xl transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-5 py-2 text-xs font-bold text-white bg-sky-600 hover:bg-sky-700 active:bg-sky-800 rounded-xl transition shadow-md shadow-sky-100 flex items-center gap-1.5 disabled:opacity-50"
            >
              {isSubmitting ? (
                <>
                  <Loader2 size={14} className="animate-spin" /> Saving...
                </>
              ) : (
                <>
                  <Send size={14} /> Submit Follow Up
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
