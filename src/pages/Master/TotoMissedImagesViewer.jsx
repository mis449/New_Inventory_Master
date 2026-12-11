import React, { useState, useEffect, useMemo } from 'react';
import { Search, RefreshCw, Copy, ExternalLink, Image as ImageIcon, Check, Eye, X, AlertCircle } from 'lucide-react';
import toast from 'react-hot-toast';

export default function TotoMissedImagesViewer() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [copiedCode, setCopiedCode] = useState(null);
  const [previewImage, setPreviewImage] = useState(null);
  const [autoRefresh, setAutoRefresh] = useState(false);
  const [failedImages, setFailedImages] = useState({});

  const fetchMissedImages = async (showLoading = true) => {
    if (showLoading) setLoading(true);
    setError(null);
    try {
      setItems([]);
    } catch (err) {
      console.error('Error fetching toto_missed_images:', err);
      setError(err.message || 'Failed to fetch missed images.');
    } finally {
      if (showLoading) setLoading(false);
    }
  };

  useEffect(() => {
    fetchMissedImages(true);
  }, []);

  useEffect(() => {
    if (!autoRefresh) return;
    const interval = setInterval(() => {
      fetchMissedImages(false);
    }, 4000);
    return () => clearInterval(interval);
  }, [autoRefresh]);

  const handleCopy = (code) => {
    navigator.clipboard.writeText(code);
    setCopiedCode(code);
    toast.success(`Copied: ${code}`);
    setTimeout(() => setCopiedCode(null), 2000);
  };

  const filteredItems = useMemo(() => {
    if (!searchTerm.trim()) return items;
    const term = searchTerm.toLowerCase().trim();
    return items.filter(it => (it.item_code || '').toLowerCase().includes(term));
  }, [items, searchTerm]);

  return (
    <div className="flex-1 h-full overflow-y-auto w-full p-4 md:p-6 space-y-6 pb-28 custom-scrollbar">
      {/* Header section */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full text-xs font-bold uppercase tracking-wider bg-sky-100 text-sky-800 border border-sky-200">
              TOTO Images
            </span>
            <span className="text-xs text-slate-500 font-medium">
              Table: <code className="bg-slate-100 px-1.5 py-0.5 rounded text-slate-700">toto_missed_images</code>
            </span>
          </div>
          <h1 className="text-2xl font-black text-slate-900 tracking-tight mt-1">
            Missed Images Viewer
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Local feed of missed product images.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setAutoRefresh(prev => !prev)}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border transition-all ${
              autoRefresh 
                ? 'bg-emerald-50 text-emerald-700 border-emerald-300' 
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <span className={`w-2 h-2 rounded-full ${autoRefresh ? 'bg-emerald-500 animate-pulse' : 'bg-slate-300'}`} />
            <span>Auto-Refresh: {autoRefresh ? 'ON' : 'OFF'}</span>
          </button>

          <button
            type="button"
            onClick={() => fetchMissedImages(true)}
            disabled={loading}
            className="flex items-center gap-2 px-4 py-2 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 text-slate-700 text-sm font-semibold shadow-sm transition-all disabled:opacity-50"
          >
            <RefreshCw size={15} className={loading ? 'animate-spin text-sky-600' : 'text-slate-500'} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Filter / Search Bar & Counts */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-3.5 rounded-2xl border border-slate-200 shadow-sm">
        <div className="relative flex-1 max-w-md">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search item code..."
            className="w-full pl-9 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 transition-all"
          />
          {searchTerm && (
            <button
              onClick={() => setSearchTerm('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
            >
              <X size={14} />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 text-xs font-semibold text-slate-600">
          <span className="px-3 py-1 bg-slate-100 rounded-lg">
            Showing <strong className="text-slate-900">{filteredItems.length}</strong> of <strong className="text-slate-900">{items.length}</strong> images
          </span>
        </div>
      </div>

      {/* Error Alert */}
      {error && (
        <div className="p-4 bg-amber-50 border border-amber-200 rounded-2xl flex items-start gap-3 text-amber-800">
          <AlertCircle size={20} className="text-amber-600 flex-shrink-0 mt-0.5" />
          <div className="text-sm">
            <p className="font-bold">Unable to load table:</p>
            <p className="text-xs text-amber-700 mt-0.5">{error}</p>
            <p className="text-xs text-amber-600 mt-2">
              No backend storage is connected for missed images.
            </p>
          </div>
        </div>
      )}

      {/* Loading Skeleton */}
      {loading && items.length === 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
          {[...Array(8)].map((_, i) => (
            <div key={i} className="animate-pulse bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
              <div className="h-44 bg-slate-100 rounded-xl" />
              <div className="h-4 bg-slate-100 rounded w-2/3" />
              <div className="h-3 bg-slate-100 rounded w-full" />
            </div>
          ))}
        </div>
      )}

      {/* Empty State */}
      {!loading && filteredItems.length === 0 && !error && (
        <div className="text-center py-16 bg-white border border-slate-200 rounded-2xl shadow-sm p-6">
          <div className="w-14 h-14 bg-sky-50 text-sky-600 rounded-2xl flex items-center justify-center mx-auto mb-3">
            <ImageIcon size={28} />
          </div>
          <h3 className="text-base font-bold text-slate-800">No images found</h3>
          <p className="text-xs text-slate-500 max-w-sm mx-auto mt-1">
            {searchTerm ? 'No item codes matched your search filter.' : 'The toto_missed_images table is currently empty. Run the scraper script to populate it with images!'}
          </p>
        </div>
      )}

      {/* Cards Grid */}
      {!loading && filteredItems.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
          {filteredItems.map((item) => (
            <div
              key={item.item_code}
              className="group bg-white border border-slate-200 rounded-2xl overflow-hidden hover:shadow-lg hover:border-sky-300 transition-all flex flex-col"
            >
              {/* Image Container */}
              <div className="relative h-52 bg-slate-50 flex items-center justify-center p-3 border-b border-slate-100 overflow-hidden">
                {item.image_url && !failedImages[item.item_code] ? (
                  <img
                    src={item.image_url}
                    alt={item.item_code}
                    className="max-h-full max-w-full object-contain group-hover:scale-105 transition-transform duration-200"
                    loading="lazy"
                    onError={() => {
                      setFailedImages(prev => ({ ...prev, [item.item_code]: true }));
                    }}
                  />
                ) : (
                  <div className="flex flex-col items-center justify-center text-slate-400">
                    <ImageIcon size={36} className="text-slate-300" />
                    <span className="text-[11px] mt-1 text-slate-400 font-medium">
                      {failedImages[item.item_code] ? 'Image Load Failed' : 'No Image'}
                    </span>
                  </div>
                )}

                {/* Overlay action buttons */}
                {item.image_url && (
                  <div className="absolute inset-0 bg-slate-900/30 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => setPreviewImage(item)}
                      title="Preview Full Size"
                      className="p-2 bg-white text-slate-800 rounded-full shadow hover:bg-sky-500 hover:text-white transition-colors"
                    >
                      <Eye size={16} />
                    </button>
                    <a
                      href={item.image_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="Open Original in New Tab"
                      className="p-2 bg-white text-slate-800 rounded-full shadow hover:bg-sky-500 hover:text-white transition-colors"
                    >
                      <ExternalLink size={16} />
                    </a>
                  </div>
                )}
              </div>

              {/* Card Meta Content */}
              <div className="p-4 flex-1 flex flex-col justify-between space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-bold text-sm text-slate-900 truncate" title={item.item_code}>
                    {item.item_code}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopy(item.item_code)}
                    title="Copy Item Code"
                    className="p-1.5 text-slate-400 hover:text-sky-600 hover:bg-sky-50 rounded-lg transition-colors flex-shrink-0"
                  >
                    {copiedCode === item.item_code ? (
                      <Check size={14} className="text-emerald-600" />
                    ) : (
                      <Copy size={14} />
                    )}
                  </button>
                </div>

                <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
                  <span className="truncate max-w-[180px] font-mono text-[10px]" title={item.image_url}>
                    {item.image_url ? item.image_url.split('/').pop() : 'N/A'}
                  </span>
                  <a
                    href={item.image_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-sky-600 hover:underline flex items-center gap-0.5 font-semibold text-[11px]"
                  >
                    <span>View</span>
                    <ExternalLink size={10} />
                  </a>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Image Preview Modal */}
      {previewImage && (
        <div
          className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-[99999] flex items-center justify-center p-4"
          onClick={() => setPreviewImage(null)}
        >
          <div
            className="relative bg-white rounded-3xl max-w-3xl w-full max-h-[90vh] overflow-hidden shadow-2xl flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="p-4 px-6 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="font-bold text-slate-900 text-lg">{previewImage.item_code}</h3>
                <p className="text-xs text-slate-400 font-mono truncate max-w-md">{previewImage.image_url}</p>
              </div>
              <button
                onClick={() => setPreviewImage(null)}
                className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-full transition-colors"
              >
                <X size={18} />
              </button>
            </div>

            {/* Modal Image Body */}
            <div className="p-6 bg-slate-50 flex items-center justify-center overflow-auto max-h-[70vh]">
              <img
                src={previewImage.image_url}
                alt={previewImage.item_code}
                className="max-h-full max-w-full object-contain rounded-xl"
              />
            </div>

            {/* Modal Footer */}
            <div className="p-4 px-6 bg-white border-t border-slate-100 flex items-center justify-between">
              <button
                type="button"
                onClick={() => handleCopy(previewImage.item_code)}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
              >
                <Copy size={13} />
                <span>Copy Item Code</span>
              </button>
              <a
                href={previewImage.image_url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-lg shadow-sm transition-colors"
              >
                <span>Open Full Image</span>
                <ExternalLink size={13} />
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
