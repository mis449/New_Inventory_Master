import { cleanPrice } from './stage1ExtractionService';

/**
 * Fallback heuristic rule-based column guessing if Gemini API key is missing or fails.
 */
export function guessColumnsByRules(headers = [], sampleRows = []) {
  const result = {
    item_code_col: '',
    item_name_col: '',
    price_col: '',
    brand_col: ''
  };

  const codePatterns = [/item\s*code/i, /code/i, /sku/i, /part\s*no/i, /cat\s*no/i, /product\s*code/i, /item_no/i, /model/i];
  const namePatterns = [/item\s*name/i, /description/i, /desc/i, /product\s*name/i, /title/i, /details/i, /particulars/i];
  const pricePatterns = [/mrp/i, /rate/i, /price/i, /unit\s*price/i, /qty\s*rate/i, /net\s*rate/i, /list\s*price/i, /amount/i];
  const brandPatterns = [/brand/i, /make/i, /manufacturer/i, /mfr/i];

  for (const h of headers) {
    if (!result.item_code_col && codePatterns.some(p => p.test(h))) {
      result.item_code_col = h;
    } else if (!result.item_name_col && namePatterns.some(p => p.test(h))) {
      result.item_name_col = h;
    } else if (!result.price_col && pricePatterns.some(p => p.test(h))) {
      result.price_col = h;
    } else if (!result.brand_col && brandPatterns.some(p => p.test(h))) {
      result.brand_col = h;
    }
  }

  // If still missing, check sample values
  if (!result.price_col && sampleRows.length > 0) {
    for (const h of headers) {
      if (h === result.item_code_col || h === result.item_name_col) continue;
      const numericCount = sampleRows.filter(r => cleanPrice(r[h]) !== null).length;
      if (numericCount / sampleRows.length >= 0.7) {
        result.price_col = h;
        break;
      }
    }
  }

  return result;
}

/**
 * Validates the column mapping guess using actual sample data.
 */
export function validateColumnGuess(guess, headers, sampleRows) {
  if (!guess || typeof guess !== 'object') return false;
  const { item_code_col, price_col } = guess;

  if (!item_code_col || !headers.includes(item_code_col)) return false;
  if (!price_col || !headers.includes(price_col)) return false;

  if (sampleRows.length > 0) {
    // 1. Price column should be mostly numeric
    const validPrices = sampleRows.filter(r => cleanPrice(r[price_col]) !== null).length;
    if (validPrices / sampleRows.length < 0.5) return false;

    // 2. Item code column values should generally not be long descriptive sentences
    const longCodes = sampleRows.filter(r => {
      const code = String(r[item_code_col] || '').trim();
      return code.split(/\s+/).length > 6;
    }).length;
    if (longCodes / sampleRows.length > 0.4) return false;
  }

  return true;
}

/**
 * Guesses column mappings using Google Gemini Flash API.
 * Falls back to rule-based heuristics if the API call fails or validation fails.
 */
export async function guessColumnsWithLLM(headers = [], sampleRows = []) {
  const apiKey = (typeof process !== 'undefined' && process.env?.VITE_GEMINI_API_KEY) ||
                 (typeof import.meta !== 'undefined' && import.meta.env?.VITE_GEMINI_API_KEY);

  const ruleBasedGuess = guessColumnsByRules(headers, sampleRows);

  if (!apiKey || apiKey.trim() === '' || headers.length === 0) {
    return ruleBasedGuess;
  }

  try {
    const compactSample = sampleRows.slice(0, 10).map(r => {
      const row = {};
      headers.forEach(h => {
        row[h] = r[h] !== undefined ? String(r[h]).slice(0, 80) : '';
      });
      return row;
    });

    const prompt = `You are a data extraction assistant. Given this list of table headers and up to 10 sample rows from an uploaded price catalog:
Headers: ${JSON.stringify(headers)}
Sample Rows: ${JSON.stringify(compactSample)}

Identify which column best corresponds to:
1. item_code_col: Product / SKU / Item Code / Catalog No.
2. item_name_col: Product Description / Item Name / Title.
3. price_col: Price / MRP / Rate / Unit Price (must contain numerical currency/rates).
4. brand_col: Brand / Manufacturer / Make (or null if absent).

Respond strictly with a valid JSON object matching this schema:
{
  "item_code_col": "string",
  "item_name_col": "string",
  "price_col": "string",
  "brand_col": "string or null"
}
Do not include markdown backticks or any other text.`;

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.1,
            responseMimeType: 'application/json'
          }
        })
      }
    );

    if (!response.ok) {
      console.warn('Gemini API returned error status:', response.status, 'Falling back to rules.');
      return ruleBasedGuess;
    }

    const data = await response.json();
    const candidateText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!candidateText) return ruleBasedGuess;

    const parsed = JSON.parse(candidateText.trim());
    const isValid = validateColumnGuess(parsed, headers, sampleRows);

    if (isValid) {
      return {
        item_code_col: parsed.item_code_col || ruleBasedGuess.item_code_col,
        item_name_col: parsed.item_name_col || ruleBasedGuess.item_name_col,
        price_col: parsed.price_col || ruleBasedGuess.price_col,
        brand_col: parsed.brand_col && headers.includes(parsed.brand_col) ? parsed.brand_col : (ruleBasedGuess.brand_col || '')
      };
    } else {
      console.warn('Gemini guess failed validation check. Falling back to rules.');
      return ruleBasedGuess;
    }
  } catch (err) {
    console.warn('Failed to guess columns with Gemini:', err?.message, 'Using rule-based fallback.');
    return ruleBasedGuess;
  }
}

