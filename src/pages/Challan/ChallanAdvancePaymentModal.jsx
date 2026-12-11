import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X, CheckCircle2, IndianRupee, User, Phone, FileText, Loader2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { getSalesPersons } from '../../services/paymentService';

export default function ChallanAdvancePaymentModal({
  isOpen,
  onClose,
  challanData,
  onConfirm
}) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [salesPersons, setSalesPersons] = useState([]);

  const [formData, setFormData] = useState({
    clientName: '',
    alternateName: '', // person against which challan created
    clientContact: '',
    contactPersonName: '',
    contactPersonNumber: '',
    finalAmount: '',
    advancePaid: 'no', // 'yes' | 'no'
    advanceAmount: '',
    followUpBy: ''
  });

  useEffect(() => {
    let mounted = true;
    const loadSalesPersons = async () => {
      try {
        const list = await getSalesPersons();
        if (mounted) setSalesPersons(list || []);
      } catch (e) {
        console.error('Failed to load sales persons:', e);
      }
    };
    loadSalesPersons();
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (isOpen && challanData) {
      setFormData({
        clientName: challanData.clientName || challanData.customerName || '',
        alternateName: challanData.alternateName || challanData.personName || challanData.clientName || '',
        clientContact: challanData.clientContact || '',
        contactPersonName: challanData.contactPersonName || '',
        contactPersonNumber: challanData.contactPersonNumber || '',
        finalAmount: challanData.finalAmount !== undefined ? String(challanData.finalAmount) : '',
        advancePaid: 'no',
        advanceAmount: '',
        followUpBy: challanData.salesPerson || localStorage.getItem('user_name') || ''
      });
    }
  }, [isOpen, challanData]);

  if (!isOpen || !challanData) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();

    const finalAmtNum = Number(formData.finalAmount);
    if (isNaN(finalAmtNum) || finalAmtNum < 0) {
      toast.error('Please enter a valid final amount');
      return;
    }

    if (!formData.clientName.trim()) {
      toast.error('Client name is required');
      return;
    }

    const hasAdvance = formData.advancePaid === 'yes';
    const advNum = Number(formData.advanceAmount) || 0;

    if (hasAdvance && advNum <= 0) {
      toast.error('Please enter a valid advance payment amount greater than 0');
      return;
    }

    if (hasAdvance && !formData.followUpBy.trim()) {
      toast.error('Please specify who followed up for the payment');
      return;
    }

    setIsSubmitting(true);
    try {
      await onConfirm({
        client_name: formData.clientName.trim(),
        alternate_name: formData.alternateName.trim(),
        client_contact: formData.clientContact.trim(),
        contact_person_name: formData.contactPersonName.trim(),
        contact_person_number: formData.contactPersonNumber.trim(),
        final_total_amt: finalAmtNum,
        advance_paid: hasAdvance,
        advance_amount: hasAdvance ? advNum : 0,
        follow_up_by: formData.followUpBy.trim()
      });
      onClose();
    } catch (err) {
      console.error('Error in ChallanAdvancePaymentModal:', err);
      toast.error(err.message || 'Failed to record challan payment details');
    } finally {
      setIsSubmitting(false);
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-[99999] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
      <div 
        className="bg-white rounded-2xl shadow-2xl border border-slate-100 w-full max-w-lg overflow-hidden flex flex-col max-h-[92vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-gradient-to-r from-emerald-50 via-teal-50 to-white">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-md shadow-emerald-500/20">
              <FileText size={20} />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-800">Challan Payment & Advance</h2>
              <p className="text-xs text-slate-500 font-medium">Record advance payment details for Challan</p>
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
          {/* Row 1: Client Name & Person Name / Alternate Name */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-1.5">
                Client Name <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                value={formData.clientName}
                onChange={(e) => setFormData({ ...formData, clientName: e.target.value })}
                placeholder="Client Name"
                className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 bg-slate-50"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-1.5">
                Person Name (Alternate)
              </label>
              <input
                type="text"
                value={formData.alternateName}
                onChange={(e) => setFormData({ ...formData, alternateName: e.target.value })}
                placeholder="Alternate / Person Name"
                className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
              />
            </div>
          </div>

          {/* Row 2: Client Contact */}
          <div>
            <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-1.5 flex items-center gap-1">
              <Phone size={13} className="text-slate-400" />
              Client Contact Number
            </label>
            <input
              type="text"
              value={formData.clientContact}
              onChange={(e) => setFormData({ ...formData, clientContact: e.target.value })}
              placeholder="e.g. +91 9876543210"
              className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
            />
          </div>

          {/* Row 3: Contact Person Name & Contact Person Contact */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-1.5 flex items-center gap-1">
                <User size={13} className="text-slate-400" />
                Contact Person Name
              </label>
              <input
                type="text"
                value={formData.contactPersonName}
                onChange={(e) => setFormData({ ...formData, contactPersonName: e.target.value })}
                placeholder="Contact Person Name"
                className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-1.5 flex items-center gap-1">
                <Phone size={13} className="text-slate-400" />
                Contact Person Contact
              </label>
              <input
                type="text"
                value={formData.contactPersonNumber}
                onChange={(e) => setFormData({ ...formData, contactPersonNumber: e.target.value })}
                placeholder="Contact Person Number"
                className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
              />
            </div>
          </div>

          {/* Row 4: Final Amount & Advance Paid Dropdown */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-1.5 flex items-center gap-1">
                <IndianRupee size={13} className="text-slate-400" />
                Final Amount <span className="text-rose-500">*</span>
              </label>
              <input
                type="number"
                step="any"
                min="0"
                value={formData.finalAmount}
                onChange={(e) => setFormData({ ...formData, finalAmount: e.target.value })}
                placeholder="0.00"
                className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 bg-slate-50"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-1.5">
                Advance Paid?
              </label>
              <select
                value={formData.advancePaid}
                onChange={(e) => setFormData({ ...formData, advancePaid: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 cursor-pointer"
              >
                <option value="no">No Advance</option>
                <option value="yes">Yes - Advance Received</option>
              </select>
            </div>
          </div>

          {/* Conditional Advance Section */}
          {formData.advancePaid === 'yes' && (
            <div className="p-3.5 bg-emerald-50/70 border border-emerald-200/80 rounded-xl space-y-3 animate-in fade-in slide-in-from-top-1 duration-200">
              <div className="text-xs font-bold text-emerald-800 flex items-center gap-1">
                <CheckCircle2 size={14} className="text-emerald-600" />
                Advance Payment Information
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-emerald-900 mb-1">
                    Advance Amount <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="1"
                    value={formData.advanceAmount}
                    onChange={(e) => setFormData({ ...formData, advanceAmount: e.target.value })}
                    placeholder="Enter advance ₹"
                    className="w-full px-3 py-2 bg-white border border-emerald-300 rounded-xl text-sm font-bold text-emerald-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    required={formData.advancePaid === 'yes'}
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-emerald-900 mb-1">
                    Followed Up By <span className="text-rose-500">*</span>
                  </label>
                  {salesPersons && salesPersons.length > 0 ? (
                    <select
                      value={formData.followUpBy}
                      onChange={(e) => setFormData({ ...formData, followUpBy: e.target.value })}
                      className="w-full px-3 py-2 bg-white border border-emerald-300 rounded-xl text-sm font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500 cursor-pointer"
                      required={formData.advancePaid === 'yes'}
                    >
                      <option value="" className="text-slate-400">Select Sales Person</option>
                      {salesPersons.map((sp) => {
                        const name = typeof sp === 'string' ? sp : (sp.sales_person || sp.sales_person_name || sp.name || '');
                        if (!name) return null;
                        return (
                          <option key={sp.id || name} value={name} className="text-slate-800 font-medium py-1">
                            {name}
                          </option>
                        );
                      })}
                      {formData.followUpBy && !salesPersons.some(sp => (typeof sp === 'string' ? sp : (sp.sales_person || sp.name)) === formData.followUpBy) && (
                        <option value={formData.followUpBy} className="text-slate-800 font-medium py-1">
                          {formData.followUpBy}
                        </option>
                      )}
                    </select>
                  ) : (
                    <input
                      type="text"
                      value={formData.followUpBy}
                      onChange={(e) => setFormData({ ...formData, followUpBy: e.target.value })}
                      placeholder="Sales Person Name"
                      className="w-full px-3 py-2 bg-white border border-emerald-300 rounded-xl text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      required={formData.advancePaid === 'yes'}
                    />
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Footer Submit Button */}
          <div className="pt-2 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2 border border-slate-200 text-slate-600 rounded-xl text-sm font-semibold hover:bg-slate-50 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-bold shadow-md shadow-emerald-500/20 transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {isSubmitting ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  Saving Challan...
                </>
              ) : (
                'Submit & Save Challan'
              )}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}

