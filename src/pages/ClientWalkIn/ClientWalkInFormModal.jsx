import React, { useState, useEffect } from 'react';
import { X, User, Phone, MapPin, Calendar, Building, Compass, FileText, Loader2, PlusCircle, Edit3, UserCheck } from 'lucide-react';
import toast from 'react-hot-toast';
import { createClientWalkIn, updateClientWalkIn, getSalesPersons } from '../../services/clientWalkInService';

export default function ClientWalkInFormModal({ isOpen, onClose, onSuccess, initialData = null }) {
  const getTodayDate = () => new Date().toISOString().split('T')[0];

  const [formData, setFormData] = useState({
    visit_date: getTodayDate(),
    name: '',
    contact_number: '',
    site_address: '',
    stage_of_site: '',
    architect_interior: '',
    client_requirement: '',
    attended_by: ''
  });

  const [salesPersons, setSalesPersons] = useState([]);
  const [loadingSalesPersons, setLoadingSalesPersons] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Load sales persons for Attended By dropdown
  useEffect(() => {
    if (isOpen) {
      async function loadSalesPersons() {
        setLoadingSalesPersons(true);
        const list = await getSalesPersons();
        setSalesPersons(list);
        setLoadingSalesPersons(false);
      }
      loadSalesPersons();
    }
  }, [isOpen]);

  // Populate or reset form data when modal opens or initialData changes
  useEffect(() => {
    if (isOpen) {
      if (initialData) {
        setFormData({
          visit_date: initialData.visit_date || getTodayDate(),
          name: initialData.name || '',
          contact_number: initialData.contact_number || '',
          site_address: initialData.site_address || '',
          stage_of_site: initialData.stage_of_site || '',
          architect_interior: initialData.architect_interior || '',
          client_requirement: initialData.client_requirement || '',
          attended_by: initialData.attended_by || ''
        });
      } else {
        setFormData({
          visit_date: getTodayDate(),
          name: '',
          contact_number: '',
          site_address: '',
          stage_of_site: '',
          architect_interior: '',
          client_requirement: '',
          attended_by: ''
        });
      }
    }
  }, [isOpen, initialData]);

  if (!isOpen) return null;

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    // Enforce mandatory field validations
    if (!formData.name.trim()) {
      toast.error('Client Name is mandatory');
      return;
    }
    if (!formData.contact_number.trim()) {
      toast.error('Contact Number is mandatory');
      return;
    }
    if (!formData.attended_by.trim()) {
      toast.error('Please select who attended the client');
      return;
    }

    setSubmitting(true);
    try {
      if (initialData && initialData.id) {
        // Update Mode
        const { data, error } = await updateClientWalkIn(initialData.id, formData);
        if (error) {
          toast.error('Failed to update walk-in record');
        } else {
          toast.success(`Client walk-in updated successfully! (${data.visit_id})`);
          if (onSuccess) onSuccess();
          onClose();
        }
      } else {
        // Insert Mode
        const { data, error } = await createClientWalkIn(formData);
        if (error) {
          toast.error('Failed to record walk-in visit');
        } else {
          toast.success(`Client walk-in created successfully! (ID: ${data.visit_id})`);
          if (onSuccess) onSuccess();
          onClose();
        }
      }
    } catch (err) {
      console.error('Error submitting form:', err);
      toast.error('An error occurred while saving.');
    } finally {
      setSubmitting(false);
    }
  };

  const isEditMode = Boolean(initialData && initialData.id);

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/30 backdrop-blur-md flex items-center justify-center p-4 transition-all duration-300">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-2xl overflow-hidden transform transition-all border border-slate-200">
        {/* Modal Header */}
        <div className="bg-slate-50/60 border-b border-slate-200/80 px-6 py-4 flex justify-between items-center">
          <div className="flex items-center space-x-2.5">
            {isEditMode ? (
              <Edit3 className="w-5 h-5 text-sky-600" />
            ) : (
              <PlusCircle className="w-5 h-5 text-sky-600" />
            )}
            <h2 className="text-base font-bold text-slate-900">
              {isEditMode ? `Edit Client Walk-In (${initialData.visit_id})` : 'New Client Walk-In'}
            </h2>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-slate-700 hover:bg-white p-1.5 rounded-xl border border-transparent hover:border-slate-200 transition-colors"
            disabled={submitting}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Form */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Date of Visit */}
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1 flex items-center gap-1.5">
                <Calendar className="w-4 h-4 text-blue-600" /> Date of Visit *
              </label>
              <input
                type="date"
                name="visit_date"
                value={formData.visit_date}
                onChange={handleChange}
                required
                className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none text-slate-800"
              />
            </div>

            {/* Client Name (Mandatory) */}
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1 flex items-center gap-1.5">
                <User className="w-4 h-4 text-blue-600" /> Client Name <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                name="name"
                placeholder="Enter client name"
                value={formData.name}
                onChange={handleChange}
                required
                className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none text-slate-800"
              />
            </div>

            {/* Contact Number (Mandatory) */}
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1 flex items-center gap-1.5">
                <Phone className="w-4 h-4 text-blue-600" /> Contact Number <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                name="contact_number"
                placeholder="Enter phone number"
                value={formData.contact_number}
                onChange={handleChange}
                required
                className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none text-slate-800"
              />
            </div>

            {/* Attended By Dropdown (Mandatory) */}
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1 flex items-center gap-1.5">
                <UserCheck className="w-4 h-4 text-blue-600" /> Attended By <span className="text-red-500">*</span>
              </label>
              <select
                name="attended_by"
                value={formData.attended_by}
                onChange={handleChange}
                required
                disabled={loadingSalesPersons}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none text-slate-800 bg-white"
              >
                <option value="">-- Select Sales Person --</option>
                {salesPersons.map((sp) => (
                  <option key={sp.id || sp.sales_person} value={sp.sales_person}>
                    {sp.sales_person}
                  </option>
                ))}
              </select>
            </div>

            {/* Stage of Site */}
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1 flex items-center gap-1.5">
                <Building className="w-4 h-4 text-blue-600" /> Stage of Site
              </label>
              <input
                type="text"
                name="stage_of_site"
                placeholder="e.g. Planning, Foundation, Finishing"
                value={formData.stage_of_site}
                onChange={handleChange}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none text-slate-800"
              />
            </div>

            {/* Architect / Interior */}
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1 flex items-center gap-1.5">
                <Compass className="w-4 h-4 text-blue-600" /> Architect / Interior Designer
              </label>
              <input
                type="text"
                name="architect_interior"
                placeholder="Architect or Interior designer name"
                value={formData.architect_interior}
                onChange={handleChange}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none text-slate-800"
              />
            </div>
          </div>

          {/* Site Address */}
          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1 flex items-center gap-1.5">
              <MapPin className="w-4 h-4 text-blue-600" /> Site Address
            </label>
            <textarea
              name="site_address"
              rows={2}
              placeholder="Complete site address..."
              value={formData.site_address}
              onChange={handleChange}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none text-slate-800 resize-none"
            />
          </div>

          {/* Client Requirement */}
          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1 flex items-center gap-1.5">
              <FileText className="w-4 h-4 text-blue-600" /> Client Requirement
            </label>
            <textarea
              name="client_requirement"
              rows={3}
              placeholder="Describe requirements, items needed, notes..."
              value={formData.client_requirement}
              onChange={handleChange}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none text-slate-800 resize-none"
            />
          </div>

          {/* Actions */}
          <div className="pt-4 border-t border-slate-200 flex justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 text-sm font-bold text-white bg-sky-600 hover:bg-sky-700 rounded-xl shadow-sm hover:shadow flex items-center gap-2 transition-all disabled:opacity-50"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" /> {isEditMode ? 'Updating...' : 'Saving...'}
                </>
              ) : (
                isEditMode ? 'Update Record' : 'Save Walk-In Record'
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
