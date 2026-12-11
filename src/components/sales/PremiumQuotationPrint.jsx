import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Mail, Instagram, MapPin } from 'lucide-react';
const logoImg = '/logo.png';
const heroImg = '/hero-banner.jpg';
import firstImg from '../../assets/first.png';
import secondImg from '../../assets/second.png';
const thirdImg = '/brand-showcase.jpg';
const pgLogo = '/logo.png';
const upiImg = '/upi-qr-code.png';
const locationQrImg = '/scan-to-reach-us.png';
const customerCareImg = null;
import useDataStore from '../../store/dataStore';

/* ============================================================================
 * LUXURY COLOR PALETTE (Parekh Gallerium Showroom Branding)
 * ========================================================================== */
export const PDF_THEME = {
  primaryDark: '#0B1010',
  deepBlueGreen: '#152326',
  warmIvory: '#F5F2EB',
  softWhite: '#FBFAF7',
  charcoal: '#242827',
  stoneGrey: '#C9C5BC',
  borderGrey: '#D8D3C9',
  champagneGold: '#C6A15B',
  lightGold: '#D8BC82',
  secondaryText: '#6F716D',
  textOnDark: '#F5F1E8',
  altRowBg: '#F1EEE7',
  statusPending: '#B08A45',
  statusApproved: '#526B5C',
  statusRejected: '#8A5650',
  statusNeutral: '#737875',
};

/* ============================================================================
 * PAGE GEOMETRY  (single source of truth — every number derives from here)
 * ========================================================================== */
const MM_TO_PX = 96 / 25.4;
const PAGE_W_MM = 210;
// 1mm shorter than A4 (297) so sub-pixel rounding never spills onto a blank page.
const PAGE_H_MM = 296;
const PAD_TOP_MM = 8;
const PAD_X_MM = 10;
// Bottom padding reserves the space used by the absolute footer (~9mm) plus a gap.
const PAD_BOTTOM_MM = 16;
const CONTENT_W_MM = PAGE_W_MM - PAD_X_MM * 2; // 190mm
const BODY_H_MM = PAGE_H_MM - PAD_TOP_MM - PAD_BOTTOM_MM; // 272mm
const BODY_H_PX = BODY_H_MM * MM_TO_PX;
// Safety buffer per page (px) to absorb sub-pixel differences between measure and print.
const SAFETY_PX = 6;

/* ============================================================================
 * PURE HELPERS
 * ========================================================================== */
const getCleanedDescription = (desc, code) => {
  if (!desc) return '';
  if (!code) return desc;
  const escapedCode = code.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');
  const patterns = [
    new RegExp(`\\s*-\\s*\\(\\s*${escapedCode}\\s*\\)`, 'i'),
    new RegExp(`\\s*\\(\\s*${escapedCode}\\s*\\)`, 'i'),
    new RegExp(`\\s*-\\s*${escapedCode}`, 'i'),
  ];
  let cleaned = desc;
  for (const p of patterns) cleaned = cleaned.replace(p, '');
  return cleaned.trim();
};

const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

// One formatter everywhere so row amounts and subtotals always agree.
const money = (n) =>
  Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const formatDate = (dateString) => {
  if (!dateString) return '';
  const d = new Date(dateString);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
};

/** Flatten raw items into typed rows: section_header | subsection | product | subtotal */
function buildRows(items, inventoryItems, inventoryMapProp) {
  let inventoryMap = inventoryMapProp;
  if (!inventoryMap) {
    inventoryMap = new Map();
    (inventoryItems || []).forEach((i) => {
      const key = i.ItemCode || i.code;
      if (key && !inventoryMap.has(key)) inventoryMap.set(key, i);
    });
  }

  const filtered = (items || []).filter((it) => (it.itemCode || it.description) && !it.isAdded && !it.is_added && !it.addedOnReplacement && !it.added_on_replacement);
  const rows = [];
  let subtotal = { qty: 0, amt: 0 };
  let hasItems = false;

  const pushSubtotal = () => {
    if (!hasItems) return;
    rows.push({ type: 'subtotal', qty: subtotal.qty, amount: round2(subtotal.amt) });
    subtotal = { qty: 0, amt: 0 };
    hasItems = false;
  };

  filtered.forEach((item) => {
    if (item.type === 'section') {
      pushSubtotal();
      if (item.description) {
        rows.push({ type: 'section_header', name: item.description, isContinuation: false });
      }
      return;
    }
    if (item.type === 'subsection') {
      rows.push({ type: 'subsection', description: item.description });
      return;
    }

    const qty = Number(item.quantity || 0);
    const unitPrice = Number(item.unitPrice || 0);
    const discountPercent = Number(item.discountPercent || 0);
    const addDiscount = Number(item.addDiscount || 0);

    const gross = qty * unitPrice;
    const afterFirst = gross - gross * (discountPercent / 100);
    const afterAdd = afterFirst - afterFirst * (addDiscount / 100);
    const amount = round2(afterAdd);
    const netRate = qty > 0 ? round2(amount / qty) : 0;

    const codeKey = (item.itemCode || '').toString().trim().toLowerCase();
    const inv = inventoryMap.get(item.itemCode) || inventoryMap.get(codeKey);
    const imageUrl =
      item.thumbnail_supabase_url || item.thumbnail || item.image || (inv ? inv.Thumbnail || inv.product_image_supabase_url || inv.product_image_url : '') || '';
    const rawUom = item.unit || item.uom || item.UOM || (inv ? inv.UOM || inv.uom || inv.ItmQtyUOM || inv.unit : '');
    const uom = (rawUom && String(rawUom).trim()) ? String(rawUom).trim() : 'PCS';
    const rawBrand = item.brand || item.BrandName || (inv ? (inv.BrandName || inv.brand || '') : '');
    const brand = rawBrand && typeof rawBrand === 'string' ? rawBrand.trim() : (rawBrand || '');

    subtotal.qty += qty;
    subtotal.amt += amount;
    hasItems = true;

    rows.push({
      ...item,
      type: 'product',
      brand,
      quantity: qty,
      unitPrice,
      discountPercent,
      addDiscount,
      netRate,
      amount,
      imageUrl,
      uom,
    });
  });

  pushSubtotal();
  return rows;
}

/**
 * Group rows into atomic blocks that must never be separated:
 *  - section/subsection headers stay with the next product
 *  - a subtotal stays with the product(s) it totals
 */
function buildBlocks(rows) {
  const blocks = [];
  let pending = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (r.type === 'section_header' || r.type === 'subsection') {
      pending.push(i);
    } else if (r.type === 'product') {
      pending.push(i);
      while (i + 1 < rows.length && rows[i + 1].type === 'subtotal') {
        pending.push(i + 1);
        i++;
      }
      blocks.push(pending);
      pending = [];
    } else {
      pending.push(i);
    }
  }
  if (pending.length) blocks.push(pending);
  return blocks;
}

