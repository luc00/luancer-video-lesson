import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import {
  createHash,
  randomBytes,
  randomUUID,
  scryptSync,
  timingSafeEqual,
} from 'crypto';
import { WebSocketServer, WebSocket } from 'ws';

type UserRole = 'host' | 'student';

interface CommentMessage {
  id: string;
  author: string;
  role: UserRole;
  text: string;
  createdAt: number;
}

interface ClientSession {
  id: string;
  ws: WebSocket;
  roomId: string;
  role: UserRole;
  author: string;
  isHostAuthorized: boolean;
  hostToken: string | null;
}

interface RoomState {
  id: string;
  isLive: boolean;
  hostId: string | null;
  startedAt: number | null;
  lessonTitle: string;
  clients: Map<string, ClientSession>;
  comments: CommentMessage[];
}

interface StoredHostCredential {
  salt: string;
  hash: string;
}

interface HostSessionRecord {
  createdAt: number;
  expiresAt: number;
}

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const MAX_COMMENTS = 200;
const MAX_COMMENT_LENGTH = 500;
const MAX_AUTHOR_LENGTH = 40;
const MAX_LESSON_TITLE_LENGTH = 100;
const MIN_HOST_PASSWORD_LENGTH = 6;
const MAX_HOST_PASSWORD_LENGTH = 128;
const HOST_SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const RATE_LIMIT_MAX_ATTEMPTS = 12;

const DATA_DIR = path.resolve(process.cwd(), '.data');
const HOST_AUTH_FILE = path.join(DATA_DIR, 'host-auth.json');

const rooms = new Map<string, RoomState>();
const hostSessions = new Map<string, HostSessionRecord>();
const authRateLimits = new Map<string, { count: number; resetAt: number }>();

let claimedCredential: StoredHostCredential | null = loadClaimedCredential();

function loadClaimedCredential(): StoredHostCredential | null {
  try {
    if (!fs.existsSync(HOST_AUTH_FILE)) return null;
    const raw = fs.readFileSync(HOST_AUTH_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoredHostCredential>;
    if (
      typeof parsed.salt === 'string' &&
      parsed.salt.length >= 16 &&
      typeof parsed.hash === 'string' &&
      parsed.hash.length >= 32
    ) {
      return { salt: parsed.salt, hash: parsed.hash };
    }
  } catch {
    return null;
  }
  return null;
}

function saveClaimedCredential(credential: StoredHostCredential): void {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
    fs.writeFileSync(HOST_AUTH_FILE, JSON.stringify(credential), {
      encoding: 'utf8',
      mode: 0o600,
    });
  } catch {
    // Keep in-memory credential active if filesystem is read-only.
  }
}

function getEnvHostPassword(): string {
  const value = process.env.HOST_PASSWORD;
  return typeof value === 'string' ? value.trim() : '';
}

function getHostAuthStatus(): {
  configured: boolean;
  source: 'env' | 'claimed' | 'none';
} {
  if (getEnvHostPassword().length > 0) {
    return { configured: true, source: 'env' };
  }
  if (claimedCredential !== null) {
    return { configured: true, source: 'claimed' };
  }
  return { configured: false, source: 'none' };
}

function hashPasswordWithScrypt(password: string, saltHex?: string): StoredHostCredential {
  const salt = saltHex ?? randomBytes(16).toString('hex');
  const derived = scryptSync(password, salt, 64).toString('hex');
  return { salt, hash: derived };
}

function verifyPasswordConstantTime(candidate: string, expected: string): boolean {
  const candidateDigest = createHash('sha256').update(candidate, 'utf8').digest();
  const expectedDigest = createHash('sha256').update(expected, 'utf8').digest();
  return timingSafeEqual(candidateDigest, expectedDigest);
}

function verifyScryptCredential(candidate: string, stored: StoredHostCredential): boolean {
  const derived = scryptSync(candidate, stored.salt, 64);
  const storedBuffer = Buffer.from(stored.hash, 'hex');
  if (derived.length !== storedBuffer.length) return false;
  return timingSafeEqual(derived, storedBuffer);
}

function verifyHostPassword(password: string): boolean {
  const envPass = getEnvHostPassword();
  if (envPass.length > 0) {
    return verifyPasswordConstantTime(password, envPass);
  }
  if (claimedCredential !== null) {
    return verifyScryptCredential(password, claimedCredential);
  }
  return false;
}

function issueHostToken(): string {
  const now = Date.now();
  for (const [token, record] of hostSessions.entries()) {
    if (record.expiresAt <= now) {
      hostSessions.delete(token);
    }
  }
  const token = randomBytes(32).toString('hex');
  hostSessions.set(token, {
    createdAt: now,
    expiresAt: now + HOST_SESSION_TTL_MS,
  });
  return token;
}

