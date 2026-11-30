export type Foundation = {
  customers: number;
  subscriptions: number;
  revenue: string;
  complaints: number;
  technicians: number;
};
export type Customer = {
  id: string;
  name: string;
  accountNumber: string;
  connectionId: string | null;
  status: string;
  phone: string;
  email: string | null;
  serviceAddress: string | null;
  installationDate: string | null;
};
export type Package = {
  id: string;
  name: string;
  speedMbps: number;
  price: string;
  billingPeriod: string;
  /** MikroTik PPP profile that enforces the speed. */
  routerProfile?: string | null;
  status: string;
};
export type Subscription = {
  id: string;
  customer: { name: string };
  package: { name: string; price: string };
  status: string;
  startsAt: string;
  endsAt: string | null;
  pppoeUsername?: string | null;
  /** Last state the router confirmed; null until the first sync. */
  routerEnabled?: boolean | null;
};
export type Payment = {
  id: string;
  invoiceId?: string;
  invoiceNumber: string;
  customer: { name: string };
  amount: string;
  paymentMethod: string;
  status: string;
  processedAt: string | null;
  needsRefund?: boolean;
};
export type Complaint = {
  id: string;
  ticketNumber: number;
  customer: { name: string };
  title: string | null;
  category: string;
  technician: { name: string } | null;
  status: string;
};
export type ComplaintDetail = Complaint & {
  description: string;
  assignments: {
    status: string;
    technician: { id: string; name: string } | null;
  }[];
  workOrders: { id: string; number: string; status: string }[];
};
export type Audit = {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  actor: { name: string } | null;
  createdAt: string;
};
export type CustomerSubscription = {
  id: string;
  packageId?: string;
  status: string;
  package: { name: string };
  startsAt: string;
  endsAt: string | null;
};
export type Invoice = {
  id: string;
  invoiceNumber: string;
  subscriptionId: string;
  amount: string;
  status: string;
  dueDate: string;
};
export type User = {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  role: string;
  status: string;
  createdAt: string;
};
export type Technician = {
  id: string;
  name: string;
  employeeNumber: string;
  phone?: string;
  serviceAreaId?: string | null;
  serviceArea?: { city: string; name: string } | null;
  workOrderCount?: number;
  status: string;
};
export type ServiceArea = {
  id: string;
  city: string;
  name: string;
  active: boolean;
  technicianCount: number;
};
export type WorkOrder = {
  id: string;
  number: string;
  status: string;
  assignedAt: string;
  completedAt: string | null;
  customer: { name: string };
  technician: { name: string };
};
export type BillingRun = {
  skipped: boolean;
  overdue: number;
  generated: number;
  suspended: number;
  restored: number;
  provisioningFailures: number;
};
