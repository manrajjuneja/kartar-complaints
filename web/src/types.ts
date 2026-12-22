export type Role = 'SUPER_ADMIN' | 'MANAGEMENT' | 'QC' | 'BACK_OFFICE' | 'RSH' | 'SM';

export type ComplaintStatus =
  | 'AWAITING_MATERIAL'
  | 'MATERIAL_RECEIVED'
  | 'AWAITING_OBSERVATIONS'
  | 'OBSERVATIONS'
  | 'SOLUTION'
  | 'AWAITING_BO_RSH_CONFIRM'
  | 'AWAITING_CLOSURE'
  | 'CLOSED';

export interface CurrentUser {
  id: number;
  username: string;
  fullName: string;
  role: Role;
  phone: string | null;
  designation: string | null;
  departmentId: number | null;
  departmentName: string | null;
  reportsToUserId: number | null;
  reportsToName: string | null;
  mustChangePassword: boolean;
  isAdmin: boolean;
  isSuperAdmin: boolean;
  isManagement: boolean;
  isQc: boolean;
  isBackOffice: boolean;
  isRsh: boolean;
  isSm: boolean;
  canCreateComplaints: boolean;
}

export interface Person {
  id: number;
  username: string;
  fullName: string;
  role: Role;
  designation: string | null;
  departmentId: number | null;
  departmentName: string | null;
  reportsToUserId?: number | null;
  reportsToName?: string | null;
  isActive: boolean;
  phone?: string | null;
  lastLoginAt?: string | null;
  mustChangePassword?: boolean;
  joinedAt?: string | null;
  createdAt?: string | null;
  deviceCount?: number;
  pushEnabled?: boolean;
  openTaskCount?: number;
}

export interface JoinInvite {
  joinUrl: string;
  code: string;
  expiresAt: string;
}

export interface ComplaintActions {
  confirmMaterial: boolean;
  recordObservations: boolean;
  recordSolution: boolean;
  confirmAsBackOffice: boolean;
  confirmAsRsh: boolean;
  close: boolean;
  setCost: boolean;
  comment: boolean;
  attach: boolean;
  edit: boolean;
}

export interface NamedRef {
  id: number;
  fullName: string | null;
}

export interface CatalogRef {
  id: number;
  code?: string;
  name?: string;
  label?: string;
}

export interface ComplaintProductLine {
  id: number | null;
  product: CatalogRef;
  size: CatalogRef;
  complaintType: CatalogRef;
  quantity: number;
}

export interface Complaint {
  id: number;
  referenceNumber: string | null;
  title: string;
  status: ComplaintStatus;
  sendingMaterial: boolean;
  dealerName: string;
  customerName: string | null;
  customerPhone: string | null;
  originalInvoiceNumber: string | null;
  city: string | null;
  product: CatalogRef;
  size: CatalogRef;
  complaintType: CatalogRef;
  /** All products on this complaint (first matches product/size/complaintType). */
  products: ComplaintProductLine[];
  lineCount: number;
  details: string;
  suggestedResolution: string | null;
  createdBy: { id: number; fullName: string; username?: string; departmentName?: string | null };
  materialNotes: string | null;
  materialReceivedAt: string | null;
  materialReceivedBy: NamedRef | null;
  observations: string | null;
  observationsAt: string | null;
  observationsBy: NamedRef | null;
  solution: string | null;
  improvementNotes: string | null;
  solutionAt: string | null;
  solutionBy: NamedRef | null;
  boConfirmedAt: string | null;
  boConfirmedBy: NamedRef | null;
  rshConfirmedAt: string | null;
  rshConfirmedBy: NamedRef | null;
  costAmount: number | null;
  costUpdatedAt: string | null;
  costUpdatedBy: NamedRef | null;
  closedAt: string | null;
  closedBy: NamedRef | null;
  closureNotes: string | null;
  isOpen: boolean;
  daysOpen: number;
  attachmentCount: number;
  commentCount: number;
  createdAt: string;
  updatedAt: string;
  actions?: ComplaintActions;
}

