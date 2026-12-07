import { useState } from 'react';
import { Alert, StyleSheet } from 'react-native';
import {
  applyBackup,
  autoBackup,
  BACKUP_FOLDER,
  chooseBackupFolder,
  latestFolderBackup,
  pickBackupFile,
  ruDate,
  shareBackup,
  summarize,
  useBackupMeta,
  type BackupFile,
} from '../lib/backup';
import { Button, colors, hint, T } from './ui';

function oops(e: unknown) {
  Alert.alert('Не получи́лось', e instanceof Error ? e.message : String(e));
}

/** Show what's in a backup and replace this phone's progress with it if you agree. */
export function confirmRestore(b: BackupFile): Promise<boolean> {
  const n = summarize(b);
  return new Promise((resolve) =>
    Alert.alert(
      'Восстанови́ть прогре́сс?',
      `Ко́пия от ${ruDate(b.created)}.\nКа́рточек: ${n.cards}, слов: ${n.words}, пе́сен: ${n.songs}.\n\nТепе́решний прогре́сс на э́том телефо́не бу́дет заменён.`,
      [
        { text: 'Отме́на', style: 'cancel', onPress: () => resolve(false) },
        {
          text: 'Восстанови́ть',
          style: 'destructive',
          onPress: async () => {
            try {
              await applyBackup(b);
              hint('Progress restored');
              Alert.alert('Гото́во', 'Прогре́сс восстано́влен.');
              resolve(true);
            } catch (e) {
              oops(e);
              resolve(false);
            }
          },
        },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    ),
  );
}

/** Restore from the newest copy in the backup folder (asks for the folder first if needed). */
export async function restoreFromFolder(): Promise<boolean> {
  try {
    if (!(await chooseBackupFolder())) return false;
    const b = await latestFolderBackup();
    if (!b) {
      Alert.alert('Ко́пий нет', `В па́пке ${BACKUP_FOLDER} нет резе́рвных ко́пий. Тепе́рь приложе́ние бу́дет сохраня́ть их туда́ ка́ждый день.`);
      await autoBackup(true);
      return false;
    }
    return await confirmRestore(b);
  } catch (e) {
    oops(e);
    return false;
  }
}

export async function restoreFromFile(): Promise<boolean> {
  try {
    const b = await pickBackupFile();
    return b ? await confirmRestore(b) : false;
  } catch (e) {
    oops(e);
    return false;
  }
}

/** Settings card: daily copies to the RussianSpeak folder, share a copy, restore. */
export function BackupCard() {
  const m = useBackupMeta();
  const [busy, setBusy] = useState(false);
  const run = (fn: () => Promise<unknown>) => async () => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      oops(e);
    } finally {
      setBusy(false);
    }
  };
  if (!m) return null;

  return (
    <>
      <T style={styles.h} en="Backup">Резе́рвная ко́пия</T>
      {m.dirUri ? (
        <T
          style={styles.body}
          en={`Every day the app saves a copy of your progress in ${BACKUP_FOLDER} and keeps the last 7. They stay even if you remove the app.`}
        >
          Ка́ждый день приложе́ние сохраня́ет ко́пию прогре́сса в па́пку {BACKUP_FOLDER} и храни́т после́дние 7. Они́ оста́нутся, да́же е́сли удали́ть приложе́ние.
        </T>
      ) : (
        <T
          style={styles.body}
          en={`Daily copies are off. Choose the Music folder (or Music/RussianSpeak) and the app will save a copy there every day. It stays even if you remove the app.`}
        >
          Автокопи́рование вы́ключено. Вы́берите па́пку Music (и́ли Music/RussianSpeak), и приложе́ние бу́дет сохраня́ть туда́ ко́пию ка́ждый день. Она́ оста́нется, да́же е́сли удали́ть приложе́ние.
        </T>
      )}
      {m.last ? (
        <T style={styles.body} en={`Last copy: ${ruDate(m.last)}`}>После́дняя ко́пия: {ruDate(m.last)}</T>
      ) : null}
      {m.error ? (
        <T style={[styles.body, { color: colors.again }]} en={`The last copy failed: ${m.error}. Try choosing the folder again.`}>
          Ко́пия не сохрани́лась: {m.error}. Попро́буйте вы́брать па́пку сно́ва.
        </T>
      ) : null}
      {m.dirUri ? (
        <Button label="💾 Сохрани́ть ко́пию сейча́с" en="Save a copy now" disabled={busy} style={{ flex: 0 }} onPress={run(async () => {
          await autoBackup(true);
          hint('Saved');
        })} />
      ) : null}
      <Button
        label={m.dirUri ? '📁 Смени́ть па́пку' : '📁 Вы́брать па́пку'}
        en={m.dirUri ? 'Change folder' : 'Choose folder'}
        variant={m.dirUri ? 'outline' : 'solid'}
        disabled={busy}
        style={{ flex: 0 }}
        onPress={run(async () => {
          if (await chooseBackupFolder()) await autoBackup(true);
        })}
      />
      <Button label="📤 Отпра́вить ко́пию…" en="Send a copy (Google Drive, email…)" variant="outline" disabled={busy} style={{ flex: 0 }} onPress={run(shareBackup)} />
      <Button label="📥 Восстанови́ть из па́пки" en={`Restore the newest copy in ${BACKUP_FOLDER}`} variant="outline" disabled={busy} style={{ flex: 0 }} onPress={run(restoreFromFolder)} />
      <Button label="📥 Восстанови́ть из фа́йла…" en="Restore from a file (Drive, Downloads…)" variant="outline" disabled={busy} style={{ flex: 0 }} onPress={run(restoreFromFile)} />
    </>
  );
}

const styles = StyleSheet.create({
  h: { fontSize: 18, fontWeight: '700', color: colors.text },
  body: { color: colors.muted },
});
