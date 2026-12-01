export type PaymentMethod = 'jazzcash' | 'easypaisa' | 'bank';

export type PaymentState = 'unpaid' | 'review' | 'paid' | 'refund_due';

export type OrderStatus = 'new' | 'making' | 'shipped' | 'delivered' | 'cancelled';

export interface Product {
  id: number;
  name: string;
  description: string;
  category: string;
  image: string;
  price_cents: number;
  stock: number;
  active: number;
}

export interface ShopSettings {
  usd_pkr: string;
  delivery_usd: string;
  jazzcash_number: string;
  easypaisa_number: string;
  wallet_title: string;
  bank_details: string;
  demo_mode: string;
}

export interface StorefrontState {
  products: Product[];
  settings: {
    usd_pkr: string;
    delivery_cents: number;
    available_methods: PaymentMethod[];
    jazzcash_gateway: boolean;
    demo_mode: boolean;
  };
}

export interface OrderItem {
  order_id: number;
  product_id: number;
  name: string;
  qty: number;
  price_cents: number;
}

export interface OrderPublic {
  order_no: string;
  created: string;
  name: string;
  method: PaymentMethod;
  total_cents: number;
  rate: string;
  total_pkr: number;
  payment: PaymentState;
  status: OrderStatus;
  reference: string | null;
  items: OrderItem[];
  payment_instructions: {
    gateway_enabled: boolean;
    jazzcash_number?: string;
    easypaisa_number?: string;
    wallet_title?: string;
    bank_details?: string;
  };
}

export interface AdminOrder {
  id: number;
  order_no: string;
  token: string;
  created: string;
  name: string;
  phone: string;
  email: string;
  address: string;
  method: PaymentMethod;
  total_cents: number;
  rate: string;
  total_pkr: number;
  payment: PaymentState;
  status: OrderStatus;
  reference: string | null;
  items: OrderItem[];
}

export interface Inquiry {
  id: number;
  created: string;
  name: string;
  contact: string;
  message: string;
}

export interface CartItem {
  productId: number;
  qty: number;
}
