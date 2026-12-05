import type { AuditLogEntry, MindMapProject, ProjectRegistrySummary, UserProfile, UserRole } from '../types';

let authToken: string | null = null;

export function setAuthToken(token: string | null): void {
  authToken = token;
}

export function getAuthToken(): string | null {
  return authToken;
}

export function detectDeviceLabel(): string {
  if (typeof navigator === 'undefined') return 'Webbrowser';
  const ua = navigator.userAgent || '';
  const isTouchMac = navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
  if (/iPad/i.test(ua) || isTouchMac) {
    return 'iPad Pro (Touch/Pencil)';
  }
  if (/Windows NT 10\.0/i.test(ua)) {
    return 'Windows 11 Desktop';
  }
  if (/Macintosh/i.test(ua)) {
    return 'macOS Desktop';
  }
  return 'Webbrowser';
}

async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (authToken) {
    headers.set('Authorization', `Bearer ${authToken}`);
  }

  const res = await fetch(path, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 404 && !data?.error) {
      throw new Error(
        'Aanmeldserver niet bereikbaar (404). Open de actieve applicatie-URL of herstart de server.'
      );
    }
    throw new Error(data?.error || `Fout bij verzoek (${res.status})`);
  }
  return data as T;
}

export async function loginWithEmail(email: string, password: string): Promise<{ token: string; user: UserProfile }> {
  const data = await apiRequest<{ token: string; user: UserProfile }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password, deviceInfo: detectDeviceLabel() }),
  });
  setAuthToken(data.token);
  return data;
}

export async function logoutSession(): Promise<void> {
  try {
    if (authToken) {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    }
  } finally {
    setAuthToken(null);
  }
}

export async function changePassword(currentPassword: string, newPassword: string): Promise<void> {
  await apiRequest('/api/auth/change-password', {
    method: 'POST',
    body: JSON.stringify({ currentPassword, newPassword, deviceInfo: detectDeviceLabel() }),
  });
}

export async function fetchAdminUsers(): Promise<UserProfile[]> {
  const data = await apiRequest<{ users: UserProfile[] }>('/api/admin/users');
  return data.users;
}

export async function createAdminUser(payload: {
  email: string;
  username: string;
  password: string;
  role: UserRole;
}): Promise<UserProfile> {
  const data = await apiRequest<{ user: UserProfile }>('/api/admin/users', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return data.user;
}

export async function updateAdminUser(
  userId: string,
  payload: Partial<{ role: UserRole; active: boolean; username: string; password: string }>
): Promise<UserProfile> {
  const data = await apiRequest<{ user: UserProfile }>(`/api/admin/users/${encodeURIComponent(userId)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
  return data.user;
}

export async function deleteAdminUser(userId: string): Promise<void> {
  await apiRequest(`/api/admin/users/${encodeURIComponent(userId)}`, {
    method: 'DELETE',
  });
}

export async function fetchAdminAuditLogs(filters?: {
  projectId?: string;
  userId?: string;
  q?: string;
}): Promise<AuditLogEntry[]> {
  const params = new URLSearchParams();
  if (filters?.projectId) params.set('projectId', filters.projectId);
  if (filters?.userId) params.set('userId', filters.userId);
  if (filters?.q) params.set('q', filters.q);
  const qs = params.toString();
  const data = await apiRequest<{ logs: AuditLogEntry[] }>(`/api/admin/audit-logs${qs ? `?${qs}` : ''}`);
  return data.logs;
}

export async function fetchAdminProjects(): Promise<ProjectRegistrySummary[]> {
  const data = await apiRequest<{ projects: ProjectRegistrySummary[] }>('/api/admin/projects');
  return data.projects;
}

export async function fetchSharedProjects(): Promise<ProjectRegistrySummary[]> {
  const data = await apiRequest<{ projects: ProjectRegistrySummary[] }>('/api/projects/shared');
  return data.projects;
}

export async function fetchSharedProjectSnapshot(id: string): Promise<MindMapProject> {
  const data = await apiRequest<{ project: MindMapProject }>(`/api/projects/shared/${encodeURIComponent(id)}`);
  return data.project;
}

export async function syncProjectToRegistry(
  project: MindMapProject,
  action: string,
  details?: string
): Promise<void> {
  if (!authToken) return;
  await apiRequest('/api/projects/sync', {
    method: 'POST',
    body: JSON.stringify({
      id: project.id,
      title: project.title,
      nodeCount: project.nodes.length,
      version: project.version,
      sharedWithWorkspace: project.sharedWithWorkspace,
      action,
      details,
      deviceInfo: detectDeviceLabel(),
      snapshot: project.sharedWithWorkspace ? project : undefined,
    }),
  });
}

export async function recordAuditEvent(
  projectId: string,
  projectTitle: string,
  action: string,
  details: string
): Promise<void> {
  if (!authToken) return;
  await apiRequest('/api/projects/audit', {
    method: 'POST',
    body: JSON.stringify({
      projectId,
      projectTitle,
      action,
      details,
      deviceInfo: detectDeviceLabel(),
    }),
  });
}
