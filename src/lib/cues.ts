// Play's timer cues (0.8.0): a soft chime and a buzz at 30 seconds left and when time's up, so the
// teacher can keep time while watching the room. The chime plays alongside music (it never stops
// Spotify or the studio's speaker); like any app sound, the iPhone's silent switch mutes it.
import { native } from './storage';

export type Cue = 'soon' | 'up';
/** Seconds left for the first cue. Movements shorter than SOON_MIN get only the time's-up cue. */
export const SOON = 30;
export const SOON_MIN = 60;

/** Which cue, if any, is due as the timer goes from `was` to `now` seconds left on a step of `dur`. */
export function cueFor(was: number, now: number, dur: number): Cue | null {
  if (was > 0 && now <= 0) return 'up';
  if (dur >= SOON_MIN && was > SOON && now <= SOON && now > 0) return 'soon';
  return null;
}

let ctx: AudioContext | null = null;
function audio(): AudioContext | null {
  try {
    // mix with whatever else is playing instead of taking over the speaker (Safari 16.4+)
    const nav = navigator as Navigator & { audioSession?: { type: string } };
    if (nav.audioSession) nav.audioSession.type = 'ambient';
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    if (!ctx) ctx = new AC();
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch { return null; }
}
/** Call from a tap (Play's start button): iOS only lets sound start after one. */
export function wakeAudio(): void { audio(); }

function chime(kind: Cue): void {
  const a = audio();
  if (!a) return;
  // a soft bell: one note at 30 seconds left, a rising pair when time's up
  const notes = kind === 'soon' ? [880] : [660, 990];
  notes.forEach((hz, i) => {
    const t = a.currentTime + i * 0.22;
    const o = a.createOscillator(); const g = a.createGain();
    o.type = 'sine'; o.frequency.value = hz;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.25, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
    o.connect(g).connect(a.destination);
    o.start(t); o.stop(t + 1);
  });
}

async function buzz(kind: Cue): Promise<void> {
  try {
    if (native()) {
      const { Haptics, NotificationType } = await import('@capacitor/haptics');
      await Haptics.notification({ type: kind === 'up' ? NotificationType.Success : NotificationType.Warning });
      if (kind === 'up') { await new Promise((r) => setTimeout(r, 350)); await Haptics.notification({ type: NotificationType.Success }); }
    } else if ('vibrate' in navigator) navigator.vibrate(kind === 'up' ? [180, 120, 180] : 160);
  } catch { /* no buzz on this device */ }
}

export function playCue(kind: Cue, opts: { chime: boolean; buzz: boolean }): void {
  if (opts.chime) chime(kind);
  if (opts.buzz) void buzz(kind);
}
