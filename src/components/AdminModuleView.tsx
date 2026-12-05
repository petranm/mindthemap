import React, { useEffect, useState } from 'react';
import { UserPlus, Trash2, RefreshCw, Search, KeyRound } from 'lucide-react';
import {
  createAdminUser,
  deleteAdminUser,
  fetchAdminAuditLogs,
  fetchAdminProjects,
  fetchAdminUsers,
  updateAdminUser,
} from '../lib/api';
import type { AuditLogEntry, ProjectRegistrySummary, UserProfile, UserRole } from '../types';

interface AdminModuleViewProps {
  currentUser: UserProfile;
}

const ROLE_LABELS: Record<UserRole, string> = {
  admin: 'Beheerder',
  editor: 'Bewerker',
  viewer: 'Lezer',
};

export const AdminModuleView: React.FC<AdminModuleViewProps> = ({ currentUser }) => {
  const [tab, setTab] = useState<'users' | 'changes'>('users');
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [projects, setProjects] = useState<ProjectRegistrySummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // New user form
  const [newEmail, setNewEmail] = useState('');
  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('editor');

  // Filters for project changes
  const [logSearch, setLogSearch] = useState('');
  const [selectedProjectId, setSelectedProjectId] = useState('');

  // Reset password modal state
  const [resetTarget, setResetTarget] = useState<UserProfile | null>(null);
  const [resetPasswordValue, setResetPasswordValue] = useState('');

  const loadAll = async () => {
    setLoading(true);
    setError(null);
    try {
      const [u, l, p] = await Promise.all([
        fetchAdminUsers(),
        fetchAdminAuditLogs({ projectId: selectedProjectId || undefined, q: logSearch || undefined }),
        fetchAdminProjects(),
      ]);
      setUsers(u);
      setLogs(l);
      setProjects(p);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Kon beheergegevens niet laden.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedProjectId]);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    try {
      await createAdminUser({
        email: newEmail.trim(),
        username: newUsername.trim(),
        password: newPassword,
        role: newRole,
      });
      setNewEmail('');
      setNewUsername('');
      setNewPassword('');
      setNewRole('editor');
      setFeedback('Nieuwe gebruiker toegevoegd.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gebruiker aanmaken mislukt.');
    }
  };

  const handleRoleChange = async (userId: string, role: UserRole) => {
    setError(null);
    setFeedback(null);
    try {
      await updateAdminUser(userId, { role });
      setFeedback('Gebruikersrol bijgewerkt.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Rol bijwerken mislukt.');
    }
  };

  const handleToggleActive = async (target: UserProfile) => {
    setError(null);
    setFeedback(null);
    try {
      await updateAdminUser(target.id, { active: !target.active });
      setFeedback(target.active ? 'Account gedeactiveerd.' : 'Account geactiveerd.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Status wijzigen mislukt.');
    }
  };

  const handleDeleteUser = async (target: UserProfile) => {
    setError(null);
    setFeedback(null);
    try {
      await deleteAdminUser(target.id);
      setFeedback(`Gebruiker ${target.username} verwijderd.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verwijderen mislukt.');
    }
  };

  const handleResetPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    setError(null);
    try {
      await updateAdminUser(resetTarget.id, { password: resetPasswordValue });
      setFeedback(`Wachtwoord van ${resetTarget.username} opnieuw ingesteld.`);
      setResetTarget(null);
      setResetPasswordValue('');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Wachtwoord instellen mislukt.');
    }
  };

  const filteredLogs = logs.filter((l) => {
    const q = logSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      l.projectTitle.toLowerCase().includes(q) ||
      l.action.toLowerCase().includes(q) ||
      l.details.toLowerCase().includes(q) ||
      l.username.toLowerCase().includes(q) ||
      l.userEmail.toLowerCase().includes(q)
    );
  });

  return (
    <div className="flex-1 overflow-y-auto bg-slate-50 dark:bg-slate-950 p-6 sm:p-8 lg:p-10">
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Beheermodule
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Beheer gebruikersrollen en bekijk alle wijzigingen in mindmap-projecten.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-xl">
              <button
                type="button"
                onClick={() => setTab('users')}
                className={`min-h-[40px] px-4 rounded-lg text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
                  tab === 'users'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Gebruikers & Rollen ({users.length})
              </button>
              <button
                type="button"
                onClick={() => setTab('changes')}
                className={`min-h-[40px] px-4 rounded-lg text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
                  tab === 'changes'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Projectwijzigingen ({logs.length})
              </button>
            </div>
            <button
              type="button"
              onClick={loadAll}
              title="Vernieuwen"
              className="min-h-[44px] min-w-[44px] rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {error && (
          <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 text-sm text-red-700 dark:text-red-300">
            {error}
          </div>
        )}
        {feedback && (
          <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 text-sm text-emerald-800 dark:text-emerald-300">
            {feedback}
          </div>
        )}

        {tab === 'users' ? (
          <div className="space-y-6">
            {/* Add User Form */}
            <form
              onSubmit={handleCreateUser}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6"
            >
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 mb-4 flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-blue-600" />
                <span>Nieuwe gebruiker toevoegen</span>
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                <input
                  type="text"
                  required
                  value={newUsername}
                  onChange={(e) => setNewUsername(e.target.value)}
                  placeholder="Gebruikersnaam"
                  className="min-h-[44px] px-3.5 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-slate-900 dark:text-slate-100"
                />
                <input
                  type="email"
                  required
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="E-mailadres"
                  className="min-h-[44px] px-3.5 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-slate-900 dark:text-slate-100"
                />
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Wachtwoord (min. 8 tekens)"
                  className="min-h-[44px] px-3.5 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-slate-900 dark:text-slate-100"
                />
                <select
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as UserRole)}
                  className="min-h-[44px] px-3.5 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-slate-900 dark:text-slate-100"
                >
                  <option value="editor">Bewerker</option>
                  <option value="viewer">Lezer</option>
                  <option value="admin">Beheerder</option>
                </select>
                <button
                  type="submit"
                  className="min-h-[44px] px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold cursor-pointer"
                >
                  Toevoegen
                </button>
              </div>
            </form>

            {/* Users Table */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 text-xs font-semibold text-slate-600 dark:text-slate-400">
                      <th className="py-3.5 px-5">Gebruiker</th>
                      <th className="py-3.5 px-5">E-mailadres</th>
                      <th className="py-3.5 px-5">Rol</th>
                      <th className="py-3.5 px-5">Status</th>
                      <th className="py-3.5 px-5">Laatste aanmelding</th>
                      <th className="py-3.5 px-5 text-right">Acties</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                    {users.map((u) => (
                      <tr key={u.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40">
                        <td className="py-3.5 px-5 font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {u.username}
                          {u.id === currentUser.id && (
                            <span className="ml-2 text-xs font-normal text-slate-500 dark:text-slate-400">
                              (u)
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-5 text-slate-600 dark:text-slate-300">{u.email}</td>
                        <td className="py-3.5 px-5">
                          <select
                            value={u.role}
                            onChange={(e) => handleRoleChange(u.id, e.target.value as UserRole)}
                            aria-label={`Rol voor ${u.username}`}
                            className="min-h-[38px] px-2.5 text-xs font-medium bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-800 dark:text-slate-200"
                          >
                            <option value="admin">{ROLE_LABELS.admin}</option>
                            <option value="editor">{ROLE_LABELS.editor}</option>
                            <option value="viewer">{ROLE_LABELS.viewer}</option>
                          </select>
                        </td>
                        <td className="py-3.5 px-5 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => handleToggleActive(u)}
                            className={`text-xs font-medium underline-offset-2 hover:underline cursor-pointer ${
                              u.active
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-red-600 dark:text-red-400'
                            }`}
                          >
                            {u.active ? 'Actief' : 'Gedeactiveerd'}
                          </button>
                        </td>
                        <td className="py-3.5 px-5 font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                          {u.lastLoginAt
                            ? new Date(u.lastLoginAt).toLocaleString('nl-NL')
                            : 'Nog niet aangemeld'}
                        </td>
                        <td className="py-3.5 px-5">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setResetTarget(u);
                                setResetPasswordValue('');
                              }}
                              title="Wachtwoord instellen"
                              className="min-h-[38px] px-2.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-300 flex items-center gap-1 cursor-pointer"
                            >
                              <KeyRound className="w-3.5 h-3.5" />
                              <span className="hidden md:inline">Wachtwoord</span>
                            </button>
                            {u.id !== currentUser.id && (
                              <button
                                type="button"
                                onClick={() => handleDeleteUser(u)}
                                title="Gebruiker verwijderen"
                                className="min-h-[38px] min-w-[38px] rounded-lg hover:bg-red-50 dark:hover:bg-red-950/40 text-slate-400 hover:text-red-600 flex items-center justify-center cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Registered Projects Overview */}
            {projects.length > 0 && (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Geregistreerde projecten ({projects.length})
                  </h2>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 text-xs font-semibold text-slate-600 dark:text-slate-400">
                        <th className="py-3 px-5">Project</th>
                        <th className="py-3 px-5">Eigenaar</th>
                        <th className="py-3 px-5 text-right">Knooppunten</th>
                        <th className="py-3 px-5 text-right">Versie</th>
                        <th className="py-3 px-5">Laatste actie</th>
                        <th className="py-3 px-5">Bijgewerkt</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                      {projects.map((p) => (
                        <tr
                          key={p.id}
                          onClick={() =>
                            setSelectedProjectId((prev) => (prev === p.id ? '' : p.id))
                          }
                          className={`cursor-pointer hover:bg-slate-50/60 dark:hover:bg-slate-800/40 ${
                            selectedProjectId === p.id ? 'bg-blue-50/60 dark:bg-blue-950/30' : ''
                          }`}
                        >
                          <td className="py-3 px-5 font-medium text-slate-900 dark:text-slate-100">
                            {p.title}
                          </td>
                          <td className="py-3 px-5 text-slate-600 dark:text-slate-400">
                            {p.ownerName} · {p.ownerEmail}
                          </td>
                          <td className="py-3 px-5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                            {p.nodeCount}
                          </td>
                          <td className="py-3 px-5 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                            v{p.version}
                          </td>
                          <td className="py-3 px-5 text-slate-700 dark:text-slate-300">
                            {p.lastAction}
                          </td>
                          <td className="py-3 px-5 font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                            {new Date(p.updatedAt).toLocaleString('nl-NL')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Audit Logs Filter & Table */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Wijzigingslogboek
                </h2>
                <div className="flex flex-wrap items-center gap-2">
                  {selectedProjectId && (
                    <button
                      type="button"
                      onClick={() => setSelectedProjectId('')}
                      className="min-h-[36px] px-3 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer"
                    >
                      Projectfilter wissen
                    </button>
                  )}
                  <div className="relative">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="search"
                      value={logSearch}
                      onChange={(e) => setLogSearch(e.target.value)}
                      placeholder="Filter op project, actie of gebruiker…"
                      className="min-h-[38px] pl-9 pr-3 text-xs sm:text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-slate-900 dark:text-slate-100 w-64"
                    />
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 text-xs font-semibold text-slate-600 dark:text-slate-400">
                      <th className="py-3 px-5">Tijdstip</th>
                      <th className="py-3 px-5">Gebruiker</th>
                      <th className="py-3 px-5">Project</th>
                      <th className="py-3 px-5">Actie</th>
                      <th className="py-3 px-5">Details</th>
                      <th className="py-3 px-5">Apparaat</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                    {filteredLogs.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-8 text-center text-slate-500 dark:text-slate-400">
                          Geen wijzigingen gevonden voor de huidige selectie.
                        </td>
                      </tr>
                    ) : (
                      filteredLogs.map((log) => (
                        <tr key={log.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40">
                          <td className="py-3 px-5 font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                            {new Date(log.timestamp).toLocaleString('nl-NL')}
                          </td>
                          <td className="py-3 px-5 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                            {log.username}
                          </td>
                          <td className="py-3 px-5 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                            {log.projectTitle}
                          </td>
                          <td className="py-3 px-5 font-medium text-blue-600 dark:text-blue-400 whitespace-nowrap">
                            {log.action}
                          </td>
                          <td className="py-3 px-5 text-slate-600 dark:text-slate-400">
                            {log.details}
                          </td>
                          <td className="py-3 px-5 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                            {log.deviceInfo}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Password Reset Modal */}
      {resetTarget && (
        <div
          onClick={() => setResetTarget(null)}
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleResetPasswordSubmit}
            className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4"
          >
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Wachtwoord instellen voor {resetTarget.username}
            </h3>
            <input
              type="password"
              required
              minLength={8}
              value={resetPasswordValue}
              onChange={(e) => setResetPasswordValue(e.target.value)}
              placeholder="Nieuw wachtwoord (min. 8 tekens)"
              className="w-full min-h-[44px] px-3.5 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-slate-900 dark:text-slate-100"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="min-h-[44px] px-4 rounded-xl text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                Annuleren
              </button>
              <button
                type="submit"
                className="min-h-[44px] px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold cursor-pointer"
              >
                Opslaan
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
