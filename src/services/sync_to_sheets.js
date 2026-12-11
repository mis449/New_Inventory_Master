/**
 * sync_to_sheets.js
 * Service to sync Quotations, Challans, Invoices, and Payments from IMS to Google Sheets.
 * Uses Google Apps Script Web App endpoint configured in .env.
 */

const DEFAULT_WEBHOOK_URL = 'https://script.google.com/macros/s/AKfycbxjNFVY37-sGhZHpwxeHsXpP60KRgUwxu92ls8cZm_aqrJL8JVVUEaec1RHkqPYI3AqJA/exec';

const getApiUrl = () => {
  return (
    (typeof import.meta !== 'undefined' && import.meta.env?.VITE_GOOGLE_SPREADSHEET_API) ||
    (typeof import.meta !== 'undefined' && import.meta.env?.GOOGLE_SPREADSHEET_API) ||
    DEFAULT_WEBHOOK_URL
  );
};

/**
 * Core transport helper to post operations to Google Apps Script.
 * Uses Content-Type text/plain so the browser sends it without preflight CORS blocks.
 */
export async function sendToGoogleSheets(payload) {
  const apiUrl = getApiUrl();
  console.log('[sync_to_sheets] Initiating sync to Google Sheets:', {
    url: apiUrl,
    operations: payload?.operations?.map(op => ({ table: op.table, count: op.records?.length }))
  });

  if (!apiUrl) {
    console.warn('[sync_to_sheets] VITE_GOOGLE_SPREADSHEET_API is not configured. Skipping sync.');
    return { success: false, reason: 'missing_api_url' };
  }

  try {
    // Send as text/plain with JSON string to avoid Google Apps Script CORS preflight issues
    const response = await fetch(apiUrl, {
      method: 'POST',
      mode: 'no-cors', // Google Apps Script redirects require no-cors in browser
      headers: {
        'Content-Type': 'text/plain;charset=utf-8'
      },
      body: JSON.stringify(payload)
    });

    console.log('[sync_to_sheets] Request dispatched to Google Sheets (no-cors mode).');
    return { success: true };
  } catch (err) {
    console.error('[sync_to_sheets] Error sending payload to Google Sheets:', err);
    return { success: false, error: err };
  }
}

/**
 * Sanitize item objects before sending (e.g. avoid sending huge Base64 strings).
 */
function sanitizeRecord(record) {
  if (!record || typeof record !== 'object') return record;
  const copy = { ...record };
  // If thumbnail contains raw base64 data, do not send it to Google Sheets
  if (copy.thumbnail && typeof copy.thumbnail === 'string' && copy.thumbnail.startsWith('data:image')) {
    delete copy.thumbnail;
  }
  return copy;
}

/**
 * Exact sheet tab names in the Google Spreadsheet
 */
export const SHEET_NAMES = {
  quotation: 'quotation_rows',
  quotation_items: 'quotation_items',
  challan: 'challan_rows',
  challan_items: 'challan_items_rows',
  invoice: 'invoice_rows',
  invoice_items: 'invoice_items_rows',
  quotation_payment_progress: 'quotation_payment_progress_rows',
  payment_logs: 'payment_logs_rows'
};

/**
 * Sync Quotation and its Quotation Items to Google Sheets.
 * @param {Object} quotationData - The quotation record (matching 'quotation' table)
 * @param {Array<Object>} items - Array of quotation items (matching 'quotation_items' table)
 */
export async function syncQuotationToSheets(quotationData, items = []) {
  if (!quotationData) return;

  const sanitizedQuotation = sanitizeRecord(quotationData);
  const quotNo = quotationData.quotation_no || quotationData.quotationNo || '';
  const sanitizedItems = (Array.isArray(items) ? items : []).map(item => {
    const s = sanitizeRecord(item);
    if (s && !s.quotation_no && quotNo) {
      s.quotation_no = quotNo;
    }
    return s;
  });

  const payload = {
    action: 'batch_upsert',
    timestamp: new Date().toISOString(),
    operations: [
      {
        table: SHEET_NAMES.quotation,
        primaryKey: 'id',
        fallbackKey: 'quotation_no',
        records: [sanitizedQuotation]
      },
      {
        table: SHEET_NAMES.quotation_items,
        primaryKey: 'id',
        records: sanitizedItems
      }
    ]
  };

  return sendToGoogleSheets(payload);
}

