import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Linking, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { allPhrases } from '../data/phrases';
import { lookUp, lookUpEnglish, titleFor, wiktionaryUrl, type Entry } from '../lib/dictionary';
import type { EnglishSense } from '../lib/wiktionary';
import { speakRu } from '../lib/speech';
import { saveWord, useProgress } from '../lib/storage';
import { dictKey, markWord, wordList } from '../lib/wiktionary';
import { colors, hint, T } from '../components/ui';
import { AskAI } from '../components/AskAI';
import { Words } from '../components/Words';
import { lexicon } from '../lib/lexicon';

type Row = { word: string; key: string; lookup?: boolean };

export default function Dictionary() {
  const [p] = useProgress();
  const params = useLocalSearchParams<{ q?: string }>();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const custom = p?.custom;

  const words = useMemo(() => wordList(allPhrases(custom).map((x) => x.ru)), [custom]);

  // Opened from the press-and-hold popup: show that word straight away.
  useEffect(() => {
    const w = typeof params.q === 'string' ? params.q.trim() : '';
    if (!w) return;
    const k = dictKey(w);
    setQ(w);
    setOpen(words.some((x) => x.key === k) ? k : `lookup:${k}`);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.q]);

  const rows: Row[] = useMemo(() => {
    const k = dictKey(q);
    if (!k) return words;
    const starts = words.filter((w) => w.key.startsWith(k));
    const contains = words.filter((w) => !w.key.startsWith(k) && w.key.includes(k));
    const exact = words.some((w) => w.key === k);
    const typed = q.trim().toLowerCase();
    return [...(exact || !/[а-яё]/i.test(typed) ? [] : [{ word: typed, key: `lookup:${k}`, lookup: true }]), ...starts, ...contains];
  }, [q, words]);

  return (
    <View style={{ flex: 1 }}>
      <View style={styles.searchWrap}>
        <TextInput
          style={styles.search}
          placeholder="По́иск слова́…"
          value={q}
          onChangeText={(t) => {
            setQ(t);
            setOpen(null);
          }}
          autoCapitalize="none"
          autoCorrect={false}
          clearButtonMode="while-editing"
        />
        <Text style={styles.count}>
          {q ? `${rows.filter((r) => !r.lookup).length} из ${words.length}` : `${words.length} слов из ва́ших ка́рточек · и́ли найди́те любо́е сло́во`}
        </Text>
      </View>
      <FlatList
        data={rows}
        keyExtractor={(r) => r.key}
        keyboardShouldPersistTaps="handled"
        initialNumToRender={30}
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40 }}
        renderItem={({ item }) => (
          <WordRow
            row={item}
            open={open === item.key}
            onPress={() => setOpen(open === item.key ? null : item.key)}
            onPick={(w) => {
              const k = dictKey(w);
              setQ(w);
              setOpen(words.some((x) => x.key === k) ? k : `lookup:${k}`);
            }}
          />
        )}
        ListEmptyComponent={<T style={styles.empty} en="Nothing found.">Ничего́ не на́йдено.</T>}
      />
    </View>
  );
}

function WordRow({ row, open, onPress, onPick }: { row: Row; open: boolean; onPress: () => void; onPick: (w: string) => void }) {
  return (
    <View style={[styles.row, open && styles.rowOpen]}>
      <Pressable onPress={onPress} style={styles.rowHead}>
        <Text style={styles.word}>{row.lookup ? `🔎 «${row.word}»` : row.word}</Text>
        <Pressable onPress={() => speakRu(row.word)} hitSlop={10}>
          <Text style={styles.speak}>🔊</Text>
        </Pressable>
      </Pressable>
      {open ? <Definition word={row.word} onPick={onPick} /> : null}
    </View>
  );
}

function Definition({ word, onPick }: { word: string; onPick: (w: string) => void }) {
  const [entry, setEntry] = useState<Entry | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    setError(null);
    lookUp(word)
      .then((e) => live && setEntry(e))
      .catch((e) => live && setError(String(e?.message ?? e)));
    return () => {
      live = false;
    };
  }, [word, attempt]);

  if (error) {
    return (
      <View style={{ gap: 8 }}>
        <T style={styles.muted} en="Can't reach the dictionary. Check your internet.">Нет свя́зи со словарём. Прове́рьте интерне́т.</T>
        <Text style={styles.errorDetail}>({error})</Text>
        <View style={styles.chips}>
          <Pressable onPress={() => setAttempt((n) => n + 1)} onLongPress={() => hint('Try again')} style={styles.chip}>
            <Text style={styles.chipText}>↻ Ещё раз</Text>
          </Pressable>
          <Pressable onPress={() => Linking.openURL(wiktionaryUrl(titleFor(word)))} onLongPress={() => hint('Open in the browser')} style={styles.chip}>
            <Text style={styles.chipText}>Откры́ть в бра́узере ↗</Text>
          </Pressable>
        </View>
      </View>
    );
  }
  if (!entry) return <ActivityIndicator color={colors.primary} style={{ marginVertical: 8 }} />;

  if (!entry.found) {
    // The offline dictionary knows most word forms (шла → идти), so offer those first.
    let known: string[] = [];
    try {
      known = (lexicon().find(word)?.senses ?? []).map((x) => x.lemma.replace(/\u0301/g, ''));
    } catch {}
    const suggestions = [...new Set([...known, ...entry.suggestions])].filter((x) => x !== titleFor(word)).slice(0, 8);
    return (
      <View style={{ gap: 8 }}>
        <T style={styles.muted} en={suggestions.length ? 'This is probably a form of a word. Maybe:' : 'No entry.'}>
          {suggestions.length ? 'Э́то, наве́рное, фо́рма слова́. Мо́жет быть:' : 'Статьи́ нет.'}
        </T>
        <View style={styles.chips}>
          {suggestions.map((s) => (
            <Pressable key={s} onPress={() => onPick(s)} style={styles.chip}>
              <Text style={styles.chipText}>{s}</Text>
            </Pressable>
          ))}
        </View>
      </View>
    );
  }

  return (
    <View style={{ gap: 6 }}>
      {entry.title !== titleFor(word) ? <Text style={styles.muted}>{entry.title}</Text> : null}
      {entry.meanings.map((m, i) => (
        <Words key={i} style={styles.meaning} text={`${i + 1}. ${m}`} />
      ))}
      <English title={entry.title} />
      <SaveWord title={entry.title} meanings={entry.meanings} examples={entry.examples} phrases={entry.phrases} />
      <AskAI text={word} />
      <Pressable onPress={() => Linking.openURL(wiktionaryUrl(entry.title))} hitSlop={6}>
        <Text style={styles.source}>Викисло́варь ↗</Text>
      </Pressable>
    </View>
  );
}

