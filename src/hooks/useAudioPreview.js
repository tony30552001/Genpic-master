import { useCallback, useEffect, useRef, useState } from "react";
import { BGM_DUCK_RATIO } from "@/lib/videoStoryboard";

// Mirrors the render service mix: fade in, duck under narration, recover, fade out.
const TRACK_PREVIEW_SECONDS = 15;
const TRACK_FADE_IN = 0.3;
const TRACK_FADE_OUT = 1;
const MIX_MUSIC_ONLY_SECONDS = 8;
const MIX_LEAD_IN = 1.5;
const MIX_TAIL = 2.5;
const FADE_IN = 0.6;
const FADE_OUT = 1.5;
const DUCK_ATTACK = 0.08;
const DUCK_RELEASE = 0.45;

const IDLE = Object.freeze({ key: null, phase: "idle", seconds: 0, error: null });

/**
 * Timing for one preview, in seconds from its start. Without `level` a music
 * track plays alone at its own loudness; with `level` it is mixed the way the
 * rendered film will be.
 */
export const planPreview = ({ musicSeconds = 0, voiceSeconds = 0, level = null }) => {
  if (!musicSeconds) return { total: voiceSeconds, voiceAt: 0, music: [] };
  if (level === null) {
    const total = Math.min(TRACK_PREVIEW_SECONDS, musicSeconds);
    return {
      total,
      voiceAt: null,
      music: [[TRACK_FADE_IN, 1], [total - TRACK_FADE_OUT, 1], [total, 0]],
    };
  }
  if (!voiceSeconds) {
    const total = MIX_MUSIC_ONLY_SECONDS;
    return { total, voiceAt: null, music: [[FADE_IN, level], [total - FADE_OUT, level], [total, 0]] };
  }
  const voiceEnd = MIX_LEAD_IN + voiceSeconds;
  const total = voiceEnd + MIX_TAIL;
  const duck = level * BGM_DUCK_RATIO;
  return {
    total,
    voiceAt: MIX_LEAD_IN,
    music: [
      [FADE_IN, level],
      [MIX_LEAD_IN, level],
      [MIX_LEAD_IN + DUCK_ATTACK, duck],
      [voiceEnd, duck],
      [voiceEnd + DUCK_RELEASE, level],
      [total - FADE_OUT, level],
      [total, 0],
    ],
  };
};

/**
 * One audio preview at a time (voices, tracks and the mix demo are mutually
 * exclusive). A clip is `{ id, load }` where `load()` resolves to a Blob; decoded
 * clips are cached for the hook's lifetime. Playback stops on unmount.
 */
export function useAudioPreview() {
  const [playback, setPlayback] = useState(IDLE);
  const contextRef = useRef(null);
  const buffers = useRef(new Map());
  const current = useRef(null);

  const release = useCallback(() => {
    const run = current.current;
    current.current = null;
    if (!run) return;
    clearTimeout(run.timer);
    run.sources.forEach((source) => source.stop());
    run.nodes.forEach((node) => node.disconnect());
  }, []);

  const stop = useCallback(() => {
    release();
    setPlayback(IDLE);
  }, [release]);

  const decode = useCallback((context, clip) => {
    if (!buffers.current.has(clip.id)) {
      const pending = clip.load()
        .then((blob) => blob.arrayBuffer())
        .then((data) => context.decodeAudioData(data));
      pending.catch(() => buffers.current.delete(clip.id));
      buffers.current.set(clip.id, pending);
    }
    return buffers.current.get(clip.id);
  }, []);

  const toggle = useCallback(async (key, { music = null, voice = null, level = null }) => {
    if (current.current?.key === key) {
      stop();
      return;
    }
    release();
    const run = { key, sources: [], nodes: [], timer: 0 };
    current.current = run;
    setPlayback({ key, phase: "loading", seconds: 0, error: null });
    // Create and resume inside the click so Safari's autoplay policy allows playback.
    contextRef.current ??= new AudioContext();
    const context = contextRef.current;
    const resumed = context.resume();
    try {
      const [musicBuffer, voiceBuffer] = await Promise.all([
        music ? decode(context, music) : null,
        voice ? decode(context, voice) : null,
        resumed,
      ]);
      if (current.current !== run) return;
      const plan = planPreview({
        musicSeconds: musicBuffer?.duration || 0,
        voiceSeconds: voiceBuffer?.duration || 0,
        level,
      });
      const startAt = context.currentTime + 0.05;
      if (musicBuffer) {
        const source = context.createBufferSource();
        source.buffer = musicBuffer;
        source.loop = true;
        const gain = context.createGain();
        gain.gain.setValueAtTime(0, startAt);
        plan.music.forEach(([at, value]) => gain.gain.linearRampToValueAtTime(value, startAt + at));
        source.connect(gain).connect(context.destination);
        source.start(startAt);
        source.stop(startAt + plan.total);
        run.sources.push(source);
        run.nodes.push(source, gain);
      }
      if (voiceBuffer) {
        const source = context.createBufferSource();
        source.buffer = voiceBuffer;
        source.connect(context.destination);
        source.start(startAt + plan.voiceAt);
        run.sources.push(source);
        run.nodes.push(source);
      }
      run.timer = setTimeout(() => {
        if (current.current === run) stop();
      }, (plan.total + 0.1) * 1000);
      setPlayback({ key, phase: "playing", seconds: plan.total, error: null });
    } catch (error) {
      if (current.current !== run) return;
      current.current = null;
      // API failures carry a localized message; decode failures do not.
      setPlayback({ ...IDLE, error: { key, message: error?.status ? error.message : "無法播放這段音訊" } });
    }
  }, [decode, release, stop]);

  useEffect(() => () => {
    release();
    contextRef.current?.close();
  }, [release]);

  const status = useCallback((key) => (playback.key === key ? playback.phase : "idle"), [playback]);

  return { active: playback.key, status, seconds: playback.seconds, error: playback.error, toggle, stop };
}
