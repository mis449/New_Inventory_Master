// Seeds realistic dummy data into localStorage when keys are empty
export function seedDummyData() {
  if (typeof window === 'undefined' || !window.localStorage) return;

  const isV2Seeded = localStorage.getItem('ims_seed_v10') === '1';

  const seedIfEmpty = (key, data) => {
    try {
      if (!isV2Seeded) {
        localStorage.setItem(key, JSON.stringify(data));
        return;
      }
      const raw = localStorage.getItem(key);
      const parsed = raw ? JSON.parse(raw) : null;
      if (!Array.isArray(parsed) || parsed.length === 0) {
        localStorage.setItem(key, JSON.stringify(data));
      }
    } catch (_) {
      localStorage.setItem(key, JSON.stringify(data));
    }
  };

  seedIfEmpty('ims_items', [
    {
      ItmID: 'itm-1',
      ItemCode: 'KOH-201',
      ItemName: 'Kohler Wall-Hung Basin',
      BrandName: 'Kohler',
      CategoryName: 'Sanitaryware',
      MRP: 12500,
      PurchasePrice: 8900,
      HSNCode: '69101000',
      OpeningQty: 25,
      StockQty: 18,
      UOM: 'PCS',
    },
    {
      ItmID: 'itm-2',
      ItemCode: 'JAQ-405',
      ItemName: 'Jaquar Diverter Concealed Body',
      BrandName: 'Jaquar',
      CategoryName: 'Faucets',
      MRP: 4850,
      PurchasePrice: 3400,
      HSNCode: '84818020',
      OpeningQty: 40,
      StockQty: 32,
      UOM: 'PCS',
    },
    {
      ItmID: 'itm-3',
      ItemCode: 'KAJ-606',
      ItemName: 'Kajaria Vitrified Floor Tile 2x2',
      BrandName: 'Kajaria',
      CategoryName: 'Tiles',
      MRP: 1450,
      PurchasePrice: 1020,
      HSNCode: '69072100',
      OpeningQty: 120,
      StockQty: 84,
      UOM: 'BOX',
    },
    {
      ItmID: 'itm-4',
      ItemCode: 'GRO-112',
      ItemName: 'Grohe Rainshower Overhead 210mm',
      BrandName: 'Grohe',
      CategoryName: 'Showers',
      MRP: 18900,
      PurchasePrice: 13500,
      HSNCode: '74182010',
      OpeningQty: 10,
      StockQty: 3,
      UOM: 'PCS',
    },
    {
      ItmID: 'itm-5',
      ItemCode: 'HIN-308',
      ItemName: 'Hindware Rimless EWC',
      BrandName: 'Hindware',
      CategoryName: 'Sanitaryware',
      MRP: 9600,
      PurchasePrice: 6800,
      HSNCode: '69101000',
      OpeningQty: 18,
      StockQty: 14,
      UOM: 'PCS',
    },
    {
      ItmID: 'itm-6',
      ItemCode: 'PAR-501',
      ItemName: 'Parryware Basin Mixer',
      BrandName: 'Parryware',
      CategoryName: 'Faucets',
      MRP: 3200,
      PurchasePrice: 2250,
      HSNCode: '84818020',
      OpeningQty: 30,
      StockQty: 2,
      UOM: 'PCS',
    },
  ]);

  seedIfEmpty('ims_customers', [
    {
      id: 'cust-1',
      name: 'Rajesh Sharma Builders',
      mobile: '9826112233',
      city: 'Raipur',
      gstin: '22AABCR1234F1Z5',
      address: 'Civil Lines, Raipur, CG',
    },
    {
      id: 'cust-2',
      name: 'Mahavir Enterprises',
      mobile: '9425209988',
      city: 'Bilaspur',
      gstin: '22AABCM5678G1Z2',
      address: 'Link Road, Bilaspur, CG',
    },
    {
      id: 'cust-3',
      name: 'gupta Interiors & Decor',
      mobile: '9981234567',
      city: 'Durg',
      gstin: '',
      address: 'Station Road, Durg, CG',
    },
    {
      id: 'cust-4',
      name: 'Surya Heights Residency',
      mobile: '9893044556',
      city: 'Raipur',
      gstin: '22AABCS9012H1Z8',
      address: 'VIP Road, Raipur, CG',
    },
  ]);

  seedIfEmpty('ims_vendors', [
    { id: 'ven-1', name: 'Kohler India Distributors', mobile: '9811002233', city: 'Mumbai' },
    { id: 'ven-2', name: 'Jaquar & Co. Pvt Ltd', mobile: '9811445566', city: 'Gurugram' },
    { id: 'ven-3', name: 'Kajaria Ceramics Depot', mobile: '9826099887', city: 'Raipur' },
  ]);

  seedIfEmpty('ims_quotations', [
    {
      id: 'q-100',
      quotationNo: 'QUOT-0608',
      quotationName: 'Civil Lines Villa Bathroom',
      type_of_quotation: 'Civil Lines Villa Bathroom',
      customerName: 'Rajesh Sharma Builders',
      customerAddress: 'Civil Lines, Raipur, CG',
      state: 'Chhattisgarh',
      customerMobile: '9826112233',
      mobile: '9826112233',
      salesPerson: 'Amit Verma',
      date: '2026-12-11',
      status: 'Active',
      totalAmount: 64500,
      details: {
        items: [
          { id: 'qi-0', type: 'item', itemCode: 'KOH-201', description: 'Kohler Wall-Hung Basin', quantity: 4, dispatchedQty: 0, rate: 12500 },
          { id: 'qi-0b', type: 'item', itemCode: 'KAJ-606', description: 'Kajaria Vitrified Floor Tile 2x2', quantity: 10, dispatchedQty: 0, rate: 1450 },
        ],
        otherInfo: { expectedDeliveryDate: '2026-12-20' },
        basicInfo: {
          customer: 'Rajesh Sharma Builders',
          mobile: '9826112233',
          address: 'Civil Lines, Raipur, CG',
          cityState: 'Raipur / Chhattisgarh',
          salesPerson: 'Amit Verma',
          salesNo: '9826011223',
          quotationPerson: 'Priya Deshmukh',
          quotationMobile: '9826099112',
        },
      },
    },
    {
      id: 'q-101',
      quotationNo: 'QUOT-0609',
      quotationName: 'Sharma Residency Phase 2',
      type_of_quotation: 'Sharma Residency Phase 2',
      customerName: 'Rajesh Sharma Builders',
      customerAddress: 'Civil Lines, Raipur, CG',
      state: 'Chhattisgarh',
      customerMobile: '9826112233',
      mobile: '9826112233',
      salesPerson: 'Amit Verma',
      date: '2026-12-08',
      status: 'Confirmed',
      totalAmount: 97000,
      details: {
        items: [
          { id: 'qi-1', type: 'item', itemCode: 'KOH-201', description: 'Kohler Wall-Hung Basin', quantity: 5, dispatchedQty: 2, rate: 12500 },
          { id: 'qi-2', type: 'item', itemCode: 'JAQ-405', description: 'Jaquar Diverter Concealed Body', quantity: 7, dispatchedQty: 4, rate: 4850 },
        ],
        otherInfo: { expectedDeliveryDate: '2026-12-15' },
        basicInfo: {
          customer: 'Rajesh Sharma Builders',
          mobile: '9826112233',
          address: 'Civil Lines, Raipur, CG',
          cityState: 'Raipur / Chhattisgarh',
          salesPerson: 'Amit Verma',
          salesNo: '9826011223',
          quotationPerson: 'Priya Deshmukh',
          quotationMobile: '9826099112',
        },
      },
    },
    {
      id: 'q-102',
      quotationNo: 'QUOT-0610',
      type_of_quotation: 'Mahavir Commercial Complex',
      customerName: 'Mahavir Enterprises',
      customerAddress: 'Link Road, Bilaspur, CG',
      state: 'Chhattisgarh',
      customerMobile: '9425209988',
      mobile: '9425209988',
      salesPerson: 'Rohit Jain',
      date: '2026-12-09',
      status: 'Accepted',
      totalAmount: 58000,
      details: {
        items: [
          { id: 'qi-3', type: 'item', itemCode: 'KAJ-606', description: 'Kajaria Vitrified Floor Tile 2x2', quantity: 40, dispatchedQty: 0, rate: 1450 },
        ],
        otherInfo: { expectedDeliveryDate: '2026-12-18' },
        basicInfo: {
          customer: 'Mahavir Enterprises',
          mobile: '9425209988',
          address: 'Link Road, Bilaspur, CG',
          cityState: 'Bilaspur / Chhattisgarh',
          salesPerson: 'Rohit Jain',
          salesNo: '9425011223',
          quotationPerson: 'Karan Patel',
          quotationMobile: '9425088776',
        },
      },
    },
    {
      id: 'q-103',
      quotationNo: 'QUOT-0611',
      type_of_quotation: 'Surya Heights Tower A',
      customerName: 'Surya Heights Residency',
      customerAddress: 'VIP Road, Raipur, CG',
      state: 'Chhattisgarh',
      customerMobile: '9893044556',
      mobile: '9893044556',
      salesPerson: 'Amit Verma',
      date: '2026-12-10',
      status: 'Completed',
      totalAmount: 37800,
      details: {
        items: [
          { id: 'qi-4', type: 'item', itemCode: 'GRO-112', description: 'Grohe Rainshower Overhead 210mm', quantity: 2, dispatchedQty: 2, rate: 18900 },
        ],
        otherInfo: { expectedDeliveryDate: '2026-12-11' },
        basicInfo: {
          customer: 'Surya Heights Residency',
          mobile: '9893044556',
          address: 'VIP Road, Raipur, CG',
          cityState: 'Raipur / Chhattisgarh',
          salesPerson: 'Amit Verma',
          salesNo: '9826011223',
          quotationPerson: 'Priya Deshmukh',
          quotationMobile: '9826099112',
        },
      },
    },
  ]);

  seedIfEmpty('ims_walkins', [
    {
      id: 'wk-1',
      customerName: 'Anil Verma',
      mobile: '9827123456',
      visitDate: '2026-12-11',
      purpose: 'Bathroom Renovation',
      status: 'Follow Up',
    },
    {
      id: 'wk-2',
      customerName: 'Priya Agrawal',
      mobile: '9425567890',
      visitDate: '2026-12-10',
      purpose: 'Flooring Tiles Selection',
      status: 'Converted',
    },
  ]);

  seedIfEmpty('ims_payment_logs', [
    {
      id: 1701,
      quotation_no: 'QUOT-0609',
      customer_name: 'Rajesh Sharma Builders',
      client_name: 'Rajesh Sharma Builders',
      amount: 45000,
      payment_mode: 'NEFT',
      payment_type: 'Advance',
      payment_date: '2026-12-08',
      remarks: 'Initial advance received',
    },
    {
      id: 1702,
      quotation_no: 'QUOT-0611',
      customer_name: 'Surya Heights Residency',
      client_name: 'Surya Heights Residency',
      amount: 37800,
      payment_mode: 'UPI',
      payment_type: 'Full',
      payment_date: '2026-12-10',
      remarks: 'Full settlement',
    },
  ]);

  seedIfEmpty('ims_quotation_payment_progress', [
    {
      id: 1801,
      quotation_no: 'QUOT-0609',
      customer_name: 'Rajesh Sharma Builders',
      client_name: 'Rajesh Sharma Builders',
      client_contact: '9826112233',
      contact_person_name: 'Priya Deshmukh',
      contact_person_number: '9826099112',
      negotiated_amount: 97000,
      total_invoiced_amount: 97000,
      advance_amount: 45000,
      payment_amount: 0,
      total_payment_made: 45000,
      balance: 52000,
      total_amount: 97000,
      paid_amount: 45000,
      pending_amount: 52000,
      status: 'Pending',
    },
    {
      id: 1802,
      quotation_no: 'QUOT-0610',
      customer_name: 'Mahavir Enterprises',
      client_name: 'Mahavir Enterprises',
      client_contact: '9425209988',
      contact_person_name: 'Karan Patel',
      contact_person_number: '9425088776',
      negotiated_amount: 58000,
      total_invoiced_amount: 58000,
      advance_amount: 0,
      payment_amount: 0,
      total_payment_made: 0,
      balance: 58000,
      total_amount: 58000,
      paid_amount: 0,
      pending_amount: 58000,
      status: 'Pending',
    },
    {
      id: 1803,
      quotation_no: 'QUOT-0611',
      customer_name: 'Surya Heights Residency',
      client_name: 'Surya Heights Residency',
      client_contact: '9893044556',
      contact_person_name: 'Priya Deshmukh',
      contact_person_number: '9826099112',
      negotiated_amount: 37800,
      total_invoiced_amount: 37800,
      advance_amount: 15000,
      payment_amount: 22800,
      total_payment_made: 37800,
      balance: 0,
      total_amount: 37800,
      paid_amount: 37800,
      pending_amount: 0,
      status: 'Completed',
    },
  ]);

  seedIfEmpty('ims_purchases', [
    {
      id: 'pur-1',
      docNo: 'PR-4154',
      purchaseNo: 'PR-4154',
      docDate: '2026-12-05',
      date: '2026-12-05',
      vendor: 'Kohler India Distributors',
      vendorName: 'Kohler India Distributors',
      state: 'Maharashtra',
      mobile: '9811002233',
      billNo: 'KOH/INV/441',
      billDate: '2026-12-05',
      amount: 89000,
      totalAmount: 89000,
      acPost: 89000,
      status: 'Received',
      items: [{ itemCode: 'KOH-201', itemName: 'Kohler Wall-Hung Basin', qty: 10, rate: 8900 }],
    },
    {
      id: 'pur-2',
      docNo: 'PR-4155',
      purchaseNo: 'PR-4155',
      docDate: '2026-12-07',
      date: '2026-12-07',
      vendor: 'Jaquar & Co. Pvt Ltd',
      vendorName: 'Jaquar & Co. Pvt Ltd',
      state: 'Haryana',
      mobile: '9811445566',
      billNo: 'JAQ/26/889',
      billDate: '2026-12-07',
      amount: 51000,
      totalAmount: 51000,
      acPost: 51000,
      status: 'Received',
      items: [{ itemCode: 'JAQ-405', itemName: 'Jaquar Diverter Concealed Body', qty: 15, rate: 3400 }],
    },
  ]);

  seedIfEmpty('ims_transactions', [
    {
      id: 'tx-1',
      itemCode: 'KOH-201',
      itemName: 'Kohler Wall-Hung Basin',
      type: 'Purchase',
      qty: 10,
      date: '2026-12-05',
      reference: 'PUR-2026-001',
    },
    {
      id: 'tx-2',
      itemCode: 'KOH-201',
      itemName: 'Kohler Wall-Hung Basin',
      type: 'Sales',
      qty: 2,
      date: '2026-12-08',
      reference: 'QT-2026-101',
    },
  ]);

  seedIfEmpty('ims_inventory_summary', [
    { item_code: 'KOH-201', ItemCode: 'KOH-201', ItemName: 'Kohler Wall-Hung Basin', BrandName: 'Kohler', closing_qty: 18, StockQty: 18, purchase_qty: 10, sales_qty: 17, purchase_return_qty: 0, sales_return_qty: 0, adjustment_qty: 0, lastSaleDate: '2026-12-08', daysSince: 3 },
    { item_code: 'JAQ-405', ItemCode: 'JAQ-405', ItemName: 'Jaquar Diverter Concealed Body', BrandName: 'Jaquar', closing_qty: 32, StockQty: 32, purchase_qty: 15, sales_qty: 23, purchase_return_qty: 0, sales_return_qty: 0, adjustment_qty: 0, lastSaleDate: '2026-11-20', daysSince: 21 },
    { item_code: 'KAJ-606', ItemCode: 'KAJ-606', ItemName: 'Kajaria Vitrified Floor Tile 2x2', BrandName: 'Kajaria', closing_qty: 84, StockQty: 84, purchase_qty: 0, sales_qty: 36, purchase_return_qty: 0, sales_return_qty: 0, adjustment_qty: 0, lastSaleDate: '2026-08-15', daysSince: 118 },
    { item_code: 'GRO-112', ItemCode: 'GRO-112', ItemName: 'Grohe Rainshower Overhead 210mm', BrandName: 'Grohe', closing_qty: 3, StockQty: 3, purchase_qty: 0, sales_qty: 7, purchase_return_qty: 0, sales_return_qty: 0, adjustment_qty: 0, lastSaleDate: '2026-04-01', daysSince: 254 },
  ]);

  seedIfEmpty('ims_allocations', [
    {
      id: 'alloc-1',
      quotation_number: 'QUOT-0609',
      quotation_no: 'QUOT-0609',
      quotation_id: 'q-101',
      customer_name: 'Rajesh Sharma Builders',
      item_code: 'KOH-201',
      item_name: 'Kohler Wall-Hung Basin',
      allocated_qty: 5,
      challan_qty: 0,
      invoiced_qty: 0,
      rate: 12500,
      status: 'Allocated',
    },
    {
      id: 'alloc-2',
      quotation_number: 'QUOT-0609',
      quotation_no: 'QUOT-0609',
      quotation_id: 'q-101',
      customer_name: 'Rajesh Sharma Builders',
      item_code: 'JAQ-405',
      item_name: 'Jaquar Diverter Concealed Body',
      allocated_qty: 7,
      challan_qty: 0,
      invoiced_qty: 0,
      rate: 4850,
      status: 'Allocated',
    },
  ]);

  localStorage.setItem('ims_seed_v10', '1');
}
