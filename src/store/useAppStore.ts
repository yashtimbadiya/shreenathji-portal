import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import {
  USERS,
  CATEGORIES,
  PRODUCTS,
  VENDORS,
  JOB_WORKS,
  DISPATCHES,
  RECEIPTS,
  PAYMENTS,
  ACTIVITY_LOGS,
  STOCK_TRANSACTIONS,
} from '../data/mockData';
import {
  fetchCategories,
  fetchJobWorks,
  fetchProducts,
  fetchVendors,
  fetchReceipts,
  fetchDispatches,
  fetchPayments,
  fetchActivityLogs,
  fetchReferences,
  fetchSharedVariants,
  fetchStockTransactions,
  fetchChallans,
  saveChallan,
  saveChallans,
  deleteChallanRecord,
  saveCategory,
  saveProduct,
  saveJobWork,
  saveDispatch,
  saveReceipt,
  savePayment,
  saveActivityLog,
  saveReference,
  saveSharedVariant,
  saveStockTransaction,
  deleteReferenceRecord,
  deleteSharedVariantRecord,
  deleteJobWorkRecord,
  deleteProductRecord,
  deleteCategoryRecord,
  deleteVendorRecord,
  deletePaymentRecord,
  deleteDispatchRecord,
  deleteReceiptRecord,
  createVendor as createVendorRecord,
  createReceipt as createReceiptRecord,
  saveVendor,
} from '../api/supabaseSync';
import { LOCAL_DATA_CLEARED_KEY, portalDb } from '../api/supabaseClient';
import { scheduleBackup } from '../api/autoBackup';
import { formatDocumentNumber, getDocumentSerial } from '../lib/documentNumbering';
import { getJobPendingQuantity, getJobSentQuantity } from '../lib/jobWorkMath';

import type {
  ActivityLog,
  Category,
  ConnectionStatus,
  DispatchRecord,
  JobWork,
  Payment,
  Product,
  ProductVariant,
  ReceiptRecord,
  ReferenceRecord,
  SharedVariant,
  Settings,
  StockTransaction,
  Toast,
  User,
  Vendor,
  Challan,
} from '../types';
import { parseProductMaster, deriveCategory } from '../api/productMasterImport';
import { parseChallanRegister, isInternalParty } from '../api/challanImport';

interface AppState {
  currentUser: User | null;
  connectionStatus: ConnectionStatus;
  /** True only while the local IndexedDB records are being read into memory. */
  isDataLoading: boolean;
  categories: Category[];
  products: Product[];
  users: User[];
  vendors: Vendor[];
  jobWorks: JobWork[];
  dispatches: DispatchRecord[];
  receipts: ReceiptRecord[];
  payments: Payment[];
  activityLogs: ActivityLog[];
  references: ReferenceRecord[];
  sharedVariants: SharedVariant[];
  challans: Challan[];
  stockTransactions: StockTransaction[];
  toasts: Toast[];
  jobCounter: number;
  availableJobNumbers: number[];
  jobNumberPoolYear: number;
  challanCounter: number;
  receiptCounter: number;
  paymentReceiptCounter: number;

  login: (email: string, password: string) => boolean;
  logout: () => void;
  addUser: (user: Omit<User, 'id'>) => void;
  resetStore: () => void;
  addToast: (message: string, type?: Toast['type']) => void;
  removeToast: (id: string) => void;

  addCategory: (name: string, sharedVariantIds?: string[]) => void;
  updateCategory: (id: string, data: Partial<Category>) => void;
  deleteCategory: (id: string) => void;

  addProduct: (product: Omit<Product, 'id' | 'variants'>) => void;
  updateProduct: (id: string, data: Partial<Product>) => void;
  deleteProduct: (id: string) => void;
  addVariant: (productId: string, variant: Omit<ProductVariant, 'id' | 'productId'>) => void;
  updateVariant: (productId: string, variantId: string, data: Partial<Omit<ProductVariant, 'id' | 'productId'>>) => void;
  deleteVariant: (productId: string, variantId: string) => void;

  addVendor: (vendor: Omit<Vendor, 'id'>) => void;
  updateVendor: (id: string, data: Partial<Vendor>) => void;
  deleteVendor: (id: string) => void;

  settings: Settings;
  updateSettings: (data: Partial<Settings>) => void;

  /**
   * Create a job work. If `customSerial` is provided it becomes the job number
   * (after a uniqueness check); otherwise the next auto number is used.
   * Returns the new job id, or null if the custom serial is already taken.
   */
  createJobWork: (
    data: Omit<JobWork, 'id' | 'jobNumber' | 'createdAt' | 'status'> & { status?: JobWork['status'] },
    customSerial?: number,
  ) => string | null;
  updateJobWork: (id: string, data: Partial<JobWork>) => void;
  /**
   * Change a job's number to `serial` (after a uniqueness check).
   * Returns true on success, false if the serial is already used by another job.
   */
  changeJobNumber: (id: string, serial: number) => boolean;
  deleteJobWork: (id: string) => void;
  /** True if a job-number serial is free to use (optionally excluding one job id). */
  isJobSerialAvailable: (serial: number, excludeJobId?: string) => boolean;

  createDispatch: (data: Omit<DispatchRecord, 'id' | 'challanNumber'>) => string;
  updateDispatch: (id: string, data: Partial<Pick<DispatchRecord, 'date' | 'vehicleNumber' | 'driver' | 'transport' | 'remarks'>>) => void;
  /** Delete a challan/dispatch and revert the sentQuantity it added to the job. */
  deleteDispatch: (id: string) => void;
  createReceipt: (data: Omit<ReceiptRecord, 'id'>) => void;
  loadLocalData: () => Promise<void>;
  recordPayment: (paymentId: string, amount: number) => void;
  addPayment: (payment: Omit<Payment, 'id'>) => void;
  deletePayment: (id: string) => void;
  /**
   * Record a vendor-level (monthly) payment. Amount owed is computed from
   * received quantity × rate, so this just books the money paid and returns
   * the created Payment (with a receipt number) for printing.
   */
  payVendor: (data: {
    vendorId: string;
    amount: number;
    date: string;
    method?: Payment['method'];
    reference?: string;
    period?: string;
    remarks?: string;
  }) => Payment | null;

  addReference: (ref: Omit<ReferenceRecord, 'id'>) => void;
  updateReference: (id: string, data: Partial<ReferenceRecord>) => void;
  deleteReference: (id: string) => void;

  /** Import the product-master sheet (tab 2). Creates categories + products. */
  importProductMaster: (file: File) => Promise<{ ok: boolean; message: string }>;
  /** Import the challan register (tab 4). Creates challans + auto-creates vendors. */
  importChallanRegister: (file: File) => Promise<{ ok: boolean; message: string }>;
  addChallan: (challan: Omit<Challan, 'id'>) => Challan | null;
  updateChallan: (id: string, data: Partial<Challan>) => void;
  deleteChallan: (id: string) => void;

  addSharedVariant: (sv: Omit<SharedVariant, 'id' | 'createdDate'>) => void;
  seedDefaultSharedVariants: () => void;
  updateSharedVariant: (id: string, data: Partial<SharedVariant>) => void;
  deleteSharedVariant: (id: string) => void;

  addInventoryStock: (data: { variantId: string; quantity: number; reference: string; transaction: string }) => void;

  addActivity: (entityType: string, entityId: string, message: string) => void;

  // ── Referential integrity checks ─────────────────────────────────────────
  /** Returns an array of human-readable reasons why a category cannot be deleted (empty = safe to delete) */
  checkCategoryDeleteConstraints: (categoryId: string) => string[];
  /** Returns an array of human-readable reasons why a product (subproduct) cannot be deleted */
  checkProductDeleteConstraints: (productId: string) => string[];
  /** Returns an array of human-readable reasons why a variant cannot be deleted */
  checkVariantDeleteConstraints: (variantId: string) => string[];
  /** Returns an array of human-readable reasons why a vendor cannot be deleted */
  checkVendorDeleteConstraints: (vendorId: string) => string[];
  /** Returns an array of human-readable reasons why a shared variant cannot be deleted */
  checkSharedVariantDeleteConstraints: (svId: string) => string[];
  /** Returns an array of human-readable reasons why a job work cannot be deleted */
  checkJobWorkDeleteConstraints: (jobWorkId: string) => string[];
  /** Returns an array of human-readable reasons why a reference cannot be deleted */
  checkReferenceDeleteConstraints: (referenceId: string) => string[];
}

// ─────────────────────────────────────────────────────────────────────────────
// Default shared variants seeded on first load
// ─────────────────────────────────────────────────────────────────────────────
const SIZE_NAMES = ['XXS', 'XS', 'S', 'M', 'L', 'XL', '2XL', '3XL', '4XL', '5XL', '6XL', '7XL', '8XL', '9XL', '10XL'];
const NUMBER_SIZES = Array.from({ length: 121 }, (_, i) => String(i)); // "0" … "120"

export const DEFAULT_SHARED_VARIANTS: Omit<SharedVariant, 'id' | 'createdDate'>[] = [
  ...SIZE_NAMES.map((name) => ({
    name,
    sku: name.toUpperCase(),
    attributes: [{ key: 'Size', value: name }],
    status: 'Active' as const,
  })),
  ...NUMBER_SIZES.map((n) => ({
    name: n,
    sku: n,
    attributes: [{ key: 'Size', value: n }],
    status: 'Active' as const,
  })),
];

