import {
  EmailAuthProvider,
  createUserWithEmailAndPassword,
  getIdToken,
  onAuthStateChanged,
  reauthenticateWithCredential,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  updatePassword,
  updateProfile,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import type {
  AuditLogEntry,
  MindMapProject,
  MindNode,
  ProjectRegistrySummary,
  UserProfile,
  UserRole,
} from '../types';
import { OperationType, auth, db, getSecondaryAuth, handleFirestoreError } from './firebase';

const BOOTSTRAP_ADMIN_EMAILS = new Set([
  'petranmeertens.pm@gmail.com',
  'petran.han@gmail.com',
]);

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

function mapFirebaseAuthError(err: unknown): Error {
  const code = (err as { code?: string })?.code || '';
  if (code) {
    console.error('Firebase Auth error:', code);
  }
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/user-not-found':
    case 'auth/wrong-password':
      return new Error(
        'Onjuist e-mailadres of wachtwoord. Weet u het wachtwoord niet zeker? Gebruik "Wachtwoord vergeten?" hieronder.'
      );
    case 'auth/email-already-in-use':
      return new Error(
        'Er bestaat al een account met dit e-mailadres. Gebruik "Inloggen" of vraag via "Wachtwoord vergeten?" een herstellink aan.'
      );
    case 'auth/weak-password':
      return new Error('Het wachtwoord moet minimaal 6 tot 8 tekens bevatten.');
    case 'auth/invalid-email':
      return new Error('Voer een geldig e-mailadres in.');
    case 'auth/operation-not-allowed':
      return new Error(
        'E-mail/wachtwoord-aanmelding is nog niet ingeschakeld in de Firebase Console (Authentication → Sign-in method).'
      );
    case 'auth/too-many-requests':
      return new Error('Te veel pogingen. Wacht even en probeer het daarna opnieuw.');
    case 'auth/requires-recent-login':
      return new Error('Log opnieuw in om uw wachtwoord te wijzigen.');
    case 'auth/unauthorized-domain':
      return new Error(
        'Dit domein is nog niet toegevoegd bij Firebase Authentication → Settings → Authorized domains.'
      );
    case 'auth/network-request-failed':
      return new Error('Geen verbinding met Firebase. Controleer uw internetverbinding.');
    case 'auth/user-disabled':
      return new Error('Dit account is uitgeschakeld in Firebase Authentication.');
    default:
      return err instanceof Error ? err : new Error('Aanmelden mislukt.');
  }
}

function toIsoString(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

function sanitizeDocId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned || `id_${Date.now()}`;
}

export interface AuthSessionState {
  authReady: boolean;
  firebaseUser: FirebaseUser | null;
  profile: UserProfile | null;
  needsEmailVerification: boolean;
  error: string | null;
}

let loginAuditRecordedForUid: string | null = null;

async function ensureUserProfile(fbUser: FirebaseUser): Promise<UserProfile> {
  const userPath = `users/${fbUser.uid}`;
  let snap;
  try {
    snap = await getDoc(doc(db, 'users', fbUser.uid));
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, userPath);
  }

  const email = (fbUser.email || '').toLowerCase();
  if (!snap.exists()) {
    if (!BOOTSTRAP_ADMIN_EMAILS.has(email)) {
      await signOut(auth).catch(() => {});
      throw new Error(
        'Geen actief account gevonden. Alleen een beheerder kan nieuwe gebruikers aanmaken.'
      );
    }
    const role: UserRole = 'admin';
    const rawName =
      fbUser.displayName?.trim() ||
      (email === 'petranmeertens.pm@gmail.com' ? 'Petran' : email.split('@')[0] || 'Petran');
    const username = rawName.length >= 2 ? rawName.slice(0, 80) : 'Petran';
    try {
      await setDoc(doc(db, 'users', fbUser.uid), {
        uid: fbUser.uid,
        email,
        username,
        role,
        active: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, userPath);
    }
    return {
      id: fbUser.uid,
      email,
      username,
      role,
      active: true,
      createdAt: new Date().toISOString(),
      lastLoginAt: new Date().toISOString(),
    };
  }

  const data = snap.data();
  if (data.active === false) {
    throw new Error('Dit account is uitgeschakeld door een beheerder.');
  }

  return {
    id: fbUser.uid,
    email: String(data.email || email),
    username: String(data.username || fbUser.displayName || 'Gebruiker'),
    role: (data.role as UserRole) || 'editor',
    active: Boolean(data.active),
    createdAt: toIsoString(data.createdAt),
    lastLoginAt: toIsoString(data.updatedAt),
  };
}

