/**
 * Search utility for database (PostgREST ILIKE) and client-side filtering.
 * Provides case-insensitive, hyphen/space-flexible matching so that queries
 * like "u-bolt", "u bolt", "ubolt", "split clamp", "split-clamp" match all records.
 */

/**
 * Builds a filter string for queries.
 * @param {string} searchQuery - The user-entered search term
 * @param {string[]} fields - Database column names to match against
 * @returns {string|null} - Comma-separated ILIKE conditions or null if empty
 */
export function buildSearchOrFilter(searchQuery, fields = ['ItemCode', 'ItemName', 'ITMBrandName']) {
  if (!searchQuery || !searchQuery.trim()) return null;

  // Remove parentheses and commas which break PostgREST URL or syntax
  const cleanQ = searchQuery.trim().replace(/[\(\),]/g, ' ').trim();
  if (!cleanQ) return null;

  const variants = new Set([cleanQ]);

  // If query contains hyphen, space, or underscore, add a pattern using PostgreSQL wildcard '_'
  // PostgreSQL '_' matches any single character (matching '-' or ' ' or '_')
  if (/[\s\-_]/.test(cleanQ)) {
    variants.add(cleanQ.replace(/[\s\-_]+/g, '_'));
  }

  // Handle u-bolt / ubolt interchangeable patterns
  if (/ubolt/i.test(cleanQ)) {
    variants.add(cleanQ.replace(/ubolt/gi, 'u_bolt'));
  }
  if (/u[\s\-_]+bolt/i.test(cleanQ)) {
    variants.add(cleanQ.replace(/u[\s\-_]+bolt/gi, 'ubolt'));
  }

  // Handle split clamp / splitclamp interchangeable patterns
  if (/splitclamp/i.test(cleanQ)) {
    variants.add(cleanQ.replace(/splitclamp/gi, 'split_clamp'));
  }
  if (/split[\s\-_]+clamp/i.test(cleanQ)) {
    variants.add(cleanQ.replace(/split[\s\-_]+clamp/gi, 'splitclamp'));
  }

  const clauses = [];
  for (const variant of variants) {
    if (!variant) continue;
    for (const field of fields) {
      clauses.push(`${field}.ilike.%${variant}%`);
    }
  }

  return clauses.length > 0 ? clauses.join(',') : null;
}

/**
 * Client-side helper to check if an item matches a search query,
 * agnostic of case, hyphens, and spaces.
 * @param {Object} item
 * @param {string} searchQuery
 * @param {string[]} fields
 * @returns {boolean}
 */
export function matchesSearchQuery(item, searchQuery, fields = ['ItemCode', 'ItemName', 'BrandName']) {
  if (!searchQuery || !searchQuery.trim()) return true;
  if (!item) return false;

  const normalize = (str) => (str || '').toString().toLowerCase().replace(/[\s\-_]+/g, '');
  const normalizedQuery = normalize(searchQuery);

  return fields.some(field => {
    const val = item[field];
    if (!val) return false;
    return normalize(val).includes(normalizedQuery);
  });
}

