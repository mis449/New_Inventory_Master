import React, { useState, useRef, useEffect } from 'react';
import { ChevronDown, Check, Plus, X, Edit, Trash2 } from 'lucide-react';

/**
 * SearchableDropdown Component
 * A custom select/autocomplete component with built-in search functionality in the main input.
 * 
 * @param {Array} options - Array of { value, label } objects.
 * @param {any} value - Currently selected value.
 * @param {Function} onChange - Callback function when an option is selected.
 * @param {string} placeholder - Text to show when no value is selected.
 * @param {string} className - Additional CSS classes for the container.
 */
const SearchableDropdown = ({
  options,
  value,
  onChange,
  onAdd,
  onEditOption,
  onDeleteOption,
  placeholder = "Search or select option...",
  className = "",
  height = "h-[38px]",
  rounded = "rounded-xl",
  renderSelected,
  // Async mode: `options` is trusted as-is (already searched/paginated by the
  // caller) instead of being filtered locally against the full list. Used by
  // screens backed by a server-side search instead of a small in-memory list.
  isAsync = false,
  onSearchChange,
  onLoadMore,
  hasMore = false,
  isLoadingMore = false
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [openUp, setOpenUp] = useState(false);
  const dropdownRef = useRef(null);

  // Keep search term in sync with selected value when dropdown is closed
  useEffect(() => {
    if (!isOpen) {
      const selectedOption = options.find(opt => opt.value === value);
      if (selectedOption) {
         setSearchTerm(selectedOption.value);
      } else {
         // Async lists don't necessarily still contain the selected value
         // (e.g. it came from an earlier search page) — fall back to showing
         // the raw value instead of blanking out a real selection.
         setSearchTerm(value || "");
      }
    }
  }, [value, isOpen, options]);

  // Async mode trusts the caller's `options` as already searched/paginated;
  // only the plain in-memory mode filters locally on every keystroke.
  const filteredOptions = isAsync ? options : options.filter(opt =>
    opt.label.toLowerCase().includes(searchTerm.toLowerCase()) ||
    opt.value.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const handleOptionsScroll = (e) => {
    if (!isAsync || !onLoadMore || !hasMore || isLoadingMore) return;
    const { scrollTop, scrollHeight, clientHeight } = e.target;
    // Trigger when user scrolls within 180px of bottom, or at bottom
    if (scrollHeight - scrollTop - clientHeight <= 180) {
      onLoadMore();
    }
  };

  // Determine direction based on space
  useEffect(() => {
    if (isOpen && dropdownRef.current) {
      const rect = dropdownRef.current.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom;
      const dropdownHeight = 300; // Estimated max height
      if (spaceBelow < dropdownHeight && rect.top > dropdownHeight) {
        setOpenUp(true);
      } else {
        setOpenUp(false);
      }
    }
  }, [isOpen]);

  // Close dropdown when clicking/touching outside
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside, true);
    document.addEventListener("touchstart", handleClickOutside, true);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside, true);
      document.removeEventListener("touchstart", handleClickOutside, true);
    };
  }, []);

  return (
    <div className={`relative ${className}`} ref={dropdownRef}>
      {/* Input Field instead of Button */}
      <div className={`relative flex items-center w-full bg-white border border-slate-200 ${rounded} hover:border-sky-500 transition-all ${height} shadow-sm group focus-within:border-sky-500 focus-within:ring-4 focus-within:ring-sky-500/10`}>
        <input
          type="text"
          value={searchTerm}
          onChange={(e) => {
            const val = e.target.value;
            setSearchTerm(val);
            setIsOpen(true);
            if (isAsync && onSearchChange) onSearchChange(val);
          }}
          onFocus={() => setIsOpen(true)}
          onClick={() => setIsOpen(true)}
          placeholder={placeholder}
          className={`w-full h-full bg-transparent outline-none px-3 text-xs md:text-sm placeholder-slate-400 ${value ? 'text-slate-800 font-semibold' : 'text-slate-700'}`}
        />
        <div className="flex items-center px-2 cursor-pointer text-slate-400 hover:text-slate-600 h-full" onClick={() => setIsOpen(!isOpen)}>
           {searchTerm ? (
             <X size={14} className="hover:text-slate-700" onClick={(e) => { 
               e.stopPropagation(); 
               setSearchTerm("");
               if (value) {
                 onChange("");
               }
             }} />
           ) : (
             <ChevronDown size={16} className={`transition-transform duration-200 group-hover:text-sky-500 ${isOpen ? 'rotate-180' : ''}`} />
           )}
        </div>
      </div>

      {/* Dropdown Menu */}
      {isOpen && (
        <div className={`absolute left-0 right-0 ${openUp ? 'bottom-full mb-1.5' : 'top-full mt-1.5'} bg-white border border-slate-200 rounded-xl shadow-xl z-[150] overflow-hidden animate-in fade-in zoom-in-95 duration-150 min-w-[200px]`}>
          
          {/* Options List */}
          <div className="max-h-52 overflow-y-auto py-1" onScroll={handleOptionsScroll}>
            {filteredOptions.length > 0 ? (
              <>
                {filteredOptions.map((opt) => (
                  <div
                    key={opt.value}
                    onClick={(e) => {
                      e.stopPropagation();
                      onChange(opt.value);
                      setSearchTerm(opt.value);
                      setIsOpen(false);
                    }}
                    className={`px-4 py-2 text-xs md:text-sm cursor-pointer flex justify-between items-center hover:bg-slate-50 transition-colors group ${value === opt.value
                        ? 'bg-sky-50/70 text-sky-700 font-bold'
                        : 'text-slate-700'
                      }`}
                  >
                    <span className="truncate flex-1 mr-2">{opt.label}</span>
                    <div className="flex items-center gap-1.5 flex-shrink-0">
                      {value === opt.value && (
                        <Check size={14} className="text-sky-600 flex-shrink-0" />
                      )}
                      {onEditOption && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onEditOption(opt);
                          }}
                          className="p-1.5 text-blue-600 bg-blue-50 hover:bg-blue-100 hover:text-blue-700 border border-blue-200/60 rounded-md transition-colors shadow-2xs"
                          title="Edit"
                        >
                          <Edit size={13} />
                        </button>
                      )}
                      {onDeleteOption && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteOption(opt);
                          }}
                          className="p-1.5 text-rose-600 bg-rose-50 hover:bg-rose-100 hover:text-rose-700 border border-rose-200/60 rounded-md transition-colors shadow-2xs"
                          title="Delete"
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
                {isAsync && isLoadingMore && (
                  <div className="px-4 py-2 text-xs text-center text-slate-400">Loading more...</div>
                )}
              </>
            ) : (
              <div className="px-4 py-4 text-xs text-center text-slate-400 italic">
                {isAsync && isLoadingMore ? 'Searching...' : 'No matching results found'}
              </div>
            )}
          </div>

          {/* Always visible Add New at the bottom */}
          {onAdd && (
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onAdd();
                setIsOpen(false);
              }}
              onTouchStart={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onAdd();
                setIsOpen(false);
              }}
              className="w-full border-t border-slate-100 px-4 py-2.5 text-sky-600 hover:bg-sky-50 transition-all flex items-center justify-center gap-2 bg-white active:bg-sky-100 font-bold text-xs uppercase tracking-wider"
            >
              <Plus size={14} strokeWidth={2.5} />
              <span>Add New Option</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
};

export default SearchableDropdown;
