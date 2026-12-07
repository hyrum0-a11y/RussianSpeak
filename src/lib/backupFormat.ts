// Pure helpers for backup files, kept free of React Native imports so they can be unit-tested.

export const BACKUP_APP = 'RussianSpeak';
export const BACKUP_PREFIX = 'RussianSpeak-backup-';
/** Daily copies kept in the backup folder; older ones are deleted. */
export const KEEP_DAYS = 7;

/** Saved data that goes in a backup: everything except caches and this phone's backup-folder setting. */
export function isBackedUpKey(key: string): boolean {
  return key.startsWith('russianspeak:') && !key.startsWith('russianspeak:dict') && !key.startsWith('russianspeak:backup');
}

export type BackupFile = { app: typeof BACKUP_APP; version: 1; created: string; data: Record<string, string> };

export function makeBackup(pairs: readonly (readonly [string, string | null])[], now = new Date()): BackupFile {
  const data: Record<string, string> = {};
  for (const [k, v] of pairs) if (v != null && isBackedUpKey(k)) data[k] = v;
  return { app: BACKUP_APP, version: 1, created: now.toISOString(), data };
}

/** Read a backup file's text; throws a Russian message if it isn't one. */
export function parseBackup(text: string): BackupFile {
  let b: unknown;
  try {
    b = JSON.parse(text);
  } catch {
    throw new Error('Э́то не файл резе́рвной ко́пии RussianSpeak.');
  }
  const f = b as Partial<BackupFile> | null;
  if (!f || f.app !== BACKUP_APP || typeof f.data !== 'object' || f.data === null) {
    throw new Error('Э́то не файл резе́рвной ко́пии RussianSpeak.');
  }
  if (f.version !== 1) throw new Error('Ко́пия сде́лана бо́лее но́вой ве́рсией приложе́ния. Обнови́те приложе́ние.');
  const data: Record<string, string> = {};
  for (const [k, v] of Object.entries(f.data)) if (typeof v === 'string' && isBackedUpKey(k)) data[k] = v;
  return { app: BACKUP_APP, version: 1, created: String(f.created ?? ''), data };
}

/** A few counts to show before restoring, so you can tell which copy it is. */
export function summarize(b: BackupFile): { cards: number; words: number; songs: number } {
  const json = (k: string) => {
    try {
      return b.data[k] ? JSON.parse(b.data[k]) : null;
    } catch {
      return null;
    }
  };
  const p = json('russianspeak:v1');
  const songs = json('russianspeak:songs:v1');
  return {
    cards: p?.cards ? Object.keys(p.cards).length : 0,
    words: Array.isArray(p?.words) ? p.words.length : 0,
    songs: Array.isArray(songs) ? songs.length : 0,
  };
}

function pad(n: number) {
  return String(n).padStart(2, '0');
}

export function dayStamp(d = new Date()): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function backupFileName(d = new Date()): string {
  return `${BACKUP_PREFIX}${dayStamp(d)}.json`;
}

/** The file name at the end of a SAF content:// URI (its path is percent-encoded). */
export function nameFromUri(uri: string): string {
  const decoded = decodeURIComponent(uri);
  return decoded.slice(Math.max(decoded.lastIndexOf('/'), decoded.lastIndexOf(':')) + 1);
}

/** Daily backup files in a folder listing, newest first. Android may add " (1)" to a duplicate name. */
export function dailyBackups(uris: string[]): { uri: string; name: string; day: string }[] {
  const out: { uri: string; name: string; day: string }[] = [];
  for (const uri of uris) {
    const name = nameFromUri(uri);
    const m = /^RussianSpeak-backup-(\d{4}-\d{2}-\d{2})(?: \(\d+\))?\.json$/.exec(name);
    if (m) out.push({ uri, name, day: m[1] });
  }
  return out.sort((a, b) => (a.day === b.day ? a.name.length - b.name.length : b.day.localeCompare(a.day)));
}

/** Files to delete so only the newest KEEP_DAYS days remain. */
export function toPrune(uris: string[], keep = KEEP_DAYS): string[] {
  const days = new Set<string>();
  const del: string[] = [];
  for (const f of dailyBackups(uris)) {
    if (days.has(f.day) || days.size >= keep) {
      del.push(f.uri);
      continue;
    }
    days.add(f.day);
  }
  return del;
}
