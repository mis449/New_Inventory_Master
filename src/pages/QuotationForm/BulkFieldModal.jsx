import React, { useState, useEffect } from 'react';
import ModalForm from '../../components/ModalForm';
import { useAuth } from '../../context/AuthContext';

export default function BulkFieldModal({
  isOpen,
  onClose,
  items,
  fieldType = 'addDiscount', // 'addDiscount' | 'taxPercent'
  title = 'Bulk Apply Percentage',
  onApply,
  alwaysEditable = false
}) {
  const [bulkValue, setBulkValue] = useState('');
  const [lineItemsData, setLineItemsData] = useState([]);
  const { imsPermissions } = useAuth();
  const canEditPricing = alwaysEditable || !!imsPermissions?.canEdit;

  const isTax = fieldType === 'taxPercent';
  const fieldLabel = isTax ? 'Tax %' : 'Add Discount %';

  useEffect(() => {
    if (isOpen) {
      setBulkValue('');
      let lineNumber = 0;
      const rows = [];

      (items || []).forEach((item) => {
        if (item.type === 'item') {
          lineNumber++;
          if (item.itemCode || item.description) {
            rows.push({
              id: item.id,
              lineNumber,
              itemCode: item.itemCode || '-',
              description: item.description || '',
              oldValue: Number(item[fieldType] || 0),
              newValue: '' // empty by default
            });
          }
        }
      });

      setLineItemsData(rows);
    }
  }, [isOpen, items, fieldType]);

  const handleApplyBulk = () => {
    if (bulkValue === '' || bulkValue === undefined) return;
    setLineItemsData(prev => prev.map(row => ({
      ...row,
      newValue: bulkValue
    })));
  };

  const handleRowChange = (id, val) => {
    setLineItemsData(prev => prev.map(row => row.id === id ? { ...row, newValue: val } : row));
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    const valuesToApply = {};
    let hasChanges = false;

    lineItemsData.forEach(row => {
      if (row.newValue !== '' && row.newValue !== undefined) {
        const parsed = parseFloat(row.newValue);
        if (!isNaN(parsed)) {
          valuesToApply[row.id] = parsed;
          hasChanges = true;
        }
      }
    });

    if (hasChanges) {
      onApply(valuesToApply);
    }
    onClose();
  };

  return (
    <ModalForm
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      onSubmit={handleSubmit}
      submitText="Ok"
      cancelText="Discard"
      maxWidth="max-w-4xl"
    >
      <div className="space-y-4">
        {/* Bulk Control Bar */}
        <div className="flex items-center justify-between gap-4 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
          <div className="flex items-center gap-3">
            <label className="text-xs font-bold text-slate-700 uppercase tracking-wider">
              Apply {fieldLabel} to All:
            </label>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min="0"
                max="100"
                step="0.01"
                value={bulkValue}
                onChange={(e) => setBulkValue(e.target.value)}
                placeholder="0.00"
                disabled={!canEditPricing}
                className="w-24 border border-slate-300 rounded-lg px-2.5 py-1.5 text-sm font-bold text-sky-700 bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 transition-all placeholder:text-slate-300 placeholder:font-normal shadow-sm [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none disabled:bg-slate-100 disabled:text-slate-400"
              />
              <span className="text-xs font-bold text-slate-500">%</span>
            </div>
          </div>

          <button
            type="button"
            onClick={handleApplyBulk}
            disabled={!canEditPricing || bulkValue === ''}
            className="px-4 py-1.5 bg-sky-600 hover:bg-sky-700 disabled:bg-slate-300 text-white font-bold rounded-lg text-xs transition shadow-sm cursor-pointer disabled:cursor-not-allowed"
          >
            Apply Bulk
          </button>
        </div>

        {/* Table of Line Items */}
        <div className="w-full overflow-hidden bg-white rounded-xl border border-slate-200 shadow-sm">
          <div className="overflow-x-auto max-h-[380px]">
            <table className="w-full text-left text-sm whitespace-nowrap">
              <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 z-10">
                <tr>
                  <th className="px-4 py-2.5 text-[11px] font-bold text-slate-700 uppercase tracking-wider w-16 text-center">Line #</th>
                  <th className="px-4 py-2.5 text-[11px] font-bold text-slate-700 uppercase tracking-wider w-36">Item Code</th>
                  <th className="px-4 py-2.5 text-[11px] font-bold text-slate-700 uppercase tracking-wider">Description</th>
                  <th className="px-4 py-2.5 text-[11px] font-bold text-slate-700 uppercase tracking-wider text-center w-28">Current {fieldLabel}</th>
                  <th className="px-4 py-2.5 text-[11px] font-bold text-slate-700 uppercase tracking-wider text-center w-36">New {fieldLabel}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {lineItemsData.map((row) => (
                  <tr key={row.id} className="hover:bg-sky-50/50 transition-colors">
                    <td className="px-4 py-2 text-center text-xs font-bold text-slate-500">
                      {row.lineNumber}
                    </td>
                    <td className="px-4 py-2 font-bold text-slate-800 text-xs">
                      {row.itemCode}
                    </td>
                    <td className="px-4 py-2 text-xs font-medium text-slate-600 truncate max-w-xs" title={row.description}>
                      {row.description}
                    </td>
                    <td className="px-4 py-2 text-center">
                      <span className="inline-flex items-center justify-center px-2 py-0.5 rounded text-[11px] font-bold bg-slate-100 text-slate-700 border border-slate-200">
                        {row.oldValue}%
                      </span>
                    </td>
                    <td className="px-4 py-2 text-center">
                      <input
                        type="number"
                        min="0"
                        max="100"
                        step="0.01"
                        className="w-20 border border-slate-300 rounded px-2 py-1 text-center text-sm font-bold text-sky-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 transition-all placeholder:text-slate-300 placeholder:font-normal shadow-inner [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none disabled:bg-slate-100 disabled:text-slate-400 disabled:cursor-not-allowed"
                        value={row.newValue}
                        disabled={!canEditPricing}
                        onChange={(e) => handleRowChange(row.id, e.target.value)}
                        placeholder="0.00"
                      />
                    </td>
                  </tr>
                ))}
                {lineItemsData.length === 0 && (
                  <tr>
                    <td colSpan="5" className="p-12 text-center text-slate-400 text-xs">
                      No item lines found in this quotation.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </ModalForm>
  );
}
