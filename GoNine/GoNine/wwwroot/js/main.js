'use strict';
/* ============================================================
   1142915+FinalTerm  九路圍棋 — 畫面 / 動畫 / 操作 / 教學 / 回放
   依賴:engine.js(規則)、audio.js(音效)
   ============================================================ */
(function () {
  const $ = (s) => document.querySelector(s);
  const cv = $('#board'), g = cv.getContext('2d');
  const bgc = $('#bg'), bg = bgc.getContext('2d');
  const COLS = 'ABCDEFGHJ';
  const PAD = 1.35;                       // 棋盤外圍留白(放座標)
  const coord = (i) => COLS[i % N] + (N - ((i / N) | 0));
  const now = () => performance.now() / 1000;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  /* ---------- 動畫常數(秒) ---------- */
  const DROP = 0.34, B1 = 0.20, B2 = 0.12, SQ = 0.11;   // 下落、回彈 1、回彈 2、壓縮
  const H0 = 2.8, H1 = 0.5, H2 = 0.18;                  // 高度(單位:格)
  const TOT = DROP + B1 + B2 + SQ;
  const DISS = 1.1, FADE = 0.5;                         // 提子粒子總長、棋子淡出

  /* ---------- 尺寸 ---------- */
  let S = 600, DPR = 1, cell = 60, boardLayer = null, bgLayer = null;
  const gx = (x) => PAD * cell + x * cell;

  /* ---------- 遊戲狀態 ---------- */
  const initState = () => ({
    board: new Array(N * N).fill(0), turn: 1, caps: [0, 0, 0], ko: null,
    passes: 0, last: null, captured: [], move: null
  });
  let hist = [initState()];            // hist[k] = 第 k 手之後的完整狀態
  const cur = () => hist[hist.length - 1];
  let phase = 'playing';               // playing → scoring(標記死子) → over
  let busy = false, pend = null;       // 落子動畫進行中
  let dead = new Set(), sc = null;     // 死子標記、目前計分
  let replay = null;                   // { idx, timer }
  let gen = 0, sched = [];             // 排程(新對局時作廢)
  let stoneAnim = {}, dying = [], particles = [], effects = [], flashes = [];
  let shakeUntil = 0, hover = null, lastCell = null, ver = 0, toastTimer = 0;

  function after(sec, fn) { sched.push({ at: now() + sec, fn, gen }); }
  function runSched(t) {
    if (!sched.length) return;
    const due = [], rest = [];
    for (const s of sched) { if (s.gen !== gen) continue; (s.at <= t ? due : rest).push(s); }
    sched = rest;
    for (const s of due) s.fn();
  }

  /* ============================================================
     規模與預先繪製的靜態圖層
     ============================================================ */
  function rr(c, x, y, w, h, r) {
    c.beginPath(); c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
  }

  function resize() {
    const r = $('#boardWrap').getBoundingClientRect();
    S = Math.max(240, Math.floor(Math.min(r.width, r.height)));
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    cv.style.width = S + 'px'; cv.style.height = S + 'px';
    cv.width = Math.round(S * DPR); cv.height = Math.round(S * DPR);
    cell = S / (N - 1 + 2 * PAD);
    buildBoardLayer();
    bgc.width = Math.round(innerWidth * DPR); bgc.height = Math.round(innerHeight * DPR);
    buildBgLayer();
  }

  function buildBoardLayer() {
    const c = document.createElement('canvas');
    c.width = cv.width; c.height = cv.height;
    const k = c.getContext('2d');
    k.scale(DPR, DPR);
    // 棋盤本體:深色高對比面板
    rr(k, 2, 2, S - 4, S - 4, 18);
    const gr = k.createLinearGradient(0, 0, S, S);
    gr.addColorStop(0, '#08162e'); gr.addColorStop(1, '#030a18');
    k.fillStyle = gr; k.fill();
    const cg = k.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S * 0.7);
    cg.addColorStop(0, 'rgba(40,110,230,.16)'); cg.addColorStop(1, 'rgba(0,0,0,0)');
    k.fillStyle = cg; k.fill();
    k.save(); k.shadowColor = '#2b8fff'; k.shadowBlur = 16;
    k.strokeStyle = 'rgba(70,160,255,.7)'; k.lineWidth = 2; k.stroke(); k.restore();

    const a = gx(0), b = gx(N - 1);
    // 發光網格線(先畫寬的 bloom,再畫清晰細線)
    k.save();
    k.lineCap = 'round';
    k.shadowColor = '#2b8fff'; k.shadowBlur = 14;
    k.strokeStyle = 'rgba(60,150,255,.85)'; k.lineWidth = 2.2;
    k.beginPath();
    for (let i = 0; i < N; i++) { k.moveTo(a, gx(i)); k.lineTo(b, gx(i)); k.moveTo(gx(i), a); k.lineTo(gx(i), b); }
    k.stroke();
    k.shadowBlur = 0; k.strokeStyle = 'rgba(170,220,255,.9)'; k.lineWidth = 1;
    k.beginPath();
    for (let i = 0; i < N; i++) { k.moveTo(a, gx(i)); k.lineTo(b, gx(i)); k.moveTo(gx(i), a); k.lineTo(gx(i), b); }
    k.stroke();
    // 外框稍粗
    k.shadowColor = '#2b8fff'; k.shadowBlur = 10; k.strokeStyle = 'rgba(120,200,255,.95)'; k.lineWidth = 2;
    k.strokeRect(a, a, b - a, b - a);
    k.restore();
    // 星位光點
    k.save(); k.shadowColor = '#3da5ff'; k.shadowBlur = 14; k.fillStyle = '#cdeaff';
    for (const [x, y] of [[2, 2], [6, 2], [2, 6], [6, 6], [4, 4]]) {
      k.beginPath(); k.arc(gx(x), gx(y), cell * 0.09, 0, 6.2832); k.fill();
    }
    k.restore();
    // 座標
    k.fillStyle = 'rgba(160,210,255,.9)';
    k.font = `600 ${Math.max(10, cell * 0.3)}px Consolas,"Courier New",monospace`;
    k.textAlign = 'center'; k.textBaseline = 'middle';
    for (let i = 0; i < N; i++) {
      const t = COLS[i], n = String(N - i);
      k.fillText(t, gx(i), a * 0.5); k.fillText(t, gx(i), S - a * 0.5);
      k.fillText(n, a * 0.5, gx(i)); k.fillText(n, S - a * 0.5, gx(i));
    }
    boardLayer = c;
  }

  let stars = [];
  function buildBgLayer() {
    const W = innerWidth, H = innerHeight;
    const c = document.createElement('canvas');
    c.width = bgc.width; c.height = bgc.height;
    const k = c.getContext('2d'); k.scale(DPR, DPR);
    const rg = k.createRadialGradient(W * .5, H * .45, 0, W * .5, H * .5, Math.max(W, H) * .78);
    rg.addColorStop(0, '#0b2150'); rg.addColorStop(.45, '#061230'); rg.addColorStop(1, '#010309');
    k.fillStyle = rg; k.fillRect(0, 0, W, H);
    // 微弱景深透視網格(上下對稱,像一條科技隧道)
    const vx = W / 2, vy = H * 0.5;
    k.lineWidth = 1;
    for (const dir of [1, -1]) {
      const edge = dir > 0 ? H : 0;
      for (let j = 1; j <= 14; j++) {
        const u = (j / 14) ** 2.2, y = vy + (edge - vy) * u;
        k.strokeStyle = `rgba(60,140,255,${0.03 + 0.09 * u})`;
        k.beginPath(); k.moveTo(0, y); k.lineTo(W, y); k.stroke();
      }
      for (let n = -22; n <= 22; n++) {
        k.strokeStyle = 'rgba(60,140,255,.07)';
        k.beginPath(); k.moveTo(vx, vy); k.lineTo(vx + n * W * 0.1, edge); k.stroke();
      }
    }
    // 暗角
    const vg = k.createRadialGradient(W / 2, H / 2, Math.min(W, H) * .35, W / 2, H / 2, Math.max(W, H) * .8);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.72)');
    k.fillStyle = vg; k.fillRect(0, 0, W, H);
    bgLayer = c;
    stars = [];
    for (let i = 0; i < 140; i++) stars.push({ x: Math.random() * W, y: Math.random() * H, z: .2 + Math.random() * .8, tw: 1 + Math.random() * 3, ph: Math.random() * 9 });
  }

  function drawBg(t, dt) {
    const W = innerWidth, H = innerHeight;
    bg.setTransform(1, 0, 0, 1, 0, 0);
    bg.drawImage(bgLayer, 0, 0);
    bg.setTransform(DPR, 0, 0, DPR, 0, 0);
    // 星塵
    for (const s of stars) {
      s.y += s.z * 6 * dt; s.x += Math.sin(t * .2 + s.ph) * .06;
      if (s.y > H + 4) { s.y = -4; s.x = Math.random() * W; }
      const a = (.2 + .5 * s.z) * (.55 + .45 * Math.sin(t * s.tw + s.ph));
      bg.fillStyle = `rgba(150,200,255,${a})`;
      bg.beginPath(); bg.arc(s.x, s.y, s.z * 1.5, 0, 6.2832); bg.fill();
    }
    // 緩慢掃描帶
    const y = ((t * 55) % (H + 240)) - 120;
    const sg = bg.createLinearGradient(0, y - 60, 0, y + 60);
    sg.addColorStop(0, 'rgba(60,160,255,0)'); sg.addColorStop(.5, 'rgba(60,160,255,.045)'); sg.addColorStop(1, 'rgba(60,160,255,0)');
    bg.fillStyle = sg; bg.fillRect(0, y - 60, W, 120);
  }

  /* ============================================================
     水晶球棋子
     ============================================================ */
  function crystal(c, cx, cy, r, color, a) {
    const black = color === 1;
    c.save(); c.globalAlpha = a;
    // 外圍光暈
    let gl = c.createRadialGradient(cx, cy, r * .8, cx, cy, r * 1.5);
    gl.addColorStop(0, black ? 'rgba(40,120,255,.30)' : 'rgba(180,240,255,.36)'); gl.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = gl; c.beginPath(); c.arc(cx, cy, r * 1.5, 0, 6.2832); c.fill();
    // 本體(半透明)
    const b = c.createRadialGradient(cx - r * .32, cy - r * .38, r * .05, cx, cy, r);
    if (black) {
      b.addColorStop(0, 'rgba(95,140,210,.92)'); b.addColorStop(.35, 'rgba(22,38,78,.92)');
      b.addColorStop(.75, 'rgba(6,12,30,.94)'); b.addColorStop(1, 'rgba(2,6,18,.96)');
    } else {
      b.addColorStop(0, 'rgba(255,255,255,.96)'); b.addColorStop(.45, 'rgba(215,243,252,.88)');
      b.addColorStop(.85, 'rgba(150,208,228,.80)'); b.addColorStop(1, 'rgba(120,185,212,.78)');
    }
    c.fillStyle = b; c.beginPath(); c.arc(cx, cy, r, 0, 6.2832); c.fill();
    // 內部折射微光
    c.save(); c.beginPath(); c.arc(cx, cy, r, 0, 6.2832); c.clip();
    const ig = c.createRadialGradient(cx + r * .25, cy + r * .35, 0, cx + r * .25, cy + r * .35, r * .7);
    ig.addColorStop(0, black ? 'rgba(50,130,255,.38)' : 'rgba(120,230,255,.45)'); ig.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = ig; c.fillRect(cx - r, cy - r, r * 2, r * 2);
    // 邊緣光
    const rim = c.createRadialGradient(cx, cy, r * .72, cx, cy, r);
    rim.addColorStop(0, 'rgba(0,0,0,0)'); rim.addColorStop(1, black ? 'rgba(90,170,255,.55)' : 'rgba(200,252,255,.7)');
    c.fillStyle = rim; c.fillRect(cx - r, cy - r, r * 2, r * 2);
    c.restore();
    c.lineWidth = Math.max(1, r * .06);
    c.strokeStyle = black ? 'rgba(110,190,255,.55)' : 'rgba(220,255,255,.8)';
    c.beginPath(); c.arc(cx, cy, r - c.lineWidth / 2, 0, 6.2832); c.stroke();
    // 高光
    c.fillStyle = black ? 'rgba(225,240,255,.8)' : 'rgba(255,255,255,.95)';
    c.beginPath(); c.ellipse(cx - r * .34, cy - r * .4, r * .22, r * .12, -.7, 0, 6.2832); c.fill();
    c.fillStyle = black ? 'rgba(160,200,255,.35)' : 'rgba(255,255,255,.55)';
    c.beginPath(); c.arc(cx + r * .4, cy + r * .45, r * .06, 0, 6.2832); c.fill();
    c.restore();
  }

  /** 彈跳落子的運動學:回傳高度(格)與壓縮量 */
  function kin(tau) {
    if (tau >= TOT) return null;
    let h = 0, sq = 0;
    if (tau < DROP) { const u = tau / DROP; h = H0 * (1 - u * u); }
    else if (tau < DROP + B1) { const u = (tau - DROP) / B1; h = H1 * 4 * u * (1 - u); }
    else if (tau < DROP + B1 + B2) { const u = (tau - DROP - B1) / B2; h = H2 * 4 * u * (1 - u); }
    for (const [ti, amp] of [[DROP, .24], [DROP + B1, .13], [DROP + B1 + B2, .07]]) {
      const d = tau - ti;
      if (d >= 0 && d < SQ) sq = Math.max(sq, amp * Math.sin(Math.PI * d / SQ));
    }
    return { h, sx: 1 + sq * .55, sy: 1 - sq };
  }

  function drawStone(i, color, t, alpha) {
    const X = gx(i % N), Y = gx((i / N) | 0), r = cell * .46;
    let lift = 0, sx = 1, sy = 1, persp = 1, hr = 0;
    const an = stoneAnim[i];
    if (an) {
      const k = kin(t - an.t0);
      if (!k) delete stoneAnim[i];
      else { lift = k.h * cell; sx = k.sx; sy = k.sy; hr = k.h / H0; persp = 1 + .3 * hr; }
    }
    // 落點陰影(越高越淡越小)
    const sr = r * (1.15 - .3 * hr);
    const sg = g.createRadialGradient(X, Y + r * .2, 0, X, Y + r * .2, sr * 1.25);
    sg.addColorStop(0, `rgba(0,6,24,${(.6 - .4 * hr) * alpha})`); sg.addColorStop(1, 'rgba(0,6,24,0)');
    g.fillStyle = sg; g.beginPath(); g.ellipse(X, Y + r * .2, sr * 1.25, sr * 1.1, 0, 0, 6.2832); g.fill();
    g.save();
    g.translate(X, Y + r - lift); g.scale(sx * persp, sy * persp);
    crystal(g, 0, -r, r, color, alpha);
    g.restore();
  }

  function bracket(c, X, Y, h, l) {
    c.beginPath();
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      c.moveTo(X + sx * h, Y + sy * (h - l)); c.lineTo(X + sx * h, Y + sy * h); c.lineTo(X + sx * (h - l), Y + sy * h);
    }
    c.stroke();
  }

  /* ============================================================
     主繪製
     ============================================================ */
  function drawBoard(t, dt) {
    g.setTransform(DPR, 0, 0, DPR, 0, 0);
    g.clearRect(0, 0, S, S);
    let ox = 0, oy = 0;
    if (t < shakeUntil) { const k = (shakeUntil - t) / .4; ox = Math.sin(t * 95) * 6 * k; oy = Math.cos(t * 80) * 2.5 * k; }
    g.save(); g.translate(ox, oy);
    g.drawImage(boardLayer, 0, 0, S, S);

    const v = replay ? hist[replay.idx] : cur();
    const b = v.board, r = cell * .46;
    const showMarks = (phase === 'scoring' || phase === 'over') && !replay && sc;

    // 領地標記
    if (showMarks) {
      for (let i = 0; i < N * N; i++) {
        const tr = sc.terr[i]; if (tr !== 1 && tr !== 2) continue;
        const X = gx(i % N), Y = gx((i / N) | 0), s = cell * .26;
        g.fillStyle = tr === 1 ? 'rgba(40,110,255,.55)' : 'rgba(225,250,255,.7)';
        g.strokeStyle = tr === 1 ? 'rgba(120,190,255,.9)' : 'rgba(255,255,255,.95)';
        g.lineWidth = 1.2; g.fillRect(X - s / 2, Y - s / 2, s, s); g.strokeRect(X - s / 2, Y - s / 2, s, s);
      }
    }

    // 棋子
    const dset = new Set(dying.map((d) => d.i));
    for (let i = 0; i < N * N; i++) {
      const c = b[i]; if (!c || dset.has(i)) continue;
      const isDead = showMarks && dead.has(i);
      drawStone(i, c, t, isDead ? .32 : 1);
      if (isDead) {
        const X = gx(i % N), Y = gx((i / N) | 0), s = cell * .2;
        g.strokeStyle = '#ff4d6a'; g.lineWidth = 2.4; g.shadowColor = '#ff4d6a'; g.shadowBlur = 8;
        g.beginPath(); g.moveTo(X - s, Y - s); g.lineTo(X + s, Y + s); g.moveTo(X + s, Y - s); g.lineTo(X - s, Y + s); g.stroke();
        g.shadowBlur = 0;
      }
    }
    // 提子中的棋子:失去實體感 → 化為粒子
    for (const d of dying) {
      const u = (t - d.at) / FADE;
      if (u < 0) drawStone(d.i, d.color, t, 1);
      else if (u < 1) {
        const X = gx(d.i % N), Y = gx((d.i / N) | 0);
        const flick = .55 + .45 * Math.sin(t * 50 + d.i * 3);
        crystal(g, X + Math.sin(t * 80 + d.i) * 2 * u, Y, r * (1 - .2 * u), d.color, (1 - u) * (1 - u) * flick + .05 * (1 - u));
      }
    }
    dying = dying.filter((d) => !d.exp || t - d.at < FADE + .05);
    if (pend) drawStone(pend.i, pend.color, t, 1);

    // 最後一手 / 劫點
    if (v.last && v.last.i !== undefined) {
      const X = gx(v.last.i % N), Y = gx((v.last.i / N) | 0);
      g.save(); g.strokeStyle = v.last.color === 1 ? '#6fe3ff' : '#0f8db0'; g.lineWidth = 2;
      g.shadowColor = '#35e6ff'; g.shadowBlur = 8; g.beginPath(); g.arc(X, Y, r * .3, 0, 6.2832); g.stroke(); g.restore();
    }
    if (v.ko && phase === 'playing' && !busy) {
      const X = gx(v.ko.i % N), Y = gx((v.ko.i / N) | 0), s = cell * .2;
      g.save(); g.strokeStyle = '#ff5a6e'; g.lineWidth = 2; g.shadowColor = '#ff3d5a'; g.shadowBlur = 10;
      g.beginPath(); g.moveTo(X, Y - s); g.lineTo(X + s, Y); g.lineTo(X, Y + s); g.lineTo(X - s, Y); g.closePath(); g.stroke(); g.restore();
    }

    // 懸停:能量定位框 + 半透明預覽棋子
    if (hover && hover.legal && phase === 'playing' && !busy && !replay) {
      const X = gx(hover.x), Y = gx(hover.y), p = .6 + .3 * Math.sin(t * 5);
      g.save();
      g.fillStyle = 'rgba(60,200,255,.09)'; g.fillRect(X - cell * .45, Y - cell * .45, cell * .9, cell * .9);
      g.strokeStyle = `rgba(90,230,255,${p})`; g.lineWidth = 2; g.lineCap = 'round';
      g.shadowColor = '#35e6ff'; g.shadowBlur = 10; bracket(g, X, Y, cell * .45, cell * .2);
      g.restore();
      const sc2 = .94 + .04 * Math.sin(t * 4);
      g.save(); g.translate(X, Y); g.scale(sc2, sc2); crystal(g, 0, 0, r, cur().turn, .36); g.restore();
    }

    // 特效:掃描光線與能量波(疊加發光)
    g.save(); g.globalCompositeOperation = 'lighter';
    effects = effects.filter((e) => t - e.t0 < e.dur);
    for (const e of effects) {
      const age = t - e.t0; if (age < 0) continue;
      const u = age / e.dur;
      if (e.type === 'ring') {
        const rad = r * .6 + u * cell * 2.2, a = (1 - u) ** 1.5;
        g.lineWidth = 3.2 * (1 - u) + .6;
        g.strokeStyle = e.color === 1 ? `rgba(90,190,255,${a})` : `rgba(230,255,255,${a})`;
        g.beginPath(); g.arc(e.x, e.y, rad, 0, 6.2832); g.stroke();
      } else {
        const w = cell * 3.4, yy = e.y + (u * 2 - 1) * cell * 1.5, a = Math.sin(Math.PI * u);
        const lg = g.createLinearGradient(e.x - w / 2, 0, e.x + w / 2, 0);
        lg.addColorStop(0, 'rgba(120,220,255,0)'); lg.addColorStop(.5, `rgba(190,245,255,${.95 * a})`); lg.addColorStop(1, 'rgba(120,220,255,0)');
        g.fillStyle = lg; g.fillRect(e.x - w / 2, yy - 1.5, w, 3);
        const tg = g.createLinearGradient(0, yy - cell * .9, 0, yy);
        tg.addColorStop(0, 'rgba(80,190,255,0)'); tg.addColorStop(1, `rgba(80,190,255,${.22 * a})`);
        g.fillStyle = tg; g.fillRect(e.x - w / 2, yy - cell * .9, w, cell * .9);
      }
    }
    // 提子粒子
    const k = cell / 60;
    particles = particles.filter((p) => t - p.t0 < p.life);
    for (const p of particles) {
      const age = t - p.t0; if (age < 0) continue;
      const u = age / p.life;
      p.vx += Math.sin(p.seed + t * 3 + p.y * .04) * 90 * k * dt;
      p.vy += (Math.cos(p.seed * 1.3 + t * 2.5 + p.x * .04) * 90 - 25) * k * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      const a = (1 - u) ** 1.2 * (.6 + .4 * Math.sin(t * 30 + p.seed));
      g.fillStyle = `hsla(${p.h},100%,${p.l}%,${a * .18})`;
      g.beginPath(); g.arc(p.x, p.y, p.size * 2.4, 0, 6.2832); g.fill();
      g.fillStyle = `hsla(${p.h},100%,${Math.min(95, p.l + 15)}%,${a})`;
      g.beginPath(); g.arc(p.x, p.y, p.size * (1 - .5 * u), 0, 6.2832); g.fill();
    }
    g.restore();

    // 非法著法警示光效
    flashes = flashes.filter((f) => t - f.t0 < .55);
    for (const f of flashes) {
      const u = (t - f.t0) / .55, X = gx(f.x), Y = gx(f.y), a = 1 - u;
      g.save(); g.globalCompositeOperation = 'lighter';
      const rg = g.createRadialGradient(X, Y, 0, X, Y, cell * (.6 + u * .9));
      rg.addColorStop(0, `rgba(255,60,90,${.5 * a})`); rg.addColorStop(1, 'rgba(255,60,90,0)');
      g.fillStyle = rg; g.beginPath(); g.arc(X, Y, cell * 1.6, 0, 6.2832); g.fill();
      g.restore();
      g.save(); g.strokeStyle = `rgba(255,80,105,${a})`; g.lineWidth = 2.4; g.lineCap = 'round';
      g.shadowColor = '#ff3d5a'; g.shadowBlur = 12;
      bracket(g, X, Y, cell * .45, cell * .2);
      if (f.reason === 'suicide' || f.reason === 'ko') {
        const s = cell * .22; g.beginPath(); g.moveTo(X - s, Y - s); g.lineTo(X + s, Y + s); g.moveTo(X + s, Y - s); g.lineTo(X - s, Y + s); g.stroke();
      }
      rr(g, 3, 3, S - 6, S - 6, 17); g.lineWidth = 3; g.strokeStyle = `rgba(255,70,90,${a * .85})`; g.shadowBlur = 20; g.stroke();
      g.restore();
    }
    g.restore();
  }

  /* ---------- 教學用迷你棋盤 ---------- */
  let miniList = [];
  function drawMini(c, spec, t) {
    const n = spec.n || 5, W = 200, dpr = c._dpr, m = c.getContext('2d');
    m.setTransform(dpr, 0, 0, dpr, 0, 0); m.clearRect(0, 0, W, W);
    const cl = W / (n - 1 + 1.6), p = cl * .8, X = (x) => p + x * cl;
    rr(m, 1, 1, W - 2, W - 2, 12); m.fillStyle = '#061226'; m.fill();
    m.strokeStyle = 'rgba(60,150,255,.5)'; m.lineWidth = 1.2; m.stroke();
    m.save(); m.strokeStyle = 'rgba(100,180,255,.9)'; m.shadowColor = '#2b8fff'; m.shadowBlur = 6; m.lineWidth = 1.2;
    m.beginPath();
    for (let i = 0; i < n; i++) { m.moveTo(X(0), X(i)); m.lineTo(X(n - 1), X(i)); m.moveTo(X(i), X(0)); m.lineTo(X(i), X(n - 1)); }
    m.stroke(); m.restore();
    const pulse = .5 + .5 * Math.sin(t * 4);
    for (const [x, y, kind] of spec.marks || []) {
      const cx = X(x), cy = X(y);
      if (kind === 'tb' || kind === 'tw') {
        const s = cl * .26; m.fillStyle = kind === 'tb' ? 'rgba(40,110,255,.6)' : 'rgba(225,250,255,.75)';
        m.fillRect(cx - s / 2, cy - s / 2, s, s);
      } else if (kind === 'tn') {
        m.fillStyle = 'rgba(150,160,180,.6)'; m.beginPath(); m.arc(cx, cy, cl * .07, 0, 6.2832); m.fill();
      } else if (kind === 'lib') {
        m.save(); m.fillStyle = `rgba(80,235,255,${.55 + .4 * pulse})`; m.shadowColor = '#35e6ff'; m.shadowBlur = 10;
        m.beginPath(); m.arc(cx, cy, cl * .13, 0, 6.2832); m.fill(); m.restore();
      } else if (kind === 'hint') {
        m.save(); m.strokeStyle = `rgba(90,230,255,${.55 + .4 * pulse})`; m.lineWidth = 2; m.lineCap = 'round';
        m.shadowColor = '#35e6ff'; m.shadowBlur = 8; bracket(m, cx, cy, cl * .45, cl * .2); m.restore();
      }
    }
    for (const [x, y, col] of spec.stones || []) crystal(m, X(x), X(y), cl * .44, col, 1);
    for (const [x, y, kind] of spec.marks || []) {
      const cx = X(x), cy = X(y), s = cl * .22;
      if (kind === 'x') {
        m.save(); m.strokeStyle = '#ff4d6a'; m.lineWidth = 3; m.shadowColor = '#ff4d6a'; m.shadowBlur = 8; m.lineCap = 'round';
        m.beginPath(); m.moveTo(cx - s, cy - s); m.lineTo(cx + s, cy + s); m.moveTo(cx + s, cy - s); m.lineTo(cx - s, cy + s); m.stroke(); m.restore();
      } else if (kind === 'koq') {
        m.save(); m.strokeStyle = '#ff5a6e'; m.lineWidth = 2.4; m.shadowColor = '#ff3d5a'; m.shadowBlur = 10;
        m.beginPath(); m.moveTo(cx, cy - s * 1.2); m.lineTo(cx + s * 1.2, cy); m.lineTo(cx, cy + s * 1.2); m.lineTo(cx - s * 1.2, cy); m.closePath(); m.stroke(); m.restore();
      }
    }
  }

  /* ============================================================
     音效 / 特效觸發
     ============================================================ */
  function impactFx(i, color, t) {
    const X = gx(i % N), Y = gx((i / N) | 0);
    effects.push({ type: 'scan', x: X, y: Y, t0: t, dur: .5, color });
    effects.push({ type: 'ring', x: X, y: Y, t0: t, dur: .75, color });
    effects.push({ type: 'ring', x: X, y: Y, t0: t + .12, dur: .75, color });
  }

  function spawnDissolve(items, t) {
    const k = cell / 60;
    for (const it of items) {
      const X = gx(it.i % N), Y = gx((it.i / N) | 0), black = it.color === 1;
      for (let n = 0; n < 36; n++) {
        const a = Math.random() * 6.283, rad = Math.sqrt(Math.random()) * cell * .42, sp = (18 + Math.random() * 60) * k;
        particles.push({
          x: X + Math.cos(a) * rad, y: Y + Math.sin(a) * rad, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 10 * k,
          t0: t, life: .7 + Math.random() * .38, size: (1.1 + Math.random() * 2.4) * k * 1.2, seed: Math.random() * 100,
          h: black ? 200 + Math.random() * 30 : 165 + Math.random() * 30, l: black ? 60 : 85
        });
      }
    }
  }

  function toast(msg) {
    const el = $('#toast'); el.textContent = msg; el.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 1700);
  }

  function illegal(x, y, reason) {
    const t = now();
    flashes.push({ x, y, t0: t, reason });
    shakeUntil = t + .4;
    Snd.illegal();
    toast({
      occupied: '此處已有棋子',
      suicide: '禁著:自殺(落子後沒有氣,又無法提子)',
      ko: '禁著:打劫(不能立刻提回,請先下別處)'
    }[reason] || '不能下在這裡');
  }

  /* ============================================================
     遊戲流程
     ============================================================ */
  /** byAI=true 代表電腦(白棋)落子;玩家只能在輪到黑棋時下 */
  function playAt(x, y, byAI) {
    if ((busy && !byAI) || phase !== 'playing' || replay) return;
    const s = cur();
    if (!byAI && s.turn !== 1) return;
    const r = Engine.tryMove(s.board, x, y, s.turn, s.ko);
    if (!r.ok) { illegal(x, y, r.reason); return; }
    Snd.init();
    const t = now(), i = y * N + x, color = s.turn;
    busy = true; hover = null;
    stoneAnim[i] = { t0: t };
    pend = { i, color };
    const caps = r.captured.map((ci) => ({ i: ci, color: s.board[ci], at: t + DROP }));
    if (caps.length) dying = caps;               // 這些子在動畫結束前仍佔著棋盤
    after(DROP, () => {
      const tt = now();
      Snd.place(); impactFx(i, color, tt);
      if (caps.length) { spawnDissolve(caps, tt); Snd.capture(caps.length); }
    });
    after(DROP + B1, () => Snd.tick(.1));
    after(DROP + B1 + B2, () => Snd.tick(.05));
    // 提子動畫播完後才更新棋盤占用狀態
    after(DROP + (caps.length ? DISS : .06), () => {
      const ns = {
        board: r.board, turn: 3 - color, caps: s.caps.slice(), ko: r.ko, passes: 0,
        last: { i, color }, captured: r.captured.slice(), move: { i, color, pass: false }
      };
      ns.caps[color] += r.captured.length;
      hist.push(ns); pend = null; dying = []; busy = false;
      updateUI();
      maybeAI();
    });
    updateUI();
  }

  function playPass(byAI) {
    if ((busy && !byAI) || phase !== 'playing' || replay) return;
    if (!byAI && cur().turn !== 1) return;
    Snd.init();
    const s = cur();
    hist.push({
      board: s.board.slice(), turn: 3 - s.turn, caps: s.caps.slice(), ko: null, passes: s.passes + 1,
      last: { pass: true, color: s.turn }, captured: [], move: { pass: true, color: s.turn }
    });
    Snd.pass();
    if (cur().passes >= 2) enterScoring();
    updateUI();
    if (phase === 'playing') maybeAI();
  }

  /* ---------- 電腦(白棋)回合 ---------- */
  function maybeAI() {
    if (phase !== 'playing' || replay || cur().turn !== 2) return;
    busy = true; updateUI();                       // 思考中:鎖住玩家操作
    after(0.55, aiTurn);
  }
  function aiTurn() {
    busy = false;
    const s = cur();
    if (phase !== 'playing' || s.turn !== 2) { updateUI(); return; }
    const mv = GoAI.choose(s.board, 2, s.ko, s.last, s.passes === 1);
    if (mv.pass) playPass(true); else playAt(mv.x, mv.y, true);
  }

  function enterScoring() {
    phase = 'scoring'; dead = new Set(); recalc(); Snd.end();
  }
  function recalc() { sc = Engine.score(cur().board, dead); }

  function toggleDead(i) {
    const b = cur().board; if (!b[i]) return;
    const grp = Engine.group(b, i).stones, was = dead.has(i);
    for (const s of grp) was ? dead.delete(s) : dead.add(s);
    recalc(); Snd.click(); updateUI();
  }

  function finishGame() {
    phase = 'over'; recalc(); Snd.end();
    updateUI(); showResult(true);
  }

  function undo() {
    if (busy || replay || phase === 'over' || hist.length <= 1) return;
    hist.pop();
    if (hist.length > 1 && cur().turn === 2) hist.pop();     // 一次退回到玩家的回合
    if (phase === 'scoring') { phase = 'playing'; dead = new Set(); sc = null; }
    stoneAnim = {}; Snd.undo(); updateUI();
  }

  function reset() {
    gen++; sched = [];
    stopReplay();
    hist = [initState()]; phase = 'playing'; busy = false; pend = null; dead = new Set(); sc = null;
    stoneAnim = {}; dying = []; particles = []; effects = []; flashes = []; hover = null;
    closeModal(); updateUI(); Snd.start();
  }

  function newGame() {
    if (hist.length > 1 && phase !== 'over') {
      modal('開始新對局?', '<p>目前這局還沒結束,重新開始會清除盤面與棋譜。</p>', [
        { t: '取消', c: 'c4' }, { t: '重新開始', c: 'c2', f: reset }
      ]);
    } else reset();
  }

  /* ---------- 計分視窗 ---------- */
  const fmt = (n) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
  function scoreTable(r) {
    return `<table class="sc">
      <tr><th></th><th>活子</th><th>領地</th><th>貼目</th><th>合計</th></tr>
      <tr><td>黑方</td><td>${r.bs}</td><td>${r.bt}</td><td>0</td><td><b>${fmt(r.black)}</b></td></tr>
      <tr><td>白方</td><td>${r.ws}</td><td>${r.wt}</td><td>${r.komi}</td><td><b>${fmt(r.white)}</b></td></tr></table>`;
  }
  function showResult(final) {
    const r = sc || Engine.score(cur().board, dead), diff = r.black - r.white;
    if (final) {
      const w = diff > 0 ? '黑' : '白';
      modal('對局結束', `<div class="win">${w}方獲勝,領先 ${fmt(Math.abs(diff))} 點</div>${scoreTable(r)}
        <p style="font-size:13px;color:#8fb8e8">採面積計分(活子 + 圍住的空點),白方貼目 ${KOMI} 點。</p>`, [
        { t: '棋譜回放', c: 'c5', f: startReplay }, { t: '新對局', c: 'c1', f: reset }, { t: '關閉', c: 'c4' }
      ]);
    } else {
      const lead = diff > 0 ? `黑方領先 ${fmt(diff)} 點` : `白方領先 ${fmt(-diff)} 點`;
      modal('目前盤面估算', `<div class="win">${lead}</div>${scoreTable(r)}
        <p style="font-size:13px;color:#8fb8e8">這是以「現在盤面、不標記死子」的估算;正式計分會在雙方連續虛手後進行。</p>`,
        [{ t: '關閉', c: 'c4' }]);
    }
  }

  /* ============================================================
     棋譜回放
     ============================================================ */
  function startReplay() {
    closeModal(); stopReplay();
    replay = { idx: 0, timer: 0 };
    stoneAnim = {}; dying = []; particles = []; effects = [];
    updateUI();
  }
  function stopReplay() {
    if (replay && replay.timer) clearInterval(replay.timer);
    replay = null; stoneAnim = {}; dying = []; $('#rPlay').textContent = '▶';
  }
  function replayGoto(i, anim) {
    if (!replay) return;
    i = clamp(i, 0, hist.length - 1);
    const forward = anim && i === replay.idx + 1;
    replay.idx = i; stoneAnim = {}; dying = []; particles = []; effects = []; flashes = [];
    const st = hist[i];
    if (forward && st.move && !st.move.pass) {
      const t = now(), prev = hist[i - 1];
      stoneAnim[st.move.i] = { t0: t };
      const caps = st.captured.map((ci) => ({ i: ci, color: prev.board[ci], at: t + DROP, exp: true }));
      dying = caps;
      after(DROP, () => {
        if (!replay) return;
        const tt = now(); Snd.place(); impactFx(st.move.i, st.move.color, tt);
        if (caps.length) { spawnDissolve(caps, tt); Snd.capture(caps.length); }
      });
    } else if (forward && st.move && st.move.pass) Snd.pass();
    updateUI();
  }
  function replayToggle() {
    if (!replay) return;
    if (replay.timer) { clearInterval(replay.timer); replay.timer = 0; $('#rPlay').textContent = '▶'; return; }
    if (replay.idx >= hist.length - 1) replayGoto(0, false);
    $('#rPlay').textContent = '⏸';
    const step = () => {
      if (!replay) return;
      if (replay.idx >= hist.length - 1) { clearInterval(replay.timer); replay.timer = 0; $('#rPlay').textContent = '▶'; return; }
      replayGoto(replay.idx + 1, true);
    };
    step();
    replay.timer = setInterval(step, +$('#rSpeed').value);
  }
  function exportSGF() {
    const last = cur(); let res = '';
    if (phase === 'over' && sc) { const d = sc.black - sc.white; res = `RE[${d > 0 ? 'B' : 'W'}+${fmt(Math.abs(d))}]`; }
    let s = `(;GM[1]FF[4]SZ[9]KM[${KOMI}]PB[Player]PW[Computer]AP[1142915+FinalTerm]${res}`;
    for (let k = 1; k < hist.length; k++) {
      const m = hist[k].move, c = m.color === 1 ? 'B' : 'W';
      s += `;${c}[${m.pass ? '' : String.fromCharCode(97 + (m.i % N)) + String.fromCharCode(97 + ((m.i / N) | 0))}]`;
    }
    s += ')';
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([s], { type: 'application/x-go-sgf' }));
    a.download = 'FinalTerm-go9.sgf'; document.body.appendChild(a); a.click(); a.remove();
    void last;
  }

  /* ============================================================
     介面更新
     ============================================================ */
  function moveText(st) {
    if (!st.last) return '';
    const who = st.last.color === 1 ? '黑' : '白';
    return st.last.pass ? ` · ${who}方虛手` : ` · 上一手 ${coord(st.last.i)}`;
  }

  function updateUI() {
    ver++;
    const st = replay ? hist[replay.idx] : cur();
    $('#capB').textContent = '提子 ' + st.caps[1];
    $('#capW').textContent = '提子 ' + st.caps[2];
    const live = phase === 'playing' && !replay;
    $('#pB').classList.toggle('on', live && st.turn === 1);
    $('#pW').classList.toggle('on', live && st.turn === 2);

    let msg;
    if (replay) {
      msg = `棋譜回放:第 ${replay.idx} / ${hist.length - 1} 手` + (replay.idx ? moveText(st).replace('上一手', '本手') : '(開局)');
    } else if (phase === 'playing') {
      msg = (st.turn === 1 ? '輪到你(黑方)落子' : '白方(電腦)思考中…') + moveText(st);
      if (st.passes === 1) msg += '(對方虛手,若你也虛手即結束對局)';
    } else if (phase === 'scoring') {
      msg = `雙方連續虛手。點選棋盤上的死子來標記/取消,再按「確認計分」。目前 黑 ${fmt(sc.black)} : 白 ${fmt(sc.white)}`;
    } else {
      const d = sc.black - sc.white;
      msg = `對局結束:${d > 0 ? '黑' : '白'}方勝 ${fmt(Math.abs(d))} 點(黑 ${fmt(sc.black)} : 白 ${fmt(sc.white)})`;
    }
    $('#status').textContent = msg;

    $('#bUndo').disabled = busy || !!replay || phase === 'over' || hist.length <= 1;
    $('#bPass').disabled = busy || !!replay || phase !== 'playing' || st.turn !== 1;
    $('#bScore').disabled = busy;
    $('#bReplay').disabled = phase !== 'over' || !!replay;
    $('#scoreRow').hidden = phase !== 'scoring' || !!replay;
    $('#replayCtl').hidden = !replay;
    if (replay) { $('#rRange').max = hist.length - 1; $('#rRange').value = replay.idx; }

    // 棋譜清單
    const log = $('#log');
    let html = '';
    for (let k = 1; k < hist.length; k++) {
      const m = hist[k].move, act = replay ? k === replay.idx : k === hist.length - 1;
      const cap = hist[k].captured.length ? '×' + hist[k].captured.length : '';
      html += `<span class="mv${act ? ' act' : ''}${replay ? ' rp' : ''}" data-k="${k}">${k}.${m.color === 1 ? '●' : '○'}${m.pass ? '虛手' : coord(m.i)}${cap}</span>`;
    }
    log.innerHTML = html || '<span style="color:#5d84b8;font-size:12px">尚未落子</span>';
    const a = log.querySelector('.act'); if (a) a.scrollIntoView({ block: 'nearest' });

    if (lastCell) setHover(lastCell.x, lastCell.y, true);
  }

  /* ============================================================
     滑鼠 / 觸控
     ============================================================ */
  function toCell(e) {
    const rc = cv.getBoundingClientRect();
    const px = (e.clientX - rc.left) / rc.width * S, py = (e.clientY - rc.top) / rc.height * S;
    const x = Math.round((px - PAD * cell) / cell), y = Math.round((py - PAD * cell) / cell);
    if (x < 0 || y < 0 || x >= N || y >= N) return null;
    return { x, y };
  }
  function setHover(x, y, force) {
    if (x == null) { hover = null; cv.style.cursor = 'default'; return; }
    const i = y * N + x;
    if (!force && hover && hover.i === i && hover.ver === ver) return;
    let legal = false;
    if (phase === 'playing' && !busy && !replay) {
      const s = cur(); legal = s.turn === 1 && Engine.tryMove(s.board, x, y, s.turn, s.ko).ok;
    }
    hover = { x, y, i, legal, ver };
    const canDead = phase === 'scoring' && !replay && cur().board[i];
    cv.style.cursor = legal || canDead ? 'pointer' : 'default';
  }
  cv.addEventListener('pointermove', (e) => { const p = toCell(e); lastCell = p; p ? setHover(p.x, p.y) : setHover(null); });
  cv.addEventListener('pointerleave', () => { lastCell = null; setHover(null); });
  cv.addEventListener('pointerdown', (e) => {
    Snd.init();
    const p = toCell(e); if (!p) return;
    lastCell = p;
    if (phase === 'playing') playAt(p.x, p.y);
    else if (phase === 'scoring' && !replay) toggleDead(p.y * N + p.x);
  });

  /* ============================================================
     對話框與新手教學
     ============================================================ */
  function closeModal() { $('#modal').hidden = true; miniList = []; }
  function modal(title, html, buttons) {
    const m = $('#modal');
    m.querySelector('h2').textContent = title;
    m.querySelector('.body').innerHTML = html;
    const ac = m.querySelector('.actions'); ac.innerHTML = '';
    for (const b of buttons) {
      const el = document.createElement('button');
      el.className = 'neon ' + (b.c || 'c1'); el.textContent = b.t;
      el.addEventListener('click', () => { Snd.init(); Snd.click(); if (!b.keep) closeModal(); if (b.f) b.f(); });
      ac.appendChild(el);
    }
    m.hidden = false;
    return m;
  }

  const TUT = [
    {
      h: '歡迎來到九路圍棋',
      p: ['棋盤是 9×9 的線,棋子下在<b>線與線的交叉點</b>上,不是格子裡。',
        '<b>黑棋先下</b>,雙方輪流各下一子;下了就不能移動。你執黑先下,<b>電腦執白</b>。',
        '目標:用棋子圍出比對手更多的地盤。'],
      minis: [{ n: 5, stones: [[1, 1, 1], [3, 1, 2], [3, 3, 1], [1, 3, 2]], marks: [[2, 2, 'hint']] }]
    },
    {
      h: '氣:棋子的生命線',
      p: ['棋子上下左右<b>相鄰的空交叉點</b>就是它的「氣」(青色亮點)。',
        '相連的同色棋子組成「棋串」,共用所有的氣。',
        '邊與角的棋子氣比較少,更容易被吃。'],
      minis: [
        { n: 5, stones: [[2, 2, 1]], marks: [[1, 2, 'lib'], [3, 2, 'lib'], [2, 1, 'lib'], [2, 3, 'lib']] },
        { n: 5, stones: [[1, 2, 1], [2, 2, 1]], marks: [[0, 2, 'lib'], [3, 2, 'lib'], [1, 1, 'lib'], [2, 1, 'lib'], [1, 3, 'lib'], [2, 3, 'lib']] }
      ]
    },
    {
      h: '提子:把對手的氣全部佔滿',
      p: ['當一個棋串的氣被對手全部佔滿(氣為 0),就會被提走。',
        '左圖白子只剩最後一口氣,黑下在亮框處就能提子。',
        '被提走的棋子會化為粒子消散,提子數累計在右側計分欄。'],
      minis: [
        { n: 5, stones: [[2, 2, 2], [1, 2, 1], [3, 2, 1], [2, 1, 1]], marks: [[2, 3, 'hint']] },
        { n: 5, stones: [[1, 2, 1], [3, 2, 1], [2, 1, 1], [2, 3, 1]], marks: [] }
      ], arrow: true
    },
    {
      h: '禁止自殺',
      p: ['不能把棋子下在「落子後自己的棋串氣為 0」的位置,這叫自殺,是禁著。',
        '但如果這一手<b>同時能提掉對手的子</b>,就不算自殺。',
        '下了禁著時,盤面會微微震動並出現紅色警示,而且<b>不會消耗你的回合</b>。'],
      minis: [{ n: 5, stones: [[1, 2, 2], [3, 2, 2], [2, 1, 2], [2, 3, 2]], marks: [[2, 2, 'x']] }]
    },
    {
      h: '打劫',
      p: ['有些形狀會讓雙方無限互相提回。規則是:被提的一方<b>不能立刻提回</b>,必須先下別處,下一手才能回來。',
        '圖中黑剛提掉一子,白不能馬上在紅色菱形處提回。盤面上的紅色菱形就是目前的劫點。'],
      minis: [{ n: 5, stones: [[1, 1, 1], [1, 3, 1], [0, 2, 1], [2, 2, 1], [2, 1, 2], [2, 3, 2], [3, 2, 2]], marks: [[1, 2, 'koq']] }]
    },
    {
      h: '結束與計分',
      p: ['雙方<b>連續虛手(Pass)</b>即結束對局。',
        '接著點選棋盤上的死子標記,再按「確認計分」。',
        '採<b>面積計分</b>:每方 = 活子數 + 圍住的空點。白方貼目 5.5 點,點數較多者獲勝。'],
      minis: [{
        n: 5, stones: [[1, 0, 1], [1, 1, 1], [1, 2, 1], [1, 3, 1], [1, 4, 1], [3, 0, 2], [3, 1, 2], [3, 2, 2], [3, 3, 2], [3, 4, 2]],
        marks: [0, 1, 2, 3, 4].flatMap((y) => [[0, y, 'tb'], [4, y, 'tw'], [2, y, 'tn']])
      }]
    },
    {
      h: '操作與功能',
      p: ['<ul><li>滑鼠移到棋盤:<b>合法</b>的位置會出現能量定位框,點一下即可落子。</li>' +
        '<li>「悔棋」回到上一手;「虛手 Pass」放棄這一手;「計分」隨時估算目前點數。</li>' +
        '<li>「音效」與「音樂」可分別開關電子音效與背景音樂。快捷鍵:P 虛手、U 悔棋(悔棋會一次退回到你的回合)。</li>' +
        '<li>對局結束後可用「棋譜回放」逐手重播,也能匯出 SGF 棋譜。</li></ul>']
    }
  ];

  function showTutorial(page) {
    page = clamp(page || 0, 0, TUT.length - 1);
    const d = TUT[page];
    let body = d.p.map((s) => (s.startsWith('<ul>') ? s : `<p>${s}</p>`)).join('');
    if (d.minis) {
      body += '<div class="minis">' + d.minis.map((_, k) => (k && d.arrow ? '<span class="arr">➜</span>' : '') + `<canvas data-k="${k}"></canvas>`).join('') + '</div>';
    }
    body += '<div class="dots">' + TUT.map((_, k) => `<i class="${k === page ? 'on' : ''}"></i>`).join('') + '</div>';
    const btns = [];
    btns.push({ t: '略過教學', c: 'c4' });
    if (page > 0) btns.push({ t: '上一頁', c: 'c3', keep: true, f: () => showTutorial(page - 1) });
    if (page < TUT.length - 1) btns.push({ t: '下一頁', c: 'c1', keep: true, f: () => showTutorial(page + 1) });
    else btns.push({ t: '開始對局', c: 'c5' });
    const m = modal(`新手教學 ${page + 1} / ${TUT.length}:${d.h}`, body, btns);
    miniList = [];
    m.querySelectorAll('canvas').forEach((c) => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      c._dpr = dpr; c.width = 200 * dpr; c.height = 200 * dpr;
      miniList.push({ c, spec: d.minis[+c.dataset.k] });
    });
  }

  /* ============================================================
     按鈕與鍵盤
     ============================================================ */
  const click = (id, fn) => $(id).addEventListener('click', () => { Snd.init(); Snd.click(); fn(); });
  click('#bNew', newGame);
  click('#bUndo', undo);
  click('#bPass', playPass);
  click('#bScore', () => showResult(false));
  click('#bHelp', () => showTutorial(0));
  click('#bReplay', startReplay);
  click('#bConfirm', finishGame);
  click('#bResume', undo);
  click('#bSnd', () => { const m = Snd.toggle(); $('#bSnd').textContent = m ? '音效:關' : '音效:開'; });
  click('#bMus', () => { const on = Snd.musicToggle(); $('#bMus').textContent = on ? '音樂:開' : '音樂:關'; });
  click('#rFirst', () => { replayHalt(); replayGoto(0, false); });
  click('#rPrev', () => { replayHalt(); replayGoto(replay.idx - 1, false); });
  click('#rNext', () => { replayHalt(); replayGoto(replay.idx + 1, true); });
  click('#rLast', () => { replayHalt(); replayGoto(hist.length - 1, false); });
  click('#rPlay', replayToggle);
  click('#rSgf', exportSGF);
  click('#rExit', () => { stopReplay(); updateUI(); });
  function replayHalt() { if (replay && replay.timer) { clearInterval(replay.timer); replay.timer = 0; $('#rPlay').textContent = '▶'; } }
  $('#rRange').addEventListener('input', (e) => { replayHalt(); replayGoto(+e.target.value, false); });
  $('#rSpeed').addEventListener('change', () => { if (replay && replay.timer) { replayHalt(); replayToggle(); } });
  $('#log').addEventListener('click', (e) => {
    const el = e.target.closest('.mv'); if (el && replay) { replayHalt(); replayGoto(+el.dataset.k, false); }
  });
  document.addEventListener('pointerdown', () => Snd.init());
  document.addEventListener('keydown', (e) => {
    if (!$('#modal').hidden) { if (e.key === 'Escape') closeModal(); return; }
    const k = e.key.toLowerCase();
    if (replay) {
      if (e.key === 'ArrowRight') { replayHalt(); replayGoto(replay.idx + 1, true); }
      else if (e.key === 'ArrowLeft') { replayHalt(); replayGoto(replay.idx - 1, false); }
      else if (e.key === ' ') { e.preventDefault(); replayToggle(); }
      return;
    }
    if (k === 'p') playPass(); else if (k === 'u') undo();
  });

  /* ============================================================
     啟動
     ============================================================ */
  let lastT = now();
  function frame() {
    const t = now(), dt = Math.min(.05, t - lastT); lastT = t;
    runSched(t);
    drawBg(t, dt);
    drawBoard(t, dt);
    for (const m of miniList) drawMini(m.c, m.spec, t);
    requestAnimationFrame(frame);
  }

  window.addEventListener('resize', resize);
  if (window.ResizeObserver) new ResizeObserver(resize).observe($('#boardWrap'));
  resize();
  updateUI();
  showTutorial(0);                       // 一開始先出現新手教學
  requestAnimationFrame(frame);

  // 供測試用
  window.__go = { playAt, playPass, undo, reset, get state() { return { hist, phase, busy, dead } }, finishGame, startReplay, replayGoto };
})();