export function subscribeToAuthState(callback: (state: AuthSessionState) => void): () => void {
  return onAuthStateChanged(auth, async (fbUser) => {
    if (!fbUser) {
      loginAuditRecordedForUid = null;
      callback({
        authReady: true,
        firebaseUser: null,
        profile: null,
        needsEmailVerification: false,
        error: null,
      });
      return;
    }

    if (!fbUser.emailVerified) {
      callback({
        authReady: true,
        firebaseUser: fbUser,
        profile: null,
        needsEmailVerification: true,
        error: null,
      });
      return;
    }

    try {
      const profile = await ensureUserProfile(fbUser);
      if (loginAuditRecordedForUid !== fbUser.uid) {
        loginAuditRecordedForUid = fbUser.uid;
        recordAuditEvent(
          'account',
          'Aanmelding',
          'Aangemeld',
          `${profile.username} is aangemeld via Firebase E-mailauthenticatie.`
        ).catch(() => {});
      }
      callback({
        authReady: true,
        firebaseUser: fbUser,
        profile,
        needsEmailVerification: false,
        error: null,
      });
    } catch (err) {
      let friendly = err instanceof Error ? err.message : 'Kon profiel niet laden.';
      if (friendly.startsWith('{') && friendly.includes('"operationType"')) {
        try {
          const parsed = JSON.parse(friendly) as { error?: string };
          friendly = `Kon gebruikersprofiel niet ophalen uit Firestore (${parsed.error || 'toegang geweigerd'}).`;
        } catch {
          // keep original message
        }
      }
      callback({
        authReady: true,
        firebaseUser: fbUser,
        profile: null,
        needsEmailVerification: false,
        error: friendly,
      });
    }
  });
}

export async function loginWithEmail(email: string, password: string): Promise<void> {
  try {
    await signInWithEmailAndPassword(auth, email.trim(), password);
  } catch (err) {
    throw mapFirebaseAuthError(err);
  }
}

export async function resendVerificationEmail(): Promise<void> {
  if (!auth.currentUser) throw new Error('Geen actieve gebruiker.');
  try {
    await sendEmailVerification(auth.currentUser);
  } catch (err) {
    throw mapFirebaseAuthError(err);
  }
}

export async function refreshVerificationStatus(): Promise<boolean> {
  if (!auth.currentUser) return false;
  await reload(auth.currentUser);
  await getIdToken(auth.currentUser, true);
  return auth.currentUser.emailVerified;
}

export async function requestPasswordReset(email: string): Promise<void> {
  try {
    await sendPasswordResetEmail(auth, email.trim());
  } catch (err) {
    throw mapFirebaseAuthError(err);
  }
}

export async function logoutSession(): Promise<void> {
  await signOut(auth);
}

export async function changePassword(currentPassword: string, newPassword: string): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.email) {
    throw new Error('Niet aangemeld.');
  }
  if (newPassword.length < 8) {
    throw new Error('Het nieuwe wachtwoord moet minimaal 8 tekens bevatten.');
  }
  try {
    const credential = EmailAuthProvider.credential(user.email, currentPassword);
    await reauthenticateWithCredential(user, credential);
    await updatePassword(user, newPassword);
    await recordAuditEvent(
      'account',
      'Beveiliging',
      'Wachtwoord gewijzigd',
      `${user.displayName || user.email} heeft het eigen wachtwoord gewijzigd.`
    );
  } catch (err) {
    throw mapFirebaseAuthError(err);
  }
}

