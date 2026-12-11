import React, { useState, useEffect, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { X, Eye, Download, FileText, ArrowLeft } from 'lucide-react';
import { toJpeg } from 'html-to-image';
import { jsPDF } from 'jspdf';
import toast from 'react-hot-toast';

/* ============================================================================
 * HELPER UTILITIES: NUMBER FORMATTING & WORDS
 * ========================================================================== */
const formatIndianCurrency = (num) => {
  if (num === null || num === undefined || isNaN(Number(num))) return '0.00';
  return Number(num).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
};

const numberToWords = (num) => {
  const a = ['', 'One ', 'Two ', 'Three ', 'Four ', 'Five ', 'Six ', 'Seven ', 'Eight ', 'Nine ', 'Ten ', 'Eleven ', 'Twelve ', 'Thirteen ', 'Fourteen ', 'Fifteen ', 'Sixteen ', 'Seventeen ', 'Eighteen ', 'Nineteen '];
  const b = ['', '', 'Twenty ', 'Thirty ', 'Forty ', 'Fifty ', 'Sixty ', 'Seventy ', 'Eighty ', 'Ninety '];

  const n = ('000000000' + num).substr(-9).match(/^(\d{2})(\d{2})(\d{2})(\d{1})(\d{2})$/);
  if (!n) return '';
  let str = '';
  str += n[1] !== '00' ? (a[Number(n[1])] || b[n[1][0]] + a[n[1][1]]) + 'Crore ' : '';
  str += n[2] !== '00' ? (a[Number(n[2])] || b[n[2][0]] + a[n[2][1]]) + 'Lakh ' : '';
  str += n[3] !== '00' ? (a[Number(n[3])] || b[n[3][0]] + a[n[3][1]]) + 'Thousand ' : '';
  str += n[4] !== '00' ? (a[Number(n[4])] || b[n[4][0]] + a[n[4][1]]) + 'Hundred ' : '';
  str += n[5] !== '00' ? (a[Number(n[5])] || b[n[5][0]] + a[n[5][1]]) : '';
  return str.trim();
};

const convertAmountToWordsINR = (amount) => {
  if (!amount || isNaN(amount) || Number(amount) === 0) return 'INR Zero Only';
  const rounded = Math.round(Number(amount) * 100) / 100;
  const parts = rounded.toFixed(2).split('.');
  const integerPart = Number(parts[0]);
  const fractionalPart = Number(parts[1]);

  let words = 'INR ' + numberToWords(integerPart);
  if (fractionalPart > 0) {
    words += ' and ' + numberToWords(fractionalPart) + ' Paise';
  }
  return words + ' Only';
};

const formatDateForInvoice = (dateStr) => {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return dateStr;
  const day = d.getDate();
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const month = monthNames[d.getMonth()];
  const year = String(d.getFullYear()).slice(-2);
  return `${day}-${month}-${year}`;
};

/* ============================================================================
 * PROFORMA INVOICE MODAL COMPONENT
 * ========================================================================== */
export default function ProformaInvoiceModal({
  isOpen,
  onClose,
  basicInfo = {},
  items = [],
  quotationNo = '',
  date = '',
  inventoryMap = new Map(),
}) {
  const [isPreview, setIsPreview] = useState(false);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const printContainerRef = useRef(null);

  // Helper function to build initial form data from props
  const getInitialFormData = () => {
    const partyVal = basicInfo?.customer || '';
    const addressVal = basicInfo?.cityState || basicInfo?.address || '';
    const mobileVal = basicInfo?.mobile || '';
    return {
      party: partyVal,
      address: addressVal,
      pincode: '',
      mobile: mobileVal,
      stateName: '',
      placeOfSupply: '',
      code: '',
      interState: 'No',
      invoiceDate: date || new Date().toISOString().split('T')[0],
      refNo: '',
    };
  };

  // Helper function to build initial invoice items from props
  const getInitialInvoiceItems = () => {
    const productItems = (items || []).filter(
      (it) =>
        it &&
        it.type !== 'section' &&
        it.type !== 'subsection' &&
        (it.itemCode || it.description) &&
        !it.isDeleted &&
        !it.is_deleted
    );

    return productItems.map((it, idx) => {
      const codeKey = (it.itemCode || '').toString().trim().toLowerCase();
      const inv = inventoryMap?.get ? (inventoryMap.get(it.itemCode) || inventoryMap.get(codeKey)) : null;

      const code = (it.itemCode || '').trim();
      const name = (it.description || inv?.ItemName || inv?.name || '').trim();
      const rawBrand = it.brand || it.BrandName || inv?.BrandName || inv?.brand || '';
      const brand = typeof rawBrand === 'string' ? rawBrand.trim() : '';

      // Combined Description of Goods: "Item Code Item Name (Brand)" matching Tally layout
      let descOfGoods = code;
      if (name && name !== code) {
        descOfGoods += (descOfGoods ? ' ' : '') + name;
      }
      if (brand) {
        descOfGoods += ` (${brand})`;
      }

      const qty = Number(it.quantity || 1);
      const rate = Number(it.unitPrice || it.rate || 0);
      const rawUom = it.unit || it.uom || it.UOM || inv?.UOM || inv?.uom || inv?.ItmQtyUOM || 'No.';
      const uom = String(rawUom).trim() || 'No.';
      const disc = Number(it.discountPercent || it.discount || 0);

      const gross = qty * rate;
      const amt = gross - gross * (disc / 100);

      const rawHsn = inv?.HSN || inv?.hsn || inv?.HSNCode || it.hsnCode || it.hsn || it.HSN || '';
      const initialHsn = rawHsn && String(rawHsn).trim() !== '-' ? String(rawHsn).trim() : '';

      return {
        id: it.id || idx + 1,
        slNo: idx + 1,
        itemCode: code,
        descriptionOfGoods: descOfGoods,
        hsn: initialHsn,
        quantity: qty,
        rate: rate,
        per: uom,
        discountPercent: disc,
        amount: Math.round(amt * 100) / 100,
      };
    });
  };

  // Top Form Fields state
  const [formData, setFormData] = useState(getInitialFormData);

  // Table Items state (with editable HSN/SAC)
  const [invoiceItems, setInvoiceItems] = useState(getInitialInvoiceItems);

  // Re-sync when modal is opened or props change
  useEffect(() => {
    if (!isOpen) return;

    setFormData(getInitialFormData());
    const initialRows = getInitialInvoiceItems();
    setInvoiceItems(initialRows);
    setIsPreview(false);
  }, [isOpen, basicInfo, items, quotationNo, date, inventoryMap]);

  if (!isOpen) return null;

  // Handle row HSN change or other field edits
  const handleItemFieldChange = (id, field, value) => {
    setInvoiceItems((prev) =>
      prev.map((row) => {
        if (row.id !== id) return row;
        const updated = { ...row, [field]: value };
        if (field === 'quantity' || field === 'rate' || field === 'discountPercent') {
          const q = Number(field === 'quantity' ? value : updated.quantity) || 0;
          const r = Number(field === 'rate' ? value : updated.rate) || 0;
          const d = Number(field === 'discountPercent' ? value : updated.discountPercent) || 0;
          const gross = q * r;
          updated.amount = Math.round((gross - gross * (d / 100)) * 100) / 100;
        }
        return updated;
      })
    );
  };

  // Group items by HSN/SAC and compute taxes
  const { hsnSummary, subtotalAmount, totalQuantity, cgstTotal, sgstTotal, igstTotal, grandTotal } = useMemo(() => {
    let subtotal = 0;
    let totalQty = 0;
    const hsnMap = {};

    invoiceItems.forEach((row) => {
      const amt = Number(row.amount || 0);
      const qty = Number(row.quantity || 0);
      subtotal += amt;
      totalQty += qty;

      const hsnKey = (row.hsn || '').trim() || 'UNSPECIFIED';
      if (!hsnMap[hsnKey]) {
        hsnMap[hsnKey] = {
          hsn: hsnKey === 'UNSPECIFIED' ? '-' : hsnKey,
          taxableValue: 0,
        };
      }
      hsnMap[hsnKey].taxableValue += amt;
    });

    const isInterState = formData.interState === 'Yes';
    const summaryRows = Object.values(hsnMap).map((group) => {
      const taxable = Math.round(group.taxableValue * 100) / 100;
      if (isInterState) {
        const igstRate = 18;
        const igstAmt = Math.round(taxable * 0.18 * 100) / 100;
        return {
          ...group,
          taxableValue: taxable,
          igstRate,
          igstAmount: igstAmt,
          totalTax: igstAmt,
        };
      } else {
        const cgstRate = 9;
        const sgstRate = 9;
        const cgstAmt = Math.round(taxable * 0.09 * 100) / 100;
        const sgstAmt = Math.round(taxable * 0.09 * 100) / 100;
        return {
          ...group,
          taxableValue: taxable,
          cgstRate,
          cgstAmount: cgstAmt,
          sgstRate,
          sgstAmount: sgstAmt,
          totalTax: cgstAmt + sgstAmt,
        };
      }
    });

    const cgstTot = summaryRows.reduce((acc, r) => acc + (r.cgstAmount || 0), 0);
    const sgstTot = summaryRows.reduce((acc, r) => acc + (r.sgstAmount || 0), 0);
    const igstTot = summaryRows.reduce((acc, r) => acc + (r.igstAmount || 0), 0);
    const totalTax = isInterState ? igstTot : cgstTot + sgstTot;
    const gTotal = Math.round((subtotal + totalTax) * 100) / 100;

    return {
      hsnSummary: summaryRows,
      subtotalAmount: Math.round(subtotal * 100) / 100,
      totalQuantity: totalQty,
      cgstTotal: Math.round(cgstTot * 100) / 100,
      sgstTotal: Math.round(sgstTot * 100) / 100,
      igstTotal: Math.round(igstTot * 100) / 100,
      grandTotal: gTotal,
    };
  }, [invoiceItems, formData.interState]);

  // Form Validation
  const validateForm = () => {
    if (!formData.party.trim()) {
      toast.error('Party name is required');
      return false;
    }
    if (!formData.pincode.trim()) {
      toast.error('Pincode is required');
      return false;
    }
    if (!formData.stateName.trim()) {
      toast.error('State Name is required');
      return false;
    }
    if (!formData.placeOfSupply.trim()) {
      toast.error('Place of Supply is required');
      return false;
    }
    if (!formData.code.trim()) {
      toast.error('State Code is required');
      return false;
    }
    return true;
  };

  // Switch to Preview
  const handleOpenPreview = () => {
    if (!validateForm()) return;
    setIsPreview(true);
  };

  /* ============================================================================
   * DYNAMIC MULTI-PAGE PAGINATION (Clean layout, unbounded number of pages)
   * Taxes (CGST, SGST, IGST) only appear on the FINAL page after the items end.
   * ========================================================================== */
  const pages = useMemo(() => {
    // If <= 7 items, everything (items + taxes + HSN summary + bank details) fits cleanly on 1 page!
    if (invoiceItems.length <= 7) {
      return [{
        pageNum: 1,
        items: invoiceItems,
        isLast: true,
      }];
    }

    // When there are more than 7 items, distribute items cleanly across pages.
    // Full pages without footers take up to 10 items.
    // The final page with footers takes up to 6 items.
    const result = [];
    let remaining = [...invoiceItems];
    let pageNum = 1;

    while (remaining.length > 0) {
      if (remaining.length <= 6) {
        result.push({
          pageNum,
          items: remaining,
          isLast: true,
        });
        break;
      }

      // If remaining items <= 12, split evenly between this page and the final page
      if (remaining.length <= 12) {
        const take = Math.ceil(remaining.length / 2);
        result.push({
          pageNum,
          items: remaining.slice(0, take),
          isLast: false,
        });
        remaining = remaining.slice(take);
        pageNum++;
      } else {
        const take = 10;
        result.push({
          pageNum,
          items: remaining.slice(0, take),
          isLast: false,
        });
        remaining = remaining.slice(take);
        pageNum++;
      }
    }

    return result;
  }, [invoiceItems]);

  /* ============================================================================
   * SINGLE FUNCTION TO GENERATE AND DOWNLOAD PDF
   * ========================================================================== */
  const handleDownloadPDF = async () => {
    if (!validateForm()) return;

    if (!isPreview) {
      setIsPreview(true);
      await new Promise((r) => setTimeout(r, 250));
    }

    if (!printContainerRef.current) {
      toast.error('Print layout not found');
      return;
    }

    setIsGeneratingPdf(true);
    const toastId = toast.loading('Generating Proforma Invoice PDF...');

    try {
      const pageElements = printContainerRef.current.querySelectorAll('.proforma-invoice-page');
      if (!pageElements || pageElements.length === 0) {
        throw new Error('No invoice pages found to render.');
      }

      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4',
      });

      const pdfWidth = 210;
      const pdfHeight = 297;

      for (let i = 0; i < pageElements.length; i++) {
        const pageEl = pageElements[i];

        const imgData = await toJpeg(pageEl, {
          quality: 0.98,
          pixelRatio: 2,
          skipFonts: true,
          backgroundColor: '#FFFFFF',
        });

        if (i > 0) {
          pdf.addPage();
        }
        pdf.addImage(imgData, 'JPEG', 0, 0, pdfWidth, pdfHeight);
      }

      const fileName = 'Proforma_Invoice.pdf';
      pdf.save(fileName);
      toast.success('Proforma Invoice Downloaded Successfully!', { id: toastId });
    } catch (err) {
      console.error('PDF Generation Error:', err);
      toast.error('Failed to generate PDF: ' + (err.message || 'Unknown error'), { id: toastId });
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  const targetNode = typeof document !== 'undefined' ? (document.getElementById('erp-main-container') || document.body) : null;
  if (!targetNode) return null;

  return createPortal(
    <div
      className="fixed inset-0 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 overflow-y-auto animate-in fade-in duration-200"
      style={{ zIndex: 10005 }}
    >
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-6xl max-h-[94vh] flex flex-col overflow-hidden border border-slate-200 m-auto animate-in zoom-in-95 duration-200">
        
        {/* Modal Header */}
        <div className="flex justify-between items-center px-6 py-4 border-b border-slate-200 bg-slate-50 flex-shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-sky-100 text-sky-700 flex items-center justify-center font-bold">
              <FileText size={20} />
            </div>
            <div>
              <h2 className="text-lg font-black text-slate-800 tracking-tight">
                {isPreview ? 'Proforma Invoice — Print Preview' : 'Generate Proforma Invoice'}
              </h2>
              <p className="text-xs text-slate-500">
                {isPreview ? 'Review the exact A4 layout before downloading.' : 'Fill party details & HSN codes sourced from quotation.'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200 transition-colors cursor-pointer"
          >
            <X size={20} />
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-6 bg-slate-100">
          {!isPreview ? (
            /* ================================================================
             * EDIT FORM VIEW
             * ============================================================== */
            <div className="space-y-6 max-w-5xl mx-auto">
              
              {/* Top Form Fields Card */}
              <div className="bg-white rounded-xl p-5 border border-slate-200 shadow-sm space-y-4">
                <h3 className="text-xs font-black uppercase tracking-wider text-sky-800 border-b pb-2">
                  Party & Dispatch Information
                </h3>
                
                <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                  {/* Party */}
                  <div className="md:col-span-2">
                    <label className="block text-xs font-bold text-slate-700 uppercase mb-1">
                      Party <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      value={formData.party}
                      onChange={(e) => setFormData({ ...formData, party: e.target.value })}
                      placeholder="Customer / Vendor name"
                      className="w-full p-2.5 text-sm border border-slate-300 rounded-lg focus:border-sky-500 focus:ring-1 focus:ring-sky-500 outline-none"
                    />
                  </div>

                  {/* Address */}
                  <div className="md:col-span-2">
                    <label className="block text-xs font-bold text-slate-700 uppercase mb-1">
                      Address <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      value={formData.address}
                      onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                      placeholder="City / State or Street address"
                      className="w-full p-2.5 text-sm border border-slate-300 rounded-lg focus:border-sky-500 focus:ring-1 focus:ring-sky-500 outline-none"
                    />
                  </div>

                  {/* Pincode */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase mb-1">
                      Pincode <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      value={formData.pincode}
                      onChange={(e) => setFormData({ ...formData, pincode: e.target.value })}
                      placeholder="e.g. 492001"
                      className="w-full p-2.5 text-sm border border-slate-300 rounded-lg focus:border-sky-500 focus:ring-1 focus:ring-sky-500 outline-none"
                    />
                  </div>

                  {/* Mobile */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Mobile</label>
                    <input
                      type="text"
                      value={formData.mobile}
                      onChange={(e) => setFormData({ ...formData, mobile: e.target.value })}
                      placeholder="Mobile number"
                      className="w-full p-2.5 text-sm border border-slate-300 rounded-lg focus:border-sky-500 focus:ring-1 focus:ring-sky-500 outline-none"
                    />
                  </div>

                  {/* State Name */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase mb-1">
                      State Name <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      value={formData.stateName}
                      onChange={(e) => setFormData({ ...formData, stateName: e.target.value })}
                      placeholder="e.g. Chhattisgarh"
                      className="w-full p-2.5 text-sm border border-slate-300 rounded-lg focus:border-sky-500 focus:ring-1 focus:ring-sky-500 outline-none"
                    />
                  </div>

                  {/* Place of Supply */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase mb-1">
                      Place of Supply <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      value={formData.placeOfSupply}
                      onChange={(e) => setFormData({ ...formData, placeOfSupply: e.target.value })}
                      placeholder="e.g. Chhattisgarh"
                      className="w-full p-2.5 text-sm border border-slate-300 rounded-lg focus:border-sky-500 focus:ring-1 focus:ring-sky-500 outline-none"
                    />
                  </div>

                  {/* State Code */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase mb-1">
                      State Code <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      value={formData.code}
                      onChange={(e) => setFormData({ ...formData, code: e.target.value })}
                      placeholder="e.g. 22"
                      className="w-full p-2.5 text-sm border border-slate-300 rounded-lg focus:border-sky-500 focus:ring-1 focus:ring-sky-500 outline-none"
                    />
                  </div>

                  {/* Inter-State Dropdown */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase mb-1">
                      Inter-State
                    </label>
                    <select
                      value={formData.interState}
                      onChange={(e) => setFormData({ ...formData, interState: e.target.value })}
                      className="w-full p-2.5 text-sm border border-slate-300 rounded-lg focus:border-sky-500 focus:ring-1 focus:ring-sky-500 outline-none bg-white font-semibold cursor-pointer"
                    >
                      <option value="No">No (CGST 9% + SGST 9%)</option>
                      <option value="Yes">Yes (IGST 18%)</option>
                    </select>
                  </div>

                  {/* Invoice Date */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase mb-1">
                      Dated
                    </label>
                    <input
                      type="date"
                      value={formData.invoiceDate}
                      onChange={(e) => setFormData({ ...formData, invoiceDate: e.target.value })}
                      className="w-full p-2.5 text-sm border border-slate-300 rounded-lg focus:border-sky-500 focus:ring-1 focus:ring-sky-500 outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* Items Table Card */}
              <div className="bg-white rounded-xl p-5 border border-slate-200 shadow-sm space-y-4">
                <div className="flex justify-between items-center border-b pb-2">
                  <h3 className="text-xs font-black uppercase tracking-wider text-sky-800">
                    Items List & HSN Codes
                  </h3>
                  <span className="text-xs font-bold text-slate-500">
                    {invoiceItems.length} Products from Quotation
                  </span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-100 text-slate-700 font-bold uppercase text-[11px] border-y border-slate-200">
                        <th className="py-2.5 px-2 w-10 text-center">SI</th>
                        <th className="py-2.5 px-3 min-w-[240px]">Description of Goods</th>
                        <th className="py-2.5 px-2 w-28 text-center bg-amber-50/70 border-x border-amber-200 text-amber-900">
                          HSN/SAC *
                        </th>
                        <th className="py-2.5 px-2 w-16 text-center">Qty</th>
                        <th className="py-2.5 px-2 w-24 text-right">Rate (₹)</th>
                        <th className="py-2.5 px-2 w-14 text-center">Per</th>
                        <th className="py-2.5 px-2 w-16 text-center">Disc %</th>
                        <th className="py-2.5 px-3 w-28 text-right">Amount (₹)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {invoiceItems.map((item, idx) => (
                        <tr key={item.id} className="hover:bg-slate-50/70">
                          <td className="py-2 px-2 text-center text-slate-400 font-bold">{idx + 1}</td>
                          <td className="py-2 px-3">
                            <input
                              type="text"
                              value={item.descriptionOfGoods}
                              onChange={(e) => handleItemFieldChange(item.id, 'descriptionOfGoods', e.target.value)}
                              className="w-full p-1.5 border border-slate-200 rounded focus:border-sky-500 outline-none text-xs text-slate-800 font-medium"
                            />
                          </td>
                          <td className="py-2 px-2 bg-amber-50/40 border-x border-amber-100">
                            <input
                              type="text"
                              value={item.hsn}
                              onChange={(e) => handleItemFieldChange(item.id, 'hsn', e.target.value)}
                              placeholder="Enter HSN"
                              className="w-full p-1.5 border border-amber-300 bg-white rounded focus:border-amber-500 outline-none text-xs text-center font-bold text-amber-950 shadow-inner"
                            />
                          </td>
                          <td className="py-2 px-2 text-center">
                            <input
                              type="number"
                              value={item.quantity}
                              onChange={(e) => handleItemFieldChange(item.id, 'quantity', e.target.value)}
                              className="w-full p-1.5 border border-slate-200 rounded focus:border-sky-500 outline-none text-xs text-center font-semibold"
                            />
                          </td>
                          <td className="py-2 px-2 text-right">
                            <input
                              type="number"
                              value={item.rate}
                              onChange={(e) => handleItemFieldChange(item.id, 'rate', e.target.value)}
                              className="w-full p-1.5 border border-slate-200 rounded focus:border-sky-500 outline-none text-xs text-right font-semibold"
                            />
                          </td>
                          <td className="py-2 px-2 text-center text-slate-600 font-medium">{item.per}</td>
                          <td className="py-2 px-2 text-center">
                            <input
                              type="number"
                              value={item.discountPercent}
                              onChange={(e) => handleItemFieldChange(item.id, 'discountPercent', e.target.value)}
                              className="w-full p-1.5 border border-slate-200 rounded focus:border-sky-500 outline-none text-xs text-center"
                            />
                          </td>
                          <td className="py-2 px-3 text-right font-bold text-slate-900">
                            {formatIndianCurrency(item.amount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Live Tax Summary Card */}
                <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 mt-4 flex flex-col md:flex-row justify-between gap-4">
                  <div className="flex-1 space-y-1 text-xs text-slate-600">
                    <div className="font-bold text-slate-700 uppercase tracking-wide mb-1">
                      HSN Tax Breakdown Summary ({formData.interState === 'Yes' ? 'Inter-State IGST 18%' : 'Intra-State CGST 9% + SGST 9%'}):
                    </div>
                    {hsnSummary.map((h) => (
                      <div key={h.hsn} className="flex gap-4">
                        <span className="font-mono font-bold text-slate-800 w-24">HSN: {h.hsn}</span>
                        <span>Taxable: ₹{formatIndianCurrency(h.taxableValue)}</span>
                        <span>Tax: ₹{formatIndianCurrency(h.totalTax)}</span>
                      </div>
                    ))}
                  </div>

                  <div className="w-full md:w-72 bg-white p-3 rounded-lg border border-slate-200 space-y-1.5 text-xs">
                    <div className="flex justify-between text-slate-600">
                      <span>Items Subtotal:</span>
                      <span className="font-bold">₹{formatIndianCurrency(subtotalAmount)}</span>
                    </div>
                    {formData.interState === 'No' ? (
                      <>
                        <div className="flex justify-between text-slate-600">
                          <span>CGST (9%):</span>
                          <span className="font-bold">₹{formatIndianCurrency(cgstTotal)}</span>
                        </div>
                        <div className="flex justify-between text-slate-600">
                          <span>SGST (9%):</span>
                          <span className="font-bold">₹{formatIndianCurrency(sgstTotal)}</span>
                        </div>
                      </>
                    ) : (
                      <div className="flex justify-between text-slate-600">
                        <span>IGST (18%):</span>
                        <span className="font-bold">₹{formatIndianCurrency(igstTotal)}</span>
                      </div>
                    )}
                    <div className="border-t border-slate-200 pt-1.5 flex justify-between text-sm font-black text-slate-900">
                      <span>Grand Total:</span>
                      <span className="text-sky-700">₹{formatIndianCurrency(grandTotal)}</span>
                    </div>
                  </div>
                </div>

              </div>

            </div>
          ) : (
            /* ================================================================
             * PRINT PREVIEW VIEW (Matches Images 1 & 2 Exactly)
             * ============================================================== */
            <div className="flex flex-col items-center gap-8 py-4" ref={printContainerRef}>
              {pages.map((page) => (
                <div
                  key={page.pageNum}
                  className="proforma-invoice-page bg-white shadow-2xl font-sans text-black border border-black box-border flex flex-col justify-between"
                  style={{
                    width: '210mm',
                    height: '297mm',
                    maxHeight: '297mm',
                    padding: '8mm 10mm 8mm 10mm',
                    boxSizing: 'border-box',
                    backgroundColor: '#FFFFFF',
                    color: '#000000',
                    fontFamily: 'Arial, Helvetica, sans-serif',
                  }}
                >
                  {/* Top Block: Meta, Company, Title, Party */}
                  <div className="flex-shrink-0">
                    {/* Top Row: Invoice No, Dated, Ref No */}
                    <div className="flex justify-between items-start text-[11px] font-normal leading-tight mb-2">
                      <div>
                        <div>Invoice No.</div>
                        <div>Ref. No. {formData.refNo || ''}</div>
                      </div>
                      <div className="text-right">
                        Dated <span className="font-bold">{formatDateForInvoice(formData.invoiceDate)}</span>
                      </div>
                    </div>

                    {/* Company Branding */}
                    <div className="text-center text-[10.5px] leading-[1.3] mb-2">
                      <div className="font-bold text-[14px] uppercase tracking-wide">
                        M/S PAREKH SANITARY STORES
                      </div>
                      <div>C-1,C-3 & C-4, Rishabh Complex,</div>
                      <div>M.G.Road, Raipur (C.G.)</div>
                      <div>UDYAM : UDYAM-CG-14-0010778 (Small/Traders)</div>
                      <div>E-Mail : parekhsanitarystores@yahoo.co.in</div>
                      <div>GSTIN/UIN: 22AAKFP3460D1ZL</div>
                      <div>State Name : Chhattisgarh, Code : 22</div>
                    </div>

                    {/* Document Title */}
                    <div className="text-center font-bold text-[13px] mb-2">
                      {page.pageNum === 1 ? 'Proforma Invoice' : `Proforma Invoice(Page ${page.pageNum})`}
                    </div>

                    {/* Party Details Block */}
                    <div className="text-[10.5px] leading-[1.35] mb-2">
                      <div className="flex items-start">
                        <span className="w-28 text-slate-900">Party :</span>
                        <div>
                          <span className="font-bold text-black">{formData.party || '-'}</span>
                          <div>
                            {formData.address || ''}
                            {formData.pincode ? `-${formData.pincode}` : ''}
                          </div>
                          <div>Mob : {formData.mobile || '-'}</div>
                        </div>
                      </div>
                      <div className="flex items-start">
                        <span className="w-28 text-slate-900">State Name :</span>
                        <div>
                          {formData.stateName || 'Chhattisgarh'}, Code : {formData.code || '22'}
                        </div>
                      </div>
                      <div className="flex items-start">
                        <span className="w-28 text-slate-900">Place of Supply :</span>
                        <div>{formData.placeOfSupply || 'Chhattisgarh'}</div>
                      </div>
                    </div>
                  </div>

                  {/* Middle Block: Main Table Container */}
                  <div className="flex-1 flex flex-col justify-between my-1 min-h-0">
                    <table className="w-full border-collapse border border-black text-[10px] h-full flex-1">
                      <thead>
                        <tr className="border-b border-black text-[10px] font-bold text-center">
                          <th className="border-r border-black py-1 px-1 w-[6%]">SI<br />No.</th>
                          <th className="border-r border-black py-1 px-1 text-left w-[37%]">Description of Goods</th>
                          <th className="border-r border-black py-1 px-1 w-[11%]">HSN/SAC</th>
                          <th className="border-r border-black py-1 px-1 w-[11%]">Quantity</th>
                          <th className="border-r border-black py-1 px-1 text-right w-[11%]">Rate</th>
                          <th className="border-r border-black py-1 px-1 w-[5%]">per</th>
                          <th className="border-r border-black py-1 px-1 w-[6%]">Disc. %</th>
                          <th className="py-1 px-1 text-right w-[13%]">Amount</th>
                        </tr>
                      </thead>
                      <tbody>
                        {page.items.map((item) => (
                          <tr key={item.id} className="align-top text-[10px] leading-tight">
                            <td className="border-r border-black text-center py-1 px-1">{item.slNo}</td>
                            <td className="border-r border-black text-left py-1 px-1 font-bold">
                              {item.descriptionOfGoods}
                            </td>
                            <td className="border-r border-black text-center py-1 px-1">{item.hsn || ''}</td>
                            <td className="border-r border-black text-right py-1 px-1 font-bold whitespace-nowrap">
                              {Number(item.quantity).toFixed(2)} {item.per}
                            </td>
                            <td className="border-r border-black text-right py-1 px-1 whitespace-nowrap">
                              {formatIndianCurrency(item.rate)}
                            </td>
                            <td className="border-r border-black text-center py-1 px-1">{item.per}</td>
                            <td className="border-r border-black text-center py-1 px-1">
                              {item.discountPercent ? `${item.discountPercent} %` : ''}
                            </td>
                            <td className="text-right py-1 px-1 font-bold whitespace-nowrap">
                              {formatIndianCurrency(item.amount)}
                            </td>
                          </tr>
                        ))}

                        {/* Continuous vertical divider rows that stretch down to fill the height */}
                        <tr className="h-full">
                          <td className="border-r border-black"></td>
                          <td className="border-r border-black"></td>
                          <td className="border-r border-black"></td>
                          <td className="border-r border-black"></td>
                          <td className="border-r border-black"></td>
                          <td className="border-r border-black"></td>
                          <td className="border-r border-black"></td>
                          <td></td>
                        </tr>

                        {/* TAXES AND TOTAL ONLY SHOWN ON THE FINAL PAGE AFTER ALL ITEMS END */}
                        {page.isLast && (
                          <>
                            {/* Subtotal row */}
                            <tr className="text-[10px]">
                              <td className="border-r border-black"></td>
                              <td className="border-r border-black"></td>
                              <td className="border-r border-black"></td>
                              <td className="border-r border-black"></td>
                              <td className="border-r border-black"></td>
                              <td className="border-r border-black"></td>
                              <td className="border-r border-black"></td>
                              <td className="text-right py-1 px-1 font-bold border-t border-b border-black whitespace-nowrap">
                                {formatIndianCurrency(subtotalAmount)}
                              </td>
                            </tr>

                            {/* CGST Row (when intra-state) */}
                            {formData.interState === 'No' && (
                              <tr className="text-[10px]">
                                <td className="border-r border-black"></td>
                                <td className="border-r border-black text-right pr-4 italic font-bold">CGST</td>
                                <td className="border-r border-black"></td>
                                <td className="border-r border-black"></td>
                                <td className="border-r border-black"></td>
                                <td className="border-r border-black"></td>
                                <td className="border-r border-black"></td>
                                <td className="text-right py-1 px-1 font-bold whitespace-nowrap">
                                  {formatIndianCurrency(cgstTotal)}
                                </td>
                              </tr>
                            )}

                            {/* SGST Row (when intra-state) */}
                            {formData.interState === 'No' && (
                              <tr className="text-[10px]">
                                <td className="border-r border-black"></td>
                                <td className="border-r border-black text-right pr-4 italic font-bold">SGST</td>
                                <td className="border-r border-black"></td>
                                <td className="border-r border-black"></td>
                                <td className="border-r border-black"></td>
                                <td className="border-r border-black"></td>
                                <td className="border-r border-black"></td>
                                <td className="text-right py-1 px-1 font-bold whitespace-nowrap">
                                  {formatIndianCurrency(sgstTotal)}
                                </td>
                              </tr>
                            )}

                            {/* IGST Row (when inter-state) */}
                            {formData.interState === 'Yes' && (
                              <tr className="text-[10px]">
                                <td className="border-r border-black"></td>
                                <td className="border-r border-black text-right pr-4 italic font-bold">IGST</td>
                                <td className="border-r border-black"></td>
                                <td className="border-r border-black"></td>
                                <td className="border-r border-black"></td>
                                <td className="border-r border-black"></td>
                                <td className="border-r border-black"></td>
                                <td className="text-right py-1 px-1 font-bold whitespace-nowrap">
                                  {formatIndianCurrency(igstTotal)}
                                </td>
                              </tr>
                            )}

                            {/* Table Total Row */}
                            <tr className="border-t-2 border-b-2 border-black font-bold text-[10px]">
                              <td className="border-r border-black"></td>
                              <td className="border-r border-black text-right pr-4 uppercase">Total</td>
                              <td className="border-r border-black"></td>
                              <td className="border-r border-black text-right py-1 px-1 whitespace-nowrap">
                                {Number(totalQuantity).toFixed(2)} No.
                              </td>
                              <td className="border-r border-black"></td>
                              <td className="border-r border-black"></td>
                              <td className="border-r border-black"></td>
                              <td className="text-right py-1 px-1 whitespace-nowrap">
                                ₹ {formatIndianCurrency(grandTotal)}
                              </td>
                            </tr>
                          </>
                        )}
                      </tbody>
                    </table>
                  </div>

                  {/* Bottom Block: Summary, HSN Table, Bank Details, Declaration (Rendered on final page) */}
                  {page.isLast && (
                    <div className="flex-shrink-0 mt-1 space-y-2">
                      {/* Amount in words & E. & O.E */}
                      <div className="flex justify-between items-baseline text-[9.5px]">
                        <div>
                          <span className="text-[9px] text-slate-800">Amount Chargeable (in words)</span>
                          <div className="font-bold text-[10px] uppercase">
                            {convertAmountToWordsINR(grandTotal)}
                          </div>
                        </div>
                        <span className="italic font-bold text-[9px]">E. & O.E</span>
                      </div>

                      {/* HSN Summary Table */}
                      <table className="w-full border-collapse border border-black text-[9px] leading-tight">
                        <thead>
                          <tr className="border-b border-black font-bold text-center">
                            <th className="border-r border-black py-0.5 px-1 w-[20%]">HSN/SAC</th>
                            <th className="border-r border-black py-0.5 px-1 text-right w-[16%]">Taxable Value</th>
                            {formData.interState === 'No' ? (
                              <>
                                <th className="border-r border-black py-0.5 px-1 w-[10%]">CGST Rate</th>
                                <th className="border-r border-black py-0.5 px-1 text-right w-[14%]">CGST Amount</th>
                                <th className="border-r border-black py-0.5 px-1 w-[10%]">SGST/UTGST Rate</th>
                                <th className="border-r border-black py-0.5 px-1 text-right w-[14%]">SGST/UTGST Amount</th>
                              </>
                            ) : (
                              <>
                                <th className="border-r border-black py-0.5 px-1 w-[16%]">IGST Rate</th>
                                <th className="border-r border-black py-0.5 px-1 text-right w-[20%]">IGST Amount</th>
                              </>
                            )}
                            <th className="py-0.5 px-1 text-right w-[16%]">Total Tax Amount</th>
                          </tr>
                        </thead>
                        <tbody>
                          {hsnSummary.map((h) => (
                            <tr key={h.hsn} className="border-b border-slate-300">
                              <td className="border-r border-black text-center py-0.5 px-1">{h.hsn}</td>
                              <td className="border-r border-black text-right py-0.5 px-1">
                                {formatIndianCurrency(h.taxableValue)}
                              </td>
                              {formData.interState === 'No' ? (
                                <>
                                  <td className="border-r border-black text-center py-0.5 px-1">{h.cgstRate}%</td>
                                  <td className="border-r border-black text-right py-0.5 px-1">
                                    {formatIndianCurrency(h.cgstAmount)}
                                  </td>
                                  <td className="border-r border-black text-center py-0.5 px-1">{h.sgstRate}%</td>
                                  <td className="border-r border-black text-right py-0.5 px-1">
                                    {formatIndianCurrency(h.sgstAmount)}
                                  </td>
                                </>
                              ) : (
                                <>
                                  <td className="border-r border-black text-center py-0.5 px-1">{h.igstRate}%</td>
                                  <td className="border-r border-black text-right py-0.5 px-1">
                                    {formatIndianCurrency(h.igstAmount)}
                                  </td>
                                </>
                              )}
                              <td className="text-right py-0.5 px-1">{formatIndianCurrency(h.totalTax)}</td>
                            </tr>
                          ))}
                          {/* HSN Totals row */}
                          <tr className="font-bold border-t border-black">
                            <td className="border-r border-black text-center py-0.5 px-1 uppercase">Total</td>
                            <td className="border-r border-black text-right py-0.5 px-1">
                              {formatIndianCurrency(subtotalAmount)}
                            </td>
                            {formData.interState === 'No' ? (
                              <>
                                <td className="border-r border-black"></td>
                                <td className="border-r border-black text-right py-0.5 px-1">
                                  {formatIndianCurrency(cgstTotal)}
                                </td>
                                <td className="border-r border-black"></td>
                                <td className="border-r border-black text-right py-0.5 px-1">
                                  {formatIndianCurrency(sgstTotal)}
                                </td>
                              </>
                            ) : (
                              <>
                                <td className="border-r border-black"></td>
                                <td className="border-r border-black text-right py-0.5 px-1">
                                  {formatIndianCurrency(igstTotal)}
                                </td>
                              </>
                            )}
                            <td className="text-right py-0.5 px-1">
                              {formatIndianCurrency(formData.interState === 'No' ? cgstTotal + sgstTotal : igstTotal)}
                            </td>
                          </tr>
                        </tbody>
                      </table>

                      {/* Tax in words */}
                      <div className="text-[9px] leading-tight">
                        <span>Tax Amount (in words) : </span>
                        <span className="font-bold uppercase">
                          {convertAmountToWordsINR(formData.interState === 'No' ? cgstTotal + sgstTotal : igstTotal)}
                        </span>
                      </div>

                      {/* Remarks & Bank Details Block */}
                      <div className="flex justify-between items-start text-[9px] pt-1 leading-snug border-t border-slate-300">
                        <div className="space-y-0.5">
                          <div className="italic">Remarks:</div>
                          <div>Prepared by Sanjay</div>
                          <div>
                            Company's PAN : <span className="font-bold">AAKFP3460D</span>
                          </div>
                        </div>
                        <div className="space-y-0.5 text-left">
                          <div className="font-bold uppercase">Company's Bank Details</div>
                          <div>
                            Bank Name : <span className="font-bold">Indusind Bank Ltd. CC A/c</span>
                          </div>
                          <div>
                            A/c No. : <span className="font-bold">650014113803</span>
                          </div>
                          <div>
                            Branch & IFS Code: <span className="font-bold">MG ROAD, RAIPUR & INDB0000841</span>
                          </div>
                        </div>
                      </div>

                      {/* Declaration & Signatures */}
                      <div className="flex justify-between items-end pt-2 text-[9px] leading-tight">
                        <div className="max-w-[55%]">
                          <div className="underline font-bold mb-0.5">Declaration</div>
                          <p>
                            We declare that this invoice shows the actual price of the goods described and that all particulars are true and correct.
                          </p>
                        </div>
                        <div className="text-right space-y-6">
                          <div className="font-bold uppercase">for M/S PAREKH SANITARY STORES</div>
                          <div className="text-[8px] uppercase">Authorised Signatory</div>
                        </div>
                      </div>

                      {/* Bottom disclaimer */}
                      <div className="text-center text-[8px] text-slate-500 pt-1 border-t border-slate-200">
                        This is a Computer Generated Invoice
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Modal Sticky Footer Actions */}
        <div className="border-t border-slate-200 p-4 px-6 bg-white flex justify-between items-center flex-shrink-0">
          <div>
            {isPreview && (
              <button
                onClick={() => setIsPreview(false)}
                className="px-4 py-2 bg-white text-slate-700 border border-slate-300 hover:bg-slate-50 rounded-lg text-sm font-bold transition-colors flex items-center gap-2 cursor-pointer"
              >
                <ArrowLeft size={16} /> Edit Form
              </button>
            )}
          </div>

          <div className="flex items-center gap-3">
            {!isPreview ? (
              <button
                onClick={handleOpenPreview}
                className="px-4 py-2 bg-white text-sky-700 border border-sky-300 hover:bg-sky-50 rounded-lg text-sm font-bold transition-colors flex items-center gap-2 cursor-pointer shadow-sm"
              >
                <Eye size={16} /> Preview
              </button>
            ) : null}

            <button
              onClick={handleDownloadPDF}
              disabled={isGeneratingPdf}
              className="px-5 py-2 bg-sky-600 hover:bg-sky-700 disabled:bg-sky-300 text-white rounded-lg text-sm font-bold transition-all flex items-center gap-2 shadow-md shadow-sky-200 cursor-pointer"
            >
              <Download size={16} /> {isGeneratingPdf ? 'Generating PDF...' : 'Download PDF'}
            </button>
          </div>
        </div>

      </div>
    </div>,
    targetNode
  );
}
