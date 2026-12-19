import { useCallback, useEffect, useRef, useState } from 'react';
import { CommentPanel } from './components/CommentPanel';
import { HostAuthModal } from './components/HostAuthModal';
import { LiveStage } from './components/LiveStage';
import { OfflineStage } from './components/OfflineStage';
import { TopBar } from './components/TopBar';
import { useLiveSession } from './hooks/useLiveSession';
import { buildShareUrl } from './lib/liveRoom';

async function copyTextToClipboard(text: string): Promise<boolean> {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to execCommand fallback for restricted iframe permissions.
    }
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', 'true');
    textarea.style.position = 'fixed';
    textarea.style.left = '-9999px';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export default function App() {
  const session = useLiveSession();
  const [shareCopied, setShareCopied] = useState(false);
  const [hostModalOpen, setHostModalOpen] = useState(false);
  const copiedTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
      }
    };
  }, []);

  const handleShare = useCallback(async () => {
    const shareUrl = buildShareUrl(window.location.href, session.roomId);

    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'Luancer and Co.',
          text: session.lessonTitle.trim() || 'Partecipa al corso online in diretta',
          url: shareUrl,
        });
        return;
      } catch (error) {
        const name =
          typeof error === 'object' && error !== null && 'name' in error
            ? String((error as { name?: unknown }).name)
            : '';
        if (name === 'AbortError') {
          return;
        }
        // Fallback to clipboard if share API fails or is blocked in iframe.
      }
    }

    const copied = await copyTextToClipboard(shareUrl);
    if (copied) {
      setShareCopied(true);
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
      }
      copiedTimerRef.current = window.setTimeout(() => {
        setShareCopied(false);
      }, 2500);
    }
  }, [session.roomId, session.lessonTitle]);

  const effectiveRole = session.isHostAuthorized ? session.role : 'student';

  return (
    <div
      className="flex min-h-dvh flex-col bg-white text-[#0F1412]"
      data-live-state={session.isLive ? 'live' : 'offline'}
      data-role={effectiveRole}
    >
      <TopBar
        role={effectiveRole}
        isHostAuthorized={session.isHostAuthorized}
        onRoleChange={session.setRole}
        onOpenHostLogin={() => setHostModalOpen(true)}
        onLogoutHost={session.logoutHost}
        onShare={() => void handleShare()}
        shareCopied={shareCopied}
      />

      {!session.isLive ? (
        <OfflineStage
          role={effectiveRole}
          lessonTitle={session.lessonTitle}
          viewerCount={session.viewerCount}
          isStarting={session.isStarting}
          mediaError={session.mediaError}
          onLessonTitleChange={session.updateLessonTitle}
          onStartLive={() => void session.startLive()}
          onDismissError={session.dismissError}
        />
      ) : (
        <main className="mx-auto flex w-full max-w-[1440px] flex-1 items-start bg-white px-4 py-6 sm:px-8 sm:py-8">
          <div className="grid w-full grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_360px] lg:items-stretch lg:gap-6">
            <div className="min-w-0">
              <LiveStage
                role={effectiveRole}
                lessonTitle={session.lessonTitle}
                stream={session.activeStream}
                startedAt={session.startedAt}
                viewerCount={session.viewerCount}
                isMicMuted={session.isMicMuted}
                isMirrored={session.isMirrored}
                isRemoteMuted={session.isRemoteMuted}
                onUpdateLessonTitle={session.updateLessonTitle}
                onToggleMic={session.toggleMic}
                onToggleMirror={session.toggleMirror}
                onToggleRemoteMute={session.toggleRemoteMute}
                onEndLive={session.stopLive}
              />
            </div>

            <div className="min-w-0 lg:relative lg:min-h-[420px]">
              <CommentPanel
                comments={session.comments}
                authorName={session.authorName}
                onAuthorNameChange={session.setAuthorName}
                onSendComment={session.sendComment}
              />
            </div>
          </div>
        </main>
      )}

      <HostAuthModal
        open={hostModalOpen}
        onClose={() => setHostModalOpen(false)}
        onAuthenticated={session.authenticateHost}
      />
    </div>
  );
}
