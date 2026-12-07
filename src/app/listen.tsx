import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { setAudioModeAsync, useAudioPlayer } from 'expo-audio';
import { allPhrases, type Phrase } from '../data/phrases';
import { gradeOf, LEVEL_NAMES, type Level } from '../lib/srs';
import { DEFAULT_LISTEN, nextIndex, planFor, shuffled, type ListenSettings } from '../lib/listen';
import { speakEn, speakRu, stopSpeaking } from '../lib/speech';
import { updateProgress, useProgress } from '../lib/storage';
import { Chips, SPEEDS } from '../components/Follow';
import { colors, hint, T } from '../components/ui';

// A quiet audio file plays on a loop while listening. That keeps the app running with the
// screen off (Android allows it for media playback), puts play/pause on the lock screen,
// and its status ticks are the clock for the pauses (normal JS timers stop when the screen is off).
const SILENCE = require('../../assets/silence.wav');

const LEVELS: { grade: Level; color: string }[] = [
  { grade: 'hard', color: colors.hard },
  { grade: 'good', color: colors.good },
  { grade: 'easy', color: colors.easy },
];
const REPEATS = [1, 2, 3];
const GAPS = [1, 2, 3, 5];
const SPEAK_TIMEOUT = 30_000; // if the voice never reports it finished, move on anyway

const noStress = (s: string) => s.replace(/́/g, '');

