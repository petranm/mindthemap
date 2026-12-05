import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = path.resolve(__dirname, 'data');
const STORE_PATH = path.resolve(DATA_DIR, 'store.json');

type UserRole = 'admin' | 'editor' | 'viewer';

interface StoredUser {
  id: string;
  email: string;
  username: string;
  role: UserRole;
  active: boolean;
  passwordHash: string;
  createdAt: string;
  lastLoginAt: string | null;
}

interface StoredAuditLog {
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

interface StoredProjectSummary {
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
  snapshot?: unknown;
}

interface StoreSchema {
  users: StoredUser[];
  auditLogs: StoredAuditLog[];
  projects: StoredProjectSummary[];
}

// Pre-hashed initial admin credential (salted scrypt hash, no plaintext password stored)
const DEFAULT_ADMIN_SCRYPT_HASH =
  '4a62747756870337d7691237c5879df9:e232c197d776d73d5e8028f698c5d36835de233166b51b08934674eea3815e7353048c0e0bcfd3123178e443a4d57e6184271ac56cbb606ff1c628b3b60e9699';

const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const TOKEN_TTL_MS = 24 * 60 * 60 * 1000;
const revokedTokens = new Set<string>();

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

function ensureStore(): StoreSchema {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(STORE_PATH)) {
    const initialPasswordHash = process.env.ADMIN_INITIAL_PASSWORD
      ? hashPassword(process.env.ADMIN_INITIAL_PASSWORD)
      : DEFAULT_ADMIN_SCRYPT_HASH;

    const now = new Date().toISOString();
    const initialStore: StoreSchema = {
      users: [
        {
          id: 'usr_petran_admin',
          email: 'petranmeertens.pm@gmail.com',
          username: 'Petran',
          role: 'admin',
          active: true,
          passwordHash: initialPasswordHash,
          createdAt: now,
          lastLoginAt: null,
        },
      ],
      auditLogs: [
        {
          id: `aud_${crypto.randomUUID().slice(0, 8)}`,
          timestamp: now,
          userId: 'usr_petran_admin',
          userEmail: 'petranmeertens.pm@gmail.com',
          username: 'Petran',
          projectId: 'systeem',
          projectTitle: 'DenkVeld Werkruimte',
          action: 'Beheerdersaccount aangemaakt',
          details: 'Initiële beheerder Petran geconfigureerd met rol Beheerder.',
          deviceInfo: 'Server',
        },
      ],
      projects: [],
    };
    writeStore(initialStore);
    return initialStore;
  }

