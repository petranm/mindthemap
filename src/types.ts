export type UserRole = 'admin' | 'editor' | 'viewer';

export interface UserProfile {
  id: string;
  email: string;
  username: string;
  role: UserRole;
  active: boolean;
  createdAt: string;
  lastLoginAt: string | null;
}

export type MindMapLayout = 'radial' | 'tree' | 'timeline' | 'free';
export type NodeShape = 'rounded' | 'pill' | 'rectangle' | 'diamond';

export interface NodeLink {
  id: string;
  title: string;
  url: string;
}

export interface NodeAttachment {
  id: string;
  type: 'image' | 'pdf';
  name: string;
  mimeType: string;
  size: number;
  dataUrl: string;
  addedAt: string;
}

export interface MindNode {
  id: string;
  parentId: string | null;
  text: string;
  notes: string;
  x: number;
  y: number;
  color: string;
  shape: NodeShape;
  collapsed?: boolean;
  links: NodeLink[];
  attachments: NodeAttachment[];
  createdAt: string;
  updatedAt: string;
}

export interface CrossLink {
  id: string;
  fromId: string;
  toId: string;
  label: string;
}

export interface MindMapProject {
  id: string;
  title: string;
  description: string;
  layout: MindMapLayout;
  nodes: MindNode[];
  crossLinks: CrossLink[];
  ownerId: string;
  ownerName: string;
  sharedWithWorkspace: boolean;
  version: number;
  createdAt: string;
  updatedAt: string;
  lastBackupAt: string | null;
}

export interface LocalBackupEntry {
  id: string;
  projectId: string | null;
  projectTitle: string;
  kind: 'auto' | 'manual' | 'pre-restore';
  createdAt: string;
  sizeBytes: number;
  nodeCount: number;
  payload: MindMapProject | MindMapProject[];
}

export interface BackupSettings {
  autoBackupEnabled: boolean;
  intervalMinutes: number;
  maxSnapshots: number;
  lastRunAt: string | null;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  userId: string;
  userEmail: string;
  username: string;
  projectId: string;
  projectTitle: string;
  action: string;
  details: string;
  deviceInfo: string;
}

export interface ProjectRegistrySummary {
  id: string;
  title: string;
  ownerId: string;
  ownerName: string;
  ownerEmail: string;
  nodeCount: number;
  version: number;
  sharedWithWorkspace: boolean;
  updatedAt: string;
  lastAction: string;
}
