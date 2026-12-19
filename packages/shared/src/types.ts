export type DietaryType = 'VEG' | 'NON_VEG' | 'VEGAN';

export type OrderStatus =
  | 'NEW'
  | 'ACCEPTED'
  | 'PREPARING'
  | 'READY_FOR_PICKUP'
  | 'COMPLETED'
  | 'REJECTED';

export type PaymentMethod = 'UPI' | 'CARD' | 'WALLET';

export type PaymentStatus = 'PENDING' | 'PAID' | 'FAILED' | 'REFUNDED';

export interface Mall {
  id: string;
  name: string;
  city: string;
  pincode: string;
  address: string;
  floorSummary: string;
  openHours: string;
  currency: string;
  latitude?: number | null;
  longitude?: number | null;
  distanceKm?: number;
}

export interface Outlet {
  id: string;
  mallId: string;
  name: string;
  address: string;
  slug: string;
  stallCode: string;
  tagline: string;
  cuisines: string[];
  cuisineSubcategories?: Record<string, string[]>;
  rating: number;
  reviewCount: number;
  avgPrepMins: number;
  isOpen: boolean;
  bannerColor: string;
  emoji: string;
}

export interface VendorApplicationRequest {
  outletName: string;
  outletAddress: string;
  pincode: string;
  city: string;
  mallId?: string;
  newFoodCourtName?: string;
  newFoodCourtAddress?: string;
  newFoodCourtLatitude?: number;
  newFoodCourtLongitude?: number;
  cuisines: string[];
  cuisineSubcategories?: Record<string, string[]>;
  contactName: string;
  email: string;
  phone: string;
  loginId: string;
  password: string;
}

export interface VendorApplication {
  id: string;
  outletName: string;
  outletAddress: string;
  pincode: string;
  city: string;
  mallId: string | null;
  foodCourtName: string | null;
  newFoodCourtName: string | null;
  newFoodCourtAddress: string | null;
  newFoodCourtLatitude?: number | null;
  newFoodCourtLongitude?: number | null;
  cuisines: string[];
  cuisineSubcategories?: Record<string, string[]>;
  contactName: string;
  email: string;
  phone: string;
  loginId: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  createdAt: string;
}

export interface VendorProfile {
  outlet: Outlet;
  mall: Mall;
  loginId: string;
  menuItems: MenuItem[];
}

export interface CreateMenuItemRequest {
  name: string;
  description: string;
  category: string;
  cuisine: string;
  dietaryType: DietaryType;
  priceCents: number;
  prepMins: number;
  imageUrl?: string;
  ingredients?: string[];
  allergens?: string[];
}

export interface CustomerIdentity {
  id: string;
  email: string | null;
  phone: string | null;
  displayName: string;
}

export interface VendorReport {
  from: string;
  to: string;
  orderCount: number;
  completedCount: number;
  rejectedCount: number;
  salesCents: number;
  itemsSold: number;
}

export interface AdminOverview {
  customers: Array<{ id: string; email: string | null; phone: string | null; createdAt: string }>;
  outlets: Array<{ id: string; name: string; stallCode: string; mallName: string; isOpen: boolean; approved: boolean }>;
  foodCourts: Mall[];
  pendingApplications: number;
}

export interface MenuItem {
  id: string;
  outletId: string;
  name: string;
  description: string;
  category: string;
  cuisine: string;
  dietaryType: DietaryType;
  priceCents: number;
  prepMins: number;
  isBestseller: boolean;
  isAvailable: boolean;
  imageUrl?: string;
  ingredients?: string[];
  allergens?: string[];
}

export interface ExploreFilters {
  mallId: string;
  search?: string;
  cuisines: string[];
  outletIds: string[];
  dietary: DietaryType[];
  maxPrepMins?: number;
  maxPriceCents?: number;
  openOnly?: boolean;
}

export interface ExploreResponse {
  mall: Mall;
  outlets: Outlet[];
  items: Array<MenuItem & { outletName: string; stallCode: string; outletOpen: boolean }>;
  availableCuisines: string[];
}

export interface CartItem {
  menuItem: MenuItem;
  outlet: Pick<Outlet, 'id' | 'mallId' | 'name' | 'stallCode' | 'avgPrepMins' | 'emoji'>;
  quantity: number;
  notes?: string;
}

export interface OutletCartGroup {
  outletId: string;
  outletName: string;
  stallCode: string;
  emoji: string;
  estimatedPrepMins: number;
  items: CartItem[];
  subtotalCents: number;
}

export interface CartSummary {
  groups: OutletCartGroup[];
  itemCount: number;
  outletCount: number;
  subtotalCents: number;
  taxCents: number;
  platformFeeCents: number;
  totalCents: number;
}

export interface OrderItemRecord {
  id: string;
  outletOrderId: string;
  menuItemId: string;
  itemName: string;
  quantity: number;
  unitPriceCents: number;
  notes?: string;
}

export interface OutletOrderRecord {
  id: string;
  parentOrderId: string;
  outletId: string;
  outletName: string;
  stallCode: string;
  pickupToken: string;
  status: OrderStatus;
  subtotalCents: number;
  estimatedPrepMins: number;
  customerName: string;
  customerPhone: string;
  createdAt: string;
  updatedAt: string;
  items: OrderItemRecord[];
}

export interface PaymentRecord {
  id: string;
  parentOrderId: string;
  provider: string;
  method: PaymentMethod;
  status: PaymentStatus;
  amountCents: number;
  providerRef: string;
  createdAt: string;
}

export interface ParentOrder {
  id: string;
  mallId: string;
  mallName: string;
  customerName: string;
  customerPhone: string;
  subtotalCents: number;
  taxCents: number;
  platformFeeCents: number;
  totalCents: number;
  paymentStatus: PaymentStatus;
  createdAt: string;
  payment: PaymentRecord | null;
  outletOrders: OutletOrderRecord[];
}

export interface CheckoutRequest {
  mallId: string;
  customerName?: string;
  customerPhone?: string;
  customerEmail?: string;
  paymentMethod: PaymentMethod;
  items: Array<{
    menuItemId: string;
    quantity: number;
    notes?: string;
  }>;
}

export interface CheckoutResponse {
  order: ParentOrder;
  paymentIntent: {
    paymentId: string;
    provider: string;
    amountCents: number;
    currency: string;
    method: PaymentMethod;
  };
}

export interface ConfirmPaymentRequest {
  paymentId: string;
  outcome: 'SUCCESS' | 'FAILED';
  method?: PaymentMethod;
}

export type OrderStreamEvent =
  | { type: 'connected'; timestamp: string }
  | { type: 'order.created'; outletOrder: OutletOrderRecord }
  | { type: 'order.updated'; outletOrder: OutletOrderRecord };
