/**
 * Service to communicate with the local Python PDF Extractor Microservice (FastAPI + pdfplumber).
 * Runs on http://127.0.0.1:8000
 */

const PYTHON_SERVICE_URL = 'http://127.0.0.1:8000';

/**
 * Checks if the Python microservice is active and reachable.
 */
export async function checkPythonServiceHealth() {
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 2000);

    const res = await fetch(`${PYTHON_SERVICE_URL}/health`, {
      method: 'GET',
      signal: controller.signal
    });
    clearTimeout(timeoutId);

    if (res.ok) {
      const data = await res.json();
      return data.status === 'ok';
    }
    return false;
  } catch (err) {
    return false;
  }
}

/**
 * Extracts tables from a user-specified page range of a PDF using the Python microservice.
 * 
 * @param {File} file - PDF file to upload and parse
 * @param {Object} options - { fromPage, toPage }
 * @returns {Promise<{ headers: string[], rows: Array, totalRows: number, report: Object }>}
 */
export async function parsePdfWithPythonService(file, options = {}) {
  const isHealthy = await checkPythonServiceHealth();
  if (!isHealthy) {
    throw new Error(
      'Python PDF Extractor Service is not running.\n\nPlease start it by running start.bat in the "python-pdf-extractor-service" folder (http://127.0.0.1:8000).'
    );
  }

  const formData = new FormData();
  formData.append('file', file);

  if (options.fromPage && !isNaN(parseInt(options.fromPage, 10))) {
    formData.append('from_page', parseInt(options.fromPage, 10));
  }
  if (options.toPage && !isNaN(parseInt(options.toPage, 10))) {
    formData.append('to_page', parseInt(options.toPage, 10));
  }

  const res = await fetch(`${PYTHON_SERVICE_URL}/api/extract-catalog`, {
    method: 'POST',
    body: formData
  });

  if (!res.ok) {
    let errDetail = 'Failed to extract tables via Python service.';
    try {
      const errJson = await res.json();
      if (errJson && errJson.detail) {
        errDetail = errJson.detail;
      }
    } catch (_) {}
    throw new Error(errDetail);
  }

  const result = await res.json();

  if (result.status !== 'success') {
    throw new Error(result.message || 'Error occurred during Python PDF extraction.');
  }

  return {
    headers: result.headers || [],
    rows: result.rows || [],
    totalRows: result.total_rows || 0,
    report: result.page_range || {}
  };
}

