import assert from 'node:assert/strict';
import { test } from 'node:test';
import { backupFileName, dailyBackups, makeBackup, nameFromUri, parseBackup, summarize, toPrune } from './backupFormat.ts';

const dir = 'content://com.android.externalstorage.documents/tree/primary%3AMusic/document/primary%3AMusic%2FRussianSpeak%2F';

test('backup keeps progress and songs, skips caches and the folder setting', () => {
  const b = makeBackup([
    ['russianspeak:v1', JSON.stringify({ cards: { a: {}, b: {} }, words: [{ word: 'дом' }] })],
    ['russianspeak:songs:v1', '[{"id":"1"}]'],
    ['russianspeak:dict4:дом', '{}'],
    ['russianspeak:backup:v1', '{}'],
    ['other', 'x'],
  ]);
  assert.deepEqual(Object.keys(b.data).sort(), ['russianspeak:songs:v1', 'russianspeak:v1']);
  const back = parseBackup(JSON.stringify(b));
  assert.deepEqual(summarize(back), { cards: 2, words: 1, songs: 1 });
});

test('parseBackup rejects other files', () => {
  assert.throws(() => parseBackup('hello'));
  assert.throws(() => parseBackup('{"app":"Other","data":{}}'));
  assert.throws(() => parseBackup('{"app":"RussianSpeak","version":2,"data":{}}'));
});

test('file names and pruning', () => {
  assert.equal(backupFileName(new Date(2026, 11, 7)), 'RussianSpeak-backup-2026-12-07.json');
  assert.equal(nameFromUri(`${dir}RussianSpeak-backup-2026-12-07.json`), 'RussianSpeak-backup-2026-12-07.json');
  const uris = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => `${dir}RussianSpeak-backup-2026-12-0${d}.json`);
  uris.push(`${dir}RussianSpeak-backup-2026-12-09%20(1).json`, `${dir}song.mp3`);
  assert.equal(dailyBackups(uris)[0].day, '2026-12-09');
  const del = toPrune(uris);
  assert.equal(del.length, 3); // the duplicate of the 9th, the 1st and the 2nd
  assert.ok(del.some((u) => u.includes('12-01')) && del.some((u) => u.includes('12-02')) && del.some((u) => u.includes('(1)')));
});
