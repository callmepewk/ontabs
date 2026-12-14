import { describe, it, expect, beforeEach } from 'vitest';
import { SessionClock } from '../sessionClock';
import { SoloArrangementEngine } from '../soloArrangementEngine';
import { UniversalSongProfile } from '../universalMusicEngine';

describe('SessionClock & SoloArrangementEngine Coverage', () => {
  beforeEach(() => {
    SessionClock.setActiveClock(null);
  });

  it('SessionClock gerencia playbackRate clamp, loop e start/pause deterministicamente', () => {
    let fakeCtxTime = 10.0;
    const fakeAudioContext = {
      get currentTime() {
        return fakeCtxTime;
      },
    } as unknown as AudioContext;

    const clock = new SessionClock({ audioContext: fakeAudioContext, durationSeconds: 120 });
    SessionClock.setActiveClock(clock);
    expect(SessionClock.getActiveClock()).toBe(clock);
    expect(clock.getDuration()).toBe(120);

    clock.setPlaybackRate(5.0);
    expect(clock.getPlaybackRate()).toBe(2.0);
    clock.setPlaybackRate(0.1);
    expect(clock.getPlaybackRate()).toBe(0.25);
    clock.setPlaybackRate(1.0);

    clock.setLoop(10, 30);
    clock.start(10);
    expect(clock.getRunningState()).toBe(true);
    fakeCtxTime = 15.5;
    clock.pause();
    expect(clock.getRunningState()).toBe(false);
    clock.clearLoop();
    clock.destroy();
  });

  it('SoloArrangementEngine gera arranjo solo ergonômico a partir de UniversalSongProfile', () => {
    const profile = {
      songId: 'test-solo-001',
      title: 'Test Solo Arrangement',
      artist: 'OnTabs',
      bpm: 100,
      durationSeconds: 16,
      tuning: ['E2', 'A2', 'D3', 'G3', 'B3', 'E4'],
      chords: [
        { name: 'C', root: 'C', quality: 'maj', timestamp: 0, frequencies: [261.63], midiNotes: [48, 52, 55] },
        { name: 'Am', root: 'A', quality: 'min', timestamp: 4, frequencies: [220.0], midiNotes: [45, 48, 52] },
      ],
      rhythm: { name: 'Fingerstyle', timeSignature: '4/4', bpm: 100, strumPattern: ['D', 'U'] },
      leadNotes: [{ timestamp: 0, midiPitch: 64, durationSeconds: 0.5, lane: 0 }],
    } as unknown as UniversalSongProfile;

    const soloEngine = SoloArrangementEngine.getInstance();
    const arrangement = soloEngine.generateSoloArrangement(profile, 'acoustic_guitar_nylon');
    expect(arrangement.notes.length).toBeGreaterThan(0);
    expect(arrangement.measuresCount).toBeGreaterThan(0);
    for (const n of arrangement.notes) {
      expect(n.stringNumber).toBeGreaterThanOrEqual(1);
      expect(n.stringNumber).toBeLessThanOrEqual(6);
      expect(n.fret).toBeGreaterThanOrEqual(0);
    }
  });
});
