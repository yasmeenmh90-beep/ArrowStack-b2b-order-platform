export type Role = "ADMIN" | "STAFF" | "CUSTOMER";
export type OrderStatus = "PENDING" | "APPROVED" | "SHIPPED" | "DELIVERED" | "CANCELLED";
export type InvoiceStatus = "UNPAID" | "PAID" | "VOID" | "REFUND_DUE" | "REFUNDED";
export type ApprovalStatus = "PENDING" | "APPROVED" | "REJECTED";
export type StockStatus = "IN_STOCK" | "LOW_STOCK" | "OUT_OF_STOCK";

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
}

export interface User {
  id: number;
  email: string;
  full_name: string;
  role: Role;
  company_id: number | null;
  is_active: boolean;
  email_verified: boolean;
}

export interface Company {
  id: number;
  name: string;
  tax_id: string | null;
  billing_address: string | null;
  is_active: boolean;
  approval_status: ApprovalStatus;
  reviewed_at: string | null;
  rejection_reason: string | null;
  created_at: string;
  discount_percent: string;
  credit_limit: string | null;
}

export interface Product {
  id: number;
  sku: string;
  name: string;
  description: string | null;
  category: string | null;
  unit_price: string;
  vat_rate: string;
  stock_qty: number;
  low_stock_threshold: number;
  stock_status: StockStatus;
  is_active: boolean;
  your_price: string | null;
}

export interface CartItem {
  id: number;
  product_id: number;
  quantity: number;
  product: Product;
  list_price: string;
  discount_percent: string;
  unit_price: string;
  vat_rate: string;
  line_total: string;
  tax_amount: string;
}

export interface Credit {
  limit: string | null;
  used: string;
  available: string | null;
}

export interface Cart {
  items: CartItem[];
  subtotal: string;
  tax_amount: string;
  total: string;
  discount_percent: string;
  credit: Credit | null;
  warnings: string[];
}

export interface OrderItem {
  id: number;
  product_id: number;
  sku: string;
  product_name: string;
  list_price: string;
  discount_percent: string;
  unit_price: string;
  quantity: number;
  line_total: string;
  vat_rate: string;
  tax_amount: string;
}

export interface OrderSummary {
  id: number;
  order_number: string;
  company_id: number;
  company_name: string;
  status: OrderStatus;
  total: string;
  created_at: string;
}

export interface Order extends OrderSummary {
  placed_by_id: number;
  placed_by_email: string;
  subtotal: string;
  tax_amount: string;
  notes: string | null;
  cancel_reason: string | null;
  updated_at: string;
  items: OrderItem[];
  invoice_id: number | null;
  allowed_transitions: OrderStatus[];
}

export interface Invoice {
  id: number;
  invoice_number: string;
  order_id: number;
  order_number: string;
  company_id: number;
  company_name: string;
  amount: string;
  status: InvoiceStatus;
  issued_on: string;
  due_on: string;
  paid_at: string | null;
  is_overdue: boolean;
}

export interface AuditLog {
  id: number;
  actor_id: number | null;
  actor_email: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  details: Record<string, unknown> | null;
  created_at: string;
}

export interface DashboardStats {
  orders_by_status: Record<OrderStatus, number>;
  low_stock_products: number;
  out_of_stock_products: number;
  unpaid_invoice_total: string;
  overdue_invoices: number;
  pending_applications: number;
  daily: { day: string; orders: number; revenue: string }[];
}

export interface InvoiceSummary {
  total: number;
  unpaid: number;
  paid: number;
  void: number;
  refund_due: number;
  refunded: number;
  overdue: number;
  outstanding_amount: string;
}
