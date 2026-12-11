import * as pdfjsLib from 'pdfjs-dist';
import pdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

if (typeof window !== 'undefined' && 'Worker' in window) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorker;
}

// Regex patterns for classification and noise filtering
const PRICE_REGEX = /(?:₹|Rs\.?|INR)?\s*([0-9]{1,3}(?:,[0-9]{2,3})+(?:\.[0-9]{1,2})?|[0-9]{3,7}(?:\.[0-9]{1,2})?)\s*(?:\/-)?/i;
const NOISE_REGEX = /^(?:page\s*\d+|\d+\s*of\s*\d+|roca\.in|kohler\.co\.in|toto\.com|price\s*list\s*\d*|www\..*|\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}|w\.\s*e\.\s*f\..*)$/i;
const SUMMARY_KEYWORD_REGEX = /\b(?:total|sub\s*total|grand\s*total|net\s*total|set\s*total)\b/i;

// Standard composite table header phrases recognized across supplier catalogs
const KNOWN_COMPOSITE_HEADERS = [
  'item code',
  'hsn code',
  'hsn / sac',
  'sr. no.',
  'sr no',
  'sl. no.',
  'sl no',
  'item name',
  'item description',
  'product name',
  'product code',
  'product description',
  'list price',
  'unit price',
  'net rate',
  'mrp list',
  'cat. no.',
  'part no.',
  'order no.'
];

/**
 * Extracts non-empty words with coordinates from a single PDF page.
 */
async function extractPageWords(page) {
  const textContent = await page.getTextContent();
  const items = textContent.items || [];
  if (items.length === 0) return [];

  const words = items
    .map(item => ({
      text: String(item.str || '').trim(),
      x0: item.transform[4],
      x1: item.transform[4] + (item.width || 0),
      y0: item.transform[5],
      y1: item.transform[5] + (item.height || 0),
      width: item.width || 0,
      height: item.height || 0
    }))
    .filter(w => w.text.length > 0);

  return words;
}

/**
 * Groups words into visual lines by vertical Y coordinate.
 */
function groupWordsIntoLines(words, yTolerance = 4.5) {
  if (!words || words.length === 0) return [];

  const sorted = [...words].sort((a, b) => b.y0 - a.y0 || a.x0 - b.x0);

  const lines = [];
  let curLine = [];
  let curY = null;

  for (const w of sorted) {
    if (curY === null || Math.abs(w.y0 - curY) <= yTolerance) {
      curLine.push(w);
      curY = w.y0;
    } else {
      if (curLine.length > 0) {
        curLine.sort((a, b) => a.x0 - b.x0);
        lines.push({
          y: curY,
          words: curLine,
          text: curLine.map(item => item.text).join(' ').trim()
        });
      }
      curLine = [w];
      curY = w.y0;
    }
  }

  if (curLine.length > 0) {
    curLine.sort((a, b) => a.x0 - b.x0);
    lines.push({
      y: curY,
      words: curLine,
      text: curLine.map(item => item.text).join(' ').trim()
    });
  }

  return lines;
}

/**
 * Scores and selects the best candidate table header row from a page.
 * Requires at least 2 distinct header keywords and scores lines based on column diversity & span.
 */
