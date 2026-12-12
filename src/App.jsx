import React, { useEffect, Suspense, lazy } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import Layout from './components/Layout';
import ProtectedRoute from './components/ProtectedRoute';
import RequireImsPermission from './components/RequireImsPermission';
import { useAuthStore } from './store/authStore';
import { initializeStorage } from './utils/storageManager';
import PageSkeleton from './components/PageSkeleton';

const GlobalSettings = lazy(() => import('./pages/GlobalSettings'));
const ItemDetails = lazy(() => import('./pages/Master/ItemDetails'));
const InventoryForm = lazy(() => import('./pages/InventoryForm/InventoryForm'));
const InventoryHistory = lazy(() => import('./pages/InventoryForm/InventoryHistory'));
const Dasboard = lazy(() => import('./pages/Dashboard/Dasboard'));
const SalesModule = lazy(() => import('./pages/Sales/SalesModule'));
const PurchaseModule = lazy(() => import('./pages/Purchase/PurchaseModule'));
const OrderSummary = lazy(() => import('./pages/Sales/OrderSummary'));
const ItemTracker = lazy(() => import('./pages/ItemTracker/ItemTracker'));
const ItemSummary = lazy(() => import('./pages/ItemSummary/ItemSummary'));
const Order = lazy(() => import('./pages/Order/Order'));
const ClientWalkInList = lazy(() => import('./pages/ClientWalkIn/ClientWalkInList'));
const ClientsPage = lazy(() => import('./pages/Clients/ClientsPage'));
const QuotationPrintDummyPage = lazy(() => import('./pages/QuotationForm/QuotationPrintDummyPage'));
const PaymentsPage = lazy(() => import('./pages/Payments/PaymentsPage'));
const TotoMissedImagesViewer = lazy(() => import('./pages/Master/TotoMissedImagesViewer'));
const BulkPriceUpdatePage = lazy(() => import('./pages/Master/BulkPriceUpdatePage'));
const LedgerPage = lazy(() => import('./pages/Ledger/LedgerPage'));
const Login = lazy(() => import('./pages/Login'));

const IndexRedirect = () => {
  const role = localStorage.getItem('role');
  const isAdmin = role?.toLowerCase() === 'admin';
  return <Navigate to={isAdmin ? "/dashboard" : "/create-indent"} replace />;
};

function App() {
  useEffect(() => {
    initializeStorage();
  }, []);

  return (
    <div className="bg-white min-h-screen">
      <Toaster
        position="top-center"
        containerStyle={{ zIndex: 999999, top: 20 }}
        toastOptions={{
          duration: 3000,
          style: {
            background: '#ffffff',
            color: '#0f172a',
            border: '1px solid #e2e8f0',
            borderRadius: '16px',
            padding: '12px 20px',
            fontSize: '13px',
            fontWeight: '700',
            boxShadow: '0 16px 32px -8px rgba(15, 23, 42, 0.16), 0 4px 12px -2px rgba(15, 23, 42, 0.06)',
            maxWidth: '460px',
          },
          success: {
            style: {
              background: '#f0fdf4',
              color: '#14532d',
              border: '1px solid #bbf7d0',
            },
            iconTheme: {
              primary: '#16a34a',
              secondary: '#ffffff',
            },
          },
          error: {
            style: {
              background: '#fff1f2',
              color: '#881337',
              border: '1px solid #fecdd3',
            },
            iconTheme: {
              primary: '#e11d48',
              secondary: '#ffffff',
            },
          },
        }}
      />
      <Suspense fallback={<PageSkeleton />}>
        <Routes>
          <Route path="/login" element={<Login />} />
        <Route path="/" element={<Layout />}>
          <Route index element={<IndexRedirect />} />
            <Route path="dashboard" element={<RequireImsPermission permission="viewDashboard"><Dasboard /></RequireImsPermission>} />
            <Route path="settings" element={<ProtectedRoute allowedRoles={['admin']}><GlobalSettings /></ProtectedRoute>} />
            <Route path="master" element={<ItemDetails />} />
            <Route path="bulk-price-update" element={<BulkPriceUpdatePage />} />
            <Route path="create-indent" element={<InventoryForm />} />
            <Route path="indent-history" element={<ProtectedRoute allowedRoles={['admin']}><InventoryHistory /></ProtectedRoute>} />
            <Route path="sales" element={<SalesModule />} />
            <Route path="clients" element={<ClientsPage />} />
            <Route path="order" element={<Order />} />
            <Route path="purchase" element={<PurchaseModule />} />
            <Route path="order-summary" element={<OrderSummary />} />
            <Route path="item-tracker" element={<ItemTracker />} />
            <Route path="item-summary" element={<ItemSummary />} />
            <Route path="client-walk-in" element={<ClientWalkInList />} />
            <Route path="payments" element={<PaymentsPage />} />
            <Route path="ledger" element={<LedgerPage />} />
            <Route path="test-pdf" element={<QuotationPrintDummyPage />} />
            <Route path="toto-missed-images" element={<TotoMissedImagesViewer />} />
          </Route>
        <Route path="*" element={<IndexRedirect />} />
        </Routes>
      </Suspense>
    </div>
  );
}

export default App;
