import type {
  Booking,
  ClassWithCounts,
  ErrorCode,
  Exercise,
  GroupClass,
  Membership,
  Payment,
  PlanExercise,
  Role,
  TrainingPlan,
  User,
  WorkoutLog,
} from '../types';

const baseUrl = (import.meta.env.VITE_API_URL || 'http://localhost:4000').replace(/\/+$/, '');
const tokenKey = 'gymbridge.token';
const tokenChanged = 'gymbridge:token-changed';

export class ApiError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly details?: object,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export function getToken(): string | null {
  return localStorage.getItem(tokenKey);
}

export function setToken(token: string | null): void {
  if (token === getToken()) return;
  if (token === null) localStorage.removeItem(tokenKey);
  else localStorage.setItem(tokenKey, token);
  window.dispatchEvent(new Event(tokenChanged));
}

export function subscribeToToken(listener: () => void): () => void {
  const onStorage = (event: StorageEvent) => {
    if (event.key === tokenKey || event.key === null) listener();
  };
  window.addEventListener(tokenChanged, listener);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(tokenChanged, listener);
    window.removeEventListener('storage', onStorage);
  };
}

const errorCodes: readonly ErrorCode[] = [
  'VALIDATION', 'UNAUTHENTICATED', 'FORBIDDEN', 'NOT_FOUND', 'CONFLICT', 'NOT_ELIGIBLE', 'INTERNAL',
];

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseError(payload: unknown, status: number): ApiError {
  if (isObject(payload) && isObject(payload.error)) {
    const { code, message, details } = payload.error;
    const knownCode = errorCodes.find((errorCode) => errorCode === code);
    if (knownCode && typeof message === 'string') {
      return new ApiError(knownCode, message, isObject(details) ? details : undefined);
    }
  }
  if (status === 401) return new ApiError('UNAUTHENTICATED', 'Please sign in again.');
  return new ApiError('INTERNAL', 'The server returned an unexpected response.');
}

async function request<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
    body?: object;
    public?: boolean;
    signal?: AbortSignal;
  } = {},
): Promise<T> {
  const token = options.public ? null : getToken();
  const headers = new Headers({ Accept: 'application/json' });
  if (token) headers.set('Authorization', `Bearer ${token}`);
  if (options.body) headers.set('Content-Type', 'application/json');

  const response = await fetch(`${baseUrl}${path}`, {
    method: options.method ?? 'GET',
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined,
    signal: options.signal,
  });

  // A response from an earlier session must not clear a newer token.
  if (response.status === 401 && token && token === getToken()) setToken(null);

  const payload: unknown = await response.json().catch(() => undefined);
  if (!response.ok) throw parseError(payload, response.status);
  if (!isObject(payload)) {
    throw new ApiError('INTERNAL', 'The server returned an unexpected response.');
  }
  return payload as T;
}

function withQuery(path: string, query: Record<string, string | undefined>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined) params.set(key, value);
  }
  const search = params.toString();
  return search ? `${path}?${search}` : path;
}

export const api = {
  health: () => request<{ ok: true }>('/health', { public: true }),
  auth: {
    login: (body: { email: string; password: string }) =>
      request<{ token: string; user: User }>('/auth/login', { method: 'POST', body, public: true }),
    register: (body: { name: string; email: string; password: string; invitation: string }) =>
      request<{ user: User }>('/auth/register', { method: 'POST', body, public: true }),
    me: (signal?: AbortSignal) => request<{ user: User }>('/auth/me', { signal }),
  },
  users: {
    list: (role?: Role) => request<{ users: User[] }>(withQuery('/users', { role })),
    create: (body: Pick<User, 'name' | 'email'> & { password: string; role: 'TRAINER' | 'MEMBER' }) =>
      request<{ user: User }>('/users', { method: 'POST', body }),
    inviteMember: (email: string) =>
      request<{ invitation: string }>('/users/invitations', { method: 'POST', body: { email } }),
    assignTrainer: (id: string, trainerId: string | null) =>
      request<{ user: User }>(`/users/${encodeURIComponent(id)}/trainer`, {
        method: 'PATCH', body: { trainerId },
      }),
    trainerMembers: () => request<{ users: User[] }>('/trainer/members'),
  },
  memberships: {
    list: () => request<{ memberships: Membership[] }>('/memberships'),
    create: (body: Pick<Membership, 'memberId' | 'package' | 'startDate' | 'endDate'>) =>
      request<{ membership: Membership }>('/memberships', { method: 'POST', body }),
    update: (id: string, body: Partial<Pick<Membership, 'package' | 'startDate' | 'endDate' | 'status'>>) =>
      request<{ membership: Membership }>(`/memberships/${encodeURIComponent(id)}`, { method: 'PATCH', body }),
    listPayments: (id: string) =>
      request<{ payments: Payment[] }>(`/memberships/${encodeURIComponent(id)}/payments`),
    createPayment: (id: string, body: Pick<Payment, 'amount' | 'method'> & { paidAt?: string }) =>
      request<{ payment: Payment }>(`/memberships/${encodeURIComponent(id)}/payments`, { method: 'POST', body }),
  },
  classes: {
    list: () => request<{ classes: ClassWithCounts[] }>('/classes'),
    create: (body: Pick<GroupClass, 'trainerId' | 'name' | 'startTime' | 'capacity'>) =>
      request<{ class: GroupClass }>('/classes', { method: 'POST', body }),
    update: (id: string, body: Partial<Pick<GroupClass, 'name' | 'startTime' | 'capacity' | 'status'>>) =>
      request<{ class: GroupClass }>(`/classes/${encodeURIComponent(id)}`, { method: 'PATCH', body }),
    roster: (id: string) =>
      request<{ bookings: (Booking & { memberName: string })[] }>(`/classes/${encodeURIComponent(id)}/roster`),
  },
  bookings: {
    create: (classId: string) =>
      request<{ booking: Booking }>(`/classes/${encodeURIComponent(classId)}/book`, { method: 'POST' }),
    cancel: (id: string) =>
      request<{ booking: Booking; promoted: Booking | null }>(`/bookings/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    mine: () => request<{ bookings: (Booking & { className: string; startTime: string })[] }>('/bookings/mine'),
  },
  exercises: {
    list: () => request<{ exercises: Exercise[] }>('/exercises'),
    create: (name: string) => request<{ exercise: Exercise }>('/exercises', { method: 'POST', body: { name } }),
  },
  plans: {
    list: (memberId: string) => request<{ plans: TrainingPlan[] }>(`/members/${encodeURIComponent(memberId)}/plans`),
    create: (memberId: string, body: Pick<TrainingPlan, 'startDate'> & { exercises: Omit<PlanExercise, 'exerciseName'>[] }) =>
      request<{ plan: TrainingPlan }>(`/members/${encodeURIComponent(memberId)}/plans`, { method: 'POST', body }),
  },
  logs: {
    list: (memberId: string, query: { from?: string; to?: string } = {}) =>
      request<{ logs: WorkoutLog[] }>(withQuery(`/members/${encodeURIComponent(memberId)}/logs`, query)),
    create: (body: Pick<WorkoutLog, 'exerciseId' | 'setNumber' | 'repetitions' | 'load'> & { recordedAt?: string }) =>
      request<{ log: WorkoutLog }>('/logs', { method: 'POST', body }),
  },
};