/** Pack blocks into pages using MEASURED heights (px). */
function paginate(rows, m) {
  const blocks = buildBlocks(rows);
  const pages = [];
  let cur = null;
  let activeSection = '';

  const contdHeight = (name) => m.contd[name] ?? m.sectionFallback;
  const startPage = () => {
    cur = {
      rows: [],
      used: m.logo + m.thead + (pages.length === 0 ? m.heading : 0) + SAFETY_PX,
    };
  };

  for (const block of blocks) {
    const blockRows = block.map((i) => rows[i]);
    const blockH = block.reduce((s, i) => s + (m.rows[i] || 0), 0);
    const startsWithSection = blockRows[0].type === 'section_header';

    if (!cur) startPage();

    const contdNeeded = () => Boolean(activeSection) && !startsWithSection && cur.rows.length === 0;
    let extra = contdNeeded() ? contdHeight(activeSection) : 0;

    if (cur.rows.length > 0 && (startsWithSection || cur.used + blockH > BODY_H_PX)) {
      pages.push(cur);
      startPage();
      extra = contdNeeded() ? contdHeight(activeSection) : 0;
    }

    if (extra) {
      cur.rows.push({ type: 'section_header', name: activeSection, isContinuation: true });
      cur.used += extra;
    }

    blockRows.forEach((r) => {
      cur.rows.push(r);
      if (r.type === 'section_header') activeSection = r.name;
    });
    cur.used += blockH;

    if (cur.used > BODY_H_PX) {
      // eslint-disable-next-line no-console
      console.warn('[QuotationPrint] A single row block is taller than one page.', blockRows);
    }
  }

  if (cur && cur.rows.length) pages.push(cur);
  return pages.map((p) => p.rows);
}

/* ============================================================================
 * WAIT HELPERS  (fonts + images must be settled BEFORE measuring)
 * ========================================================================== */
const waitForFonts = async () => {
  if (!document.fonts) return;
  try {
    await Promise.all([300, 400, 500, 600, 700].map((w) => document.fonts.load(`${w} 12px Inter`)));
    await document.fonts.ready;
  } catch (e) {
    /* fall through */
  }
};

const waitForImages = (root, timeoutMs = 1500) => {
  const imgs = Array.from(root.querySelectorAll('img'));
  const all = Promise.all(
    imgs.map((img) =>
      img.complete
        ? Promise.resolve()
        : new Promise((res) => {
          img.addEventListener('load', res, { once: true });
          img.addEventListener('error', res, { once: true });
        })
    )
  );
  return Promise.race([all, new Promise((res) => setTimeout(res, timeoutMs))]);
};

/* ============================================================================
 * STATIC COMPONENTS
 * ========================================================================== */
const TABLE_CLASS = 'w-full text-left text-sm border-collapse';
const TABLE_STYLE = { tableLayout: 'fixed' };

const Logo = () => (
  <div className="mb-6">
    <img
      src={logoImg}
      alt="Parekh Sanitary Stores Logo"
      className="h-[65px] object-contain origin-left mix-blend-multiply"
    />
  </div>
);

const ProductHeading = () => (
  <h2
    className="text-3xl font-bold mb-6 uppercase tracking-wider"
    style={{ color: PDF_THEME.deepBlueGreen }}
  >
    Product Details
  </h2>
);

const SectionRow = ({ name, isContinuation, showAdd, as: Tag = 'td', dataProps }) => (
  <tr {...dataProps}>
    <Tag
      colSpan={showAdd ? 8 : 7}
      className="pt-4 pb-1.5 px-2 text-left font-bold text-[18px] uppercase tracking-widest border-b-2"
      style={{
        backgroundColor: PDF_THEME.softWhite,
        color: PDF_THEME.deepBlueGreen,
        borderColor: PDF_THEME.champagneGold,
      }}
    >
      {name} {isContinuation ? '(Contd.)' : ''}
    </Tag>
  </tr>
);

const ColumnHeader = ({ showAdd }) => (
  <tr
    className="font-bold text-[11px] tracking-wider uppercase border-y-2 bg-[#152326] text-white"
    style={{
      backgroundColor: '#152326',
      color: '#FFFFFF',
      borderTopColor: PDF_THEME.champagneGold,
      borderBottomColor: '#152326',
      WebkitPrintColorAdjust: 'exact',
      printColorAdjust: 'exact',
    }}
  >
    <th className="py-2.5 px-1 text-center w-[12%] bg-[#152326] text-white">Image</th>
    <th className={`py-2.5 px-1 text-left bg-[#152326] text-white ${showAdd ? 'w-[28%]' : 'w-[37%]'}`}>Product Details</th>
    <th className="py-2.5 px-1 text-center w-[7%] bg-[#152326] text-white">Qty</th>
    <th className="py-2.5 px-1 text-right w-[13%] bg-[#152326] text-white">List Price</th>
    <th className="py-2.5 px-1 text-center w-[9%] whitespace-nowrap bg-[#152326] text-white">Dis %</th>
    {showAdd && <th className="py-2.5 px-1 text-center w-[9%] whitespace-nowrap bg-[#152326] text-white">Add Dis %</th>}
    <th className="py-2.5 px-1 text-right w-[10%] bg-[#152326] text-white">Net Rate</th>
    <th className="py-2.5 px-1 text-right w-[12%] bg-[#152326] text-white">Amount</th>
  </tr>
);

const ProductTableHead = ({ showAdd, leadingSection, theadProps }) => (
  <thead className="table-header-group" {...theadProps}>
    {leadingSection && (
      <SectionRow
        name={leadingSection.name}
        isContinuation={leadingSection.isContinuation}
        showAdd={showAdd}
        as="th"
      />
    )}
    <ColumnHeader showAdd={showAdd} />
  </thead>
);

