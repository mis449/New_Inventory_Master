import * as pdfjsLib from 'pdfjs-dist';
import pdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

if (typeof window !== 'undefined' && 'Worker' in window) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorker;
}

/**
 * Extracts line-ordered text from a single PDF page using PDF.js
 */
export async function extractPageText(page) {
  const textContent = await page.getTextContent();
  const items = textContent.items || [];

  const words = items
    .map(item => ({
      text: String(item.str || '').trim(),
      x: item.transform[4],
      y: item.transform[5],
      width: item.width || 0,
      height: item.height || 0
    }))
    .filter(w => w.text.length > 0);

  if (words.length === 0) return '';

  // Sort by Y (top to bottom), then by X (left to right)
  words.sort((a, b) => b.y - a.y || a.x - b.x);

  // Group into lines within 5px tolerance
  const lines = [];
  let curLine = [];
  let curY = null;

  for (const w of words) {
    if (curY === null || Math.abs(w.y - curY) <= 5) {
      curLine.push(w);
      curY = w.y;
    } else {
      if (curLine.length > 0) {
        curLine.sort((a, b) => a.x - b.x);
        lines.push(curLine.map(item => item.text).join('   '));
      }
      curLine = [w];
      curY = w.y;
    }
  }

  if (curLine.length > 0) {
    curLine.sort((a, b) => a.x - b.x);
    lines.push(curLine.map(item => item.text).join('   '));
  }

  return lines.join('\n');
}

/**
 * Calls Groq API to extract individual products from page text.
 */
async function callGroqExtractPage(apiKey, pageText, pageNum, model = 'openai/gpt-oss-120b') {
  // Pre-filter: if text is very short or clearly has no numbers/prices, skip immediately
  if (!pageText || pageText.trim().length < 40 || !/\d/.test(pageText)) {
    return [];
  }

  const prompt = `You are an expert catalog and price list extractor.
Analyze the following text extracted from Page ${pageNum} of a supplier catalog (e.g. TOTO, Kohler, etc.).

Extract all individual product items into a JSON array of objects.

Rules:
1. "item_code": The exact product SKU / catalog / item code (e.g. "CS902VM#NW1", "T53P100", "CW927PZT#NW1", "WH175AAT").
2. "item_name": The product description. If there is a parent series (e.g. "NEOREST NX I", "NEOREST WX I"), prefix it to make the description complete (e.g. "NEOREST NX I Water Closet (Silver)").
3. "brand": Brand name (e.g. "TOTO").
4. "price": Clean numerical price without commas, currency symbols, or decimals if zero (e.g. 1737200, 3900).
5. DO NOT extract "Total" package summary lines. Ignore rows where item code is "Total" or missing.
6. If the page is a Table of Contents, guideline, disclaimer, warranty, brochure photo, or contains NO product prices, return strictly an empty array: []

Return strictly a valid JSON array. Do not include markdown codeblocks, backticks, or explanatory text.

Page Text:
${pageText}`;

  const sendRequest = async (targetModel) => {
    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model: targetModel,
        messages: [{ role: 'user', content: prompt }],
        temperature: 0
      })
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Groq HTTP ${res.status}: ${errText}`);
    }

    const data = await res.json();
    let content = data.choices?.[0]?.message?.content || '[]';

    // Strip markdown code fences if model returned them
    content = content.trim();
    if (content.startsWith('```')) {
      content = content.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
    }

    try {
      const parsed = JSON.parse(content);
      if (Array.isArray(parsed)) {
        return parsed.filter(item => item && item.item_code && item.price !== undefined && item.price !== null);
      }
      return [];
    } catch (parseErr) {
      console.warn(`Failed to parse Groq response on page ${pageNum}:`, content);
      return [];
    }
  };

  try {
    return await sendRequest(model);
  } catch (err) {
    console.warn(`Groq extraction failed with ${model} on page ${pageNum}, attempting fallback:`, err.message);
    // If primary failed (e.g. rate limit or model busy), try fast fallback model
    if (model !== 'openai/gpt-oss-20b') {
      try {
        await new Promise(r => setTimeout(r, 800));
        return await sendRequest('openai/gpt-oss-20b');
      } catch (fallbackErr) {
        console.error(`Fallback model also failed on page ${pageNum}:`, fallbackErr);
        return [];
      }
    }
    return [];
  }
}

/**
 * Parses a PDF file using PDF.js text extraction + Groq LLM parsing in concurrent batches.
 */
export async function parsePdfWithGroq(file, onProgress = () => {}) {
  const apiKey = (typeof import.meta !== 'undefined' && import.meta.env?.VITE_GROQ_API_KEY) ||
                 (typeof process !== 'undefined' && process.env?.VITE_GROQ_API_KEY) ||
                 '';

  if (!apiKey || apiKey.trim() === '') {
    throw new Error('Groq API Key is missing. Please add VITE_GROQ_API_KEY to your .env file.');
  }

  const arrayBuffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer });
  const pdfDoc = await loadingTask.promise;
  const numPages = pdfDoc.numPages;

  const allItems = [];
  const batchSize = 2; // Process 2 pages concurrently to balance speed with Groq free-tier rate limits

  for (let pageNum = 1; pageNum <= numPages; pageNum += batchSize) {
    const batchPromises = [];

    for (let b = 0; b < batchSize && pageNum + b <= numPages; b++) {
      const p = pageNum + b;
      batchPromises.push((async () => {
        try {
          const page = await pdfDoc.getPage(p);
          const pageText = await extractPageText(page);

          if (onProgress) {
            onProgress({
              current: p,
              total: numPages,
              status: `AI parsing page ${p} of ${numPages}...`,
              extractedCount: allItems.length
            });
          }

          const extracted = await callGroqExtractPage(apiKey, pageText, p);
          return extracted;
        } catch (pageErr) {
          console.error(`Error processing page ${p}:`, pageErr);
          return [];
        }
      })());
    }

    const batchResults = await Promise.all(batchPromises);
    for (const res of batchResults) {
      if (Array.isArray(res) && res.length > 0) {
        allItems.push(...res);
      }
    }

    if (onProgress) {
      onProgress({
        current: Math.min(pageNum + batchSize - 1, numPages),
        total: numPages,
        status: `Extracted ${allItems.length} items so far...`,
        extractedCount: allItems.length
      });
    }

    // Small pacing delay to ensure we comfortably stay within Groq RPM limits
    if (pageNum + batchSize <= numPages) {
      await new Promise(r => setTimeout(r, 350));
    }
  }

  // Deduplicate and structure into standard normalizedRows
  const standardHeaders = ['Item Code', 'Description', 'Brand', 'Price'];
  const normalizedRows = allItems.map((item, idx) => ({
    raw_line: idx + 1,
    row_data: {
      'Item Code': String(item.item_code || '').trim(),
      'Description': String(item.item_name || '').trim(),
      'Brand': String(item.brand || 'TOTO').trim(),
      'Price': String(item.price || '').replace(/,/g, '')
    }
  }));

  return {
    headers: standardHeaders,
    rows: normalizedRows,
    totalRows: normalizedRows.length,
    defaultMapping: {
      item_code_col: 'Item Code',
      item_name_col: 'Description',
      brand_col: 'Brand',
      price_col: 'Price'
    }
  };
}

