import React, { useState, useEffect, useRef } from 'react';
import { ChevronLeft, ChevronRight, SlidersHorizontal, ChevronDown, ChevronUp, Inbox } from 'lucide-react';
import DragScrollTable from './DragScrollTable';

/**
 * DataTable Component
 * Standardized table with Desktop Table View and Mobile Card View.
 * Includes integrated pagination footer.
 */
const DataTable = ({ 
  headers, 
  data, 
  renderRow, 
  renderCard,
  minWidth = "1000px",
  // Pagination Props
  currentPage,
  totalPages,
  itemsPerPage,
  onPageChange,
  onItemsPerPageChange,
  totalResults,
  itemsPerPageOptions = [10, 15, 20, 50, 100],
  hidePagination = false,
  onScrollEnd = null,
  loading = false,
  onTableScroll = null,
  headerLeft = null
}) => {
  const [visibleCols, setVisibleCols] = useState(() => headers.map(() => true));
  const [showColSelector, setShowColSelector] = useState(false);
  const colSelectorRef = useRef(null);

  // Only reset visibleCols when the NUMBER of columns changes (not on every render).
  // Using headers as a dep causes a reset every render because headers contains JSX
  // elements (e.g. a checkbox) which create a new array reference each time.
  const headerCount = headers.length;
  useEffect(() => {
    setVisibleCols(prev => {
      if (prev.length === headerCount) return prev; // no change needed
      return Array(headerCount).fill(true);
    });
  }, [headerCount]);

  // Handle click outside to close dropdown
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (colSelectorRef.current && !colSelectorRef.current.contains(e.target)) {
        setShowColSelector(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const allSelected = headers.length > 0 && headers.every((_, idx) => (visibleCols[idx] ?? true));

  const handleToggleAll = () => {
    if (allSelected) {
      setVisibleCols(Array(headers.length).fill(false));
    } else {
      setVisibleCols(Array(headers.length).fill(true));
    }
  };

  const toggleCol = (index) => {
    const currentCols = headers.map((_, i) => visibleCols[i] ?? true);
    currentCols[index] = !currentCols[index];
    setVisibleCols(currentCols);
  };

  return (
    <div className="flex flex-col h-full min-h-0 bg-white relative">
      {/* Mobile Card View (Hidden on Desktop) */}
      <div 
        className="md:hidden flex flex-col gap-3 p-3 overflow-y-auto flex-1 bg-slate-50/50 scrollbar-hide"
        onScroll={(e) => {
          if (onTableScroll) onTableScroll(e);
        }}
      >
        {headerLeft && (
          <div className="pb-1">{headerLeft}</div>
        )}
        {loading && data.length === 0 ? (
          [...Array(4)].map((_, i) => (
            <div key={i} className="bg-white rounded-xl border border-slate-100 p-4 space-y-3 animate-pulse">
              <div className="h-4 bg-slate-100 rounded w-1/2"></div>
              <div className="h-12 bg-slate-50 rounded"></div>
            </div>
          ))
        ) : data.length > 0 ? (
          data.map((item, index) => renderCard(item, index))
        ) : (
          <div className="p-8 text-center text-gray-500 bg-white rounded-lg border border-gray-100 shadow-sm text-xs font-medium">
            No records found.
          </div>
        )}
      </div>

      {/* Desktop Table View (Hidden on Mobile) */}
      <div className="hidden md:flex flex-col flex-1 min-h-0 overflow-hidden relative">
        {/* Table Header Row: Left (Tabs/Custom) & Right (Column Selector) */}
        <div className={`flex justify-between items-center px-3 py-1.5 border-b border-slate-200/70 bg-slate-50/50 ${headerLeft ? 'gap-4' : ''}`}>
          <div className="flex-1 min-w-0">
            {headerLeft}
          </div>
          <div className="relative flex-shrink-0" ref={colSelectorRef}>
            <button
              onClick={() => setShowColSelector(!showColSelector)}
              className="flex items-center gap-1.5 px-2.5 py-1 bg-white border border-slate-200 rounded-lg shadow-sm text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:border-slate-300 transition-all active:scale-95"
            >
              <SlidersHorizontal size={13} className="text-sky-600" />
              Columns
              {showColSelector ? <ChevronUp size={13} className="text-slate-400" /> : <ChevronDown size={13} className="text-slate-400" />}
            </button>
            
            {showColSelector && (
              <div className="absolute right-0 top-full mt-2 w-56 bg-white rounded-xl shadow-xl border border-slate-200/80 z-50 p-2 flex flex-col">
                <label className="flex items-center gap-3 px-3 py-2 hover:bg-slate-50 rounded-lg cursor-pointer transition-colors group border-b border-slate-100 pb-2.5 mb-1">
                  <input 
                    type="checkbox" 
                    checked={allSelected} 
                    onChange={handleToggleAll}
                    className="w-4 h-4 text-sky-600 rounded border-slate-300 focus:ring-sky-500 focus:ring-offset-0 cursor-pointer"
                  />
                  <span className="text-xs font-bold text-slate-800 uppercase tracking-wide group-hover:text-sky-600">
                    {allSelected ? 'Deselect All' : 'Select All'}
                  </span>
                </label>
                <div className="flex flex-col max-h-[300px] overflow-y-auto">
                  {headers.map((header, index) => {
                    const label = typeof header === 'string' || typeof header === 'number'
                      ? header
                      : `Col ${index + 1}`;
                    return (
                      <label key={index} className="flex items-center gap-3 px-3 py-2 hover:bg-slate-50 rounded-lg cursor-pointer transition-colors group">
                        <input 
                          type="checkbox" 
                          checked={visibleCols[index] ?? true} 
                          onChange={() => toggleCol(index)}
                          className="w-4 h-4 text-sky-600 rounded border-slate-300 focus:ring-sky-500 focus:ring-offset-0 cursor-pointer"
                        />
                        <span className="text-xs font-medium text-slate-700 capitalize group-hover:text-slate-900">{label}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>

        <DragScrollTable 
          className="w-full flex-1 min-h-[480px]" 
          onScroll={(e) => {
            if (onTableScroll) onTableScroll(e);
            const bottom = e.target.scrollHeight - e.target.scrollTop - e.target.clientHeight < 50;
            if (bottom && onScrollEnd) {
              onScrollEnd();
            }
          }}
        >
          <table 
            className="w-full relative border-collapse [&_tbody_td]:py-2 [&_tbody_td]:px-3 [&_tbody_td]:!text-left"
            style={{ minWidth }}
          >
            <thead className="bg-slate-100 border-b border-slate-200">
              <tr>
                {headers.map((header, index) => visibleCols[index] && (
                  <th 
                    key={index} 
                    className={`px-3 py-2.5 text-left text-[11px] font-bold text-slate-700 whitespace-nowrap uppercase tracking-wider ${header === 'Actions' ? 'min-w-[200px] w-[200px]' : ''}`}
                  >
                    {header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {loading && data.length === 0 ? (
                [...Array(6)].map((_, rIdx) => (
                  <tr key={`skel-${rIdx}`} className="animate-pulse border-b border-slate-100">
                    {headers.map((_, cIdx) => visibleCols[cIdx] && (
                      <td key={cIdx} className="px-4 py-4 text-center">
                        <div className="h-4 bg-slate-100 rounded w-3/4 mx-auto"></div>
                      </td>
                    ))}
                  </tr>
                ))
              ) : data.length > 0 ? (
                !visibleCols.some(Boolean) ? (
                  <tr>
                    <td colSpan={headers.length || 1} className="p-8 text-center text-slate-400 text-xs font-semibold">
                      No columns selected. Please select columns from the &ldquo;Cols&rdquo; dropdown.
                    </td>
                  </tr>
                ) : (
                  data.map((item, index) => {
                    const rowElement = renderRow(item, index);
                    if (!React.isValidElement(rowElement)) return rowElement;
                    
                    // Filter the td elements based on visibleCols
                    const childrenArray = React.Children.toArray(rowElement.props.children);
                    if (childrenArray.length === 1 && childrenArray[0]?.props?.colSpan) {
                      return rowElement;
                    }
                    const filteredChildren = childrenArray.filter((_, i) => {
                       return i < visibleCols.length ? visibleCols[i] : true;
                    });
                    
                    return React.cloneElement(rowElement, {}, filteredChildren);
                  })
                )
              ) : (
                <tr>
                  <td colSpan={headers.length} className="py-12 px-6 text-center">
                    <div className="flex flex-col items-center justify-center gap-2 text-slate-400">
                      <div className="w-11 h-11 rounded-2xl bg-slate-50 border border-slate-200/70 flex items-center justify-center text-slate-400">
                        <Inbox size={20} />
                      </div>
                      <p className="text-sm font-semibold text-slate-600">No records found</p>
                      <p className="text-xs text-slate-400">Try adjusting your search or filter criteria.</p>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </DragScrollTable>
      </div>

      {/* Footer - Unified for both views */}
      {!hidePagination && (
        <div className="px-4 py-2.5 border-t border-slate-200/80 bg-slate-50/70 flex items-center justify-between gap-4 flex-shrink-0">
          {/* Left Side: Row Dropdown */}
          <div className="flex items-center gap-2.5">
            <select
              value={itemsPerPage}
              onChange={(e) => onItemsPerPageChange(Number(e.target.value))}
              className="border border-slate-200 rounded-xl px-2.5 py-1 focus:outline-none focus:ring-2 focus:ring-sky-500/15 focus:border-sky-500 bg-white font-semibold text-xs text-slate-700 shadow-sm transition-all cursor-pointer"
            >
              {itemsPerPageOptions.map(val => (
                <option key={val} value={val}>{val} / page</option>
              ))}
            </select>
            <span className="text-xs text-slate-500 whitespace-nowrap font-medium hidden sm:inline">
              Showing {totalResults > 0 ? ((currentPage - 1) * itemsPerPage) + 1 : 0}–{Math.min(currentPage * itemsPerPage, totalResults)} of {totalResults}
            </span>
          </div>

          {/* Right Side: Pagination Controls */}
          <div className="flex items-center gap-2 text-slate-700">
            <button
              onClick={() => onPageChange(currentPage - 1)}
              disabled={currentPage === 1}
              className="p-1.5 border border-slate-200 rounded-xl bg-white disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-50 hover:border-slate-300 transition shadow-sm flex items-center justify-center text-sky-600 active:scale-95"
            >
              <ChevronLeft size={16} strokeWidth={2.5} />
            </button>
            <div className="px-2.5 py-1 rounded-lg bg-white border border-slate-200/80 text-xs font-bold text-slate-700 shadow-sm">
              {currentPage} / {totalPages || 1}
            </div>
            <button
              onClick={() => onPageChange(currentPage + 1)}
              disabled={currentPage === totalPages || totalPages === 0}
              className="p-1.5 border border-slate-200 rounded-xl bg-white disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-50 hover:border-slate-300 transition shadow-sm flex items-center justify-center text-sky-600 active:scale-95"
            >
              <ChevronRight size={16} strokeWidth={2.5} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default DataTable;

