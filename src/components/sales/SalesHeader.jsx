import React from 'react';
import { X, Mail, Printer, Trash2, CornerUpLeft, Loader2 } from 'lucide-react';

export default function SalesHeader({
  title,
  docNumber,
  docDate,
  onDiscard,
  onDelete,
  onCreateReturn,
  showCreateReturn = false,
  printOrientation = 'Horizontal',
  setPrintOrientation,
  onPrintPreview,
  onSendEmail,
  onSaveForm,
  onSaveAsNew,
  isSubmitting = false,
  saveText = 'Save'
}) {
  return (
    <div className="bg-white border-b border-slate-200 p-2 sm:p-4 mb-4">
      {/* Top Line */}
      <div className="flex justify-between items-center mb-2">
        <h1 className="text-xl font-bold text-slate-800">{title}</h1>
      </div>

      {/* Action Line */}
      <div className="flex justify-between items-center mb-4">
        <div className="flex gap-4 items-center text-xs font-semibold text-slate-600">
          <button type="button" onClick={onSendEmail} className="hover:text-sky-600 transition flex items-center gap-1">
            <Mail size={14} /> Send by Email
          </button>
          <button type="button" onClick={onPrintPreview} className="hover:text-sky-600 transition flex items-center gap-1">
            <Printer size={14} /> Print Preview
          </button>
          <select 
            value={printOrientation} 
            onChange={(e) => setPrintOrientation && setPrintOrientation(e.target.value)}
            className="text-xs font-semibold text-slate-600 bg-transparent border-none outline-none cursor-pointer"
          >
            <option value="Horizontal">Horizontal</option>
            <option value="Vertical">Vertical</option>
          </select>
        </div>

        <div className="flex items-center gap-2 flex-nowrap">
          <button 
            type="button" 
            onClick={onDiscard} 
            disabled={isSubmitting}
            className="text-rose-600 bg-rose-50/70 hover:bg-rose-100 border border-rose-200/80 px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all shadow-xs flex items-center gap-1.5 whitespace-nowrap active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          >
            <X size={14} /> Discard
          </button>
          {onSaveAsNew && (
            <button 
              type="button" 
              onClick={onSaveAsNew}
              disabled={isSubmitting}
              className="text-xs font-bold bg-emerald-600 text-white border border-emerald-700 px-4 py-1.5 rounded-xl flex items-center gap-1.5 hover:bg-emerald-700 transition-all shadow-sm whitespace-nowrap active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              {isSubmitting ? (
                <>
                  <Loader2 size={14} className="animate-spin" />
                  <span>Saving...</span>
                </>
              ) : (
                <span>Save as New</span>
              )}
            </button>
          )}
          {onSaveForm && (
            <button 
              type="button" 
              onClick={onSaveForm}
              disabled={isSubmitting}
              className={`text-xs font-bold bg-sky-600 text-white border border-sky-700 px-4 py-1.5 rounded-xl flex items-center gap-1.5 transition-all shadow-sm whitespace-nowrap active:scale-95 ${
                isSubmitting ? 'opacity-70 cursor-not-allowed bg-sky-700' : 'hover:bg-sky-700 cursor-pointer'
              }`}
            >
              {isSubmitting ? (
                <>
                  <Loader2 size={14} className="animate-spin" />
                  <span>{saveText || 'Saving...'}</span>
                </>
              ) : (
                <span>{saveText}</span>
              )}
            </button>
          )}
          {showCreateReturn && (
            <button 
              type="button" 
              onClick={onCreateReturn}
              className="text-xs font-bold bg-slate-50 text-slate-700 border border-slate-200 px-3 py-1.5 rounded flex items-center gap-1 hover:bg-slate-100 transition"
            >
              <CornerUpLeft size={14} /> Create Return Memo
            </button>
          )}
          {onDelete && (
            <button 
              type="button" 
              onClick={onDelete}
              className="text-rose-400 hover:text-rose-600 hover:bg-rose-50 p-1.5 rounded transition"
            >
              <Trash2 size={16} />
            </button>
          )}
        </div>
      </div>

      {/* Number and Date Line */}
      <div className="flex justify-between items-center">
        <div className="text-3xl font-black text-slate-900">
          {docNumber}
        </div>
        <div className="text-lg font-bold text-slate-800">
          {docDate}
        </div>
      </div>
    </div>
  );
}
