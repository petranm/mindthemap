import React, { useState } from 'react';
import { Lock, Mail, ArrowRight, ShieldCheck, HardDrive, Tablet, Monitor } from 'lucide-react';
import { loginWithEmail } from '../lib/api';
import type { UserProfile } from '../types';

interface LoginViewProps {
  onSuccess: (user: UserProfile) => void;
}

export const LoginView: React.FC<LoginViewProps> = ({ onSuccess }) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const { user } = await loginWithEmail(email.trim(), password);
      onSuccess(user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Aanmelden mislukt.');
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
                    Eigen e-mailaccount & rollenbeheer
                  </h2>
                  <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                    Inloggen gebeurt rechtstreeks met e-mailadres en wachtwoord, zonder koppeling aan externe Google-accounts.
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
            <span>Lokale IndexedDB-kluis</span>
          </div>
        </div>

        {/* Right sign-in form */}
        <div className="lg:col-span-6 flex flex-col justify-center bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 sm:p-10">
          <div className="max-w-md w-full mx-auto">
            <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Aanmelden met e-mailadres
            </h2>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
              Gebruik uw geregistreerde e-mailadres en wachtwoord om uw werkruimte te openen.
            </p>

            <form onSubmit={handleSubmit} className="mt-7 space-y-5">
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
                    placeholder="naam@domein.nl"
                    className="w-full min-h-[46px] pl-10 pr-4 py-2.5 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="login-password"
                  className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Wachtwoord
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="login-password"
                    type="password"
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••••••"
                    className="w-full min-h-[46px] pl-10 pr-4 py-2.5 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              {error && (
                <div
                  role="alert"
                  className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-sm text-red-700 dark:text-red-300"
                >
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <span>{loading ? 'Bezig met aanmelden…' : 'Inloggen'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>

            <p className="mt-6 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Na het aanmelden kunt u in uw accountmenu altijd uw wachtwoord wijzigen. Nieuwe gebruikers worden aangemaakt via de beheermodule.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
