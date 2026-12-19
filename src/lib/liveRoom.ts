export type UserRole = 'host' | 'student';

export interface CommentMessage {
  id: string;
  author: string;
  role: UserRole;
  text: string;
  createdAt: number;
}

export interface RoomStatePayload {
  roomId: string;
  clientId: string;
  isLive: boolean;
  hostId: string | null;
  startedAt: number | null;
  viewerCount: number;
  comments: CommentMessage[];
}

export interface PresencePayload {
  roomId: string;
  isLive: boolean;
  hostId: string | null;
  startedAt: number | null;
  viewerCount: number;
}

export interface MediaTrackLike {
  stop: () => void;
}

export interface MediaStreamLike {
  getTracks: () => MediaTrackLike[];
}

export const DEFAULT_ROOM_ID = 'corso-principale';
export const MAX_COMMENT_LENGTH = 500;
export const MAX_COMMENTS_STORED = 200;
export const MAX_AUTHOR_LENGTH = 40;
export const MAX_LESSON_TITLE_LENGTH = 100;

export function sanitizeLessonTitle(raw: string | null | undefined): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().replace(/\s+/g, ' ').slice(0, MAX_LESSON_TITLE_LENGTH);
}

export function sanitizeRoomId(raw: string | null | undefined): string {
  if (!raw) return DEFAULT_ROOM_ID;
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 64);
  return cleaned.length > 0 ? cleaned : DEFAULT_ROOM_ID;
}

export function getRoomIdFromSearch(search: string): string {
  const params = new URLSearchParams(search);
  return sanitizeRoomId(params.get('room'));
}

export const MIN_HOST_PASSWORD_LENGTH = 6;
export const MAX_HOST_PASSWORD_LENGTH = 128;

export function getDefaultRoleFromSearch(_search: string): UserRole {
  return 'student';
}

export function buildShareUrl(href: string, roomId: string): string {
  const safeRoom = sanitizeRoomId(roomId);
  try {
    const url = new URL(href);
    url.search = '';
    url.hash = '';
    if (safeRoom !== DEFAULT_ROOM_ID) {
      url.searchParams.set('room', safeRoom);
    }
    return url.toString();
  } catch {
    return safeRoom !== DEFAULT_ROOM_ID ? `?room=${encodeURIComponent(safeRoom)}` : '';
  }
}

export function validateHostPassword(
  password: string,
  confirmPassword?: string
): { ok: true; password: string } | { ok: false; error: string } {
  const trimmed = password.trim();
  if (trimmed.length < MIN_HOST_PASSWORD_LENGTH) {
    return {
      ok: false,
      error: `La password deve contenere almeno ${MIN_HOST_PASSWORD_LENGTH} caratteri.`,
    };
  }
  if (trimmed.length > MAX_HOST_PASSWORD_LENGTH) {
    return {
      ok: false,
      error: 'La password è troppo lunga.',
    };
  }
  if (confirmPassword !== undefined && trimmed !== confirmPassword.trim()) {
    return {
      ok: false,
      error: 'Le due password non coincidono.',
    };
  }
  return { ok: true, password: trimmed };
}

export function formatViewerCount(count: number): string {
  const safeCount = Number.isFinite(count) && count >= 0 ? Math.floor(count) : 0;
  return `${safeCount} online`;
}

export function formatDuration(startedAt: number | null, now: number): string {
  if (startedAt === null || !Number.isFinite(startedAt) || !Number.isFinite(now)) {
    return '00:00';
  }
  const totalSeconds = Math.max(0, Math.floor((now - startedAt) / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (value: number) => String(value).padStart(2, '0');
  if (hours > 0) {
    return `${hours}:${pad(minutes)}:${pad(seconds)}`;
  }
  return `${pad(minutes)}:${pad(seconds)}`;
}

export function formatMessageTime(timestamp: number): string {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return '--:--';
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

export function sanitizeAuthorName(raw: string, role: UserRole): string {
  const trimmed = raw.trim().replace(/\s+/g, ' ').slice(0, MAX_AUTHOR_LENGTH);
  if (trimmed.length > 0) return trimmed;
  return role === 'host' ? 'Docente' : 'Studente';
}

export function validateCommentText(
  raw: string
): { ok: true; text: string } | { ok: false; error: string } {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return { ok: false, error: 'Scrivi un messaggio prima di inviare.' };
  }
  if (trimmed.length > MAX_COMMENT_LENGTH) {
    return {
      ok: false,
      error: `Il messaggio non può superare ${MAX_COMMENT_LENGTH} caratteri.`,
    };
  }
  return { ok: true, text: trimmed };
}

export function appendUniqueComment(
  list: CommentMessage[],
  incoming: CommentMessage,
  max: number = MAX_COMMENTS_STORED
): CommentMessage[] {
  if (list.some((item) => item.id === incoming.id)) {
    return list;
  }
  const next = [...list, incoming];
  if (next.length > max) {
    return next.slice(next.length - max);
  }
  return next;
}

export function stopMediaTracks(stream: MediaStreamLike | null | undefined): number {
  if (!stream) return 0;
  const tracks = stream.getTracks();
  let stopped = 0;
  for (const track of tracks) {
    track.stop();
    stopped += 1;
  }
  return stopped;
}

export function getMediaErrorMessage(error: unknown): string {
  const name =
    typeof error === 'object' && error !== null && 'name' in error
      ? String((error as { name?: unknown }).name)
      : '';

  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return 'Permesso fotocamera o microfono negato. Abilita gli accessi nel browser per andare live.';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'Nessuna webcam o microfono trovato su questo dispositivo.';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'La webcam è già in uso da un’altra applicazione. Chiudila e riprova.';
  }
  if (name === 'OverconstrainedError') {
    return 'La risoluzione richiesta non è supportata dalla fotocamera.';
  }
  if (name === 'UnsupportedMediaError') {
    return 'Il browser non supporta l’accesso a fotocamera e microfono su questa connessione.';
  }
  return 'Impossibile avviare la fotocamera. Verifica i permessi e riprova.';
}

export function getWebSocketUrl(locationLike: { protocol: string; host: string }): string {
  const wsProtocol = locationLike.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${wsProtocol}//${locationLike.host}/ws`;
}

export function generateId(prefix: string): string {
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.randomUUID === 'function') {
    return `${prefix}-${globalThis.crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}