/**
 * Sync Challan and its Challan Items to Google Sheets.
 * @param {Object} challanData - The challan record (matching 'challan' table)
 * @param {Array<Object>} items - Array of challan items (matching 'challan_items' table)
 */
export async function syncChallanToSheets(challanData, items = []) {
  if (!challanData) return;

  const sanitizedChallan = sanitizeRecord(challanData);
  const sanitizedItems = (Array.isArray(items) ? items : []).map(sanitizeRecord);

  const payload = {
    action: 'batch_upsert',
    timestamp: new Date().toISOString(),
    operations: [
      {
        table: SHEET_NAMES.challan,
        primaryKey: 'challan_no',
        fallbackKey: 'id',
        records: [sanitizedChallan]
      },
      {
        table: SHEET_NAMES.challan_items,
        primaryKey: 'id',
        fallbackKey: 'row_id',
        records: sanitizedItems
      }
    ]
  };

  return sendToGoogleSheets(payload);
}

/**
 * Sync Invoice and its Invoice Items to Google Sheets.
 * @param {Object} invoiceData - The invoice record (matching 'invoice' table)
 * @param {Array<Object>} items - Array of invoice items (matching 'invoice_items' table)
 */
export async function syncInvoiceToSheets(invoiceData, items = []) {
  if (!invoiceData) return;

  const sanitizedInvoice = sanitizeRecord(invoiceData);
  const sanitizedItems = (Array.isArray(items) ? items : []).map(sanitizeRecord);

  const payload = {
    action: 'batch_upsert',
    timestamp: new Date().toISOString(),
    operations: [
      {
        table: SHEET_NAMES.invoice,
        primaryKey: 'id',
        fallbackKey: 'invoice_no',
        records: [sanitizedInvoice]
      },
      {
        table: SHEET_NAMES.invoice_items,
        primaryKey: 'id',
        fallbackKey: 'row_id',
        records: sanitizedItems
      }
    ]
  };

  return sendToGoogleSheets(payload);
}

/**
 * Sync a Payment Log entry to Google Sheets.
 * @param {Object|Array<Object>} paymentLogData - The payment log record(s) (matching 'payment_logs' table)
 */
export async function syncPaymentLogsToSheets(paymentLogData) {
  if (!paymentLogData) return;
  const records = Array.isArray(paymentLogData) ? paymentLogData : [paymentLogData];

  const payload = {
    action: 'batch_upsert',
    timestamp: new Date().toISOString(),
    operations: [
      {
        table: SHEET_NAMES.payment_logs,
        primaryKey: 'id',
        records: records.map(sanitizeRecord)
      }
    ]
  };

  return sendToGoogleSheets(payload);
}

/**
 * Sync Quotation Payment Progress to Google Sheets.
 * @param {Object|Array<Object>} paymentProgressData - The payment progress record(s) (matching 'quotation_payment_progress' table)
 */
export async function syncPaymentProgressToSheets(paymentProgressData) {
  if (!paymentProgressData) return;
  const records = Array.isArray(paymentProgressData) ? paymentProgressData : [paymentProgressData];

  const payload = {
    action: 'batch_upsert',
    timestamp: new Date().toISOString(),
    operations: [
      {
        table: SHEET_NAMES.quotation_payment_progress,
        primaryKey: 'quotation_no',
        fallbackKey: 'id',
        records: records.map(sanitizeRecord)
      }
    ]
  };

  return sendToGoogleSheets(payload);
}

/**
 * Generic Sync Function to link any future table to Google Sheets seamlessly.
 * @param {string} tableName - Exact sheet tab name
 * @param {Object|Array<Object>} records - The data records to insert/update
 * @param {string} primaryKey - The unique key field (defaults to 'id')
 */
export async function syncGenericTableToSheets(tableName, records, primaryKey = 'id') {
  if (!tableName || !records) return;
  const list = Array.isArray(records) ? records : [records];

  const payload = {
    action: 'batch_upsert',
    timestamp: new Date().toISOString(),
    operations: [
      {
        table: tableName,
        primaryKey: primaryKey,
        records: list.map(sanitizeRecord)
      }
    ]
  };

  return sendToGoogleSheets(payload);
}