function findBestHeaderLine(lines) {
  let bestLine = null;
  let bestScore = 0;

  for (const line of lines) {
    if (line.words.length < 2) continue;
    if (NOISE_REGEX.test(line.text.trim())) continue;

    const matchedKeywords = new Set();
    for (const w of line.words) {
      const txt = w.text.toLowerCase();
      if (/^product$/i.test(txt)) matchedKeywords.add('product');
      if (/^description$/i.test(txt) || /^desc$/i.test(txt)) matchedKeywords.add('description');
      if (/^code$/i.test(txt) || /^item$/i.test(txt) || /^sku$/i.test(txt) || /^art$/i.test(txt) || /^cat$/i.test(txt)) matchedKeywords.add('code');
      if (/^mrp$/i.test(txt) || /^price$/i.test(txt) || /^rate$/i.test(txt)) matchedKeywords.add('price');
      if (/^hsn$/i.test(txt) || /^sac$/i.test(txt)) matchedKeywords.add('hsn');
      if (/^image$/i.test(txt) || /^photo$/i.test(txt)) matchedKeywords.add('image');
      if (/^series$/i.test(txt) || /^range$/i.test(txt)) matchedKeywords.add('series');
      if (/^sr\.?$/i.test(txt) || /^sl\.?$/i.test(txt) || /^no\.?$/i.test(txt) || /^#$/.test(txt)) matchedKeywords.add('srno');
    }

    let score = matchedKeywords.size;

    // Bonus for multi-column horizontal spread
    if (score >= 2 && line.words.length >= 2) {
      const span = line.words[line.words.length - 1].x1 - line.words[0].x0;
      if (span > 280) score += 2;
    }

    if (score > bestScore && score >= 2) {
      bestScore = score;
      bestLine = line;
    }
  }

  return bestLine;
}

/**
 * Tokenizes a candidate header line into distinct column titles.
 * Splits composite phrases (e.g. separates "ITEM CODE" and "HSN CODE").
 */
function tokenizeHeaderLine(headerLine) {
  const words = [...headerLine.words].sort((a, b) => a.x0 - b.x0);
  if (words.length === 0) return [];

  const tokens = [];
  let i = 0;

  while (i < words.length) {
    let matchedPhrase = null;
    let matchCount = 1;

    for (const len of [3, 2]) {
      if (i + len <= words.length) {
        const candidatePhrase = words.slice(i, i + len).map(w => w.text.toLowerCase()).join(' ');
        if (KNOWN_COMPOSITE_HEADERS.includes(candidatePhrase)) {
          matchedPhrase = words.slice(i, i + len).map(w => w.text).join(' ');
          matchCount = len;
          break;
        }
      }
    }

    if (matchedPhrase) {
      const slice = words.slice(i, i + matchCount);
      tokens.push({
        name: matchedPhrase,
        x0: slice[0].x0,
        x1: slice[slice.length - 1].x1
      });
      i += matchCount;
      continue;
    }

    tokens.push({
      name: words[i].text,
      x0: words[i].x0,
      x1: words[i].x1
    });
    i++;
  }

  return tokens;
}

/**
 * Camelot-Stream Whitespace Gutter Projection:
 * Projects data rows onto a 1D horizontal histogram to find continuous vertical whitespace gutters.
 */
function computeWhitespaceGutters(dataWords, minGutterWidth = 8) {
  if (!dataWords || dataWords.length === 0) return [];

  let minX = Infinity;
  let maxX = -Infinity;

  for (const w of dataWords) {
    if (w.x0 < minX) minX = w.x0;
    if (w.x1 > maxX) maxX = w.x1;
  }

  if (!isFinite(minX) || !isFinite(maxX) || maxX <= minX) return [];

  const startInt = Math.floor(minX);
  const endInt = Math.ceil(maxX);
  const span = endInt - startInt + 1;
  const occupied = new Uint8Array(span);

  for (const w of dataWords) {
    const xStart = Math.max(0, Math.floor(w.x0) - startInt);
    const xEnd = Math.min(span - 1, Math.ceil(w.x1) - startInt);
    for (let x = xStart; x <= xEnd; x++) {
      occupied[x] = 1;
    }
  }

  const gutters = [];
  let inGutter = false;
  let gutterStart = 0;

  for (let x = 0; x < span; x++) {
    if (occupied[x] === 0) {
      if (!inGutter) {
        inGutter = true;
        gutterStart = x;
      }
    } else {
      if (inGutter) {
        inGutter = false;
        const width = x - gutterStart;
        if (width >= minGutterWidth) {
          gutters.push({
            x0: startInt + gutterStart,
            x1: startInt + x,
            midX: startInt + gutterStart + (width / 2),
            width
          });
        }
      }
    }
  }

  return gutters;
}

/**
 * Combines header tokens and data gutters to build robust column boundaries [xMin, xMax].
 */
function buildColumnLayout(headerLine, dataWords) {
  const headerTokens = tokenizeHeaderLine(headerLine);
  if (headerTokens.length < 2) return null;

  const dataGutters = computeWhitespaceGutters(dataWords, 8);

  const columns = [];

  for (let idx = 0; idx < headerTokens.length; idx++) {
    const curToken = headerTokens[idx];
    const prevToken = idx > 0 ? headerTokens[idx - 1] : null;
    const nextToken = idx < headerTokens.length - 1 ? headerTokens[idx + 1] : null;

    let xMin = 0;
    if (prevToken) {
      const targetMid = (prevToken.x1 + curToken.x0) / 2;
      const candidateGutters = dataGutters.filter(g => g.midX > (prevToken.x0 + prevToken.x1) / 2 && g.midX < (curToken.x0 + curToken.x1) / 2);
      if (candidateGutters.length > 0) {
        candidateGutters.sort((a, b) => Math.abs(a.midX - targetMid) - Math.abs(b.midX - targetMid));
        xMin = candidateGutters[0].midX;
      } else {
        xMin = targetMid;
      }
    }

    let xMax = 99999;
    if (nextToken) {
      const targetMid = (curToken.x1 + nextToken.x0) / 2;
      const candidateGutters = dataGutters.filter(g => g.midX > (curToken.x0 + curToken.x1) / 2 && g.midX < (nextToken.x0 + nextToken.x1) / 2);
      if (candidateGutters.length > 0) {
        candidateGutters.sort((a, b) => Math.abs(a.midX - targetMid) - Math.abs(b.midX - targetMid));
        xMax = candidateGutters[0].midX;
      } else {
        xMax = targetMid;
      }
    }

    columns.push({
      name: curToken.name,
      x0: curToken.x0,
      x1: curToken.x1,
      xMin,
      xMax
    });
  }

  return {
    headers: columns.map(c => c.name),
    columns,
    headerY: headerLine.y
  };
}

/**
 * Fallback column layout if no explicit header row is found in the document.
 */
function createFallbackLayoutFromGutters(dataWords) {
  const gutters = computeWhitespaceGutters(dataWords, 12);
  if (gutters.length === 0) {
    return {
      headers: ['Description', 'Code', 'MRP'],
      columns: [
        { name: 'Description', xMin: 0, xMax: 480 },
        { name: 'Code', xMin: 480, xMax: 700 },
        { name: 'MRP', xMin: 700, xMax: 99999 }
      ],
      headerY: 99999
    };
  }

  const dividers = [0, ...gutters.map(g => g.midX), 99999];
  const columns = [];

  for (let i = 0; i < dividers.length - 1; i++) {
    columns.push({
      name: `Column ${i + 1}`,
      xMin: dividers[i],
      xMax: dividers[i + 1]
    });
  }

  return {
    headers: columns.map(c => c.name),
    columns,
    headerY: 99999
  };
}

/**
 * Helper: checks whether a column is a single-value numeric or code column.
 */
function isSingleValueColumn(colName) {
  return /mrp|price|rate|amount|item\s*code|^code$|sku|hsn|part\s*no|cat\s*no|sr\.?\s*no|sl\.?\s*no|^#$/i.test(colName);
}

/**
 * Extracts product rows from a single page using spatial column-banding,
 * strict baseline matching, and explicit Total/Summary row boundaries.
 */
function extractRowsFromPage(words, layout, pageNum) {
  if (!words || words.length === 0 || !layout || !layout.columns) return [];

  const { columns, headerY } = layout;

  // Filter out noise and tokens at or above header line
  const pageWords = words.filter(w => {
    if (w.y0 >= headerY - 5) return false;
    if (w.y0 < 35) return false;
    if (NOISE_REGEX.test(w.text)) return false;
    return true;
  });

  if (pageWords.length === 0) return [];

  // Group words into lines to identify Summary / Total lines
  const visualLines = groupWordsIntoLines(pageWords, 5);

  // Identify anchor column: prioritize 'Item Code', 'Code', 'SR. NO.', or 'MRP'
  let anchorCol = columns.find(c => /item\s*code|^code$|sku|part\s*no|cat\s*no/i.test(c.name));
  if (!anchorCol) {
    anchorCol = columns.find(c => /sr\.?\s*no|sl\.?\s*no|^#$/i.test(c.name));
  }
  if (!anchorCol) {
    anchorCol = columns.find(c => /mrp|price|rate/i.test(c.name));
  }
  if (!anchorCol) {
    anchorCol = columns[columns.length - 1];
  }

  // Detect summary/total lines: lines that contain summary keywords and have NO token in anchor column
  const summaryYPositions = [];
  for (const line of visualLines) {
    if (SUMMARY_KEYWORD_REGEX.test(line.text)) {
      const hasCodeAnchor = line.words.some(w => {
        const midX = (w.x0 + w.x1) / 2;
        return midX >= anchorCol.xMin && midX < anchorCol.xMax;
      });
      // If line says "Total" and has no item code, it is a summary line
      if (!hasCodeAnchor) {
        summaryYPositions.push(line.y);
      }
    }
  }

  // Find all anchor tokens in the anchor column using midX (excluding any that fall on summary lines)
  const anchorWords = pageWords
    .filter(w => {
      const midX = (w.x0 + w.x1) / 2;
      if (midX < anchorCol.xMin || midX >= anchorCol.xMax) return false;
      if (summaryYPositions.some(sy => Math.abs(w.y0 - sy) <= 6)) return false;
      return true;
    })
    .sort((a, b) => b.y0 - a.y0);

  // Fallback 1: if primary anchor column has no tokens on this page, check MRP
  let effectiveAnchors = anchorWords;
  if (effectiveAnchors.length === 0) {
    const priceCol = columns.find(c => /mrp|price|rate/i.test(c.name));
    if (priceCol) {
      effectiveAnchors = pageWords
        .filter(w => {
          const midX = (w.x0 + w.x1) / 2;
          if (midX < priceCol.xMin || midX >= priceCol.xMax) return false;
          if (!PRICE_REGEX.test(w.text)) return false;
          if (summaryYPositions.some(sy => Math.abs(w.y0 - sy) <= 6)) return false;
          return true;
        })
        .sort((a, b) => b.y0 - a.y0);
    }
  }

  // Fallback 2: if still no anchors found, check for any valid SKU or formatted price tokens
  if (effectiveAnchors.length === 0) {
    effectiveAnchors = pageWords
      .filter(w => {
        if (summaryYPositions.some(sy => Math.abs(w.y0 - sy) <= 6)) return false;
        return PRICE_REGEX.test(w.text) || /^[A-Z0-9#\-\.]{4,22}$/i.test(w.text);
      })
      .sort((a, b) => b.y0 - a.y0);
  }

  // Group anchor tokens into visual row levels (Y tolerance <= 10pt)
  const rowAnchors = [];
  for (const aw of effectiveAnchors) {
    if (rowAnchors.length === 0 || Math.abs(aw.y0 - rowAnchors[rowAnchors.length - 1].y) > 10) {
      rowAnchors.push({ y: aw.y0 });
    }
  }

  if (rowAnchors.length === 0) {
    return [];
  }

  // Calculate vertical bands for each product row, strictly respecting summary line boundaries
  const rowBands = rowAnchors.map((anchor, idx) => {
    const prevAnchor = idx > 0 ? rowAnchors[idx - 1] : null;
    const nextAnchor = idx < rowAnchors.length - 1 ? rowAnchors[idx + 1] : null;

    let topY = prevAnchor ? (prevAnchor.y + anchor.y) / 2 : anchor.y + 40;
    let bottomY = nextAnchor ? (anchor.y + nextAnchor.y) / 2 : Math.max(30, anchor.y - 70);

    // If there is a summary line between prevAnchor and current anchor, topY must stop below it
    const summaryAbove = summaryYPositions.filter(sy => sy > anchor.y && (!prevAnchor || sy < prevAnchor.y));
    if (summaryAbove.length > 0) {
      const lowestAbove = Math.min(...summaryAbove);
      topY = Math.min(topY, lowestAbove - 3);
    }

    // If there is a summary line between current anchor and nextAnchor, bottomY must stop above it
    const summaryBelow = summaryYPositions.filter(sy => sy < anchor.y && (!nextAnchor || sy > nextAnchor.y));
    if (summaryBelow.length > 0) {
      const highestBelow = Math.max(...summaryBelow);
      bottomY = Math.max(bottomY, highestBelow + 3);
    }

    return {
      topY,
      bottomY,
      anchorY: anchor.y
    };
  });

  // Assign words into row bands and spatial columns
  const rows = [];

  for (let rIdx = 0; rIdx < rowBands.length; rIdx++) {
    const band = rowBands[rIdx];

    const bandWords = pageWords.filter(w => {
      if (w.y0 <= band.bottomY || w.y0 > band.topY) return false;
      if (summaryYPositions.some(sy => Math.abs(w.y0 - sy) <= 6)) return false;
      return true;
    });

    if (bandWords.length === 0) continue;

    const rowData = {};

    for (const col of columns) {
      rowData[col.name] = '';
    }

    for (const col of columns) {
      const colWords = bandWords
        .filter(w => {
          const midX = (w.x0 + w.x1) / 2;
          return midX >= col.xMin && midX < col.xMax;
        })
        .sort((a, b) => b.y0 - a.y0 || a.x0 - b.x0);

      if (colWords.length === 0) continue;

      if (isSingleValueColumn(col.name)) {
        // Single-value column (e.g. MRP, Price, Item Code, HSN Code):
        // Match token closest to the anchor baseline
        let closestWord = colWords[0];
        let minDiff = Math.abs(closestWord.y0 - band.anchorY);

        for (let i = 1; i < colWords.length; i++) {
          const diff = Math.abs(colWords[i].y0 - band.anchorY);
          if (diff < minDiff) {
            minDiff = diff;
            closestWord = colWords[i];
          }
        }

        const baselineWords = colWords
          .filter(w => Math.abs(w.y0 - closestWord.y0) <= 5)
          .sort((a, b) => a.x0 - b.x0);

        rowData[col.name] = baselineWords.map(w => w.text).join(' ').trim();
      } else {
        // Multi-line text column (e.g. Description, Series, Product):
        rowData[col.name] = colWords.map(w => w.text).join(' ').replace(/\s+/g, ' ').trim();
      }
    }

    // Ensure row has non-empty values
    const hasValues = Object.values(rowData).some(v => v.length > 0);
    if (hasValues) {
      rows.push({
        page: pageNum,
        raw_line: rows.length + 1,
        row_data: rowData
      });
    }
  }

  return rows;
}

/**
 * Main Pure-JavaScript Non-Tabular / Catalog Parser.
 * Runs 100% locally in the browser with ZERO external APIs or Python microservices.
 * Implements the Camelot-Stream Whitespace Gutter Projection algorithm.
 * 
 * @param {File} file - PDF file to parse
 * @param {Object} options - { fromPage, toPage }
 * @param {Function} onProgress - Progress callback ({ current, total, pageNum, status })
 */
export async function parseNonTabularPdfLocally(file, options = {}, onProgress = () => {}) {
  const arrayBuffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer });
  const pdfDoc = await loadingTask.promise;
  const numPages = pdfDoc.numPages;

  let startPage = 1;
  let endPage = numPages;

  if (options.fromPage && !isNaN(parseInt(options.fromPage, 10))) {
    startPage = Math.max(1, Math.min(numPages, parseInt(options.fromPage, 10)));
  }
  if (options.toPage && !isNaN(parseInt(options.toPage, 10))) {
    endPage = Math.max(startPage, Math.min(numPages, parseInt(options.toPage, 10)));
  }

  const totalPagesToParse = endPage - startPage + 1;

  // Step 1: Scan pages in range to find the master layout using Camelot-Stream whitespace gutters
  let masterLayout = null;
  const pageWordsMap = new Map();

  for (let pageNum = startPage; pageNum <= endPage; pageNum++) {
    const page = await pdfDoc.getPage(pageNum);
    const words = await extractPageWords(page);
    pageWordsMap.set(pageNum, words);

    if (!masterLayout) {
      const lines = groupWordsIntoLines(words);
      const bestHeaderLine = findBestHeaderLine(lines);
      if (bestHeaderLine) {
        const dataWords = words.filter(w => w.y0 < bestHeaderLine.y - 5 && w.y0 > 35);
        const layout = buildColumnLayout(bestHeaderLine, dataWords);
        if (layout && layout.columns.length >= 2) {
          masterLayout = layout;
        }
      }
    }
  }

  // Fallback if no explicit header line exists across the selected pages
  if (!masterLayout) {
    const allWordsInRange = [];
    for (let p = startPage; p <= endPage; p++) {
      allWordsInRange.push(...(pageWordsMap.get(p) || []));
    }
    masterLayout = createFallbackLayoutFromGutters(allWordsInRange);
  }

  const detectedHeaders = masterLayout ? masterLayout.headers : ['Description', 'Code', 'MRP'];

  // Step 2: Extract rows from each page in range using the derived column intervals
  const allRows = [];
  const rowsPerPage = {};
  const zeroRowPages = [];
  let parsedCount = 0;

  for (let pageNum = startPage; pageNum <= endPage; pageNum++) {
    parsedCount++;
    if (onProgress) {
      onProgress({
        current: parsedCount,
        total: totalPagesToParse,
        pageNum,
        status: `Extracting page ${pageNum} of ${numPages} (${detectedHeaders.join(' | ')})...`
      });
    }

    const words = pageWordsMap.get(pageNum) || [];
    const pageRows = extractRowsFromPage(words, masterLayout, pageNum);

    rowsPerPage[pageNum] = pageRows.length;
    if (pageRows.length === 0) {
      zeroRowPages.push(pageNum);
    } else {
      for (const r of pageRows) {
        r.raw_line = allRows.length + 1;
        allRows.push(r);
      }
    }
  }

  return {
    headers: detectedHeaders,
    rows: allRows,
    totalRows: allRows.length,
    report: {
      startPage,
      endPage,
      totalPagesParsed: totalPagesToParse,
      rowsPerPage,
      zeroRowPages,
      totalExtracted: allRows.length
    }
  };
}
