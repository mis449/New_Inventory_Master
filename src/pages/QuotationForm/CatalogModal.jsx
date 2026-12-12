// File: Master-System/src/Ims-Inventory-Management-System/src/pages/QuotationForm/CatalogModal.jsx

import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { Search, CameraOff, Plus, Minus, Check, ArrowLeft, Filter, Loader2 } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import useDataStore from '../../store/dataStore';

const PRICE_RANGES = [
  { label: 'Select Price Range', min: null, max: null },
  { label: 'Under ₹1,000', min: 0, max: 1000 },
  { label: '₹1,000 – ₹5,000', min: 1000, max: 5000 },
  { label: '₹5,000 – ₹15,000', min: 5000, max: 15000 },
  { label: '₹15,000 – ₹50,000', min: 15000, max: 50000 },
  { label: '₹50,000 – ₹1,50,000', min: 50000, max: 150000 },
  { label: '₹1,50,000 – ₹5,00,000', min: 150000, max: 500000 },
  { label: 'Above ₹5,00,000', min: 500000, max: null }
];

/* ---------------------------------------------------------------------------
 * Helper: turn a raw list into a sorted, de-duplicated option list with 'All'
 * ------------------------------------------------------------------------- */
const buildOptions = (list) => {
  const cleaned = (list || [])
    .map((v) => (v || '').trim())
    .filter((name) => name && name.toLowerCase() !== 'null' && name !== '-')
    .sort();
  return ['All', ...Array.from(new Set(cleaned))];
};

/* ---------------------------------------------------------------------------
 * Filter dropdown (module-level so it is not re-created on every render)
 * ------------------------------------------------------------------------- */
const FilterSelect = React.memo(function FilterSelect({ value, onChange, options, allLabel, minWidth }) {
  return (
    <div className="relative shrink-0" style={{ minWidth }}>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full appearance-none bg-slate-50 border border-slate-200 rounded-xl pl-7 pr-7 py-1.5 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 text-xs font-semibold text-slate-700 cursor-pointer text-ellipsis overflow-hidden whitespace-nowrap"
      >
        {options.map((opt) => {
          const val = typeof opt === 'string' ? opt : opt.value || opt.label;
          const text = typeof opt === 'string' ? (opt === 'All' ? allLabel : opt) : opt.label;
          const isDisabled = typeof opt === 'object' && Boolean(opt.disabled);
          return (
            <option key={val} value={val} disabled={isDisabled}>
              {text}
            </option>
          );
        })}
      </select>
      <Filter className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" size={12} />
    </div>
  );
});

/* ---------------------------------------------------------------------------
 * Product card — memoized so only the card whose qty changed re-renders.
 * Perf notes:
 *  - no mix-blend-multiply (forces per-frame blending)
 *  - fixed image box height (no layout shift when lazy images arrive)
 *  - content-visibility:auto lets the browser skip off-screen cards
 *  - no shadow/transition on the card (avoids repaints while scrolling)
 * ------------------------------------------------------------------------- */