/** "Слу́шать": hands-free. Reads your Учу/Почти phrases aloud in a loop, with a pause to repeat each one. */
export default function Listen() {
  const { grade } = useLocalSearchParams<{ grade?: string }>();
  const [p] = useProgress();
  const saved = p?.settings.listen ?? DEFAULT_LISTEN;
  const [s, setS] = useState<ListenSettings | null>(null);
  const opts: ListenSettings = s ?? (grade === 'hard' || grade === 'good' || grade === 'easy' ? { ...saved, grades: [grade] } : saved);

  const [running, setRunning] = useState(false);
  const [phrase, setPhrase] = useState<Phrase | null>(null);
  const [pos, setPos] = useState({ i: 0, n: 0 });
  const [yourTurn, setYourTurn] = useState(false);

  const player = useAudioPlayer(SILENCE, { updateInterval: 250 });

  // Live state for the loop: callbacks from the voice and the player read these, not React state.
  const live = useRef({
    opts,
    queue: [] as Phrase[],
    idx: 0,
    step: 0,
    gen: 0,
    running: false,
    started: false,
    wakeAt: 0,
    speakingSince: 0,
    playing: false,
  });
  live.current.opts = opts;

  const pool = useMemo(() => {
    if (!p) return [];
    return allPhrases(p.custom).filter((x) => p.cards[x.id] && opts.grades.includes(gradeOf(p.cards[x.id])));
  }, [p, opts.grades]);
  const counts = useMemo(() => {
    const c = { hard: 0, good: 0, easy: 0 };
    if (p) for (const x of allPhrases(p.custom)) if (p.cards[x.id]) c[gradeOf(p.cards[x.id])]++;
    return c;
  }, [p]);

  function change(patch: Partial<ListenSettings>) {
    const next = { ...opts, ...patch };
    setS(next);
    live.current.opts = next;
    updateProgress((q) => ({ ...q, settings: { ...q.settings, listen: next } }));
    if (patch.grades) {
      // New selection: rebuild the list and start the current phrase over from it.
      live.current.queue = [];
      live.current.started = false;
      if (live.current.running) pauseAll();
    }
  }

  function show() {
    const L = live.current;
    const ph = L.queue[L.idx];
    setPhrase(ph ?? null);
    setPos({ i: L.idx + 1, n: L.queue.length });
    if (ph) {
      try {
        player.updateLockScreenMetadata({ title: noStress(ph.ru), artist: 'RussianSpeak · Слушать' });
      } catch {}
    }
  }

  function runStep() {
    const L = live.current;
    if (!L.running) return;
    const g = ++L.gen;
    const ph = L.queue[L.idx];
    if (!ph) return;
    const step = planFor(L.opts)[L.step];
    if (!step) return goPhrase(1);
    L.wakeAt = 0;
    const done = () => {
      if (g === live.current.gen) advance();
    };
    if (step.kind === 'wait') {
      setYourTurn(true);
      L.wakeAt = Date.now() + step.ms;
      setTimeout(() => {
        if (g === live.current.gen && live.current.wakeAt && Date.now() >= live.current.wakeAt) advance();
      }, step.ms);
      return;
    }
    setYourTurn(false);
    L.speakingSince = Date.now();
    if (step.kind === 'ru') speakRu(ph.ru, L.opts.speed, done);
    else speakEn(ph.en, L.opts.speed, done);
  }

  function advance() {
    const L = live.current;
    L.wakeAt = 0;
    L.step++;
    if (L.step >= planFor(L.opts).length) goPhrase(1);
    else runStep();
  }

  function goPhrase(dir: 1 | -1) {
    const L = live.current;
    const { i, wrapped } = nextIndex(L.idx, L.queue.length, dir);
    if (wrapped && L.opts.shuffle && L.queue.length > 1) {
      const last = L.queue[L.idx];
      let q = shuffled(L.queue);
      if (q[0] === last) q = [...q.slice(1), q[0]]; // don't say the same phrase twice in a row
      L.queue = q;
    }
    L.idx = i;
    L.step = 0;
    show();
    runStep();
  }

  function start() {
    const L = live.current;
    if (!L.started || !L.queue.length) {
      L.queue = L.opts.shuffle ? shuffled(pool) : [...pool];
      L.idx = 0;
      L.started = true;
    }
    if (!L.queue.length) return;
    L.running = true;
    L.step = 0;
    setRunning(true);
    show();
    try {
      player.loop = true;
      player.play();
      player.setActiveForLockScreen(true, { title: noStress(L.queue[L.idx].ru), artist: 'RussianSpeak · Слушать' }, { isLiveStream: true });
    } catch {}
    runStep();
  }

  /** Stop the voice and the loop, but keep your place. */
  function haltLoop() {
    const L = live.current;
    L.running = false;
    L.gen++;
    L.wakeAt = 0;
    stopSpeaking();
    setRunning(false);
    setYourTurn(false);
  }

  function pauseAll() {
    haltLoop();
    try {
      player.pause();
    } catch {}
  }

  function skip(dir: 1 | -1) {
    const L = live.current;
    if (!L.queue.length) return;
    if (!L.running) {
      const { i } = nextIndex(L.idx, L.queue.length, dir);
      L.idx = i;
      show();
      return;
    }
    L.gen++;
    stopSpeaking();
    goPhrase(dir);
  }

  // Audio setup: keep playing in the background, and pause for calls and other apps.
  useEffect(() => {
    setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: true, interruptionMode: 'doNotMix' }).catch(() => {});
    return () => {
      live.current.running = false;
      live.current.gen++;
      stopSpeaking();
      try {
        player.setActiveForLockScreen(false);
      } catch {}
      setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: false, interruptionMode: 'mixWithOthers' }).catch(() => {});
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The player's status ticks: lock-screen play/pause, interruptions, and the clock for pauses.
  useEffect(() => {
    const sub = player.addListener('playbackStatusUpdate', (st) => {
      const L = live.current;
      if (st.playing !== L.playing) {
        L.playing = st.playing;
        if (!st.playing && L.running) haltLoop(); // paused from the lock screen, a call, or another app
        else if (st.playing && !L.running && L.started && L.queue.length) {
          L.running = true;
          L.step = 0;
          setRunning(true);
          runStep();
        }
      }
      if (!L.running) return;
      const now = Date.now();
      if (L.wakeAt && now >= L.wakeAt) advance();
      else if (!L.wakeAt && L.speakingSince && now - L.speakingSince > SPEAK_TIMEOUT) {
        L.speakingSince = 0;
        L.gen++;
        stopSpeaking();
        advance();
      }
    });
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [player]);

  if (!p) return null;

  const toggleGrade = (g: Level) => {
    const has = opts.grades.includes(g);
    const grades = has ? opts.grades.filter((x) => x !== g) : [...opts.grades, g];
    change({ grades });
  };

  return (
    <ScrollView contentContainerStyle={styles.wrap}>
      <View style={styles.now}>
        {phrase ? (
          <>
            <T style={styles.phrase} en={phrase.en}>
              {phrase.ru}
            </T>
            <T style={styles.meta} en={yourTurn ? 'Your turn: say it out loud' : running ? 'Listening' : 'Paused'}>
              {yourTurn ? '🗣 Ва́ша о́чередь' : running ? '🔊 Слу́шайте' : '⏸ Па́уза'} · {pos.i} / {pos.n}
            </T>
          </>
        ) : (
          <T style={styles.intro} en="The phrases are read aloud one after another, with a pause to say each one yourself. Keeps going with the screen off; pause from the lock screen.">
            Фра́зы звуча́т одна́ за друго́й, с па́узой, что́бы повтори́ть вслух. Рабо́тает и с вы́ключенным экра́ном, па́уза есть на экра́не блокиро́вки.
          </T>
        )}
      </View>

      <View style={styles.controls}>
        <Round label="⏮" en="Previous phrase" onPress={() => skip(-1)} disabled={!phrase} />
        <Pressable
          onPress={running ? pauseAll : start}
          onLongPress={() => hint(running ? 'Pause' : 'Play')}
          disabled={!pool.length && !phrase}
          style={({ pressed }) => [styles.play, running && styles.playOn, (pressed || (!pool.length && !phrase)) && { opacity: 0.6 }]}
        >
          <Text style={styles.playText}>{running ? '⏸' : '▶'}</Text>
        </Pressable>
        <Round label="⏭" en="Next phrase" onPress={() => skip(1)} disabled={!phrase} />
      </View>
      {!pool.length ? (
        <T style={styles.empty} en="No phrases with these grades yet. Mark cards Учу or Почти first.">
          С таки́ми отме́тками фраз пока́ нет. Снача́ла отме́тьте ка́рточки «Учу́» и́ли «Почти́».
        </T>
      ) : null}

      <View style={styles.box}>
        <T style={styles.label} en="Which cards to include">Каки́е ка́рточки</T>
        <View style={styles.grades}>
          {LEVELS.map((l) => {
            const on = opts.grades.includes(l.grade);
            return (
              <Pressable
                key={l.grade}
                onPress={() => toggleGrade(l.grade)}
                onLongPress={() => hint(LEVEL_NAMES[l.grade].en)}
                style={[styles.grade, { borderColor: l.color }, on && { backgroundColor: l.color }]}
              >
                <Text style={[styles.gradeText, { color: on ? '#FFFFFF' : l.color }]}>
                  {on ? '✓ ' : ''}
                  {LEVEL_NAMES[l.grade].ru} · {counts[l.grade]}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <Chips label="Повто́ры" en="Times each phrase is said" values={REPEATS} value={opts.repeats} fmt={(v) => `${v}×`} onChange={(v) => change({ repeats: v })} />
        <Chips label="Па́уза" en="Pause after each time, to say it yourself (seconds)" values={GAPS} value={opts.gap} fmt={(v) => `${v} с`} onChange={(v) => change({ gap: v })} />
        <Chips label="Ско́рость" en="Speed" values={SPEEDS} value={opts.speed} fmt={(v) => `${v}×`} onChange={(v) => change({ speed: v })} />
        <View style={styles.toggles}>
          <Toggle label="Переме́шивать" en="Shuffle the order" on={opts.shuffle} onPress={() => change({ shuffle: !opts.shuffle })} />
          <Toggle label="+ англи́йский" en="Also say the English once, after the first Russian (off by default)" on={opts.english} onPress={() => change({ english: !opts.english })} />
        </View>
      </View>
    </ScrollView>
  );
}

function Round({ label, en, onPress, disabled }: { label: string; en: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable onPress={onPress} onLongPress={() => hint(en)} disabled={disabled} style={({ pressed }) => [styles.round, (pressed || disabled) && { opacity: disabled ? 0.35 : 0.7 }]}>
      <Text style={styles.roundText}>{label}</Text>
    </Pressable>
  );
}

function Toggle({ label, en, on, onPress }: { label: string; en: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} onLongPress={() => hint(en)} style={[styles.chip, on && styles.chipOn]}>
      <Text style={[styles.chipText, on && styles.chipTextOn]}>
        {on ? '✓ ' : ''}
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 16, gap: 16, paddingBottom: 40 },
  now: { backgroundColor: colors.card, borderRadius: 16, borderWidth: 1, borderColor: colors.border, padding: 20, minHeight: 150, justifyContent: 'center', gap: 10 },
  phrase: { fontSize: 28, lineHeight: 38, color: colors.text, textAlign: 'center', fontWeight: '600' },
  meta: { color: colors.muted, fontSize: 14, textAlign: 'center' },
  intro: { color: colors.muted, fontSize: 15, lineHeight: 22, textAlign: 'center' },
  controls: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 24 },
  play: { width: 84, height: 84, borderRadius: 42, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  playOn: { backgroundColor: colors.again },
  playText: { color: '#FFFFFF', fontSize: 34 },
  round: { width: 56, height: 56, borderRadius: 28, borderWidth: 1.5, borderColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  roundText: { fontSize: 22, color: colors.primary },
  empty: { color: colors.muted, textAlign: 'center' },
  box: { gap: 12, borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: 12, backgroundColor: colors.card },
  label: { color: colors.muted, fontSize: 13 },
  grades: { flexDirection: 'row', gap: 8 },
  grade: { flex: 1, borderWidth: 1.5, borderRadius: 10, paddingVertical: 8, alignItems: 'center' },
  gradeText: { fontWeight: '700', fontSize: 14 },
  toggles: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  chip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, borderWidth: 1, borderColor: colors.border },
  chipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { color: colors.text, fontSize: 14 },
  chipTextOn: { color: colors.primaryText, fontWeight: '600' },
});
