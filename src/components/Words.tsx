import { Text, type TextStyle } from 'react-native';
import { useMemo } from 'react';
import { tokenize } from '../lib/follow';
import { showLabel, showWord, type PopupAction } from '../lib/wordPopup';

/**
 * Russian text where you can press and hold any single word to see its dictionary form and meaning.
 * Inside a Pressable, pass the same `onPress` here: a word you can hold also catches taps.
 */
export function Words({
  text,
  style,
  onPress,
  en,
  numberOfLines,
  action,
}: {
  text: string;
  style?: TextStyle | (TextStyle | false | null | undefined)[];
  onPress?: () => void;
  /** English for the whole text (a UI label), shown above the word. */
  en?: string;
  numberOfLines?: number;
  /** Extra button in the popup. */
  action?: PopupAction;
}) {
  const toks = useMemo(() => tokenize(text), [text]);
  return (
    <Text
      style={style}
      numberOfLines={numberOfLines}
      onPress={onPress}
      onLongPress={en ? () => showLabel(text, en) : undefined}
      suppressHighlighting
    >
      {toks.map((t, i) =>
        t.word && /[а-яё]/i.test(t.text) ? (
          <Text key={i} onPress={onPress} onLongPress={() => showWord(t.text, { en, context: text, action })} suppressHighlighting>
            {t.text}
          </Text>
        ) : (
          t.text
        ),
      )}
    </Text>
  );
}

/** Plain text of React children (strings and numbers only), for labels. */
export function textOf(children: unknown): string | null {
  if (typeof children === 'string' || typeof children === 'number') return String(children);
  if (Array.isArray(children) && children.every((c) => typeof c === 'string' || typeof c === 'number' || c == null || c === false))
    return children.filter((c) => c != null && c !== false).join('');
  return null;
}
