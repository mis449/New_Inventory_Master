# CLAUDE.md — IMS Inventory Management System

This file provides guidance for AI assistants working inside `src/Ims-Inventory-Management-System/`.

## 1. Tech Stack & Key Files
- **Framework:** React (JSX) + Vite + Tailwind CSS
- **State Store:** `src/store/dataStore.js` (Zustand)
- **Supabase Client:** `src/supabaseClient.js`
- **Shared Line-Item Table:** `src/components/sales/ItemLinesTable.jsx` (used by Quotation, Order, Purchase, Purchase Return, Billing Memo, Challan)

## 2. Directory Structure
- `src/pages/Dashboard/` — `Dasboard.jsx` (stock overview, brand/level filters, PDF/Excel export)
- `src/pages/ItemTracker/` — `ItemTracker.jsx` (item audit history, Stock Adjustment modal)
- `src/pages/ItemSummary/` — `ItemSummary.jsx` (Dead Stock, Min Stock config, Item Details modal)
- `src/pages/Purchase/` — `PurchaseFormModal.jsx`, `PurchaseOrderFormModal.jsx`, `PurchaseReturnFormModal.jsx`
- `src/pages/QuotationForm/` — `QuotationFormModal.jsx`, `QuotationList.jsx`, `CatalogModal.jsx`
- `src/pages/Sales/` — `InvoiceFormModal.jsx`, `InvoiceList.jsx`, `OrderSummary.jsx`, `DispatchFormModal.jsx`
- `src/pages/Challan/` — `ChallanFormModal.jsx`, `ChallanList.jsx`
- `src/pages/Clients/` — `ClientQuotationsModal.jsx`, `ClientQuotationsView.jsx`, `QuotationTrackView.jsx`
- `src/pages/Payments/` — Payment tracking
- `src/services/` — Supabase CRUD & business logic services (`InvoiceService.js`, `quotationService.js`, `StockInService.js`, `minStockService.js`, `deadStockService.js`, `DashboardService.js`, etc.)

## 3. Critical Rules & Conventions
1. **Do NOT alter stock or pricing calculation formulas** unless explicitly requested:
   - Stock math: `Opening + Purchase + StockIn(Adjustment) + SalesReturn - Sales - PurchaseReturn`.
   - Quotation `TAX %` column in `ItemLinesTable.jsx` is locked to `18%` (`disabled`, `readOnly`).
2. **Shared `ItemLinesTable.jsx`:**
   - Purchase & Purchase Return pass `priceLabel="Purchase Rate"`; Quotation/Sales use default `"Unit Price"`.
   - Keep `ItemLinesTable.jsx` backward-compatible across all callers.
3. **Supabase `inventory_summary` constraints:**
   - `item_name` is `NOT NULL`. Always include `item_name` when upserting by `item_code`.
   - Text columns (`item_code`, `item_name`, `category`, `brand`) are `varchar(255)` — always `.slice(0, 255)` before upserting.
4. **Stock Adjustments:**
   - Recorded in the `stock_in` table via `StockInService.js` (`createStockIn`) with positive or negative `qty` and a required `remark` for audit trail.
5. **Minimum Stock Alerts:**
   - Stored in `inventory_summary.min_stock` via `minStockService.js`.
   - Dispatch `window.dispatchEvent(new Event('minStockUpdated'))` **after** Supabase upsert succeeds so `RestockAlertPopup.jsx` updates immediately.
6. **Build Verification:**
   - Run `npm run build` from `Master-System/` to verify zero Vite/JSX errors.
