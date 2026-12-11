import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  FolderOpen,
  Plus,
  Trash2,
  PanelLeft,
  Share2,
  Download,
  SlidersHorizontal,
  Edit3,
  Menu,
  X,
} from 'lucide-react';
import type {
  BackupSettings,
  LocalBackupEntry,
  MindMapLayout,
  MindMapProject,
  MindNode,
  ProjectRegistrySummary,
  UserProfile,
} from './types';
import {
  deleteProjectFromRegistry,
  fetchSharedProjectSnapshot,
  fetchSharedProjects,
  logoutSession,
  recordAuditEvent,
  subscribeToAuthState,
  syncProjectToRegistry,
} from './lib/api';
import {
  createLocalBackupSnapshot,
  createStarterProject,
  deleteLocalBackup,
  deleteLocalProject,
  loadBackupSettings,
  loadLocalBackups,
  loadLocalProjects,
  saveBackupSettings,
  saveLocalProject,
} from './lib/localStorageDb';
import { collectSubtreeIds, computeAutoLayout } from './lib/mindmapLayout';
import { parseImportedMarkdown, sanitizeImportedProjects } from './lib/exportImport';
import { LoginView } from './components/LoginView';
import { MindMapCanvas } from './components/MindMapCanvas';
import { NodeInspector } from './components/NodeInspector';
import { CapabilitiesView } from './components/CapabilitiesView';
import { BackupsView } from './components/BackupsView';
import { AdminModuleView } from './components/AdminModuleView';
import { AccountModal } from './components/AccountModal';
import { ExportImportModal } from './components/ExportImportModal';

type AppTab = 'workspace' | 'capabilities' | 'backups' | 'admin';

