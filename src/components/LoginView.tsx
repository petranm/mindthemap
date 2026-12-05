import React, { useEffect, useState } from 'react';
import {
  Lock,
  Mail,
  ArrowRight,
  ShieldCheck,
  HardDrive,
  Tablet,
  Monitor,
  User,
  RefreshCw,
  LogOut,
} from 'lucide-react';
import {
  loginWithEmail,
  logoutSession,
  refreshVerificationStatus,
  registerWithEmail,
  requestPasswordReset,
  resendVerificationEmail,
} from '../lib/api';

interface LoginViewProps {
  needsVerification?: boolean;
  pendingEmail?: string | null;
  authError?: string | null;
}

export const LoginView: React.FC<LoginViewProps> = ({
  needsVerification = false,
  pendingEmail = null,
  authError = null,
}) => {
  const [mode, setMode] = useState<'login' | 'register' | 'reset'>('login');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(authError);
  const [info, setInfo] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setError(authError);
  }, [authError]);

  const handleQuickReset = async () => {
    const targetEmail = email.trim();
    if (!targetEmail) {
      setMode('reset');
      setError(null);
      return;
    }
    setError(null);
    setInfo(null);
    setLoading(true);
    try {
      await requestPasswordReset(targetEmail);
      setMode('reset');
      setInfo(
        `Wachtwoord-herstellink verzonden naar ${targetEmail}. Controleer ook uw spammap.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verzenden mislukt.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setLoading(true);
    try {
      if (mode === 'login') {
        await loginWithEmail(email, password);
      } else if (mode === 'register') {
        if (password.length < 8) {
          throw new Error('Het wachtwoord moet minimaal 8 tekens bevatten.');
        }
        await registerWithEmail(email, password, username);
        setInfo(
          'Account aangemaakt. Controleer uw inbox voor de verificatielink om het account te activeren.'
        );
      } else {
        await requestPasswordReset(email);
        setInfo(
          'Als dit e-mailadres bekend is, ontvangt u binnen enkele minuten een e-mail om uw wachtwoord opnieuw in te stellen.'
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Aanmelden mislukt.');
    } finally {
      setLoading(false);
    }
  };

  const handleCheckVerification = async () => {
    setError(null);
    setInfo(null);
    setLoading(true);
    try {
      const verified = await refreshVerificationStatus();
      if (!verified) {
        setInfo('Het e-mailadres is nog niet geverifieerd. Klik eerst op de link in de e-mail.');
      } else {
        window.location.reload();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Kon status niet controleren.');
    } finally {
      setLoading(false);
    }
  };

  const handleResendVerification = async () => {
    setError(null);
    setInfo(null);
    setLoading(true);
    try {
      await resendVerificationEmail();
      setInfo('Nieuwe verificatie-e-mail verzonden. Controleer ook uw spammap.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verzenden mislukt.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col justify-center px-4 py-10 sm:px-6 lg:px-8">
      <div className="mx-auto w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        {/* Left editorial overview */}
        <div className="lg:col-span-6 flex flex-col justify-between bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 sm:p-10">
          <div>
            <div className="text-sm font-semibold text-blue-600 dark:text-blue-400">DenkVeld</div>
            <h1 className="mt-3 text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-slate-100 text-balance">
              Mindmaps maken en bewaren op uw eigen apparaat
            </h1>
            <p className="mt-4 text-base text-slate-600 dark:text-slate-400 leading-relaxed">
              Ontworpen voor soepel werken met aanraking en Apple Pencil op iPad Pro én met muis en sneltoetsen op Windows 11.
            </p>

            <div className="mt-8 space-y-5 border-t border-slate-100 dark:border-slate-800 pt-6">
              <div className="flex items-start gap-3.5">
                <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0 text-slate-700 dark:text-slate-300">
                  <HardDrive className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Opslag op eigen apparaat & automatische back-up
                  </h2>
                  <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                    Projecten, afbeeldingen en PDF-bijlagen worden direct lokaal opgeslagen met automatische momentopnamen.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3.5">
                <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0 text-slate-700 dark:text-slate-300">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Firebase e-mailaanmelding & rollenbeheer
                  </h2>
                  <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                    Inloggen gebeurt rechtstreeks met e-mailadres en wachtwoord via Firebase Authentication, zonder Google-koppeling.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3.5">
                <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0 text-slate-700 dark:text-slate-300">
                  <div className="flex items-center gap-0.5">
                    <Tablet className="w-4 h-4" />
                    <Monitor className="w-4 h-4" />
                  </div>
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Geoptimaliseerd voor iPad Pro & Windows 11
                  </h2>
                  <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                    Ondersteunt knijpen-om-te-zoomen, aanraakknoppen van minimaal 44px en volledige toetsenbordsneltoetsen.
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-8 pt-6 border-t border-slate-100 dark:border-slate-800 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>Export: PDF, PNG, SVG, Markdown, JSON</span>
            <span aria-hidden="true">·</span>
            <span>Lokale IndexedDB-kluis + Firebase Auth</span>
          </div>
        </div>

        {/* Right sign-in / verification card */}
        <div className="lg:col-span-6 flex flex-col justify-center bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 sm:p-10">
          {needsVerification ? (
            <div className="max-w-md w-full mx-auto space-y-5">
              <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                Bevestig uw e-mailadres
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                U bent aangemeld als <span className="font-semibold text-slate-900 dark:text-slate-100">{pendingEmail}</span>. Klik op de verificatielink in uw e-mail om de werkruimte, rollen en cloudsynchronisatie te activeren.
              </p>

              {info && (
                <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 text-sm text-emerald-800 dark:text-emerald-300">
                  {info}
                </div>
              )}
              {error && (
                <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-sm text-red-700 dark:text-red-300">
                  {error}
                </div>
              )}

              <div className="space-y-2.5 pt-2">
                <button
                  type="button"
                  disabled={loading}
                  onClick={handleCheckVerification}
                  className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
                >
                  <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                  <span>Ik heb geverifieerd (vernieuwen)</span>
                </button>
                <button
                  type="button"
                  disabled={loading}
                  onClick={handleResendVerification}
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-sm font-medium cursor-pointer"
                >
                  Verificatiemail opnieuw versturen
                </button>
                <button
                  type="button"
                  onClick={() => logoutSession()}
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-xl text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 text-sm font-medium flex items-center justify-center gap-2 cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Uitloggen</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="max-w-md w-full mx-auto">
              <div className="flex items-center gap-1 p-1 mb-6 bg-slate-100 dark:bg-slate-800 rounded-xl">
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setError(null);
                    setInfo(null);
                  }}
                  className={`flex-1 min-h-[40px] rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                    mode === 'login'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Inloggen
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('register');
                    setError(null);
                    setInfo(null);
                  }}
                  className={`flex-1 min-h-[40px] rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                    mode === 'register'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Account aanmaken
                </button>
              </div>

              <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                {mode === 'login'
                  ? 'Aanmelden met e-mailadres'
                  : mode === 'register'
                    ? 'Nieuw e-mailaccount registreren'
                    : 'Wachtwoord opnieuw instellen'}
              </h2>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
                {mode === 'login'
                  ? 'Log in met uw e-mailadres en wachtwoord.'
                  : mode === 'register'
                    ? 'Maak uw account eenmalig aan met uw e-mailadres (voor Petran: petranmeertens.pm@gmail.com).'
                    : 'Vul uw e-mailadres in om een herstellink te ontvangen.'}
              </p>

              <form onSubmit={handleSubmit} className="mt-6 space-y-4">
                {mode === 'register' && (
                  <div>
                    <label
                      htmlFor="register-username"
                      className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      Gebruikersnaam
                    </label>
                    <div className="relative">
                      <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="register-username"
                        type="text"
                        required
                        minLength={2}
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        placeholder="Petran"
                        className="w-full min-h-[46px] pl-10 pr-4 py-2.5 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label
                    htmlFor="login-email"
                    className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    E-mailadres
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="login-email"
                      type="email"
                      autoComplete="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="petranmeertens.pm@gmail.com"
                      className="w-full min-h-[46px] pl-10 pr-4 py-2.5 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                </div>

                {mode !== 'reset' && (
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label
                        htmlFor="login-password"
                        className="block text-sm font-medium text-slate-700 dark:text-slate-300"
                      >
                        Wachtwoord
                      </label>
                      {mode === 'login' && (
                        <button
                          type="button"
                          onClick={() => {
                            setMode('reset');
                            setError(null);
                            setInfo(null);
                          }}
                          className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                        >
                          Wachtwoord vergeten?
                        </button>
                      )}
                    </div>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="login-password"
                        type="password"
                        autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                        required
                        minLength={6}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••••••"
                        className="w-full min-h-[46px] pl-10 pr-4 py-2.5 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                  </div>
                )}

                {error && (
                  <div
                    role="alert"
                    className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-sm text-red-700 dark:text-red-300 space-y-2.5"
                  >
                    <p>{error}</p>
                    {mode !== 'reset' && (
                      <div className="flex flex-wrap items-center gap-2 pt-0.5">
                        <button
                          type="button"
                          disabled={loading}
                          onClick={handleQuickReset}
                          className="text-xs font-semibold underline underline-offset-2 text-red-800 dark:text-red-200 hover:opacity-80 cursor-pointer"
                        >
                          {email.trim()
                            ? `Wachtwoord-herstellink sturen naar ${email.trim()}`
                            : 'Wachtwoord opnieuw instellen'}
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {info && (
                  <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 text-sm text-emerald-800 dark:text-emerald-300">
                    {info}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <span>
                    {loading
                      ? 'Bezig…'
                      : mode === 'login'
                        ? 'Inloggen'
                        : mode === 'register'
                          ? 'Account aanmaken'
                          : 'Herstellink versturen'}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </button>

                {mode === 'reset' && (
                  <button
                    type="button"
                    onClick={() => {
                      setMode('login');
                      setError(null);
                      setInfo(null);
                    }}
                    className="w-full min-h-[44px] text-sm font-medium text-slate-600 dark:text-slate-400 hover:underline cursor-pointer"
                  >
                    Terug naar inloggen
                  </button>
                )}
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
