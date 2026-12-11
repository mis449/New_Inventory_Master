import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

export const exportToExcel = (data, headers, filename = 'export') => {
  if (!data || data.length === 0) return;
  
  const formattedData = data.map(item => {
    const row = {};
    headers.forEach((header, index) => {
      row[header] = item[index];
    });
    return row;
  });

  const ws = XLSX.utils.json_to_sheet(formattedData);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');
  
  XLSX.writeFile(wb, `${filename}.xlsx`);
};

export const exportToCSV = (data, headers, filename = 'export') => {
  if (!data || data.length === 0) return;
  
  const escapeCsv = (val) => {
    if (val === null || val === undefined) return '""';
    const str = String(val).replace(/"/g, '""');
    return `"${str}"`;
  };

  const headerLine = headers.map(escapeCsv).join(',');
  const rowLines = data.map(row => row.map(escapeCsv).join(','));
  const csvContent = 'data:text/csv;charset=utf-8,\uFEFF' + encodeURIComponent([headerLine, ...rowLines].join('\n'));
  
  const link = document.createElement('a');
  link.setAttribute('href', csvContent);
  link.setAttribute('download', `${filename.endsWith('.csv') ? filename : filename + '.csv'}`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
};


export const exportToPDF = (data, headers, title, filename = 'export') => {
  if (!data || data.length === 0) return;

  // Use landscape for better column fitting
  const doc = new jsPDF('l', 'mm', 'a4');
  const pageWidth = doc.internal.pageSize.width || doc.internal.pageSize.getWidth();
  
  // Reduced height top corporate header band (reduced from 28 to 15)
  doc.setFillColor(37, 99, 235); // Vibrant Light Blue
  doc.rect(0, 0, pageWidth, 15, 'F');
  
  // Title inside header band
  doc.setFontSize(13);
  doc.setTextColor(255, 255, 255); // White text
  doc.setFont('helvetica', 'bold');
  doc.text((title || 'Document Export').toUpperCase(), 14, 10.5);
  
  // Date and branding below header
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139); // Slate-500
  doc.setFont('helvetica', 'bold');
  const dateStr = `Generated on: ${new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute:'2-digit' })}`;
  doc.text(dateStr, 14, 21);
  
  // Sub-brand or Company Name on right side
  doc.text('IMS Inventory Management', pageWidth - 14, 21, { align: 'right' });

  autoTable(doc, {
    head: [headers],
    body: data,
    startY: 26,
    theme: 'plain',
    styles: { 
      fontSize: 9.5, // Increased font size for better visibility
      font: 'helvetica',
      fontStyle: 'bold', // Bold text for better visibility
      cellPadding: 4,
      textColor: [15, 23, 42], // Deep dark slate (slate-900) for high contrast
    },
    headStyles: { 
      fillColor: [241, 245, 249], // slate-100
      textColor: [15, 23, 42], // slate-900
      fontSize: 10,
      fontStyle: 'bold',
      halign: 'left',
      lineWidth: { bottom: 0.8 },
      lineColor: [203, 213, 225] // slate-300
    },
    bodyStyles: {
      lineWidth: { bottom: 0.2 },
      lineColor: [226, 232, 240] // slate-200
    },
    alternateRowStyles: {
      fillColor: [250, 250, 250],
    },
    didDrawPage: function (data) {
      const pageCount = doc.internal.getNumberOfPages();
      doc.setFontSize(8);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(148, 163, 184); // slate-400
      
      // Footer line
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.5);
      doc.line(14, doc.internal.pageSize.height - 12, pageWidth - 14, doc.internal.pageSize.height - 12);
      
      doc.text('Confidential Document', 14, doc.internal.pageSize.height - 6);
      doc.text(`Page ${pageCount}`, pageWidth - 14, doc.internal.pageSize.height - 6, { align: 'right' });
    }
  });

  doc.save(`${filename}.pdf`);
};

export const printDocument = (data, headers, title) => {
  if (!data || data.length === 0) return;

  let printContent = `
    <html>
      <head>
        <title>${title || 'Print'}</title>
        <style>
          body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif; margin: 20px; color: #334155; }
          h2 { text-align: center; color: #0f172a; margin-bottom: 20px; }
          table { width: 100%; border-collapse: collapse; margin-top: 20px; }
          th, td { border: 1px solid #e2e8f0; padding: 10px; text-align: left; font-size: 12px; }
          th { background-color: #f8fafc; color: #475569; font-weight: 600; text-transform: uppercase; font-size: 10px; }
          tr:nth-child(even) { background-color: #f8fafc; }
        </style>
      </head>
      <body>
        ${title ? `<h2>${title}</h2>` : ''}
        <table>
          <thead>
            <tr>
              ${headers.map(h => `<th>${h}</th>`).join('')}
            </tr>
          </thead>
          <tbody>
            ${data.map(row => `
              <tr>
                ${row.map(val => `<td>${val !== undefined && val !== null ? val : ''}</td>`).join('')}
              </tr>
            `).join('')}
          </tbody>
        </table>
      </body>
    </html>
  `;

  const printWindow = window.open('', '_blank');
  if (printWindow) {
    printWindow.document.write(printContent);
    printWindow.document.close();
    printWindow.focus();
    
    setTimeout(() => {
      printWindow.print();
      printWindow.close();
    }, 250);
  }
};
