import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  Upload, FileSpreadsheet, FileText, ArrowRight, CheckCircle2,
  AlertTriangle, PlusCircle, AlertCircle, RefreshCw, ChevronLeft,
  ChevronRight, Trash2, Download, Check, Sparkles, X, ShieldAlert,
  HelpCircle, Eye, ArrowLeft, History, Search, Calendar, Info, Bot, Zap
} from 'lucide-react';

import {
  parseCsvOrExcel,
  parsePdfFile,
  normalizeTableFromRows,
  cleanPrice
} from '../../services/bulkPriceUpdate/stage1ExtractionService';
import { parsePdfWithGroq } from '../../services/bulkPriceUpdate/groqExtractionService';
import { parseNonTabularPdfLocally } from '../../services/bulkPriceUpdate/nonTabularPdfPipeline';
import { parsePdfWithPythonService, checkPythonServiceHealth } from '../../services/bulkPriceUpdate/pythonPdfService';
import { guessColumnsWithLLM } from '../../services/bulkPriceUpdate/geminiColumnGuesser';
import DirectBulkPriceTab from '../../components/BulkPriceUpdate/DirectBulkPriceTab';
import { segregateRows } from '../../services/bulkPriceUpdate/stage2SegregationService';
import {
  getActiveTracker,
  discardActiveTracker,
  getOrCreateTracker,
  stageSafeUpdates,
  stageConflictingUpdates,
  stageNewItemUpdates,
  revertSection,
  pushAllUpdates
} from '../../services/bulkPriceUpdate/stage3StagingService';

