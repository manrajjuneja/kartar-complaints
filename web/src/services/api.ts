import type {
  AdminDashboard,
  AppNotification,
  Attachment,
  CatalogItem,
  Complaint,
  ComplaintDetailResponse,
  ComplaintListResponse,
  CurrentUser,
  Department,
  JoinInvite,
  MyDashboard,
  Person,
  ProductAnalysisRow,
  PushStatus,
  ReportRow,
} from '../types';

const TOKEN_KEY = 'kartar_complaints_token';

export class ApiError extends Error {
  status: number;
  code: string;
  field?: string;

  constructor(status: number, code: string, message: string, field?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.field = field;
  }

  /** True when the session is gone and the app should return to the login screen. */
  get isAuthFailure() {
    return this.status === 401;
  }

  get needsPasswordChange() {
    return this.code === 'PASSWORD_CHANGE_REQUIRED';
  }
}

export function getToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setToken(token: string | null) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* private browsing with storage disabled */
  }
}

type Listener = () => void;
const authFailureListeners = new Set<Listener>();

/** Lets the auth provider react to any request discovering an expired session. */
export function onAuthFailure(listener: Listener) {
  authFailureListeners.add(listener);
  return () => {
    authFailureListeners.delete(listener);
  };
}

function buildQuery(params?: Record<string, unknown>): string {
  if (!params) return '';
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    if (Array.isArray(value)) {
      if (value.length) search.set(key, value.join(','));
    } else if (typeof value === 'boolean') {
      if (value) search.set(key, 'true');
    } else {
      search.set(key, String(value));
    }
  }
  const text = search.toString();
  return text ? `?${text}` : '';
}

interface RequestOptions {
  method?: string;
  body?: unknown;
  formData?: FormData;
  signal?: AbortSignal;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  let body: BodyInit | undefined;
  if (options.formData) {
    body = options.formData;
  } else if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(options.body);
  }

  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method: options.method || 'GET',
      headers,
      body,
      signal: options.signal,
    });
  } catch (error) {
    if ((error as Error).name === 'AbortError') throw error;
    throw new ApiError(
      0,
      'NETWORK',
      'Could not reach the server. Check your internet connection and try again.'
    );
  }

  if (response.status === 204) return undefined as T;

  const isJson = (response.headers.get('content-type') || '').includes('application/json');
  const payload = isJson ? await response.json().catch(() => null) : null;

  if (!response.ok) {
    const error = payload && payload.error ? payload.error : {};
    const devDetail =
      import.meta.env.DEV && error.details && typeof error.details.message === 'string'
        ? error.details.message
        : null;
    const apiError = new ApiError(
      response.status,
      error.code || 'UNKNOWN',
      devDetail || error.message || 'Something went wrong. Please try again.',
      error.details ? error.details.field : undefined
    );

    if (apiError.isAuthFailure) {
      setToken(null);
      authFailureListeners.forEach((listener) => listener());
    }
    throw apiError;
  }

  return payload as T;
}

