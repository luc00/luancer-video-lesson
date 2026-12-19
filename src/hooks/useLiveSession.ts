import { useCallback, useEffect, useRef, useState } from 'react';
import {
  appendUniqueComment,
  generateId,
  getMediaErrorMessage,
  getRoomIdFromSearch,
  getWebSocketUrl,
  sanitizeAuthorName,
  sanitizeLessonTitle,
  stopMediaTracks,
  type CommentMessage,
  type UserRole,
} from '../lib/liveRoom';

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
};

function readStoredAuthor(role: UserRole): string {
  try {
    const saved = window.localStorage.getItem(`aula-live-author-${role}`);
    if (saved && saved.trim().length > 0) return saved.trim();
  } catch {
    // Ignore storage errors in restricted contexts.
  }
  return role === 'host' ? 'Docente' : 'Studente';
}

function storeAuthor(role: UserRole, value: string): void {
  try {
    window.localStorage.setItem(`aula-live-author-${role}`, value);
  } catch {
    // Ignore storage errors in restricted contexts.
  }
}

export function useLiveSession() {
  const [roomId] = useState<string>(() => getRoomIdFromSearch(window.location.search));
  // Every visitor enters strictly as Studente until authenticated as Host via server token.
  const [role, setRoleState] = useState<UserRole>('student');
  const [isHostAuthorized, setIsHostAuthorized] = useState(false);
  const [authorName, setAuthorNameState] = useState<string>(() =>
    readStoredAuthor('student')
  );
  const [isLive, setIsLive] = useState(false);
  const [isHostBroadcasting, setIsHostBroadcasting] = useState(false);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [lessonTitle, setLessonTitle] = useState('');
  const [viewerCount, setViewerCount] = useState(1);
  const [comments, setComments] = useState<CommentMessage[]>([]);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [isStarting, setIsStarting] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [isMicMuted, setIsMicMuted] = useState(false);
  const [isMirrored, setIsMirrored] = useState(true);
  const [isRemoteMuted, setIsRemoteMuted] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const hostTokenRef = useRef<string | null>(null); // Memory-only session token (never localStorage).
  const isHostAuthorizedRef = useRef<boolean>(false);
  const clientIdRef = useRef<string | null>(null);
  const hostIdRef = useRef<string | null>(null);
  const roleRef = useRef<UserRole>(role);
  const authorRef = useRef<string>(authorName);
  const lessonTitleRef = useRef<string>(lessonTitle);
  const isHostBroadcastingRef = useRef<boolean>(isHostBroadcasting);
  const localStreamRef = useRef<MediaStream | null>(null);
  const peerConnectionsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const studentPcRef = useRef<RTCPeerConnection | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const titleDebounceRef = useRef<number | null>(null);
  const unmountedRef = useRef(false);

  roleRef.current = role;
  authorRef.current = authorName;
  lessonTitleRef.current = lessonTitle;
  isHostAuthorizedRef.current = isHostAuthorized;
  isHostBroadcastingRef.current = isHostBroadcasting;

  const sendWs = useCallback((payload: Record<string, unknown>) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }, []);

  const closeAllHostPeers = useCallback(() => {
    for (const pc of peerConnectionsRef.current.values()) {
      pc.close();
    }
    peerConnectionsRef.current.clear();
  }, []);

  const closeStudentPeer = useCallback(() => {
    if (studentPcRef.current) {
      studentPcRef.current.close();
      studentPcRef.current = null;
    }
    setRemoteStream(null);
  }, []);

  const releaseLocalMedia = useCallback(() => {
    closeAllHostPeers();
    if (localStreamRef.current) {
      stopMediaTracks(localStreamRef.current);
      localStreamRef.current = null;
    }
    setLocalStream(null);
    setIsMicMuted(false);
    setIsHostBroadcasting(false);
  }, [closeAllHostPeers]);

  const createOfferForPeer = useCallback(
    async (peerId: string) => {
      const stream = localStreamRef.current;
      if (!stream || !isHostBroadcastingRef.current || !isHostAuthorizedRef.current) {
        return;
      }

      const existing = peerConnectionsRef.current.get(peerId);
      if (existing) {
        existing.close();
      }

      const pc = new RTCPeerConnection(RTC_CONFIG);
      peerConnectionsRef.current.set(peerId, pc);

      for (const track of stream.getTracks()) {
        pc.addTrack(track, stream);
      }

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          sendWs({
            type: 'rtc:ice-candidate',
            targetId: peerId,
            candidate: event.candidate,
          });
        }
      };

      pc.onconnectionstatechange = () => {
        if (
          pc.connectionState === 'failed' ||
          pc.connectionState === 'closed' ||
          pc.connectionState === 'disconnected'
        ) {
          pc.close();
          if (peerConnectionsRef.current.get(peerId) === pc) {
            peerConnectionsRef.current.delete(peerId);
          }
        }
      };

      try {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        sendWs({
          type: 'rtc:offer',
          targetId: peerId,
          sdp: pc.localDescription,
        });
      } catch {
        pc.close();
        peerConnectionsRef.current.delete(peerId);
      }
    },
    [sendWs]
  );

  const handleStudentOffer = useCallback(
    async (fromId: string, sdp: RTCSessionDescriptionInit) => {
      if (roleRef.current !== 'student') return;
      closeStudentPeer();

      const pc = new RTCPeerConnection(RTC_CONFIG);
      studentPcRef.current = pc;

      pc.ontrack = (event) => {
        const [stream] = event.streams;
        if (stream) {
          setRemoteStream(stream);
        }
      };

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          sendWs({
            type: 'rtc:ice-candidate',
            targetId: fromId,
            candidate: event.candidate,
          });
        }
      };

      try {
        await pc.setRemoteDescription(new RTCSessionDescription(sdp));
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        sendWs({
          type: 'rtc:answer',
          targetId: fromId,
          sdp: pc.localDescription,
        });
      } catch {
        closeStudentPeer();
      }
    },
    [closeStudentPeer, sendWs]
  );

  useEffect(() => {
    unmountedRef.current = false;
    let attempt = 0;

    const connect = () => {
      if (unmountedRef.current) return;
      const ws = new WebSocket(getWebSocketUrl(window.location));
      wsRef.current = ws;

      ws.onopen = () => {
        attempt = 0;
        const token = hostTokenRef.current;
        ws.send(
          JSON.stringify({
            type: 'room:join',
            roomId,
            role: token ? roleRef.current : 'student',
            hostToken: token || undefined,
            author: sanitizeAuthorName(authorRef.current, roleRef.current),
          })
        );

        if (
          token &&
          roleRef.current === 'host' &&
          isHostBroadcastingRef.current &&
          localStreamRef.current
        ) {
          ws.send(JSON.stringify({ type: 'live:start' }));
        }
      };

      ws.onmessage = (event) => {
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(String(event.data)) as Record<string, unknown>;
        } catch {
          return;
        }

        const type = typeof msg.type === 'string' ? msg.type : '';

        if (type === 'room:state') {
          if (typeof msg.clientId === 'string') {
            clientIdRef.current = msg.clientId;
          }
          hostIdRef.current = typeof msg.hostId === 'string' ? msg.hostId : null;
          const serverAuthorized = Boolean(msg.isHostAuthorized);
          setIsHostAuthorized(serverAuthorized);
          if (!serverAuthorized && roleRef.current === 'host') {
            releaseLocalMedia();
            setRoleState('student');
            setAuthorNameState(readStoredAuthor('student'));
          }
          const serverLive = Boolean(msg.isLive);
          setIsLive(serverLive);
          setStartedAt(typeof msg.startedAt === 'number' ? msg.startedAt : null);
          if (typeof msg.lessonTitle === 'string') {
            setLessonTitle(sanitizeLessonTitle(msg.lessonTitle));
          }
          if (typeof msg.viewerCount === 'number') {
            setViewerCount(msg.viewerCount);
          }
          if (Array.isArray(msg.comments)) {
            setComments((prev) => {
              let merged = prev;
              for (const item of msg.comments as CommentMessage[]) {
                if (item && typeof item.id === 'string') {
                  merged = appendUniqueComment(merged, item);
                }
              }
              return merged;
            });
          }
          if (!serverLive && roleRef.current === 'student') {
            closeStudentPeer();
          }
          return;
        }

        if (type === 'host:auth:result') {
          const authorized = Boolean(msg.authorized);
          setIsHostAuthorized(authorized);
          if (!authorized) {
            hostTokenRef.current = null;
            if (isHostBroadcastingRef.current) {
              releaseLocalMedia();
            }
            setRoleState('student');
            setAuthorNameState(readStoredAuthor('student'));
          }
          return;
        }

        if (type === 'presence:updated') {
          hostIdRef.current = typeof msg.hostId === 'string' ? msg.hostId : null;
          const serverLive = Boolean(msg.isLive);
          setIsLive(serverLive);
          setStartedAt(typeof msg.startedAt === 'number' ? msg.startedAt : null);
          if (typeof msg.lessonTitle === 'string') {
            setLessonTitle(sanitizeLessonTitle(msg.lessonTitle));
          }
          if (typeof msg.viewerCount === 'number') {
            setViewerCount(msg.viewerCount);
          }
          if (!serverLive) {
            closeStudentPeer();
            if (isHostBroadcastingRef.current && hostIdRef.current !== clientIdRef.current) {
              releaseLocalMedia();
            }
          }
          return;
        }

        if (type === 'comment:added') {
          const comment = msg.comment as CommentMessage | undefined;
          if (comment && typeof comment.id === 'string') {
            setComments((prev) => appendUniqueComment(prev, comment));
          }
          return;
        }

        if (type === 'peer:joined') {
          const peerId = typeof msg.peerId === 'string' ? msg.peerId : '';
          if (
            peerId &&
            isHostAuthorizedRef.current &&
            roleRef.current === 'host' &&
            isHostBroadcastingRef.current
          ) {
            void createOfferForPeer(peerId);
          }
          return;
        }

        if (type === 'peer:left') {
          const peerId = typeof msg.peerId === 'string' ? msg.peerId : '';
          const pc = peerConnectionsRef.current.get(peerId);
          if (pc) {
            pc.close();
            peerConnectionsRef.current.delete(peerId);
          }
          if (studentPcRef.current && peerId === hostIdRef.current) {
            closeStudentPeer();
          }
          return;
        }

        if (type === 'rtc:offer') {
          const fromId = typeof msg.fromId === 'string' ? msg.fromId : '';
          const sdp = msg.sdp as RTCSessionDescriptionInit | undefined;
          if (fromId && sdp) {
            void handleStudentOffer(fromId, sdp);
          }
          return;
        }

        if (type === 'rtc:answer') {
          const fromId = typeof msg.fromId === 'string' ? msg.fromId : '';
          const sdp = msg.sdp as RTCSessionDescriptionInit | undefined;
          const pc = peerConnectionsRef.current.get(fromId);
          if (pc && sdp) {
            void pc.setRemoteDescription(new RTCSessionDescription(sdp)).catch(() => {
              // Ignore stale answer.
            });
          }
          return;
        }

        if (type === 'rtc:ice-candidate') {
          const fromId = typeof msg.fromId === 'string' ? msg.fromId : '';
          const candidate = msg.candidate as RTCIceCandidateInit | undefined;
          if (!candidate) return;
          const pc =
            roleRef.current === 'host'
              ? peerConnectionsRef.current.get(fromId)
              : studentPcRef.current;
          if (pc) {
            void pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => {
              // Ignore late or incompatible ICE candidates.
            });
          }
        }
      };

      ws.onclose = () => {
        if (unmountedRef.current) return;
        const delay = Math.min(1000 * 2 ** attempt, 8000);
        attempt += 1;
        reconnectTimerRef.current = window.setTimeout(connect, delay);
      };
    };

    connect();

    const handleBeforeUnload = () => {
      releaseLocalMedia();
      closeStudentPeer();
    };
    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => {
      unmountedRef.current = true;
      window.removeEventListener('beforeunload', handleBeforeUnload);
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
      }
      if (titleDebounceRef.current !== null) {
        window.clearTimeout(titleDebounceRef.current);
      }
      releaseLocalMedia();
      closeStudentPeer();
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [closeStudentPeer, createOfferForPeer, handleStudentOffer, releaseLocalMedia, roomId]);

  const setRole = useCallback(
    (nextRole: UserRole) => {
      if (nextRole === roleRef.current) return;
      if (nextRole === 'host' && !isHostAuthorizedRef.current) return;

      if (nextRole === 'student' && isHostBroadcastingRef.current) {
        releaseLocalMedia();
        setIsLive(false);
        setStartedAt(null);
        sendWs({ type: 'live:stop' });
      }

      if (nextRole === 'host') {
        closeStudentPeer();
      }

      setMediaError(null);
      setRoleState(nextRole);
      const storedName = readStoredAuthor(nextRole);
      setAuthorNameState(storedName);
      sendWs({
        type: 'role:set',
        role: nextRole,
        author: sanitizeAuthorName(storedName, nextRole),
      });
    },
    [closeStudentPeer, releaseLocalMedia, sendWs]
  );

  const authenticateHost = useCallback(
    (token: string) => {
      hostTokenRef.current = token;
      isHostAuthorizedRef.current = true;
      setIsHostAuthorized(true);
      sendWs({ type: 'host:auth', token });
      const storedHostName = readStoredAuthor('host');
      setRoleState('host');
      setAuthorNameState(storedHostName);
      closeStudentPeer();
      setMediaError(null);
      sendWs({
        type: 'role:set',
        role: 'host',
        author: sanitizeAuthorName(storedHostName, 'host'),
      });
    },
    [closeStudentPeer, sendWs]
  );

  const logoutHost = useCallback(() => {
    const token = hostTokenRef.current;
    if (isHostBroadcastingRef.current) {
      releaseLocalMedia();
      setIsLive(false);
      setStartedAt(null);
      sendWs({ type: 'live:stop' });
    }
    hostTokenRef.current = null;
    isHostAuthorizedRef.current = false;
    setIsHostAuthorized(false);
    setRoleState('student');
    setMediaError(null);
    const storedStudentName = readStoredAuthor('student');
    setAuthorNameState(storedStudentName);
    sendWs({ type: 'host:logout' });

    if (token) {
      void fetch('/api/host/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => {
        // Ignore network errors on logout.
      });
    }
  }, [releaseLocalMedia, sendWs]);

  const updateLessonTitle = useCallback(
    (nextTitle: string, immediate = false) => {
      if (!isHostAuthorizedRef.current) return;
      setLessonTitle(nextTitle);
      if (titleDebounceRef.current !== null) {
        window.clearTimeout(titleDebounceRef.current);
        titleDebounceRef.current = null;
      }
      const sendUpdate = () => {
        sendWs({
          type: 'lesson:title:set',
          lessonTitle: sanitizeLessonTitle(nextTitle),
        });
      };
      if (immediate) {
        sendUpdate();
      } else {
        titleDebounceRef.current = window.setTimeout(sendUpdate, 250);
      }
    },
    [sendWs]
  );

  const startLive = useCallback(async () => {
    if (!isHostAuthorizedRef.current || roleRef.current !== 'host' || isStarting) return;
    setMediaError(null);

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function'
    ) {
      setMediaError(getMediaErrorMessage({ name: 'UnsupportedMediaError' }));
      return;
    }

    setIsStarting(true);
    let acquiredStream: MediaStream | null = null;
    try {
      acquiredStream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: true,
      });

      if (
        unmountedRef.current ||
        !isHostAuthorizedRef.current ||
        roleRef.current !== 'host'
      ) {
        stopMediaTracks(acquiredStream);
        return;
      }

      if (titleDebounceRef.current !== null) {
        window.clearTimeout(titleDebounceRef.current);
        titleDebounceRef.current = null;
      }
      const safeTitle = sanitizeLessonTitle(lessonTitleRef.current);
      setLessonTitle(safeTitle);
      localStreamRef.current = acquiredStream;
      setLocalStream(acquiredStream);
      setIsMicMuted(false);
      setIsHostBroadcasting(true);
      setIsLive(true);
      setStartedAt(Date.now());
      sendWs({ type: 'live:start', lessonTitle: safeTitle });
    } catch (error) {
      stopMediaTracks(acquiredStream);
      setMediaError(getMediaErrorMessage(error));
    } finally {
      setIsStarting(false);
    }
  }, [isStarting, sendWs]);

  const stopLive = useCallback(() => {
    releaseLocalMedia();
    setIsLive(false);
    setStartedAt(null);
    sendWs({ type: 'live:stop' });
  }, [releaseLocalMedia, sendWs]);

  const setAuthorName = useCallback((name: string) => {
    setAuthorNameState(name);
    storeAuthor(roleRef.current, name);
  }, []);

  const toggleMic = useCallback(() => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const audioTracks = stream.getAudioTracks();
    if (audioTracks.length === 0) return;
    const nextMuted = !isMicMuted;
    for (const track of audioTracks) {
      track.enabled = !nextMuted;
    }
    setIsMicMuted(nextMuted);
  }, [isMicMuted]);

  const toggleMirror = useCallback(() => {
    setIsMirrored((prev) => !prev);
  }, []);

  const toggleRemoteMute = useCallback(() => {
    setIsRemoteMuted((prev) => !prev);
  }, []);

  const sendComment = useCallback(
    (text: string) => {
      const id = generateId('c');
      const effectiveRole: UserRole =
        isHostAuthorizedRef.current && roleRef.current === 'host' ? 'host' : 'student';
      const author = sanitizeAuthorName(authorRef.current, effectiveRole);
      const optimistic: CommentMessage = {
        id,
        author,
        role: effectiveRole,
        text,
        createdAt: Date.now(),
      };
      setComments((prev) => appendUniqueComment(prev, optimistic));
      sendWs({
        type: 'comment:send',
        id,
        author,
        text,
      });
    },
    [sendWs]
  );

  const activeStream = role === 'host' && isHostAuthorized ? localStream : remoteStream;

  return {
    roomId,
    role,
    isHostAuthorized,
    authorName,
    isLive,
    startedAt,
    lessonTitle,
    viewerCount,
    comments,
    activeStream,
    isStarting,
    mediaError,
    isMicMuted,
    isMirrored,
    isRemoteMuted,
    setRole,
    authenticateHost,
    logoutHost,
    setAuthorName,
    updateLessonTitle,
    startLive,
    stopLive,
    toggleMic,
    toggleMirror,
    toggleRemoteMute,
    sendComment,
    dismissError: () => setMediaError(null),
  };
}