function isHostTokenValid(token: unknown): token is string {
  if (typeof token !== 'string' || token.length < 32) return false;
  const record = hostSessions.get(token);
  if (!record) return false;
  if (record.expiresAt <= Date.now()) {
    hostSessions.delete(token);
    return false;
  }
  return true;
}

function extractBearerToken(req: express.Request): string | null {
  const authHeader = req.headers.authorization;
  if (typeof authHeader !== 'string') return null;
  const match = /^Bearer\s+(\S+)$/i.exec(authHeader.trim());
  return match ? match[1] : null;
}

function checkRateLimit(req: express.Request): boolean {
  const key = req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const entry = authRateLimits.get(key);
  if (!entry || entry.resetAt <= now) {
    authRateLimits.set(key, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return true;
  }
  if (entry.count >= RATE_LIMIT_MAX_ATTEMPTS) {
    return false;
  }
  entry.count += 1;
  return true;
}

function sanitizeRoomId(raw: unknown): string {
  if (typeof raw !== 'string') return 'corso-principale';
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 64);
  return cleaned.length > 0 ? cleaned : 'corso-principale';
}

function sanitizeAuthor(raw: unknown, role: UserRole): string {
  if (typeof raw !== 'string') return role === 'host' ? 'Docente' : 'Studente';
  const cleaned = raw.trim().replace(/\s+/g, ' ').slice(0, MAX_AUTHOR_LENGTH);
  return cleaned.length > 0 ? cleaned : role === 'host' ? 'Docente' : 'Studente';
}

function sanitizeLessonTitle(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().replace(/\s+/g, ' ').slice(0, MAX_LESSON_TITLE_LENGTH);
}

function getOrCreateRoom(roomId: string): RoomState {
  let room = rooms.get(roomId);
  if (!room) {
    room = {
      id: roomId,
      isLive: false,
      hostId: null,
      startedAt: null,
      lessonTitle: '',
      clients: new Map(),
      comments: [],
    };
    rooms.set(roomId, room);
  }
  return room;
}

function sendJson(ws: WebSocket, payload: unknown): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcast(room: RoomState, payload: unknown, excludeId?: string): void {
  const serialized = JSON.stringify(payload);
  for (const [id, client] of room.clients.entries()) {
    if (excludeId && id === excludeId) continue;
    if (client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(serialized);
    }
  }
}

function broadcastPresence(room: RoomState): void {
  broadcast(room, {
    type: 'presence:updated',
    roomId: room.id,
    isLive: room.isLive,
    hostId: room.hostId,
    startedAt: room.startedAt,
    lessonTitle: room.lessonTitle,
    viewerCount: room.clients.size,
  });
}

function sendRoomState(room: RoomState, session: ClientSession): void {
  sendJson(session.ws, {
    type: 'room:state',
    roomId: room.id,
    clientId: session.id,
    isLive: room.isLive,
    hostId: room.hostId,
    startedAt: room.startedAt,
    lessonTitle: room.lessonTitle,
    viewerCount: room.clients.size,
    comments: room.comments,
    isHostAuthorized: session.isHostAuthorized,
  });
}

function revokeHostTokenAcrossRooms(token: string): void {
  hostSessions.delete(token);
  for (const room of rooms.values()) {
    let presenceChanged = false;
    for (const client of room.clients.values()) {
      if (client.hostToken === token) {
        client.hostToken = null;
        client.isHostAuthorized = false;
        client.role = 'student';
        client.author = sanitizeAuthor(client.author, 'student');
        if (room.hostId === client.id) {
          room.isLive = false;
          room.hostId = null;
          room.startedAt = null;
          presenceChanged = true;
        }
        sendJson(client.ws, {
          type: 'host:auth:result',
          authorized: false,
        });
      }
    }
    if (presenceChanged) {
      broadcastPresence(room);
    }
  }
}