  try {
    const raw = fs.readFileSync(STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as StoreSchema;
    if (!Array.isArray(parsed.users) || !Array.isArray(parsed.auditLogs) || !Array.isArray(parsed.projects)) {
      throw new Error('Ongeldige store-structuur');
    }
    return parsed;
  } catch {
    const fallback: StoreSchema = { users: [], auditLogs: [], projects: [] };
    return fallback;
  }
}

function writeStore(store: StoreSchema): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpPath = `${STORE_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(store, null, 2), 'utf8');
  fs.renameSync(tmpPath, STORE_PATH);
}

let db: StoreSchema = ensureStore();

interface TokenPayload {
  sub: string;
  jti: string;
  exp: number;
}

function signToken(userId: string): string {
  const payload: TokenPayload = {
    sub: userId,
    jti: crypto.randomUUID(),
    exp: Date.now() + TOKEN_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyToken(token: string): TokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }
  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as TokenPayload;
    if (!payload.sub || !payload.jti || typeof payload.exp !== 'number') return null;
    if (Date.now() > payload.exp) return null;
    if (revokedTokens.has(payload.jti)) return null;
    return payload;
  } catch {
    return null;
  }
}

function sanitizeUser(user: StoredUser) {
  return {
    id: user.id,
    email: user.email,
    username: user.username,
    role: user.role,
    active: user.active,
    createdAt: user.createdAt,
    lastLoginAt: user.lastLoginAt,
  };
}

function appendAudit(entry: Omit<StoredAuditLog, 'id' | 'timestamp'>): StoredAuditLog {
  const log: StoredAuditLog = {
    id: `aud_${crypto.randomUUID().slice(0, 10)}`,
    timestamp: new Date().toISOString(),
    ...entry,
  };
  db.auditLogs.unshift(log);
  if (db.auditLogs.length > 2000) {
    db.auditLogs = db.auditLogs.slice(0, 2000);
  }
  writeStore(db);
  return log;
}

interface AuthedRequest extends Request {
  authUser?: StoredUser;
  authTokenJti?: string;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Niet aangemeld. Log eerst in met uw e-mailadres.' });
    return;
  }
  const token = authHeader.slice(7).trim();
  const payload = verifyToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Sessie verlopen of ongeldig. Log opnieuw in.' });
    return;
  }
  const user = db.users.find((u) => u.id === payload.sub);
  if (!user || !user.active) {
    res.status(403).json({ error: 'Account is gedeactiveerd of niet gevonden.' });
    return;
  }
  req.authUser = user;
  req.authTokenJti = payload.jti;
  next();
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (!req.authUser || req.authUser.role !== 'admin') {
    res.status(403).json({ error: 'Alleen beheerders hebben toegang tot dit onderdeel.' });
    return;
  }
  next();
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', time: new Date().toISOString() });
  });

  // Login with email & password (no Google OAuth)
  app.post('/api/auth/login', (req, res) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!email || !password) {
      res.status(400).json({ error: 'Vul zowel uw e-mailadres als wachtwoord in.' });
      return;
    }

    const user = db.users.find((u) => u.email.toLowerCase() === email);
    if (!user || !verifyPassword(password, user.passwordHash)) {
      res.status(401).json({ error: 'Onjuist e-mailadres of wachtwoord.' });
      return;
    }

    if (!user.active) {
      res.status(403).json({ error: 'Dit account is tijdelijk uitgeschakeld door een beheerder.' });
      return;
    }

    user.lastLoginAt = new Date().toISOString();
    writeStore(db);

    const deviceInfo = typeof req.body?.deviceInfo === 'string' ? req.body.deviceInfo.slice(0, 80) : 'Webbrowser';
    appendAudit({
      userId: user.id,
      userEmail: user.email,
      username: user.username,
      projectId: 'account',
      projectTitle: 'Aanmelding',
      action: 'Aangemeld',
      details: `${user.username} is aangemeld via e-mailadres.`,
      deviceInfo,
    });

    const token = signToken(user.id);
    res.json({ token, user: sanitizeUser(user) });
  });

  app.post('/api/auth/logout', requireAuth, (req: AuthedRequest, res: Response) => {
    if (req.authTokenJti) {
      revokedTokens.add(req.authTokenJti);
    }
    res.json({ ok: true });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res: Response) => {
    res.json({ user: sanitizeUser(req.authUser!) });
  });

  app.post('/api/auth/change-password', requireAuth, (req: AuthedRequest, res: Response) => {
    const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

    if (!currentPassword || !newPassword) {
      res.status(400).json({ error: 'Vul uw huidige en nieuwe wachtwoord in.' });
      return;
    }
    if (newPassword.length < 8) {
      res.status(400).json({ error: 'Het nieuwe wachtwoord moet minimaal 8 tekens bevatten.' });
      return;
    }

    const user = req.authUser!;
    if (!verifyPassword(currentPassword, user.passwordHash)) {
      res.status(401).json({ error: 'Het huidige wachtwoord klopt niet.' });
      return;
    }

    user.passwordHash = hashPassword(newPassword);
    writeStore(db);

    const deviceInfo = typeof req.body?.deviceInfo === 'string' ? req.body.deviceInfo.slice(0, 80) : 'Webbrowser';
    appendAudit({
      userId: user.id,
      userEmail: user.email,
      username: user.username,
      projectId: 'account',
      projectTitle: 'Beveiliging',
      action: 'Wachtwoord gewijzigd',
      details: `${user.username} heeft het eigen wachtwoord gewijzigd.`,
      deviceInfo,
    });

    res.json({ ok: true });
  });

  // Admin: Manage Users & Roles
  app.get('/api/admin/users', requireAuth, requireAdmin, (_req, res) => {
    res.json({ users: db.users.map(sanitizeUser) });
  });

  app.post('/api/admin/users', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const role = req.body?.role as UserRole;

    if (!isValidEmail(email)) {
      res.status(400).json({ error: 'Voer een geldig e-mailadres in.' });
      return;
    }
    if (username.length < 2) {
      res.status(400).json({ error: 'Gebruikersnaam moet minimaal 2 tekens bevatten.' });
      return;
    }
    if (password.length < 8) {
      res.status(400).json({ error: 'Wachtwoord moet minimaal 8 tekens bevatten.' });
      return;
    }
    if (!['admin', 'editor', 'viewer'].includes(role)) {
      res.status(400).json({ error: 'Ongeldige rol gekozen.' });
      return;
    }
    if (db.users.some((u) => u.email.toLowerCase() === email)) {
      res.status(409).json({ error: 'Er bestaat al een gebruiker met dit e-mailadres.' });
      return;
    }

    const newUser: StoredUser = {
      id: `usr_${crypto.randomUUID().slice(0, 10)}`,
      email,
      username,
      role,
      active: true,
      passwordHash: hashPassword(password),
      createdAt: new Date().toISOString(),
      lastLoginAt: null,
    };
    db.users.push(newUser);
    writeStore(db);

    appendAudit({
      userId: req.authUser!.id,
      userEmail: req.authUser!.email,
      username: req.authUser!.username,
      projectId: 'beheer',
      projectTitle: 'Gebruikersbeheer',
      action: 'Gebruiker aangemaakt',
      details: `Nieuwe gebruiker ${username} (${email}) toegevoegd met rol ${role}.`,
      deviceInfo: 'Beheermodule',
    });

    res.status(201).json({ user: sanitizeUser(newUser) });
  });

  app.patch('/api/admin/users/:id', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const targetId = req.params.id;
    const target = db.users.find((u) => u.id === targetId);
    if (!target) {
      res.status(404).json({ error: 'Gebruiker niet gevonden.' });
      return;
    }

    const nextRole = req.body?.role as UserRole | undefined;
    const nextActive = typeof req.body?.active === 'boolean' ? req.body.active : undefined;
    const nextUsername = typeof req.body?.username === 'string' ? req.body.username.trim() : undefined;
    const nextPassword = typeof req.body?.password === 'string' ? req.body.password : undefined;

    if (nextRole !== undefined && !['admin', 'editor', 'viewer'].includes(nextRole)) {
      res.status(400).json({ error: 'Ongeldige rol.' });
      return;
    }

    const activeAdmins = db.users.filter((u) => u.role === 'admin' && u.active);
    const isDemotingLastAdmin =
      target.role === 'admin' &&
      target.active &&
      activeAdmins.length <= 1 &&
      ((nextRole && nextRole !== 'admin') || nextActive === false);

    if (isDemotingLastAdmin) {
      res.status(400).json({ error: 'Er moet minimaal één actieve beheerder blijven bestaan.' });
      return;
    }

    const changes: string[] = [];
    if (nextRole && nextRole !== target.role) {
      changes.push(`rol ${target.role} → ${nextRole}`);
      target.role = nextRole;
    }
    if (nextActive !== undefined && nextActive !== target.active) {
      changes.push(nextActive ? 'account geactiveerd' : 'account gedeactiveerd');
      target.active = nextActive;
    }
    if (nextUsername && nextUsername.length >= 2 && nextUsername !== target.username) {
      changes.push(`naam ${target.username} → ${nextUsername}`);
      target.username = nextUsername;
    }
    if (nextPassword) {
      if (nextPassword.length < 8) {
        res.status(400).json({ error: 'Nieuw wachtwoord moet minimaal 8 tekens bevatten.' });
        return;
      }
      target.passwordHash = hashPassword(nextPassword);
      changes.push('wachtwoord opnieuw ingesteld');
    }

    writeStore(db);

    if (changes.length > 0) {
      appendAudit({
        userId: req.authUser!.id,
        userEmail: req.authUser!.email,
        username: req.authUser!.username,
        projectId: 'beheer',
        projectTitle: 'Gebruikersbeheer',
        action: 'Gebruiker bijgewerkt',
        details: `${target.username} (${target.email}): ${changes.join(', ')}.`,
        deviceInfo: 'Beheermodule',
      });
    }

    res.json({ user: sanitizeUser(target) });
  });

  app.delete('/api/admin/users/:id', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const targetId = req.params.id;
    if (targetId === req.authUser!.id) {
      res.status(400).json({ error: 'U kunt uw eigen beheerdersaccount niet verwijderen.' });
      return;
    }
    const target = db.users.find((u) => u.id === targetId);
    if (!target) {
      res.status(404).json({ error: 'Gebruiker niet gevonden.' });
      return;
    }
    const activeAdmins = db.users.filter((u) => u.role === 'admin' && u.active);
    if (target.role === 'admin' && target.active && activeAdmins.length <= 1) {
      res.status(400).json({ error: 'De laatste actieve beheerder kan niet worden verwijderd.' });
      return;
    }

    db.users = db.users.filter((u) => u.id !== targetId);
    writeStore(db);

    appendAudit({
      userId: req.authUser!.id,
      userEmail: req.authUser!.email,
      username: req.authUser!.username,
      projectId: 'beheer',
      projectTitle: 'Gebruikersbeheer',
      action: 'Gebruiker verwijderd',
      details: `Gebruiker ${target.username} (${target.email}) is verwijderd.`,
      deviceInfo: 'Beheermodule',
    });

    res.json({ ok: true });
  });

  // Admin: Inspect Project Changes & Registry
  app.get('/api/admin/audit-logs', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const projectId = typeof req.query.projectId === 'string' ? req.query.projectId.trim() : '';
    const userId = typeof req.query.userId === 'string' ? req.query.userId.trim() : '';
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';

    let logs = db.auditLogs;
    if (projectId) {
      logs = logs.filter((l) => l.projectId === projectId);
    }
    if (userId) {
      logs = logs.filter((l) => l.userId === userId);
    }
    if (q) {
      logs = logs.filter(
        (l) =>
          l.projectTitle.toLowerCase().includes(q) ||
          l.action.toLowerCase().includes(q) ||
          l.details.toLowerCase().includes(q) ||
          l.username.toLowerCase().includes(q) ||
          l.userEmail.toLowerCase().includes(q)
      );
    }

    res.json({ logs: logs.slice(0, 300) });
  });

  app.get('/api/admin/projects', requireAuth, requireAdmin, (_req, res) => {
    const summaries = db.projects.map(({ snapshot: _snap, ...rest }) => rest);
    res.json({ projects: summaries });
  });

  // Project sync & audit tracking
  app.get('/api/projects/shared', requireAuth, (req: AuthedRequest, res: Response) => {
    const visible = db.projects
      .filter((p) => p.sharedWithWorkspace || p.ownerId === req.authUser!.id || req.authUser!.role === 'admin')
      .map(({ snapshot: _snap, ...rest }) => rest);
    res.json({ projects: visible });
  });

  app.get('/api/projects/shared/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const found = db.projects.find((p) => p.id === req.params.id);
    if (!found || !found.snapshot) {
      res.status(404).json({ error: 'Gedeeld project niet gevonden.' });
      return;
    }
    if (!found.sharedWithWorkspace && found.ownerId !== req.authUser!.id && req.authUser!.role !== 'admin') {
      res.status(403).json({ error: 'Geen toegang tot dit project.' });
      return;
    }
    res.json({ project: found.snapshot });
  });

  app.post('/api/projects/sync', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    if (user.role === 'viewer') {
      res.status(403).json({ error: 'Lezers kunnen geen projectwijzigingen opslaan.' });
      return;
    }

    const projectId = typeof req.body?.id === 'string' ? req.body.id : '';
    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : 'Naamloze mindmap';
    const nodeCount = typeof req.body?.nodeCount === 'number' ? req.body.nodeCount : 1;
    const version = typeof req.body?.version === 'number' ? req.body.version : 1;
    const sharedWithWorkspace = Boolean(req.body?.sharedWithWorkspace);
    const action = typeof req.body?.action === 'string' ? req.body.action.slice(0, 80) : 'Project bijgewerkt';
    const details = typeof req.body?.details === 'string' ? req.body.details.slice(0, 300) : '';
    const deviceInfo = typeof req.body?.deviceInfo === 'string' ? req.body.deviceInfo.slice(0, 80) : 'Apparaat';
    const snapshot = req.body?.snapshot;

    if (!projectId) {
      res.status(400).json({ error: 'Project-ID ontbreekt.' });
      return;
    }

    const existingIdx = db.projects.findIndex((p) => p.id === projectId);
    const now = new Date().toISOString();

    const summary: StoredProjectSummary = {
      id: projectId,
      title,
      ownerId: existingIdx >= 0 ? db.projects[existingIdx].ownerId : user.id,
      ownerName: existingIdx >= 0 ? db.projects[existingIdx].ownerName : user.username,
      ownerEmail: existingIdx >= 0 ? db.projects[existingIdx].ownerEmail : user.email,
      nodeCount,
      version,
      sharedWithWorkspace,
      updatedAt: now,
      lastAction: action,
      snapshot: sharedWithWorkspace && snapshot ? snapshot : existingIdx >= 0 ? db.projects[existingIdx].snapshot : undefined,
    };

    if (existingIdx >= 0) {
      db.projects[existingIdx] = summary;
    } else {
      db.projects.unshift(summary);
    }

    appendAudit({
      userId: user.id,
      userEmail: user.email,
      username: user.username,
      projectId,
      projectTitle: title,
      action,
      details: details || `${action} (${nodeCount} knooppunten, v${version}).`,
      deviceInfo,
    });

    res.json({ ok: true, updatedAt: now });
  });

  app.post('/api/projects/audit', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const projectId = typeof req.body?.projectId === 'string' ? req.body.projectId : 'werkruimte';
    const projectTitle = typeof req.body?.projectTitle === 'string' ? req.body.projectTitle : 'Werkruimte';
    const action = typeof req.body?.action === 'string' ? req.body.action.slice(0, 80) : 'Actie';
    const details = typeof req.body?.details === 'string' ? req.body.details.slice(0, 300) : '';
    const deviceInfo = typeof req.body?.deviceInfo === 'string' ? req.body.deviceInfo.slice(0, 80) : 'Apparaat';

    const log = appendAudit({
      userId: user.id,
      userEmail: user.email,
      username: user.username,
      projectId,
      projectTitle,
      action,
      details,
      deviceInfo,
    });

    res.json({ ok: true, log });
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API-eindpunt niet gevonden.' });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`DenkVeld server actief op http://0.0.0.0:${PORT}`);
  });
}

startServer();
