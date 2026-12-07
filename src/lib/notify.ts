import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { allPhrases } from '../data/phrases';
import { nextTimes, pickDaily, type DailyPick } from './daily';
import { gradeOf } from './srs';
import type { Progress } from './storage';

// Opt-in "card of the day": one phone notification a day with a phrase you marked Учу or Почти.
// Tapping it opens that card. Everything is scheduled on the phone; nothing is sent anywhere.

const CHANNEL = 'daily-card';
const DAYS_AHEAD = 30; // re-planned every time the app opens, so this only matters if you stay away a month

export const DEFAULT_DAILY = { on: false, hour: 19, minute: 0 };

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
});

/** Cards you last marked Учу or Почти. */
export function dailyPool(p: Progress): DailyPick[] {
  return allPhrases(p.custom)
    .filter((x) => p.cards[x.id] && gradeOf(p.cards[x.id]) !== 'easy')
    .map((x) => ({ id: x.id, deck: x.deck, ru: x.ru }));
}

function content(c: DailyPick): Notifications.NotificationContentInput {
  return {
    title: 'Ка́рточка дня',
    body: c.ru,
    data: { url: `/review?deck=${encodeURIComponent(c.deck)}&id=${encodeURIComponent(c.id)}` },
  };
}

async function ensureChannel() {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(CHANNEL, {
    name: 'Ка́рточка дня',
    importance: Notifications.AndroidImportance.DEFAULT,
  });
}

/** Ask for notification permission. Returns false if you said no. */
export async function askPermission(): Promise<boolean> {
  await ensureChannel();
  const cur = await Notifications.getPermissionsAsync();
  if (cur.granted) return true;
  const res = await Notifications.requestPermissionsAsync();
  return res.granted;
}

/** Throw away the old plan and schedule the next month of daily cards (or nothing, if it's off). */
export async function planDailyCards(p: Progress): Promise<void> {
  if (Platform.OS === 'web') return;
  await Notifications.cancelAllScheduledNotificationsAsync();
  const d = p.settings.dailyCard ?? DEFAULT_DAILY;
  if (!d.on) return;
  if (!(await Notifications.getPermissionsAsync()).granted) return;
  const pool = dailyPool(p);
  if (!pool.length) return;
  await ensureChannel();
  const times = nextTimes(Date.now(), d.hour, d.minute, DAYS_AHEAD);
  const cards = pickDaily(pool, times.length);
  for (let i = 0; i < times.length; i++) {
    await Notifications.scheduleNotificationAsync({
      content: content(cards[i]),
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: times[i], channelId: CHANNEL },
    });
  }
}

/** Send one right away (a few seconds from now) so you can see what it looks like. */
export async function sendTestCard(p: Progress): Promise<boolean> {
  const pool = dailyPool(p);
  if (!pool.length || !(await askPermission())) return false;
  await Notifications.scheduleNotificationAsync({
    content: content(pickDaily(pool, 1)[0]),
    trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: 3, channelId: CHANNEL },
  });
  return true;
}

/** Calls `open` with the card's address when you tap a daily-card notification (also on a cold start). */
export function onCardTapped(open: (url: string) => void): () => void {
  const handle = (r: Notifications.NotificationResponse | null) => {
    const url = r?.notification.request.content.data?.url;
    if (typeof url === 'string') {
      Notifications.clearLastNotificationResponse(); // don't reopen it next launch
      open(url);
    }
  };
  handle(Notifications.getLastNotificationResponse());
  const sub = Notifications.addNotificationResponseReceivedListener(handle);
  return () => sub.remove();
}
