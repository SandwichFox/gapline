import { selectRaceControl, type RcMessage } from '@gapline/core';
import type { SessionState } from './store';

/** Snapshots establish a baseline; only subsequently arriving messages are announcements. */
export function newRaceControlMessages(current: SessionState, previous: SessionState): RcMessage[] {
  if (current.epoch !== previous.epoch || current.session !== previous.session) return [];
  if (current.state.topics.RaceControlMessages === previous.state.topics.RaceControlMessages) return [];
  const seen = new Set(selectRaceControl(previous.state).map((m) => m.id));
  return selectRaceControl(current.state).filter((m) => !seen.has(m.id) && !!m.Message);
}

let audio: AudioContext | undefined;
export function beep() {
  try {
    audio ??= new AudioContext();
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.08, audio.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + 0.25);
    osc.connect(gain).connect(audio.destination);
    osc.start();
    osc.stop(audio.currentTime + 0.25);
  } catch {
    // audio unavailable
  }
}