export default function BulkPriceUpdatePage() {
  const navigate = useNavigate();

  // Active Update Session Tracker
  const [activeTracker, setActiveTracker] = useState(null);
  const [updateId, setUpdateId] = useState(null);

  // Workflow Stage: 1 = Import/Extraction, 2 = Segregation/Review, 3 = Completed
  const [activeModeTab, setActiveModeTab] = useState('direct'); // 'direct' | 'file'
  const [currentStage, setCurrentStage] = useState(1);
  const [hasReachedStage2, setHasReachedStage2] = useState(false);

  // Stage 1 State
  const [file, setFile] = useState(null);
  const [fileProcessing, setFileProcessing] = useState(false);
  const [parserMode, setParserMode] = useState('standard'); // 'standard' | 'groq'
  const [pdfProgress, setPdfProgress] = useState(null);
  const [aiProgress, setAiProgress] = useState(null);
  const [sheetList, setSheetList] = useState([]);
  const [selectedSheet, setSelectedSheet] = useState('');
  const [rawRows, setRawRows] = useState([]);
  const [headerRowIdx, setHeaderRowIdx] = useState(0);
  const [normalizedHeaders, setNormalizedHeaders] = useState([]);
  const [normalizedRows, setNormalizedRows] = useState([]);
  const [isGuessingColumns, setIsGuessingColumns] = useState(false);

  // PDF Page Range (From and To)
  const [parseFromPage, setParseFromPage] = useState('');
  const [parseToPage, setParseToPage] = useState('');

  // Column Mappings
  const [columnMapping, setColumnMapping] = useState({
    item_code_col: '',
    item_name_col: '',
    price_col: '',
    brand_col: ''
  });
  const [defaultBrand, setDefaultBrand] = useState('');

  // Stage 1 Pagination
  const [previewPage, setPreviewPage] = useState(1);
  const previewPageSize = 20;
  const [isMappingConfirmed, setIsMappingConfirmed] = useState(false);

  // Stage 2 State (Segregation)
  const [isSegregating, setIsSegregating] = useState(false);
  const [segregatedData, setSegregatedData] = useState({
    safe: [],
    conflicting: [],
    newItems: [],
    excluded: []
  });

  // Section Staging Status: 'idle' | 'staged' | 'skipped'
  const [sectionStatus, setSectionStatus] = useState({
    safe: 'idle',
    conflicting: 'idle',
    newItems: 'idle'
  });

  // Staging Loading Spinners
  const [isStaging, setIsStaging] = useState({
    safe: false,
    conflicting: false,
    newItems: false
  });
  const [isReverting, setIsReverting] = useState({
    safe: false,
    conflicting: false,
    newItems: false
  });

  // Stage 3 Selection State for Conflicts
  // Map of item_code -> selected occurrence index (or null)
  const [conflictSelections, setConflictSelections] = useState({});

  // Review Modals / Expansion
  const [activeReviewSection, setActiveReviewSection] = useState(null); // 'safe' | 'conflicting' | 'newItems' | 'excluded' | null
  const [isSubmittingPush, setIsSubmittingPush] = useState(false);
  const [pushResult, setPushResult] = useState(null);

  // Update History Modal State
  const [isHistoryModalOpen, setIsHistoryModalOpen] = useState(false);
  const [historyList, setHistoryList] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historySearch, setHistorySearch] = useState('');

  const fetchUpdateHistory = async () => {
    setHistoryLoading(true);
    try {
      const raw = localStorage.getItem('bulk_price_update_history');
      const data = raw ? JSON.parse(raw) : [];
      setHistoryList(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('Failed to fetch update history:', err);
      setHistoryList([]);
    } finally {
      setHistoryLoading(false);
    }
  };

  const handleOpenHistoryModal = () => {
    setIsHistoryModalOpen(true);
    fetchUpdateHistory();
  };

  // 1. Check for unfinished active tracker on mount
  useEffect(() => {
    async function checkExisting() {
      try {
        const existing = await getActiveTracker();
        if (existing) {
          setActiveTracker(existing);
        }
      } catch (err) {
        console.error('Failed to query active tracker:', err);
      }
    }
    checkExisting();
  }, []);

  // 2. Orphan prevention: browser warning before unload if update is in progress
  useEffect(() => {
    const handleBeforeUnload = (e) => {
      if (updateId && !pushResult) {
        e.preventDefault();
        e.returnValue = 'You have a price update in progress. If you leave, uncommitted changes may be lost.';
        return e.returnValue;
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [updateId, pushResult]);

  // Handle discarding an unfinished tracker
  const handleDiscardActiveTracker = async () => {
    if (!activeTracker) return;
    try {
      await discardActiveTracker(activeTracker.update_id);
      setActiveTracker(null);
      setUpdateId(null);
      toast.success('Previous update discarded. You can now start fresh.');
    } catch (err) {
      toast.error('Failed to discard previous update.');
    }
  };

  // Stage 1: File selection
  const handleFileChange = async (e) => {
    const selectedFile = e.target.files?.[0];
    if (!selectedFile) return;

    setFile(selectedFile);
    setFileProcessing(true);
    setPdfProgress(null);
    setIsMappingConfirmed(false);
    setHasReachedStage2(false);
    setCurrentStage(1);
    setColumnMapping({ item_code_col: '', item_name_col: '', price_col: '', brand_col: '' });

    try {
      const ext = selectedFile.name.split('.').pop().toLowerCase();
      if (ext === 'csv' || ext === 'tsv' || ext === 'xlsx' || ext === 'xls') {
        const result = await parseCsvOrExcel(selectedFile);
        setSheetList(result.sheets || []);
        setSelectedSheet(result.selectedSheet || '');
        setRawRows(result.rawRows || []);
        setHeaderRowIdx(0);

        const { headers, rows } = normalizeTableFromRows(result.rawRows || [], 0);
        setNormalizedHeaders(headers);
        setNormalizedRows(rows);

        // Run LLM column guess on first 10 rows
        runColumnGuess(headers, rows.slice(0, 10).map(r => r.row_data));
      } else if (ext === 'pdf') {
        const hasPageRange = Boolean(parseFromPage || parseToPage);

        // If user explicitly specified page range, extract strictly for that range
        if (hasPageRange) {
          setPdfProgress({ current: 0, total: 0 });

          let rangeResult = null;
          const isPythonOnline = await checkPythonServiceHealth();

          if (isPythonOnline) {
            toast.loading('Parsing PDF range with Python (pdfplumber)...', { id: 'pdf-parse-status' });
            try {
              rangeResult = await parsePdfWithPythonService(selectedFile, {
                fromPage: parseFromPage,
                toPage: parseToPage
              });
              toast.success(`Extracted ${rangeResult.rows.length} rows with Python (pdfplumber)!`, { id: 'pdf-parse-status' });
            } catch (err) {
              console.error('Python service error:', err);
              toast.error('Python service error: ' + err.message, { id: 'pdf-parse-status' });
              rangeResult = null;
            }
          } else {
            toast((t) => (
              <span className="text-xs">
                ℹ️ Python service is offline. Using local JS parser. To use <b>pdfplumber</b>, run <code>start.bat</code> in <code>python-pdf-extractor-service</code>.
              </span>
            ), { duration: 6000 });
          }

          // Fallback to local JS parser if Python service is offline or returned null
          if (!rangeResult) {
            rangeResult = await parseNonTabularPdfLocally(
              selectedFile,
              { fromPage: parseFromPage, toPage: parseToPage },
              (prog) => {
                setPdfProgress(prog);
              }
            );
          }

          if (!rangeResult || !rangeResult.rows || rangeResult.rows.length === 0) {
            toast.error(
              'No product rows could be detected in the specified page range. Please check the page numbers or file format.',
              { duration: 6000 }
            );
            setFile(null);
            setNormalizedHeaders([]);
            setNormalizedRows([]);
            return;
          }

          setSheetList([]);
          setNormalizedHeaders(rangeResult.headers);
          setNormalizedRows(rangeResult.rows);
          setPreviewPage(1);
          if (rangeResult.defaultMapping) {
            setColumnMapping(rangeResult.defaultMapping);
          }

          // Run LLM column guess for automatic mapping
          runColumnGuess(rangeResult.headers, rangeResult.rows.slice(0, 10).map(r => r.row_data));
          return;
        }

        // Fast local parser for tabular catalogs (Delta, Brizo, etc.)
        const result = await parsePdfFile(selectedFile, (prog) => {
          setPdfProgress(prog);
        });

        // AUTO-DETECT: If the parser only found <= 2 columns or header looks like prose / brochure / disclaimer
        const looksNonTabular = result.headers.length <= 2 && (
          result.headers.length <= 1 ||
          result.headers.some(h => /guide|book|price\s*list|toto|brochure|page|disclaimer|content/i.test(h)) ||
          result.rows.length === 0
        );

        if (looksNonTabular) {
          setPdfProgress({ current: 0, total: 0 });

          let nonTabResult = null;
          const isPythonOnline = await checkPythonServiceHealth();

          if (isPythonOnline) {
            toast.loading('Parsing PDF with Python (pdfplumber)...', { id: 'pdf-parse-status' });
            try {
              nonTabResult = await parsePdfWithPythonService(selectedFile, {
                fromPage: parseFromPage,
                toPage: parseToPage
              });
              toast.success(`Extracted ${nonTabResult.rows.length} rows with Python (pdfplumber)!`, { id: 'pdf-parse-status' });
            } catch (err) {
              console.error('Python service error:', err);
              nonTabResult = null;
            }
          }

          if (!nonTabResult) {
            nonTabResult = await parseNonTabularPdfLocally(
              selectedFile,
              { fromPage: parseFromPage, toPage: parseToPage },
              (prog) => {
                setPdfProgress(prog);
              }
            );
          }

          if (!nonTabResult || !nonTabResult.rows || nonTabResult.rows.length === 0) {
            toast.error(
              'No product rows could be detected in this document. Try entering a page range above (e.g. From: 60 To: 61).',
              { duration: 6000 }
            );
            setFile(null);
            setNormalizedHeaders([]);
            setNormalizedRows([]);
            return;
          }

          toast.success(
            `Extracted ${nonTabResult.rows.length} products across pages ${nonTabResult.report.startPage}–${nonTabResult.report.endPage}!`,
            { duration: 5000 }
          );

          setSheetList([]);
          setNormalizedHeaders(nonTabResult.headers);
          setNormalizedRows(nonTabResult.rows);
          setPreviewPage(1);
          if (nonTabResult.defaultMapping) {
            setColumnMapping(nonTabResult.defaultMapping);
          }

          runColumnGuess(nonTabResult.headers, nonTabResult.rows.slice(0, 10).map(r => r.row_data));
          return;
        }

        if (result.scannedPagesCount > 0) {
          toast((t) => (
            <span className="text-xs">
              ⚠️ Note: <b>{result.scannedPagesCount}</b> page(s) were scanned/low-text.
            </span>
          ), { duration: 5000 });
        }

        setSheetList([]);
        setNormalizedHeaders(result.headers);
        setNormalizedRows(result.rows);

        runColumnGuess(result.headers, result.rows.slice(0, 10).map(r => r.row_data));
      } else {
        toast.error('Unsupported format. Please upload CSV, Excel, or PDF.');
        setFile(null);
      }
    } catch (err) {
      console.error(err);
      toast.error(err.message || 'Error processing file.');
      setFile(null);
    } finally {
      setFileProcessing(false);
      setAiProgress(null);
    }
  };

  // Trigger AI parsing with Groq
  const handleReparseWithGroq = async () => {
    if (!file) return;
    setFileProcessing(true);
    setParserMode('groq');
    setHasReachedStage2(false);
    setCurrentStage(1);
    setAiProgress({ current: 0, total: 0, status: 'Connecting to Groq AI...' });
    try {
      const result = await runNonTabularPipeline(file, (prog) => {
        setAiProgress(prog);
      });
      setSheetList([]);
      setNormalizedHeaders(result.headers);
      setNormalizedRows(result.rows);
      if (result.defaultMapping) {
        setColumnMapping(result.defaultMapping);
      }
      setIsMappingConfirmed(false);
      setPreviewPage(1);
      runColumnGuess(result.headers, result.rows.slice(0, 10).map(r => r.row_data));
      toast.success(`Groq AI extracted ${result.totalRows} items successfully!`);
    } catch (err) {
      console.error(err);
      toast.error('AI extraction error: ' + err.message);
    } finally {
      setFileProcessing(false);
      setAiProgress(null);
    }
  };

  // Trigger Standard Tabular parsing
  const handleReparseWithStandard = async () => {
    if (!file) return;
    setFileProcessing(true);
    setParserMode('standard');
    setHasReachedStage2(false);
    setCurrentStage(1);
    setPdfProgress({ current: 0, total: 0 });
    try {
      let result;
      if (parseFromPage || parseToPage) {
        result = await parseNonTabularPdfLocally(file, { fromPage: parseFromPage, toPage: parseToPage }, (prog) => {
          setPdfProgress(prog);
        });
      } else {
        result = await parsePdfFile(file, (prog) => {
          setPdfProgress(prog);
        });
      }
      setSheetList([]);
      setNormalizedHeaders(result.headers);
      setNormalizedRows(result.rows);
      if (result.defaultMapping) {
        setColumnMapping(result.defaultMapping);
      }
      setIsMappingConfirmed(false);
      setPreviewPage(1);
      runColumnGuess(result.headers, result.rows.slice(0, 10).map(r => r.row_data));
      toast.success(`Parser extracted ${result.rows.length} rows.`);
    } catch (err) {
      console.error(err);
      toast.error('Standard extraction error: ' + err.message);
    } finally {
      setFileProcessing(false);
      setPdfProgress(null);
    }
  };

  // Re-normalize when user picks a different header row in CSV/Excel
  const handleHeaderRowChange = (newIdx) => {
    setHeaderRowIdx(newIdx);
    const { headers, rows } = normalizeTableFromRows(rawRows, newIdx);
    setNormalizedHeaders(headers);
    setNormalizedRows(rows);
    setPreviewPage(1);
    setIsMappingConfirmed(false);
    runColumnGuess(headers, rows.slice(0, 10).map(r => r.row_data));
  };

  // Re-parse when user picks a different sheet in Excel
  const handleSheetChange = async (sheetName) => {
    if (!file) return;
    setSelectedSheet(sheetName);
    setFileProcessing(true);
    setIsMappingConfirmed(false);
    try {
      const result = await parseCsvOrExcel(file, sheetName);
      setRawRows(result.rawRows || []);
      setHeaderRowIdx(0);

      const { headers, rows } = normalizeTableFromRows(result.rawRows || [], 0);
      setNormalizedHeaders(headers);
      setNormalizedRows(rows);
      setPreviewPage(1);

      runColumnGuess(headers, rows.slice(0, 10).map(r => r.row_data));
    } catch (err) {
      toast.error('Failed to read sheet: ' + err.message);
    } finally {
      setFileProcessing(false);
    }
  };

  // LLM Column Guess
  const runColumnGuess = async (headers, sampleRows) => {
    if (!headers || headers.length === 0) return;
    setIsGuessingColumns(true);
    try {
      const guess = await guessColumnsWithLLM(headers, sampleRows);
      setColumnMapping(guess);
    } catch (err) {
      console.error('Column guess failed:', err);
    } finally {
      setIsGuessingColumns(false);
    }
  };

  // Stage 1 -> Stage 2 Proceed
  const handleProceedToSegregation = async () => {
    if (!columnMapping.item_code_col) {
      toast.error('Please map the Item Code column.');
      return;
    }
    if (!columnMapping.price_col) {
      toast.error('Please map the Price / Rate column.');
      return;
    }
    if (!isMappingConfirmed) {
      toast.error('Please check the confirmation box: "I have checked the column mappings are correct".');
      return;
    }
    if (normalizedRows.length === 0) {
      toast.error('No rows detected from file.');
      return;
    }

    // Ensure tracker is created
    setIsSegregating(true);
    try {
      const newUpdateId = await getOrCreateTracker(updateId, file?.name || 'Uploaded Price List');
      setUpdateId(newUpdateId);

      const result = await segregateRows({
        rows: normalizedRows,
        columnMapping,
        defaultBrand
      });

      setSegregatedData(result);
      setHasReachedStage2(true);
      setCurrentStage(2);
      toast.success(`Segregated ${result.totalProcessed} rows.`);
    } catch (err) {
      console.error(err);
      toast.error('Failed to segregate rows: ' + err.message);
    } finally {
      setIsSegregating(false);
    }
  };

  // STAGE 3 ACTIONS

  // 1. Safe section staging
  const handleStageSafe = async () => {
    if (!updateId || segregatedData.safe.length === 0) return;
    setIsStaging(prev => ({ ...prev, safe: true }));
    try {
      await stageSafeUpdates(updateId, segregatedData.safe);
      setSectionStatus(prev => ({ ...prev, safe: 'staged' }));
      toast.success(`Staged ${segregatedData.safe.length} safe items.`);
    } catch (err) {
      toast.error('Failed to stage safe updates: ' + err.message);
    } finally {
      setIsStaging(prev => ({ ...prev, safe: false }));
    }
  };

  const handleSkipSafe = () => {
    setSectionStatus(prev => ({ ...prev, safe: 'skipped' }));
    toast('Safe items skipped.', { icon: '⏭️' });
  };

  const handleRevertSafe = async () => {
    if (!updateId) return;
    setIsReverting(prev => ({ ...prev, safe: true }));
    try {
      await revertSection(updateId, 'safe');
      setSectionStatus(prev => ({ ...prev, safe: 'idle' }));
      toast.success('Safe items reverted.');
    } catch (err) {
      toast.error('Failed to revert safe items.');
    } finally {
      setIsReverting(prev => ({ ...prev, safe: false }));
    }
  };

  // 2. Conflicting section staging
  const handleConflictSelect = (itemCode, occurrenceIndex) => {
    setConflictSelections(prev => {
      const current = prev[itemCode];
      // Toggle off if already selected
      if (current === occurrenceIndex) {
        const next = { ...prev };
        delete next[itemCode];
        return next;
      }
      return { ...prev, [itemCode]: occurrenceIndex };
    });
  };

  const handleStageConflicting = async () => {
    if (!updateId) return;
    const resolvedRows = [];

    segregatedData.conflicting.forEach(conflict => {
      const selectedIdx = conflictSelections[conflict.item_code];
      if (selectedIdx !== undefined && conflict.occurrences[selectedIdx]) {
        const chosen = conflict.occurrences[selectedIdx];
        resolvedRows.push({
          item_code: conflict.item_code,
          item_name: chosen.name || conflict.item_name,
          brand: chosen.brand || conflict.brand || defaultBrand,
          old_price: conflict.db_price,
          new_price: chosen.price
        });
      }
    });

    if (resolvedRows.length === 0) {
      toast.error('No conflicting items selected to stage.');
      return;
    }

    setIsStaging(prev => ({ ...prev, conflicting: true }));
    try {
      await stageConflictingUpdates(updateId, resolvedRows);
      setSectionStatus(prev => ({ ...prev, conflicting: 'staged' }));
      setActiveReviewSection(null);
      toast.success(`Staged ${resolvedRows.length} resolved conflicting items.`);
    } catch (err) {
      toast.error('Failed to stage conflicting updates: ' + err.message);
    } finally {
      setIsStaging(prev => ({ ...prev, conflicting: false }));
    }
  };

  const handleSkipConflicting = () => {
    setSectionStatus(prev => ({ ...prev, conflicting: 'skipped' }));
    setActiveReviewSection(null);
    toast('Conflicting items skipped.', { icon: '⏭️' });
  };

  const handleRevertConflicting = async () => {
    if (!updateId) return;
    setIsReverting(prev => ({ ...prev, conflicting: true }));
    try {
      await revertSection(updateId, 'conflicting');
      setSectionStatus(prev => ({ ...prev, conflicting: 'idle' }));
      toast.success('Conflicting items reverted.');
    } catch (err) {
      toast.error('Failed to revert conflicting items.');
    } finally {
      setIsReverting(prev => ({ ...prev, conflicting: false }));
    }
  };

  // 3. New items section staging
  const handleStageNewItems = async () => {
    if (!updateId || segregatedData.newItems.length === 0) return;

    // Filter rows that have code, name, and price
    const validNewItems = segregatedData.newItems.filter(item =>
      item.item_code && item.new_price !== null && item.new_price !== undefined
    );

    setIsStaging(prev => ({ ...prev, newItems: true }));
    try {
      await stageNewItemUpdates(updateId, validNewItems);
      setSectionStatus(prev => ({ ...prev, newItems: 'staged' }));
      setActiveReviewSection(null);
      toast.success(`Staged ${validNewItems.length} new items.`);
    } catch (err) {
      toast.error('Failed to stage new items: ' + err.message);
    } finally {
      setIsStaging(prev => ({ ...prev, newItems: false }));
    }
  };

  const handleSkipNewItems = () => {
    setSectionStatus(prev => ({ ...prev, newItems: 'skipped' }));
    setActiveReviewSection(null);
    toast('New items skipped.', { icon: '⏭️' });
  };

  const handleRevertNewItems = async () => {
    if (!updateId) return;
    setIsReverting(prev => ({ ...prev, newItems: true }));
    try {
      await revertSection(updateId, 'new item');
      setSectionStatus(prev => ({ ...prev, newItems: 'idle' }));
      toast.success('New items reverted.');
    } catch (err) {
      toast.error('Failed to revert new items.');
    } finally {
      setIsReverting(prev => ({ ...prev, newItems: false }));
    }
  };

  // Export New Items to CSV
  const handleExportNewItemsCsv = () => {
    if (segregatedData.newItems.length === 0) return;
    const headers = ['Item Code', 'Item Name', 'Brand', 'Price'];
    const rows = segregatedData.newItems.map(item => [
      `"${item.item_code}"`,
      `"${(item.item_name || '').replace(/"/g, '""')}"`,
      `"${(item.brand || '').replace(/"/g, '""')}"`,
      item.new_price
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,' +
      [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `New_Items_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast.success('Downloaded new items CSV.');
  };

  // Are all three sections resolved?
  const canPushAll = useMemo(() => {
    const s = sectionStatus.safe !== 'idle' || segregatedData.safe.length === 0;
    const c = sectionStatus.conflicting !== 'idle' || segregatedData.conflicting.length === 0;
    const n = sectionStatus.newItems !== 'idle' || segregatedData.newItems.length === 0;
    return s && c && n && (
      sectionStatus.safe === 'staged' ||
      sectionStatus.conflicting === 'staged' ||
      sectionStatus.newItems === 'staged'
    );
  }, [sectionStatus, segregatedData]);

  // Push All to Database
  const handlePushAll = async () => {
    if (!updateId || !canPushAll) return;
    setIsSubmittingPush(true);
    try {
      const result = await pushAllUpdates(updateId);
      setPushResult(result);
      setCurrentStage(3);
      toast.success(`Pushed updates successfully! Applied ${result.total_count || 0} items.`);
    } catch (err) {
      console.error(err);
      toast.error('Push failed: ' + (err.message || 'Database transaction error.'));
    } finally {
      setIsSubmittingPush(false);
    }
  };

  return (
    <div className="w-full h-full overflow-y-auto min-h-0 p-3 sm:p-6 pb-28 custom-scrollbar">
      <div className="w-full space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b pb-4">
        <div className="flex items-center gap-3">
          <button
            onClick={() => {
              if (currentStage === 2) {
                setCurrentStage(1);
              } else {
                navigate('/ims/master');
              }
            }}
            className="p-2 hover:bg-slate-100 rounded-lg text-slate-650 transition cursor-pointer"
            title={currentStage === 2 ? "Back to Stage 1: Import & Map" : "Back to Item Master"}
          >
            <ArrowLeft size={20} />
          </button>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
              Bulk Price Update
            </h1>
            <p className="text-xs sm:text-sm text-slate-500">
              Upload supplier price lists (CSV, Excel, PDF), review changes, and safely update rates.
            </p>
          </div>
        </div>

        {/* View Previous Updates Button (shown only on File Import tab) */}
        {activeModeTab !== 'direct' && (
          <button
            onClick={handleOpenHistoryModal}
            className="flex items-center gap-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold px-4 py-2.5 rounded-xl shadow-md transition active:scale-95 border border-slate-700 hover:shadow-lg"
            title="View Previous Price Updates"
          >
            <History size={16} className="text-sky-400" />
            <span>View Previous Updates</span>
          </button>
        )}
      </div>

      {/* Top Mode Switcher: Direct Bulk Update vs File Import */}
      <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl w-fit text-xs font-bold">
        <button
          type="button"
          onClick={() => setActiveModeTab('direct')}
          className={`px-4 py-2 rounded-lg transition cursor-pointer ${
            activeModeTab === 'direct'
              ? 'bg-white text-sky-700 shadow-sm ring-1 ring-slate-200'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Direct Bulk Update (Brand / % / Manual)
        </button>
        <button
          type="button"
          onClick={() => setActiveModeTab('file')}
          className={`px-4 py-2 rounded-lg transition cursor-pointer ${
            activeModeTab === 'file'
              ? 'bg-white text-sky-700 shadow-sm ring-1 ring-slate-200'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          File Import (CSV / Excel / PDF)
        </button>
      </div>

      {activeModeTab === 'direct' ? (
        <DirectBulkPriceTab />
      ) : (
        <>
      {/* Procedure Progress Pills & Interactive Tab Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl text-xs font-semibold">
          {/* Tab 1: Import & Map */}
          <button
            type="button"
            onClick={() => setCurrentStage(1)}
            disabled={currentStage === 3}
            className={`px-3 py-1.5 rounded-lg transition flex items-center gap-1.5 cursor-pointer ${
              currentStage === 1
                ? 'bg-white text-sky-700 shadow-sm font-black ring-1 ring-slate-200'
                : hasReachedStage2
                ? 'text-slate-700 hover:text-slate-900 hover:bg-white/70 font-bold'
                : 'text-slate-500 hover:text-slate-800'
            }`}
            title="Switch to Tab 1: Import & Map (view extracted tables & mappings)"
          >
            <span>1. Import & Map</span>
          </button>

          <ArrowRight size={14} className="text-slate-400" />

          {/* Tab 2: Review & Stage */}
          <button
            type="button"
            onClick={() => {
              if (hasReachedStage2) {
                setCurrentStage(2);
              }
            }}
            disabled={!hasReachedStage2 || currentStage === 3}
            className={`px-3 py-1.5 rounded-lg transition flex items-center gap-1.5 ${
              currentStage === 2
                ? 'bg-white text-sky-700 shadow-sm font-black ring-1 ring-slate-200'
                : hasReachedStage2
                ? 'text-slate-700 hover:text-slate-900 hover:bg-white/70 font-bold cursor-pointer'
                : 'text-slate-400 cursor-not-allowed opacity-60'
            }`}
            title={hasReachedStage2 ? "Switch to Tab 2: Review & Stage" : "Proceed to Review from Stage 1 to unlock"}
          >
            <span>2. Review & Stage</span>
            {hasReachedStage2 && (
              <span className="w-2 h-2 rounded-full bg-emerald-500" title="Review data ready" />
            )}
          </button>

          <ArrowRight size={14} className="text-slate-400" />

          {/* Tab 3: Done */}
          <span className={`px-3 py-1.5 rounded-lg transition ${currentStage === 3 ? 'bg-white text-emerald-600 shadow-sm font-bold' : 'text-slate-400'}`}>
            3. Done
          </span>
        </div>

        {/* Quick Tab Switch Pill when in Stage 1 (and Stage 2 is already reached) */}
        {currentStage === 1 && hasReachedStage2 && (
          <button
            type="button"
            onClick={() => setCurrentStage(2)}
            className="flex items-center gap-2 text-xs font-bold text-sky-700 hover:text-sky-900 bg-sky-50 hover:bg-sky-100 border border-sky-300 px-3.5 py-1.5 rounded-xl transition shadow-2xs cursor-pointer active:scale-95"
            title="Switch back to Tab 2: Review & Stage"
          >
            <span>Switch to Review & Stage</span>
            <ArrowRight size={14} />
          </button>
        )}

        {/* Quick Tab Switch Pill when in Stage 2 */}
        {currentStage === 2 && (
          <button
            type="button"
            onClick={() => setCurrentStage(1)}
            className="flex items-center gap-2 text-xs font-bold text-sky-700 hover:text-sky-900 bg-sky-50 hover:bg-sky-100 border border-sky-300 px-3.5 py-1.5 rounded-xl transition shadow-2xs cursor-pointer active:scale-95"
            title="Switch to Tab 1 to inspect the raw extracted table and mappings"
          >
            <ArrowLeft size={14} />
            <span>Switch to Extracted Table ({normalizedRows.length} rows)</span>
          </button>
        )}
      </div>

      {/* Active Session Warning Banner */}
      {activeTracker && currentStage === 1 && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-amber-900 shadow-sm">
          <div className="flex items-center gap-3">
            <AlertTriangle className="text-amber-600 flex-shrink-0" size={24} />
            <div>
              <p className="font-bold text-sm">Active Update Session in Progress</p>
              <p className="text-xs text-amber-700">
                A previous update for <b>"{activeTracker.file_name}"</b> was left uncompleted. You must discard it to start a new upload.
              </p>
            </div>
          </div>
          <button
            onClick={handleDiscardActiveTracker}
            className="flex items-center gap-1.5 bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold px-3 py-2 rounded-xl transition shadow-sm whitespace-nowrap"
          >
            <Trash2 size={14} /> Discard Previous Session
          </button>
        </div>
      )}

      {/* ============================================================ */}
      {/* STAGE 1: IMPORT AND EXTRACTION                               */}
      {/* ============================================================ */}
      {currentStage === 1 && (
        <div className="space-y-5">


          {/* PDF Page Range Configuration */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <span className="text-xs font-bold text-slate-800 uppercase tracking-wider block">
                  PDF Page Range
                </span>
                <span className="text-[11px] text-slate-500 font-medium">
                  Enter the page range to be parsed (e.g. From: 60 To: 61, or leave blank to parse all)
                </span>
              </div>
              <div className="flex items-center gap-3">
                <div className="flex items-center gap-1.5">
                  <label htmlFor="parse-from-page" className="text-xs font-bold text-slate-600">From:</label>
                  <input
                    type="number"
                    id="parse-from-page"
                    min="1"
                    placeholder="1"
                    value={parseFromPage}
                    onChange={(e) => setParseFromPage(e.target.value)}
                    disabled={fileProcessing}
                    className="w-20 px-2.5 py-1.5 text-xs font-bold text-slate-900 bg-slate-50 border border-slate-300 rounded-xl focus:ring-2 focus:ring-sky-500 focus:bg-white transition"
                  />
                </div>
                <div className="flex items-center gap-1.5">
                  <label htmlFor="parse-to-page" className="text-xs font-bold text-slate-600">To:</label>
                  <input
                    type="number"
                    id="parse-to-page"
                    min="1"
                    placeholder="End"
                    value={parseToPage}
                    onChange={(e) => setParseToPage(e.target.value)}
                    disabled={fileProcessing}
                    className="w-20 px-2.5 py-1.5 text-xs font-bold text-slate-900 bg-slate-50 border border-slate-300 rounded-xl focus:ring-2 focus:ring-sky-500 focus:bg-white transition"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Top Upload Zone (When No File) OR Compact File Info Bar (When File Uploaded) */}
          {!file || normalizedRows.length === 0 ? (
            <div className="bg-white border-2 border-dashed border-slate-300 rounded-2xl p-6 sm:p-8 text-center hover:border-sky-500 transition-colors shadow-xs">
              <input
                type="file"
                id="price-list-upload"
                accept=".csv,.tsv,.xlsx,.xls,.pdf"
                onChange={handleFileChange}
                disabled={fileProcessing || (activeTracker && !updateId)}
                className="hidden"
              />
              <label
                htmlFor="price-list-upload"
                className={`flex flex-col items-center justify-center cursor-pointer ${
                  fileProcessing || (activeTracker && !updateId) ? 'opacity-50 cursor-not-allowed' : ''
                }`}
              >
                <div className="w-14 h-14 bg-sky-50 text-sky-600 rounded-2xl flex items-center justify-center mb-3 shadow-inner">
                  {fileProcessing ? (
                    <RefreshCw className="animate-spin" size={28} />
                  ) : parserMode === 'groq' ? (
                    <Bot size={28} className="text-indigo-600" />
                  ) : (
                    <Upload size={28} />
                  )}
                </div>
                <p className="text-base font-bold text-slate-900">
                  {fileProcessing && aiProgress ? aiProgress.status : 'Click or drag price list here'}
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  Supports CSV, Excel (.xlsx/.xls), and tabular PDF documents (hundreds of pages supported)
                </p>
                {aiProgress && (
                  <p className="text-xs text-indigo-600 font-bold mt-2 animate-pulse">
                    {aiProgress.status} (Page {aiProgress.current} of {aiProgress.total})
                  </p>
                )}
                {pdfProgress && (
                  <p className="text-xs text-sky-600 font-semibold mt-2">
                    Parsing PDF page {pdfProgress.current} of {pdfProgress.total}...
                  </p>
                )}
              </label>
            </div>
          ) : (
            <div className="bg-white border border-slate-300 rounded-2xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-xs">
              <div className="flex items-center gap-3">
                <div className={`w-11 h-11 rounded-xl flex items-center justify-center flex-shrink-0 shadow-inner ${
                  parserMode === 'groq' ? 'bg-indigo-100 text-indigo-700' : 'bg-sky-100 text-sky-700'
                }`}>
                  {parserMode === 'groq' ? <Bot size={22} /> : <FileSpreadsheet size={22} />}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-extrabold text-slate-900">
                      {file.name}
                    </span>
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                      {(file.size / (1024 * 1024)).toFixed(2)} MB
                    </span>
                    
                  </div>
                  <p className="text-xs text-slate-600 font-medium mt-0.5">
                    Extracted <b className="text-slate-900">{normalizedRows.length}</b> total rows with <b className="text-slate-900">{normalizedHeaders.length}</b> detected columns
                  </p>
                  {aiProgress && (
                    <p className="text-xs text-indigo-600 font-bold mt-1 animate-pulse">
                      {aiProgress.status}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">


                <input
                  type="file"
                  id="price-list-upload-replace"
                  accept=".csv,.tsv,.xlsx,.xls,.pdf"
                  onChange={handleFileChange}
                  disabled={fileProcessing || (activeTracker && !updateId)}
                  className="hidden"
                />
                <label
                  htmlFor="price-list-upload-replace"
                  className="cursor-pointer text-xs font-bold text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 border border-slate-300 px-4 py-2 rounded-xl transition shadow-2xs"
                >
                  Change File
                </label>
              </div>
            </div>
          )}

          {/* Configuration, Column Mapping & Data Verification Card */}
          {normalizedRows.length > 0 && (
            <div className="bg-white border border-slate-300 rounded-2xl p-5 sm:p-6 space-y-5 shadow-xs">
              {/* Header Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
                <div className="flex items-center gap-2">
                  <span className="font-extrabold text-slate-900 text-sm sm:text-base">
                    Column Mapping & Verification
                  </span>
                  <span className="text-xs text-slate-500 font-medium">
                    ({normalizedRows.length} rows loaded)
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  {/* Sheet Selector (for Excel) */}
                  {sheetList.length > 1 && (
                    <div className="flex items-center gap-1.5 text-xs">
                      <span className="font-bold text-slate-700">Sheet:</span>
                      <select
                        value={selectedSheet}
                        onChange={(e) => handleSheetChange(e.target.value)}
                        className="bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-1 text-slate-900 font-bold focus:outline-none focus:ring-2 focus:ring-sky-500"
                      >
                        {sheetList.map(s => (
                          <option key={s} value={s}>{s}</option>
                        ))}
                      </select>
                    </div>
                  )}

                  {/* Header Row Index Selector */}
                  {rawRows.length > 0 && (
                    <div className="flex items-center gap-1.5 text-xs">
                      <span className="font-bold text-slate-700">Header Row:</span>
                      <select
                        value={headerRowIdx}
                        onChange={(e) => handleHeaderRowChange(Number(e.target.value))}
                        className="bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-1 text-slate-900 font-bold focus:outline-none focus:ring-2 focus:ring-sky-500"
                      >
                        {rawRows.slice(0, 10).map((_, idx) => (
                          <option key={idx} value={idx}>Row {idx + 1}</option>
                        ))}
                      </select>
                    </div>
                  )}

                  <button
                    onClick={() => runColumnGuess(normalizedHeaders, normalizedRows.slice(0, 10).map(r => r.row_data))}
                    disabled={isGuessingColumns}
                    className="text-xs text-sky-700 hover:text-sky-900 font-bold flex items-center gap-1.5 bg-sky-50 hover:bg-sky-100 px-3 py-1.5 rounded-lg border border-sky-200 transition"
                  >
                    <RefreshCw size={12} className={isGuessingColumns ? 'animate-spin' : ''} />
                    Re-guess with AI
                  </button>
                </div>
              </div>



              {/* Red Warning Banner for Required Column Selection */}
              <div className="bg-red-50 border-2 border-red-300 rounded-xl p-4 flex items-start gap-3 shadow-xs">
                <AlertCircle className="text-red-600 flex-shrink-0 mt-0.5" size={20} />
                <div className="space-y-1">
                  <h4 className="text-xs font-black uppercase tracking-wider text-red-800">
                    Important: Mandatory Column Selection
                  </h4>
                  <p className="text-xs text-red-950 font-medium leading-relaxed">
                    Please ensure that <span className="font-black underline text-red-700">Item Code / SKU</span> and <span className="font-black underline text-red-700">New Price / MRP</span> are selected from the dropdowns below to match the columns in your file. Correct mapping is required to match your catalog and update rates accurately.
                  </p>
                </div>
              </div>

              {/* Column Mapping Selectors */}
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  {/* Item Code Mapping */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-900 flex items-center justify-between">
                      <span>Item Code / SKU <span className="text-red-600 font-black">*</span></span>
                      {!columnMapping.item_code_col && (
                        <span className="text-[11px] text-red-600 font-bold">Required</span>
                      )}
                    </label>
                    <select
                      value={columnMapping.item_code_col}
                      onChange={(e) => {
                        setColumnMapping(prev => ({ ...prev, item_code_col: e.target.value }));
                        setIsMappingConfirmed(false);
                      }}
                      className={`w-full rounded-xl px-3 py-2 text-xs font-bold focus:ring-2 focus:ring-sky-500 focus:outline-none transition ${
                        !columnMapping.item_code_col
                          ? 'bg-red-50 border-2 border-red-400 text-red-900'
                          : 'bg-white border-2 border-slate-300 text-slate-900'
                      }`}
                    >
                      <option value="">-- Select Column (Required) --</option>
                      {normalizedHeaders.map(h => (
                        <option key={h} value={h}>{h}</option>
                      ))}
                    </select>
                  </div>

                  {/* Item Name / Description Mapping */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-900">
                      Item Name / Description (Optional)
                    </label>
                    <select
                      value={columnMapping.item_name_col}
                      onChange={(e) => {
                        setColumnMapping(prev => ({ ...prev, item_name_col: e.target.value }));
                        setIsMappingConfirmed(false);
                      }}
                      className="w-full bg-white border-2 border-slate-300 rounded-xl px-3 py-2 text-xs font-bold text-slate-900 focus:ring-2 focus:ring-sky-500 focus:outline-none"
                    >
                      <option value="">-- Optional --</option>
                      {normalizedHeaders.map(h => (
                        <option key={h} value={h}>{h}</option>
                      ))}
                    </select>
                  </div>

                  {/* Price Mapping */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-900 flex items-center justify-between">
                      <span>New Price / MRP <span className="text-red-600 font-black">*</span></span>
                      {!columnMapping.price_col && (
                        <span className="text-[11px] text-red-600 font-bold">Required</span>
                      )}
                    </label>
                    <select
                      value={columnMapping.price_col}
                      onChange={(e) => {
                        setColumnMapping(prev => ({ ...prev, price_col: e.target.value }));
                        setIsMappingConfirmed(false);
                      }}
                      className={`w-full rounded-xl px-3 py-2 text-xs font-bold focus:ring-2 focus:ring-sky-500 focus:outline-none transition ${
                        !columnMapping.price_col
                          ? 'bg-red-50 border-2 border-red-400 text-red-900'
                          : 'bg-white border-2 border-slate-300 text-slate-900'
                      }`}
                    >
                      <option value="">-- Select Column (Required) --</option>
                      {normalizedHeaders.map(h => (
                        <option key={h} value={h}>{h}</option>
                      ))}
                    </select>
                  </div>

                  {/* Brand Mapping */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-900">
                      Brand Column (Optional)
                    </label>
                    <select
                      value={columnMapping.brand_col}
                      onChange={(e) => {
                        setColumnMapping(prev => ({ ...prev, brand_col: e.target.value }));
                        setIsMappingConfirmed(false);
                      }}
                      className="w-full bg-white border-2 border-slate-300 rounded-xl px-3 py-2 text-xs font-bold text-slate-900 focus:ring-2 focus:ring-sky-500 focus:outline-none"
                    >
                      <option value="">-- None (Apply Default) --</option>
                      {normalizedHeaders.map(h => (
                        <option key={h} value={h}>{h}</option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Default Brand Input if no brand mapped */}
                {!columnMapping.brand_col && (
                  <div className="pt-1">
                    <label className="text-xs font-bold text-slate-700 block mb-1">
                      Apply this brand to all new items (optional):
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. Kohler, TOTO, Grohe..."
                      value={defaultBrand}
                      onChange={(e) => setDefaultBrand(e.target.value)}
                      className="w-full max-w-sm bg-white border-2 border-slate-300 rounded-xl px-3 py-2 text-xs font-bold text-slate-900 focus:ring-2 focus:ring-sky-500 focus:outline-none"
                    />
                  </div>
                )}
              </div>

              {/* Confirmation Checkbox & Proceed Action Bar (Placed Directly Below Column Selectors for Immediate Visibility) */}
              <div className="bg-slate-50 border-2 border-slate-300 rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-xs">
                <div className="space-y-1">
                  <label className={`flex items-center gap-3 select-none ${(!columnMapping.item_code_col || !columnMapping.price_col) ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'}`}>
                    <input
                      type="checkbox"
                      id="confirm-mapping"
                      checked={isMappingConfirmed}
                      disabled={!columnMapping.item_code_col || !columnMapping.price_col}
                      onChange={(e) => setIsMappingConfirmed(e.target.checked)}
                      className="w-5 h-5 text-sky-600 rounded border-2 border-slate-400 focus:ring-sky-500 cursor-pointer disabled:cursor-not-allowed"
                    />
                    <span className="text-xs sm:text-sm font-black text-slate-900">
                      I have checked the column mappings are correct
                    </span>
                  </label>
                  
                  {(!columnMapping.item_code_col || !columnMapping.price_col) ? (
                    <p className="text-xs text-red-600 font-bold ml-8">
                      ⚠️ Please select both Item Code and New Price columns above to enable this verification checkbox.
                    </p>
                  ) : !isMappingConfirmed ? (
                    <p className="text-xs text-amber-700 font-bold ml-8">
                      👉 Please check the box above to confirm your mappings and enable Proceed to Review.
                    </p>
                  ) : (
                    <p className="text-xs text-emerald-700 font-bold ml-8 flex items-center gap-1">
                      <Check size={14} className="text-emerald-600" /> Mappings confirmed. You can now proceed to review.
                    </p>
                  )}
                </div>

                <button
                  onClick={handleProceedToSegregation}
                  disabled={isSegregating || !columnMapping.item_code_col || !columnMapping.price_col || !isMappingConfirmed}
                  className={`flex items-center gap-2 font-bold text-xs sm:text-sm px-6 py-3 rounded-xl shadow-md transition active:scale-95 whitespace-nowrap ${
                    isMappingConfirmed && columnMapping.item_code_col && columnMapping.price_col && !isSegregating
                      ? 'bg-sky-600 hover:bg-sky-700 text-white cursor-pointer shadow-sky-200'
                      : 'bg-slate-200 text-slate-400 border border-slate-300 cursor-not-allowed opacity-60'
                  }`}
                >
                  {isSegregating ? (
                    <>
                      <RefreshCw className="animate-spin" size={16} /> Segregating items...
                    </>
                  ) : (
                    <>
                      Proceed to Review <ArrowRight size={16} />
                    </>
                  )}
                </button>
              </div>

              {/* Data Preview (First 20 Rows) - Scrollable downwards */}
              <div className="space-y-2 pt-2 border-t border-slate-200">
                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-xs font-black uppercase tracking-wider text-slate-800">
                      Data Preview (First 20 Rows)
                    </span>
                    <p className="text-[11px] text-slate-500 font-medium">
                      Mapped Item Code and Price columns are highlighted. Scroll downwards or sideways to inspect.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 text-xs font-bold text-slate-700">
                    <span>Page {previewPage} of {Math.ceil(Math.min(normalizedRows.length, 100) / previewPageSize)}</span>
                    <button
                      disabled={previewPage === 1}
                      onClick={() => setPreviewPage(p => Math.max(1, p - 1))}
                      className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 disabled:opacity-40 transition"
                      title="Previous 20 Rows"
                    >
                      <ChevronLeft size={16} />
                    </button>
                    <button
                      disabled={previewPage >= Math.ceil(Math.min(normalizedRows.length, 100) / previewPageSize)}
                      onClick={() => setPreviewPage(p => p + 1)}
                      className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 disabled:opacity-40 transition"
                      title="Next 20 Rows"
                    >
                      <ChevronRight size={16} />
                    </button>
                  </div>
                </div>

                <div className="border border-slate-300 rounded-xl overflow-auto max-h-[360px] shadow-2xs">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="bg-slate-100 border-b-2 border-slate-300 text-slate-900 font-black uppercase tracking-wider text-[11px] sticky top-0 z-10">
                      <tr>
                        <th className="px-3.5 py-2.5 w-12 text-slate-500 bg-slate-100">#</th>
                        {normalizedHeaders.map(h => (
                          <th
                            key={h}
                            className={`px-3.5 py-2.5 whitespace-nowrap ${
                              h === columnMapping.item_code_col ? 'bg-sky-100 text-sky-950 font-black border-x border-sky-300' :
                              h === columnMapping.price_col ? 'bg-emerald-100 text-emerald-950 font-black border-x border-emerald-300' :
                              'bg-slate-100 text-slate-800'
                            }`}
                          >
                            {h}
                            {h === columnMapping.item_code_col && ' (Item Code)'}
                            {h === columnMapping.price_col && ' (Price)'}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 bg-white">
                      {normalizedRows
                        .slice((previewPage - 1) * previewPageSize, previewPage * previewPageSize)
                        .map((row, idx) => (
                          <tr key={idx} className="hover:bg-slate-50 transition">
                            <td className="px-3.5 py-2.5 text-slate-500 font-mono font-bold">{row.raw_line}</td>
                            {normalizedHeaders.map(h => (
                              <td
                                key={h}
                                className={`px-3.5 py-2.5 whitespace-nowrap font-mono text-xs font-semibold ${
                                  h === columnMapping.item_code_col ? 'bg-sky-50/70 text-sky-950 font-bold border-x border-sky-100' :
                                  h === columnMapping.price_col ? 'bg-emerald-50/70 text-emerald-950 font-bold border-x border-emerald-100' :
                                  'text-slate-900'
                                }`}
                              >
                                {row.row_data[h] || '-'}
                              </td>
                            ))}
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>

                {/* Secondary Proceed Button at the bottom of the table as well */}
                <div className="flex justify-end pt-3">
                  <button
                    onClick={handleProceedToSegregation}
                    disabled={isSegregating || !columnMapping.item_code_col || !columnMapping.price_col || !isMappingConfirmed}
                    className={`flex items-center gap-2 font-bold text-xs px-5 py-2.5 rounded-xl shadow-sm transition active:scale-95 whitespace-nowrap ${
                      isMappingConfirmed && columnMapping.item_code_col && columnMapping.price_col && !isSegregating
                        ? 'bg-sky-600 hover:bg-sky-700 text-white cursor-pointer'
                        : 'bg-slate-200 text-slate-400 border border-slate-300 cursor-not-allowed opacity-60'
                    }`}
                  >
                    {isSegregating ? (
                      <>
                        <RefreshCw className="animate-spin" size={14} /> Segregating...
                      </>
                    ) : (
                      <>
                        Proceed to Review <ArrowRight size={14} />
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ============================================================ */}
      {/* STAGE 2: SEGREGATION & STAGING                               */}
      {/* ============================================================ */}
      {currentStage === 2 && (
        <div className="space-y-6">
          {/* Stage 2 Header with Back Navigation & Data Status */}
          <div className="bg-white border-2 border-slate-200 rounded-2xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-xs">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setCurrentStage(1)}
                className="flex items-center gap-2 text-xs font-black text-sky-700 hover:text-sky-900 bg-sky-50 hover:bg-sky-100 border border-sky-300 px-4 py-2.5 rounded-xl transition shadow-xs active:scale-95 cursor-pointer"
              >
                <ArrowLeft size={16} />
                <span>Back to Stage 1 (View Extracted Tables)</span>
              </button>
              <div className="text-xs text-slate-700 font-semibold">
                <span>File: <b className="text-slate-900">{file?.name || 'Uploaded File'}</b></span>
                <span className="mx-2 text-slate-300">|</span>
                <span className="text-emerald-700 font-extrabold">{normalizedRows.length} extracted rows retained</span>
              </div>
            </div>
            <span className="text-[11px] font-bold text-slate-500 bg-slate-100 px-3 py-1.5 rounded-lg border border-slate-200">
              💡 Extracted data is retained on client side until updates are committed
            </span>
          </div>

          {/* Step-by-Step Instruction Banner */}
          <div className="bg-gradient-to-r from-sky-50 via-indigo-50 to-slate-50 border-2 border-sky-200 rounded-2xl p-5 shadow-xs space-y-3">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-sky-600 text-white flex items-center justify-center font-bold flex-shrink-0 shadow-inner">
                <Info size={20} />
              </div>
              <div>
                <h3 className="text-sm sm:text-base font-extrabold text-slate-900">
                  Review & Stage Instructions: 2-Step Approval Process
                </h3>
                <p className="text-xs text-slate-700 font-medium">
                  To protect your catalog, price updates must be reviewed and staged individually before committing to the database.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
              <div className="bg-white border border-sky-200 rounded-xl p-3.5 flex items-start gap-3 shadow-2xs">
                <div className="w-6 h-6 rounded-full bg-sky-600 text-white text-xs font-black flex items-center justify-center flex-shrink-0 mt-0.5">
                  1
                </div>
                <div className="space-y-0.5">
                  <p className="text-xs font-bold text-slate-900">
                    Step 1: Stage or Skip Each Category Individually
                  </p>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Look at each card below. Click <b className="text-emerald-700 font-extrabold">"Stage Updates"</b> to approve that group, or <b className="text-slate-700 font-extrabold">"Skip"</b> to bypass it.
                  </p>
                </div>
              </div>

              <div className="bg-white border border-emerald-200 rounded-xl p-3.5 flex items-start gap-3 shadow-2xs">
                <div className="w-6 h-6 rounded-full bg-emerald-600 text-white text-xs font-black flex items-center justify-center flex-shrink-0 mt-0.5">
                  2
                </div>
                <div className="space-y-0.5">
                  <p className="text-xs font-bold text-slate-900">
                    Step 2: Final Commit ("Push All Updates")
                  </p>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Once all 3 categories above are staged or skipped, the green <b className="text-emerald-700 font-extrabold">"Push All Updates"</b> button below will unlock.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Summary Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Card 1: Safe Items */}
            <div className={`bg-white border-2 rounded-2xl p-5 space-y-4 shadow-sm flex flex-col justify-between transition ${
              sectionStatus.safe === 'staged' ? 'border-emerald-300 ring-2 ring-emerald-100' :
              sectionStatus.safe === 'skipped' ? 'border-slate-200 opacity-80' :
              'border-amber-300 ring-2 ring-amber-100/60'
            }`}>
              <div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-emerald-700 font-bold text-sm">
                    <CheckCircle2 size={18} />
                    <span>Safe to Update</span>
                  </div>
                  {sectionStatus.safe === 'idle' ? (
                    <span className="text-[10px] px-2 py-0.5 rounded-full font-black uppercase tracking-wider bg-amber-100 text-amber-900 border border-amber-300 animate-pulse">
                      ⚠️ Action Needed
                    </span>
                  ) : sectionStatus.safe === 'staged' ? (
                    <span className="text-[10px] px-2.5 py-0.5 rounded-full font-black uppercase tracking-wider bg-emerald-100 text-emerald-800 border border-emerald-300">
                      ✓ Staged & Ready
                    </span>
                  ) : (
                    <span className="text-[10px] px-2.5 py-0.5 rounded-full font-bold uppercase tracking-wider bg-slate-100 text-slate-600 border border-slate-300">
                      Skipped
                    </span>
                  )}
                </div>
                <div className="mt-3">
                  <span className="text-3xl font-black text-slate-900">
                    {segregatedData.safe.length}
                  </span>
                  <span className="text-xs text-slate-600 font-bold ml-1.5">items</span>
                </div>
                <p className="text-xs text-slate-700 font-medium mt-1">
                  Item codes already exist in DB with a single unambiguous price in file.
                </p>
              </div>

              <div>
                {sectionStatus.safe === 'idle' && (
                  <p className="text-[11px] text-amber-800 font-bold mb-2">
                    👉 Click "Stage Updates" below to approve
                  </p>
                )}
                <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                  {sectionStatus.safe === 'idle' ? (
                    <>
                      <button
                        onClick={handleStageSafe}
                        disabled={segregatedData.safe.length === 0 || isStaging.safe}
                        className="flex-1 flex items-center justify-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold py-2.5 rounded-xl transition shadow-sm disabled:opacity-50 active:scale-95 cursor-pointer"
                      >
                        {isStaging.safe ? (
                          <>
                            <RefreshCw className="animate-spin" size={14} /> Staging Updates...
                          </>
                        ) : (
                          'Stage Updates'
                        )}
                      </button>
                      <button
                        onClick={handleSkipSafe}
                        className="px-4 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold py-2.5 rounded-xl transition border border-slate-200"
                      >
                        Skip
                      </button>
                    </>
                  ) : (
                    <button
                      onClick={handleRevertSafe}
                      disabled={isReverting.safe}
                      className="flex-1 flex items-center justify-center gap-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold py-2.5 rounded-xl transition disabled:opacity-50 border border-slate-200"
                    >
                      {isReverting.safe ? (
                        <>
                          <RefreshCw className="animate-spin" size={14} /> Reverting...
                        </>
                      ) : (
                        'Revert Stage'
                      )}
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Card 2: Conflicting Items */}
            <div className={`bg-white border-2 rounded-2xl p-5 space-y-4 shadow-sm flex flex-col justify-between transition ${
              sectionStatus.conflicting === 'staged' ? 'border-amber-300 ring-2 ring-amber-100' :
              sectionStatus.conflicting === 'skipped' ? 'border-slate-200 opacity-80' :
              segregatedData.conflicting.length > 0 ? 'border-amber-300 ring-2 ring-amber-100/60' : 'border-slate-200'
            }`}>
              <div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-amber-700 font-bold text-sm">
                    <AlertTriangle size={18} />
                    <span>Conflicting Codes</span>
                  </div>
                  {segregatedData.conflicting.length === 0 ? (
                    <span className="text-[10px] px-2 py-0.5 rounded-full font-bold uppercase tracking-wider bg-slate-100 text-slate-600 border border-slate-200">
                      ✓ 0 (Auto-Resolved)
                    </span>
                  ) : sectionStatus.conflicting === 'idle' ? (
                    <span className="text-[10px] px-2 py-0.5 rounded-full font-black uppercase tracking-wider bg-amber-100 text-amber-900 border border-amber-300 animate-pulse">
                      ⚠️ Action Needed
                    </span>
                  ) : sectionStatus.conflicting === 'staged' ? (
                    <span className="text-[10px] px-2.5 py-0.5 rounded-full font-black uppercase tracking-wider bg-emerald-100 text-emerald-800 border border-emerald-300">
                      ✓ Staged
                    </span>
                  ) : (
                    <span className="text-[10px] px-2.5 py-0.5 rounded-full font-bold uppercase tracking-wider bg-slate-100 text-slate-600 border border-slate-200">
                      Skipped
                    </span>
                  )}
                </div>
                <div className="mt-3">
                  <span className="text-3xl font-black text-slate-900">
                    {segregatedData.conflicting.length}
                  </span>
                  <span className="text-xs text-slate-600 font-bold ml-1.5">codes</span>
                </div>
                <p className="text-xs text-slate-700 font-medium mt-1">
                  Item codes repeating in the file with multiple different prices.
                </p>
              </div>

              <div>
                {segregatedData.conflicting.length === 0 ? (
                  <p className="text-[11px] text-slate-500 font-medium mb-2">
                    No duplicate conflicting codes found in file.
                  </p>
                ) : sectionStatus.conflicting === 'idle' ? (
                  <p className="text-[11px] text-amber-800 font-bold mb-2">
                    👉 Click "Review & Resolve" to choose prices
                  </p>
                ) : null}
                <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                  {sectionStatus.conflicting === 'idle' ? (
                    <>
                      <button
                        onClick={() => setActiveReviewSection('conflicting')}
                        disabled={segregatedData.conflicting.length === 0}
                        className="flex-1 bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold py-2.5 rounded-xl transition shadow-sm disabled:opacity-40 active:scale-95"
                      >
                        Review & Resolve
                      </button>
                      <button
                        onClick={handleSkipConflicting}
                        disabled={segregatedData.conflicting.length === 0}
                        className="px-4 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold py-2.5 rounded-xl transition border border-slate-200 disabled:opacity-40"
                      >
                        Skip
                      </button>
                    </>
                  ) : (
                    <button
                      onClick={handleRevertConflicting}
                      disabled={isReverting.conflicting}
                      className="flex-1 flex items-center justify-center gap-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold py-2.5 rounded-xl transition disabled:opacity-50 border border-slate-200"
                    >
                      {isReverting.conflicting ? (
                        <>
                          <RefreshCw className="animate-spin" size={14} /> Reverting...
                        </>
                      ) : (
                        'Revert Stage'
                      )}
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Card 3: New Items */}
            <div className={`bg-white border-2 rounded-2xl p-5 space-y-4 shadow-sm flex flex-col justify-between transition ${
              sectionStatus.newItems === 'staged' ? 'border-sky-300 ring-2 ring-sky-100' :
              sectionStatus.newItems === 'skipped' ? 'border-slate-200 opacity-80' :
              segregatedData.newItems.length > 0 ? 'border-sky-300 ring-2 ring-sky-100/60' : 'border-slate-200'
            }`}>
              <div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sky-700 font-bold text-sm">
                    <PlusCircle size={18} />
                    <span>New Item Codes</span>
                  </div>
                  {segregatedData.newItems.length === 0 ? (
                    <span className="text-[10px] px-2 py-0.5 rounded-full font-bold uppercase tracking-wider bg-slate-100 text-slate-600 border border-slate-200">
                      ✓ 0 (Auto-Resolved)
                    </span>
                  ) : sectionStatus.newItems === 'idle' ? (
                    <span className="text-[10px] px-2 py-0.5 rounded-full font-black uppercase tracking-wider bg-sky-100 text-sky-900 border border-sky-300 animate-pulse">
                      ⚠️ Action Needed
                    </span>
                  ) : sectionStatus.newItems === 'staged' ? (
                    <span className="text-[10px] px-2.5 py-0.5 rounded-full font-black uppercase tracking-wider bg-emerald-100 text-emerald-800 border border-emerald-300">
                      ✓ Staged
                    </span>
                  ) : (
                    <span className="text-[10px] px-2.5 py-0.5 rounded-full font-bold uppercase tracking-wider bg-slate-100 text-slate-600 border border-slate-200">
                      Skipped
                    </span>
                  )}
                </div>
                <div className="mt-3">
                  <span className="text-3xl font-black text-slate-900">
                    {segregatedData.newItems.length}
                  </span>
                  <span className="text-xs text-slate-600 font-bold ml-1.5">items</span>
                </div>
                <p className="text-xs text-slate-700 font-medium mt-1">
                  Item codes not currently present in the database item master.
                </p>
              </div>

              <div>
                {segregatedData.newItems.length === 0 ? (
                  <p className="text-[11px] text-slate-500 font-medium mb-2">
                    All items in file already exist in database.
                  </p>
                ) : sectionStatus.newItems === 'idle' ? (
                  <p className="text-[11px] text-sky-800 font-bold mb-2">
                    👉 Click "Review & Stage" to inspect new items
                  </p>
                ) : null}
                <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                  {sectionStatus.newItems === 'idle' ? (
                    <>
                      <button
                        onClick={() => setActiveReviewSection('newItems')}
                        disabled={segregatedData.newItems.length === 0}
                        className="flex-1 bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold py-2.5 rounded-xl transition shadow-sm disabled:opacity-40 active:scale-95"
                      >
                        Review & Stage
                      </button>
                      <button
                        onClick={handleSkipNewItems}
                        disabled={segregatedData.newItems.length === 0}
                        className="px-4 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold py-2.5 rounded-xl transition border border-slate-200 disabled:opacity-40"
                      >
                        Skip
                      </button>
                    </>
                  ) : (
                    <button
                      onClick={handleRevertNewItems}
                      disabled={isReverting.newItems}
                      className="flex-1 flex items-center justify-center gap-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold py-2.5 rounded-xl transition disabled:opacity-50 border border-slate-200"
                    >
                      {isReverting.newItems ? (
                        <>
                          <RefreshCw className="animate-spin" size={14} /> Reverting...
                        </>
                      ) : (
                        'Revert Stage'
                      )}
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Excluded Rows Notice */}
          {segregatedData.excluded.length > 0 && (
            <div className="bg-rose-50 border-2 border-rose-200 rounded-2xl p-4 text-xs text-rose-900 space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 font-black">
                  <AlertCircle size={18} className="text-rose-600" />
                  <span>{segregatedData.excluded.length} rows excluded from update (Invalid price, missing code, or footer)</span>
                </div>
                <button
                  onClick={() => setActiveReviewSection(activeReviewSection === 'excluded' ? null : 'excluded')}
                  className="text-rose-700 font-bold underline cursor-pointer"
                >
                  {activeReviewSection === 'excluded' ? 'Hide Excluded Rows' : 'View Excluded Rows'}
                </button>
              </div>

              {activeReviewSection === 'excluded' && (
                <div className="max-h-48 overflow-y-auto border border-rose-200 rounded-xl bg-white mt-2 p-2 divide-y divide-rose-100">
                  {segregatedData.excluded.map((ex, idx) => (
                    <div key={idx} className="py-1.5 flex items-center justify-between text-[11px]">
                      <div>
                        <span className="font-mono text-slate-900 font-bold">{ex.raw_code || '(No Code)'}</span>
                        <span className="text-slate-600 ml-2">{ex.raw_name || ''}</span>
                      </div>
                      <span className="text-rose-600 font-bold">{ex.reason}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Bottom Final Push Bar with Dynamic Status Indicator */}
          <div className="bg-white border-2 border-slate-300 rounded-2xl p-5 sm:p-6 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div>
                <h4 className="font-black text-slate-900 text-sm sm:text-base">
                  Final Step: Commit Updates to Database
                </h4>
                <p className="text-xs text-slate-600 font-medium mt-0.5">
                  Pushes all staged updates into the database inside a single atomic transaction.
                </p>
              </div>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setCurrentStage(1)}
                  className="flex items-center gap-1.5 px-4 py-2.5 text-xs font-bold text-slate-700 hover:text-slate-900 bg-slate-50 hover:bg-slate-100 rounded-xl transition border border-slate-300 cursor-pointer active:scale-95"
                  title="Return to Stage 1 to inspect the raw extracted table and mappings"
                >
                  <ArrowLeft size={14} />
                  <span>Back to Stage 1 (Extracted Table)</span>
                </button>
                <button
                  onClick={handlePushAll}
                  disabled={!canPushAll || isSubmittingPush}
                  className={`flex items-center gap-2 font-black text-xs sm:text-sm px-6 py-2.5 rounded-xl shadow-md transition active:scale-95 whitespace-nowrap ${
                    canPushAll
                      ? 'bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer shadow-emerald-200'
                      : 'bg-slate-200 text-slate-400 border border-slate-300 cursor-not-allowed opacity-60'
                  }`}
                >
                  {isSubmittingPush ? (
                    <>
                      <RefreshCw className="animate-spin" size={16} /> Applying to Database...
                    </>
                  ) : (
                    <>
                      <Check size={16} /> Push All Updates
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Dynamic Status Callout */}
            <div className="pt-3 border-t border-slate-200">
              {!canPushAll ? (
                <div className="flex items-center gap-3 text-xs font-bold text-amber-900 bg-amber-50 border border-amber-300 rounded-xl p-3.5">
                  <AlertTriangle size={18} className="text-amber-600 flex-shrink-0" />
                  <div>
                    <p className="font-black text-amber-900">
                      Push button is currently locked:
                    </p>
                    <p className="text-amber-800 font-medium mt-0.5">
                      Please take action on each category card above by clicking <b>"Stage Updates"</b> or <b>"Skip"</b> before the final commit can be performed.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-3 text-xs font-bold text-emerald-900 bg-emerald-50 border border-emerald-300 rounded-xl p-3.5">
                  <CheckCircle2 size={18} className="text-emerald-600 flex-shrink-0" />
                  <div>
                    <p className="font-black text-emerald-900">
                      All categories staged and ready!
                    </p>
                    <p className="text-emerald-800 font-medium mt-0.5">
                      Click <b>"Push All Updates"</b> on the right to commit all new rates directly into the database.
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* REVIEW MODAL / DRAWER: CONFLICTING CODES                     */}
      {/* ============================================================ */}
      {activeReviewSection === 'conflicting' && typeof document !== 'undefined' && createPortal(
        <div 
          onClick={() => setActiveReviewSection(null)}
          className="fixed inset-0 z-[999999] bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 sm:p-8 animate-in fade-in"
        >
          <div 
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl border border-slate-200 max-w-3xl w-full max-h-[82vh] flex flex-col shadow-2xl overflow-hidden animate-in fade-in zoom-in-95"
          >
            <div className="p-4 sm:p-5 border-b flex items-center justify-between bg-slate-50">
              <div>
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <AlertTriangle className="text-amber-500" size={18} />
                  Review Conflicting Items ({segregatedData.conflicting.length})
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Select which price to apply for each repeating code. Max 1 price selectable per code.
                </p>
              </div>
              <button
                onClick={() => setActiveReviewSection(null)}
                className="p-1.5 hover:bg-slate-200 rounded-lg text-slate-500 transition"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-4 sm:p-5 overflow-y-auto space-y-4 flex-1">
              {segregatedData.conflicting.map((conflict, cIdx) => (
                <div key={cIdx} className="border border-slate-200 rounded-xl p-3.5 space-y-2 bg-slate-50/50">
                  <div className="flex items-center justify-between">
                    <div>
                      <span className="font-mono font-bold text-sm text-slate-900">{conflict.item_code}</span>
                      <span className="text-xs text-slate-600 ml-2">{conflict.item_name}</span>
                    </div>
                    {conflict.db_price !== null && conflict.db_price !== undefined ? (
                      <span className="text-xs text-slate-500">
                        Current DB: <b className="text-slate-800">₹{conflict.db_price}</b>
                      </span>
                    ) : (
                      <span className="text-xs text-sky-600 font-semibold bg-sky-50 px-2 py-0.5 rounded">
                        New Item
                      </span>
                    )}
                  </div>

                  {/* Occurrences Checkbox List */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                    {conflict.occurrences.map((occ, oIdx) => {
                      const isSelected = conflictSelections[conflict.item_code] === oIdx;
                      return (
                        <label
                          key={oIdx}
                          onClick={() => handleConflictSelect(conflict.item_code, oIdx)}
                          className={`flex items-center justify-between p-2.5 rounded-lg border text-xs cursor-pointer transition ${
                            isSelected
                              ? 'bg-amber-50 border-amber-300 text-amber-900 font-bold'
                              : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            <input
                              type="radio"
                              name={`conflict_${conflict.item_code}`}
                              checked={isSelected}
                              onChange={() => {}}
                              className="text-amber-600 focus:ring-amber-500"
                            />
                            <span>Price: <b className="text-sm">₹{occ.price}</b></span>
                          </div>
                          <span className="text-[10px] text-slate-400">
                            Pg {occ.page}, Ln {occ.raw_line}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            <div className="p-4 border-t bg-slate-50 flex items-center justify-between">
              <span className="text-xs text-slate-500">
                {Object.keys(conflictSelections).length} of {segregatedData.conflicting.length} resolved
              </span>
              <div className="flex items-center gap-2">
                <button
                  onClick={handleSkipConflicting}
                  className="px-3 py-2 text-xs font-semibold text-slate-650 hover:bg-slate-200 rounded-xl transition"
                >
                  Skip All Conflicts
                </button>
                <button
                  onClick={handleStageConflicting}
                  disabled={isStaging.conflicting || Object.keys(conflictSelections).length === 0}
                  className="flex items-center gap-1.5 bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold px-4 py-2 rounded-xl shadow-sm transition active:scale-95 disabled:opacity-50"
                >
                  {isStaging.conflicting ? (
                    <>
                      <RefreshCw className="animate-spin" size={14} /> Staging Selected...
                    </>
                  ) : (
                    `Stage Selected (${Object.keys(conflictSelections).length})`
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* ============================================================ */}
      {/* REVIEW MODAL / DRAWER: NEW ITEMS                             */}
      {/* ============================================================ */}
      {activeReviewSection === 'newItems' && typeof document !== 'undefined' && createPortal(
        <div 
          onClick={() => setActiveReviewSection(null)}
          className="fixed inset-0 z-[999999] bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 sm:p-8 animate-in fade-in"
        >
          <div 
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl border border-slate-200 max-w-3xl w-full max-h-[82vh] flex flex-col shadow-2xl overflow-hidden animate-in fade-in zoom-in-95"
          >
            <div className="p-4 sm:p-5 border-b flex items-center justify-between bg-slate-50">
              <div>
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <PlusCircle className="text-sky-500" size={18} />
                  Review New Items ({segregatedData.newItems.length})
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  These item codes do not exist in the database and will be created.
                </p>
              </div>
              <button
                onClick={() => setActiveReviewSection(null)}
                className="p-1.5 hover:bg-slate-200 rounded-lg text-slate-500 transition"
              >
                <X size={18} />
              </button>
            </div>

            {/* Warning Message per Spec */}
            <div className="mx-4 sm:mx-5 mt-4 p-3 bg-amber-50 border border-amber-200 rounded-xl flex items-start gap-2.5 text-xs text-amber-900">
              <ShieldAlert className="text-amber-600 flex-shrink-0 mt-0.5" size={16} />
              <span>
                <b>Important:</b> New items will be created with only <b>ItemCode</b>, <b>ItemName</b>, <b>Brand</b>, and <b>ItmQtyRate</b>. All other fields (stock, UOM, HSN, categories) will remain empty or set to 0.
              </span>
            </div>

            <div className="p-4 sm:p-5 overflow-y-auto space-y-2 flex-1">
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-slate-50 border-b text-slate-600 font-bold">
                    <tr>
                      <th className="px-3 py-2">Code</th>
                      <th className="px-3 py-2">Name</th>
                      <th className="px-3 py-2">Brand</th>
                      <th className="px-3 py-2">Price</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {segregatedData.newItems.slice(0, 100).map((item, idx) => (
                      <tr key={idx} className="hover:bg-slate-50">
                        <td className="px-3 py-1.5 font-mono font-semibold text-slate-900">{item.item_code}</td>
                        <td className="px-3 py-1.5 text-slate-700">{item.item_name}</td>
                        <td className="px-3 py-1.5 text-slate-500">{item.brand || '-'}</td>
                        <td className="px-3 py-1.5 font-bold text-emerald-600">₹{item.new_price}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {segregatedData.newItems.length > 100 && (
                <p className="text-center text-xs text-slate-400">
                  Showing first 100 of {segregatedData.newItems.length} new items. Export CSV to view all.
                </p>
              )}
            </div>

            <div className="p-4 border-t bg-slate-50 flex items-center justify-between">
              <button
                onClick={handleExportNewItemsCsv}
                className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 hover:text-slate-900 bg-white border border-slate-200 px-3 py-2 rounded-xl shadow-sm transition"
              >
                <Download size={14} /> Export CSV
              </button>

              <div className="flex items-center gap-2">
                <button
                  onClick={handleSkipNewItems}
                  className="px-3 py-2 text-xs font-semibold text-slate-650 hover:bg-slate-200 rounded-xl transition"
                >
                  Skip New Items
                </button>
                <button
                  onClick={handleStageNewItems}
                  disabled={isStaging.newItems || segregatedData.newItems.length === 0}
                  className="flex items-center gap-1.5 bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold px-4 py-2 rounded-xl shadow-sm transition active:scale-95 disabled:opacity-50"
                >
                  {isStaging.newItems ? (
                    <>
                      <RefreshCw className="animate-spin" size={14} /> Staging All...
                    </>
                  ) : (
                    `Stage All (${segregatedData.newItems.length})`
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* ============================================================ */}
      {/* STAGE 3: COMPLETION SUMMARY                                  */}
      {/* ============================================================ */}
      {currentStage === 3 && pushResult && (
        <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-4 max-w-xl mx-auto shadow-sm">
          <div className="w-16 h-16 bg-emerald-50 text-emerald-600 rounded-2xl flex items-center justify-center mx-auto shadow-inner">
            <CheckCircle2 size={36} />
          </div>
          <h2 className="text-2xl font-extrabold text-slate-900">
            Price Updates Completed!
          </h2>
          <p className="text-sm text-slate-600">
            All prices and new items have been successfully committed to the database.
          </p>

          <div className="grid grid-cols-2 gap-4 bg-slate-50 border border-slate-100 rounded-xl p-4 text-left">
            <div>
              <span className="text-xs text-slate-400 font-semibold uppercase">Existing Rates Updated</span>
              <p className="text-2xl font-black text-slate-800">{pushResult.updated_count || 0}</p>
            </div>
            <div>
              <span className="text-xs text-slate-400 font-semibold uppercase">New Items Created</span>
              <p className="text-2xl font-black text-emerald-600">{pushResult.inserted_count || 0}</p>
            </div>
          </div>

          <div className="pt-2">
            <button
              onClick={() => navigate('/ims/master')}
              className="bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold px-6 py-2.5 rounded-xl shadow-sm transition active:scale-95"
            >
              Return to Item Master
            </button>
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* VIEW PREVIOUS UPDATES (HISTORY) LARGE MODAL                  */}
      {/* ============================================================ */}
      {isHistoryModalOpen && typeof document !== 'undefined' && createPortal(
        <div 
          onClick={() => setIsHistoryModalOpen(false)}
          className="fixed inset-0 z-[999999] bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 sm:p-8 animate-in fade-in"
        >
          <div 
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl border border-slate-200 w-full max-w-5xl h-[80vh] flex flex-col shadow-2xl overflow-hidden animate-in zoom-in-95"
          >
            {/* Modal Top Header */}
            <div className="p-4 sm:p-5 border-b flex items-center justify-between bg-slate-50">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-sky-100 text-sky-600 flex items-center justify-center">
                  <History size={20} />
                </div>
                <div>
                  <h3 className="text-base sm:text-lg font-bold text-slate-900">
                    Previous Price Updates
                  </h3>
                  <p className="text-xs text-slate-500">
                    History of past price updates, file names, counts, and statuses
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={fetchUpdateHistory}
                  disabled={historyLoading}
                  className="p-2 hover:bg-slate-200 rounded-lg text-slate-600 transition"
                  title="Refresh History"
                >
                  <RefreshCw size={16} className={historyLoading ? 'animate-spin' : ''} />
                </button>
                <button
                  onClick={() => setIsHistoryModalOpen(false)}
                  className="p-2 hover:bg-slate-200 rounded-lg text-slate-600 transition"
                  title="Close"
                >
                  <X size={20} />
                </button>
              </div>
            </div>

            {/* Filter / Search Bar */}
            <div className="px-5 py-3 border-b bg-white flex items-center justify-between gap-4">
              <div className="relative flex-1 max-w-md">
                <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Filter by file name..."
                  value={historySearch}
                  onChange={(e) => setHistorySearch(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-9 pr-4 py-2 text-xs focus:ring-2 focus:ring-sky-500 focus:outline-none"
                />
              </div>
              <span className="text-xs text-slate-500 font-medium">
                Total records: {historyList.length}
              </span>
            </div>

            {/* Modal Table Content */}
            <div className="p-5 overflow-y-auto flex-1">
              {historyLoading ? (
                <div className="flex flex-col items-center justify-center py-20 text-slate-400 space-y-3">
                  <RefreshCw className="animate-spin text-sky-600" size={32} />
                  <p className="text-sm font-semibold">Loading update history...</p>
                </div>
              ) : historyList.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-20 text-slate-400 space-y-2">
                  <FileSpreadsheet size={40} className="text-slate-300" />
                  <p className="text-base font-bold text-slate-700">No previous updates recorded</p>
                  <p className="text-xs text-slate-400">Completed bulk price updates will appear here.</p>
                </div>
              ) : (
                <div className="border border-slate-200 rounded-xl overflow-hidden shadow-sm">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="bg-slate-50 border-b text-slate-600 font-bold uppercase tracking-wider text-[11px]">
                      <tr>
                        <th className="px-4 py-3 w-12 text-slate-400">#</th>
                        <th className="px-4 py-3">File Name</th>
                        <th className="px-4 py-3 text-center">No of Items Updated</th>
                        <th className="px-4 py-3">Date</th>
                        <th className="px-4 py-3 text-center">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {historyList
                        .filter(item => !historySearch || (item.file_name || '').toLowerCase().includes(historySearch.toLowerCase()))
                        .map((record, idx) => (
                          <tr key={record.update_id || idx} className="hover:bg-slate-50/80 transition">
                            <td className="px-4 py-3 text-slate-400 font-mono">{idx + 1}</td>
                            <td className="px-4 py-3 font-semibold text-slate-800 flex items-center gap-2">
                              <FileSpreadsheet size={16} className="text-slate-400 flex-shrink-0" />
                              <span className="truncate max-w-md">{record.file_name || 'Price List Upload'}</span>
                            </td>
                            <td className="px-4 py-3 text-center font-bold text-slate-900">
                              <span className="bg-slate-100 px-3 py-1 rounded-lg">
                                {record.count !== null && record.count !== undefined ? record.count : 0}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                              {record.completed_at || record.created_at ? (
                                new Date(record.completed_at || record.created_at).toLocaleString('en-IN', {
                                  day: '2-digit',
                                  month: 'short',
                                  year: 'numeric',
                                  hour: '2-digit',
                                  minute: '2-digit'
                                })
                              ) : '-'}
                            </td>
                            <td className="px-4 py-3 text-center">
                              <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider ${
                                record.status === 'done'
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  : 'bg-amber-50 text-amber-700 border border-amber-200'
                              }`}>
                                <span className={`w-1.5 h-1.5 rounded-full ${record.status === 'done' ? 'bg-emerald-500' : 'bg-amber-500'}`} />
                                {record.status}
                              </span>
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Modal Bottom Footer */}
            <div className="p-4 border-t bg-slate-50 flex items-center justify-between">
              <span className="text-xs text-slate-500">
                Click anywhere outside or press Close to dismiss.
              </span>
              <button
                onClick={() => setIsHistoryModalOpen(false)}
                className="bg-slate-800 hover:bg-slate-900 text-white text-xs font-semibold px-5 py-2 rounded-xl transition shadow-sm"
              >
                Close
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
        </>
      )}
      </div>
    </div>
  );
}