export type ComplaintEventType =
  | 'CREATED'
  | 'EDITED'
  | 'MATERIAL_RECEIVED'
  | 'OBSERVATIONS_RECORDED'
  | 'SOLUTION_RECORDED'
  | 'BO_CONFIRMED'
  | 'RSH_CONFIRMED'
  | 'CLOSED'
  | 'COMMENTED'
  | 'COST_UPDATED'
  | 'ATTACHMENT_ADDED'
  | 'ATTACHMENT_REMOVED';

export interface ComplaintEvent {
  id: number;
  event: ComplaintEventType;
  note: string | null;
  fromStatus: ComplaintStatus | null;
  toStatus: ComplaintStatus | null;
  meta: Record<string, unknown> | null;
  actor: { id: number; fullName: string } | null;
  createdAt: string;
}

export interface Attachment {
  id: number;
  complaintId: number;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  uploadedBy: { id: number; fullName: string | null } | null;
  url: string;
  createdAt: string;
}

export interface AppNotification {
  id: number;
  complaintId: number | null;
  type: string;
  title: string;
  body: string;
  url: string;
  readAt: string | null;
  createdAt: string;
}

export interface Department {
  id: number;
  name: string;
  memberCount?: number;
}

export interface CatalogItem {
  id: number;
  code?: string;
  name?: string;
  label?: string;
  /** Present on dealers. */
  state?: string;
  station?: string;
  rsh?: string;
  smName?: string;
  sortOrder: number;
  isActive: boolean;
  /** Present on products: size catalog ids linked for this product. */
  sizeIds?: number[];
}

export interface ComplaintListResponse {
  complaints: Complaint[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface ComplaintDetailResponse {
  complaint: Complaint;
  events: ComplaintEvent[];
  attachments: Attachment[];
}

export interface MyDashboard {
  summary: {
    needsMe: number;
    openTotal: number;
    awaitingMaterial: number;
    awaitingQc: number;
    awaitingConfirm: number;
    awaitingClosure: number;
    closed: number;
    missingCost: number;
  };
  actionItems: Complaint[];
  myOpen: Complaint[];
  missingCost: Complaint[];
}

export interface AdminDashboard {
  range: { from: string | null; to: string | null };
  summary: {
    total: number;
    open: number;
    awaitingMaterial: number;
    awaitingObservations: number;
    awaitingSolution: number;
    awaitingConfirm: number;
    awaitingClosure: number;
    closed: number;
    missingCost: number;
    costTotal: number;
    closedPercent: number | null;
  };
  byProduct: { productId: number; code: string; name: string; total: number; closed: number; costTotal: number }[];
  byType: { complaintTypeId: number; name: string; total: number; closed: number; costTotal: number }[];
  bySize: { sizeId: number; label: string; total: number; costTotal: number }[];
  trend: { date: string; created: number; closed: number }[];
  rshWise: {
    userId: number;
    fullName: string;
    role: Role;
    departmentName: string | null;
    createdTotal: number;
    open: number;
    closed: number;
    costTotal: number;
  }[];
}

export interface ReportRow {
  id: number;
  referenceNumber: string | null;
  title: string;
  status: ComplaintStatus;
  statusLabel: string;
  dealerName: string;
  customerName: string;
  city: string;
  productCode: string;
  productName: string;
  size: string;
  complaintType: string;
  createdBy: string;
  sendingMaterial: boolean;
  costAmount: number | null;
  daysOpen: number;
  createdAt: string;
  closedAt: string | null;
  closedBy: string;
}

export interface ProductAnalysisRow {
  productId: number;
  productCode: string;
  productName: string;
  size: string;
  complaintType: string;
  total: number;
  closed: number;
  costTotal: number;
  avgDaysOpen: number | null;
}

export interface PushStatus {
  serverConfigured: boolean;
  deviceCount: number;
  devices: { id: number; platform: string | null; userAgent: string | null; registeredAt: string }[];
  whatsappFallback: boolean;
}
