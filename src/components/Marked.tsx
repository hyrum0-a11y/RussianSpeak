import { StyleSheet, Text, type TextStyle } from 'react-native';
import { markWord } from '../lib/wiktionary';
import { showWord } from '../lib/wordPopup';
import { colors } from './ui';

/** A sentence with every form of `word` highlighted. */
export function Marked({ sentence, word, style, holdable }: { sentence: string; word: string; style?: TextStyle; holdable?: boolean }) {
  return (
    <Text style={style}>
      {markWord(sentence, word).map((p, i) => (
        <Text
          key={i}
          style={p.hit ? styles.hit : undefined}
          onLongPress={holdable && /[а-яё]/i.test(p.text) ? () => showWord(p.text) : undefined}
          suppressHighlighting
        >
          {p.text}
        </Text>
      ))}
    </Text>
  );
}

const styles = StyleSheet.create({
  hit: { color: colors.primary, fontWeight: '800', backgroundColor: '#FFF4D6' },
});
