import AsyncStorage from '@react-native-async-storage/async-storage';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { useEffect, useState } from 'react';
import {
  backupFileName,
  dailyBackups,
  dayStamp,
  isBackedUpKey,
  makeBackup,
  nameFromUri,
  parseBackup,
  toPrune,
  type BackupFile,
} from './backupFormat';
import { reloadProgress } from './storage';

export { summarize, type BackupFile } from './backupFormat';

const SAF = FileSystem.StorageAccessFramework;

/** Where the daily copies go. Files there stay on the phone even if the app is removed. */
export const BACKUP_FOLDER = 'Music/RussianSpeak';
const FOLDER_NAME = 'RussianSpeak';
// Open the folder picker in Music/RussianSpeak (Android falls back to its default if it doesn't exist yet).
const INITIAL_URI = 'content://com.android.externalstorage.documents/document/primary%3AMusic%2FRussianSpeak';

// This phone's backup setup. Not itself backed up: folder access belongs to this install.
const META_KEY = 'russianspeak:backup:v1';

export type BackupMeta = {
  /** The RussianSpeak folder the app may write to (Android's folder-access link). */
  dirUri?: string;
  /** When the last daily copy was saved. */
  last?: string;
  /** Why the last daily copy failed, if it did. */
  error?: string;
  /** The "back up your progress" banner on the home screen was answered. */
  offerDone?: boolean;
};

let meta: BackupMeta | null = null;
const listeners = new Set<(m: BackupMeta) => void>();

export async function getBackupMeta(): Promise<BackupMeta> {
  if (meta) return meta;
  try {
    meta = JSON.parse((await AsyncStorage.getItem(META_KEY)) ?? '{}') as BackupMeta;
  } catch {
    meta = {};
  }
  return meta;
}

async function setMeta(patch: Partial<BackupMeta>) {
  meta = { ...(await getBackupMeta()), ...patch };
  listeners.forEach((l) => l(meta!));
  await AsyncStorage.setItem(META_KEY, JSON.stringify(meta));
}

export function useBackupMeta(): BackupMeta | null {
  const [m, setM] = useState<BackupMeta | null>(meta);
  useEffect(() => {
    listeners.add(setM);
    getBackupMeta().then(setM);
    return () => {
      listeners.delete(setM);
    };
  }, []);
  return m;
}

export function dismissBackupOffer() {
  return setMeta({ offerDone: true });
}

/** Everything you'd lose if the app were removed: grades, Мои слова, own phrases, songs, texts, settings. */
export async function currentBackup(): Promise<BackupFile> {
  const keys = (await AsyncStorage.getAllKeys()).filter(isBackedUpKey);
  return makeBackup(await AsyncStorage.multiGet(keys));
}

/** Replace everything saved on this phone with a backup's contents. */
export async function applyBackup(b: BackupFile) {
  const old = (await AsyncStorage.getAllKeys()).filter(isBackedUpKey);
  await AsyncStorage.multiRemove(old);
  await AsyncStorage.multiSet(Object.entries(b.data));
  await reloadProgress();
}

// ---- The RussianSpeak folder ----

/**
 * Ask Android for access to the backup folder. Picking Music (or anywhere else) is fine too:
 * the app makes a RussianSpeak folder inside it. Returns false if you cancelled.
 */
export async function chooseBackupFolder(): Promise<boolean> {
  const perm = await SAF.requestDirectoryPermissionsAsync(INITIAL_URI);
  if (!perm.granted) return false;
  const tree = perm.directoryUri;
  let dir = tree;
  if (nameFromUri(tree) !== FOLDER_NAME) {
    const children = await SAF.readDirectoryAsync(tree);
    dir = children.find((c) => nameFromUri(c) === FOLDER_NAME) ?? (await SAF.makeDirectoryAsync(tree, FOLDER_NAME));
  }
  await setMeta({ dirUri: dir, error: undefined, offerDone: true });
  return true;
}

let running: Promise<void> | null = null;

/**
 * Save today's copy to the backup folder and delete copies older than a week.
 * Without `refresh`, does nothing if today's copy already exists.
 */
export function autoBackup(refresh = false): Promise<void> {
  running ??= (async () => {
    const m = await getBackupMeta();
    if (!m.dirUri) return;
    if (!refresh && m.last && dayStamp(new Date(m.last)) === dayStamp()) return;
    try {
      const files = await SAF.readDirectoryAsync(m.dirUri);
      const name = backupFileName();
      // Android doesn't always shorten a file it rewrites, so replace today's file instead.
      for (const f of dailyBackups(files)) {
        if (f.name === name) await FileSystem.deleteAsync(f.uri, { idempotent: true });
      }
      const uri = await SAF.createFileAsync(m.dirUri, name, 'application/json');
      await FileSystem.writeAsStringAsync(uri, JSON.stringify(await currentBackup()));
      for (const old of toPrune(await SAF.readDirectoryAsync(m.dirUri))) {
        await FileSystem.deleteAsync(old, { idempotent: true }).catch(() => {});
      }
      await setMeta({ last: new Date().toISOString(), error: undefined });
    } catch (e) {
      await setMeta({ error: e instanceof Error ? e.message : String(e) });
    }
  })().finally(() => {
    running = null;
  });
  return running;
}

/** The newest copy in the backup folder, or null if there isn't one. */
export async function latestFolderBackup(): Promise<BackupFile | null> {
  const m = await getBackupMeta();
  if (!m.dirUri) return null;
  const newest = dailyBackups(await SAF.readDirectoryAsync(m.dirUri))[0];
  return newest ? parseBackup(await FileSystem.readAsStringAsync(newest.uri)) : null;
}

// ---- Share and restore by hand ----

/** Send a backup file through the share sheet (Google Drive, email, …). */
export async function shareBackup() {
  const uri = `${FileSystem.cacheDirectory}${backupFileName()}`;
  await FileSystem.writeAsStringAsync(uri, JSON.stringify(await currentBackup()));
  await Sharing.shareAsync(uri, { mimeType: 'application/json', dialogTitle: 'RussianSpeak', UTI: 'public.json' });
}

/** Pick a backup file (from Drive, Downloads, …). Returns null if you cancelled. */
export async function pickBackupFile(): Promise<BackupFile | null> {
  // Any type: Drive and email apps don't always label .json files as JSON.
  const res = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true });
  if (res.canceled || !res.assets?.[0]) return null;
  return parseBackup(await FileSystem.readAsStringAsync(res.assets[0].uri));
}

/** "7.12.2026" */
export function ruDate(iso: string): string {
  const d = new Date(iso);
  return isNaN(d.getTime()) ? '?' : `${d.getDate()}.${d.getMonth() + 1}.${d.getFullYear()}`;
}
