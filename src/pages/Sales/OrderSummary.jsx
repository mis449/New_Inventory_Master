import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import toast from 'react-hot-toast';
import { Search, Printer, Filter, RefreshCw, Box, User, Calendar, ChevronDown, FileText, Download, ShoppingCart, PackageCheck, Clock } from 'lucide-react';
import useDataStore from '../../store/dataStore';
import { getQuotationsByCustomer, getQuotationCustomerNames } from '../../services/quotationService';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { format } from 'date-fns';
import * as XLSX from 'xlsx';
import DataTable from '../../components/DataTable';

export default function OrderSummary() {
  const [quotations, setQuotations] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [selectedCustomer, setSelectedCustomer] = useState('');
  const [quotationCustomerNames, setQuotationCustomerNames] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [customerSearch, setCustomerSearch] = useState('');
  const [printLayout, setPrintLayout] = useState('landscape');
  const dropdownRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setIsDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);
  
  const { items: inventoryItems, fetchItems, customers, fetchCustomers, inventorySummary, fetchInventorySummary } = useDataStore();

  // Load supporting masters and lightweight distinct customer names on mount
  useEffect(() => {
    fetchItems(false);
    fetchCustomers();
    fetchInventorySummary();
    getQuotationCustomerNames().then(names => setQuotationCustomerNames(names || []));
  }, []);

  // Fetch orders specifically for the selected customer and date range
  const fetchOrdersForCustomer = useCallback(async (customerName, start = startDate, end = endDate) => {
    if (!customerName) {
      setQuotations([]);
      return;
    }
    setIsLoading(true);
    try {
      const data = await getQuotationsByCustomer({
        customerName,
        startDate: start,
        endDate: end
      });
      setQuotations(data || []);
    } catch (error) {
      console.error('Failed to fetch orders for customer:', error);
      toast.error('Failed to fetch orders for customer');
      setQuotations([]);
    } finally {
      setIsLoading(false);
    }
  }, [startDate, endDate]);

  // Trigger fetch whenever selected customer or date filter changes
  useEffect(() => {
    if (selectedCustomer) {
      fetchOrdersForCustomer(selectedCustomer, startDate, endDate);
    } else {
      setQuotations([]);
    }
  }, [selectedCustomer, startDate, endDate, fetchOrdersForCustomer]);

  // Combine names from customer master and existing quotations for dropdown
  const customerOptions = useMemo(() => {
    const custSet = new Set();
    quotationCustomerNames.forEach(name => {
      if (name) custSet.add(name);
    });
    (customers || []).forEach(c => {
      if (c.name) custSet.add(c.name);
    });
    return Array.from(custSet).sort((a, b) => a.localeCompare(b));
  }, [quotationCustomerNames, customers]);

  const filteredCustomerOptions = useMemo(() => {
    if (!customerSearch) return customerOptions;
    const q = customerSearch.toLowerCase();
    return customerOptions.filter(c => c.toLowerCase().includes(q));
  }, [customerOptions, customerSearch]);

  // Process data for the table
  const orderItems = useMemo(() => {
    if (!selectedCustomer || quotations.length === 0) return [];

    const targetCust = selectedCustomer.trim().toLowerCase();
    const customerOrders = quotations.filter(q => {
      const qCust = (q.customerName || q.customer || q.details?.basicInfo?.customer || '').toString().trim().toLowerCase();
      return qCust === targetCust || !qCust;
    });
    
    const allItems = [];
    
    customerOrders.forEach(order => {
      const items = order.details?.items || [];
      const orderDate = order.date;
      const expectedDate = order.details?.otherInfo?.expectedDeliveryDate || orderDate;

      // Date filtering
      if (startDate && new Date(orderDate) < new Date(startDate)) return;
      if (endDate && new Date(orderDate) > new Date(endDate)) return;

      items.forEach(item => {
        if (item.type !== 'item' || !item.itemCode) return;
        
        const invItem = inventoryItems.find(i => (i.ItemCode || i.code) === item.itemCode);
        let stockQty = 0;
        if (invItem) {
          stockQty = Number((invItem.StockQty || 0).toFixed(1));
        }
        
        const orderedQty = Number(item.quantity || 0);
        const dispatchedQty = Number(item.dispatchedQty || 0);
        const pendingQty = Math.max(0, orderedQty - dispatchedQty);
        
        allItems.push({
          id: `${order.id}-${item.id}`,
          orderNo: order.quotationNo,
          orderDate: orderDate,
          itemCode: item.itemCode,
          description: item.description,
          orderedQty: orderedQty,
          availableStock: stockQty,
          pendingQty: pendingQty,
          orderedToCompanyQty: 0, // Placeholder
          deliveryDate: expectedDate,
          status: order.status
        });
      });
    });

    // Apply search filter
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      return allItems.filter(item => 
        item.orderNo.toLowerCase().includes(q) ||
        item.itemCode.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q)
      );
    }

    return allItems.sort((a, b) => new Date(b.orderDate) - new Date(a.orderDate));
  }, [selectedCustomer, quotations, inventoryItems, searchQuery, startDate, endDate]);

  // Summary stats
  const stats = useMemo(() => {
    return {
      totalOrders: new Set(orderItems.map(i => i.orderNo)).size,
      totalItemsOrdered: orderItems.reduce((acc, i) => acc + i.orderedQty, 0),
      totalPendingItems: orderItems.reduce((acc, i) => acc + i.pendingQty, 0),
    };
  }, [orderItems]);

  const generatePdfDoc = () => {
    if (!selectedCustomer && orderItems.length === 0) {
      toast.error('Please select a customer or ensure there is data to print.');
      return null;
    }

    const orientation = printLayout === 'landscape' ? 'l' : 'p';
    const doc = new jsPDF(orientation, 'mm', 'a4');
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();

    // --- Header Section ---
    doc.setFontSize(22);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(190, 24, 93); // Rose-700 equivalent
    doc.text('PAREKH SANITARY STORES', 14, 20);

    doc.setFontSize(8);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(7, 89, 133); // Sky-800 equivalent
    doc.text('Shop No. C -1, 3 & 4, Ramsagar Para Main Rd, Moudhapara, 492001 RAIPUR 492001 CHHATTISGARH, India', 14, 25);

    // Separator line
    doc.setDrawColor(226, 232, 240); // slate-200
    doc.setLineWidth(0.5);
    doc.line(14, 28, pageWidth - 14, 28);

    // Document Title & Customer Info
    doc.setFontSize(14);
    doc.setTextColor(15, 23, 42); // slate-900
    doc.text('Order Summary Report', 14, 38);
    
    doc.setFontSize(10);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(51, 65, 85); // slate-700
    doc.text(`Customer: ${selectedCustomer || 'All Customers'}`, 14, 45);
    
    doc.setFont('helvetica', 'normal');
    doc.text(`Date: ${format(new Date(), 'dd MMM yyyy')}`, pageWidth - 14, 38, { align: 'right' });

    // Summary Stats block
    doc.setFillColor(248, 250, 252); // slate-50
    doc.rect(14, 50, pageWidth - 28, 12, 'F');
    doc.setFontSize(9);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(71, 85, 105); // slate-600
    doc.text(`Total Orders: ${stats.totalOrders}     |     Total Items: ${stats.totalItemsOrdered}     |     Pending Items: ${stats.totalPendingItems}`, pageWidth / 2, 57, { align: 'center' });

    // --- Table Section ---
    const tableColumn = ["Delivery Date", "Item Code", "Description", "To Supply", "In Stock", "To Company"];
    const tableRows = [];

    orderItems.forEach(item => {
      tableRows.push([
        item.deliveryDate,
        item.itemCode,
        item.description,
        item.pendingQty.toFixed(2),
        item.availableStock.toFixed(2),
        item.orderedToCompanyQty.toFixed(2)
      ]);
    });

    // Auto switch to landscape if many columns or portrait requested but data is too wide (handled inherently by autotable wrapping, but we respect user choice)
    
    autoTable(doc, {
      startY: 68,
      head: [tableColumn],
      body: tableRows,
      theme: 'grid',
      styles: {
        fontSize: 8,
        cellPadding: 4,
        overflow: 'linebreak',
        font: 'helvetica',
        lineColor: [226, 232, 240], // slate-200
        lineWidth: 0.1,
      },
      headStyles: {
        fillColor: [14, 165, 233], // sky-500
        textColor: 255,
        fontStyle: 'bold',
        halign: 'center',
        valign: 'middle'
      },
      alternateRowStyles: {
        fillColor: [248, 250, 252] // slate-50
      },
      columnStyles: {
        0: { halign: 'center', cellWidth: orientation === 'l' ? 30 : 25 },
        1: { halign: 'left', cellWidth: orientation === 'l' ? 45 : 35, fontStyle: 'bold' },
        2: { halign: 'left', cellWidth: 'auto' }, 
        3: { halign: 'center', cellWidth: orientation === 'l' ? 25 : 20, fontStyle: 'bold', textColor: [15, 23, 42] },
        4: { halign: 'center', cellWidth: orientation === 'l' ? 25 : 20, fontStyle: 'bold', textColor: [5, 150, 105] }, // emerald-600
        5: { halign: 'center', cellWidth: orientation === 'l' ? 30 : 25 },
      },
      didDrawPage: function (data) {
        // Footer Section
        doc.setFontSize(8);
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(148, 163, 184); // slate-400
        
        // Page number
        const pageNumberStr = `Page ${doc.internal.getNumberOfPages()}`;
        doc.text(pageNumberStr, pageWidth / 2, pageHeight - 10, { align: 'center' });
        
        // Timestamp
        const timestamp = `Generated on: ${format(new Date(), 'dd/MM/yyyy HH:mm:ss')}`;
        doc.text(timestamp, 14, pageHeight - 10);
        
        // App name
        doc.text('Parekh Gallerium IMS', pageWidth - 14, pageHeight - 10, { align: 'right' });
      }
    });


    return doc;
  };

  const handlePrint = () => {
    const doc = generatePdfDoc();
    if (!doc) return;
    const pdfUrl = doc.output('bloburl');
    window.open(pdfUrl, '_blank');
  };

  const handlePdfDownload = () => {
    const doc = generatePdfDoc();
    if (!doc) return;
    doc.save(`Order_Summary_${selectedCustomer || 'All'}_${format(new Date(), 'ddMMyyyy')}.pdf`);
  };

  const handleExcelDownload = () => {
    if (!selectedCustomer && orderItems.length === 0) {
      toast.error('Please select a customer or ensure there is data to export.');
      return;
    }
    const exportData = orderItems.map(item => ({
      "Tentative Delivery Date": item.deliveryDate,
      "Item Code": item.itemCode,
      "Description": item.description,
      "Ordered Qty": item.orderedQty,
      "In Stock": item.availableStock,
      "Order placed to company": item.orderedToCompanyQty
    }));
    
    const ws = XLSX.utils.json_to_sheet(exportData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Order Summary");
    XLSX.writeFile(wb, `Order_Summary_${selectedCustomer || 'All'}_${format(new Date(), 'ddMMyyyy')}.xlsx`);
  };

  const getStatusColor = (status) => {
    const colors = {
      'Active': 'bg-sky-100 text-sky-700',
      'Accepted': 'bg-emerald-100 text-emerald-700',
      'In Progress': 'bg-amber-100 text-amber-700',
      'Completed': 'bg-indigo-100 text-indigo-700',
      'Final': 'bg-indigo-100 text-indigo-700'
    };
    return colors[status] || 'bg-slate-100 text-slate-700';
  };

  const formatDate = (dateStr) => {
    if (!dateStr) return '-';
    try {
      return format(new Date(dateStr), 'dd-MMM-yyyy');
    } catch (e) {
      return dateStr;
    }
  };

  const tableHeaders = [
    "Delivery Date", "Item Code", "Description", "Ordered Qty", "In Stock", "To Company"
  ];

  const renderRow = (item, idx) => (
    <tr key={item.id} className="border-b border-slate-100 hover:bg-slate-50/80 transition-colors text-xs print:border-black">
      <td className="px-4 py-3.5 text-center font-bold text-slate-600 border-x border-slate-100 print:border-black whitespace-nowrap">{formatDate(item.deliveryDate)}</td>
      <td className="px-4 py-3.5 font-bold text-slate-700 border-r border-slate-100 print:border-black whitespace-nowrap">{item.itemCode}</td>
      <td className="px-4 py-3.5 text-slate-600 border-r border-slate-100 print:border-black max-w-xs truncate">{item.description}</td>
      <td className="px-4 py-3.5 text-center font-bold text-slate-800 border-r border-slate-100 print:border-black">{item.orderedQty.toFixed(2)}</td>
      <td className="px-4 py-3.5 text-center font-bold text-emerald-600 border-r border-slate-100 print:border-black">{item.availableStock.toFixed(2)}</td>
      <td className="px-4 py-3.5 text-center font-bold text-slate-600 border-r border-slate-100 print:border-black">{item.orderedToCompanyQty.toFixed(2)}</td>
    </tr>
  );

  const renderCard = (item, idx) => (
    <div key={item.id} className="bg-white rounded-xl border border-sky-50 shadow-sm p-4 space-y-3 transition-all hover:shadow-md hover:border-sky-100">
      <div className="flex justify-between items-start pb-3 border-b border-slate-50 gap-3">
        <div className="flex items-start gap-3 flex-1 min-w-0">
          <span className="w-6 h-6 mt-0.5 rounded-full bg-slate-50 border border-slate-200 flex items-center justify-center text-xs font-black text-slate-500 flex-shrink-0">
            {idx + 1}
          </span>
          <span className="text-sm font-bold text-gray-900 uppercase break-words whitespace-normal leading-tight">{item.description}</span>
        </div>
        <span className="bg-sky-50 text-sky-700 border border-sky-100 px-2 py-1 rounded text-[10px] font-black uppercase flex-shrink-0 mt-0.5">
          {item.itemCode}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-3 text-sm bg-slate-50 rounded-lg p-3 border border-slate-100/50">
        <div>
          <span className="text-gray-400 block uppercase text-[10px] tracking-tight mb-0.5">Delivery Date</span>
          <span className="text-slate-800 font-semibold break-words whitespace-normal block leading-tight">{formatDate(item.deliveryDate)}</span>
        </div>
        <div>
          <span className="text-gray-400 block uppercase text-[10px] tracking-tight mb-0.5">Ordered Qty</span>
          <span className="text-slate-800 font-bold text-base">{item.orderedQty.toFixed(2)}</span>
        </div>
        <div>
          <span className="text-gray-400 block uppercase text-[10px] tracking-tight mb-0.5">In Stock</span>
          <span className="text-emerald-600 font-bold text-base">{item.availableStock.toFixed(2)}</span>
        </div>
        <div>
          <span className="text-gray-400 block uppercase text-[10px] tracking-tight mb-0.5">To Company</span>
          <span className="text-slate-800 font-bold text-base">{item.orderedToCompanyQty.toFixed(2)}</span>
        </div>
      </div>
    </div>
  );

  return (
    <div className="p-0 sm:p-2 md:p-6 space-y-4 md:space-y-6 flex flex-col h-full overflow-y-auto pb-12">
      
      {/* Print Styles */}
      <style>
        {`
          @media print {
            body * {
              visibility: hidden;
            }
            #print-area, #print-area * {
              visibility: visible;
            }
            #print-area {
              position: absolute !important;
              left: 0 !important;
              top: 0 !important;
              width: 100% !important;
              margin: 0 !important;
              padding: 0 !important;
              box-shadow: none !important;
              border: none !important;
              background-color: white !important;
            }
            .no-print {
              display: none !important;
            }
            @page {
              size: ${printLayout};
              margin: 10mm;
            }
          }
        `}
      </style>

      {/* Single-Row Header Controls */}
      <div className="flex flex-col xl:flex-row xl:flex-nowrap justify-between items-stretch xl:items-center gap-2 bg-white p-2.5 rounded-2xl shadow-sm border border-slate-200/80 no-print">
        
        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 flex-1 min-w-0">
          <div className="w-full sm:w-52 relative flex-shrink-0" ref={dropdownRef}>
            <User className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 z-10" size={14} />
            <div 
              className="w-full bg-slate-50/70 border border-slate-200 rounded-xl pl-8 pr-7 text-xs font-semibold text-slate-700 cursor-pointer h-[36px] flex items-center justify-between"
              onClick={() => setIsDropdownOpen(!isDropdownOpen)}
            >
              <span className="truncate">{selectedCustomer || 'Select a Customer...'}</span>
              <ChevronDown size={14} className={`text-slate-400 transition-transform ${isDropdownOpen ? 'rotate-180' : ''}`} />
            </div>

            {isDropdownOpen && (
              <div className="absolute top-full left-0 w-full mt-1 bg-white border border-slate-200 rounded-xl shadow-lg z-50 overflow-hidden">
                <div className="p-2 border-b border-slate-100 relative">
                  <Search className="absolute left-4 top-4 text-slate-400" size={14} />
                  <input
                    type="text"
                    autoFocus
                    placeholder="Search customer..."
                    value={customerSearch}
                    onChange={(e) => setCustomerSearch(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg pl-8 pr-2 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-sky-500"
                  />
                </div>
                <ul className="max-h-60 overflow-y-auto p-1">
                  <li 
                    className={`px-3 py-2 text-sm rounded-lg cursor-pointer transition-colors ${!selectedCustomer ? 'bg-sky-50 text-sky-700 font-bold' : 'text-slate-600 hover:bg-slate-50'}`}
                    onClick={() => {
                      setSelectedCustomer('');
                      setIsDropdownOpen(false);
                      setCustomerSearch('');
                    }}
                  >
                    Select a Customer...
                  </li>
                  {filteredCustomerOptions.length === 0 ? (
                    <li className="px-3 py-4 text-xs text-center text-slate-400">No customers found</li>
                  ) : (
                    filteredCustomerOptions.map(cust => (
                      <li
                        key={cust}
                        className={`px-3 py-2 text-sm rounded-lg cursor-pointer transition-colors truncate ${selectedCustomer === cust ? 'bg-sky-50 text-sky-700 font-bold' : 'text-slate-600 hover:bg-slate-50'}`}
                        onClick={() => {
                          setSelectedCustomer(cust);
                          setIsDropdownOpen(false);
                          setCustomerSearch('');
                        }}
                      >
                        {cust}
                      </li>
                    ))
                  )}
                </ul>
              </div>
            )}
          </div>

          <div className="flex items-center gap-1.5 flex-shrink-0">
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              title="Start Date"
              className="w-[125px] bg-slate-50/70 border border-slate-200 rounded-xl px-2.5 text-xs font-semibold text-slate-700 focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 outline-none transition-all h-[36px]"
            />
            <span className="text-slate-400 text-xs font-semibold">-</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              title="End Date"
              className="w-[125px] bg-slate-50/70 border border-slate-200 rounded-xl px-2.5 text-xs font-semibold text-slate-700 focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 outline-none transition-all h-[36px]"
            />
          </div>
          
          <div className="flex-1 min-w-[140px] relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
            <input
              type="text"
              placeholder="Search items or orders..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-slate-50/70 border border-slate-200 rounded-xl pl-8 pr-3 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 text-xs sm:text-sm transition-all h-[36px]"
            />
          </div>
        </div>

        <div className="flex flex-wrap xl:flex-nowrap gap-1.5 justify-end flex-shrink-0">
          <select 
            value={printLayout}
            onChange={(e) => setPrintLayout(e.target.value)}
            className="bg-slate-50/70 border border-slate-200 rounded-xl px-2.5 h-[36px] text-xs font-semibold text-slate-700 outline-none focus:ring-2 focus:ring-sky-500/20 cursor-pointer shadow-sm"
          >
            <option value="landscape">Landscape</option>
            <option value="portrait">Portrait</option>
          </select>
          <button
            onClick={() => {
              if (selectedCustomer) {
                fetchOrdersForCustomer(selectedCustomer, startDate, endDate);
              }
            }}
            className="flex items-center justify-center bg-white text-slate-600 hover:bg-slate-50 border border-slate-200 rounded-xl w-[36px] h-[36px] transition-colors shadow-sm flex-shrink-0"
            title="Refresh"
          >
            <RefreshCw size={15} className={isLoading ? 'animate-spin text-sky-600' : ''} />
          </button>
          <button
            onClick={handlePdfDownload}
            className="flex items-center justify-center gap-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200/80 rounded-xl px-3 h-[36px] transition-all font-semibold text-xs whitespace-nowrap"
            title="Download PDF"
          >
            <FileText size={14} /> <span>PDF</span>
          </button>
          <button
            onClick={handleExcelDownload}
            className="flex items-center justify-center gap-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200/80 rounded-xl px-3 h-[36px] transition-all font-semibold text-xs whitespace-nowrap"
            title="Download Excel"
          >
            <Download size={14} /> <span>Excel</span>
          </button>
          <button
            onClick={handlePrint}
            className="flex items-center justify-center gap-1.5 bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-xl px-3 h-[36px] transition-all font-semibold text-xs whitespace-nowrap"
            title="Print"
          >
            <Printer size={14} /> <span>Print</span>
          </button>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 no-print">
        <div className="bg-white p-4 rounded-2xl border border-sky-200/80 shadow-sm flex items-center justify-between transition-all hover:shadow-md hover:border-sky-300">
          <div>
            <p className="text-[11px] font-bold text-sky-700 uppercase tracking-wider mb-1">Total Orders</p>
            <p className="text-2xl font-black text-slate-800 tracking-tight">{stats.totalOrders}</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-sky-50 border border-sky-100 text-sky-600 flex items-center justify-center">
            <ShoppingCart size={20} />
          </div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-indigo-200/80 shadow-sm flex items-center justify-between transition-all hover:shadow-md hover:border-indigo-300">
          <div>
            <p className="text-[11px] font-bold text-indigo-700 uppercase tracking-wider mb-1">Total Items Ordered</p>
            <p className="text-2xl font-black text-slate-800 tracking-tight">{stats.totalItemsOrdered}</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-indigo-50 border border-indigo-100 text-indigo-600 flex items-center justify-center">
            <PackageCheck size={20} />
          </div>
        </div>

        <div className="bg-rose-50/40 p-4 rounded-2xl border border-rose-200/80 shadow-sm flex items-center justify-between transition-all hover:shadow-md hover:border-rose-300">
          <div>
            <p className="text-[11px] font-bold text-rose-700 uppercase tracking-wider mb-1">Pending Items</p>
            <p className="text-2xl font-black text-rose-700 tracking-tight">{stats.totalPendingItems}</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-rose-100/70 border border-rose-200 text-rose-600 flex items-center justify-center">
            <Clock size={20} />
          </div>
        </div>
      </div>

      {/* Main Table Area (Printable) */}
      <div id="print-area" className="flex-1 bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden flex flex-col min-h-[460px]">
        
        {/* Print Header (Visible only when printing) */}
        <div className="hidden print:block mb-4 p-4 border-b-2 border-sky-600">
          <div className="flex justify-between items-end">
            <div>
              <h1 className="text-xl font-black text-rose-700 tracking-wider uppercase">Parekh Sanitary Stores</h1>
              <p className="text-[10px] text-sky-800 font-bold">Shop No. C -1, 3 & 4, Ramsagar Para Main Rd, Moudhapara, 492001 RAIPUR 492001 CHHATTISGARH, India</p>
            </div>
          </div>
          <div className="mt-4 bg-emerald-50/50 p-2 border-b border-emerald-100">
            <h2 className="text-sm font-black text-slate-900">{selectedCustomer ? `${selectedCustomer}` : 'No Customer Selected'}</h2>
          </div>
        </div>

        {/* The Table */}
        <div className="flex-1 flex flex-col min-h-0 bg-white">
          {isLoading ? (
            <div className="flex items-center justify-center h-48 text-slate-400">Loading orders...</div>
          ) : !selectedCustomer ? (
            <div className="flex flex-col items-center justify-center flex-1 min-h-[340px] text-slate-500 bg-gradient-to-b from-slate-50/40 to-white px-4">
              <div className="w-16 h-16 bg-sky-50 border border-sky-100 rounded-2xl flex items-center justify-center mb-4 shadow-sm">
                <User size={28} className="text-sky-500" />
              </div>
              <p className="font-bold text-slate-700 text-base">Select a Customer to View Orders</p>
              <p className="text-xs text-slate-400 mt-1 max-w-sm text-center">
                Choose a customer from the dropdown above to inspect their order fulfillment, stock availability, and pending dispatch items.
              </p>
            </div>
          ) : orderItems.length === 0 ? (
            <div className="flex flex-col items-center justify-center flex-1 min-h-[300px] text-slate-500 bg-white">
              <Box size={32} className="text-slate-300 mb-2" />
              <p className="font-semibold text-slate-600">No orders found for {selectedCustomer}.</p>
            </div>
          ) : (
            <DataTable
              headers={tableHeaders}
              data={orderItems}
              renderRow={renderRow}
              renderCard={renderCard}
              minWidth="1000px"
              hidePagination={true}
            />
          )}
        </div>
      </div>

    </div>
  );
}