const ProductCard = React.memo(function ProductCard({ item, qty, onAdd, onRemove }) {
  const code = item.ItemCode || item.code;
  const name = item.ItemName || item.name;
  const price = Number(item.MRP || item.price || 0);

  return (
    <div
      className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm flex flex-col"
      style={{ contentVisibility: 'auto', containIntrinsicSize: 'auto 400px' }}
    >
      <div className="p-3 border-b border-slate-100 bg-slate-50/50 flex justify-between items-start gap-2">
        <span className="text-xs font-black text-sky-700 tracking-tight">{code}</span>
        <span className="text-[10px] uppercase font-bold text-slate-400 bg-white border border-slate-200 px-1.5 py-0.5 rounded">
          {item.BrandName || item.brand || 'NO BRAND'}
        </span>
      </div>

      <div className="p-3 flex-1 flex flex-col gap-3">
        <div className="text-xs font-semibold text-slate-800 line-clamp-2 min-h-[36px]" title={name}>
          {name}
        </div>

        {/* Tags for Series, Category, Finish */}
        {(item.Category || item.Series || item.Finish) && (
          <div className="flex flex-wrap gap-1 text-[10px] font-semibold text-slate-500">
            {item.Series && <span className="bg-slate-100 px-1.5 py-0.5 rounded text-slate-600">{item.Series}</span>}
            {item.Category && <span className="bg-sky-50 text-sky-700 px-1.5 py-0.5 rounded">{item.Category}</span>}
            {item.Finish && <span className="bg-amber-50 text-amber-700 px-1.5 py-0.5 rounded">{item.Finish}</span>}
          </div>
        )}

        {/* Fixed-height image box: layout never shifts when the image loads */}
        <div className="h-44 shrink-0 flex items-center justify-center bg-white rounded-lg border border-slate-100">
          {item.Thumbnail ? (
            <img
              src={item.Thumbnail}
              alt={name}
              width={144}
              height={144}
              loading="lazy"
              decoding="async"
              className="max-h-36 max-w-full w-auto h-auto object-contain"
            />
          ) : (
            <div className="flex flex-col items-center justify-center text-slate-300">
              <CameraOff size={24} className="mb-1" />
              <span className="text-[10px] font-bold uppercase tracking-wider">No Photo</span>
            </div>
          )}
        </div>
      </div>

      <div className="p-3 border-t border-slate-100 bg-slate-50/50 flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <span className="text-[10px] uppercase font-bold text-slate-500">Price</span>
          <span className="text-sm font-black text-slate-900">₹{price.toLocaleString('en-IN')}</span>
        </div>

        {qty > 0 ? (
          <div className="flex items-center justify-between bg-emerald-50 border border-emerald-200 rounded-lg p-1">
            <button
              onClick={() => onRemove(code)}
              className="p-1.5 bg-white text-emerald-600 rounded hover:bg-emerald-100 transition-colors"
            >
              <Minus size={14} />
            </button>
            <span className="font-bold text-emerald-800 text-sm w-8 text-center">{qty}</span>
            <button
              onClick={() => onAdd(item)}
              className="p-1.5 bg-emerald-600 text-white rounded hover:bg-emerald-700 transition-colors"
            >
              <Plus size={14} />
            </button>
          </div>
        ) : (
          <button
            onClick={() => onAdd(item)}
            className="w-full bg-white border border-slate-300 text-slate-700 hover:border-sky-400 hover:text-sky-700 hover:bg-sky-50 rounded-lg py-1.5 text-xs font-bold uppercase tracking-wider transition-colors"
          >
            Add
          </button>
        )}
      </div>
    </div>
  );
});

/* ---------------------------------------------------------------------------
 * Modal
 * ------------------------------------------------------------------------- */
