import React, { useState } from 'react';
import PremiumQuotationPrint from '../../components/sales/PremiumQuotationPrint';

/* ============================================================================
 * REALISTIC DUMMY DATA (Matching QuotationFormModal structure exactly)
 * ========================================================================== */
const DUMMY_INITIAL_DATA = {
  id: 'dummy-123',
  quotationNo: 'QT-2026-0482',
  date: '2026-10-05',
  salesPerson: 'Rohan Sharma',
  salesNumber: '9988776655',
  quortPerson: 'Priya Verma',
  quortMobile: '9876543210'
};

const DUMMY_BASIC_INFO = {
  customer: 'Mehta Residences LLP',
  customerName: 'Mr. Aarav Mehta',
  phone: '98765 43210',
  address: '14, Lake View Apartments, Shyamla Hills, Bhopal, Madhya Pradesh 462002',
  gstin: '23ABCDE1234F1Z5',
  project: 'Villa Renovation',
  siteAddress: 'Plot 42, Arera Colony, Bhopal'
};

const DUMMY_OTHER_INFO = {
  salesPerson: 'Rohan Sharma',
  salesNumber: '9988776655',
  quortPerson: 'Priya Verma',
  quortMobile: '9876543210',
  validity: '15 Days'
};

const DUMMY_ITEMS = [
  { type: 'section', description: 'SHOWER AREA' },
  {
    id: 1,
    type: 'product',
    itemCode: 'TBW07003A',
    description: 'Over Head Shower 1 Mode, 300mm Round, wall mounted - ( TBW07003A )',
    quantity: 1,
    unitPrice: 64700,
    discountPercent: 53,
    addDiscount: 0,
    uom: 'PCS',
    thumbnail: ''
  },
  {
    id: 2,
    type: 'product',
    itemCode: 'TBV01104B',
    description: '3 Way Diverter without Stop Valve (Round) (w/o valve) - ( TBV01104B )',
    quantity: 1,
    unitPrice: 11000,
    discountPercent: 53,
    addDiscount: 0,
    uom: 'PCS',
    thumbnail: ''
  },
  {
    id: 3,
    type: 'product',
    itemCode: 'TBN01103B',
    description: '3 Way Diverter without stop valve - ( TBN01103B )',
    quantity: 1,
    unitPrice: 23900,
    discountPercent: 53,
    addDiscount: 0,
    uom: 'PCS',
    thumbnail: ''
  },
  { type: 'section', description: 'WASH BASIN AREA' },
  {
    id: 4,
    type: 'product',
    itemCode: 'LW136CJ',
    description: 'Under Counter Basin, White 540x460mm - ( LW136CJ )',
    quantity: 2,
    unitPrice: 14500,
    discountPercent: 40,
    addDiscount: 2,
    uom: 'PCS',
    thumbnail: ''
  },
  {
    id: 5,
    type: 'product',
    itemCode: 'TLG01301B',
    description: 'Single Lever Basin Mixer with Pop-Up Waste - ( TLG01301B )',
    quantity: 2,
    unitPrice: 28900,
    discountPercent: 40,
    addDiscount: 0,
    uom: 'PCS',
    thumbnail: ''
  },
  { type: 'section', description: 'WATER CLOSET AREA' },
  {
    id: 6,
    type: 'product',
    itemCode: 'CW822NJWS',
    description: 'Wall Hung Water Closet, Tornado Flushing, CeFiONtect - ( CW822NJWS )',
    quantity: 1,
    unitPrice: 42000,
    discountPercent: 45,
    addDiscount: 0,
    uom: 'PCS',
    thumbnail: ''
  },
  {
    id: 7,
    type: 'product',
    itemCode: 'TCF4911EZ',
    description: 'Washlet TCF4911EZ Auto Open/Close Seat Cover - ( TCF4911EZ )',
    quantity: 1,
    unitPrice: 135000,
    discountPercent: 35,
    addDiscount: 0,
    uom: 'PCS',
    thumbnail: ''
  }
];

const DUMMY_SUMMARY = {
  totalItemAmt: 320000,
  totalDisc: 145000,
  subTotal: 175000,
  totalTax: 31500,
  totalNet: 206500,
  roundoff: '0.00'
};

const DUMMY_NOTES = [
  '1. Prices are inclusive of GST unless specified otherwise.',
  '2. Delivery within 7-10 working days from confirmation.',
  '3. Breakage/Damage must be reported within 24 hours of delivery.'
];

const DUMMY_BRAND_TOTALS = [
  { brand: 'TOTO', qty: 9, amount: 206500 }
];

export default function QuotationPrintDummyPage() {
  const [printOrientation, setPrintOrientation] = useState('Portrait');

  return (
    <div className="min-h-screen bg-[#0B1010]/80 p-4 md:p-8 flex flex-col justify-center items-center">
      <div className={`w-full mx-auto flex flex-col min-h-0 my-auto shadow-2xl rounded-2xl ${
        printOrientation === 'Horizontal' ? 'max-w-[315mm]' : 'max-w-3xl'
      }`}>
        {/* Top Control Bar */}
        <div className="print-no-print w-full bg-[#FBFAF7] rounded-t-2xl border border-[#D8D3C9] p-4 px-6 md:px-8 flex justify-between items-center z-50 flex-shrink-0 shadow-md">
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-[#152326] uppercase tracking-wider">Print Preview (Test Page)</span>
            <select
              value={printOrientation}
              onChange={e => setPrintOrientation(e.target.value)}
              className="ml-4 text-xs border border-[#D8D3C9] bg-[#FBFAF7] text-[#242827] rounded px-2 py-1 outline-none"
            >
              <option value="Portrait">Portrait</option>
              <option value="Horizontal">Landscape</option>
            </select>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="bg-[#152326] hover:bg-[#0B1010] text-[#F5F1E8] font-bold py-1.5 px-4 rounded-xl text-xs transition shadow-sm"
            >
              Print / Save PDF
            </button>
          </div>
        </div>

        {/* Document Sheet Scrollable Area */}
        <div className="flex-1 w-full overflow-y-auto min-h-0 rounded-b-2xl bg-[#F5F2EB]" id="quotation-print-area">
          <PremiumQuotationPrint
            initialData={DUMMY_INITIAL_DATA}
            basicInfo={DUMMY_BASIC_INFO}
            otherInfo={DUMMY_OTHER_INFO}
            items={DUMMY_ITEMS}
            summary={DUMMY_SUMMARY}
            notes={DUMMY_NOTES}
            inventoryItems={[]}
            showAddDiscount={true}
            brandTotals={DUMMY_BRAND_TOTALS}
            printBrandWiseSummary={true}
            coverImage={null}
          />
        </div>
      </div>
    </div>
  );
}
