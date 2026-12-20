'use strict';
/* ============================================================
   音效 — 全部用 Web Audio API 即時合成,不需要任何外部音檔
   ============================================================ */
const Snd = (function () {
  let ctx = null, master = null, noiseBuf = null, muted = false;

  function init() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.55;
      const comp = ctx.createDynamicsCompressor();
      master.connect(comp);
      comp.connect(ctx.destination);
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ctx.state === 'suspended') ctx.resume();
    if (musicOn && !musicTimer) startMusic();
  }


  /* ================= 背景音樂(程式即時合成的氛圍電子樂) ================= */
  let musicOn = true, musicGain = null, delayIn = null, musicTimer = 0, nextT = 0, chordIdx = 0;
  const BEAT = 60 / 66, CHORD = BEAT * 4;
  // [低音, 和弦音...](MIDI):Am F C G Am F Dm E
  const PROG = [[45, 57, 60, 64], [41, 53, 57, 60], [48, 60, 64, 67], [43, 55, 59, 62],
                [45, 57, 60, 64], [41, 53, 57, 60], [38, 50, 53, 57], [40, 52, 56, 59]];
  const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

  function musicSetup() {
    if (musicGain) return;
    musicGain = ctx.createGain();
    musicGain.gain.value = 0.0001;
    musicGain.connect(master);
    // 回聲,讓琶音有空間感
    delayIn = ctx.createGain();
    const dl = ctx.createDelay(1.0), fb = ctx.createGain(), wet = ctx.createGain();
    dl.delayTime.value = BEAT * 0.75; fb.gain.value = 0.38; wet.gain.value = 0.5;
    delayIn.connect(dl); dl.connect(fb); fb.connect(dl); dl.connect(wet); wet.connect(musicGain);
  }

  function note(type, f, t, dur, vol, att, dest, filt) {
    const o = ctx.createOscillator(); o.type = type; o.frequency.value = f;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + att);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let n = o;
    if (filt) { const fl = ctx.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = filt; o.connect(fl); n = fl; }
    n.connect(g); g.connect(dest);
    o.start(t); o.stop(t + dur + 0.05);
  }

  function scheduleChord(t, idx) {
    const ch = PROG[idx % PROG.length], bass = ch[0], tri = ch.slice(1);
    // 低音
    note('sine', mtof(bass), t, CHORD * 0.98, 0.16, 0.25, musicGain);
    note('triangle', mtof(bass + 12), t, CHORD * 0.9, 0.04, 0.3, musicGain, 600);
    // 厚實的合成器鋪底(略微失諧的鋸齒波 + 低通)
    for (const m of tri) {
      for (const dt of [-0.004, 0.004]) {
        note('sawtooth', mtof(m) * (1 + dt), t, CHORD + 0.7, 0.028, 1.3, musicGain, 1000);
      }
    }
    // 琶音
    const pat = [0, 1, 2, 1, 2, 0, 2, 1];
    for (let k = 0; k < 8; k++) {
      if (k % 4 === 3 && (idx + k) % 3 === 0) continue;      // 留點空隙
      const m = tri[pat[k]] + 12 + (k === 6 ? 12 : 0);
      const tt = t + k * BEAT / 2;
      note('triangle', mtof(m), tt, 0.7, 0.05, 0.02, musicGain);
      note('sine', mtof(m), tt, 0.7, 0.05, 0.02, delayIn);
    }
    // 輕輕的脈衝感
    for (let k = 0; k < 4; k++) note('sine', 55, t + k * BEAT, 0.18, 0.1, 0.005, musicGain);
  }

  function musicTick() {
    while (nextT < ctx.currentTime + 2.5) { scheduleChord(nextT, chordIdx++); nextT += CHORD; }
  }
  function startMusic() {
    if (!ctx || !musicOn) return;
    musicSetup();
    const t = ctx.currentTime;
    musicGain.gain.cancelScheduledValues(t);
    musicGain.gain.setValueAtTime(Math.max(musicGain.gain.value, 0.0001), t);
    musicGain.gain.exponentialRampToValueAtTime(0.55, t + 2.5);
    if (!musicTimer) {
      nextT = t + 0.15; chordIdx = 0;
      musicTick();
      musicTimer = setInterval(musicTick, 400);
    }
  }
  function stopMusic() {
    if (musicTimer) { clearInterval(musicTimer); musicTimer = 0; }
    if (musicGain) {
      const t = ctx.currentTime;
      musicGain.gain.cancelScheduledValues(t);
      musicGain.gain.setValueAtTime(Math.max(musicGain.gain.value, 0.0001), t);
      musicGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.4);
    }
  }

  const ok = () => ctx && !muted;

  /** 單一振盪器音(含頻率滑動與音量包絡) */
  function tone(o) {
    const { type = 'sine', f0, f1 = f0, at = 0, dur = 0.2, vol = 0.2, attack = 0.004, filter } = o;
    const t = ctx.currentTime + at;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    if (filter) {
      const f = ctx.createBiquadFilter();
      f.type = filter.type; f.frequency.value = filter.f;
      if (filter.q) f.Q.value = filter.q;
      osc.connect(f); f.connect(g);
    } else osc.connect(g);
    g.connect(master);
    osc.start(t); osc.stop(t + dur + 0.05);
  }

  /** 濾波雜訊(擊球「喀」聲、粒子解離的沙沙聲) */
  function noise(o) {
    const { at = 0, dur = 0.1, vol = 0.1, type = 'highpass', f = 3000, f1, q = 1 } = o;
    const t = ctx.currentTime + at;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const fl = ctx.createBiquadFilter();
    fl.type = type; fl.Q.value = q;
    fl.frequency.setValueAtTime(f, t);
    if (f1) fl.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(fl); fl.connect(g); g.connect(master);
    src.start(t, Math.random() * 0.5); src.stop(t + dur + 0.05);
  }

  return {
    init,
    get muted() { return muted; },
    toggle() { muted = !muted; if (!muted) init(); return muted; },
    get musicOn() { return musicOn; },
    musicToggle() {
      musicOn = !musicOn;
      init();
      if (musicOn) startMusic(); else if (ctx) stopMusic();
      return musicOn;
    },

    /** 落子:低頻沉穩擊球 + 短促掃描音 */
    place() {
      if (!ok()) return;
      tone({ type: 'sine', f0: 170, f1: 42, dur: 0.3, vol: 0.7 });
      tone({ type: 'triangle', f0: 340, f1: 95, dur: 0.12, vol: 0.25 });
      noise({ dur: 0.03, vol: 0.28, type: 'highpass', f: 2500 });
      tone({ type: 'sawtooth', f0: 500, f1: 3400, at: 0.01, dur: 0.17, vol: 0.05, filter: { type: 'lowpass', f: 4200 } });
    },
    /** 彈跳的小撞擊聲 */
    tick(v = 0.1) {
      if (!ok()) return;
      tone({ type: 'sine', f0: 230, f1: 90, dur: 0.09, vol: v });
    },
    /** 提子:清脆粒子解離 + 高頻琶音 */
    capture(n = 1) {
      if (!ok()) return;
      const notes = [784, 1046.5, 1318.5, 1568, 2093, 2637, 3136];
      const cnt = Math.min(7, 4 + Math.floor(n / 2));
      for (let k = 0; k < cnt; k++) {
        tone({ type: k % 2 ? 'sine' : 'triangle', f0: notes[k], f1: notes[k] * 1.01, at: 0.02 + k * 0.05, dur: 0.22, vol: 0.13 });
      }
      noise({ dur: 0.45, vol: 0.14, type: 'highpass', f: 5000, f1: 9000 });
      tone({ type: 'sine', f0: 2800, f1: 6500, at: 0.05, dur: 0.35, vol: 0.04 });
    },
    /** 非法著法:低沉警示脈衝 */
    illegal() {
      if (!ok()) return;
      for (let k = 0; k < 2; k++) {
        tone({ type: 'square', f0: 110, f1: 100, at: k * 0.17, dur: 0.13, vol: 0.3, filter: { type: 'lowpass', f: 420 } });
        tone({ type: 'sawtooth', f0: 62, f1: 55, at: k * 0.17, dur: 0.13, vol: 0.2, filter: { type: 'lowpass', f: 300 } });
      }
    },
    pass() {
      if (!ok()) return;
      tone({ type: 'sine', f0: 660, f1: 640, dur: 0.14, vol: 0.14 });
      tone({ type: 'sine', f0: 520, f1: 500, at: 0.11, dur: 0.2, vol: 0.14 });
    },
    click() {
      if (!ok()) return;
      tone({ type: 'sine', f0: 1250, f1: 1000, dur: 0.05, vol: 0.07 });
    },
    undo() {
      if (!ok()) return;
      tone({ type: 'triangle', f0: 900, f1: 300, dur: 0.16, vol: 0.14 });
    },
    start() {
      if (!ok()) return;
      tone({ type: 'sawtooth', f0: 200, f1: 1600, dur: 0.35, vol: 0.06, filter: { type: 'lowpass', f: 3000 } });
      tone({ type: 'sine', f0: 880, f1: 1760, at: 0.2, dur: 0.25, vol: 0.1 });
    },
    end() {
      if (!ok()) return;
      [523.25, 659.25, 783.99, 1046.5].forEach((f, k) => tone({ type: 'triangle', f0: f, f1: f, at: k * 0.11, dur: 0.5, vol: 0.14 }));
      noise({ at: 0.3, dur: 0.5, vol: 0.06, type: 'highpass', f: 4000, f1: 8000 });
    }
  };
})();
