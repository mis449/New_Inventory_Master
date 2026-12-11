import React, { useState, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import InvoiceList from '../Sales/InvoiceList';
import SalesReturnList from '../Sales/SalesReturnList';
import QuotationList from '../QuotationForm/QuotationList';
import ChallanList from '../Challan/ChallanList';

export default function Order() {
  const location = useLocation();
  const navigate = useNavigate();
  
  // Default to Order tab which shows In Progress and Completed quotations
  const [activeTab, setActiveTab] = useState('Order');
  const [conversionContext, setConversionContext] = useState(null);

  // Tab identity ('Invoice' / 'Sales Return') stays as-is — it's compared
  // elsewhere (conversionContext.source, activeTab checks below) — only the
  // displayed label changes to the new terminology.
  const tabLabels = { Order: 'Order', Challan: 'Challan', Invoice: 'Billing Memo', 'Sales Return': 'Return Memo' };

  useEffect(() => {
    if (location.state && (location.state.targetTab || location.state.activeTab)) {
      setActiveTab(location.state.targetTab || location.state.activeTab);
    } else if (location.state && location.state.source) {
      setConversionContext(location.state);
      setActiveTab('Invoice');
      // Clear the location state so it doesn't trigger again on refresh
      navigate(location.pathname, { replace: true });
    }
  }, [location, navigate]);

  const handleCreateSalesReturn = (invoiceData) => {
    setConversionContext({ source: 'Invoice', data: invoiceData });
    setActiveTab('Sales Return');
  };

  const clearConversionContext = () => {
    setConversionContext(null);
  };

  return (
    <div className="p-4 md:p-6 bg-slate-50 h-full flex flex-col min-h-0">
      <div className="space-y-4 md:space-y-6 w-full flex-1 flex flex-col min-h-0">
        
        {/* Module Header & Tabs */}
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-2 bg-white p-2 rounded-2xl shadow-sm border border-slate-100 flex-shrink-0">
          <div className="flex gap-1.5 bg-slate-100/50 p-1 rounded-xl overflow-x-auto">
            {['Order', 'Challan', 'Invoice', 'Sales Return'].map((tab) => (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={`px-3.5 md:px-5 py-1.5 rounded-lg text-xs font-bold transition-all whitespace-nowrap ${
                  activeTab === tab
                    ? 'bg-white text-sky-700 shadow-sm border border-slate-200/50'
                    : 'text-slate-500 hover:text-slate-700 hover:bg-slate-200/50'
                }`}
              >
                {tabLabels[tab] || tab}
              </button>
            ))}
          </div>
        </div>

        {/* Tab Content */}
        <div className="bg-white rounded-2xl shadow-sm border border-slate-100 flex-1 flex flex-col min-h-0 overflow-hidden">
          {activeTab === 'Order' && (
            <QuotationList 
              mode="orders"
              onConvertToInvoice={(data) => {
                setConversionContext({ source: 'Quotation', data });
                setActiveTab('Invoice');
              }} 
              onConvertToChallan={(data) => {
                setConversionContext({ source: 'Order', data });
                setActiveTab('Challan');
              }}
            />
          )}
          {activeTab === 'Challan' && (
            <ChallanList 
              conversionContext={conversionContext} 
              clearConversionContext={clearConversionContext}
              onConvertToInvoice={(data) => {
                setConversionContext({ source: 'Challan', data });
                setActiveTab('Invoice');
              }}
            />
          )}
          {activeTab === 'Invoice' && (
            <InvoiceList 
              conversionContext={conversionContext} 
              clearConversionContext={clearConversionContext}
              onCreateSalesReturn={handleCreateSalesReturn}
            />
          )}
          {activeTab === 'Sales Return' && (
            <SalesReturnList 
              conversionContext={conversionContext} 
              clearConversionContext={clearConversionContext}
            />
          )}
        </div>

      </div>
    </div>
  );
}