const RowView = ({ row, showAdd, dataProps }) => {
  const span = showAdd ? 8 : 7;

  if (row.type === 'section_header') {
    return (
      <SectionRow
        name={row.name}
        isContinuation={row.isContinuation}
        showAdd={showAdd}
        dataProps={dataProps}
      />
    );
  }

  if (row.type === 'subsection') {
    return (
      <tr {...dataProps}>
        <td
          colSpan={span}
          className="py-1.5 px-3 text-center font-bold text-[11px] uppercase tracking-widest border-y"
          style={{
            backgroundColor: PDF_THEME.deepBlueGreen,
            color: PDF_THEME.textOnDark,
            borderColor: PDF_THEME.borderGrey,
            WebkitPrintColorAdjust: 'exact',
            printColorAdjust: 'exact',
          }}
        >
          {row.description}
        </td>
      </tr>
    );
  }

  if (row.type === 'subtotal') {
    return (
      <tr
        className="border-y-2"
        style={{ borderColor: PDF_THEME.borderGrey }}
        {...dataProps}
      >
        <td
          colSpan={2}
          className="py-2 px-1 text-center font-bold text-xs uppercase tracking-widest"
          style={{ color: PDF_THEME.deepBlueGreen }}
        >
          Total
        </td>
        <td
          className="py-2 px-1 text-center font-bold text-xs"
          style={{ color: PDF_THEME.charcoal }}
        >
          {row.qty}
        </td>
        <td colSpan={showAdd ? 4 : 3}></td>
        <td
          className="py-2 px-1 text-right font-bold text-xs whitespace-nowrap"
          style={{ color: PDF_THEME.champagneGold }}
        >
          ₹ {money(row.amount)}
        </td>
      </tr>
    );
  }

  const desc = getCleanedDescription(row.description, row.itemCode);
  return (
    <tr
      className="border-b"
      style={{ borderColor: PDF_THEME.borderGrey }}
      {...dataProps}
    >
      <td className="py-1.5 px-2 text-center align-middle">
        {row.imageUrl ? (
          <img src={row.imageUrl} alt="product" className="h-[100px] w-auto max-w-full object-contain mx-auto" />
        ) : (
          <div
            className="h-[100px] w-full max-w-[180px] flex items-center justify-center mx-auto"
            style={{ color: PDF_THEME.stoneGrey }}
          >
            <span className="text-[11px]">No Img</span>
          </div>
        )}
      </td>
      <td className="py-1.5 px-2 text-left align-top">
        <div
          className="font-bold text-[11px] break-words"
          style={{ color: PDF_THEME.deepBlueGreen }}
        >
          {row.itemCode || '-'}
        </div>
        {desc && (
          <div
            className="text-[9px] mt-0.5 pr-2 leading-tight break-words"
            style={{ color: PDF_THEME.secondaryText }}
          >
            {desc}
          </div>
        )}
        {row.brand && (
          <div
            className="text-[9px] font-bold mt-0.5 uppercase tracking-wider"
            style={{ color: PDF_THEME.deepBlueGreen }}
          >
            {row.brand}
          </div>
        )}
      </td>
      <td className="py-1.5 px-1 text-center align-top">
        <div className="text-[11px]" style={{ color: PDF_THEME.charcoal }}>{row.quantity}</div>
        <div className="text-[9px] mt-0.5 uppercase" style={{ color: PDF_THEME.secondaryText }}>{row.uom || 'PCS'}</div>
      </td>
      <td className="py-1.5 px-2 text-right align-top text-[11px] whitespace-nowrap" style={{ color: PDF_THEME.charcoal }}>
        ₹ {money(row.unitPrice)}
      </td>
      <td className="py-1.5 px-1 text-center align-top text-[11px] whitespace-nowrap" style={{ color: PDF_THEME.charcoal }}>
        {row.discountPercent > 0 ? `${row.discountPercent.toFixed(3)}%` : '-'}
      </td>
      {showAdd && (
        <td className="py-1.5 px-1 text-center align-top text-[11px] whitespace-nowrap" style={{ color: PDF_THEME.charcoal }}>
          {row.addDiscount > 0 ? `${row.addDiscount.toFixed(3)}%` : '-'}
        </td>
      )}
      <td className="py-1.5 px-2 text-right align-top text-[11px] whitespace-nowrap" style={{ color: PDF_THEME.charcoal }}>
        {money(row.netRate)}
      </td>
      <td className="py-1.5 px-2 text-right align-top text-[11px] font-semibold whitespace-nowrap" style={{ color: PDF_THEME.charcoal }}>
        ₹ {money(row.amount)}
      </td>
    </tr>
  );
};

/** Fixed A4 page. Never clips silently: overflow is visible and warned about. */
const PageWrapper = ({ children, isLast = false, label = 'page' }) => {
  const bodyRef = useRef(null);

  useEffect(() => {
    const el = bodyRef.current;
    if (el && el.scrollHeight > el.clientHeight + 1) {
      // eslint-disable-next-line no-console
      console.warn(
        `[QuotationPrint] "${label}" content (${el.scrollHeight}px) exceeds page body (${el.clientHeight}px).`
      );
    }
  });

  return (
    <div className={`qp-page ${isLast ? 'qp-last' : ''}`}>
      <div ref={bodyRef} className="qp-body">
        {children}
      </div>
      <div className="qp-footer">7880011158 | info@parekhgallerium.com | IG - @parekh_gallerium</div>
    </div>
  );
};

/* ============================================================================
 * MAIN COMPONENT
 * ========================================================================== */