/** English meanings under the Russian ones (from the English Wiktionary). */
function English({ title }: { title: string }) {
  const [senses, setSenses] = useState<EnglishSense[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    setSenses(null);
    setFailed(false);
    lookUpEnglish(title)
      .then((s) => live && setSenses(s))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [title]);
  if (failed) return <Text style={styles.enMuted}>English: couldn't load.</Text>;
  if (!senses) return <ActivityIndicator color={colors.muted} size="small" style={{ alignSelf: 'flex-start' }} />;
  if (!senses.length) return <Text style={styles.enMuted}>No English entry.</Text>;
  return (
    <View style={styles.enBox}>
      <Text style={styles.enHead}>🇬🇧 English</Text>
      {senses.map((s, i) => (
        <Text key={i} style={styles.enText}>
          {s.pos ? <Text style={styles.enPos}>{s.pos.toLowerCase()} · </Text> : null}
          {s.text}
        </Text>
      ))}
    </View>
  );
}

/** "＋ В мои́ сло́ва": keep the word with example sentences from Викисло́варь and from your cards. */
function SaveWord({ title, meanings, examples, phrases }: { title: string; meanings: string[]; examples: string[]; phrases: string[] }) {
  const [p] = useProgress();
  if (!p) return null;
  const saved = p.words.some((w) => w.word === title);
  if (saved) {
    return (
      <Pressable onPress={() => router.push('/words')} onLongPress={() => hint('Saved in My words. Tap to open the list.')} hitSlop={6}>
        <Text style={styles.saved}>✓ В мои́х слова́х · откры́ть ›</Text>
      </Pressable>
    );
  }
  const fromCards = allPhrases(p.custom)
    .map((x) => x.ru.replace(/ \/ /g, ' '))
    .filter((ru) => markWord(ru, title).some((part) => part.hit));
  return (
    <Pressable
      onPress={() =>
        saveWord({ word: title, meanings, phrases, examples: [...new Set([...fromCards, ...examples])].slice(0, 15) })
          .then(() => hint(`«${title}» — в «Мои́х слова́х» на гла́вной`))
          .catch((e) => Alert.alert('Не получи́лось сохрани́ть', String(e)))
      }
      onLongPress={() => hint('Add to My words (the 📝 tile on the home screen)')}
      style={styles.saveBtn}
      accessibilityRole="button"
    >
      <T style={styles.saveText} en="＋ Add to my words">＋ В мои́ сло́ва</T>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  enBox: { gap: 4, marginTop: 4, paddingTop: 8, borderTopWidth: 1, borderColor: colors.border },
  enHead: { color: colors.muted, fontSize: 13, fontWeight: '700' },
  enText: { color: colors.text, fontSize: 16, lineHeight: 22 },
  enPos: { color: colors.muted, fontStyle: 'italic' },
  enMuted: { color: colors.muted, fontSize: 13 },
  errorDetail: { color: colors.muted, fontSize: 12 },
  saved: { color: colors.good, fontWeight: '600', marginTop: 4 },
  saveBtn: { alignSelf: 'flex-start', marginTop: 6, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, backgroundColor: colors.primary },
  saveText: { color: colors.primaryText, fontWeight: '700' },
  searchWrap: { padding: 16, paddingBottom: 8, gap: 6, backgroundColor: colors.bg },
  search: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 18,
    color: colors.text,
    backgroundColor: colors.card,
  },
  count: { color: colors.muted, fontSize: 13 },
  empty: { color: colors.muted, textAlign: 'center', marginTop: 20 },
  row: { borderBottomWidth: 1, borderColor: colors.border, paddingVertical: 4 },
  rowOpen: { backgroundColor: colors.card, borderRadius: 12, borderWidth: 1, paddingHorizontal: 12, paddingBottom: 12, marginVertical: 4 },
  rowHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 10 },
  word: { fontSize: 19, color: colors.text, fontWeight: '500' },
  speak: { fontSize: 18 },
  meaning: { fontSize: 16, lineHeight: 23, color: colors.text },
  muted: { color: colors.muted },
  source: { color: colors.primary, fontSize: 13, marginTop: 4 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, borderWidth: 1, borderColor: colors.primary },
  chipText: { color: colors.primary, fontSize: 15 },
});