export default function App() {
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [needsVerification, setNeedsVerification] = useState<boolean>(false);
  const [pendingEmail, setPendingEmail] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [activeTab, setActiveTab] = useState<AppTab>('workspace');
  const [darkMode, setDarkMode] = useState<boolean>(false);

  const [projects, setProjects] = useState<MindMapProject[]>([]);
  const [sharedProjects, setSharedProjects] = useState<ProjectRegistrySummary[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);

  const [backups, setBackups] = useState<LocalBackupEntry[]>([]);
  const [backupSettings, setBackupSettings] = useState<BackupSettings>({
    autoBackupEnabled: true,
    intervalMinutes: 5,
    maxSnapshots: 20,
    lastRunAt: null,
  });

  const [sidebarOpen, setSidebarOpen] = useState<boolean>(true);
  const [inspectorOpen, setInspectorOpen] = useState<boolean>(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);
  const [accountModalOpen, setAccountModalOpen] = useState<boolean>(false);
  const [exportModalOpen, setExportModalOpen] = useState<boolean>(false);
  const [editingTitle, setEditingTitle] = useState<boolean>(false);
  const [projectPendingDelete, setProjectPendingDelete] = useState<{
    id: string;
    title: string;
  } | null>(null);

  // Undo / Redo history per active project session
  const [undoStack, setUndoStack] = useState<MindMapProject[]>([]);
  const [redoStack, setRedoStack] = useState<MindMapProject[]>([]);

  const syncTimerRef = useRef<number | null>(null);
  const pendingActionRef = useRef<{ action: string; details: string } | null>(null);
  const projectsRef = useRef<MindMapProject[]>([]);
  projectsRef.current = projects;

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  useEffect(() => {
    if (window.innerWidth < 1180) {
      setInspectorOpen(false);
    }
    if (window.innerWidth < 1024) {
      setSidebarOpen(false);
    }
  }, []);

  const activeProject = projects.find((p) => p.id === activeProjectId) || null;
  const isViewer = user?.role === 'viewer';

  const refreshSharedList = useCallback(async () => {
    try {
      const list = await fetchSharedProjects();
      setSharedProjects(list);
    } catch {
      // Offline or unauthenticated
    }
  }, []);

  // Load local IndexedDB projects & backup settings on login
  const initializeWorkspace = useCallback(
    async (loggedInUser: UserProfile) => {
      const [localProjs, localBkps, settings] = await Promise.all([
        loadLocalProjects(),
        loadLocalBackups(),
        loadBackupSettings(),
      ]);

      let initialProjects = localProjs;
      if (initialProjects.length === 0) {
        const starter = createStarterProject(loggedInUser);
        await saveLocalProject(starter);
        initialProjects = [starter];
        syncProjectToRegistry(starter, 'Startproject aangemaakt', 'Standaard mindmap lokaal opgeslagen.').catch(() => {});
      }

      setProjects(initialProjects);
      setActiveProjectId(initialProjects[0]?.id || null);
      setSelectedNodeId(initialProjects[0]?.nodes[0]?.id || null);
      setBackups(localBkps);
      setBackupSettings(settings);
      setUndoStack([]);
      setRedoStack([]);
      await refreshSharedList();
    },
    [refreshSharedList]
  );

  useEffect(() => {
    const unsubscribe = subscribeToAuthState((state) => {
      setAuthReady(state.authReady);
      setNeedsVerification(state.needsEmailVerification);
      setPendingEmail(state.firebaseUser?.email || null);
      setAuthError(state.error);
      if (state.profile) {
        setUser(state.profile);
        initializeWorkspace(state.profile).catch(() => {});
      } else {
        setUser(null);
      }
    });
    return unsubscribe;
  }, [initializeWorkspace]);

  const handleLogout = async () => {
    await logoutSession();
    setUser(null);
    setAccountModalOpen(false);
    setProjects([]);
    setActiveProjectId(null);
  };

  // Automatic Background Backup Scheduler
  useEffect(() => {
    if (!user || !backupSettings.autoBackupEnabled) return;
    const ms = Math.max(1, backupSettings.intervalMinutes) * 60 * 1000;

    const timer = window.setInterval(async () => {
      const current = projectsRef.current;
      if (current.length === 0) return;
      const entry = await createLocalBackupSnapshot(current, 'auto', backupSettings.maxSnapshots);
      const nextSettings: BackupSettings = {
        ...backupSettings,
        lastRunAt: entry.createdAt,
      };
      await saveBackupSettings(nextSettings);
      setBackupSettings(nextSettings);
      const refreshed = await loadLocalBackups();
      setBackups(refreshed);
    }, ms);

    return () => window.clearInterval(timer);
  }, [user, backupSettings]);

  const commitProjectChange = useCallback(
    (
      updater: (prev: MindMapProject) => MindMapProject,
      actionLabel: string,
      detailsText: string,
      recordUndo = true
    ) => {
      if (!activeProject || isViewer) return;

      const updated = updater({
        ...activeProject,
        updatedAt: new Date().toISOString(),
        version: activeProject.version + 1,
      });

      if (recordUndo) {
        setUndoStack((prev) => [...prev.slice(-29), activeProject]);
        setRedoStack([]);
      }

      setProjects((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      saveLocalProject(updated).catch(() => {});

      pendingActionRef.current = { action: actionLabel, details: detailsText };
      if (syncTimerRef.current) {
        window.clearTimeout(syncTimerRef.current);
      }
      syncTimerRef.current = window.setTimeout(() => {
        const meta = pendingActionRef.current;
        if (meta) {
          syncProjectToRegistry(updated, meta.action, meta.details)
            .then(() => refreshSharedList())
            .catch(() => {});
        }
      }, 900);
    },
    [activeProject, isViewer, refreshSharedList]
  );

  const handleUndo = () => {
    if (undoStack.length === 0 || !activeProject || isViewer) return;
    const previous = undoStack[undoStack.length - 1];
    setUndoStack((s) => s.slice(0, -1));
    setRedoStack((s) => [...s, activeProject]);
    setProjects((prev) => prev.map((p) => (p.id === previous.id ? previous : p)));
    saveLocalProject(previous).catch(() => {});
  };

  const handleRedo = () => {
    if (redoStack.length === 0 || !activeProject || isViewer) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((s) => s.slice(0, -1));
    setUndoStack((s) => [...s, activeProject]);
    setProjects((prev) => prev.map((p) => (p.id === next.id ? next : p)));
    saveLocalProject(next).catch(() => {});
  };

  const handleCreateProject = async () => {
    if (!user || isViewer) return;
    const now = new Date().toISOString();
    const rootId = `node_root_${Date.now()}`;
    const newProj: MindMapProject = {
      id: `proj_${Date.now()}`,
      title: `Nieuwe mindmap ${projects.length + 1}`,
      description: '',
      layout: 'radial',
      ownerId: user.id,
      ownerName: user.username,
      sharedWithWorkspace: false,
      version: 1,
      createdAt: now,
      updatedAt: now,
      lastBackupAt: null,
      crossLinks: [],
      nodes: [
        {
          id: rootId,
          parentId: null,
          text: 'Hoofdonderwerp',
          notes: '',
          x: 0,
          y: 0,
          color: '#2563EB',
          shape: 'rounded',
          links: [],
          attachments: [],
          createdAt: now,
          updatedAt: now,
        },
      ],
    };

    await saveLocalProject(newProj);
    setProjects((prev) => [newProj, ...prev]);
    setActiveProjectId(newProj.id);
    setSelectedNodeId(rootId);
    setUndoStack([]);
    setRedoStack([]);
    setActiveTab('workspace');
    syncProjectToRegistry(newProj, 'Project aangemaakt', `Nieuwe mindmap "${newProj.title}" aangemaakt.`).catch(() => {});
  };

  const handleDeleteProject = async (projectId: string, fallbackTitle?: string) => {
    if (isViewer) return;
    const target = projects.find((p) => p.id === projectId);
    const title = target?.title || fallbackTitle || 'Mindmap';

    if (target) {
      await createLocalBackupSnapshot(target, 'pre-restore', backupSettings.maxSnapshots);
      await deleteLocalProject(projectId);
      const remaining = projects.filter((p) => p.id !== projectId);
      setProjects(remaining);
      if (activeProjectId === projectId) {
        setActiveProjectId(remaining[0]?.id || null);
        setSelectedNodeId(remaining[0]?.nodes[0]?.id || null);
      }
      const refreshed = await loadLocalBackups();
      setBackups(refreshed);
    }

    await deleteProjectFromRegistry(projectId).catch(() => {});
    setSharedProjects((prev) => prev.filter((sp) => sp.id !== projectId));
    setProjectPendingDelete(null);

    recordAuditEvent(
      projectId,
      title,
      'Project verwijderd',
      `Mindmap "${title}" verwijderd (lokale momentopname bewaard).`
    ).catch(() => {});
  };

  const handleAddChildNode = (parentId: string) => {
    if (!activeProject || isViewer) return;
    const parent = activeProject.nodes.find((n) => n.id === parentId);
    if (!parent) return;

    const palette = ['#0D9488', '#D97706', '#4F46E5', '#E11D48', '#0284C7', '#16A34A'];
    const color =
      parent.parentId === null
        ? palette[activeProject.nodes.length % palette.length]
        : parent.color;

    const now = new Date().toISOString();
    const newId = `node_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
    const newNode: MindNode = {
      id: newId,
      parentId,
      text: 'Nieuw idee',
      notes: '',
      x: parent.x + 220,
      y: parent.y + 60,
      color,
      shape: 'rounded',
      links: [],
      attachments: [],
      createdAt: now,
      updatedAt: now,
    };

    commitProjectChange(
      (proj) => {
        const nextNodes = proj.nodes
          .map((n) => (n.id === parentId && n.collapsed ? { ...n, collapsed: false } : n))
          .concat(newNode);
        return {
          ...proj,
          nodes: proj.layout === 'free' ? nextNodes : computeAutoLayout(nextNodes, proj.layout),
        };
      },
      'Subknooppunt toegevoegd',
      `Subtak toegevoegd onder "${parent.text}".`
    );
    setSelectedNodeId(newId);
    if (window.innerWidth >= 1280) {
      setInspectorOpen(true);
    }
  };

  const handleAddSiblingNode = (nodeId: string) => {
    if (!activeProject || isViewer) return;
    const node = activeProject.nodes.find((n) => n.id === nodeId);
    if (!node) return;
    if (node.parentId === null) {
      handleAddChildNode(node.id);
    } else {
      handleAddChildNode(node.parentId);
    }
  };

  const handleDeleteNode = (nodeId: string) => {
    if (!activeProject || isViewer) return;
    const target = activeProject.nodes.find((n) => n.id === nodeId);
    if (!target || target.parentId === null) return;

    const toRemove = collectSubtreeIds(activeProject.nodes, nodeId);
    commitProjectChange(
      (proj) => {
        const nextNodes = proj.nodes.filter((n) => !toRemove.has(n.id));
        const nextCrossLinks = proj.crossLinks.filter(
          (cl) => !toRemove.has(cl.fromId) && !toRemove.has(cl.toId)
        );
        return {
          ...proj,
          nodes: proj.layout === 'free' ? nextNodes : computeAutoLayout(nextNodes, proj.layout),
          crossLinks: nextCrossLinks,
        };
      },
      'Knooppunt verwijderd',
      `Knooppunt "${target.text}" (${toRemove.size} item(s)) verwijderd.`
    );
    setSelectedNodeId(target.parentId);
  };

  const handleMoveNode = (nodeId: string, x: number, y: number, commit: boolean) => {
    if (!activeProject || isViewer) return;
    if (!commit) {
      setProjects((prev) =>
        prev.map((p) =>
          p.id === activeProject.id
            ? {
                ...p,
                layout: 'free',
                nodes: p.nodes.map((n) => (n.id === nodeId ? { ...n, x, y } : n)),
              }
            : p
        )
      );
      return;
    }

    commitProjectChange(
      (proj) => ({
        ...proj,
        layout: 'free',
        nodes: proj.nodes.map((n) =>
          n.id === nodeId ? { ...n, x, y, updatedAt: new Date().toISOString() } : n
        ),
      }),
      'Knooppunt verplaatst',
      'Positie op canvas aangepast.'
    );
  };

  const handleUpdateNode = (nodeId: string, patch: Partial<MindNode>) => {
    if (!activeProject || isViewer) return;
    const target = activeProject.nodes.find((n) => n.id === nodeId);
    commitProjectChange(
      (proj) => ({
        ...proj,
        nodes: proj.nodes.map((n) =>
          n.id === nodeId ? { ...n, ...patch, updatedAt: new Date().toISOString() } : n
        ),
      }),
      'Knooppunt bijgewerkt',
      `Eigenschappen van "${target?.text || 'knooppunt'}" bijgewerkt.`
    );
  };

  const handleToggleCollapse = (nodeId: string) => {
    if (!activeProject) return;
    setProjects((prev) =>
      prev.map((p) =>
        p.id === activeProject.id
          ? {
              ...p,
              nodes: p.nodes.map((n) =>
                n.id === nodeId ? { ...n, collapsed: !n.collapsed } : n
              ),
            }
          : p
      )
    );
  };

  const handleChangeLayout = (layout: MindMapLayout) => {
    if (!activeProject || isViewer) return;
    commitProjectChange(
      (proj) => ({
        ...proj,
        layout,
        nodes: computeAutoLayout(proj.nodes, layout),
      }),
      'Indeling gewijzigd',
      `Indeling aangepast naar "${layout}".`
    );
  };

  const handleAddCrossLink = (fromId: string, toId: string) => {
    if (!activeProject || isViewer) return;
    commitProjectChange(
      (proj) => ({
        ...proj,
        crossLinks: [
          ...proj.crossLinks,
          { id: `cl_${Date.now()}`, fromId, toId, label: 'Verwijzing' },
        ],
      }),
      'Dwarsverbinding gelegd',
      'Extra dwarsverbinding tussen twee knooppunten toegevoegd.'
    );
  };

  const handleImportFile = async (file: File) => {
    if (!user || isViewer) return;
    const text = await file.text();
    let importedList: MindMapProject[] = [];

    if (file.name.toLowerCase().endsWith('.json')) {
      const parsed = JSON.parse(text);
      importedList = sanitizeImportedProjects(parsed, user);
    } else {
      const mdProj = parseImportedMarkdown(text, file.name, user);
      mdProj.nodes = computeAutoLayout(mdProj.nodes, mdProj.layout);
      importedList = [mdProj];
    }

    if (importedList.length === 0) {
      throw new Error('Geen geldige mindmap-gegevens in bestand gevonden.');
    }

    for (const proj of importedList) {
      await saveLocalProject(proj);
      syncProjectToRegistry(proj, 'Project geïmporteerd', `Geïmporteerd uit bestand "${file.name}".`).catch(() => {});
    }

    const all = await loadLocalProjects();
    setProjects(all);
    setActiveProjectId(importedList[0].id);
    setSelectedNodeId(importedList[0].nodes[0]?.id || null);
    setActiveTab('workspace');
  };

  const handleRestoreBackup = async (entry: LocalBackupEntry) => {
    if (!user || isViewer) return;
    if (projects.length > 0) {
      await createLocalBackupSnapshot(projects, 'pre-restore', backupSettings.maxSnapshots);
    }
    const items = Array.isArray(entry.payload) ? entry.payload : [entry.payload];
    for (const proj of items) {
      const restored = { ...proj, updatedAt: new Date().toISOString(), version: proj.version + 1 };
      await saveLocalProject(restored);
      syncProjectToRegistry(restored, 'Back-up hersteld', `Hersteld vanuit momentopname (${new Date(entry.createdAt).toLocaleString('nl-NL')}).`).catch(() => {});
    }
    const [allProjects, allBackups] = await Promise.all([loadLocalProjects(), loadLocalBackups()]);
    setProjects(allProjects);
    setBackups(allBackups);
    if (items[0]) {
      setActiveProjectId(items[0].id);
      setSelectedNodeId(items[0].nodes[0]?.id || null);
    }
    setActiveTab('workspace');
  };

  const handleOpenSharedProject = async (summary: ProjectRegistrySummary) => {
    try {
      const snap = await fetchSharedProjectSnapshot(summary.id);
      const localMatch = projects.find((p) => p.id === snap.id);
      if (!localMatch || snap.version >= localMatch.version) {
        await saveLocalProject(snap);
        const all = await loadLocalProjects();
        setProjects(all);
      }
      setActiveProjectId(snap.id);
      setSelectedNodeId(snap.nodes[0]?.id || null);
      setActiveTab('workspace');
    } catch {
      // ignore if snapshot unavailable
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-6">
        <div className="text-sm font-medium text-slate-600 dark:text-slate-400">
          Werkruimte laden…
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <LoginView
        needsVerification={needsVerification}
        pendingEmail={pendingEmail}
        authError={authError}
      />
    );
  }

  const selectedNode = activeProject?.nodes.find((n) => n.id === selectedNodeId) || null;

  return (
    <div className="h-[100dvh] w-full flex flex-col overflow-hidden bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="h-16 px-4 sm:px-6 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-8 shrink-0 z-30">
        {/* Zone 1: Brand Wordmark */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label="Menu openen"
            className="md:hidden min-h-[44px] min-w-[44px] -ml-2 rounded-xl flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('workspace')}
            className="flex items-center gap-2.5 text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <img
              src="/pwa-192x192.png"
              alt="DenkVeld icoon"
              className="w-7 h-7 rounded-lg shrink-0"
            />
            <span>DenkVeld</span>
          </button>
        </div>

        {/* Zone 2: 4-5 Concise Single-Line Text Nav Links */}
        <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
          <button
            type="button"
            onClick={() => setActiveTab('workspace')}
            className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'workspace'
                ? 'text-blue-600 dark:text-blue-400 underline underline-offset-8 decoration-2'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Werkruimte
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('capabilities')}
            className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'capabilities'
                ? 'text-blue-600 dark:text-blue-400 underline underline-offset-8 decoration-2'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Mogelijkheden
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('backups')}
            className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'backups'
                ? 'text-blue-600 dark:text-blue-400 underline underline-offset-8 decoration-2'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Back-ups
          </button>
          {user.role === 'admin' && (
            <button
              type="button"
              onClick={() => setActiveTab('admin')}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'admin'
                  ? 'text-blue-600 dark:text-blue-400 underline underline-offset-8 decoration-2'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Beheer
            </button>
          )}
          <button
            type="button"
            onClick={() => setAccountModalOpen(true)}
            className="py-1 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {user.username}
          </button>
        </nav>

        {/* Zone 3: 1 Primary Action */}
        <div className="flex items-center shrink-0">
          {activeProject ? (
            <button
              type="button"
              onClick={() => setExportModalOpen(true)}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-semibold flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>Exporteren</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setAccountModalOpen(true)}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              Account
            </button>
          )}
        </div>
      </header>

      {/* Mobile / Narrow Tablet Nav Drawer */}
      {mobileMenuOpen && (
        <div className="md:hidden bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 py-3 flex flex-wrap gap-2 z-30">
          {(
            [
              { id: 'workspace', label: 'Werkruimte' },
              { id: 'capabilities', label: 'Mogelijkheden' },
              { id: 'backups', label: 'Back-ups' },
              ...(user.role === 'admin' ? [{ id: 'admin' as const, label: 'Beheer' }] : []),
            ] as Array<{ id: AppTab; label: string }>
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setActiveTab(item.id);
                setMobileMenuOpen(false);
              }}
              className={`min-h-[44px] px-4 rounded-xl text-sm font-medium cursor-pointer ${
                activeTab === item.id
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200'
              }`}
            >
              {item.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              setMobileMenuOpen(false);
              setAccountModalOpen(true);
            }}
            className="min-h-[44px] px-4 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-sm font-medium cursor-pointer"
          >
            Account ({user.username})
          </button>
        </div>
      )}

      {/* Main Content Area */}
      {activeTab === 'capabilities' && (
        <CapabilitiesView
          user={user}
          canEdit={!isViewer}
          onCreateFromTemplate={async (proj) => {
            await saveLocalProject(proj);
            setProjects((prev) => [proj, ...prev]);
            setActiveProjectId(proj.id);
            setSelectedNodeId(proj.nodes[0]?.id || null);
            setActiveTab('workspace');
            syncProjectToRegistry(proj, 'Sjabloon aangemaakt', `Mindmap "${proj.title}" gestart vanuit sjabloon.`).catch(() => {});
          }}
        />
      )}

      {activeTab === 'backups' && (
        <BackupsView
          projects={projects}
          backups={backups}
          settings={backupSettings}
          canEdit={!isViewer}
          onUpdateSettings={async (next) => {
            setBackupSettings(next);
            await saveBackupSettings(next);
          }}
          onTriggerManualBackup={async () => {
            const entry = await createLocalBackupSnapshot(
              projects,
              'manual',
              backupSettings.maxSnapshots
            );
            const nextSettings = { ...backupSettings, lastRunAt: entry.createdAt };
            await saveBackupSettings(nextSettings);
            setBackupSettings(nextSettings);
            setBackups(await loadLocalBackups());
            recordAuditEvent('werkruimte', 'Lokale back-up', 'Handmatige back-up', `${projects.length} projecten opgeslagen als momentopname.`).catch(() => {});
          }}
          onRestoreBackup={handleRestoreBackup}
          onDeleteBackup={async (id) => {
            await deleteLocalBackup(id);
            setBackups(await loadLocalBackups());
          }}
          onImportBackupFile={handleImportFile}
        />
      )}

      {activeTab === 'admin' && user.role === 'admin' && <AdminModuleView currentUser={user} />}

      {activeTab === 'workspace' && (
        <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
          {/* Sub-header Workspace Toolbar */}
          <div className="h-14 px-4 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={() => setSidebarOpen((v) => !v)}
                aria-label="Projectenlijst tonen of verbergen"
                className="min-h-[44px] min-w-[44px] rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                <PanelLeft className="w-5 h-5" />
              </button>

              {activeProject && (
                <div className="flex items-center gap-2 min-w-0">
                  {editingTitle && !isViewer ? (
                    <input
                      autoFocus
                      type="text"
                      value={activeProject.title}
                      onChange={(e) =>
                        setProjects((prev) =>
                          prev.map((p) =>
                            p.id === activeProject.id ? { ...p, title: e.target.value } : p
                          )
                        )
                      }
                      onBlur={() => {
                        setEditingTitle(false);
                        commitProjectChange(
                          (p) => p,
                          'Projectnaam gewijzigd',
                          `Project hernoemd naar "${activeProject.title}".`,
                          false
                        );
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          setEditingTitle(false);
                          commitProjectChange(
                            (p) => p,
                            'Projectnaam gewijzigd',
                            `Project hernoemd naar "${activeProject.title}".`,
                            false
                          );
                        }
                      }}
                      className="min-h-[38px] px-2.5 text-sm font-semibold bg-slate-50 dark:bg-slate-950 border border-blue-600 rounded-lg text-slate-900 dark:text-slate-100"
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => !isViewer && setEditingTitle(true)}
                      className="flex items-center gap-1.5 min-w-0 text-left group cursor-pointer"
                    >
                      <span className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {activeProject.title}
                      </span>
                      {!isViewer && (
                        <Edit3 className="w-3.5 h-3.5 text-slate-400 opacity-0 group-hover:opacity-100 shrink-0" />
                      )}
                    </button>
                  )}
                  <span className="hidden sm:inline text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                    · {activeProject.nodes.length} knooppunten · Lokaal opgeslagen
                  </span>
                </div>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {activeProject && !isViewer && (
                <button
                  type="button"
                  title={
                    activeProject.sharedWithWorkspace
                      ? 'Gedeeld met uw werkruimte en andere apparaten; klik om weer alleen lokaal te bewaren.'
                      : 'Alleen op dit apparaat opgeslagen; klik om te delen met andere apparaten of gebruikers.'
                  }
                  onClick={() =>
                    commitProjectChange(
                      (p) => ({ ...p, sharedWithWorkspace: !p.sharedWithWorkspace }),
                      activeProject.sharedWithWorkspace ? 'Delen gestopt' : 'Gedeeld met werkruimte',
                      activeProject.sharedWithWorkspace
                        ? 'Project alleen lokaal bewaard.'
                        : 'Project gesynchroniseerd met gedeelde werkruimte.',
                      false
                    )
                  }
                  className={`min-h-[40px] px-3 rounded-xl text-xs font-medium flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                    activeProject.sharedWithWorkspace
                      ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">
                    {activeProject.sharedWithWorkspace ? 'Gedeeld' : 'Alleen lokaal'}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setInspectorOpen((v) => !v)}
                className={`min-h-[40px] px-3 rounded-xl text-xs font-medium flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                  inspectorOpen
                    ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Details</span>
              </button>
            </div>
          </div>

          {/* Workspace Body: Left Project Sidebar + Canvas + Right Inspector */}
          <div className="flex-1 flex min-h-0 relative overflow-hidden">
            {sidebarOpen && (
              <aside className="fixed inset-y-0 left-0 z-30 w-72 lg:static bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 flex flex-col h-full shadow-xl lg:shadow-none">
                <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Mijn apparaat ({projects.length})
                  </span>
                  <div className="flex items-center gap-1">
                    {!isViewer && (
                      <button
                        type="button"
                        onClick={handleCreateProject}
                        title="Nieuwe mindmap"
                        className="min-h-[40px] px-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Nieuw</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setSidebarOpen(false)}
                      aria-label="Projectenlijst inklappen"
                      title="Projectenlijst inklappen"
                      className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto p-3 space-y-6">
                  <div className="space-y-1">
                    {projects.map((proj) => (
                      <div
                        key={proj.id}
                        className={`group flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl transition-colors ${
                          proj.id === activeProjectId
                            ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                            : 'hover:bg-slate-100 dark:hover:bg-slate-800/60 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setActiveProjectId(proj.id);
                            setSelectedNodeId(proj.nodes[0]?.id || null);
                            setUndoStack([]);
                            setRedoStack([]);
                            if (window.innerWidth < 1024) setSidebarOpen(false);
                          }}
                          className="flex-1 min-w-0 text-left cursor-pointer"
                        >
                          <div className="text-sm font-semibold truncate">{proj.title}</div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                            {proj.nodes.length} knooppunten · v{proj.version}
                          </div>
                        </button>
                        {!isViewer && (
                          <button
                            type="button"
                            onClick={() =>
                              setProjectPendingDelete({ id: proj.id, title: proj.title })
                            }
                            aria-label={`Mindmap ${proj.title} verwijderen`}
                            title="Mindmap verwijderen"
                            className="min-h-[40px] min-w-[40px] opacity-80 sm:opacity-60 group-hover:opacity-100 text-slate-400 hover:text-red-600 flex items-center justify-center rounded-lg cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>

                  {sharedProjects.length > 0 && (
                    <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
                      <div className="px-2 mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Gedeeld in werkruimte
                      </div>
                      <div className="space-y-1">
                        {sharedProjects.map((sp) => {
                          const canDeleteShared =
                            !isViewer && (sp.ownerId === user.id || user.role === 'admin');
                          return (
                            <div
                              key={sp.id}
                              className="group flex items-center justify-between gap-1 px-2 py-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800/60 transition-colors"
                            >
                              <button
                                type="button"
                                onClick={() => handleOpenSharedProject(sp)}
                                className="flex-1 min-w-0 px-1 py-1 text-left cursor-pointer"
                              >
                                <div className="flex items-center gap-2 text-sm font-medium text-slate-800 dark:text-slate-200">
                                  <FolderOpen className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                  <span className="truncate">{sp.title}</span>
                                </div>
                                <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                                  {sp.ownerName} · v{sp.version}
                                </div>
                              </button>
                              {canDeleteShared && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setProjectPendingDelete({ id: sp.id, title: sp.title })
                                  }
                                  aria-label={`Gedeelde mindmap ${sp.title} verwijderen`}
                                  title="Gedeelde mindmap verwijderen"
                                  className="min-h-[40px] min-w-[40px] opacity-80 sm:opacity-60 group-hover:opacity-100 text-slate-400 hover:text-red-600 flex items-center justify-center rounded-lg cursor-pointer"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              </aside>
            )}

            {/* Central MindMap Canvas */}
            {activeProject ? (
              <MindMapCanvas
                project={activeProject}
                selectedNodeId={selectedNodeId}
                readOnly={isViewer}
                canUndo={undoStack.length > 0}
                canRedo={redoStack.length > 0}
                onSelectNode={(id) => {
                  setSelectedNodeId(id);
                  if (id && window.innerWidth >= 1280) setInspectorOpen(true);
                }}
                onUpdateNodeText={(nodeId, text) => handleUpdateNode(nodeId, { text })}
                onMoveNode={handleMoveNode}
                onAddChildNode={handleAddChildNode}
                onAddSiblingNode={handleAddSiblingNode}
                onDeleteNode={handleDeleteNode}
                onToggleCollapse={handleToggleCollapse}
                onChangeLayout={handleChangeLayout}
                onAddCrossLink={handleAddCrossLink}
                onUndo={handleUndo}
                onRedo={handleRedo}
              />
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
                <p className="text-base font-medium text-slate-700 dark:text-slate-300">
                  Geen mindmap geselecteerd.
                </p>
                {!isViewer && (
                  <button
                    type="button"
                    onClick={handleCreateProject}
                    className="mt-4 min-h-[44px] px-5 rounded-xl bg-blue-600 text-white text-sm font-semibold cursor-pointer"
                  >
                    Nieuwe mindmap maken
                  </button>
                )}
              </div>
            )}

            {/* Right Node Inspector */}
            {inspectorOpen && selectedNode && (
              <NodeInspector
                node={selectedNode}
                readOnly={isViewer}
                onClose={() => setInspectorOpen(false)}
                onUpdateNode={handleUpdateNode}
                onDeleteNode={handleDeleteNode}
              />
            )}
          </div>
        </div>
      )}

      {/* Modals */}
      {accountModalOpen && (
        <AccountModal
          user={user}
          darkMode={darkMode}
          onToggleDarkMode={() => setDarkMode((d) => !d)}
          onLogout={handleLogout}
          onClose={() => setAccountModalOpen(false)}
        />
      )}

      {exportModalOpen && activeProject && (
        <ExportImportModal
          project={activeProject}
          darkMode={darkMode}
          canEdit={!isViewer}
          onImportFile={handleImportFile}
          onAuditExport={(format) => {
            recordAuditEvent(
              activeProject.id,
              activeProject.title,
              `Geëxporteerd (${format})`,
              `Mindmap geëxporteerd als ${format}.`
            ).catch(() => {});
          }}
          onClose={() => setExportModalOpen(false)}
        />
      )}
      {projectPendingDelete && (
        <div
          onClick={() => setProjectPendingDelete(null)}
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4"
          >
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Mindmap verwijderen?
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Weet u zeker dat u <span className="font-semibold text-slate-900 dark:text-slate-100">“{projectPendingDelete.title}”</span> wilt verwijderen van dit apparaat en uit de gedeelde werkruimte? Er wordt automatisch een lokale herstelmomentopname bewaard bij Back-ups.
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setProjectPendingDelete(null)}
                className="min-h-[44px] px-4 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-sm font-medium cursor-pointer"
              >
                Annuleren
              </button>
              <button
                type="button"
                onClick={() =>
                  handleDeleteProject(projectPendingDelete.id, projectPendingDelete.title)
                }
                className="min-h-[44px] px-4 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-semibold cursor-pointer"
              >
                Verwijderen
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
