import type { BackupSettings, LocalBackupEntry, MindMapProject, UserProfile } from '../types';

const DB_NAME = 'denkveld_local_db';
const DB_VERSION = 1;
const STORE_PROJECTS = 'projects';
const STORE_BACKUPS = 'backups';
const STORE_SETTINGS = 'settings';

const DEFAULT_SETTINGS: BackupSettings = {
  autoBackupEnabled: true,
  intervalMinutes: 5,
  maxSnapshots: 20,
  lastRunAt: null,
};

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
        db.createObjectStore(STORE_PROJECTS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_BACKUPS)) {
        db.createObjectStore(STORE_BACKUPS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_SETTINGS)) {
        db.createObjectStore(STORE_SETTINGS, { keyPath: 'key' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function loadLocalProjects(): Promise<MindMapProject[]> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECTS, 'readonly');
    const req = tx.objectStore(STORE_PROJECTS).getAll();
    req.onsuccess = () => {
      const items = (req.result as MindMapProject[]).sort(
        (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
      );
      resolve(items);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function saveLocalProject(project: MindMapProject): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECTS, 'readwrite');
    tx.objectStore(STORE_PROJECTS).put(project);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function deleteLocalProject(projectId: string): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECTS, 'readwrite');
    tx.objectStore(STORE_PROJECTS).delete(projectId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function loadBackupSettings(): Promise<BackupSettings> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_SETTINGS, 'readonly');
    const req = tx.objectStore(STORE_SETTINGS).get('backup_config');
    req.onsuccess = () => {
      if (req.result?.value) {
        resolve({ ...DEFAULT_SETTINGS, ...req.result.value });
      } else {
        resolve(DEFAULT_SETTINGS);
      }
    };
    req.onerror = () => reject(req.error);
  });
}

export async function saveBackupSettings(settings: BackupSettings): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_SETTINGS, 'readwrite');
    tx.objectStore(STORE_SETTINGS).put({ key: 'backup_config', value: settings });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function loadLocalBackups(): Promise<LocalBackupEntry[]> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_BACKUPS, 'readonly');
    const req = tx.objectStore(STORE_BACKUPS).getAll();
    req.onsuccess = () => {
      const items = (req.result as LocalBackupEntry[]).sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
      resolve(items);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function createLocalBackupSnapshot(
  payload: MindMapProject | MindMapProject[],
  kind: LocalBackupEntry['kind'],
  maxSnapshots = 20
): Promise<LocalBackupEntry> {
  const isBatch = Array.isArray(payload);
  const serialized = JSON.stringify(payload);
  const nodeCount = isBatch
    ? payload.reduce((sum, p) => sum + p.nodes.length, 0)
    : payload.nodes.length;

  const entry: LocalBackupEntry = {
    id: `bkp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    projectId: isBatch ? null : payload.id,
    projectTitle: isBatch ? `Volledige werkruimte (${payload.length} projecten)` : payload.title,
    kind,
    createdAt: new Date().toISOString(),
    sizeBytes: new Blob([serialized]).size,
    nodeCount,
    payload,
  };

  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_BACKUPS, 'readwrite');
    tx.objectStore(STORE_BACKUPS).put(entry);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });

  // Trim oldest snapshots beyond limit
  const all = await loadLocalBackups();
  if (all.length > maxSnapshots) {
    const toDelete = all.slice(maxSnapshots);
    const trimDb = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = trimDb.transaction(STORE_BACKUPS, 'readwrite');
      const store = tx.objectStore(STORE_BACKUPS);
      toDelete.forEach((old) => store.delete(old.id));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  return entry;
}

export async function deleteLocalBackup(backupId: string): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_BACKUPS, 'readwrite');
    tx.objectStore(STORE_BACKUPS).delete(backupId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export function createStarterProject(user: UserProfile): MindMapProject {
  const now = new Date().toISOString();
  const rootId = 'node_root_starter';
  return {
    id: `proj_${Date.now()}`,
    title: 'Projectstrategie & Kennisveld',
    description: 'Startmindmap voor Windows 11 en iPad Pro met links, notities en lokale opslag.',
    layout: 'radial',
    ownerId: user.id,
    ownerName: user.username,
    sharedWithWorkspace: true,
    version: 1,
    createdAt: now,
    updatedAt: now,
    lastBackupAt: null,
    crossLinks: [
      {
        id: 'cl_1',
        fromId: 'node_branch_export',
        toId: 'node_branch_backup',
        label: 'Archiefstroom',
      },
    ],
    nodes: [
      {
        id: rootId,
        parentId: null,
        text: 'Projectstrategie 2026',
        notes: 'Centraal knooppunt. Tik dubbel om te bewerken, of gebruik Tab (subknooppunt) en Enter (broer/zus) op Windows 11.',
        x: 0,
        y: 0,
        color: '#2563EB',
        shape: 'rounded',
        links: [],
        attachments: [],
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'node_branch_ipad',
        parentId: rootId,
        text: 'iPad Pro & Windows 11',
        notes: 'Volledige ondersteuning voor aanraking, Apple Pencil, muis en sneltoetsen.',
        x: 280,
        y: -140,
        color: '#0D9488',
        shape: 'rounded',
        links: [
          {
            id: 'lnk_1',
            title: 'Apple Pencil gebaren',
            url: 'https://support.apple.com/nl-nl/HT208455',
          },
        ],
        attachments: [],
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'node_sub_touch',
        parentId: 'node_branch_ipad',
        text: 'Knijpen om te zoomen',
        notes: 'Gebruik twee vingers op iPad Pro of het muiswiel op Windows 11.',
        x: 540,
        y: -210,
        color: '#0D9488',
        shape: 'pill',
        links: [],
        attachments: [],
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'node_branch_export',
        parentId: rootId,
        text: 'Import & Export',
        notes: 'Voeg afbeeldingen, PDF-bestanden en website-links direct toe aan knooppunten.',
        x: 280,
        y: 140,
        color: '#D97706',
        shape: 'rounded',
        links: [],
        attachments: [],
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'node_sub_pdf',
        parentId: 'node_branch_export',
        text: 'PDF, PNG, SVG & Markdown',
        notes: 'Exporteer het volledige diagram inclusief alle links naar één PDF-document.',
        x: 540,
        y: 190,
        color: '#D97706',
        shape: 'rounded',
        links: [],
        attachments: [],
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'node_branch_backup',
        parentId: rootId,
        text: 'Lokale Opslag & Back-up',
        notes: 'Automatische momentopnamen in de lokale apparaatdatabase en exporteerbare JSON-bestanden.',
        x: -290,
        y: -90,
        color: '#4F46E5',
        shape: 'rounded',
        links: [],
        attachments: [],
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'node_branch_beheer',
        parentId: rootId,
        text: 'Rollen & Wijzigingslog',
        notes: 'Beheerders beheren gebruikersrollen en zien alle projectwijzigingen terug.',
        x: -290,
        y: 120,
        color: '#E11D48',
        shape: 'rounded',
        links: [],
        attachments: [],
        createdAt: now,
        updatedAt: now,
      },
    ],
  };
}
