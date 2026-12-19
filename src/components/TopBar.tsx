import { Check, Lock, LogOut, Share2 } from 'lucide-react';
import type { UserRole } from '../lib/liveRoom';

interface TopBarProps {
  role: UserRole;
  isHostAuthorized: boolean;
  onRoleChange: (nextRole: UserRole) => void;
  onOpenHostLogin: () => void;
  onLogoutHost: () => void;
  onShare: () => void;
  shareCopied: boolean;
}

export function TopBar({
  role,
  isHostAuthorized,
  onRoleChange,
  onOpenHostLogin,
  onLogoutHost,
  onShare,
  shareCopied,
}: TopBarProps) {
  return (
    <header className="sticky top-0 z-20 border-b border-[#EDF0EE] bg-white/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-4 px-4 sm:h-[72px] sm:gap-8 sm:px-8">
        <div className="flex shrink-0 items-center">
          <img
            src="/assets/aistudio/Luancer_profili_social_80e33bab.jpg"
            alt="Luancer and Co."
            className="h-10 w-10 rounded-full object-cover shadow-[0_2px_10px_rgba(15,20,18,0.08)] sm:h-11 sm:w-11"
          />
        </div>

        {isHostAuthorized && (
          <div
            role="group"
            aria-label="Modalità aula"
            className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-[#EAEFED] bg-[#F4F6F5] p-1"
          >
            <button
              type="button"
              onClick={() => onRoleChange('host')}
              aria-pressed={role === 'host'}
              className={`min-h-8 whitespace-nowrap rounded-full px-3.5 py-1 text-xs font-semibold transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F1412] sm:px-4 sm:text-sm ${
                role === 'host'
                  ? 'bg-white text-[#0F1412] shadow-[0_1px_3px_rgba(15,20,18,0.08)]'
                  : 'text-[#606B66] hover:text-[#0F1412]'
              }`}
            >
              Host
            </button>
            <button
              type="button"
              onClick={() => onRoleChange('student')}
              aria-pressed={role === 'student'}
              className={`min-h-8 whitespace-nowrap rounded-full px-3.5 py-1 text-xs font-semibold transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F1412] sm:px-4 sm:text-sm ${
                role === 'student'
                  ? 'bg-white text-[#0F1412] shadow-[0_1px_3px_rgba(15,20,18,0.08)]'
                  : 'text-[#606B66] hover:text-[#0F1412]'
              }`}
            >
              Studente
            </button>
          </div>
        )}

        <div className="flex shrink-0 items-center gap-2">
          {isHostAuthorized ? (
            <button
              type="button"
              onClick={onLogoutHost}
              aria-label="Esci da Host"
              title="Esci da Host"
              className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#EAEFED] bg-white text-[#606B66] transition-colors duration-150 hover:bg-[#F4F6F5] hover:text-[#0F1412] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F1412]"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenHostLogin}
              aria-label="Accesso host"
              title="Accesso host"
              className="inline-flex h-10 w-10 items-center justify-center rounded-full text-[#8B9690] transition-colors duration-150 hover:bg-[#F4F6F5] hover:text-[#0F1412] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F1412]"
            >
              <Lock className="h-4 w-4" aria-hidden="true" />
            </button>
          )}

          <button
            type="button"
            onClick={onShare}
            className={`inline-flex min-h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-full px-4 py-2 text-xs font-semibold transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F1412] sm:px-5 sm:text-sm ${
              shareCopied
                ? 'bg-[#176554] text-white shadow-[0_4px_14px_rgba(23,101,84,0.22)]'
                : 'bg-[#0F1412] text-white shadow-[0_4px_14px_rgba(15,20,18,0.12)] hover:bg-[#222A27]'
            }`}
          >
            {shareCopied ? (
              <>
                <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Link copiato</span>
              </>
            ) : (
              <>
                <Share2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Condividi</span>
              </>
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
