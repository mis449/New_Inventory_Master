import React, { useState, useEffect } from 'react';
import toast from 'react-hot-toast';
import ModalForm from '../../components/ModalForm';
import useDataStore from '../../store/dataStore';

export default function NewCustomerModal({ isOpen, onClose, onSave, initialData }) {
  const { salesPersons, fetchSalesPersons } = useDataStore();

  const defaultFormData = {
    id: '',
    title: 'Mr.',
    fullName: '',
    company: '',
    gstin: '',
    pan: '',
    address: '',
    areaPinCode: '',
    cityState: '',
    email: '',
    mobile: '',
    salesPerson: '',
    salesNo: '',
    quortPerson: '',
    quortMobileNumber: '',
    gstTreatment: 'Regular_OR_UnRegd',
    gstType: 'CGST + SGST',
    priceList: 'MRP'
  };

  const [formData, setFormData] = useState(defaultFormData);

  useEffect(() => {
    if (isOpen) {
      fetchSalesPersons();
      if (initialData) {
        // Try to construct fullName from first_name / last_name or use name
        let parsedFullName = initialData.firstName ? `${initialData.firstName} ${initialData.lastName || ''}`.trim() : '';
        if (!parsedFullName && initialData.name) {
          parsedFullName = initialData.name.replace(/^(Mr\.|Mrs\.|Ms\.|Dr\.|Ar\.|ID\.|M\/S)\s+/i, '');
        }
        
        setFormData({
          id: initialData.id || '',
          title: initialData.title || 'Mr.',
          fullName: parsedFullName,
          company: initialData.company || '',
          gstin: initialData.gstin || '',
          pan: initialData.pan || '',
          address: initialData.address || '',
          areaPinCode: initialData.areaPinCode || '',
          cityState: initialData.cityState || '',
          email: initialData.email || '',
          mobile: initialData.mobile || '',
          salesPerson: initialData.salesPerson || '',
          salesNo: initialData.salesNo || '',
          quortPerson: initialData.quortPerson || '',
          quortMobileNumber: initialData.quortMobileNumber || '',
          gstTreatment: initialData.gstTreatment || 'Regular_OR_UnRegd',
          gstType: initialData.gstType || 'CGST + SGST',
          priceList: initialData.priceList || 'MRP'
        });
      } else {
        setFormData(defaultFormData);
      }
    }
  }, [isOpen, initialData]);

  const [isSubmitting, setIsSubmitting] = useState(false);

  const validateMobile = (mobile) => {
    if (!mobile) return 'Mobile number is required';
    const cleanMobile = mobile.replace(/[^0-9]/g, '');
    
    if (cleanMobile.length !== 10) {
      return 'Mobile number must be exactly 10 digits';
    }
    
    // Check for repetitive digits (e.g. 0000000000, 9999999999)
    if (/^(\d)\1{9}$/.test(cleanMobile)) {
      return 'Repetitive mobile numbers (like 0000000000) are not allowed';
    }
    
    // Check for sequential digits
    const sequentialPatterns = ['1234567890', '0123456789', '9876543210'];
    if (sequentialPatterns.includes(cleanMobile)) {
      return 'Demo sequential mobile numbers are not allowed';
    }
    
    return null;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.fullName || !formData.areaPinCode || !formData.mobile || !formData.gstType) {
      toast.error('Please fill all required fields');
      return;
    }

    const mobileError = validateMobile(formData.mobile);
    if (mobileError) {
      toast.error(mobileError);
      return;
    }

    setIsSubmitting(true);
    try {
      // Simulate API call
      await new Promise(resolve => setTimeout(resolve, 500));
      toast.success('Customer added successfully!');
      if (onSave) {
        const finalData = {
          ...formData,
          customer: `${formData.title} ${formData.fullName}`.trim()
        };
        onSave(finalData);
      }
      onClose();
    } catch (error) {
      toast.error('Failed to add customer');
    } finally {
      setIsSubmitting(false);
    }
  };

  const fetchCityState = async (pinCode) => {
    try {
      const response = await fetch(`https://api.postalpincode.in/pincode/${pinCode}`);
      const data = await response.json();
      if (data && data[0] && data[0].Status === 'Success') {
        const postOffice = data[0].PostOffice[0];
        const area = postOffice.Name;
        let cityState = `${postOffice.District} / ${postOffice.State}`;
        cityState = cityState.replace(/Chattisgarh/gi, 'Chhattisgarh');
        
        setFormData(prev => ({ 
          ...prev, 
          areaPinCode: `${area} - ${pinCode}`,
          cityState: cityState 
        }));
        toast.success(`Auto-filled details for PIN: ${pinCode}`);
      }
    } catch (error) {
      console.error('Error fetching PIN details:', error);
    }
  };

  const handleAddressBlur = async () => {
    if (!formData.address || formData.address.length < 3) return;
    
    // If it already contains a PIN code, our other logic handled it
    if (/\b[1-9][0-9]{5}\b/.test(formData.address)) return;

    try {
      const response = await fetch(`https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(formData.address)}&format=json&addressdetails=1&countrycodes=in&limit=1`);
      const data = await response.json();
      
      if (data && data.length > 0) {
        const addressDetails = data[0].address;
        const pinCode = addressDetails.postcode || '';
        const city = addressDetails.city || addressDetails.town || addressDetails.state_district || addressDetails.county || '';
        const state = addressDetails.state || '';
        const area = addressDetails.suburb || addressDetails.neighbourhood || city;
        
        const newAreaPin = pinCode ? `${area} - ${pinCode}` : area;
        let newCityState = (city && state) ? `${city} / ${state}` : (city || state);
        if (newCityState) {
          newCityState = newCityState.replace(/Chattisgarh/gi, 'Chhattisgarh');
        }

        if (newAreaPin || newCityState) {
          setFormData(prev => ({ 
            ...prev, 
            areaPinCode: prev.areaPinCode || newAreaPin,
            cityState: prev.cityState || newCityState 
          }));
          toast.success('Auto-filled location details from address');
        }
      }
    } catch (error) {
      console.error('Error fetching address details:', error);
    }
  };

  const handleChange = (field, value) => {
    setFormData(prev => ({ ...prev, [field]: value }));

    // Auto-fill logic
    if (field === 'address') {
      const pinMatch = value.match(/\b[1-9][0-9]{5}\b/);
      if (pinMatch) {
        // Prevent continuous fetching if already fetched for this PIN
        if (!formData.areaPinCode.includes(pinMatch[0])) {
          fetchCityState(pinMatch[0]);
        }
      }
    } else if (field === 'areaPinCode') {
      const pinMatch = value.match(/\b[1-9][0-9]{5}\b/);
      if (pinMatch && pinMatch[0].length === 6) {
        if (!formData.areaPinCode.includes(pinMatch[0]) || formData.cityState === '') {
          fetchCityState(pinMatch[0]);
        }
      }
    } else if (field === 'salesPerson') {
      const selectedSP = salesPersons.find(sp => sp.sales_person === value);
      if (selectedSP && selectedSP.mobile_number) {
        setFormData(prev => ({ ...prev, salesNo: selectedSP.mobile_number }));
      }
    } else if (field === 'quortPerson') {
      const selectedQP = salesPersons.find(qp => qp.sales_person === value);
      if (selectedQP) {
        const number = selectedQP.mobile_number || selectedQP.sales_no || '';
        setFormData(prev => ({ ...prev, quortMobileNumber: number }));
      }
    }
  };

  return (
    <ModalForm
      isOpen={isOpen}
      onClose={onClose}
      title={initialData ? "Edit Customer Master" : "New Customer Master"}
      onSubmit={handleSubmit}
      submitText={isSubmitting ? 'Saving...' : (initialData ? 'Update Details' : 'Save New')}
      maxWidth="max-w-4xl"
    >
      <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-4">
        
        {/* Left Column */}
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
            <label className="sm:w-1/3 text-sm font-bold text-slate-700">Customer<span className="text-red-500">*</span></label>
            <div className="flex-1 flex gap-2">
              <select 
                value={formData.title} 
                onChange={(e) => handleChange('title', e.target.value)}
                className="w-20 px-2 py-2 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 outline-none"
              >
                <option value=""></option>
                <option value="Mr.">Mr.</option>
                <option value="Mrs.">Mrs.</option>
                <option value="Ms.">Ms.</option>
                <option value="Dr.">Dr.</option>
                <option value="Ar.">Ar.</option>
                <option value="ID.">ID.</option>
                <option value="M/S">M/S</option>
              </select>
              <input 
                type="text" 
                placeholder="Full Name"
                value={formData.fullName} 
                onChange={(e) => handleChange('fullName', e.target.value)}
                className="flex-1 px-3 py-2 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 outline-none w-full"
                required
              />
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
            <label className="sm:w-1/3 text-sm font-bold text-slate-700">Company</label>
            <div className="flex-1 flex gap-2">
              <input 
                type="text" 
                value={formData.company} 
                onChange={(e) => handleChange('company', e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 outline-none"
              />
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
            <label className="sm:w-1/3 text-sm font-bold text-slate-700">GSTIN</label>
            <input 
              type="text" 
              value={formData.gstin} 
              onChange={(e) => handleChange('gstin', e.target.value)}
              className="flex-1 px-3 py-2 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 outline-none"
            />
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
            <label className="sm:w-1/3 text-sm font-bold text-slate-700">PAN</label>
            <input 
              type="text" 
              value={formData.pan} 
              onChange={(e) => handleChange('pan', e.target.value)}
              className="flex-1 px-3 py-2 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 outline-none"
            />
          </div>

          <div className="flex flex-col sm:flex-row sm:items-start gap-2 sm:gap-4">
            <label className="sm:w-1/3 text-sm font-bold text-slate-700 pt-2">Address</label>
            <textarea 
              rows="2"
              value={formData.address} 
              onChange={(e) => handleChange('address', e.target.value)}
              onBlur={handleAddressBlur}
              className="flex-1 px-3 py-2 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 outline-none"
            ></textarea>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
            <label className="sm:w-1/3 text-sm font-bold text-slate-700">Area / PIN Code<span className="text-red-500">*</span></label>
            <input 
              type="text" 
              value={formData.areaPinCode} 
              onChange={(e) => handleChange('areaPinCode', e.target.value)}
              className="flex-1 px-3 py-2 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 outline-none"
              required
            />
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
            <label className="sm:w-1/3 text-sm font-bold text-slate-700">City / State</label>
            <input 
              type="text" 
              value={formData.cityState} 
              onChange={(e) => handleChange('cityState', e.target.value)}
              className="flex-1 px-3 py-2 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 outline-none"
            />
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
            <label className="sm:w-1/3 text-sm font-bold text-slate-700">Email</label>
            <input 
              type="email" 
              value={formData.email} 
              onChange={(e) => handleChange('email', e.target.value)}
              className="flex-1 px-3 py-2 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 outline-none"
            />
          </div>
        </div>

        {/* Right Column */}
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
            <label className="sm:w-1/3 text-sm font-bold text-slate-700">Mobile<span className="text-red-500">*</span></label>
            <input 
              type="tel" 
              value={formData.mobile} 
              onChange={(e) => handleChange('mobile', e.target.value)}
              className="flex-1 px-3 py-2 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 outline-none"
              required
            />
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
            <label className="sm:w-1/3 text-sm font-bold text-slate-700">Sales Associate</label>
            <select 
              value={formData.salesPerson} 
              onChange={(e) => handleChange('salesPerson', e.target.value)}
              className="flex-1 px-3 py-2 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 outline-none"
            >
              <option value="">Select</option>
              {salesPersons.map((sp) => (
                <option key={sp.id} value={sp.sales_person}>{sp.sales_person}</option>
              ))}
            </select>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
            <label className="sm:w-1/3 text-sm font-bold text-slate-700">Associate Contact</label>
            <input 
              type="text" 
              value={formData.salesNo} 
              onChange={(e) => handleChange('salesNo', e.target.value)}
              className="flex-1 px-3 py-2 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 outline-none"
            />
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
            <label className="sm:w-1/3 text-sm font-bold text-slate-700">Prepared by</label>
            <select 
              value={formData.quortPerson} 
              onChange={(e) => handleChange('quortPerson', e.target.value)}
              className="flex-1 px-3 py-2 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 outline-none"
            >
              <option value="">Select</option>
              {salesPersons.map((qp) => (
                <option key={qp.id} value={qp.sales_person}>{qp.sales_person}</option>
              ))}
            </select>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
            <label className="sm:w-1/3 text-sm font-bold text-slate-700">Preparer contact</label>
            <input 
              type="text" 
              value={formData.quortMobileNumber} 
              onChange={(e) => handleChange('quortMobileNumber', e.target.value)}
              className="flex-1 px-3 py-2 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 outline-none"
            />
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
            <label className="sm:w-1/3 text-sm font-bold text-slate-700">GST Treatment</label>
            <select 
              value={formData.gstTreatment} 
              onChange={(e) => handleChange('gstTreatment', e.target.value)}
              className="flex-1 px-3 py-2 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 outline-none"
            >
              <option value="Regular_OR_UnRegd">Regular_OR_UnRegd</option>
              <option value="Registered">Registered</option>
              <option value="Composition">Composition</option>
            </select>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
            <label className="sm:w-1/3 text-sm font-bold text-slate-700">GST Type<span className="text-red-500">*</span></label>
            <select 
              value={formData.gstType} 
              onChange={(e) => handleChange('gstType', e.target.value)}
              className="flex-1 px-3 py-2 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 outline-none"
              required
            >
              <option value="CGST + SGST">CGST + SGST</option>
              <option value="IGST">IGST</option>
            </select>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
            <label className="sm:w-1/3 text-sm font-bold text-slate-700">Price List</label>
            <select 
              value={formData.priceList} 
              onChange={(e) => handleChange('priceList', e.target.value)}
              className="flex-1 px-3 py-2 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 outline-none"
            >
              <option value="MRP">MRP</option>
              <option value="Standard">Standard</option>
              <option value="Wholesale">Wholesale</option>
            </select>
          </div>
        </div>

      </div>
    </ModalForm>
  );
}
