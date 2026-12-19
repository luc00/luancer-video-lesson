import { AlertCircle, Radio, RotateCcw, Users } from 'lucide-react';
import { formatViewerCount, type UserRole } from '../lib/liveRoom';

interface OfflineStageProps {
  role: UserRole;
  viewerCount: number;
  isStarting: boolean;
  mediaError: string | null;
  onStartLive: () => void;
  onDismissError: () => void;
}

export function OfflineStage({
  role,
  viewerCount,
  isStarting,
  mediaError,
  onStartLive,
  onDismissError,
}: OfflineStageProps) {
  return (
    <main className="flex flex-1 items-center justify-center bg-white px-4 py-14 sm:px-8">
      <section
        aria-labelledby="offline-heading"
        className="flex w-full max-w-md flex-col items-center text-center"
      >
        <div className="mb-8 rounded-full bg-white p-1.5 shadow-[0_20px_50px_rgba(15,20,18,0.09)] ring-1 ring-[#EAEFED]">
          <img
            src="/assets/aistudio/Luancer_profili_social_80e33bab.jpg"
            alt="Luancer and Co."
            className="h-28 w-28 rounded-full object-cover sm:h-32 sm:w-32"
          />
        </div>

        <h1
          id="offline-heading"
          className="text-4xl font-bold tracking-[-0.03em] text-[#0F1412] sm:text-5xl"
        >
          Offline
        </h1>

        <p className="mt-4 max-w-sm text-sm leading-relaxed text-[#5E6964] sm:text-base">
          {role === 'host'
            ? 'La diretta è spenta. Fotocamera e microfono sono disattivati finché non avvii la lezione.'
            : 'Il docente non è in diretta al momento. Attendi qui l’avvio della lezione.'}
        </p>

        <div className="mt-5 flex items-center gap-2 text-sm text-[#5E6964]">
          <Users className="h-4 w-4 text-[#74807A]" aria-hidden="true" />
          <span className="font-mono tabular-nums">{formatViewerCount(viewerCount)}</span>
        </div>

        {role === 'host' && mediaError && (
          <div
            role="alert"
            className="mt-7 flex w-full items-start gap-3 rounded-2xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3.5 text-left text-sm text-[#991B1B]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#DC2626]" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="leading-snug">{mediaError}</p>
              <button
                type="button"
                onClick={onDismissError}
                className="mt-2 text-xs font-semibold text-[#7F1D1D] underline underline-offset-2 hover:text-[#450A0A]"
              >
                Chiudi avviso
              </button>
            </div>
          </div>
        )}

        {role === 'host' && (
          <div className="mt-9 flex items-center gap-3">
            <button
              type="button"
              onClick={onStartLive}
              disabled={isStarting}
              className="inline-flex min-h-12 items-center gap-2.5 whitespace-nowrap rounded-full bg-[#DC2626] px-7 py-3 text-sm font-semibold text-white shadow-[0_10px_28px_rgba(220,38,38,0.24)] transition-all duration-150 hover:bg-[#B91C1C] hover:shadow-[0_12px_32px_rgba(220,38,38,0.3)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#DC2626] disabled:opacity-60"
            >
              {mediaError ? (
                <RotateCcw className="h-4 w-4 shrink-0" aria-hidden="true" />
              ) : (
                <Radio className="h-4 w-4 shrink-0" aria-hidden="true" />
              )}
              <span>
                {isStarting ? 'Avvio camera...' : mediaError ? 'Riprova ad andare live' : 'Vai live'}
              </span>
            </button>
          </div>
        )}
      </section>
    </main>
  );
}
