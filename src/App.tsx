import { Navigate, Route, Routes } from 'react-router-dom';
import { AppLayout } from './components/layout/AppLayout';
import { AddCategoryPage, CategoriesPage, EditCategoryPage } from './pages/CategoriesPage';
import { ChallansPage, ChallanDetailPage, EditChallanPage } from './pages/ChallanPage';
import { CreateJobWorkPage } from './pages/CreateJobWorkPage';
import { DashboardPage } from './pages/DashboardPage';
import { JobWorkDetailPage, EditJobWorkPage } from './pages/JobWorkDetailPage';
import { JobWorksPage } from './pages/JobWorksPage';
import { LoginPage } from './pages/LoginPage';
import { ProductDetailPage } from './pages/ProductDetailPage';
import { AddProductPage, ProductsPage, EditProductPage } from './pages/ProductsPage';
import { ReceivePage, ReceiptHistoryPage, ReceiptDetailPage } from './pages/ReceivePage';
import { VendorDetailPage } from './pages/VendorDetailPage';
import { VendorStatementPage } from './pages/VendorStatementPage';
import { VendorsPage } from './pages/VendorsPage';
import { ReportsPage } from './pages/ReportsPage';
import { PaymentsPage } from './pages/PaymentsPage';
import { SettingsPage } from './pages/SettingsPage';
import { ReferencesPage, AddReferencePage, EditReferencePage, ViewReferencePage } from './pages/ReferencePage';
import { ProductionRegisterPage } from './pages/ProductionRegisterPage';
import { ProductMasterPage, AddProductMasterPage, EditProductMasterPage } from './pages/ProductMasterPage';
import { AddChallanPage, EditChallanRegisterPage } from './pages/ChallanFormPage';
import { ChallanSlipPage } from './pages/ChallanSlipPage';
import { RateCardPage } from './pages/RateCardPage';
import { SharedVariantsPage } from './pages/SharedVariantsPage';
import { AddInventoryPage, InventoryPage, StockLedgerPage } from './pages/InventoryPage';

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/" element={<AppLayout />}>
        <Route index element={<Navigate to="/dashboard" replace />} />
        <Route path="dashboard" element={<DashboardPage />} />
        <Route path="categories" element={<CategoriesPage />} />
        <Route path="categories/new" element={<AddCategoryPage />} />
        <Route path="categories/:id/edit" element={<EditCategoryPage />} />
        <Route path="products" element={<ProductsPage />} />
        <Route path="products/new" element={<AddProductPage />} />
        <Route path="products/:id" element={<ProductDetailPage />} />
        <Route path="products/:id/edit" element={<EditProductPage />} />
        <Route path="vendors" element={<VendorsPage />} />
        <Route path="vendors/:id" element={<VendorDetailPage />} />
        <Route path="vendors/:id/statement" element={<VendorStatementPage />} />
        <Route path="receive">
          <Route index element={<Navigate to="new" replace />} />
          <Route path="new" element={<ReceivePage />} />
          <Route path="history" element={<ReceiptHistoryPage />} />
          <Route path="history/:id" element={<ReceiptDetailPage />} />
        </Route>
        <Route path="job-works" element={<JobWorksPage />} />
        <Route path="job-works/create" element={<CreateJobWorkPage />} />
        <Route path="job-works/:id" element={<JobWorkDetailPage />} />
        <Route path="job-works/:id/edit" element={<EditJobWorkPage />} />
        <Route path="challans" element={<ChallansPage />} />
        <Route path="production" element={<ProductionRegisterPage />} />
        <Route path="production/master" element={<ProductMasterPage />} />
        <Route path="production/master/new" element={<AddProductMasterPage />} />
        <Route path="production/master/:id/edit" element={<EditProductMasterPage />} />
        <Route path="production/rate-card" element={<RateCardPage />} />
        <Route path="production/new" element={<AddChallanPage />} />
        <Route path="production/:id/edit" element={<EditChallanRegisterPage />} />
        <Route path="production/:id/slip" element={<ChallanSlipPage />} />
        <Route path="challans/:id" element={<ChallanDetailPage />} />
        <Route path="challans/:id/edit" element={<EditChallanPage />} />
        <Route path="payments" element={<PaymentsPage />} />
        <Route path="references" element={<ReferencesPage />} />
        <Route path="references/new" element={<AddReferencePage />} />
        <Route path="references/:id" element={<ViewReferencePage />} />
        <Route path="references/:id/edit" element={<EditReferencePage />} />
        <Route path="shared-variants" element={<SharedVariantsPage />} />
        <Route path="inventory" element={<InventoryPage />} />
        <Route path="inventory/new" element={<AddInventoryPage />} />
        <Route path="inventory/ledger/:variantId" element={<StockLedgerPage />} />
        <Route path="reports" element={<ReportsPage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Route>
    </Routes>
  );
}
