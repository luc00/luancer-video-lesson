import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Send } from 'lucide-react';
import {
  MAX_AUTHOR_LENGTH,
  MAX_COMMENT_LENGTH,
  formatMessageTime,
  validateCommentText,
  type CommentMessage,
} from '../lib/liveRoom';

interface CommentPanelProps {
  comments: CommentMessage[];
  authorName: string;
  onAuthorNameChange: (name: string) => void;
  onSendComment: (text: string) => void;
}

export function CommentPanel({
  comments,
  authorName,
  onAuthorNameChange,
  onSendComment,
}: CommentPanelProps) {
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [comments.length]);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const validation = validateCommentText(draft);
    if (!validation.ok) {
      setError(validation.error);
      return;
    }
    setError(null);
    onSendComment(validation.text);
    setDraft('');
  };

  return (
    <aside
      aria-label="Commenti in tempo reale"
      className="flex h-[420px] flex-col rounded-[22px] border border-[#EAEFED] bg-white shadow-[0_6px_24px_rgba(15,20,18,0.04)] lg:absolute lg:inset-0 lg:h-full"
    >
      <div className="flex items-center justify-between border-b border-[#F0F3F1] px-5 py-4">
        <h2 className="text-sm font-semibold text-[#0F1412]">Commenti</h2>
        <span className="font-mono text-xs text-[#6B7671] tabular-nums">
          {comments.length}
        </span>
      </div>

      <div
        className="live-comment-scroll flex-1 overflow-y-auto px-5 py-4"
        aria-live="polite"
        data-testid="comments-list"
      >
        {comments.length === 0 ? (
          <div className="flex h-full items-center justify-center text-center">
            <p className="max-w-[220px] text-sm text-[#6B7671]">
              Nessun messaggio ancora. Scrivi il primo commento per partecipare.
            </p>
          </div>
        ) : (
          <ul className="flex flex-col gap-4">
            {comments.map((comment) => {
              const showHostTag =
                comment.role === 'host' &&
                comment.author.trim().toLowerCase() !== 'host';
              const hostTagLabel =
                comment.author.trim().toLowerCase() === 'docente'
                  ? 'Host'
                  : 'Docente';
              return (
                <li key={comment.id} className="text-sm">
                  <div className="flex items-baseline gap-2">
                    <span className="font-semibold text-[#0F1412]">
                      {comment.author}
                    </span>
                    {showHostTag && (
                      <span className="text-xs font-medium text-[#DC2626]">
                        {hostTagLabel}
                      </span>
                    )}
                    <span className="ml-auto font-mono text-[11px] text-[#7B8580] tabular-nums">
                      {formatMessageTime(comment.createdAt)}
                    </span>
                  </div>
                  <p className="mt-0.5 break-words leading-relaxed text-[#434D48]">
                    {comment.text}
                  </p>
                </li>
              );
            })}
          </ul>
        )}
        <div ref={bottomRef} />
      </div>

      <form
        onSubmit={handleSubmit}
        className="border-t border-[#F0F3F1] px-4 py-3.5 sm:px-5"
        noValidate
      >
        <div className="mb-2.5 flex items-center gap-2">
          <label htmlFor="comment-author" className="shrink-0 text-xs text-[#6B7671]">
            Nome
          </label>
          <input
            id="comment-author"
            type="text"
            value={authorName}
            maxLength={MAX_AUTHOR_LENGTH}
            onChange={(event) => onAuthorNameChange(event.target.value)}
            placeholder="Il tuo nome"
            className="min-w-0 flex-1 rounded-full border border-transparent bg-[#F4F6F5] px-3 py-1 text-xs font-medium text-[#0F1412] outline-none transition-colors focus:border-[#CFD8D4] focus:bg-white"
          />
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="comment-input" className="sr-only">
            Scrivi un commento
          </label>
          <input
            id="comment-input"
            type="text"
            value={draft}
            maxLength={MAX_COMMENT_LENGTH}
            onChange={(event) => {
              setDraft(event.target.value);
              if (error) setError(null);
            }}
            placeholder="Scrivi un commento..."
            className="min-h-10 min-w-0 flex-1 rounded-full border border-[#E6ECE9] bg-[#F7F9F8] px-4 py-2 text-sm text-[#0F1412] placeholder:text-[#7D8882] outline-none transition-colors focus:border-[#0F1412] focus:bg-white"
          />
          <button
            type="submit"
            aria-label="Invia commento"
            className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full bg-[#0F1412] px-4 py-2 text-xs font-semibold text-white transition-colors duration-150 hover:bg-[#222A27] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F1412] sm:text-sm"
          >
            <Send className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Invia</span>
          </button>
        </div>

        {error && (
          <p role="alert" className="mt-1.5 px-2 text-xs text-[#DC2626]">
            {error}
          </p>
        )}
      </form>
    </aside>
  );
}
