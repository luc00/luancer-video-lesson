import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  Check,
  FlipHorizontal2,
  Mic,
  MicOff,
  Pencil,
  Square,
  Users,
  Video,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  MAX_LESSON_TITLE_LENGTH,
  formatDuration,
  formatViewerCount,
  type UserRole,
} from '../lib/liveRoom';

interface LiveStageProps {
  role: UserRole;
  lessonTitle: string;
  stream: MediaStream | null;
  startedAt: number | null;
  viewerCount: number;
  isMicMuted: boolean;
  isMirrored: boolean;
  isRemoteMuted: boolean;
  onUpdateLessonTitle: (title: string, immediate?: boolean) => void;
  onToggleMic: () => void;
  onToggleMirror: () => void;
  onToggleRemoteMute: () => void;
  onEndLive: () => void;
}

export function LiveStage({
  role,
  lessonTitle,
  stream,
  startedAt,
  viewerCount,
  isMicMuted,
  isMirrored,
  isRemoteMuted,
  onUpdateLessonTitle,
  onToggleMic,
  onToggleMirror,
  onToggleRemoteMute,
  onEndLive,
}: LiveStageProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const titleInputRef = useRef<HTMLInputElement | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [hasVideoTrack, setHasVideoTrack] = useState(false);
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(lessonTitle);

  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    if (!isEditingTitle) {
      setTitleDraft(lessonTitle);
    }
  }, [lessonTitle, isEditingTitle]);

  useEffect(() => {
    if (isEditingTitle) {
      window.setTimeout(() => titleInputRef.current?.focus(), 10);
    }
  }, [isEditingTitle]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    if (video.srcObject !== stream) {
      video.srcObject = stream;
    }

    if (stream) {
      setHasVideoTrack(stream.getVideoTracks().length > 0);
      void video.play().catch(() => {
        // Autoplay might be deferred until user interaction for unmuted student video.
      });
    } else {
      setHasVideoTrack(false);
    }

    return () => {
      if (video.srcObject === stream) {
        video.srcObject = null;
      }
    };
  }, [stream]);

  const effectiveMuted = role === 'host' ? true : isRemoteMuted;
  const shouldMirror = role === 'host' && isMirrored;
  const cleanTitle = lessonTitle.trim();

  const handleSaveTitle = (event?: FormEvent<HTMLFormElement>) => {
    event?.preventDefault();
    onUpdateLessonTitle(titleDraft, true);
    setIsEditingTitle(false);
  };

  return (
    <section aria-label="Video in diretta" className="flex flex-col gap-4">
      <div className="relative aspect-video w-full overflow-hidden rounded-[22px] bg-[#0E1211] shadow-[0_20px_55px_rgba(15,20,18,0.12)] ring-1 ring-[#0F1412]/5">
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted={effectiveMuted}
          data-testid="live-video"
          data-mirrored={shouldMirror ? 'true' : 'false'}
          className={`h-full w-full object-cover transition-transform duration-150 ${
            shouldMirror ? '-scale-x-100' : 'scale-x-100'
          }`}
        />

        {!hasVideoTrack && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#141817] px-6 text-center text-[#EAEFED]">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-white/10">
              <Video className="h-5 w-5 text-white/80" aria-hidden="true" />
            </div>
            <p className="max-w-xs text-sm font-medium text-white/90">
              {role === 'host'
                ? 'In attesa del flusso dalla webcam...'
                : 'Connessione al video del docente in corso...'}
            </p>
          </div>
        )}

        <div className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-black/50 to-transparent" />

        <div className="absolute left-3.5 top-3.5 flex items-center sm:left-4 sm:top-4">
          <span
            data-testid="live-badge"
            className="inline-flex items-center gap-1.5 rounded-full bg-[#DC2626] px-3 py-1 text-xs font-bold tracking-wider text-white shadow-[0_4px_14px_rgba(220,38,38,0.35)]"
          >
            <span
              className="animate-live-dot h-2 w-2 rounded-full bg-white"
              aria-hidden="true"
            />
            <span>LIVE</span>
          </span>
        </div>

        <div className="absolute right-3.5 top-3.5 sm:right-4 sm:top-4">
          <img
            src="/assets/aistudio/Luancer_profili_social_80e33bab.jpg"
            alt="Luancer and Co."
            className="h-9 w-9 rounded-full object-cover shadow-md ring-2 ring-white/90 sm:h-10 sm:w-10"
          />
        </div>

        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/40 to-transparent" />
      </div>

      {(cleanTitle || role === 'host') && (
        <div className="px-1">
          {role === 'host' && isEditingTitle ? (
            <form onSubmit={handleSaveTitle} className="flex items-center gap-2">
              <label htmlFor="live-lesson-title-input" className="sr-only">
                Titolo della lezione
              </label>
              <input
                ref={titleInputRef}
                id="live-lesson-title-input"
                type="text"
                maxLength={MAX_LESSON_TITLE_LENGTH}
                value={titleDraft}
                onChange={(event) => setTitleDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Escape') {
                    setTitleDraft(lessonTitle);
                    setIsEditingTitle(false);
                  }
                }}
                placeholder="Titolo della lezione..."
                className="min-h-10 min-w-0 flex-1 rounded-full border border-[#0F1412] bg-white px-4 py-1.5 text-sm font-medium text-[#0F1412] outline-none sm:text-base"
              />
              <button
                type="submit"
                aria-label="Salva titolo"
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#0F1412] text-white transition-colors hover:bg-[#222A27]"
              >
                <Check className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="Annulla modifica titolo"
                onClick={() => {
                  setTitleDraft(lessonTitle);
                  setIsEditingTitle(false);
                }}
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#E3E9E6] bg-white text-[#606B66] transition-colors hover:bg-[#F4F6F5] hover:text-[#0F1412]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </form>
          ) : (
            <div className="flex items-center justify-between gap-3">
              {cleanTitle ? (
                <h1
                  data-testid="live-lesson-title"
                  className="text-lg font-bold tracking-tight text-[#0F1412] text-balance sm:text-xl"
                >
                  {cleanTitle}
                </h1>
              ) : (
                <button
                  type="button"
                  onClick={() => setIsEditingTitle(true)}
                  className="text-sm font-medium text-[#6B7671] transition-colors hover:text-[#0F1412]"
                >
                  + Aggiungi titolo della lezione
                </button>
              )}

              {role === 'host' && cleanTitle && (
                <button
                  type="button"
                  onClick={() => setIsEditingTitle(true)}
                  aria-label="Modifica titolo della lezione"
                  title="Modifica titolo"
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[#6B7671] transition-colors hover:bg-[#F4F6F5] hover:text-[#0F1412] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F1412]"
                >
                  <Pencil className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </div>
          )}
        </div>
      )}

      <div className="flex flex-col gap-3 rounded-2xl border border-[#EAEFED] bg-white px-4 py-3 shadow-[0_6px_24px_rgba(15,20,18,0.04)] sm:flex-row sm:items-center sm:justify-between sm:px-5">
        <div className="flex items-center gap-3 text-sm text-[#434D48]">
          <span className="inline-flex items-center gap-2 font-medium text-[#0F1412]">
            <Users className="h-4 w-4 text-[#6B7671]" aria-hidden="true" />
            <span className="font-mono tabular-nums" data-testid="viewer-count">
              {formatViewerCount(viewerCount)}
            </span>
          </span>
          <span aria-hidden="true" className="text-[#CBD4CF]">
            ·
          </span>
          <span className="font-mono text-xs text-[#606B66] tabular-nums sm:text-sm">
            {formatDuration(startedAt, now)}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {role === 'host' ? (
            <>
              <button
                type="button"
                onClick={onToggleMic}
                aria-pressed={isMicMuted}
                aria-label={isMicMuted ? 'Microfono muto' : 'Microfono'}
                className={`inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-semibold transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F1412] sm:flex-initial sm:gap-2 sm:px-3.5 sm:text-sm ${
                  isMicMuted
                    ? 'border-[#FECACA] bg-[#FEF2F2] text-[#991B1B] hover:bg-[#FEE2E2]'
                    : 'border-[#E3E9E6] bg-white text-[#0F1412] hover:bg-[#F4F6F5]'
                }`}
              >
                {isMicMuted ? (
                  <>
                    <MicOff className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="sm:hidden">Muto</span>
                    <span className="hidden sm:inline">Microfono muto</span>
                  </>
                ) : (
                  <>
                    <Mic className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="sm:hidden">Mic</span>
                    <span className="hidden sm:inline">Microfono</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={onToggleMirror}
                aria-pressed={isMirrored}
                className={`inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-semibold transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F1412] sm:flex-initial sm:gap-2 sm:px-3.5 sm:text-sm ${
                  isMirrored
                    ? 'border-[#CED7D3] bg-[#F1F5F3] text-[#0F1412] hover:bg-[#E6ECE9]'
                    : 'border-[#E3E9E6] bg-white text-[#606B66] hover:bg-[#F4F6F5] hover:text-[#0F1412]'
                }`}
              >
                <FlipHorizontal2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Specchia</span>
              </button>

              <button
                type="button"
                onClick={onEndLive}
                aria-label="Termina live"
                className="inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-[#DC2626] px-3.5 py-1.5 text-xs font-semibold text-white shadow-[0_6px_18px_rgba(220,38,38,0.22)] transition-all duration-150 hover:bg-[#B91C1C] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#DC2626] sm:flex-initial sm:gap-2 sm:px-4 sm:text-sm"
              >
                <Square className="h-3.5 w-3.5 shrink-0 fill-current" aria-hidden="true" />
                <span className="sm:hidden">Termina</span>
                <span className="hidden sm:inline">Termina live</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onToggleRemoteMute}
              aria-pressed={isRemoteMuted}
              className={`inline-flex min-h-9 items-center gap-2 whitespace-nowrap rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F1412] sm:text-sm ${
                isRemoteMuted
                  ? 'border-[#FECACA] bg-[#FEF2F2] text-[#991B1B] hover:bg-[#FEE2E2]'
                  : 'border-[#E3E9E6] bg-white text-[#0F1412] hover:bg-[#F4F6F5]'
              }`}
            >
              {isRemoteMuted ? (
                <>
                  <VolumeX className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Audio muto</span>
                </>
              ) : (
                <>
                  <Volume2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Audio attivo</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
