import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Lock, X } from 'lucide-react';
import { MAX_HOST_PASSWORD_LENGTH, validateHostPassword } from '../lib/liveRoom';

interface HostAuthModalProps {
  open: boolean;
  onClose: () => void;
  onAuthenticated: (token: string) => void;
}

export function HostAuthModal({ open, onClose, onAuthenticated }: HostAuthModalProps) {
  const [statusLoading, setStatusLoading] = useState(true);
  const [isConfigured, setIsConfigured] = useState(true);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setPassword('');
    setConfirmPassword('');
    setError(null);
    setStatusLoading(true);

    fetch('/api/host/status')
      .then((res) => res.json())
      .then((data: { configured?: boolean }) => {
        if (!active) return;
        setIsConfigured(Boolean(data.configured));
      })
      .catch(() => {
        if (!active) return;
        setError('Impossibile verificare lo stato di accesso.');
      })
      .finally(() => {
        if (!active) return;
        setStatusLoading(false);
        window.setTimeout(() => inputRef.current?.focus(), 20);
      });

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      active = false;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    if (!isConfigured) {
      const check = validateHostPassword(password, confirmPassword);
      if (!check.ok) {
        setError(check.error);
        return;
      }

      setSubmitting(true);
      try {
        const res = await fetch('/api/host/setup', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ password: check.password }),
        });
        const data = (await res.json()) as { token?: string; error?: string };
        if (!res.ok || !data.token) {
          if (res.status === 409) {
            setIsConfigured(true);
          }
          setError(data.error || 'Impossibile impostare la password Host.');
          return;
        }
        onAuthenticated(data.token);
        onClose();
      } catch {
        setError('Errore di connessione. Riprova.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (!password.trim()) {
      setError('Inserisci la password Host.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/host/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: password.trim() }),
      });
      const data = (await res.json()) as { token?: string; error?: string };
      if (!res.ok || !data.token) {
        setError(data.error || 'Password Host non corretta.');
        return;
      }
      onAuthenticated(data.token);
      onClose();
    } catch {
      setError('Errore di connessione. Riprova.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F1412]/35 px-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="host-auth-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="relative w-full max-w-sm rounded-[24px] border border-[#EAEFED] bg-white p-6 shadow-[0_24px_64px_rgba(15,20,18,0.16)] sm:p-7">
        <button
          type="button"
          onClick={onClose}
          aria-label="Chiudi"
          className="absolute right-4 top-4 flex h-8 w-8 items-center justify-center rounded-full text-[#6B7671] transition-colors hover:bg-[#F4F6F5] hover:text-[#0F1412] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F1412]"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>

        <div className="mb-5 flex h-11 w-11 items-center justify-center rounded-full bg-[#F4F6F5] text-[#0F1412]">
          <Lock className="h-5 w-5" aria-hidden="true" />
        </div>

        <h2
          id="host-auth-title"
          className="text-xl font-bold tracking-tight text-[#0F1412]"
        >
          {statusLoading
            ? 'Accesso Host'
            : isConfigured
              ? 'Accesso Host'
              : 'Imposta password Host'}
        </h2>

        <p className="mt-1.5 text-sm leading-relaxed text-[#5E6964]">
          {statusLoading
            ? 'Verifica configurazione...'
            : isConfigured
              ? 'Inserisci la password riservata al docente per sbloccare i controlli della diretta.'
              : 'Crea la tua password docente. Chi visita la pagina vedrà solo la vista Studente.'}
        </p>

        {!statusLoading && (
          <form onSubmit={handleSubmit} className="mt-5 flex flex-col gap-3.5" noValidate>
            <div>
              <label
                htmlFor="host-password-input"
                className="mb-1.5 block text-xs font-medium text-[#434D48]"
              >
                {isConfigured ? 'Password Host' : 'Nuova password'}
              </label>
              <input
                ref={inputRef}
                id="host-password-input"
                type="password"
                autoComplete={isConfigured ? 'current-password' : 'new-password'}
                maxLength={MAX_HOST_PASSWORD_LENGTH}
                value={password}
                onChange={(event) => {
                  setPassword(event.target.value);
                  if (error) setError(null);
                }}
                placeholder={isConfigured ? 'Inserisci password' : 'Almeno 6 caratteri'}
                className="min-h-11 w-full rounded-xl border border-[#E3E9E6] bg-[#F7F9F8] px-3.5 py-2.5 text-sm text-[#0F1412] placeholder:text-[#7D8882] outline-none transition-colors focus:border-[#0F1412] focus:bg-white"
              />
            </div>

            {!isConfigured && (
              <div>
                <label
                  htmlFor="host-password-confirm"
                  className="mb-1.5 block text-xs font-medium text-[#434D48]"
                >
                  Conferma password
                </label>
                <input
                  id="host-password-confirm"
                  type="password"
                  autoComplete="new-password"
                  maxLength={MAX_HOST_PASSWORD_LENGTH}
                  value={confirmPassword}
                  onChange={(event) => {
                    setConfirmPassword(event.target.value);
                    if (error) setError(null);
                  }}
                  placeholder="Ripeti password"
                  className="min-h-11 w-full rounded-xl border border-[#E3E9E6] bg-[#F7F9F8] px-3.5 py-2.5 text-sm text-[#0F1412] placeholder:text-[#7D8882] outline-none transition-colors focus:border-[#0F1412] focus:bg-white"
                />
              </div>
            )}

            {error && (
              <p role="alert" className="text-xs font-medium text-[#DC2626]">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="mt-1 inline-flex min-h-11 w-full items-center justify-center rounded-full bg-[#0F1412] px-5 py-2.5 text-sm font-semibold text-white shadow-[0_6px_18px_rgba(15,20,18,0.12)] transition-colors duration-150 hover:bg-[#222A27] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F1412] disabled:opacity-60"
            >
              {submitting
                ? 'Verifica...'
                : isConfigured
                  ? 'Accedi'
                  : 'Salva e accedi'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
