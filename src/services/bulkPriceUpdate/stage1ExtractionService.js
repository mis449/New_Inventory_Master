import Papa from 'papaparse';
import * as XLSX from 'xlsx';
import * as pdfjsLib from 'pdfjs-dist';

// Configure pdfjs worker if available
if (typeof window !== 'undefined' && pdfjsLib.GlobalWorkerOptions) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjsLib.version || '4.10.38'}/pdf.worker.min.mjs`;
}

/**
 * Strips currency symbols (₹, Rs., INR), commas, spaces.
 * Handles both Indian numbering (17,37,200) and International numbering (1,024,690).
 * Returns null if negative or non-numeric.
 */
export function cleanPrice(val) {
  if (val === null || val === undefined) return null;
  let str = String(val).trim();
  if (!str) return null;

  // Strip currency symbols, commas, spaces, currency codes
  str = str.replace(/[₹$€£\s,]|rs\.?|inr/gi, '');

  // Reject negative
  if (str.startsWith('-')) return null;

  const num = parseFloat(str);
  if (isNaN(num) || num < 0) return null;

  // Keep precision to 2 decimal places
  return Math.round(num * 100) / 100;
}

/**
 * Trims and collapses multiple spaces into single space, preserving casing & leading zeros.
 */
export function cleanItemCode(val) {
  if (val === null || val === undefined) return '';
  return String(val).trim().replace(/\s+/g, ' ');
}

/**
 * Checks if a row is likely a non-item row (e.g. Total, Grand Total, Page footer, empty).
 */
export function isLikelyNonItemRow(rowData, codeCol, nameCol, priceCol) {
  const code = String(rowData[codeCol] || '').trim().toLowerCase();
  const name = String(rowData[nameCol] || '').trim().toLowerCase();
  const price = rowData[priceCol];

  // Empty code and empty name
  if (!code && !name) return true;

  const blacklistPatterns = [
    /^total$/i,
    /^sub\s*total$/i,
    /^grand\s*total$/i,
    /^net\s*total$/i,
    /^page\s*\d+/i,
    /^terms\s*&?\s*conditions/i,
    /^e\s*&\s*o\s*e/i,
    /^signature/i,
    /^authorized\s*signatory/i,
    /^amount\s*in\s*words/i
  ];

  for (const pat of blacklistPatterns) {
    if (pat.test(code) || pat.test(name)) return true;
  }

  // Row with no code and invalid price
  if (!code && cleanPrice(price) === null) return true;

  return false;
}

/**
 * Reads a CSV or Excel file as raw text rows preserving leading zeros.
 */
export async function parseCsvOrExcel(file, selectedSheet = null) {
  const extension = file.name.split('.').pop().toLowerCase();

  if (extension === 'csv' || extension === 'tsv') {
    return new Promise((resolve, reject) => {
      Papa.parse(file, {
        header: false,
        skipEmptyLines: false,
        dynamicTyping: false, // Ensures all cells are read strictly as strings
        complete: (results) => {
          resolve({
            sheets: ['Default'],
            selectedSheet: 'Default',
            rawRows: results.data || [],
            totalRows: (results.data || []).length
          });
        },
        error: (err) => reject(err)
      });
    });
  }

  if (extension === 'xlsx' || extension === 'xls') {
    const arrayBuffer = await file.arrayBuffer();
    const workbook = XLSX.read(arrayBuffer, {
      type: 'array',
      raw: false, // Reads formatted string values, preserving leading zeros
      cellText: true
    });

    const sheetNames = workbook.SheetNames || [];
    if (sheetNames.length === 0) {
      throw new Error('Excel workbook contains no sheets.');
    }

    const sheetToUse = selectedSheet && sheetNames.includes(selectedSheet) ? selectedSheet : sheetNames[0];
    const worksheet = workbook.Sheets[sheetToUse];

    // Convert sheet to array of rows (header: 1 returns 2D array [ [cell1, cell2], ... ])
    const rawRows = XLSX.utils.sheet_to_json(worksheet, {
      header: 1,
      defval: '',
      raw: false
    });

    return {
      sheets: sheetNames,
      selectedSheet: sheetToUse,
      rawRows,
      totalRows: rawRows.length
    };
  }

  throw new Error(`Unsupported file type: .${extension}. Please upload CSV, Excel, or PDF.`);
}

/**
 * Transforms raw 2D array of rows into normalized table rows based on selected header row.
 */
export function normalizeTableFromRows(rawRows, headerRowIndex = 0) {
  if (!rawRows || rawRows.length === 0) return { headers: [], rows: [] };

  const rawHeaders = rawRows[headerRowIndex] || [];
  const headers = rawHeaders.map((col, idx) => {
    const text = String(col || '').trim();
    return text || `Column ${idx + 1}`;
  });

  const rows = [];
  for (let i = headerRowIndex + 1; i < rawRows.length; i++) {
    const rawRow = rawRows[i];
    if (!rawRow || rawRow.every(c => String(c || '').trim() === '')) {
      continue; // Skip entirely empty rows
    }

    const rowData = {};
    headers.forEach((hdr, colIdx) => {
      rowData[hdr] = rawRow[colIdx] !== undefined ? String(rawRow[colIdx]).trim() : '';
    });

    rows.push({
      page: 1,
      raw_line: i + 1,
      row_data: rowData
    });
  }

  return { headers, rows };
}

/**
 * Parses a PDF file using intelligent Table-Aware Row-Banding Extraction.
 * Handles multi-line/wrapped descriptions within the same table row,
 * correctly binds multi-line text into a single item row, and eliminates phantom splits.
 */
export async function parsePdfFile(file, onProgress = () => {}) {
  const arrayBuffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer });
  const pdfDoc = await loadingTask.promise;
  const numPages = pdfDoc.numPages;

  const allPageRows = [];
  let detectedHeaders = [];
  let primaryColumnLayout = null; // [{ name, x, x_min, x_max }]
  let scannedPagesCount = 0;

  for (let pageNum = 1; pageNum <= numPages; pageNum++) {
    if (onProgress) {
      onProgress({ current: pageNum, total: numPages });
    }

    const page = await pdfDoc.getPage(pageNum);
    const textContent = await page.getTextContent();
    const items = textContent.items || [];

    // Filter non-empty words with position
    const words = items
      .map(item => ({
        text: String(item.str || '').trim(),
        x: item.transform[4],
        y: item.transform[5],
        width: item.width || 0,
        height: item.height || 0
      }))
      .filter(w => w.text.length > 0);

    // If page has < 20 words, it is likely a scanned/image page
    if (words.length < 20) {
      scannedPagesCount++;
      continue;
    }

    // Step 1: Detect primary column layout on the first suitable page
    if (!primaryColumnLayout) {
      // Group words into candidate lines with 4px tolerance
      words.sort((a, b) => b.y - a.y || a.x - b.x);
      const tempLines = [];
      let curLine = [];
      let curY = null;

      for (const w of words) {
        if (curY === null || Math.abs(w.y - curY) <= 4) {
          curLine.push(w);
          curY = w.y;
        } else {
          if (curLine.length > 0) tempLines.push(curLine);
          curLine = [w];
          curY = w.y;
        }
      }
      if (curLine.length > 0) tempLines.push(curLine);

      // Find candidate header line (line with at least 4 spaced items across width)
      let headerIdx = tempLines.findIndex(l => l.length >= 4);
      if (headerIdx === -1 && tempLines.length > 0) headerIdx = 0;

      if (headerIdx !== -1) {
        const headerWords = tempLines[headerIdx].sort((a, b) => a.x - b.x);
        // Build column layout with boundaries
        primaryColumnLayout = headerWords.map((item, idx) => ({
          name: item.text || `Column ${idx + 1}`,
          x: item.x
        }));

        // Calculate boundary intervals between columns
        for (let i = 0; i < primaryColumnLayout.length; i++) {
          const prevX = i > 0 ? primaryColumnLayout[i - 1].x : 0;
          const curX = primaryColumnLayout[i].x;
          const nextX = i < primaryColumnLayout.length - 1 ? primaryColumnLayout[i + 1].x : 99999;
          primaryColumnLayout[i].minX = (prevX + curX) / 2;
          primaryColumnLayout[i].maxX = (curX + nextX) / 2;
        }

        detectedHeaders = primaryColumnLayout.map(c => c.name);
      }
    }

    if (!primaryColumnLayout || primaryColumnLayout.length === 0) {
      continue;
    }

    // Helper: Map an x coordinate to a column name
    const getColumnName = (x) => {
      for (const col of primaryColumnLayout) {
        if (x >= col.minX && x < col.maxX) return col.name;
      }
      // If outside boundaries, find nearest by x distance
      let nearest = primaryColumnLayout[0];
      let minDist = Infinity;
      for (const col of primaryColumnLayout) {
        const d = Math.abs(x - col.x);
        if (d < minDist) {
          minDist = d;
          nearest = col;
        }
      }
      return nearest.name;
    };

    // Step 2: Separate Header, Footer, and Table Body words
    // Identify row anchors in Column 0 (SKU/Code column) or Column (Code + Price)
    const col0 = primaryColumnLayout[0];
    const lastCol = primaryColumnLayout[primaryColumnLayout.length - 1];

    // Find words that belong to Column 0 (candidate item codes)
    const codeColWords = words.filter(w => {
      const colName = getColumnName(w.x);
      return colName === col0.name;
    });

    // Exclude header words from anchors
    const nonHeaderCodeWords = codeColWords.filter(w => {
      const t = w.text.toLowerCase();
      return t !== col0.name.toLowerCase() && !t.includes('sku') && !t.includes('code');
    });

    // Cluster code words that are on the same Y (within 6px) into distinct row anchors
    nonHeaderCodeWords.sort((a, b) => b.y - a.y);
    const rowAnchors = [];
    for (const w of nonHeaderCodeWords) {
      const lastAnchor = rowAnchors[rowAnchors.length - 1];
      if (!lastAnchor || Math.abs(w.y - lastAnchor.y) > 8) {
        rowAnchors.push({ y: w.y, code: w.text, x: w.x });
      } else {
        // Same code split across horizontal words (e.g. prefix + code)
        lastAnchor.code += ` ${w.text}`;
      }
    }

    // Step 3: If we found row anchors on this page, use ROW BANDING!
    if (rowAnchors.length > 0) {
      // Define vertical bands for each row anchor
      const rowBands = [];
      for (let i = 0; i < rowAnchors.length; i++) {
        const curY = rowAnchors[i].y;
        const prevY = i > 0 ? rowAnchors[i - 1].y : curY + 24;
        const nextY = i < rowAnchors.length - 1 ? rowAnchors[i + 1].y : curY - 24;

        // Band spans halfway up to previous row and halfway down to next row
        const topY = (prevY + curY) / 2;
        const bottomY = (curY + nextY) / 2;

        rowBands.push({
          anchor: rowAnchors[i],
          topY,
          bottomY,
          cells: {}
        });
      }

      // Initialize empty cells for each band
      for (const band of rowBands) {
        detectedHeaders.forEach(h => { band.cells[h] = []; });
      }

      // Assign EVERY body word on the page into its corresponding row band and column!
      for (const w of words) {
        // Skip words in the top page header band
        if (w.y > rowBands[0].topY) continue;
        // Skip words in the bottom page footer band
        if (w.y < rowBands[rowBands.length - 1].bottomY) continue;

        // Find which row band this word falls into
        for (const band of rowBands) {
          if (w.y <= band.topY && w.y > band.bottomY) {
            const colName = getColumnName(w.x);
            band.cells[colName].push(w);
            break;
          }
        }
      }

      // Build consolidated table rows for this page
      for (let rIdx = 0; rIdx < rowBands.length; rIdx++) {
        const band = rowBands[rIdx];
        const rowData = {};

        detectedHeaders.forEach(h => {
          const cellWords = band.cells[h] || [];
          // Sort words within the cell: top-to-bottom, left-to-right
          cellWords.sort((a, b) => {
            const yDiff = b.y - a.y;
            if (Math.abs(yDiff) > 3) return yDiff;
            return a.x - b.x;
          });
          rowData[h] = cellWords.map(cw => cw.text).join(' ').trim();
        });

        // Ensure the anchor code is firmly placed in Column 0
        if (!rowData[col0.name] && band.anchor.code) {
          rowData[col0.name] = band.anchor.code;
        }

        allPageRows.push({
          page: pageNum,
          raw_line: rIdx + 1,
          row_data: rowData
        });
      }
    } else {
      // Fallback: If no clear anchors found on this page, group lines by Y with 8px tolerance
      words.sort((a, b) => b.y - a.y || a.x - b.x);
      const lines = [];
      let currentLine = [];
      let currentY = null;

      for (const w of words) {
        if (currentY === null || Math.abs(w.y - currentY) <= 8) {
          currentLine.push(w);
          currentY = w.y;
        } else {
          if (currentLine.length > 0) {
            currentLine.sort((a, b) => a.x - b.x);
            lines.push(currentLine);
          }
          currentLine = [w];
          currentY = w.y;
        }
      }
      if (currentLine.length > 0) {
        currentLine.sort((a, b) => a.x - b.x);
        lines.push(currentLine);
      }

      for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
        const lineWords = lines[lineIdx];
        const rowData = {};
        detectedHeaders.forEach(h => { rowData[h] = ''; });

        for (const word of lineWords) {
          const colName = getColumnName(word.x);
          rowData[colName] = rowData[colName] ? `${rowData[colName]} ${word.text}` : word.text;
        }

        if (Object.values(rowData).some(v => v.trim().length > 0)) {
          allPageRows.push({
            page: pageNum,
            raw_line: lineIdx + 1,
            row_data: rowData
          });
        }
      }
    }
  }

  return {
    headers: detectedHeaders.length > 0 ? detectedHeaders : ['Column 1', 'Column 2', 'Column 3'],
    rows: allPageRows,
    scannedPagesCount,
    totalPages: numPages
  };
}