function generateId(prefix: string) {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

const DEFAULT_SETTINGS: Settings = {
  companyName: 'Shreenathji Enterprise',
  gstin: '24AABCS1234R1ZP',
  address: 'Plot 45, GIDC Estate, Pandesara, Surat 394221',
  phone: '+91 261 2891234',
  email: 'info@shreenathji.co.in',
  website: 'www.shreenathji.co.in',
  jobWorkPrefix: 'JW-YYYY-#####',
  challanPrefix: 'CH-YYYY-#####',
  receiptPrefix: 'RC-YYYY-#####',
  invoicePrefix: 'INV-YYYY-#####',
  paymentReceiptPrefix: 'PR-YYYY-#####',
  challanHeaderLine1: '',
  challanHeaderLine2: '',
  challanPrintTitle: 'Delivery Challan',
  challanFooterText: '',
  challanTerms: '',
  challanPrintStyle: 'classic',
  challanBorderStyle: 'thin',
  challanShowCategory: true,
  challanShowWeight: true,
  challanShowRate: true,
  challanShowAmount: true,
};

function computeJobStatus(job: JobWork): JobWork['status'] {
  if (job.status === 'Draft' || job.status === 'Cancelled') return job.status;
  const sent = getJobSentQuantity(job);
  const pending = getJobPendingQuantity(job);
  const today = new Date().toISOString().slice(0, 10);
  if (sent === 0) return 'Draft';
  if (pending <= 0 && sent > 0) return 'Completed';
  if (sent > pending && pending > 0) {
    if (job.expectedReturnDate < today) return 'Overdue';
    return 'Partial';
  }
  if (job.expectedReturnDate < today && pending > 0) return 'Overdue';
  if (pending === sent && sent > 0) return job.status === 'Processing' ? 'Processing' : 'Sent';
  return job.status;
}

function normalizeProductUnit(product: Pick<Product, 'categoryId' | 'name' | 'unit'>): string {
  const isElastic = product.categoryId === 'cat1' || /elastic/i.test(product.name) || /meter/i.test(product.unit);
  return isElastic ? 'Pic' : product.unit;
}

function normalizeProductUnits(products: Product[] = []): Product[] {
  return products.map((product) => ({
    ...product,
    unit: normalizeProductUnit(product),
  }));
}

/**
 * Backfills immutable document labels for challans created before label
 * snapshots were introduced. Existing snapshots are never overwritten.
 */
function freezeDispatchLabels(
  dispatches: DispatchRecord[],
  jobWorks: JobWork[],
  products: Product[],
  categories: Category[],
): DispatchRecord[] {
  return dispatches.map((dispatch) => {
    const job = jobWorks.find((item) => item.id === dispatch.jobWorkId);
    let changed = false;
    const items = dispatch.items.map((dispatchItem) => {
      if (dispatchItem.productName && dispatchItem.categoryName && dispatchItem.variantName !== undefined) {
        return dispatchItem;
      }
      const jobItem = job?.items.find((item) =>
        (dispatchItem.jobWorkItemId && dispatchItem.jobWorkItemId === item.id) ||
        (!dispatchItem.jobWorkItemId && dispatchItem.variantId === item.variantId),
      );
      const product = jobItem
        ? products.find((item) => item.id === jobItem.productId)
        : products.find((item) => item.variants.some((variant) => variant.id === dispatchItem.variantId));
      const category = product ? categories.find((item) => item.id === product.categoryId) : undefined;
      const variant = product?.variants.find((item) => item.id === dispatchItem.variantId);
      changed = true;
      return {
        ...dispatchItem,
        productName: dispatchItem.productName ?? product?.name ?? '—',
        categoryName: dispatchItem.categoryName ?? category?.name ?? '—',
        variantName: dispatchItem.variantName ?? variant?.name ?? '—',
      };
    });
    return changed ? { ...dispatch, items } : dispatch;
  });
}

const BOOTSTRAP_STATE = {
  users: USERS,
  categories: [] as Category[],
  products: [] as Product[],
  vendors: [] as Vendor[],
  jobWorks: [] as JobWork[],
  dispatches: [] as DispatchRecord[],
  receipts: [] as ReceiptRecord[],
  payments: [] as Payment[],
  activityLogs: [] as ActivityLog[],
  references: [] as ReferenceRecord[],
  sharedVariants: [] as SharedVariant[],
  challans: [] as Challan[],
  stockTransactions: [] as StockTransaction[],
  jobCounter: 0,
  availableJobNumbers: [] as number[],
  jobNumberPoolYear: new Date().getFullYear(),
  challanCounter: 0,
  receiptCounter: 0,
  paymentReceiptCounter: 0,
};

export const useAppStore = create<AppState>()(
  persist(
    (set, get) => ({
      currentUser: null,
      connectionStatus: 'Local Server Connected',
      isDataLoading: false,
      users: BOOTSTRAP_STATE.users,
      categories: BOOTSTRAP_STATE.categories,
      products: BOOTSTRAP_STATE.products,
      vendors: BOOTSTRAP_STATE.vendors,
      jobWorks: BOOTSTRAP_STATE.jobWorks,
      dispatches: BOOTSTRAP_STATE.dispatches,
      receipts: BOOTSTRAP_STATE.receipts,
      payments: BOOTSTRAP_STATE.payments,
      activityLogs: BOOTSTRAP_STATE.activityLogs,
      references: BOOTSTRAP_STATE.references,
      sharedVariants: BOOTSTRAP_STATE.sharedVariants,
      challans: BOOTSTRAP_STATE.challans,
      stockTransactions: BOOTSTRAP_STATE.stockTransactions,
      toasts: [],
      jobCounter: BOOTSTRAP_STATE.jobCounter,
      availableJobNumbers: BOOTSTRAP_STATE.availableJobNumbers,
      jobNumberPoolYear: BOOTSTRAP_STATE.jobNumberPoolYear,
      challanCounter: BOOTSTRAP_STATE.challanCounter,
      receiptCounter: BOOTSTRAP_STATE.receiptCounter,
      paymentReceiptCounter: BOOTSTRAP_STATE.paymentReceiptCounter,

      resetStore: () => {
        localStorage.removeItem('shreenathji-portal');
        set({
          currentUser: null,
          connectionStatus: 'Local Server Connected',
          isDataLoading: false,
          users: BOOTSTRAP_STATE.users,
          categories: BOOTSTRAP_STATE.categories,
          products: BOOTSTRAP_STATE.products,
          vendors: BOOTSTRAP_STATE.vendors,
          jobWorks: BOOTSTRAP_STATE.jobWorks,
          dispatches: BOOTSTRAP_STATE.dispatches,
          receipts: BOOTSTRAP_STATE.receipts,
          payments: BOOTSTRAP_STATE.payments,
          activityLogs: BOOTSTRAP_STATE.activityLogs,
          references: BOOTSTRAP_STATE.references,
          sharedVariants: BOOTSTRAP_STATE.sharedVariants,
          challans: BOOTSTRAP_STATE.challans,
          stockTransactions: BOOTSTRAP_STATE.stockTransactions,
          toasts: [],
          jobCounter: BOOTSTRAP_STATE.jobCounter,
          availableJobNumbers: BOOTSTRAP_STATE.availableJobNumbers,
          jobNumberPoolYear: BOOTSTRAP_STATE.jobNumberPoolYear,
          challanCounter: BOOTSTRAP_STATE.challanCounter,
          receiptCounter: BOOTSTRAP_STATE.receiptCounter,
          paymentReceiptCounter: BOOTSTRAP_STATE.paymentReceiptCounter,
          settings: DEFAULT_SETTINGS,
        });
      },

      login: (identifier, password) => {
        const user = get().users.find(
          (u) => (u.email === identifier || u.id === identifier) && u.password === password,
        );
        if (user) {
          set({ currentUser: user });
          return true;
        }
        return false;
      },

      logout: () => {
        get().resetStore();
      },

      addUser: (user) => {
        const u: User = { ...user, id: generateId('u') };
        set((s) => ({ users: [u, ...s.users] }));
        get().addToast(`User "${user.name}" added`);
      },

      addToast: (message, type = 'success') => {
        const id = generateId('toast');
        set((s) => ({ toasts: [...s.toasts, { id, message, type }] }));
        setTimeout(() => get().removeToast(id), 4000);
      },

      removeToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

      addCategory: (name, sharedVariantIds) => {
        const cat: Category = {
          id: generateId('cat'),
          name,
          status: 'Active',
          createdDate: new Date().toISOString().slice(0, 10),
          productCount: 0,
          sharedVariantIds: sharedVariantIds && sharedVariantIds.length > 0 ? sharedVariantIds : undefined,
        };
        set((s) => ({ categories: [cat, ...s.categories] }));
        // persist to IndexedDB
        void saveCategory(cat);
        get().addActivity('Category', cat.id, `Category "${name}" created`);
        get().addToast(`Category "${name}" added`);
        scheduleBackup();
      },

      updateCategory: (id, data) => {
        // Snapshot the old sharedVariantIds BEFORE the update so we can diff
        const oldCat = get().categories.find((c) => c.id === id);
        const oldSvIds = new Set(oldCat?.sharedVariantIds ?? []);

        set((s) => ({
          categories: s.categories.map((c) => (c.id === id ? { ...c, ...data } : c)),
        }));
        // persist updated record to IndexedDB
        const updated = get().categories.find((c) => c.id === id);
        if (updated) void saveCategory(updated);
        scheduleBackup();

        // ── Propagate newly-added shared variants to all existing sub-products ──
        // If the category's sharedVariantIds changed, find which SVs are new
        // (present in the new list but not in the old one) and add them as
        // ProductVariants to every sub-product under this category that doesn't
        // already have them.
        if (data.sharedVariantIds) {
          const newSvIds = data.sharedVariantIds.filter((sid) => !oldSvIds.has(sid));
          if (newSvIds.length > 0) {
            const allSVs    = get().sharedVariants;
            const subProds  = get().products.filter((p) => p.categoryId === id);

            subProds.forEach((prod) => {
              const existingSvIds = new Set(
                prod.variants.map((v) => v.sharedVariantId).filter(Boolean),
              );
              newSvIds.forEach((svId) => {
                if (existingSvIds.has(svId)) return; // already has this variant
                const sv = allSVs.find((s) => s.id === svId);
                if (!sv) return;
                get().addVariant(prod.id, {
                  name:            sv.name,
                  sku:             prod.code ? `${prod.code}-${sv.sku}` : sv.sku,
                  attributes:      sv.attributes,
                  sharedVariantId: sv.id,
                  factoryStock:    0,
                  withVendor:      0,
                  rejected:        0,
                  status:          'Active' as const,
                });
              });
            });

            if (subProds.length > 0) {
              get().addToast(
                `${newSvIds.length} new variant${newSvIds.length !== 1 ? 's' : ''} added to ${subProds.length} subproduct${subProds.length !== 1 ? 's' : ''}`,
              );
            }
          }
        }
      },

      deleteCategory: (id) => {
        const cat = get().categories.find((c) => c.id === id);
        // Collect all products (and their variant IDs) under this category
        const relatedProducts = get().products.filter((p) => p.categoryId === id);
        const relatedVariantIds = new Set(
          relatedProducts.flatMap((p) => p.variants.map((v) => v.id)),
        );
        const relatedProductIds = new Set(relatedProducts.map((p) => p.id));

        // Cascade: find orphaned dispatches and receipts referencing these variants
        const orphanDispatches = get().dispatches.filter((d) =>
          d.items.some((i) => relatedVariantIds.has(i.variantId)),
        );
        const orphanReceipts = get().receipts.filter((r) =>
          r.items.some((i) => relatedVariantIds.has(i.variantId)),
        );

        // Cascade: find orphaned job works whose items touch these products, and their payments
        const orphanJobWorks = get().jobWorks.filter((j) =>
          j.items.some((i) => relatedProductIds.has(i.productId)),
        );
        const orphanJobWorkIds = new Set(orphanJobWorks.map((j) => j.id));
        const orphanPayments = get().payments.filter(
          (p) => p.jobWorkId != null && orphanJobWorkIds.has(p.jobWorkId),
        );

        set((s) => ({
          categories: s.categories.filter((c) => c.id !== id),
          products: s.products.filter((p) => p.categoryId !== id),
          dispatches: s.dispatches.filter((d) => !orphanDispatches.some((od) => od.id === d.id)),
          receipts: s.receipts.filter((r) => !orphanReceipts.some((or) => or.id === r.id)),
          jobWorks: s.jobWorks.filter((j) => !orphanJobWorkIds.has(j.id)),
          payments: s.payments.filter((p) => !orphanPayments.some((op) => op.id === p.id)),
        }));

        // Persist all cascaded deletes to IndexedDB
        void deleteCategoryRecord(id);
        relatedProducts.forEach((p) => void deleteProductRecord(p.id));
        orphanDispatches.forEach((d) => void deleteDispatchRecord(d.id));
        orphanReceipts.forEach((r) => void deleteReceiptRecord(r.id));
        orphanJobWorks.forEach((j) => void deleteJobWorkRecord(j.id));
        orphanPayments.forEach((p) => void deletePaymentRecord(p.id));

        get().addToast(`Product "${cat?.name ?? ''}" and all related data deleted`);
        scheduleBackup();
      },

      addProduct: (product) => {
        const normalizedUnit = normalizeProductUnit(product);
        const p: Product = {
          ...product,
          unit: normalizedUnit,
          id: generateId('p'),
          createdAt: new Date().toISOString(),
          variants: [],
        };
        set((s) => ({
          products: [p, ...s.products],
          categories: s.categories.map((c) =>
            c.id === product.categoryId ? { ...c, productCount: c.productCount + 1 } : c,
          ),
        }));
        // persist to IndexedDB
        void saveProduct(p);
        const updatedCat = get().categories.find((c) => c.id === product.categoryId);
        if (updatedCat) void saveCategory(updatedCat);
        get().addToast(`Product "${product.name}" added`);
        scheduleBackup();

        // ── Auto-attach parent category's shared variants ────────────────
        const cat = get().categories.find((c) => c.id === product.categoryId);
        const svIds = cat?.sharedVariantIds ?? [];
        if (svIds.length > 0) {
          const allSVs = get().sharedVariants;
          const productCode = product.code ?? '';
          setTimeout(() => {
            // read the freshly inserted product by matching name+categoryId+code
            const { products: storeProducts, addVariant } = useAppStore.getState();
            const created = storeProducts.find(
              (sp) =>
                sp.name === product.name &&
                sp.categoryId === product.categoryId &&
                sp.code === productCode,
            );
            if (!created) return;
            svIds.forEach((svId) => {
              const sv = allSVs.find((s) => s.id === svId);
              if (!sv) return;
              addVariant(created.id, {
                name:            sv.name,
                sku:             productCode ? `${productCode}-${sv.sku}` : sv.sku,
                attributes:      sv.attributes,
                sharedVariantId: sv.id,
                factoryStock: 0,
                withVendor:   0,
                rejected:     0,
                status:       'Active' as const,
              });
            });
          }, 0);
        }
      },

      updateProduct: (id, data) => {
        set((s) => ({
          products: s.products.map((p) => (p.id === id ? { ...p, ...data } : p)),
        }));
        const updated = get().products.find((p) => p.id === id);
        if (updated) void saveProduct(updated);
        scheduleBackup();
      },

      deleteProduct: (id) => {
        const product = get().products.find((p) => p.id === id);
        const variantIds = new Set(product?.variants.map((v) => v.id) ?? []);

        // Cascade: dispatches and receipts touching this product's variants
        const orphanDispatches = get().dispatches.filter((d) =>
          d.items.some((i) => variantIds.has(i.variantId)),
        );
        const orphanReceipts = get().receipts.filter((r) =>
          r.items.some((i) => variantIds.has(i.variantId)),
        );

        // Cascade: job works whose items reference this product, and their payments
        const orphanJobWorks = get().jobWorks.filter((j) =>
          j.items.some((i) => i.productId === id),
        );
        const orphanJobWorkIds = new Set(orphanJobWorks.map((j) => j.id));
        const orphanPayments = get().payments.filter(
          (p) => p.jobWorkId != null && orphanJobWorkIds.has(p.jobWorkId),
        );

        set((s) => ({
          products: s.products.filter((p) => p.id !== id),
          categories: s.categories.map((c) =>
            c.id === product?.categoryId
              ? { ...c, productCount: Math.max(0, c.productCount - 1) }
              : c,
          ),
          dispatches: s.dispatches.filter((d) => !orphanDispatches.some((od) => od.id === d.id)),
          receipts: s.receipts.filter((r) => !orphanReceipts.some((or) => or.id === r.id)),
          jobWorks: s.jobWorks.filter((j) => !orphanJobWorkIds.has(j.id)),
          payments: s.payments.filter((p) => !orphanPayments.some((op) => op.id === p.id)),
        }));

        void deleteProductRecord(id);
        orphanDispatches.forEach((d) => void deleteDispatchRecord(d.id));
        orphanReceipts.forEach((r) => void deleteReceiptRecord(r.id));
        orphanJobWorks.forEach((j) => void deleteJobWorkRecord(j.id));
        orphanPayments.forEach((p) => void deletePaymentRecord(p.id));

        // Persist updated category count
        const updatedCat = get().categories.find((c) => c.id === product?.categoryId);
        if (updatedCat) void saveCategory(updatedCat);

        get().addToast(`Subproduct "${product?.name ?? ''}" deleted`);
        scheduleBackup();
      },

      addVariant: (productId, variant) => {
        const v: ProductVariant = { ...variant, id: generateId('v'), productId };
        set((s) => ({
          products: s.products.map((p) =>
            p.id === productId ? { ...p, variants: [...p.variants, v] } : p,
          ),
        }));
        // persist the whole product (with new variant) to IndexedDB
        const updated = get().products.find((p) => p.id === productId);
        if (updated) void saveProduct(updated);
        get().addToast(`Variant "${variant.name}" added`);
        scheduleBackup();
      },

      updateVariant: (productId, variantId, data) => {
        set((s) => ({
          products: s.products.map((p) =>
            p.id !== productId ? p : {
              ...p,
              variants: p.variants.map((v) => v.id === variantId ? { ...v, ...data } : v),
            },
          ),
        }));
        const updated = get().products.find((p) => p.id === productId);
        if (updated) void saveProduct(updated);
        get().addToast('Variant updated');
        scheduleBackup();
      },

      deleteVariant: (productId, variantId) => {
        // Cascade: dispatches and receipts that include this specific variant
        const orphanDispatches = get().dispatches.filter((d) =>
          d.items.some((i) => i.variantId === variantId),
        );
        const orphanReceipts = get().receipts.filter((r) =>
          r.items.some((i) => i.variantId === variantId),
        );

        set((s) => ({
          products: s.products.map((p) =>
            p.id !== productId ? p : {
              ...p,
              variants: p.variants.filter((v) => v.id !== variantId),
            },
          ),
          dispatches: s.dispatches.filter((d) => !orphanDispatches.some((od) => od.id === d.id)),
          receipts: s.receipts.filter((r) => !orphanReceipts.some((or) => or.id === r.id)),
        }));

        const updated = get().products.find((p) => p.id === productId);
        if (updated) void saveProduct(updated);
        orphanDispatches.forEach((d) => void deleteDispatchRecord(d.id));
        orphanReceipts.forEach((r) => void deleteReceiptRecord(r.id));

        get().addToast('Variant removed');
        scheduleBackup();
      },

      addVendor: async (vendor) => {
        try {
          const saved = await createVendorRecord({ ...vendor, createdAt: new Date().toISOString() });
          if (saved) {
            set((s) => ({ vendors: [saved, ...s.vendors] }));
            get().addToast(`Vendor "${saved.name}" added`);
            scheduleBackup();
          }
        } catch (error) {
          get().addToast('Unable to save vendor to local database', 'error');
        }
      },

      updateVendor: (id, data) => {
        set((s) => ({
          vendors: s.vendors.map((v) => (v.id === id ? { ...v, ...data } : v)),
        }));
        const updated = get().vendors.find((v) => v.id === id);
        if (updated) void saveVendor(updated);
        scheduleBackup();
      },

      deleteVendor: (id) => {
        const vendor = get().vendors.find((v) => v.id === id);

        // Cascade: remove all job works for this vendor, and their dispatches/receipts/payments
        const orphanJobWorks = get().jobWorks.filter((j) => j.vendorId === id);
        const orphanJobWorkIds = new Set(orphanJobWorks.map((j) => j.id));
        const orphanDispatches = get().dispatches.filter((d) => orphanJobWorkIds.has(d.jobWorkId));
        const orphanReceipts = get().receipts.filter((r) => orphanJobWorkIds.has(r.jobWorkId));
        const orphanPayments = get().payments.filter(
          (p) => p.jobWorkId != null && orphanJobWorkIds.has(p.jobWorkId),
        );

        set((s) => ({
          vendors: s.vendors.filter((v) => v.id !== id),
          jobWorks: s.jobWorks.filter((j) => !orphanJobWorkIds.has(j.id)),
          dispatches: s.dispatches.filter((d) => !orphanDispatches.some((od) => od.id === d.id)),
          receipts: s.receipts.filter((r) => !orphanReceipts.some((or) => or.id === r.id)),
          payments: s.payments.filter((p) => !orphanPayments.some((op) => op.id === p.id)),
        }));

        void deleteVendorRecord(id);
        orphanJobWorks.forEach((j) => void deleteJobWorkRecord(j.id));
        orphanDispatches.forEach((d) => void deleteDispatchRecord(d.id));
        orphanReceipts.forEach((r) => void deleteReceiptRecord(r.id));
        orphanPayments.forEach((p) => void deletePaymentRecord(p.id));

        get().addToast(`Vendor "${vendor?.name ?? ''}" deleted`);
        scheduleBackup();
      },

      // Load everything from IndexedDB into the Zustand store.
      // Uses IndexedDB as the source of truth; falls back gracefully if empty.
      loadLocalData: async () => {
        set({ isDataLoading: true });
        try {
          const [categories, products, jobWorks, vendors, receipts, dispatches, payments, activityLogs, references, sharedVariants, challans, stockTransactions] =
            await Promise.all([
              fetchCategories(),
              fetchProducts(),
              fetchJobWorks(),
              fetchVendors(),
              fetchReceipts(),
              fetchDispatches(),
              fetchPayments(),
              fetchActivityLogs(),
              fetchReferences(),
              fetchSharedVariants(),
              fetchChallans(),
              fetchStockTransactions(),
            ]);

          const currentYear = new Date().getFullYear();
          const thisSettings = get().settings;
          const shouldSeedDemoData =
            !localStorage.getItem(LOCAL_DATA_CLEARED_KEY) &&
            categories.length === 0 &&
            products.length === 0 &&
            jobWorks.length === 0 &&
            vendors.length === 0 &&
            receipts.length === 0 &&
            dispatches.length === 0 &&
            payments.length === 0;

          if (shouldSeedDemoData) {
            await Promise.all([
              portalDb.categories.bulkPut(CATEGORIES),
              portalDb.products.bulkPut(PRODUCTS),
              portalDb.vendors.bulkPut(VENDORS),
              portalDb.jobWorks.bulkPut(JOB_WORKS),
              portalDb.dispatches.bulkPut(DISPATCHES),
              portalDb.receipts.bulkPut(RECEIPTS),
              portalDb.payments.bulkPut(PAYMENTS),
              portalDb.activityLogs.bulkPut(ACTIVITY_LOGS),
              portalDb.stockTransactions.bulkPut(STOCK_TRANSACTIONS),
            ]);
          }

          const loadedCategories = shouldSeedDemoData ? CATEGORIES : categories ?? [];
          const loadedProducts = shouldSeedDemoData ? PRODUCTS : products ?? [];
          const loadedJobWorks = shouldSeedDemoData ? JOB_WORKS : jobWorks ?? [];
          const loadedVendors = shouldSeedDemoData ? VENDORS : vendors ?? [];
          const loadedReceipts = shouldSeedDemoData ? RECEIPTS : receipts ?? [];
          const loadedDispatches = shouldSeedDemoData ? DISPATCHES : dispatches ?? [];
          const loadedPayments = shouldSeedDemoData ? PAYMENTS : payments ?? [];
          const loadedActivityLogs = shouldSeedDemoData ? ACTIVITY_LOGS : activityLogs ?? [];
          const normalizedReceipts = loadedReceipts.map((receipt, index) =>
            receipt.receiptNumber
              ? receipt
              : { ...receipt, receiptNumber: formatDocumentNumber(thisSettings.receiptPrefix, index + 1) },
          );
          const frozenDispatches = freezeDispatchLabels(
            loadedDispatches,
            loadedJobWorks,
            loadedProducts,
            loadedCategories,
          );

          const maxJobCounter = loadedJobWorks.reduce((max, j) => {
            const num = getDocumentSerial(j.jobNumber, thisSettings.jobWorkPrefix) ?? 0;
            return num > max ? num : max;
          }, 0);
          const maxChallanCounter = loadedDispatches.reduce((max, d) => {
            const num = getDocumentSerial(d.challanNumber, thisSettings.challanPrefix) ?? 0;
            return num > max ? num : max;
          }, 0);
          const maxReceiptCounter = normalizedReceipts.reduce((max, r) => {
            const num = getDocumentSerial(r.receiptNumber ?? '', thisSettings.receiptPrefix) ?? 0;
            return num > max ? num : max;
          }, 0);
          const maxPaymentReceiptCounter = loadedPayments.reduce((max, p) => {
            const num = getDocumentSerial(p.receiptNumber ?? '', thisSettings.paymentReceiptPrefix) ?? 0;
            return num > max ? num : max;
          }, 0);

          set({
            categories: loadedCategories,
            products: normalizeProductUnits(loadedProducts),
            jobWorks: loadedJobWorks,
            vendors: loadedVendors,
            receipts: shouldSeedDemoData ? loadedReceipts : normalizedReceipts,
            dispatches: frozenDispatches,
            payments: loadedPayments,
            activityLogs: loadedActivityLogs,
            stockTransactions: shouldSeedDemoData ? STOCK_TRANSACTIONS : stockTransactions ?? [],
            references: references ?? [],
            sharedVariants: sharedVariants ?? [],
            challans: challans ?? [],
            jobCounter: maxJobCounter,
            availableJobNumbers: get().jobNumberPoolYear === currentYear ? get().availableJobNumbers : [],
            jobNumberPoolYear: currentYear,
            challanCounter: maxChallanCounter,
            receiptCounter: maxReceiptCounter,
            paymentReceiptCounter: Math.max(get().paymentReceiptCounter, maxPaymentReceiptCounter),
            connectionStatus: 'Local Server Connected',
          });

          normalizedReceipts
            .filter((_, index) => !receipts?.[index]?.receiptNumber)
            .forEach((receipt) => void saveReceipt(receipt));
          frozenDispatches
            .filter((dispatch, index) => dispatch !== loadedDispatches[index])
            .forEach((dispatch) => void saveDispatch(dispatch));

          // ── Seed default shared variants if none exist yet (first-time setup)
          if ((sharedVariants ?? []).length === 0) {
            const today = new Date().toISOString().slice(0, 10);
            const seeded: SharedVariant[] = DEFAULT_SHARED_VARIANTS.map((sv) => ({
              ...sv,
              id: generateId('sv'),
              createdDate: today,
            }));
            set({ sharedVariants: seeded });
            seeded.forEach((sv) => void saveSharedVariant(sv));
          }
        } catch (error) {
          console.error('IndexedDB load failed', error);
          set({ connectionStatus: 'Offline' });
        } finally {
          set({ isDataLoading: false });
        }
      },


      settings: DEFAULT_SETTINGS,
      updateSettings: (data) => {
        set((s) => ({ settings: { ...s.settings, ...data } }));
        get().addToast('Settings updated successfully');
      },

      isJobSerialAvailable: (serial, excludeJobId) => {
        if (!Number.isFinite(serial) || serial <= 0) return false;
        const prefix = get().settings.jobWorkPrefix;
        return !get().jobWorks.some(
          (j) => j.id !== excludeJobId && getDocumentSerial(j.jobNumber, prefix) === serial,
        );
      },

      createJobWork: (data, customSerial) => {
        const { availableJobNumbers, jobCounter } = get();
        const reusableNumber = [...availableJobNumbers].sort((a, b) => a - b)[0];

        // Resolve the serial to use: custom (validated) or the next auto number.
        let nextNumber: number;
        if (customSerial != null) {
          if (!get().isJobSerialAvailable(customSerial)) {
            get().addToast(`Job number ${formatDocumentNumber(get().settings.jobWorkPrefix, customSerial)} already exists`, 'error');
            return null;
          }
          nextNumber = customSerial;
        } else {
          nextNumber = reusableNumber ?? jobCounter + 1;
        }

        const jobNumber = formatDocumentNumber(get().settings.jobWorkPrefix, nextNumber);
        const job: JobWork = {
          ...data,
          id: generateId('jw'),
          jobNumber,
          status: data.status ?? 'Draft',
          createdAt: new Date().toISOString(),
        };

        set((s) => ({
          jobWorks: [job, ...s.jobWorks],
          // Advance the high-water counter if we consumed a fresh (non-reused) number
          jobCounter: nextNumber > s.jobCounter ? nextNumber : s.jobCounter,
          jobNumberPoolYear: new Date().getFullYear(),
          // Reclaim the serial from the freed-numbers pool if it was there
          availableJobNumbers: s.availableJobNumbers.filter((number) => number !== nextNumber),
        }));
        // persist to IndexedDB
        void saveJobWork(job);
        get().addActivity('JobWork', job.id, `${get().currentUser?.name ?? 'User'} created ${jobNumber}`);
        get().addToast(`Job Work ${jobNumber} created`);
        scheduleBackup();
        return job.id;
      },

      updateJobWork: (id, data) => {
        // If a jobNumber string is passed directly, route it through the
        // validated changeJobNumber path instead of blindly overwriting.
        const { jobNumber: incomingJobNumber, ...rest } = data;
        if (incomingJobNumber !== undefined) {
          const serial = getDocumentSerial(incomingJobNumber, get().settings.jobWorkPrefix);
          if (serial != null) get().changeJobNumber(id, serial);
        }
        set((s) => ({
          jobWorks: s.jobWorks.map((j) => {
            if (j.id !== id) return j;
            const updated = { ...j, ...rest };
            return { ...updated, status: computeJobStatus(updated) };
          }),
        }));
        const updated = get().jobWorks.find((j) => j.id === id);
        if (updated) void saveJobWork(updated);
        scheduleBackup();
      },

      changeJobNumber: (id, serial) => {
        const job = get().jobWorks.find((j) => j.id === id);
        if (!job) return false;
        const prefix = get().settings.jobWorkPrefix;
        const oldSerial = getDocumentSerial(job.jobNumber, prefix);

        // No-op if unchanged
        if (oldSerial === serial) return true;

        if (!get().isJobSerialAvailable(serial, id)) {
          get().addToast(`Job number ${formatDocumentNumber(prefix, serial)} already exists`, 'error');
          return false;
        }

        const newJobNumber = formatDocumentNumber(prefix, serial);
        set((s) => ({
          jobWorks: s.jobWorks.map((j) => (j.id === id ? { ...j, jobNumber: newJobNumber } : j)),
          jobCounter: serial > s.jobCounter ? serial : s.jobCounter,
          jobNumberPoolYear: new Date().getFullYear(),
          availableJobNumbers: (() => {
            // Claim the new serial; release the old one back into the pool
            let pool = s.availableJobNumbers.filter((n) => n !== serial);
            if (oldSerial != null && oldSerial > 0 && !pool.includes(oldSerial)) {
              pool = [...pool, oldSerial];
            }
            return pool;
          })(),
        }));
        const updated = get().jobWorks.find((j) => j.id === id);
        if (updated) void saveJobWork(updated);
        get().addActivity('JobWork', id, `Job number changed to ${newJobNumber}`);
        get().addToast(`Job number updated to ${newJobNumber}`);
        scheduleBackup();
        return true;
      },

      deleteJobWork: (id) => {
        const job = get().jobWorks.find((j) => j.id === id);
        const deletedNumber = job ? parseInt(job.jobNumber.split('-').pop() ?? '', 10) : NaN;

        // Cascade: remove dispatches, receipts, and payments linked to this job work
        const orphanDispatches = get().dispatches.filter((d) => d.jobWorkId === id);
        const orphanReceipts = get().receipts.filter((r) => r.jobWorkId === id);
        const orphanPayments = get().payments.filter((p) => p.jobWorkId === id);

        set((s) => ({
          jobWorks: s.jobWorks.filter((j) => j.id !== id),
          jobNumberPoolYear: new Date().getFullYear(),
          availableJobNumbers: Number.isFinite(deletedNumber) && deletedNumber > 0 && !s.availableJobNumbers.includes(deletedNumber)
            ? [...s.availableJobNumbers, deletedNumber]
            : s.availableJobNumbers,
          dispatches: s.dispatches.filter((d) => !orphanDispatches.some((od) => od.id === d.id)),
          receipts: s.receipts.filter((r) => !orphanReceipts.some((or) => or.id === r.id)),
          payments: s.payments.filter((p) => !orphanPayments.some((op) => op.id === p.id)),
        }));

        void deleteJobWorkRecord(id);
        orphanDispatches.forEach((d) => void deleteDispatchRecord(d.id));
        orphanReceipts.forEach((r) => void deleteReceiptRecord(r.id));
        orphanPayments.forEach((p) => void deletePaymentRecord(p.id));

        get().addActivity('JobWork', id, `Job Work ${job?.jobNumber ?? id} deleted`);
        get().addToast(`Job Work ${job?.jobNumber ?? ''} deleted`);
        scheduleBackup();
      },

      createDispatch: (data) => {
        const counter = get().challanCounter + 1;
        const challanNumber = formatDocumentNumber(get().settings.challanPrefix, counter);
        const sourceJob = get().jobWorks.find((job) => job.id === data.jobWorkId);
        const stockMoves = new Map<string, { productId: string; variantId: string; quantity: number }>();
        data.items.forEach((dispatchItem) => {
          const jobItem = sourceJob?.items.find((item) =>
            (dispatchItem.jobWorkItemId && dispatchItem.jobWorkItemId === item.id) ||
            (!dispatchItem.jobWorkItemId && dispatchItem.variantId === item.variantId),
          );
          if (!jobItem) return;
          const key = `${jobItem.productId}:${jobItem.variantId}`;
          const current = stockMoves.get(key);
          stockMoves.set(key, {
            productId: jobItem.productId,
            variantId: jobItem.variantId,
            quantity: (current?.quantity ?? 0) + dispatchItem.quantity,
          });
        });
        const stockTransactions: StockTransaction[] = [...stockMoves.values()].map((move) => {
          const variant = get().products.find((product) => product.id === move.productId)
            ?.variants.find((item) => item.id === move.variantId);
          return {
            id: generateId('stk'),
            date: data.date,
            productId: move.productId,
            variantId: move.variantId,
            transaction: 'Job work dispatch',
            reference: challanNumber,
            vendorId: sourceJob?.vendorId,
            inQty: 0,
            outQty: move.quantity,
            balance: (variant?.factoryStock ?? 0) - move.quantity,
            user: get().currentUser?.name ?? 'System',
          };
        });
        const dispatch: DispatchRecord = {
          ...data,
          id: generateId('d'),
          challanNumber,
          // Freeze document descriptions now. Later master-data edits must not
          // rewrite a challan that was already issued.
          items: data.items.map((dispatchItem) => {
            const jobItem = sourceJob?.items.find((item) =>
              (dispatchItem.jobWorkItemId && dispatchItem.jobWorkItemId === item.id) ||
              (!dispatchItem.jobWorkItemId && dispatchItem.variantId === item.variantId),
            );
            const product = jobItem
              ? get().products.find((item) => item.id === jobItem.productId)
              : get().products.find((item) => item.variants.some((variant) => variant.id === dispatchItem.variantId));
            const category = product
              ? get().categories.find((item) => item.id === product.categoryId)
              : undefined;
            const variant = product?.variants.find((item) => item.id === dispatchItem.variantId);
            return {
              ...dispatchItem,
              productName: product?.name ?? '—',
              categoryName: category?.name ?? '—',
              variantName: variant?.name ?? '—',
            };
          }),
        };

        set((s) => {
          const jobWorks = s.jobWorks.map((j) => {
            if (j.id !== data.jobWorkId) return j;
            const items = j.items.map((item) => {
              const di = data.items.find(
                (d) => (d.jobWorkItemId && d.jobWorkItemId === item.id) || (!d.jobWorkItemId && d.variantId === item.variantId),
              );
              if (!di) return item;
              return { ...item, sentQuantity: item.sentQuantity + di.quantity };
            });
            const updatedJob = { ...j, items, status: 'Sent' as const };
            return { ...updatedJob, status: computeJobStatus(updatedJob) };
          });

          return {
            dispatches: [dispatch, ...s.dispatches],
            challanCounter: counter,
            jobWorks,
            products: s.products.map((product) => ({
              ...product,
              variants: product.variants.map((variant) => {
                const move = stockMoves.get(`${product.id}:${variant.id}`);
                return move
                  ? {
                      ...variant,
                      factoryStock: variant.factoryStock - move.quantity,
                      withVendor: variant.withVendor + move.quantity,
                    }
                  : variant;
              }),
            })),
            stockTransactions: [...stockTransactions, ...s.stockTransactions],
          };
        });

        // persist dispatch and updated job to IndexedDB
        void saveDispatch(dispatch);
        const updatedJob = get().jobWorks.find((j) => j.id === data.jobWorkId);
        if (updatedJob) void saveJobWork(updatedJob);
        stockMoves.forEach((move) => {
          const updatedProduct = get().products.find((product) => product.id === move.productId);
          if (updatedProduct) void saveProduct(updatedProduct);
        });
        stockTransactions.forEach((transaction) => void saveStockTransaction(transaction));

        get().addActivity('JobWork', data.jobWorkId, 'Material dispatched');
        get().addToast('Material dispatched successfully');
        scheduleBackup();
        return dispatch.id;
      },

      updateDispatch: (id, data) => {
        set((s) => ({
          dispatches: s.dispatches.map((d) => (d.id !== id ? d : { ...d, ...data })),
        }));
        const updated = get().dispatches.find((d) => d.id === id);
        if (updated) void saveDispatch(updated);
        get().addActivity('JobWork', updated?.jobWorkId ?? '', 'Challan updated');
        get().addToast('Challan updated');
        scheduleBackup();
      },

      deleteDispatch: (id) => {
        const dispatch = get().dispatches.find((d) => d.id === id);
        if (!dispatch) return;
        const jobId = dispatch.jobWorkId;
        const challanNumber = dispatch.challanNumber;

        // Once material has been received, reversing just the dispatch would
        // corrupt job and inventory balances. Require a controlled correction
        // workflow instead of silently changing stock history.
        if (get().receipts.some((receipt) => receipt.jobWorkId === jobId)) {
          get().addToast('This challan cannot be deleted after a receipt is recorded', 'error');
          return;
        }

        const sourceJob = get().jobWorks.find((job) => job.id === jobId);
        const stockMoves = new Map<string, { productId: string; variantId: string; quantity: number }>();
        dispatch.items.forEach((dispatchItem) => {
          const jobItem = sourceJob?.items.find((item) =>
            (dispatchItem.jobWorkItemId && dispatchItem.jobWorkItemId === item.id) ||
            (!dispatchItem.jobWorkItemId && dispatchItem.variantId === item.variantId),
          );
          if (!jobItem) return;
          const key = `${jobItem.productId}:${jobItem.variantId}`;
          const current = stockMoves.get(key);
          stockMoves.set(key, {
            productId: jobItem.productId,
            variantId: jobItem.variantId,
            quantity: (current?.quantity ?? 0) + dispatchItem.quantity,
          });
        });
        const stockTransactions: StockTransaction[] = [...stockMoves.values()].map((move) => {
          const variant = get().products.find((product) => product.id === move.productId)
            ?.variants.find((item) => item.id === move.variantId);
          return {
            id: generateId('stk'),
            date: new Date().toISOString().slice(0, 10),
            productId: move.productId,
            variantId: move.variantId,
            transaction: 'Job work dispatch reversal',
            reference: challanNumber,
            vendorId: sourceJob?.vendorId,
            inQty: move.quantity,
            outQty: 0,
            balance: (variant?.factoryStock ?? 0) + move.quantity,
            user: get().currentUser?.name ?? 'System',
          };
        });

        set((s) => {
          // Revert the sentQuantity that this challan added to its job's items.
          const jobWorks = s.jobWorks.map((j) => {
            if (j.id !== jobId) return j;
            const items = j.items.map((item) => {
              const di = dispatch.items.find(
                (d) =>
                  (d.jobWorkItemId && d.jobWorkItemId === item.id) ||
                  (!d.jobWorkItemId && d.variantId === item.variantId),
              );
              if (!di) return item;
              return { ...item, sentQuantity: Math.max(0, item.sentQuantity - di.quantity) };
            });
            const updatedJob = { ...j, items };
            return { ...updatedJob, status: computeJobStatus(updatedJob) };
          });
          return {
            dispatches: s.dispatches.filter((d) => d.id !== id),
            jobWorks,
            products: s.products.map((product) => ({
              ...product,
              variants: product.variants.map((variant) => {
                const move = stockMoves.get(`${product.id}:${variant.id}`);
                return move
                  ? {
                      ...variant,
                      factoryStock: variant.factoryStock + move.quantity,
                      withVendor: Math.max(0, variant.withVendor - move.quantity),
                    }
                  : variant;
              }),
            })),
            stockTransactions: [...stockTransactions, ...s.stockTransactions],
          };
        });

        // Persist: remove the challan, save the reverted job
        void deleteDispatchRecord(id);
        const updatedJob = get().jobWorks.find((j) => j.id === jobId);
        if (updatedJob) void saveJobWork(updatedJob);
        stockMoves.forEach((move) => {
          const updatedProduct = get().products.find((product) => product.id === move.productId);
          if (updatedProduct) void saveProduct(updatedProduct);
        });
        stockTransactions.forEach((transaction) => void saveStockTransaction(transaction));

        get().addActivity('JobWork', jobId, `Challan ${challanNumber} deleted`);
        get().addToast(`Challan ${challanNumber} deleted`);
        scheduleBackup();
      },

      createReceipt: async (data) => {
        try {
          const receiptCounter = get().receiptCounter + 1;
          const receiptNumber = formatDocumentNumber(get().settings.receiptPrefix, receiptCounter);
          const saved = await createReceiptRecord({ ...data, receiptNumber });
          if (!saved) {
            get().addToast('Unable to save receipt to local database', 'error');
            return;
          }

          const sourceJob = get().jobWorks.find((job) => job.id === data.jobWorkId);
          const receiptMoves = new Map<string, {
            productId: string;
            variantId: string;
            received: number;
            rejected: number;
            loss: number;
          }>();
          data.items.forEach((receiptItem) => {
            const jobItem = sourceJob?.items.find((item) =>
              (receiptItem.jobWorkItemId && receiptItem.jobWorkItemId === item.id) ||
              (!receiptItem.jobWorkItemId && receiptItem.variantId === item.variantId),
            );
            if (!jobItem) return;
            const key = `${jobItem.productId}:${jobItem.variantId}`;
            const current = receiptMoves.get(key);
            receiptMoves.set(key, {
              productId: jobItem.productId,
              variantId: jobItem.variantId,
              received: (current?.received ?? 0) + receiptItem.received,
              rejected: (current?.rejected ?? 0) + receiptItem.rejected,
              loss: (current?.loss ?? 0) + receiptItem.loss,
            });
          });
          const stockTransactions: StockTransaction[] = [...receiptMoves.values()].map((move) => {
            const variant = get().products.find((product) => product.id === move.productId)
              ?.variants.find((item) => item.id === move.variantId);
            return {
              id: generateId('stk'),
              date: data.date,
              productId: move.productId,
              variantId: move.variantId,
              transaction: move.rejected > 0 || move.loss > 0 ? 'Job work receipt / QC' : 'Job work receipt',
              reference: receiptNumber,
              vendorId: sourceJob?.vendorId,
              inQty: move.received,
              outQty: 0,
              balance: (variant?.factoryStock ?? 0) + move.received,
              user: get().currentUser?.name ?? 'System',
            };
          });

          set((s) => {
            const jobWorks = s.jobWorks.map((j) => {
              if (j.id !== data.jobWorkId) return j;
              const items = j.items.map((item) => {
                const ri = data.items.find(
                  (r) =>
                    (r.jobWorkItemId && r.jobWorkItemId === item.id) ||
                    (!r.jobWorkItemId && r.variantId === item.variantId),
                );
                if (!ri) return item;
                return {
                  ...item,
                  receivedQuantity: item.receivedQuantity + ri.received,
                  rejectedQuantity: item.rejectedQuantity + ri.rejected,
                  lossQuantity: item.lossQuantity + ri.loss,
                };
              });
              const updatedJob = { ...j, items };
              return { ...updatedJob, status: computeJobStatus(updatedJob) };
            });
            return {
              receipts: [saved, ...s.receipts],
              jobWorks,
              receiptCounter,
              products: s.products.map((product) => ({
                ...product,
                variants: product.variants.map((variant) => {
                  const move = receiptMoves.get(`${product.id}:${variant.id}`);
                  if (!move) return variant;
                  const accounted = move.received + move.rejected + move.loss;
                  return {
                    ...variant,
                    factoryStock: variant.factoryStock + move.received,
                    withVendor: Math.max(0, variant.withVendor - accounted),
                    rejected: variant.rejected + move.rejected,
                  };
                }),
              })),
              stockTransactions: [...stockTransactions, ...s.stockTransactions],
            };
          });

          // persist updated job to IndexedDB
          const updatedJob = get().jobWorks.find((j) => j.id === data.jobWorkId);
          if (updatedJob) void saveJobWork(updatedJob);
          receiptMoves.forEach((move) => {
            const updatedProduct = get().products.find((product) => product.id === move.productId);
            if (updatedProduct) void saveProduct(updatedProduct);
          });
          stockTransactions.forEach((transaction) => void saveStockTransaction(transaction));

          get().addActivity('JobWork', data.jobWorkId, 'Material received');
          get().addToast('Receipt confirmed successfully');
          scheduleBackup();
        } catch (error) {
          get().addToast('Unable to save receipt to local database', 'error');
        }
      },

      recordPayment: (paymentId, amount) => {
        set((s) => ({
          payments: s.payments.map((p) => {
            if (p.id !== paymentId) return p;
            const paid = p.paid + amount;
            const status = paid >= p.amount ? 'Paid' : paid > 0 ? 'Partial' : 'Pending';
            return { ...p, paid, status };
          }),
        }));
        const updated = get().payments.find((p) => p.id === paymentId);
        if (updated) void savePayment(updated);
        get().addToast('Payment recorded');
        scheduleBackup();
      },

      addPayment: (payment) => {
        const p: Payment = { ...payment, id: generateId('pay') };
        set((s) => ({ payments: [p, ...s.payments] }));
        void savePayment(p);
        get().addToast('Payment saved');
        scheduleBackup();
      },

      payVendor: ({ vendorId, amount, date, method, reference, period, remarks }) => {
        const vendor = get().vendors.find((v) => v.id === vendorId);
        if (!vendor) {
          get().addToast('Vendor not found', 'error');
          return null;
        }
        if (!Number.isFinite(amount) || amount <= 0) {
          get().addToast('Enter a valid payment amount', 'error');
          return null;
        }

        const isInPeriod = (iso: string, paymentPeriod?: string) =>
          !paymentPeriod || iso.slice(0, 7) === paymentPeriod;
        const receiptOwed = get().jobWorks
          .filter((job) => job.vendorId === vendorId && isInPeriod(job.issueDate, period))
          .reduce(
            (total, job) => total + job.items.reduce(
              (jobTotal, item) => jobTotal + item.receivedQuantity * (item.rate ?? 0),
              0,
            ),
            0,
          );
        const receiptPreviouslyPaid = get().payments
          .filter((payment) => payment.vendorId === vendorId && isInPeriod(payment.date, period))
          .reduce((total, payment) => total + payment.paid, 0);
        const outstanding = Math.max(0, receiptOwed - receiptPreviouslyPaid);
        if (amount > outstanding) {
          get().addToast(`Payment cannot exceed the outstanding balance of ₹${outstanding.toLocaleString('en-IN')}`, 'error');
          return null;
        }

        const counter = get().paymentReceiptCounter + 1;
        const receiptNumber = formatDocumentNumber(get().settings.paymentReceiptPrefix, counter);

        // A vendor payment is not tied to a single job. We keep the legacy
        // required fields populated with neutral values so old readers/backups
        // stay happy, and store the real money in `paid`.
        const payment: Payment = {
          id: generateId('pay'),
          vendorId,
          jobWorkId: undefined,
          process: 'Monthly Settlement',
          quantity: 0,
          rate: 0,
          amount,          // amount settled in this receipt (money paid)
          paid: amount,    // actual money paid
          status: 'Paid',  // this receipt is fully paid; vendor balance is derived elsewhere
          paymentType: 'Balance',
          date,
          remarks,
          receiptNumber,
          method,
          reference,
          period,
          receiptOwed,
          receiptPreviouslyPaid,
          receiptBalance: outstanding - amount,
        };

        set((s) => ({
          payments: [payment, ...s.payments],
          paymentReceiptCounter: counter,
        }));
        void savePayment(payment);
        get().addActivity(
          'Vendor',
          vendorId,
          `Paid ${vendor.name} ₹${amount.toLocaleString('en-IN')} (${receiptNumber})`,
        );
        get().addToast(`Payment ${receiptNumber} recorded for ${vendor.name}`);
        scheduleBackup();
        return payment;
      },

      deletePayment: (id) => {
        set((s) => ({ payments: s.payments.filter((p) => p.id !== id) }));
        void deletePaymentRecord(id);
        get().addToast('Payment entry deleted');
        scheduleBackup();
      },

      addReference: (ref) => {
        const existing = get().references.find((r) => r.referenceNumber === ref.referenceNumber);
        if (existing) {
          get().addToast(`Reference number "${ref.referenceNumber}" already exists`, 'error');
          return;
        }
        const record: ReferenceRecord = { ...ref, id: generateId('ref') };
        set((s) => ({ references: [record, ...s.references] }));
        void saveReference(record);
        get().addToast(`Reference "${ref.referenceNumber}" added`);
        scheduleBackup();
      },

      updateReference: (id, data) => {
        set((s) => ({
          references: s.references.map((r) => (r.id === id ? { ...r, ...data } : r)),
        }));
        const updated = get().references.find((r) => r.id === id);
        if (updated) void saveReference(updated);
        scheduleBackup();
      },

      deleteReference: (id) => {
        const ref = get().references.find((r) => r.id === id);

        // Unlink: clear the reference field on any job works that point to this reference number
        if (ref) {
          const linkedJobIds = get().jobWorks
            .filter((j) => j.reference?.trim().toLowerCase() === ref.referenceNumber.trim().toLowerCase())
            .map((j) => j.id);

          if (linkedJobIds.length > 0) {
            set((s) => ({
              jobWorks: s.jobWorks.map((j) =>
                linkedJobIds.includes(j.id) ? { ...j, reference: '' } : j,
              ),
            }));
            // Persist the updated job works to IndexedDB
            linkedJobIds.forEach((jid) => {
              const updated = get().jobWorks.find((j) => j.id === jid);
              if (updated) void saveJobWork(updated);
            });
          }
        }

        set((s) => ({ references: s.references.filter((r) => r.id !== id) }));
        void deleteReferenceRecord(id);
        get().addToast('Reference deleted');
        scheduleBackup();
      },

      // ── Product master import (tab 2) ───────────────────────────────────────
      importProductMaster: async (file) => {
        const result = await parseProductMaster(file);
        if (!result.ok) {
          get().addToast(result.message, 'error');
          return { ok: false, message: result.message };
        }

        const today = new Date().toISOString().slice(0, 10);

        // 1. Ensure a Category exists for every derived category name (case-insensitive)
        const categoriesByName = new Map(
          get().categories.map((c) => [c.name.trim().toUpperCase(), c]),
        );
        const newCategories: Category[] = [];
        for (const catName of result.categories) {
          if (!categoriesByName.has(catName.toUpperCase())) {
            const cat: Category = {
              id: generateId('cat'),
              name: catName,
              status: 'Active',
              createdDate: today,
              productCount: 0,
            };
            categoriesByName.set(catName.toUpperCase(), cat);
            newCategories.push(cat);
          }
        }

        // 2. Upsert products keyed by name (case-insensitive) — update in place if exists
        const productsByName = new Map(
          get().products.map((p) => [p.name.trim().toUpperCase(), p]),
        );
        const productsToSave: Product[] = [];
        let created = 0;
        let updated = 0;

        for (const row of result.rows) {
          const catId = categoriesByName.get(deriveCategory(row.name).toUpperCase())!.id;
          const existing = productsByName.get(row.name.trim().toUpperCase());
          if (existing) {
            const merged: Product = {
              ...existing,
              categoryId: catId,
              code: row.code || existing.code,
              rate: row.rate ?? existing.rate,
              spec: { ...existing.spec, ...row.spec },
            };
            productsByName.set(row.name.trim().toUpperCase(), merged);
            productsToSave.push(merged);
            updated++;
          } else {
            const p: Product = {
              id: generateId('p'),
              categoryId: catId,
              name: row.name,
              code: row.code,
              unit: 'Pic',
              createdAt: new Date().toISOString(),
              rate: row.rate,
              status: 'Active',
              variants: [],
              spec: row.spec,
            };
            productsByName.set(row.name.trim().toUpperCase(), p);
            productsToSave.push(p);
            created++;
          }
        }

        // 3. Recompute productCount per category
        const allProducts = [...productsByName.values()];
        const allCategories = [...categoriesByName.values()].map((c) => ({
          ...c,
          productCount: allProducts.filter((p) => p.categoryId === c.id).length,
        }));

        // 4. Commit to state + persist
        set({ categories: allCategories, products: allProducts });
        allCategories.forEach((c) => void saveCategory(c));
        productsToSave.forEach((p) => void saveProduct(p));

        const message = `Imported ${created} new + ${updated} updated products, ${newCategories.length} new categories.`;
        get().addToast(message);
        get().addActivity('product', 'import', message);
        scheduleBackup();
        return { ok: true, message };
      },

      // ── Challan register import (tab 4) ─────────────────────────────────────
      importChallanRegister: async (file) => {
        const result = await parseChallanRegister(file);
        if (!result.ok) {
          get().addToast(result.message, 'error');
          return { ok: false, message: result.message };
        }

        // 1. Auto-create Vendors for real (non-internal) party names
        const vendorsByName = new Map(
          get().vendors.map((v) => [v.name.trim().toUpperCase(), v]),
        );
        const newVendors: Vendor[] = [];
        for (const party of result.partyNames) {
          const key = party.trim().toUpperCase();
          if (key && !vendorsByName.has(key)) {
            const v: Vendor = {
              id: generateId('v'),
              name: party.trim(),
              contactPerson: '',
              mobile: '',
              gstNumber: '',
              specialization: '',
              status: 'Active',
              createdAt: new Date().toISOString(),
            };
            vendorsByName.set(key, v);
            newVendors.push(v);
          }
        }

        // 2. Build product lookup by name (primary) and folderNo+designNo (fallback)
        const productByName = new Map(
          get().products.map((p) => [p.name.trim().toUpperCase(), p]),
        );
        const productByFolderDesign = new Map(
          get().products
            .filter((p) => p.spec?.folderNo)
            .map((p) => [`${p.spec!.folderNo}|${p.spec!.designNo ?? ''}`.toUpperCase(), p]),
        );

        // 3. Build challan records, keyed by challanNumber (upsert)
        const challansByNumber = new Map(
          get().challans.map((c) => [c.challanNumber, c]),
        );
        let unmatchedProducts = 0;

        for (const row of result.rows) {
          const prod =
            productByName.get(row.productName.trim().toUpperCase()) ??
            productByFolderDesign.get(`${row.folderNo}|${row.designNo}`.toUpperCase());
          if (!prod) unmatchedProducts++;

          const vendor = isInternalParty(row.partyName)
            ? undefined
            : vendorsByName.get(row.partyName.trim().toUpperCase());

          const existing = challansByNumber.get(row.challanNumber);
          const challan: Challan = {
            id: existing?.id ?? generateId('chl'),
            challanNumber: row.challanNumber,
            date: row.date,
            productName: row.productName,
            productId: prod?.id,
            designNo: row.designNo,
            pick: row.pick,
            folderNo: row.folderNo,
            partyName: row.partyName,
            vendorId: vendor?.id,
            machinePatti: row.machinePatti,
            mtrPerPic: row.mtrPerPic,
            lines: row.lines,
            totalPieces: row.totalPieces,
            totalMeters: row.totalMeters,
            source: 'import',
          };
          challansByNumber.set(row.challanNumber, challan);
        }

        const allChallans = [...challansByNumber.values()];
        const allVendors = [...vendorsByName.values()];

        // 4. Commit + persist
        set({ vendors: allVendors, challans: allChallans });
        newVendors.forEach((v) => void saveVendor(v));
        void saveChallans(allChallans);

        const message =
          `Imported ${result.rows.length} challans, ${newVendors.length} new vendors` +
          (unmatchedProducts > 0 ? `, ${unmatchedProducts} rows had no matching product (linked by name only).` : '.');
        get().addToast(message);
        get().addActivity('challan', 'import', message);
        scheduleBackup();
        return { ok: true, message };
      },

      addChallan: (challan) => {
        const exists = get().challans.some(
          (c) => c.challanNumber.trim().toLowerCase() === challan.challanNumber.trim().toLowerCase(),
        );
        if (exists) {
          get().addToast(`Challan "${challan.challanNumber}" already exists`, 'error');
          return null;
        }
        const record: Challan = { ...challan, id: generateId('chl'), source: challan.source ?? 'manual' };
        set((s) => ({ challans: [record, ...s.challans] }));
        void saveChallan(record);
        get().addToast(`Challan "${record.challanNumber}" added`);
        get().addActivity('challan', record.id, `Challan ${record.challanNumber} created`);
        scheduleBackup();
        return record;
      },

      updateChallan: (id, data) => {
        set((s) => ({
          challans: s.challans.map((c) => (c.id === id ? { ...c, ...data } : c)),
        }));
        const updated = get().challans.find((c) => c.id === id);
        if (updated) void saveChallan(updated);
        scheduleBackup();
      },

      deleteChallan: (id) => {
        set((s) => ({ challans: s.challans.filter((c) => c.id !== id) }));
        void deleteChallanRecord(id);
        get().addToast('Challan deleted');
        scheduleBackup();
      },

      addSharedVariant: (sv) => {
        const record: SharedVariant = {
          ...sv,
          id: generateId('sv'),
          createdDate: new Date().toISOString().slice(0, 10),
        };
        set((s) => ({ sharedVariants: [record, ...s.sharedVariants] }));
        void saveSharedVariant(record);
        scheduleBackup();

        // ── Propagate the new shared variant to all sub-products whose parent
        //    category already includes this SV in its sharedVariantIds list.
        //    Sub-products that already have a variant with sharedVariantId === record.id
        //    are skipped (idempotent).
        const affectedCats = get().categories.filter(
          (c) => c.sharedVariantIds?.includes(record.id),
        );

        if (affectedCats.length > 0) {
          const catIds     = new Set(affectedCats.map((c) => c.id));
          const subProds   = get().products.filter((p) => catIds.has(p.categoryId));
          let   addedCount = 0;

          subProds.forEach((prod) => {
            const alreadyHas = prod.variants.some((v) => v.sharedVariantId === record.id);
            if (alreadyHas) return;
            get().addVariant(prod.id, {
              name:            record.name,
              sku:             prod.code ? `${prod.code}-${record.sku}` : record.sku,
              attributes:      record.attributes,
              sharedVariantId: record.id,
              factoryStock:    0,
              withVendor:      0,
              rejected:        0,
              status:          'Active' as const,
            });
            addedCount++;
          });

          if (addedCount > 0) {
            get().addToast(
              `Shared variant "${sv.name}" added — synced to ${addedCount} subproduct${addedCount !== 1 ? 's' : ''}`,
            );
          } else {
            get().addToast(`Shared variant "${sv.name}" added`);
          }
        } else {
          get().addToast(`Shared variant "${sv.name}" added`);
        }
      },

      seedDefaultSharedVariants: () => {
        const today = new Date().toISOString().slice(0, 10);
        const existing = new Set(get().sharedVariants.map((sv) => sv.name.toUpperCase()));
        const toAdd: SharedVariant[] = DEFAULT_SHARED_VARIANTS
          .filter((sv) => !existing.has(sv.name.toUpperCase()))
          .map((sv) => ({ ...sv, id: generateId('sv'), createdDate: today }));
        if (toAdd.length === 0) {
          get().addToast('All default variants already exist', 'info');
          return;
        }
        set((s) => ({ sharedVariants: [...s.sharedVariants, ...toAdd] }));
        toAdd.forEach((sv) => void saveSharedVariant(sv));
        get().addToast(`${toAdd.length} default variant${toAdd.length !== 1 ? 's' : ''} added`);
        scheduleBackup();
      },

      updateSharedVariant: (id, data) => {
        set((s) => ({
          sharedVariants: s.sharedVariants.map((sv) => (sv.id === id ? { ...sv, ...data } : sv)),
        }));
        const updated = get().sharedVariants.find((sv) => sv.id === id);
        if (updated) void saveSharedVariant(updated);

        // ── Cascade: propagate name / sku / attributes to all product variants
        //    that were created from this shared variant (linked by sharedVariantId).
        //    The variant's own SKU is prefixed with the product code, so we rebuild it.
        const changedFields = Object.keys(data) as Array<keyof typeof data>;
        const needsSync = changedFields.some((k) => ['name', 'sku', 'attributes'].includes(k));
        if (needsSync && updated) {
          const affectedProducts: Set<string> = new Set();
          set((s) => ({
            products: s.products.map((product) => {
              const hasLinked = product.variants.some((v) => v.sharedVariantId === id);
              if (!hasLinked) return product;
              affectedProducts.add(product.id);
              return {
                ...product,
                variants: product.variants.map((v) => {
                  if (v.sharedVariantId !== id) return v;
                  // Rebuild sku: keep the product-code prefix if present
                  const existingPrefix = v.sku.includes('-') ? v.sku.split('-').slice(0, -1).join('-') : '';
                  const newSku = data.sku !== undefined
                    ? (existingPrefix ? `${existingPrefix}-${updated.sku}` : updated.sku)
                    : v.sku;
                  return {
                    ...v,
                    name:       data.name       !== undefined ? updated.name       : v.name,
                    sku:        newSku,
                    attributes: data.attributes !== undefined ? updated.attributes : v.attributes,
                  };
                }),
              };
            }),
          }));
          // Persist every affected product to IndexedDB
          const finalProducts = get().products;
          affectedProducts.forEach((pid) => {
            const p = finalProducts.find((prod) => prod.id === pid);
            if (p) void saveProduct(p);
          });
          if (affectedProducts.size > 0) {
            get().addToast(
              `Shared variant updated — synced across ${affectedProducts.size} subproduct${affectedProducts.size !== 1 ? 's' : ''}`,
            );
          } else {
            get().addToast('Shared variant updated');
          }
        } else {
          get().addToast('Shared variant updated');
        }

        scheduleBackup();
      },

      deleteSharedVariant: (id) => {
        set((s) => ({ sharedVariants: s.sharedVariants.filter((sv) => sv.id !== id) }));
        void deleteSharedVariantRecord(id);
        get().addToast('Shared variant deleted');
        scheduleBackup();
      },

      addInventoryStock: ({ variantId, quantity, reference, transaction }) => {
        // Find which product owns this variant so we can update factoryStock
        const products = get().products;
        const product = products.find((p) => p.variants.some((v) => v.id === variantId));
        if (!product) return;

        // Update the variant's factoryStock
        set((s) => ({
          products: s.products.map((p) =>
            p.id !== product.id ? p : {
              ...p,
              variants: p.variants.map((v) =>
                v.id !== variantId ? v : { ...v, factoryStock: v.factoryStock + quantity },
              ),
            },
          ),
        }));
        const updatedProduct = get().products.find((p) => p.id === product.id);
        if (updatedProduct) void saveProduct(updatedProduct);

        // Record the stock transaction
        const prevBalance = (product.variants.find((v) => v.id === variantId)?.factoryStock ?? 0);
        const txn: StockTransaction = {
          id: generateId('stk'),
          date: new Date().toISOString().slice(0, 10),
          productId: product.id,
          variantId,
          transaction,
          reference,
          inQty: quantity,
          outQty: 0,
          balance: prevBalance + quantity,
          user: get().currentUser?.name ?? 'System',
        };
        set((s) => ({ stockTransactions: [txn, ...s.stockTransactions] }));
        void saveStockTransaction(txn);
        scheduleBackup();
        get().addToast(`Inventory updated — +${quantity} added`);
      },

      addActivity: (entityType, entityId, message) => {
        const log: ActivityLog = {
          id: generateId('a'),
          entityType,
          entityId,
          message,
          user: get().currentUser?.name ?? 'System',
          timestamp: new Date().toISOString(),
        };
        set((s) => ({ activityLogs: [log, ...s.activityLogs] }));
        void saveActivityLog(log);
      },

      // ── Referential integrity checks ──────────────────────────────────────

      checkCategoryDeleteConstraints: (categoryId) => {
        const { products, jobWorks, references, dispatches, receipts } = get();
        const reasons: string[] = [];

        // Collect all productIds under this category
        const productIds = new Set(
          products.filter((p) => p.categoryId === categoryId).map((p) => p.id),
        );
        if (productIds.size === 0) return reasons; // nothing to check

        // Collect all variantIds under those products
        const variantIds = new Set<string>();
        products.filter((p) => productIds.has(p.id)).forEach((p) =>
          p.variants.forEach((v) => variantIds.add(v.id)),
        );

        const activeJobCount = jobWorks.filter((j) =>
          !['Completed', 'Cancelled', 'Draft'].includes(j.status) &&
          j.items.some((i) => productIds.has(i.productId)),
        ).length;
        if (activeJobCount > 0)
          reasons.push(`${activeJobCount} active job work${activeJobCount !== 1 ? 's' : ''} reference subproducts in this product.`);

        const refCount = references.filter((r) => {
          const items = (r.items && r.items.length > 0)
            ? r.items
            : [{ productId: r.productId, categoryId: r.categoryId }];
          return items.some((i) => productIds.has(i.productId));
        }).length;
        if (refCount > 0)
          reasons.push(`${refCount} reference record${refCount !== 1 ? 's' : ''} are linked to subproducts in this product.`);

        const dispatchCount = dispatches.filter((d) =>
          d.items.some((i) => variantIds.has(i.variantId)),
        ).length;
        if (dispatchCount > 0)
          reasons.push(`${dispatchCount} dispatch challan${dispatchCount !== 1 ? 's' : ''} contain variants from this product.`);

        const receiptCount = receipts.filter((r) =>
          r.items.some((i) => variantIds.has(i.variantId)),
        ).length;
        if (receiptCount > 0)
          reasons.push(`${receiptCount} receipt record${receiptCount !== 1 ? 's' : ''} contain variants from this product.`);

        return reasons;
      },

      checkProductDeleteConstraints: (productId) => {
        const { products, jobWorks, references, dispatches, receipts } = get();
        const reasons: string[] = [];

        const product = products.find((p) => p.id === productId);
        const variantIds = new Set(product?.variants.map((v) => v.id) ?? []);

        const activeJobCount = jobWorks.filter((j) =>
          !['Completed', 'Cancelled', 'Draft'].includes(j.status) &&
          j.items.some((i) => i.productId === productId),
        ).length;
        if (activeJobCount > 0)
          reasons.push(`${activeJobCount} active job work${activeJobCount !== 1 ? 's' : ''} reference this subproduct.`);

        const refCount = references.filter((r) => {
          const items = (r.items && r.items.length > 0)
            ? r.items
            : [{ productId: r.productId, categoryId: r.categoryId }];
          return items.some((i) => i.productId === productId);
        }).length;
        if (refCount > 0)
          reasons.push(`${refCount} reference record${refCount !== 1 ? 's' : ''} are linked to this subproduct.`);

        const dispatchCount = dispatches.filter((d) =>
          d.items.some((i) => variantIds.has(i.variantId)),
        ).length;
        if (dispatchCount > 0)
          reasons.push(`${dispatchCount} dispatch challan${dispatchCount !== 1 ? 's' : ''} contain variants of this subproduct.`);

        const receiptCount = receipts.filter((r) =>
          r.items.some((i) => variantIds.has(i.variantId)),
        ).length;
        if (receiptCount > 0)
          reasons.push(`${receiptCount} receipt record${receiptCount !== 1 ? 's' : ''} contain variants of this subproduct.`);

        return reasons;
      },

      checkVariantDeleteConstraints: (variantId) => {
        const { jobWorks, dispatches, receipts } = get();
        const reasons: string[] = [];

        const activeJobCount = jobWorks.filter((j) =>
          !['Completed', 'Cancelled'].includes(j.status) &&
          j.items.some((i) => i.variantId === variantId),
        ).length;
        if (activeJobCount > 0)
          reasons.push(`${activeJobCount} active job work${activeJobCount !== 1 ? 's' : ''} include this variant.`);

        const dispatchCount = dispatches.filter((d) =>
          d.items.some((i) => i.variantId === variantId),
        ).length;
        if (dispatchCount > 0)
          reasons.push(`${dispatchCount} dispatch challan${dispatchCount !== 1 ? 's' : ''} include this variant.`);

        const receiptCount = receipts.filter((r) =>
          r.items.some((i) => i.variantId === variantId),
        ).length;
        if (receiptCount > 0)
          reasons.push(`${receiptCount} receipt record${receiptCount !== 1 ? 's' : ''} include this variant.`);

        return reasons;
      },

      checkVendorDeleteConstraints: (vendorId) => {
        const { jobWorks, payments } = get();
        const reasons: string[] = [];

        const activeJobCount = jobWorks.filter((j) =>
          j.vendorId === vendorId && !['Completed', 'Cancelled', 'Draft'].includes(j.status),
        ).length;
        if (activeJobCount > 0)
          reasons.push(`${activeJobCount} active job work${activeJobCount !== 1 ? 's' : ''} are assigned to this vendor.`);

        const allJobCount = jobWorks.filter((j) => j.vendorId === vendorId).length;
        if (allJobCount > 0 && activeJobCount === 0)
          reasons.push(`${allJobCount} completed/draft job work${allJobCount !== 1 ? 's' : ''} are linked to this vendor.`);

        const paymentCount = payments.filter((p) => p.vendorId === vendorId).length;
        if (paymentCount > 0)
          reasons.push(`${paymentCount} payment record${paymentCount !== 1 ? 's' : ''} are linked to this vendor.`);

        return reasons;
      },

      checkSharedVariantDeleteConstraints: (svId) => {
        const { categories } = get();
        const reasons: string[] = [];

        const inheritingCats = categories.filter((c) =>
          c.sharedVariantIds?.includes(svId),
        );
        if (inheritingCats.length > 0) {
          const names = inheritingCats.map((c) => `"${c.name}"`).join(', ');
          reasons.push(
            `${inheritingCats.length} product${inheritingCats.length !== 1 ? 's' : ''} inherit this variant: ${names}.`,
          );
        }

        return reasons;
      },

      checkJobWorkDeleteConstraints: (jobWorkId) => {
        const { dispatches, receipts, payments } = get();
        const reasons: string[] = [];

        const dispatchCount = dispatches.filter((d) => d.jobWorkId === jobWorkId).length;
        if (dispatchCount > 0)
          reasons.push(`${dispatchCount} dispatch challan${dispatchCount !== 1 ? 's' : ''} are linked to this job work.`);

        const receiptCount = receipts.filter((r) => r.jobWorkId === jobWorkId).length;
        if (receiptCount > 0)
          reasons.push(`${receiptCount} receipt record${receiptCount !== 1 ? 's' : ''} are linked to this job work.`);

        const paymentCount = payments.filter((p) => p.jobWorkId === jobWorkId).length;
        if (paymentCount > 0)
          reasons.push(`${paymentCount} payment record${paymentCount !== 1 ? 's' : ''} are linked to this job work.`);

        return reasons;
      },

      checkReferenceDeleteConstraints: (referenceId) => {
        const { references, jobWorks } = get();
        const reasons: string[] = [];

        const ref = references.find((r) => r.id === referenceId);
        if (!ref) return reasons;

        const linkedJobCount = jobWorks.filter(
          (j) => j.reference?.trim().toLowerCase() === ref.referenceNumber.trim().toLowerCase(),
        ).length;
        if (linkedJobCount > 0)
          reasons.push(`${linkedJobCount} job work${linkedJobCount !== 1 ? 's' : ''} use this reference number.`);

        return reasons;
      },
    }),
    {
      name: 'shreenathji-portal',
      partialize: (s) => ({
        currentUser: s.currentUser,
        users: s.users,
        settings: s.settings,
        availableJobNumbers: s.availableJobNumbers,
        paymentReceiptCounter: s.paymentReceiptCounter,
        // NOTE: all other data is persisted in IndexedDB and loaded via loadLocalData.
        // We keep only auth + settings in localStorage as a fast bootstrap.
      }),
    },
  ),
);