export default function CatalogModal({ isOpen, onClose, onSubmitCart }) {
  // Subscribe only to the slices we use (useShallow avoids re-render on unrelated store changes)
  const {
    fetchItemsPage,
    brands,
    fetchBrands,
    fetchBrandFilterOptions
  } = useDataStore(
    useShallow((s) => ({
      fetchItemsPage: s.fetchItemsPage,
      brands: s.brands,
      fetchBrands: s.fetchBrands,
      fetchBrandFilterOptions: s.fetchBrandFilterOptions
    }))
  );

  const [searchQuery, setSearchQuery] = useState('');
  const [activeBrandFilter, setActiveBrandFilter] = useState('All');
  const [activeCategoryFilter, setActiveCategoryFilter] = useState('All');
  const [activeSubCategoryFilter, setActiveSubCategoryFilter] = useState('All');
  const [activeFinishFilter, setActiveFinishFilter] = useState('All');
  const [activeSeriesFilter, setActiveSeriesFilter] = useState('All');
  const [activePriceRangeLabel, setActivePriceRangeLabel] = useState('Select Price Range');
  const [cart, setCart] = useState({}); // { itemCode: { item, qty } }

  const [brandCategories, setBrandCategories] = useState([]);
  const [brandSubCategories, setBrandSubCategories] = useState([]);
  const [brandFinishes, setBrandFinishes] = useState([]);
  const [brandSeries, setBrandSeries] = useState([]);

  const [pageItems, setPageItems] = useState([]);
  const [totalRecords, setTotalRecords] = useState(0);
  const [isLoadingItems, setIsLoadingItems] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 50;

  useEffect(() => {
    if (isOpen) {
      if (fetchBrands) fetchBrands();

      setCart({});
      setSearchQuery('');
      setActiveBrandFilter('All');
      setActiveCategoryFilter('All');
      setActiveSubCategoryFilter('All');
      setActiveFinishFilter('All');
      setActiveSeriesFilter('All');
      setActivePriceRangeLabel('Select Price Range');
      setBrandCategories([]);
      setBrandSubCategories([]);
      setBrandFinishes([]);
      setBrandSeries([]);
      setCurrentPage(1);
    }
  }, [isOpen, fetchBrands]);

  // Dynamically fetch filter options whenever the selected Brand changes
  useEffect(() => {
    if (!isOpen) return;

    if (activeBrandFilter === 'All') {
      setBrandCategories([]);
      setBrandSubCategories([]);
      setBrandSeries([]);
      setBrandFinishes([]);
      return;
    }

    let isCancelled = false;
    if (fetchBrandFilterOptions) {
      fetchBrandFilterOptions(activeBrandFilter).then((opts) => {
        if (!isCancelled && opts) {
          setBrandCategories(opts.categories || []);
          setBrandSubCategories(opts.subCategories || []);
          setBrandSeries(opts.seriesList || []);
          setBrandFinishes(opts.finishes || []);
        }
      });
    }

    return () => {
      isCancelled = true;
    };
  }, [isOpen, activeBrandFilter, fetchBrandFilterOptions]);

  // Server-side paginated & filtered fetch
  useEffect(() => {
    if (!isOpen) return;

    let isCancelled = false;
    setIsLoadingItems(true);

    const selectedRange = PRICE_RANGES.find(r => r.label === activePriceRangeLabel) || PRICE_RANGES[0];

    const timer = setTimeout(async () => {
      try {
        const { data, count } = await fetchItemsPage({
          page: currentPage,
          limit: itemsPerPage,
          searchQuery: searchQuery.trim(),
          brand: activeBrandFilter !== 'All' ? activeBrandFilter : '',
          category: activeCategoryFilter !== 'All' ? activeCategoryFilter : '',
          subCategory: activeSubCategoryFilter !== 'All' ? activeSubCategoryFilter : '',
          finish: activeFinishFilter !== 'All' ? activeFinishFilter : '',
          series: activeSeriesFilter !== 'All' ? activeSeriesFilter : '',
          fromPrice: selectedRange.min,
          toPrice: selectedRange.max
        });

        if (!isCancelled) {
          setPageItems(data || []);
          setTotalRecords(count || 0);
          setIsLoadingItems(false);
        }
      } catch (err) {
        console.error('Error in CatalogModal backend fetch:', err);
        if (!isCancelled) {
          setPageItems([]);
          setTotalRecords(0);
          setIsLoadingItems(false);
        }
      }
    }, 250);

    return () => {
      isCancelled = true;
      clearTimeout(timer);
    };
  }, [
    isOpen,
    currentPage,
    searchQuery,
    activeBrandFilter,
    activeCategoryFilter,
    activeSubCategoryFilter,
    activeFinishFilter,
    activeSeriesFilter,
    activePriceRangeLabel,
    fetchItemsPage
  ]);

  // Brand options need to read b.name / b.BrandName, so map first, then reuse the shared builder
  const brandOptions = useMemo(
    () => buildOptions((brands || []).map(b => (b && (b.name || b.BrandName)) || b || '')),
    [brands]
  );

  const NO_BRAND_OPTION = useMemo(
    () => [{ label: 'Select the brand first', value: '__disabled_brand__', disabled: true }],
    []
  );

  // Dynamic filter options based on activeBrandFilter
  const categoryOptions = useMemo(() => {
    if (activeBrandFilter === 'All') return ['All', ...NO_BRAND_OPTION];
    return ['All', ...brandCategories];
  }, [activeBrandFilter, brandCategories, NO_BRAND_OPTION]);

  const subCategoryOptions = useMemo(() => {
    if (activeBrandFilter === 'All') return ['All', ...NO_BRAND_OPTION];
    return ['All', ...brandSubCategories];
  }, [activeBrandFilter, brandSubCategories, NO_BRAND_OPTION]);

  const seriesOptions = useMemo(() => {
    if (activeBrandFilter === 'All') return ['All', ...NO_BRAND_OPTION];
    return ['All', ...brandSeries];
  }, [activeBrandFilter, brandSeries, NO_BRAND_OPTION]);

  const finishOptions = useMemo(() => {
    if (activeBrandFilter === 'All') return ['All', ...NO_BRAND_OPTION];
    return ['All', ...brandFinishes];
  }, [activeBrandFilter, brandFinishes, NO_BRAND_OPTION]);

  const totalPages = Math.ceil(totalRecords / itemsPerPage) || 1;

  // Stable handlers so memoized cards do not re-render on every parent render
  const handleAddToCart = useCallback((item) => {
    const code = item.ItemCode || item.code;
    setCart(prev => ({
      ...prev,
      [code]: { item, qty: (prev[code]?.qty || 0) + 1 }
    }));
  }, []);

  const handleRemoveFromCart = useCallback((itemCode) => {
    setCart(prev => {
      const entry = prev[itemCode];
      if (!entry) return prev;
      if (entry.qty > 1) {
        return { ...prev, [itemCode]: { ...entry, qty: entry.qty - 1 } };
      }
      const { [itemCode]: _removed, ...rest } = prev;
      return rest;
    });
  }, []);

  // Filter change handlers (reset dependent filters on brand change + reset to page 1)
  const onBrandChange = useCallback((v) => {
    setActiveBrandFilter(v);
    setActiveCategoryFilter('All');
    setActiveSubCategoryFilter('All');
    setActiveSeriesFilter('All');
    setActiveFinishFilter('All');
    setCurrentPage(1);
  }, []);
  const onCategoryChange = useCallback((v) => { setActiveCategoryFilter(v); setCurrentPage(1); }, []);
  const onSubCategoryChange = useCallback((v) => { setActiveSubCategoryFilter(v); setCurrentPage(1); }, []);
  const onSeriesChange = useCallback((v) => { setActiveSeriesFilter(v); setCurrentPage(1); }, []);
  const onFinishChange = useCallback((v) => { setActiveFinishFilter(v); setCurrentPage(1); }, []);
  const onPriceChange = useCallback((v) => { setActivePriceRangeLabel(v); setCurrentPage(1); }, []);

  const handleSubmit = () => {
    const cartItems = Object.values(cart).map(cartItem => ({
      ...cartItem.item,
      selectedQty: cartItem.qty
    }));
    onSubmitCart(cartItems);
    onClose();
  };

  const totalCartItems = useMemo(
    () => Object.values(cart).reduce((sum, current) => sum + current.qty, 0),
    [cart]
  );

  if (!isOpen) return null;

  return createPortal(
    <div
      onClick={onClose}
      className="fixed inset-0 z-[10050] bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4 sm:p-8 pb-8 overflow-hidden"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[92vw] h-[76vh] mb-8 bg-slate-50 rounded-2xl border border-slate-200 flex flex-col shadow-2xl overflow-hidden pt-2"
      >

      {/* Top Header Section */}
      <div className="bg-white border-b border-slate-200 px-4 py-3 flex flex-col gap-2.5 shadow-sm z-20 shrink-0">

        {/* Top Row: Back Button, Long Search Bar, Submit Cart Button */}
        <div className="flex items-center justify-between gap-3">
          <button onClick={onClose} className="p-2 bg-slate-50 text-slate-600 hover:bg-slate-200 rounded-lg transition-colors flex items-center gap-2 text-sm font-bold shadow-sm shrink-0">
            <ArrowLeft size={16} /> <span className="hidden sm:inline">Back to Form</span>
          </button>

          <div className="relative flex-1 max-w-4xl">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
            <input
              type="text"
              placeholder="Search items by code, name, category, series, finish..."
              value={searchQuery}
              onChange={(e) => { setSearchQuery(e.target.value); setCurrentPage(1); }}
              className="w-full pl-10 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 text-sm font-medium"
            />
          </div>

          <button
            onClick={handleSubmit}
            disabled={totalCartItems === 0}
            className={`px-4 py-2 rounded-lg font-bold text-sm transition-colors flex items-center gap-2 shrink-0 ${totalCartItems > 0 ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-md' : 'bg-slate-100 text-slate-400 cursor-not-allowed'}`}
          >
            <Check size={16} /> Submit Cart {totalCartItems > 0 && <span className="bg-white/20 px-1.5 py-0.5 rounded text-xs">{totalCartItems}</span>}
          </button>
        </div>

        {/* Second Row: Filter Options Below Search Bar */}
        <div className="overflow-x-auto custom-scrollbar flex items-center gap-2 pt-1 pb-0.5">
          <FilterSelect value={activeBrandFilter} onChange={onBrandChange} options={brandOptions} allLabel="Select Brand" minWidth={130} />
          <FilterSelect value={activeCategoryFilter} onChange={onCategoryChange} options={categoryOptions} allLabel="Select Category" minWidth={140} />
          <FilterSelect value={activeSubCategoryFilter} onChange={onSubCategoryChange} options={subCategoryOptions} allLabel="Select Sub Category" minWidth={150} />
          <FilterSelect value={activeSeriesFilter} onChange={onSeriesChange} options={seriesOptions} allLabel="Select Series" minWidth={130} />
          <FilterSelect value={activeFinishFilter} onChange={onFinishChange} options={finishOptions} allLabel="Select Finish" minWidth={130} />
          <FilterSelect value={activePriceRangeLabel} onChange={onPriceChange} options={PRICE_RANGES} allLabel="Select Price Range" minWidth={160} />
        </div>
      </div>

      {/* Main Content (Grid) */}
      <div className="flex-1 overflow-y-auto p-4 md:p-6 pb-24 relative">
        {isLoadingItems && (
          <div className="absolute inset-0 bg-slate-50/70 z-10 flex items-center justify-center">
            <div className="bg-white px-5 py-3 rounded-xl border border-slate-200 shadow-xl flex items-center gap-3">
              <Loader2 className="animate-spin text-sky-600" size={20} />
              <span className="text-sm font-semibold text-slate-700">Loading catalog items...</span>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-4">
          {pageItems.map(item => {
            const code = item.ItemCode || item.code;
            return (
              <ProductCard
                key={code}
                item={item}
                qty={cart[code]?.qty || 0}
                onAdd={handleAddToCart}
                onRemove={handleRemoveFromCart}
              />
            );
          })}

          {!isLoadingItems && pageItems.length === 0 && (
            <div className="col-span-full py-20 text-center text-slate-500 font-medium">
              No items found matching your search and filter criteria.
            </div>
          )}
        </div>
      </div>

      {/* Bottom Pagination Bar */}
      <div className="bg-white border-t border-slate-200 px-6 py-3 flex items-center justify-between shrink-0 shadow-[0_-4px_6px_-1px_rgba(0,0,0,0.05)] z-20 absolute bottom-0 left-0 right-0">
        <div className="text-xs font-bold text-slate-500 uppercase tracking-wider">
          Page : <span className="text-slate-900">{currentPage} / {totalPages}</span>
          <span className="mx-2 text-slate-300">|</span>
          Records : <span className="text-slate-900">{totalRecords}</span>
        </div>

        <div className="flex gap-2">
          <button
            onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
            disabled={currentPage === 1 || isLoadingItems}
            className="px-4 py-1.5 bg-white border border-slate-200 text-slate-600 rounded-lg text-xs font-bold hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed shadow-sm transition-colors"
          >
            Previous
          </button>
          <button
            onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
            disabled={currentPage >= totalPages || isLoadingItems}
            className="px-4 py-1.5 bg-sky-50 border border-sky-200 text-sky-700 rounded-lg text-xs font-bold hover:bg-sky-100 disabled:opacity-50 disabled:cursor-not-allowed shadow-sm transition-colors"
          >
            Next
          </button>
        </div>
      </div>
    </div>
    </div>,
    document.body
  );
}
