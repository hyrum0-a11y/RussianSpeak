import { useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { formLabel, kindLabel, lexicon, type Label, type WordInfo } from '../lib/lexicon';
import { closePopup, onPopup, type PopupRequest } from '../lib/wordPopup';
import { speakRu } from '../lib/speech';
import { colors, hint } from './ui';

/** Russian text that shows its English in a toast on hold (inside the popup a toast is enough). */
function L({ label, style }: { label: Label; style: object }) {
  if (!label.ru) return null;
  return (
    <Text style={style} onLongPress={() => hint(label.en)} suppressHighlighting>
      {label.ru}
    </Text>
  );
}

/** The press-and-hold popup: a word's dictionary form, which form it is, and a short meaning. Mounted once. */
export function WordPopup() {
  const [req, setReq] = useState<PopupRequest | null>(null);
  const [word, setWord] = useState<string | undefined>();

  useEffect(
    () =>
      onPopup((r) => {
        setReq(r);
        setWord(r?.word ?? (r?.words.length === 1 ? r.words[0] : undefined));
      }),
    [],
  );

  return (
    <Modal visible={!!req} transparent animationType="fade" onRequestClose={closePopup}>
      <Pressable style={styles.backdrop} onPress={closePopup}>
        {/* Taps inside the sheet don't close it. */}
        <Pressable style={styles.sheet} onPress={() => {}}>
          {req ? (
            <ScrollView contentContainerStyle={{ gap: 12 }} keyboardShouldPersistTaps="handled">
              {req.en ? <Text style={styles.en}>🇬🇧 {req.en}</Text> : null}
              {req.words.length > 1 ? (
                <View style={styles.chips}>
                  {req.words.map((w) => (
                    <Pressable key={w} onPress={() => setWord(w)} style={[styles.chip, w === word && styles.chipOn]} hitSlop={4}>
                      <Text style={[styles.chipText, w === word && styles.chipTextOn]}>{w}</Text>
                    </Pressable>
                  ))}
                </View>
              ) : null}
              {word ? <Entry word={word} /> : req.words.length > 1 ? (
                <Text style={styles.muted} onLongPress={() => hint('Tap a word to see what it means.')} suppressHighlighting>
                  Нажми́те на сло́во, что́бы узна́ть его́ значе́ние.
                </Text>
              ) : null}
              {req.action ? (
                <Pressable
                  onPress={() => {
                    closePopup();
                    req.action!.run();
                  }}
                  onLongPress={() => hint(req.action!.en)}
                  style={styles.btn}
                >
                  <Text style={styles.btnText}>{req.action.label}</Text>
                </Pressable>
              ) : null}
            </ScrollView>
          ) : null}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function Entry({ word }: { word: string }) {
  const info: WordInfo | null = useMemo(() => {
    try {
      return lexicon().find(word);
    } catch {
      return null;
    }
  }, [word]);

  const openDictionary = (q: string) => {
    closePopup();
    router.push({ pathname: '/dictionary', params: { q } });
  };

  if (!info) {
    return (
      <View style={{ gap: 10 }}>
        <Text style={styles.form}>{word}</Text>
        <Text style={styles.muted} onLongPress={() => hint("This word isn't in the dictionary on your phone.")} suppressHighlighting>
          Э́того сло́ва нет в словаре́ на телефо́не.
        </Text>
        <Pressable onPress={() => openDictionary(word)} onLongPress={() => hint('Look it up online in the Dictionary')} style={styles.btn}>
          <Text style={styles.btnText}>📖 Найти́ в Словаре́</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={{ gap: 10 }}>
      <View style={styles.formRow}>
        <Text style={styles.form}>{info.form}</Text>
        <Pressable onPress={() => speakRu(info.form)} onLongPress={() => hint('Listen')} hitSlop={10}>
          <Text style={styles.speak}>🔊</Text>
        </Pressable>
      </View>
      {info.senses.map((s, i) => {
        const fl = formLabel(s.tags);
        const kl = kindLabel(s);
        return (
          <View key={i} style={[styles.sense, i > 0 && styles.senseMore]}>
            {fl ? <L label={fl} style={styles.formLabel} /> : null}
            <View style={styles.lemmaRow}>
              {s.tags.length ? <Text style={styles.arrow}>→ </Text> : null}
              <Text style={styles.lemma}>{s.lemma}</Text>
              {s.tags.length ? (
                <Pressable onPress={() => speakRu(s.lemma)} hitSlop={10}>
                  <Text style={styles.speakSmall}>🔊</Text>
                </Pressable>
              ) : null}
            </View>
            <L label={kl} style={styles.kind} />
            <Text style={styles.meaning}>{s.en}</Text>
          </View>
        );
      })}
      <Pressable
        onPress={() => openDictionary(info.senses[0]?.lemma.replace(/́/g, '') ?? word)}
        onLongPress={() => hint('Full entry in the Dictionary: Russian definitions and examples')}
        style={styles.btn}
      >
        <Text style={styles.btnText}>📖 Подробнее в Словаре́</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: colors.card,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
    paddingBottom: 32,
    maxHeight: '75%',
  },
  en: { fontSize: 16, color: colors.muted, fontStyle: 'italic' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderWidth: 1.5, borderColor: colors.primary, borderRadius: 16, paddingVertical: 6, paddingHorizontal: 12 },
  chipOn: { backgroundColor: colors.primary },
  chipText: { color: colors.primary, fontSize: 16, fontWeight: '600' },
  chipTextOn: { color: colors.primaryText },
  muted: { color: colors.muted, fontSize: 15 },
  formRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  form: { fontSize: 30, fontWeight: '700', color: colors.text },
  speak: { fontSize: 24 },
  speakSmall: { fontSize: 18, marginLeft: 8 },
  sense: { gap: 4 },
  senseMore: { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 10 },
  formLabel: { fontSize: 15, color: colors.hard, fontWeight: '600' },
  lemmaRow: { flexDirection: 'row', alignItems: 'center' },
  arrow: { fontSize: 20, color: colors.muted },
  lemma: { fontSize: 22, fontWeight: '700', color: colors.primary },
  kind: { fontSize: 14, color: colors.muted },
  meaning: { fontSize: 18, color: colors.text },
  btn: { borderWidth: 1.5, borderColor: colors.primary, borderRadius: 12, paddingVertical: 10, alignItems: 'center', marginTop: 4 },
  btnText: { color: colors.primary, fontSize: 16, fontWeight: '600' },
});
