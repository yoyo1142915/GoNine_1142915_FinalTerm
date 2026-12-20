'use strict';
/* ============================================================
   1142915+FinalTerm  九路圍棋 — 規則引擎(純邏輯,不碰畫面)
   棋盤以長度 81 的陣列表示:0 = 空, 1 = 黑, 2 = 白
   index = y * 9 + x  (x 由左到右、y 由上到下)
   ============================================================ */
const N = 9;
const KOMI = 5.5;

const Engine = (function () {
  const nbrs = (i) => {
    const x = i % N, y = (i / N) | 0, r = [];
    if (x > 0) r.push(i - 1);
    if (x < N - 1) r.push(i + 1);
    if (y > 0) r.push(i - N);
    if (y < N - 1) r.push(i + N);
    return r;
  };

  /** 取得 i 所在的棋串:回傳 { stones: [...], libs: Set(氣的位置) } */
  function group(b, i) {
    const c = b[i];
    const stones = [i], seen = new Set([i]), libs = new Set();
    for (let k = 0; k < stones.length; k++) {
      for (const n of nbrs(stones[k])) {
        if (b[n] === 0) libs.add(n);
        else if (b[n] === c && !seen.has(n)) { seen.add(n); stones.push(n); }
      }
    }
    return { stones, libs };
  }

  /**
   * 嘗試落子。
   * 回傳 { ok:false, reason } 或 { ok:true, board, captured:[i...], ko:{i,color}|null, libs }
   * reason: 'occupied' 已有棋子 / 'ko' 打劫禁著 / 'suicide' 自殺禁著
   */
  function tryMove(b, x, y, color, ko) {
    const i = y * N + x;
    if (b[i] !== 0) return { ok: false, reason: 'occupied' };
    if (ko && ko.i === i && ko.color === color) return { ok: false, reason: 'ko' };

    const nb = b.slice();
    nb[i] = color;
    const opp = 3 - color;
    const captured = [];

    // 1) 先提掉氣為 0 的對方棋串
    for (const n of nbrs(i)) {
      if (nb[n] === opp) {
        const g = group(nb, n);
        if (g.libs.size === 0) {
          for (const s of g.stones) { nb[s] = 0; captured.push(s); }
        }
      }
    }
    // 2) 再檢查自己的棋串還有沒有氣(沒有且沒提子 = 自殺)
    const own = group(nb, i);
    if (own.libs.size === 0) return { ok: false, reason: 'suicide' };

    // 3) 打劫:只提一子、自己是單子且只剩一口氣 → 對手不能立刻提回
    let newKo = null;
    if (captured.length === 1 && own.stones.length === 1 && own.libs.size === 1) {
      newKo = { i: captured[0], color: opp };
    }
    return { ok: true, board: nb, captured, ko: newKo, libs: own.libs.size };
  }

  /**
   * 面積計分(中國規則):活子數 + 被單一顏色圍住的空點。
   * dead: Set(被標記為死子的位置),計分時先從盤面拿掉。
   * terr[i]: 0 棋子 / 1 黑地 / 2 白地 / 3 公共空點
   */
  function score(b, dead) {
    const bb = b.slice();
    if (dead) for (const i of dead) bb[i] = 0;
    let bs = 0, ws = 0, bt = 0, wt = 0;
    const terr = new Array(N * N).fill(0);
    const seen = new Array(N * N).fill(false);
    for (let i = 0; i < N * N; i++) {
      if (bb[i] === 1) bs++;
      else if (bb[i] === 2) ws++;
    }
    for (let i = 0; i < N * N; i++) {
      if (bb[i] !== 0 || seen[i]) continue;
      const region = [i], borders = new Set();
      seen[i] = true;
      for (let k = 0; k < region.length; k++) {
        for (const n of nbrs(region[k])) {
          if (bb[n] === 0) { if (!seen[n]) { seen[n] = true; region.push(n); } }
          else borders.add(bb[n]);
        }
      }
      const t = borders.size === 1 ? [...borders][0] : 3;
      for (const r of region) terr[r] = t;
      if (t === 1) bt += region.length;
      else if (t === 2) wt += region.length;
    }
    return { bs, ws, bt, wt, black: bs + bt, white: ws + wt + KOMI, komi: KOMI, terr };
  }

  return { tryMove, group, score, nbrs };
})();

if (typeof module !== 'undefined') module.exports = { Engine, N, KOMI };
