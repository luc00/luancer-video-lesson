import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_ROOM_ID,
  MAX_COMMENT_LENGTH,
  appendUniqueComment,
  buildShareUrl,
  formatDuration,
  formatViewerCount,
  getDefaultRoleFromSearch,
  getMediaErrorMessage,
  getRoomIdFromSearch,
  getWebSocketUrl,
  MAX_LESSON_TITLE_LENGTH,
  sanitizeAuthorName,
  sanitizeLessonTitle,
  sanitizeRoomId,
  stopMediaTracks,
  validateCommentText,
  validateHostPassword,
  type CommentMessage,
} from './liveRoom';

test('sanitizeLessonTitle trims spaces and enforces max length', () => {
  assert.equal(sanitizeLessonTitle(null), '');
  assert.equal(sanitizeLessonTitle('   '), '');
  assert.equal(sanitizeLessonTitle('  Modulo   1: Introduzione  '), 'Modulo 1: Introduzione');
  assert.equal(
    sanitizeLessonTitle('a'.repeat(MAX_LESSON_TITLE_LENGTH + 25)).length,
    MAX_LESSON_TITLE_LENGTH
  );
});

test('sanitizeRoomId normalizes invalid strings and keeps valid slugs', () => {
  assert.equal(sanitizeRoomId(''), DEFAULT_ROOM_ID);
  assert.equal(sanitizeRoomId(null), DEFAULT_ROOM_ID);
  assert.equal(sanitizeRoomId('Corso JS 2026!!'), 'corso-js-2026');
  assert.equal(sanitizeRoomId('---modulo_1---'), 'modulo_1');
});

test('getRoomIdFromSearch parses room and getDefaultRoleFromSearch always defaults to student', () => {
  assert.equal(getRoomIdFromSearch('?room=Design-101&role=host'), 'design-101');
  assert.equal(getDefaultRoleFromSearch('?role=host'), 'student');
  assert.equal(getDefaultRoleFromSearch('?role=student'), 'student');
  assert.equal(getDefaultRoleFromSearch(''), 'student');
});

test('buildShareUrl generates a clean visitor link without host parameters', () => {
  const custom = buildShareUrl('https://example.com/aula?role=host#chat', 'React Live');
  assert.equal(custom, 'https://example.com/aula?room=react-live');
  const defaultRoom = buildShareUrl('https://example.com/?role=host', DEFAULT_ROOM_ID);
  assert.equal(defaultRoom, 'https://example.com/');
});

test('validateHostPassword checks min length and confirmation match', () => {
  assert.equal(validateHostPassword('12345').ok, false);
  assert.equal(validateHostPassword('sicura123', 'diversa').ok, false);
  const ok = validateHostPassword('  sicura123  ', 'sicura123');
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.password, 'sicura123');
  }
});

test('formatViewerCount formats online counter cleanly', () => {
  assert.equal(formatViewerCount(0), '0 online');
  assert.equal(formatViewerCount(1), '1 online');
  assert.equal(formatViewerCount(128), '128 online');
  assert.equal(formatViewerCount(-5), '0 online');
});

test('formatDuration handles minutes and hours', () => {
  assert.equal(formatDuration(null, 5000), '00:00');
  assert.equal(formatDuration(1000, 1000), '00:00');
  assert.equal(formatDuration(0, 65_000), '01:05');
  assert.equal(formatDuration(0, 3_665_000), '1:01:05');
  assert.equal(formatDuration(10_000, 5_000), '00:00');
});

test('sanitizeAuthorName falls back by role and trims extra spaces', () => {
  assert.equal(sanitizeAuthorName('   ', 'host'), 'Docente');
  assert.equal(sanitizeAuthorName('', 'student'), 'Studente');
  assert.equal(sanitizeAuthorName('  Marco   Rossi  ', 'student'), 'Marco Rossi');
});

test('validateCommentText enforces non-empty and max length', () => {
  assert.equal(validateCommentText('   ').ok, false);
  assert.equal(validateCommentText('a'.repeat(MAX_COMMENT_LENGTH + 1)).ok, false);
  const valid = validateCommentText('  Ottima spiegazione!  ');
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.text, 'Ottima spiegazione!');
  }
});

test('appendUniqueComment is idempotent and respects max capacity', () => {
  const msg1: CommentMessage = {
    id: 'c-1',
    author: 'Elena',
    role: 'student',
    text: 'Ciao!',
    createdAt: 1000,
  };
  const msg2: CommentMessage = {
    id: 'c-2',
    author: 'Docente',
    role: 'host',
    text: 'Benvenuti!',
    createdAt: 2000,
  };
  const msg3: CommentMessage = {
    id: 'c-3',
    author: 'Luca',
    role: 'student',
    text: 'Si sente bene',
    createdAt: 3000,
  };

  let list = appendUniqueComment([], msg1, 2);
  list = appendUniqueComment(list, msg1, 2); // duplicate ignored
  assert.equal(list.length, 1);

  list = appendUniqueComment(list, msg2, 2);
  list = appendUniqueComment(list, msg3, 2);
  assert.equal(list.length, 2);
  assert.deepEqual(
    list.map((m) => m.id),
    ['c-2', 'c-3']
  );
});

test('stopMediaTracks calls stop on every track and handles null stream', () => {
  assert.equal(stopMediaTracks(null), 0);
  let stoppedCount = 0;
  const mockStream = {
    getTracks: () => [
      { stop: () => { stoppedCount += 1; } },
      { stop: () => { stoppedCount += 1; } },
    ],
  };
  const result = stopMediaTracks(mockStream);
  assert.equal(result, 2);
  assert.equal(stoppedCount, 2);
});

test('getMediaErrorMessage returns clear Italian guidance per error name', () => {
  assert.match(getMediaErrorMessage({ name: 'NotAllowedError' }), /Permesso/);
  assert.match(getMediaErrorMessage({ name: 'NotFoundError' }), /Nessuna webcam/);
  assert.match(getMediaErrorMessage({ name: 'NotReadableError' }), /già in uso/);
});

test('getWebSocketUrl selects ws or wss matching page protocol', () => {
  assert.equal(
    getWebSocketUrl({ protocol: 'http:', host: 'localhost:3000' }),
    'ws://localhost:3000/ws'
  );
  assert.equal(
    getWebSocketUrl({ protocol: 'https:', host: 'aula.example.com' }),
    'wss://aula.example.com/ws'
  );
});
