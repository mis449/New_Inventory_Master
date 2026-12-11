/**
 * Utility for sorting items for export (PDF, Excel, Print).
 * Groups Apartment Clamps, U-Bolts, and Split Clamps into sequences
 * and sorts each group in ascending order of their dimensions/sizes.
 */

// Helper to parse fractions or decimals into a float (e.g. "1/2" -> 0.5, "1-1/2" -> 1.5, "6" -> 6)
export const parseFractionOrFloat = (valStr) => {
  if (!valStr) return 0;
  const s = String(valStr).trim().replace(/["']/g, '');

  const mixedMatch = s.match(/^(\d+)[\s\-]+(\d+)\/(\d+)$/);
  if (mixedMatch) {
    const whole = parseFloat(mixedMatch[1]);
    const num = parseFloat(mixedMatch[2]);
    const den = parseFloat(mixedMatch[3]);
    return den !== 0 ? whole + (num / den) : whole;
  }

  const fracMatch = s.match(/^(\d+)\/(\d+)$/);
  if (fracMatch) {
    const num = parseFloat(fracMatch[1]);
    const den = parseFloat(fracMatch[2]);
    return den !== 0 ? num / den : 0;
  }

  const num = parseFloat(s);
  return isNaN(num) ? 0 : num;
};

// Extracts numeric primary and secondary dimensions from ItemCode or ItemName
export const parseItemDimensions = (item) => {
  if (!item) return [0, 0];
  const codeStr = String(item.ItemCode || item.code || '').trim();
  const nameStr = String(item.ItemName || item.name || item.ItemDetails || item.details || '').trim();

  // 1. Check for dual dimension: e.g. 10x3", 6X2", 8"x3, 1/2"x2"
  const dualCode = codeStr.match(/(\d+(?:[\s\-]+\d+\/\d+|\/\d+|\.\d+)?)\s*["']?\s*[xX*]\s*(\d+(?:[\s\-]+\d+\/\d+|\/\d+|\.\d+)?)\s*["']?/);
  if (dualCode) {
    return [parseFractionOrFloat(dualCode[1]), parseFractionOrFloat(dualCode[2])];
  }
  const dualName = nameStr.match(/(\d+(?:[\s\-]+\d+\/\d+|\/\d+|\.\d+)?)\s*["']?\s*[xX*]\s*(\d+(?:[\s\-]+\d+\/\d+|\/\d+|\.\d+)?)\s*["']?/);
  if (dualName) {
    return [parseFractionOrFloat(dualName[1]), parseFractionOrFloat(dualName[2])];
  }

  // 2. Check for explicit dimension with unit (inch mark ", mm, inch): e.g. 1/2", 1-1/2", 3/4", 2", 50mm
  const explicitName = nameStr.match(/(\d+[\s\-]+\d+\/\d+|\d+\/\d+|\d+(?:\.\d+)?)\s*(?:["']|mm|inch|in\b)/i);
  if (explicitName) {
    return [parseFractionOrFloat(explicitName[1]), 0];
  }
  const explicitCode = codeStr.match(/(\d+[\s\-]+\d+\/\d+|\d+\/\d+|\d+(?:\.\d+)?)\s*(?:["']|mm|inch|in\b)/i);
  if (explicitCode) {
    return [parseFractionOrFloat(explicitCode[1]), 0];
  }

  // 3. Check for fractions without units: e.g. 1/2, 3/4, 1-1/4, 1-1/2
  const fracName = nameStr.match(/(\d+[\s\-]+\d+\/\d+|\d+\/\d+)/);
  if (fracName) {
    return [parseFractionOrFloat(fracName[1]), 0];
  }
  const fracCode = codeStr.match(/(\d+[\s\-]+\d+\/\d+|\d+\/\d+)/);
  if (fracCode) {
    return [parseFractionOrFloat(fracCode[1]), 0];
  }

  // 4. Standalone number isolated in code or name
  let sizeStr = /\d/.test(codeStr) ? codeStr : nameStr;
  const singleMatch = sizeStr.match(/([0-9\/\.\-]+(?:\s*[\-]\s*[0-9\/\.]+)?)\s*["']?/);
  if (singleMatch) {
    return [parseFractionOrFloat(singleMatch[1]), 0];
  }

  return [0, 0];
};

export const compareItemSizes = (itemA, itemB) => {
  const [a1, a2] = parseItemDimensions(itemA);
  const [b1, b2] = parseItemDimensions(itemB);

  if (a1 !== b1) {
    return a1 - b1;
  }
  return a2 - b2;
};

export const isApartmentClamp = (item) => {
  const name = String(item.ItemName || item.name || '');
  const code = String(item.ItemCode || item.code || '');
  return /apartment\s*clamp/i.test(name) || /apartment\s*clamp/i.test(code);
};

export const isUBolt = (item) => {
  const name = String(item.ItemName || item.name || '');
  const code = String(item.ItemCode || item.code || '');
  return /u[\s\-_]?bolt/i.test(name) || /u[\s\-_]?bolt/i.test(code);
};

export const isSplitClamp = (item) => {
  const code = String(item.ItemCode || item.code || '');
  const name = String(item.ItemName || item.name || item.ItemDetails || item.details || '');
  const brand = String(item.ITMBrandName || item.BrandName || item.brand || '');
  return /split\s*clamp/i.test(code) || /split\s*clamp/i.test(name) || /split\s*clamp/i.test(brand);
};

/**
 * Groups Apartment Clamps, U-bolts, and Split Clamps into sequences
 * sorted in ascending order of their sizes, followed by remaining items.
 */
export const sortExportItems = (items) => {
  if (!items || !Array.isArray(items) || items.length <= 1) return items || [];

  const apartmentClamps = [];
  const uBolts = [];
  const splitClamps = [];
  const otherItems = [];

  for (const item of items) {
    if (isApartmentClamp(item)) {
      apartmentClamps.push(item);
    } else if (isUBolt(item)) {
      uBolts.push(item);
    } else if (isSplitClamp(item)) {
      splitClamps.push(item);
    } else {
      otherItems.push(item);
    }
  }

  apartmentClamps.sort(compareItemSizes);
  uBolts.sort(compareItemSizes);
  splitClamps.sort(compareItemSizes);

  return [...apartmentClamps, ...uBolts, ...splitClamps, ...otherItems];
};