export async function fetchAdminUsers(): Promise<UserProfile[]> {
  const path = 'users';
  try {
    const snap = await getDocs(query(collection(db, 'users'), limit(100)));
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        email: String(data.email || ''),
        username: String(data.username || 'Gebruiker'),
        role: (data.role as UserRole) || 'editor',
        active: Boolean(data.active),
        createdAt: toIsoString(data.createdAt),
        lastLoginAt: toIsoString(data.updatedAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createAdminUser(payload: {
  email: string;
  username: string;
  password: string;
  role: UserRole;
}): Promise<UserProfile> {
  const cleanName = payload.username.trim();
  if (cleanName.length < 2) {
    throw new Error('De gebruikersnaam moet minimaal 2 tekens bevatten.');
  }
  const secondaryAuth = getSecondaryAuth();
  let newUid = '';
  try {
    const cred = await createUserWithEmailAndPassword(
      secondaryAuth,
      payload.email.trim().toLowerCase(),
      payload.password
    );
    newUid = cred.user.uid;
    await updateProfile(cred.user, { displayName: cleanName.slice(0, 80) });
    await sendEmailVerification(cred.user);
    await signOut(secondaryAuth);
  } catch (err) {
    throw mapFirebaseAuthError(err);
  }

  const userPath = `users/${newUid}`;
  try {
    await setDoc(doc(db, 'users', newUid), {
      uid: newUid,
      email: payload.email.trim().toLowerCase(),
      username: cleanName.slice(0, 80),
      role: payload.role,
      active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, userPath);
  }

  await recordAuditEvent(
    'beheer',
    'Gebruikersbeheer',
    'Gebruiker aangemaakt',
    `Nieuwe gebruiker ${payload.username} (${payload.email}) toegevoegd met rol ${payload.role}.`
  );

  return {
    id: newUid,
    email: payload.email.trim().toLowerCase(),
    username: payload.username.trim(),
    role: payload.role,
    active: true,
    createdAt: new Date().toISOString(),
    lastLoginAt: null,
  };
}

export async function updateAdminUser(
  userId: string,
  payload: Partial<{ role: UserRole; active: boolean; username: string }>
): Promise<void> {
  const userPath = `users/${userId}`;
  const patch: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (payload.role !== undefined) patch.role = payload.role;
  if (payload.active !== undefined) patch.active = payload.active;
  if (payload.username !== undefined) patch.username = payload.username.trim().slice(0, 80);

  try {
    await updateDoc(doc(db, 'users', userId), patch);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, userPath);
  }

  await recordAuditEvent(
    'beheer',
    'Gebruikersbeheer',
    'Gebruiker bijgewerkt',
    `Gebruiker ${userId} aangepast (${Object.keys(payload).join(', ')}).`
  );
}

export async function sendUserPasswordReset(email: string): Promise<void> {
  await requestPasswordReset(email);
  await recordAuditEvent(
    'beheer',
    'Gebruikersbeheer',
    'Wachtwoordreset verstuurd',
    `Herstellink verstuurd naar ${email}.`
  );
}

export async function deleteAdminUser(userId: string): Promise<void> {
  const userPath = `users/${userId}`;
  try {
    await deleteDoc(doc(db, 'users', userId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, userPath);
  }
  await recordAuditEvent(
    'beheer',
    'Gebruikersbeheer',
    'Gebruikersprofiel verwijderd',
    `Profiel ${userId} verwijderd uit gebruikerslijst.`
  );
}

export async function fetchAdminAuditLogs(filters?: {
  projectId?: string;
  q?: string;
}): Promise<AuditLogEntry[]> {
  const path = 'auditLogs';
  try {
    const snap = await getDocs(
      query(collection(db, 'auditLogs'), orderBy('timestamp', 'desc'), limit(200))
    );
    let logs: AuditLogEntry[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        timestamp: toIsoString(data.timestamp),
        userId: String(data.userId || ''),
        userEmail: String(data.userEmail || ''),
        username: String(data.username || ''),
        projectId: String(data.projectId || ''),
        projectTitle: String(data.projectTitle || ''),
        action: String(data.action || ''),
        details: String(data.details || ''),
        deviceInfo: String(data.deviceInfo || ''),
      };
    });

    if (filters?.projectId) {
      logs = logs.filter((l) => l.projectId === filters.projectId);
    }
    if (filters?.q) {
      const q = filters.q.toLowerCase();
      logs = logs.filter(
        (l) =>
          l.projectTitle.toLowerCase().includes(q) ||
          l.action.toLowerCase().includes(q) ||
          l.details.toLowerCase().includes(q) ||
          l.username.toLowerCase().includes(q) ||
          l.userEmail.toLowerCase().includes(q)
      );
    }
    return logs;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function fetchAdminProjects(): Promise<ProjectRegistrySummary[]> {
  const path = 'projects';
  try {
    const snap = await getDocs(query(collection(db, 'projects'), limit(100)));
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        title: String(data.title || 'Naamloos'),
        ownerId: String(data.ownerId || ''),
        ownerName: String(data.ownerName || ''),
        ownerEmail: String(data.ownerEmail || ''),
        nodeCount: Number(data.nodeCount || 1),
        version: Number(data.version || 1),
        sharedWithWorkspace: Boolean(data.sharedWithWorkspace),
        updatedAt: toIsoString(data.updatedAt),
        lastAction: String(data.lastAction || ''),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function fetchSharedProjects(): Promise<ProjectRegistrySummary[]> {
  const uid = auth.currentUser?.uid;
  if (!uid) return [];
  const path = 'projects';
  try {
    const sharedSnap = await getDocs(
      query(collection(db, 'projects'), where('sharedWithWorkspace', '==', true), limit(50))
    );

    return sharedSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        title: String(data.title || 'Naamloos'),
        ownerId: String(data.ownerId || ''),
        ownerName: String(data.ownerName || ''),
        ownerEmail: String(data.ownerEmail || ''),
        nodeCount: Number(data.nodeCount || 1),
        version: Number(data.version || 1),
        sharedWithWorkspace: Boolean(data.sharedWithWorkspace),
        updatedAt: toIsoString(data.updatedAt),
        lastAction: String(data.lastAction || ''),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function fetchSharedProjectSnapshot(id: string): Promise<MindMapProject> {
  const safeId = sanitizeDocId(id);
  const path = `projects/${safeId}/snapshots/latest`;
  try {
    const snap = await getDoc(doc(db, 'projects', safeId, 'snapshots', 'latest'));
    if (!snap.exists()) {
      throw new Error('Gedeelde momentopname niet gevonden.');
    }
    const data = snap.data();
    return {
      id: safeId,
      title: String(data.title || 'Naamloos'),
      description: String(data.description || ''),
      layout: (data.layout as MindMapProject['layout']) || 'radial',
      nodes: (data.nodes as MindNode[]) || [],
      crossLinks: (data.crossLinks as MindMapProject['crossLinks']) || [],
      ownerId: String(data.ownerId || ''),
      ownerName: '',
      sharedWithWorkspace: true,
      version: Number(data.version || 1),
      createdAt: toIsoString(data.updatedAt),
      updatedAt: toIsoString(data.updatedAt),
      lastBackupAt: null,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function syncProjectToRegistry(
  project: MindMapProject,
  action: string,
  details?: string
): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified) return;

  const safeProjectId = sanitizeDocId(project.id);
  const projPath = `projects/${safeProjectId}`;
  const projRef = doc(db, 'projects', safeProjectId);

  let existingSnap;
  try {
    existingSnap = await getDoc(projRef);
  } catch {
    existingSnap = null;
  }

  const basePayload = {
    title: (project.title || 'Naamloze mindmap').slice(0, 140),
    description: (project.description || '').slice(0, 500),
    layout: project.layout,
    ownerName: (project.ownerName || fbUser.displayName || 'Gebruiker').slice(0, 80),
    nodeCount: Math.max(1, project.nodes.length),
    version: Math.max(1, project.version),
    sharedWithWorkspace: Boolean(project.sharedWithWorkspace),
    lastAction: action.slice(0, 120),
    updatedAt: serverTimestamp(),
  };

  try {
    if (!existingSnap || !existingSnap.exists()) {
      await setDoc(projRef, {
        ...basePayload,
        id: safeProjectId,
        ownerId: fbUser.uid,
        ownerEmail: (fbUser.email || '').toLowerCase(),
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(projRef, basePayload);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, projPath);
  }

  if (project.sharedWithWorkspace && project.nodes.length <= 500) {
    const snapPath = `projects/${safeProjectId}/snapshots/latest`;
    // Strip large binary attachment dataUrls when syncing snapshot to keep Firestore docs compact (<1MB)
    const compactNodes = project.nodes.map((n) => ({
      ...n,
      attachments: n.attachments.map((att) => ({
        ...att,
        dataUrl: att.dataUrl.length <= 20000 ? att.dataUrl : '',
      })),
    }));

    try {
      await setDoc(doc(db, 'projects', safeProjectId, 'snapshots', 'latest'), {
        projectId: safeProjectId,
        ownerId: existingSnap?.exists() ? existingSnap.data().ownerId : fbUser.uid,
        title: basePayload.title,
        description: basePayload.description,
        layout: project.layout,
        version: basePayload.version,
        nodes: compactNodes,
        crossLinks: project.crossLinks.slice(0, 500),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, snapPath);
    }
  } else if (!project.sharedWithWorkspace) {
    await deleteDoc(doc(db, 'projects', safeProjectId, 'snapshots', 'latest')).catch(() => {});
  }

  await recordAuditEvent(
    safeProjectId,
    basePayload.title,
    action,
    details || `${action} (${project.nodes.length} knooppunten, v${project.version}).`
  );
}

export async function deleteProjectFromRegistry(projectId: string): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified) return;
  const safeProjectId = sanitizeDocId(projectId);
  const projRef = doc(db, 'projects', safeProjectId);

  let snap;
  try {
    snap = await getDoc(projRef);
  } catch {
    return;
  }
  if (!snap.exists()) return;

  await deleteDoc(doc(db, 'projects', safeProjectId, 'snapshots', 'latest')).catch(() => {});
  try {
    await deleteDoc(projRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `projects/${safeProjectId}`);
  }
}

export async function recordAuditEvent(
  projectId: string,
  projectTitle: string,
  action: string,
  details: string
): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified) return;
  const logId = `aud_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const logPath = `auditLogs/${logId}`;
  try {
    await setDoc(doc(db, 'auditLogs', logId), {
      id: logId,
      userId: fbUser.uid,
      userEmail: (fbUser.email || '').toLowerCase(),
      username: (fbUser.displayName || fbUser.email || 'Gebruiker').slice(0, 80),
      projectId: projectId.slice(0, 128),
      projectTitle: (projectTitle || 'Werkruimte').slice(0, 140),
      action: action.slice(0, 100),
      details: details.slice(0, 400),
      deviceInfo: detectDeviceLabel().slice(0, 100),
      timestamp: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, logPath);
  }
}