export const api = {
  // --- Auth ---------------------------------------------------------------
  login: (username: string, password: string) =>
    request<{ token: string; user: CurrentUser }>('/auth/login', {
      method: 'POST',
      body: { username, password },
    }),

  joinPreview: (token: string) =>
    request<{ username: string; fullName: string; expiresAt: string }>(`/auth/join/${token}`),

  completeJoin: (body: { token?: string; username?: string; code?: string; password: string }) =>
    request<{ token: string; user: CurrentUser }>('/auth/join', { method: 'POST', body }),

  me: () => request<{ user: CurrentUser }>('/auth/me'),

  changePassword: (currentPassword: string, newPassword: string) =>
    request<{ token: string; user: CurrentUser }>('/auth/change-password', {
      method: 'POST',
      body: { currentPassword, newPassword },
    }),

  logout: (endpoint?: string) =>
    request<void>('/auth/logout', { method: 'POST', body: { endpoint } }),

  logoutEverywhere: () => request<void>('/auth/logout-everywhere', { method: 'POST' }),

  // --- Complaints ---------------------------------------------------------
  listComplaints: (params?: Record<string, unknown>, signal?: AbortSignal) =>
    request<ComplaintListResponse>(`/complaints${buildQuery(params)}`, { signal }),

  getComplaint: (id: number, signal?: AbortSignal) =>
    request<ComplaintDetailResponse>(`/complaints/${id}`, { signal }),

  createComplaint: (body: Record<string, unknown>) =>
    request<{ complaint: Complaint }>('/complaints', { method: 'POST', body }),

  updateComplaint: (id: number, body: Record<string, unknown>) =>
    request<{ complaint: Complaint }>(`/complaints/${id}`, { method: 'PATCH', body }),

  confirmMaterial: (id: number, notes?: string) =>
    request<{ complaint: Complaint }>(`/complaints/${id}/confirm-material`, {
      method: 'POST',
      body: { notes },
    }),

  recordObservations: (id: number, observations: string) =>
    request<{ complaint: Complaint }>(`/complaints/${id}/observations`, {
      method: 'POST',
      body: { observations },
    }),

  recordSolution: (id: number, solution: string, improvementNotes?: string) =>
    request<{ complaint: Complaint }>(`/complaints/${id}/solution`, {
      method: 'POST',
      body: { solution, improvementNotes },
    }),

  confirmBackOffice: (id: number, note?: string) =>
    request<{ complaint: Complaint }>(`/complaints/${id}/confirm-back-office`, {
      method: 'POST',
      body: { note },
    }),

  confirmRsh: (id: number, note?: string) =>
    request<{ complaint: Complaint }>(`/complaints/${id}/confirm-rsh`, {
      method: 'POST',
      body: { note },
    }),

  closeComplaint: (id: number, body: { notes?: string; costAmount?: number }) =>
    request<{ complaint: Complaint }>(`/complaints/${id}/close`, { method: 'POST', body }),

  setCost: (id: number, costAmount: number) =>
    request<{ complaint: Complaint }>(`/complaints/${id}/cost`, {
      method: 'POST',
      body: { costAmount },
    }),

  commentOnComplaint: (id: number, note: string) =>
    request<{ complaint: Complaint }>(`/complaints/${id}/comment`, { method: 'POST', body: { note } }),

  // --- Attachments --------------------------------------------------------
  uploadAttachment: (complaintId: number, file: File) => {
    const formData = new FormData();
    formData.append('file', file);
    return request<{ attachment: Attachment }>(`/attachments/complaint/${complaintId}`, {
      method: 'POST',
      formData,
    });
  },

  deleteAttachment: (id: number) => request<void>(`/attachments/${id}`, { method: 'DELETE' }),

  /** Attachments are behind auth, so they are fetched as a blob rather than linked directly. */
  fetchAttachmentUrl: async (id: number) => {
    const token = getToken();
    const response = await fetch(`/api/attachments/${id}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!response.ok) throw new ApiError(response.status, 'DOWNLOAD_FAILED', 'Could not open that file.');
    return URL.createObjectURL(await response.blob());
  },

  // --- People -------------------------------------------------------------
  listPeople: (params?: Record<string, unknown>) =>
    request<{ users: Person[] }>(`/users${buildQuery(params)}`),

  createPerson: (body: Record<string, unknown>) =>
    request<{ user: Person; invite: JoinInvite }>('/users', { method: 'POST', body }),

  updatePerson: (id: number, body: Record<string, unknown>) =>
    request<{ user: Person }>(`/users/${id}`, { method: 'PATCH', body }),

  resetPersonPassword: (id: number) =>
    request<{ invite: JoinInvite }>(`/users/${id}/reset-password`, { method: 'POST' }),

  setPersonStatus: (id: number, isActive: boolean) =>
    request<{ user: Person; openTaskCount: number }>(`/users/${id}/status`, {
      method: 'POST',
      body: { isActive },
    }),

  deletePerson: (id: number) => request<void>(`/users/${id}`, { method: 'DELETE' }),

  unlockPerson: (id: number) => request<void>(`/users/${id}/unlock`, { method: 'POST' }),

  // --- Departments --------------------------------------------------------
  listDepartments: () => request<{ departments: Department[] }>('/departments'),
  createDepartment: (name: string) =>
    request<{ department: Department }>('/departments', { method: 'POST', body: { name } }),
  updateDepartment: (id: number, name: string) =>
    request<{ department: Department }>(`/departments/${id}`, { method: 'PATCH', body: { name } }),
  deleteDepartment: (id: number) => request<void>(`/departments/${id}`, { method: 'DELETE' }),

  listCatalog: (
    kind: 'products' | 'sizes' | 'complaint-types' | 'dealers',
    includeInactive = false,
    productId?: number
  ) =>
    request<{ items: CatalogItem[] }>(
      `/catalogs/${kind}${buildQuery({ includeInactive, productId })}`
    ),
  createCatalogItem: (
    kind: 'products' | 'sizes' | 'complaint-types' | 'dealers',
    body: Record<string, unknown>
  ) => request<{ item: CatalogItem }>(`/catalogs/${kind}`, { method: 'POST', body }),
  updateCatalogItem: (
    kind: 'products' | 'sizes' | 'complaint-types' | 'dealers',
    id: number,
    body: Record<string, unknown>
  ) => request<{ item: CatalogItem }>(`/catalogs/${kind}/${id}`, { method: 'PATCH', body }),
  importBundledProductCatalog: () =>
    request<{ ok: boolean; summary: Record<string, number>; source: string }>(
      '/catalogs/products/import-bundled',
      { method: 'POST' }
    ),
  importProductCatalogExcel: (file: File) => {
    const form = new FormData();
    form.append('file', file);
    return request<{ ok: boolean; summary: Record<string, number>; source: string }>(
      '/catalogs/products/import-excel',
      { method: 'POST', formData: form }
    );
  },
  importBundledDealerCatalog: () =>
    request<{ ok: boolean; summary: Record<string, number>; source: string }>(
      '/catalogs/dealers/import-bundled',
      { method: 'POST' }
    ),
  importDealerCatalogExcel: (file: File) => {
    const form = new FormData();
    form.append('file', file);
    return request<{ ok: boolean; summary: Record<string, number>; source: string }>(
      '/catalogs/dealers/import-excel',
      { method: 'POST', formData: form }
    );
  },

  // --- Notifications ------------------------------------------------------
  listNotifications: (unreadOnly = false) =>
    request<{ notifications: AppNotification[]; unreadCount: number }>(
      `/notifications${buildQuery({ unreadOnly })}`
    ),
  unreadCount: (signal?: AbortSignal) =>
    request<{ unreadCount: number }>('/notifications/unread-count', { signal }),
  markNotificationRead: (id: number) =>
    request<void>(`/notifications/${id}/read`, { method: 'POST' }),
  markAllNotificationsRead: () => request<void>('/notifications/read-all', { method: 'POST' }),

  // --- Push ---------------------------------------------------------------
  pushPublicKey: () => request<{ publicKey: string | null; enabled: boolean }>('/push/public-key'),
  pushSubscribe: (subscription: PushSubscriptionJSON, platform: string) =>
    request<{ ok: boolean }>('/push/subscribe', {
      method: 'POST',
      body: { subscription, platform },
    }),
  pushUnsubscribe: (endpoint: string) =>
    request<void>('/push/unsubscribe', { method: 'POST', body: { endpoint } }),
  pushStatus: () => request<PushStatus>('/push/status'),
  pushTest: () =>
    request<{ sent: number; failed: number; removed: number }>('/push/test', { method: 'POST' }),

  // --- Dashboards and reports --------------------------------------------
  myDashboard: (signal?: AbortSignal) => request<MyDashboard>('/dashboard/me', { signal }),
  adminDashboard: (params?: Record<string, unknown>, signal?: AbortSignal) =>
    request<AdminDashboard>(`/dashboard/admin${buildQuery(params)}`, { signal }),
  reportComplaints: (params?: Record<string, unknown>) =>
    request<{ generatedAt: string; count: number; rows: ReportRow[] }>(
      `/reports/complaints${buildQuery(params)}`
    ),
  productAnalysis: (params?: Record<string, unknown>) =>
    request<{ generatedAt: string; rows: ProductAnalysisRow[] }>(
      `/reports/product-analysis${buildQuery(params)}`
    ),
};