function leaveCurrentRoom(session: ClientSession): void {
  const room = rooms.get(session.roomId);
  if (!room) return;
  room.clients.delete(session.id);

  broadcast(room, {
    type: 'peer:left',
    peerId: session.id,
  });

  if (room.hostId === session.id) {
    room.isLive = false;
    room.hostId = null;
    room.startedAt = null;
  }

  if (room.clients.size === 0 && !room.isLive) {
    rooms.delete(room.id);
    return;
  }

  broadcastPresence(room);
}

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '16kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, rooms: rooms.size });
  });

  app.get('/api/host/status', (_req, res) => {
    res.json(getHostAuthStatus());
  });

  app.get('/api/host/verify', (req, res) => {
    const token = extractBearerToken(req);
    res.json({ valid: isHostTokenValid(token) });
  });

  app.post('/api/host/setup', (req, res) => {
    if (!checkRateLimit(req)) {
      res.status(429).json({ error: 'Troppi tentativi. Attendi un minuto e riprova.' });
      return;
    }

    if (getHostAuthStatus().configured) {
      res.status(409).json({ error: 'La password Host è già configurata.' });
      return;
    }

    const password =
      typeof req.body?.password === 'string' ? req.body.password.trim() : '';
    if (password.length < MIN_HOST_PASSWORD_LENGTH) {
      res.status(400).json({
        error: `La password deve contenere almeno ${MIN_HOST_PASSWORD_LENGTH} caratteri.`,
      });
      return;
    }
    if (password.length > MAX_HOST_PASSWORD_LENGTH) {
      res.status(400).json({ error: 'La password è troppo lunga.' });
      return;
    }

    const credential = hashPasswordWithScrypt(password);
    claimedCredential = credential;
    saveClaimedCredential(credential);

    const token = issueHostToken();
    res.status(201).json({ token, source: 'claimed' });
  });

  app.post('/api/host/login', (req, res) => {
    if (!checkRateLimit(req)) {
      res.status(429).json({ error: 'Troppi tentativi. Attendi un minuto e riprova.' });
      return;
    }

    if (!getHostAuthStatus().configured) {
      res.status(409).json({ error: 'Configura prima la password Host.' });
      return;
    }

    const password =
      typeof req.body?.password === 'string' ? req.body.password.trim() : '';
    if (!password || !verifyHostPassword(password)) {
      res.status(401).json({ error: 'Password Host non corretta.' });
      return;
    }

    const token = issueHostToken();
    res.json({ token });
  });

  app.post('/api/host/logout', (req, res) => {
    const token = extractBearerToken(req);
    if (token) {
      revokeHostTokenAcrossRooms(token);
    }
    res.json({ ok: true });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    const clientId = randomUUID();
    let session: ClientSession | null = null;

    ws.on('message', (rawData) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(rawData)) as Record<string, unknown>;
      } catch {
        return;
      }

      const type = typeof msg.type === 'string' ? msg.type : '';

      if (type === 'room:join') {
        const roomId = sanitizeRoomId(msg.roomId);
        const tokenValid = isHostTokenValid(msg.hostToken);
        const isHostAuthorized = tokenValid;
        const role: UserRole =
          isHostAuthorized && msg.role === 'host' ? 'host' : 'student';
        const author = sanitizeAuthor(msg.author, role);

        if (session) {
          leaveCurrentRoom(session);
        }

        const room = getOrCreateRoom(roomId);
        session = {
          id: clientId,
          ws,
          roomId,
          role,
          author,
          isHostAuthorized,
          hostToken: tokenValid ? (msg.hostToken as string) : null,
        };
        room.clients.set(clientId, session);

        sendRoomState(room, session);
        broadcastPresence(room);

        if (room.isLive && room.hostId && room.hostId !== clientId && role === 'student') {
          const host = room.clients.get(room.hostId);
          if (host) {
            sendJson(host.ws, {
              type: 'peer:joined',
              peerId: clientId,
              role,
            });
          }
        }
        return;
      }

      if (!session) return;
      const room = rooms.get(session.roomId);
      if (!room) return;

      if (type === 'host:auth') {
        const token = msg.token;
        if (isHostTokenValid(token)) {
          session.isHostAuthorized = true;
          session.hostToken = token;
          sendJson(ws, {
            type: 'host:auth:result',
            authorized: true,
          });
        } else {
          session.isHostAuthorized = false;
          session.hostToken = null;
          session.role = 'student';
          sendJson(ws, {
            type: 'host:auth:result',
            authorized: false,
            message: 'Sessione Host non valida o scaduta.',
          });
        }
        return;
      }

      if (type === 'host:logout') {
        const token = session.hostToken;
        if (token) {
          revokeHostTokenAcrossRooms(token);
        } else {
          session.isHostAuthorized = false;
          session.role = 'student';
          sendJson(ws, { type: 'host:auth:result', authorized: false });
        }
        return;
      }

      if (type === 'role:set') {
        const requestedRole: UserRole = msg.role === 'host' ? 'host' : 'student';
        if (requestedRole === 'host' && !session.isHostAuthorized) {
          sendJson(ws, {
            type: 'error',
            message: 'Accesso Host non autorizzato.',
          });
          return;
        }

        const previousRole = session.role;
        session.role = requestedRole;
        session.author = sanitizeAuthor(msg.author ?? session.author, requestedRole);

        if (
          previousRole === 'host' &&
          requestedRole === 'student' &&
          room.hostId === session.id
        ) {
          room.isLive = false;
          room.hostId = null;
          room.startedAt = null;
          broadcastPresence(room);
          return;
        }

        if (
          requestedRole === 'student' &&
          room.isLive &&
          room.hostId &&
          room.hostId !== session.id
        ) {
          const host = room.clients.get(room.hostId);
          if (host) {
            sendJson(host.ws, {
              type: 'peer:joined',
              peerId: session.id,
              role: requestedRole,
            });
          }
        }
        broadcastPresence(room);
        return;
      }

      if (type === 'lesson:title:set') {
        if (!session.isHostAuthorized) {
          sendJson(ws, {
            type: 'error',
            message: 'Solo l’host autorizzato può modificare il titolo della lezione.',
          });
          return;
        }
        room.lessonTitle = sanitizeLessonTitle(msg.lessonTitle);
        broadcastPresence(room);
        return;
      }

      if (type === 'live:start') {
        if (!session.isHostAuthorized || session.role !== 'host') {
          sendJson(ws, {
            type: 'error',
            message: 'Solo l’host autorizzato può avviare la diretta.',
          });
          return;
        }
        if (typeof msg.lessonTitle === 'string') {
          room.lessonTitle = sanitizeLessonTitle(msg.lessonTitle);
        }
        room.isLive = true;
        room.hostId = session.id;
        room.startedAt = Date.now();
        broadcastPresence(room);

        for (const peer of room.clients.values()) {
          if (peer.id !== session.id && peer.role === 'student') {
            sendJson(ws, {
              type: 'peer:joined',
              peerId: peer.id,
              role: peer.role,
            });
          }
        }
        return;
      }

      if (type === 'live:stop') {
        if (!session.isHostAuthorized) {
          sendJson(ws, {
            type: 'error',
            message: 'Solo l’host autorizzato può terminare la diretta.',
          });
          return;
        }
        if (room.hostId === session.id || session.role === 'host') {
          room.isLive = false;
          room.hostId = null;
          room.startedAt = null;
          broadcastPresence(room);
        }
        return;
      }

      if (type === 'comment:send') {
        const text = typeof msg.text === 'string' ? msg.text.trim() : '';
        if (!text || text.length > MAX_COMMENT_LENGTH) {
          sendJson(ws, {
            type: 'error',
            message: 'Messaggio non valido.',
          });
          return;
        }
        const incomingId =
          typeof msg.id === 'string' && msg.id.trim().length > 0 && msg.id.length <= 100
            ? msg.id.trim()
            : `c-${randomUUID()}`;

        if (room.comments.some((c) => c.id === incomingId)) {
          return;
        }

        // Prevent non-authorized clients from spoofing the Host/Docente role badge in comments.
        const commentRole: UserRole =
          session.isHostAuthorized && session.role === 'host' ? 'host' : 'student';
        const author = sanitizeAuthor(msg.author ?? session.author, commentRole);
        session.author = author;

        const comment: CommentMessage = {
          id: incomingId,
          author,
          role: commentRole,
          text,
          createdAt: Date.now(),
        };

        room.comments.push(comment);
        if (room.comments.length > MAX_COMMENTS) {
          room.comments = room.comments.slice(room.comments.length - MAX_COMMENTS);
        }

        broadcast(room, {
          type: 'comment:added',
          roomId: room.id,
          comment,
        });
        return;
      }

      if (type === 'rtc:offer') {
        if (!session.isHostAuthorized || session.role !== 'host') return;
        const targetId = typeof msg.targetId === 'string' ? msg.targetId : '';
        const target = room.clients.get(targetId);
        if (!target) return;
        sendJson(target.ws, {
          type,
          fromId: session.id,
          sdp: msg.sdp,
        });
        return;
      }

      if (type === 'rtc:answer' || type === 'rtc:ice-candidate') {
        const targetId = typeof msg.targetId === 'string' ? msg.targetId : '';
        const target = room.clients.get(targetId);
        if (!target) return;
        sendJson(target.ws, {
          type,
          fromId: session.id,
          sdp: msg.sdp,
          candidate: msg.candidate,
        });
      }
    });

    ws.on('close', () => {
      if (session) {
        leaveCurrentRoom(session);
        session = null;
      }
    });

    ws.on('error', () => {
      if (session) {
        leaveCurrentRoom(session);
        session = null;
      }
    });
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Live server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