export default function PremiumQuotationPrint({
  initialData,
  basicInfo,
  otherInfo,
  items,
  summary,
  notes,
  inventoryItems,
  inventoryMap,
  documentTitle = 'Quotation',
  showAddDiscount,
  brandTotals,
  printBrandWiseSummary,
  onReady,
  coverImage,
}) {
  const showAdd = showAddDiscount !== false;

  const quotationNo = initialData?.quotationNo || initialData?.docNo || 'Draft';
  const createdOn = initialData?.date || initialData?.docDate || new Date().toISOString().split('T')[0];
  const formattedDate = formatDate(createdOn);

  const isRevision = Boolean(
    (quotationNo && /-R\d+$/i.test(quotationNo)) ||
    initialData?.isRevisionMode ||
    initialData?.revisedDate ||
    initialData?.revised_date ||
    initialData?.details?.revisedDate
  );

  const rawRevisedDate =
    initialData?.revisedDate ||
    initialData?.revised_date ||
    initialData?.details?.revisedDate ||
    initialData?.created_at ||
    initialData?.updated_at ||
    new Date().toISOString();

  const formattedRevisedDate = isRevision ? formatDate(rawRevisedDate) : null;
  const staticSalesperson = otherInfo?.salesPerson || initialData?.salesPerson || 'Admin';

  const customers = useDataStore((s) => s.customers);
  const linkedCustomer = useMemo(
    () =>
      (customers || []).find(
        (c) =>
          c.name === basicInfo?.customer ||
          c.company === basicInfo?.customer ||
          (c.firstName && basicInfo?.customer?.includes(c.firstName))
      ),
    [customers, basicInfo?.customer]
  );

  const dynamicSalesperson = linkedCustomer?.salesPerson || staticSalesperson;
  const dynamicSalesNumber = linkedCustomer?.salesNo || otherInfo?.salesNumber || '-';
  const dynamicQuortperson = linkedCustomer?.quortPerson || otherInfo?.quortPerson || '-';
  const dynamicQuortMobile = linkedCustomer?.quortMobileNumber || otherInfo?.quortMobile || '-';

  /* ---------- rows ---------- */
  const rows = useMemo(() => buildRows(items, inventoryItems, inventoryMap), [items, inventoryItems, inventoryMap]);
  const sectionNames = useMemo(
    () => Array.from(new Set(rows.filter((r) => r.type === 'section_header').map((r) => r.name))),
    [rows]
  );

  /* ---------- measure → paginate ---------- */
  const measureRef = useRef(null);
  const [pages, setPages] = useState(null);
  const onReadyRef = useRef(onReady);
  onReadyRef.current = onReady;

  useEffect(() => {
    let cancelled = false;
    if (typeof window !== 'undefined') window.__QUOTATION_PRINT_READY__ = false;

    (async () => {
      const root = measureRef.current;
      if (!root) return;

      await waitForFonts();
      await waitForImages(root);
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      if (cancelled) return;

      const h = (el) => (el ? el.getBoundingClientRect().height : 0);
      const q = (sel) => root.querySelector(sel);

      const rowHeights = rows.map((_, i) => h(q(`[data-row="${i}"]`)));
      const contd = {};
      sectionNames.forEach((name, i) => {
        contd[name] = h(q(`[data-contd="${i}"]`));
      });

      const metrics = {
        logo: h(q('[data-probe="logo"]')),
        heading: h(q('[data-probe="heading"]')),
        thead: h(q('[data-probe="thead"]')),
        sectionFallback: h(q('[data-contd="0"]')) || 40,
        rows: rowHeights,
        contd,
      };

      const result = paginate(rows, metrics);
      if (cancelled) return;

      setPages(result);
      requestAnimationFrame(() => {
        if (cancelled) return;
        window.__QUOTATION_PRINT_READY__ = true;
        if (onReadyRef.current) onReadyRef.current();
      });
    })();

    return () => {
      cancelled = true;
    };
  }, [rows, sectionNames, showAdd]);

  /* ---------- render ---------- */
  return (
    <div
      className="text-slate-800 font-sans"
      id="premium-quotation-print"
      data-pagination-ready={pages ? 'true' : 'false'}
    >
      <style>
        {`
          @import url('https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&display=swap');

          #premium-quotation-print, #premium-quotation-print * {
            font-family: 'Inter', -apple-system, sans-serif !important;
          }

          #premium-quotation-print { width: ${PAGE_W_MM}mm; margin: 0 auto; }

          #premium-quotation-print .qp-page {
            position: relative;
            width: ${PAGE_W_MM}mm;
            height: ${PAGE_H_MM}mm;
            padding: ${PAD_TOP_MM}mm ${PAD_X_MM}mm ${PAD_BOTTOM_MM}mm ${PAD_X_MM}mm;
            box-sizing: border-box;
            background: ${PDF_THEME.softWhite};
            color: ${PDF_THEME.charcoal};
            overflow: visible;
            break-after: page;
            page-break-after: always;
            break-inside: avoid;
          }
          #premium-quotation-print .qp-page.qp-last {
            break-after: auto;
            page-break-after: auto;
          }
          #premium-quotation-print .qp-body { width: 100%; height: 100%; }
          #premium-quotation-print .qp-footer {
            position: absolute;
            left: ${PAD_X_MM}mm;
            right: ${PAD_X_MM}mm;
            bottom: 0;
            padding: 8px 0;
            border-top: 1px solid ${PDF_THEME.borderGrey};
            text-align: center;
            font-size: 12px;
            font-weight: 500;
            color: ${PDF_THEME.secondaryText};
            background: ${PDF_THEME.softWhite};
          }

          @media screen {
            #premium-quotation-print { background: ${PDF_THEME.warmIvory}; padding: 16px 0; }
            #premium-quotation-print .qp-page {
              margin: 0 auto 24px auto;
              box-shadow: 0 1px 6px rgba(0,0,0,.15);
            }
          }

          @media print {
            @page { size: A4; margin: 0; }
            html, body {
              margin: 0 !important; padding: 0 !important;
              height: auto !important; overflow: visible !important;
              -webkit-print-color-adjust: exact; print-color-adjust: exact;
            }
            #premium-quotation-print { margin: 0 !important; padding: 0 !important; background: transparent !important; }
            #premium-quotation-print .qp-page { margin: 0 !important; box-shadow: none !important; }
            #premium-quotation-print .qp-measure { display: none !important; }
            #premium-quotation-print tr { break-inside: avoid; page-break-inside: avoid; }
          }
        `}
      </style>

      {/* ── Hidden measuring layer ── */}
      <div
        ref={measureRef}
        className="qp-measure"
        aria-hidden="true"
        style={{
          position: 'absolute',
          left: '-10000px',
          top: 0,
          width: `${CONTENT_W_MM}mm`,
          visibility: 'hidden',
          pointerEvents: 'none',
        }}
      >
        <div data-probe="logo" style={{ display: 'flow-root' }}>
          <Logo />
        </div>
        <div data-probe="heading" style={{ display: 'flow-root' }}>
          <ProductHeading />
        </div>
        <table className={TABLE_CLASS} style={TABLE_STYLE}>
          <ProductTableHead showAdd={showAdd} theadProps={{ 'data-probe': 'thead' }} />
          <tbody>
            {rows.map((row, i) => (
              <RowView key={i} row={row} showAdd={showAdd} dataProps={{ 'data-row': i }} />
            ))}
            {sectionNames.map((name, i) => (
              <RowView
                key={`contd-${i}`}
                row={{ type: 'section_header', name, isContinuation: true }}
                showAdd={showAdd}
                dataProps={{ 'data-contd': i }}
              />
            ))}
          </tbody>
        </table>
      </div>

      {/* ── PAGE 1: Cover + Client Info ── */}
      <PageWrapper label="cover">
        <div className="flex flex-col h-full">
          <div className="flex justify-between items-center mb-2 shrink-0">
            <div>
              <img
                src={logoImg}
                alt="Parekh Sanitary Stores Logo"
                className="h-[65px] object-contain origin-left mix-blend-multiply"
              />
            </div>
            <div className="text-sm space-y-1 text-right" style={{ color: PDF_THEME.secondaryText }}>
              <div><span className="font-medium mr-2" style={{ color: PDF_THEME.deepBlueGreen }}>Document # :</span> {quotationNo}</div>
              {basicInfo?.typeOfQuotation && (
                <div><span className="font-medium mr-2" style={{ color: PDF_THEME.deepBlueGreen }}>Quotation Name :</span> {basicInfo.typeOfQuotation}</div>
              )}
              <div><span className="font-medium mr-2" style={{ color: PDF_THEME.deepBlueGreen }}>Created On :</span> {formattedDate}</div>
              {Boolean(isRevision && formattedRevisedDate) && (
                <div><span className="font-medium mr-2" style={{ color: PDF_THEME.deepBlueGreen }}>Revised Date :</span> {formattedRevisedDate}</div>
              )}
            </div>
          </div>

          <div className="w-full shrink-0 mb-3 overflow-hidden flex items-center justify-center">
            <img
              src={coverImage || heroImg || firstImg}
              alt="Luxury Bathroom Cover"
              className="w-full h-auto object-contain block"
            />
          </div>

          <div className="mt-4 mb-3 shrink-0">
            <h1 className="text-2xl font-bold tracking-wider uppercase" style={{ color: PDF_THEME.deepBlueGreen }}>{documentTitle}</h1>
          </div>

          <div className="flex-1 min-h-0 flex flex-col justify-start">
            {/* Main Info Grid: Client Info + QR/Contact Column */}
            <div className="flex gap-6 items-start mt-1">
              {/* Left Column: Client & Representative Information */}
              <div className="w-[60%] flex flex-col overflow-hidden">
                <table className="-mt-1 text-[13px] border-collapse w-full" style={{ borderSpacing: 0, color: PDF_THEME.charcoal }}>
                  <tbody>
                    <tr>
                      <td className="font-semibold pr-3 pb-1 whitespace-nowrap align-top w-[34%]" style={{ color: PDF_THEME.deepBlueGreen }}>Client Name</td>
                      <td className="pr-2 pb-1 align-top" style={{ color: PDF_THEME.secondaryText }}>:</td>
                      <td className="pb-1 uppercase align-top font-medium" style={{ color: PDF_THEME.charcoal }}>{basicInfo?.customer || 'Walk-in Customer'}</td>
                    </tr>
                    {basicInfo?.areaPinCode && (
                      <tr>
                        <td className="py-0.5"></td>
                        <td className="py-0.5"></td>
                        <td className="py-0.5 leading-tight text-xs" style={{ color: PDF_THEME.secondaryText }}>{basicInfo.areaPinCode}</td>
                      </tr>
                    )}
                    {basicInfo?.address && (
                      <tr>
                        <td className="py-0.5"></td>
                        <td className="py-0.5"></td>
                        <td className="py-0.5 uppercase leading-tight text-xs" style={{ color: PDF_THEME.secondaryText }}>{basicInfo.address}</td>
                      </tr>
                    )}
                    {basicInfo?.cityState && (
                      <tr>
                        <td className="py-0.5"></td>
                        <td className="py-0.5"></td>
                        <td className="py-0.5 uppercase leading-tight text-xs" style={{ color: PDF_THEME.secondaryText }}>{basicInfo.cityState}, India</td>
                      </tr>
                    )}
                    <tr>
                      <td className="font-semibold pr-3 py-1 whitespace-nowrap" style={{ color: PDF_THEME.deepBlueGreen }}>Client Number</td>
                      <td className="pr-2 py-1" style={{ color: PDF_THEME.secondaryText }}>:</td>
                      <td className="py-1" style={{ color: PDF_THEME.charcoal }}>{basicInfo?.mobile || '-'}</td>
                    </tr>
                    <tr>
                      <td className="font-semibold pr-3 py-1 whitespace-nowrap" style={{ color: PDF_THEME.deepBlueGreen }}>Client Location</td>
                      <td className="pr-2 py-1" style={{ color: PDF_THEME.secondaryText }}>:</td>
                      <td className="py-1 uppercase" style={{ color: PDF_THEME.charcoal }}>{basicInfo?.cityState?.split('/')[0] || '-'}</td>
                    </tr>
                    <tr>
                      <td className="font-semibold pr-3 py-1 whitespace-nowrap" style={{ color: PDF_THEME.deepBlueGreen }}>Salesperson</td>
                      <td className="pr-2 py-1" style={{ color: PDF_THEME.secondaryText }}>:</td>
                      <td className="py-1 uppercase" style={{ color: PDF_THEME.charcoal }}>{dynamicSalesperson}</td>
                    </tr>
                    <tr>
                      <td className="font-semibold pr-3 py-1 whitespace-nowrap" style={{ color: PDF_THEME.deepBlueGreen }}>Sales Number</td>
                      <td className="pr-2 py-1" style={{ color: PDF_THEME.secondaryText }}>:</td>
                      <td className="py-1" style={{ color: PDF_THEME.charcoal }}>{dynamicSalesNumber}</td>
                    </tr>
                    <tr>
                      <td className="font-semibold pr-3 py-1 whitespace-nowrap" style={{ color: PDF_THEME.deepBlueGreen }}>Quotation Person</td>
                      <td className="pr-2 py-1" style={{ color: PDF_THEME.secondaryText }}>:</td>
                      <td className="py-1 uppercase" style={{ color: PDF_THEME.charcoal }}>{dynamicQuortperson}</td>
                    </tr>
                    <tr>
                      <td className="font-semibold pr-3 py-1 whitespace-nowrap" style={{ color: PDF_THEME.deepBlueGreen }}>Quotation Mobile</td>
                      <td className="pr-2 py-1" style={{ color: PDF_THEME.secondaryText }}>:</td>
                      <td className="py-1" style={{ color: PDF_THEME.charcoal }}>{dynamicQuortMobile}</td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {/* Right Column: QR Code + Aligned Address directly underneath */}
              <div className="w-[40%] flex flex-col space-y-2 -mt-1">
                {/* QR Box shifted slightly upwards */}
                <div
                  className="flex flex-col items-center justify-center p-2 rounded-lg border text-center"
                  style={{ borderColor: PDF_THEME.borderGrey, backgroundColor: PDF_THEME.softWhite }}
                >
                  <img src={locationQrImg} alt="Scan to reach us" className="w-[95px] h-[95px] object-contain mb-1" />
                  <div className="text-[11px] font-bold uppercase tracking-wider" style={{ color: PDF_THEME.deepBlueGreen }}>
                    Scan To Reach Us
                  </div>
                  <div className="text-[9px] mt-0.5 leading-tight" style={{ color: PDF_THEME.secondaryText }}>
                    Scan with phone camera to navigate to showroom
                  </div>
                </div>

                {/* Showroom Contact & Address directly below QR box */}
                <div className="space-y-1.5 pt-1 px-1">
                  <div className="flex items-center gap-2 text-[12px]" style={{ color: PDF_THEME.charcoal }}>
                    <div
                      className="w-5 h-5 flex items-center justify-center rounded shrink-0"
                      style={{ backgroundColor: PDF_THEME.warmIvory, color: PDF_THEME.deepBlueGreen }}
                    >
                      <Mail size={12} />
                    </div>
                    <span className="truncate">info@parekhgallerium.com</span>
                  </div>
                  <div className="flex items-center gap-2 text-[12px]" style={{ color: PDF_THEME.charcoal }}>
                    <div
                      className="w-5 h-5 flex items-center justify-center rounded shrink-0"
                      style={{ backgroundColor: PDF_THEME.warmIvory, color: PDF_THEME.deepBlueGreen }}
                    >
                      <Instagram size={12} />
                    </div>
                    <span className="truncate">parekh_gallerium</span>
                  </div>
                  <div className="flex items-start gap-2 text-[11px]" style={{ color: PDF_THEME.charcoal }}>
                    <div
                      className="w-5 h-5 flex items-center justify-center rounded shrink-0 mt-0.5"
                      style={{ backgroundColor: PDF_THEME.warmIvory, color: PDF_THEME.deepBlueGreen }}
                    >
                      <MapPin size={12} />
                    </div>
                    <span className="leading-snug text-[10px]" style={{ color: PDF_THEME.secondaryText }}>
                      6M84+9HF, New Dhamtari Rd, RishabhNagar and Pawan Vihar Colony, Pachpedi Naka, Raipur, CG 492001
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </PageWrapper>

      {/* ── PRODUCT PAGES (measured pagination) ── */}
      {pages &&
        pages.map((pageRows, pageIdx) => {
          const first = pageRows[0];
          const leadingSection = first && first.type === 'section_header' ? first : null;
          const bodyRows = leadingSection ? pageRows.slice(1) : pageRows;

          return (
            <PageWrapper key={`products-${pageIdx}`} label={`products-${pageIdx + 1}`}>
              <Logo />
              {pageIdx === 0 && <ProductHeading />}
              <table className={TABLE_CLASS} style={TABLE_STYLE}>
                <ProductTableHead showAdd={showAdd} leadingSection={leadingSection} />
                <tbody>
                  {bodyRows.map((row, idx) => (
                    <RowView key={`${pageIdx}-${idx}`} row={row} showAdd={showAdd} />
                  ))}
                </tbody>
              </table>
            </PageWrapper>
          );
        })}

      {/* ── PAGE 4: Summary ── */}
      <PageWrapper label="summary">
        <Logo />
        <h2 className="text-3xl font-medium mb-8 uppercase tracking-wider" style={{ color: PDF_THEME.deepBlueGreen }}>Summary</h2>

        {(() => {
          const itemsFiltered = items?.filter(item => item.itemCode || item.description) || [];
          const sections = [];
          let curSection = { name: '', items: [] };

          itemsFiltered.forEach((item) => {
            if (item.type === 'section') {
              if (curSection.items.length > 0 || curSection.name !== '') sections.push(curSection);
              curSection = { name: item.description, items: [] };
            } else if (item.type !== 'subsection') {
              const unitPrice = Number(item.unitPrice || 0);
              const discountPercent = Number(item.discountPercent || 0);
              const addDiscountPercent = Number(item.addDiscount || 0);
              const qty = Number(item.quantity || 0);
              const mrp = unitPrice * qty;
              const firstDisc = mrp * (discountPercent / 100);
              const afterFirst = mrp - firstDisc;
              const secondDisc = afterFirst * (addDiscountPercent / 100);
              const disc = firstDisc + secondDisc;
              curSection.items.push({ mrp, disc, amount: mrp - disc });
            }
          });
          if (curSection.items.length > 0 || curSection.name !== '') sections.push(curSection);

          const rawSectionSummaryData = sections.filter(s => s.name).map(s => ({
            name: s.name,
            totalMRP: s.items.reduce((sum, i) => sum + i.mrp, 0),
            totalDiscount: s.items.reduce((sum, i) => sum + i.disc, 0),
            totalAmount: s.items.reduce((sum, i) => sum + i.amount, 0),
          }));

          const getSectionBaseKey = (name) => {
            if (!name) return '';
            const optionIdx = name.toUpperCase().indexOf('OPTION');
            if (optionIdx !== -1) {
              const base = name.substring(0, optionIdx).trim().toUpperCase();
              return base || name.trim().toUpperCase();
            }
            return name.trim().toUpperCase();
          };

          const cheapestSectionsMap = new Map();
          rawSectionSummaryData.forEach((sec) => {
            const baseKey = getSectionBaseKey(sec.name);
            if (!cheapestSectionsMap.has(baseKey)) {
              cheapestSectionsMap.set(baseKey, sec);
            } else {
              const existing = cheapestSectionsMap.get(baseKey);
              if (sec.totalAmount < existing.totalAmount) {
                cheapestSectionsMap.set(baseKey, sec);
              }
            }
          });

          const sectionSummaryData = Array.from(cheapestSectionsMap.values());

          const allMRP = sectionSummaryData.reduce((s, r) => s + r.totalMRP, 0);
          const allDiscount = sectionSummaryData.reduce((s, r) => s + r.totalDiscount, 0);
          const allAmount = sectionSummaryData.reduce((s, r) => s + r.totalAmount, 0);

          const rawNetTotal = (summary?.grossAmount || 0) - (summary?.discountAmount || 0);
          const taxRate = (rawNetTotal > 0 && summary?.taxAmount !== undefined && summary?.taxAmount !== null)
            ? (summary.taxAmount / rawNetTotal)
            : 0;
          const taxAmount = (summary?.taxAmount !== undefined && summary?.taxAmount !== null && rawSectionSummaryData.length === 0)
            ? Number(summary.taxAmount)
            : (allAmount * taxRate);
          const grandTotal = (summary?.totalAmount !== undefined && summary?.totalAmount !== null && rawSectionSummaryData.length === 0)
            ? Math.round(Number(summary.totalAmount))
            : Math.round(allAmount + taxAmount);
          const freightAmount = Number(basicInfo?.freightAmount ?? initialData?.freight_amount ?? initialData?.details?.basicInfo?.freightAmount ?? 0);

          if (sectionSummaryData.length === 0) {
            return (
              <div className="flex justify-end mt-4">
                <div className="w-80 space-y-3 text-sm">
                  <div className="flex justify-between" style={{ color: PDF_THEME.secondaryText }}>
                    <span>Gross Amount:</span>
                    <span style={{ color: PDF_THEME.charcoal }}>₹{Number(summary?.grossAmount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                  </div>
                  <div className="flex justify-between" style={{ color: PDF_THEME.secondaryText }}>
                    <span>Discount:</span>
                    <span style={{ color: PDF_THEME.charcoal }}>- ₹{Number(summary?.discountAmount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                  </div>
                  <div className="flex justify-between" style={{ color: PDF_THEME.secondaryText }}>
                    <span>Tax Amount:</span>
                    <span style={{ color: PDF_THEME.charcoal }}>+ ₹{Number(summary?.taxAmount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                  </div>
                  {freightAmount > 0 && (
                    <div className="flex justify-between" style={{ color: PDF_THEME.secondaryText }}>
                      <span>Freight:</span>
                      <span style={{ color: PDF_THEME.charcoal }}>₹{Number(freightAmount).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                    </div>
                  )}
                  <div className="flex justify-between font-bold text-lg pt-3 mt-2 border-t" style={{ borderColor: PDF_THEME.borderGrey }}>
                    <div>
                      <span style={{ color: PDF_THEME.deepBlueGreen }}>Grand Total:</span>
                      {freightAmount > 0 && (
                        <div className="text-[11px] font-normal italic" style={{ color: PDF_THEME.secondaryText }}>(excluding the freight amount)</div>
                      )}
                    </div>
                    <span style={{ color: PDF_THEME.champagneGold }}>₹{Math.round(Number(summary?.totalAmount || 0)).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                  </div>
                  {summary?.finalAmount && (
                    <div className="flex justify-between font-black text-xl pt-3 mt-2 border-t" style={{ borderColor: PDF_THEME.borderGrey }}>
                      <span style={{ color: PDF_THEME.deepBlueGreen }}>Final Amount:</span>
                      <span style={{ color: PDF_THEME.champagneGold }}>₹{Number(summary?.finalAmount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                    </div>
                  )}
                </div>
              </div>
            );
          }

          return (
            <>
              <table className="w-full text-left text-sm border-collapse" style={{ tableLayout: 'fixed' }}>
                <thead>
                  <tr
                    className="text-[12px] font-bold uppercase tracking-wider"
                    style={{ backgroundColor: PDF_THEME.deepBlueGreen, color: PDF_THEME.textOnDark }}
                  >
                    <th className="py-3 px-4 text-left w-[40%]">Section</th>
                    <th className="py-3 px-4 text-right w-[20%]">Total List Price</th>
                    <th className="py-3 px-4 text-right w-[20%]">Discount</th>
                    <th className="py-3 px-4 text-right w-[20%]">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {sectionSummaryData.map((sec, i) => (
                    <tr key={i} className="border-b" style={{ borderColor: PDF_THEME.borderGrey }}>
                      <td className="py-3 px-4 text-left text-[13px] uppercase font-medium" style={{ color: PDF_THEME.charcoal }}>{sec.name}</td>
                      <td className="py-3 px-4 text-right text-[13px] whitespace-nowrap" style={{ color: PDF_THEME.charcoal }}>₹&nbsp;{sec.totalMRP.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                      <td className="py-3 px-4 text-right text-[13px] whitespace-nowrap" style={{ color: PDF_THEME.charcoal }}>₹&nbsp;{sec.totalDiscount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                      <td className="py-3 px-4 text-right text-[13px] font-semibold whitespace-nowrap" style={{ color: PDF_THEME.charcoal }}>₹&nbsp;{sec.totalAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                    </tr>
                  ))}
                  <tr className="border-t-2" style={{ borderColor: PDF_THEME.borderGrey }}>
                    <td className="py-3 px-4 text-left text-[13px] font-black uppercase tracking-wide" style={{ color: PDF_THEME.deepBlueGreen }}>Total for all Sections</td>
                    <td className="py-3 px-4 text-right text-[13px] font-bold whitespace-nowrap" style={{ color: PDF_THEME.deepBlueGreen }}>₹&nbsp;{allMRP.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                    <td className="py-3 px-4 text-right text-[13px] font-bold whitespace-nowrap" style={{ color: PDF_THEME.deepBlueGreen }}>₹&nbsp;{allDiscount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                    <td className="py-3 px-4 text-right text-[13px] font-bold whitespace-nowrap" style={{ color: PDF_THEME.deepBlueGreen }}>₹&nbsp;{allAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                  </tr>
                  <tr>
                    <td colSpan="3" className="py-3 px-4 text-left text-[13px] font-medium" style={{ color: PDF_THEME.secondaryText }}>Tax Amount (GST)</td>
                    <td className="py-3 px-4 text-right text-[13px] font-medium whitespace-nowrap" style={{ color: PDF_THEME.secondaryText }}>₹&nbsp;{taxAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                  </tr>
                  {freightAmount > 0 && (
                    <tr>
                      <td colSpan="3" className="py-3 px-4 text-left text-[13px] font-medium" style={{ color: PDF_THEME.secondaryText }}>Freight</td>
                      <td className="py-3 px-4 text-right text-[13px] font-medium whitespace-nowrap" style={{ color: PDF_THEME.charcoal }}>₹&nbsp;{Number(freightAmount).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                    </tr>
                  )}
                  <tr className="border-t-2" style={{ borderColor: PDF_THEME.deepBlueGreen }}>
                    <td colSpan="3" className="py-4 px-4 text-left text-[15px] font-black uppercase tracking-wide" style={{ color: PDF_THEME.deepBlueGreen }}>
                      <div>Grand Total</div>
                      {freightAmount > 0 && (
                        <div className="text-[11px] font-normal normal-case italic tracking-normal" style={{ color: PDF_THEME.secondaryText }}>(excluding the freight amount)</div>
                      )}
                    </td>
                    <td className="py-4 px-4 text-right text-[15px] font-black whitespace-nowrap" style={{ color: PDF_THEME.champagneGold }}>₹&nbsp;{grandTotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                  </tr>
                  {summary?.finalAmount && (
                    <tr className="border-t" style={{ borderColor: PDF_THEME.borderGrey }}>
                      <td colSpan="3" className="py-4 px-4 text-left text-[15px] font-black uppercase tracking-wide" style={{ color: PDF_THEME.deepBlueGreen }}>Final Amount</td>
                      <td className="py-4 px-4 text-right text-[15px] font-black whitespace-nowrap" style={{ color: PDF_THEME.champagneGold }}>₹&nbsp;{Number(summary?.finalAmount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                    </tr>
                  )}
                </tbody>
              </table>

              {printBrandWiseSummary && brandTotals && brandTotals.length > 0 && (
                <div className="mt-8 break-inside-avoid">
                  <h3 className="text-xl font-bold mb-4 uppercase tracking-wider" style={{ color: PDF_THEME.deepBlueGreen }}>Brand-Wise Summary</h3>
                  <table className="w-full text-left text-sm border-collapse" style={{ tableLayout: 'fixed' }}>
                    <thead>
                      <tr
                        className="text-[12px] font-bold uppercase tracking-wider"
                        style={{ backgroundColor: PDF_THEME.deepBlueGreen, color: PDF_THEME.textOnDark }}
                      >
                        <th className="py-2 px-4 text-left w-[50%]">Brand Name</th>
                        <th className="py-2 px-4 text-center w-[25%]">Quantity</th>
                        <th className="py-2 px-4 text-right w-[25%]">Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {brandTotals.map((bt, i) => (
                        <tr key={i} className="border-b" style={{ borderColor: PDF_THEME.borderGrey }}>
                          <td className="py-2 px-4 text-left text-[13px] uppercase font-medium" style={{ color: PDF_THEME.charcoal }}>{bt.brand}</td>
                          <td className="py-2 px-4 text-center text-[13px]" style={{ color: PDF_THEME.charcoal }}>{bt.qty} PCS</td>
                          <td className="py-2 px-4 text-right text-[13px] font-semibold" style={{ color: PDF_THEME.charcoal }}>₹ {bt.amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          );
        })()}

        <p className="mt-6 text-[11px]" style={{ color: PDF_THEME.secondaryText }}>All prices are inclusive of GST and any other government taxes.</p>
      </PageWrapper>

      {/* ── PAGE 5: Terms & Conditions ── */}
      <PageWrapper label="terms">
        <Logo />
        <h2 className="text-3xl font-light mb-8 uppercase tracking-widest" style={{ color: PDF_THEME.deepBlueGreen }}>Terms &amp; Conditions</h2>

        <div className="space-y-8 text-sm">
          <div className="text-[11px] leading-snug space-y-1.5" style={{ color: PDF_THEME.charcoal }}>
            <p>1. Delivery Time - Delivery will be made within the estimated timeline after order confirmation.</p>
            <p>2. Payment Terms - Payment must be made as 100 % per agreed terms and schedule.</p>
            <p>3. RTGS / Bank Information - Payments should be transferred only to the provided bank account details.</p>
            <p>4. Order Confirmation - Orders will be confirmed only upon receipt of the purchase order and an advance payment of 100%.</p>
            <p>5. Billing Memo Details - The billing memo will be issued once the order dispatch has been verified.</p>
            <p>6. Delivery Address &amp; Delivery Terms - Goods will be delivered to the address provided by the customer.</p>
            <p>7. Delivery Restrictions - Any problem with the product must be reported within a maximum time span of 48 hours.</p>
            <p>8. Delivery Timeline &amp; Post-Delivery Requests - Any changes or requests after delivery may incur additional charges.</p>
            <p>9. Cancellation of Order or Any Item - Cancellation is subject to approval and applicable cancellation charges.</p>
            <p>10. Return Memo Policy - Returns are accepted only as per company policy and within specified time.</p>
            <p>11. Inspection of Goods - Goods must be inspected at the time of delivery.</p>
            <p>12. Freight Charges - Are applicable extra and vary depending on distance and material.</p>
            <p>13. Services - Installation or service, if any, will be provided as per agreed terms.</p>
            <p>14. Service Contact Person - Any service-related communication must be coordinated through the respective company technician as part of the grievance process.</p>
            <p>15. Dispatch Contact Person &amp; Details - Dispatch updates will be shared by the designated dispatch contact.</p>
            <p>16. Address Information - Customer must provide complete and correct address details.</p>
            <p>17. Force Majeure / Act of God - Delays due to uncontrollable events are not the seller's responsibility. The company shall not be held accountable in the event of any uncertainty or unforeseen circumstances..</p>
            <p>18. Disclaimer - Images, samples, and descriptions are for reference only.</p>
            <p>19. Jurisdiction &amp; Governing Law - This agreement shall be governed by the laws of India, and the courts at Raipur, Chhattisgarh shall have exclusive jurisdiction over all disputes arising here from.</p>
          </div>

          <div className="flex justify-between items-start mt-12">
            <div>
              <h3 className="font-bold mb-4 uppercase" style={{ color: PDF_THEME.deepBlueGreen }}>RTGS Information</h3>
              <div className="space-y-2">
                <div className="flex"><span className="w-32" style={{ color: PDF_THEME.secondaryText }}>Name</span> <span style={{ color: PDF_THEME.charcoal }}>: PAREKH SANITARY STORES</span></div>
                <div className="flex"><span className="w-32" style={{ color: PDF_THEME.secondaryText }}>Bank Name</span> <span style={{ color: PDF_THEME.charcoal }}>: INDUSIND BANK LTD.</span></div>
                <div className="flex"><span className="w-32" style={{ color: PDF_THEME.secondaryText }}>Bank Address</span> <span style={{ color: PDF_THEME.charcoal }}>: MG ROAD, RAIPUR</span></div>
                <div className="flex"><span className="w-32" style={{ color: PDF_THEME.secondaryText }}>Account No</span> <span style={{ color: PDF_THEME.charcoal }}>: 650014113803</span></div>
                <div className="flex"><span className="w-32" style={{ color: PDF_THEME.secondaryText }}>IFSC Code</span> <span style={{ color: PDF_THEME.charcoal }}>: INDB0000841</span></div>
              </div>
            </div>

            <div className="text-center">
              <h3 className="font-bold mb-3 uppercase" style={{ color: PDF_THEME.deepBlueGreen }}>Scan for UPI</h3>
              <div className="p-1 border-2 inline-block bg-white shadow-sm" style={{ borderColor: PDF_THEME.borderGrey }}>
                <img src={upiImg} alt="UPI QR Code" className="w-32 h-32 object-contain" />
              </div>
            </div>

            <div className="text-right">
              <div className="text-xs mb-10" style={{ color: PDF_THEME.secondaryText }}>Authorized Signatory</div>
              <div className="text-sm font-semibold border-t pt-2 inline-block min-w-[200px]" style={{ borderColor: PDF_THEME.borderGrey, color: PDF_THEME.deepBlueGreen }}>For Parekh Sanitary Stores</div>
            </div>
          </div>
          <div className="mt-8 text-center text-xs" style={{ color: PDF_THEME.secondaryText }}>
            This is a computer-generated {documentTitle.toLowerCase()}. No signature is required.
          </div>
        </div>
      </PageWrapper>

      {/* ── PAGE 6: Brand Showcase & Final Footer ── */}
      <PageWrapper isLast label="brands">
        <Logo />

        <div className="mt-6 p-0 mb-8 print:mb-4 flex flex-col justify-center items-center">
          <img src={thirdImg} alt="Brand Showcase" className="w-full max-h-[700px] print:max-h-[400px] object-contain" />
        </div>

        <div
          className="p-12 print:p-6 mt-auto"
          style={{
            backgroundColor: PDF_THEME.primaryDark,
            color: PDF_THEME.textOnDark,
            WebkitPrintColorAdjust: 'exact',
            printColorAdjust: 'exact',
          }}
        >
          <h2 className="text-center text-xl print:text-lg font-medium tracking-widest mb-12 print:mb-6 uppercase" style={{ color: PDF_THEME.textOnDark }}>
            Central India's Largest Bathroom Solution Showroom
          </h2>

          <div className="flex flex-col items-center mb-10 print:mb-6">
            <img src={pgLogo} alt="Parekh Gallerium Logo" className="w-24 h-auto object-contain mb-2" />
            <h3 className="text-3xl print:text-2xl font-bold tracking-widest mt-4 mb-2" style={{ color: PDF_THEME.textOnDark }}>PAREKH GALLERIUM</h3>
            <p className="text-xs text-center tracking-wider leading-relaxed" style={{ color: PDF_THEME.stoneGrey }}>
              SANITARY WARE | BATHROOM FIXTURES | SWIMMING POOL | SPA &amp; JACUZZI<br />
              TILES &amp; WOODEN FLOORING | PLUMBING &amp; PIPING | FALSE CEILING |<br />
              WINDOWS AND DOORS
            </p>
          </div>

          <div className="flex justify-center gap-16 print:gap-8 text-xs" style={{ color: PDF_THEME.stoneGrey }}>
            <div className="text-right space-y-1">
              <h4 className="font-bold uppercase tracking-wider mb-2" style={{ color: PDF_THEME.textOnDark }}>Corporate Office</h4>
              <p>C - 1,3 &amp; 4, Rishab Complex,</p>
              <p>M.G. Road, Raipur (C.G.)</p>
              <p>Ph.: 0771 - 4700501, 4031480</p>
              <p>Fax: 0771 - 4700501</p>
            </div>
            <div className="w-px" style={{ backgroundColor: PDF_THEME.borderGrey }}></div>
            <div className="text-left space-y-1">
              <h4 className="font-bold uppercase tracking-wider mb-2" style={{ color: PDF_THEME.textOnDark }}>Display Center</h4>
              <p>Old Dhamtari Road, Pachpedi Naka</p>
              <p>Opposite Colours Mall,</p>
              <p>Raipur (C.G.)</p>
              <p>Ph.: 0771 - 4900603, 4900601</p>
              <p>Mo.: +91 78800 11158</p>
            </div>
          </div>
        </div>

        <div className="flex justify-between items-center text-[10px] mt-4 print:mt-1 px-2" style={{ color: PDF_THEME.secondaryText }}>
          <span>Page 6</span>
        </div>
      </PageWrapper>
    </div>
  );
}
