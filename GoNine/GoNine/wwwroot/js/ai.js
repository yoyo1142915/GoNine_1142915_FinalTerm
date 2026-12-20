'use strict';
/* ============================================================
   電腦對手(白棋)— 評分式 AI,依賴 engine.js
   評估項目:提子、救自己被叫吃的棋、叫吃對手、避免自打吃、
   不填自己的眼、預判對手下一手能提多少、位置偏好與就近應手。
   ============================================================ */
const GoAI = (function () {
  const nb = Engine.nbrs;

  function legalMoves(board, color, ko) {
    const out = [];
    for (let i = 0; i < N * N; i++) {
      if (board[i]) continue;
      const r = Engine.tryMove(board, i % N, (i / N) | 0, color, ko);
      if (r.ok) { r.i = i; out.push(r); }
    }
    return out;
  }

  function evaluate(board, color, m, last) {
    const opp = 3 - color, i = m.i, x = i % N, y = (i / N) | 0, nbb = m.board;
    let sc = m.captured.length * 10;
    const own = Engine.group(nbb, i);

    // 自打吃(落子後只剩一口氣且沒提子)
    if (own.libs.size === 1) sc -= m.captured.length ? 2 : 6 * own.stones.length + 4;

    // 叫吃對手
    const seen = new Set();
    for (const n of nb(i)) {
      if (nbb[n] === opp && !seen.has(n)) {
        const g = Engine.group(nbb, n);
        g.stones.forEach((s) => seen.add(s));
        if (g.libs.size === 1) sc += 4 + 1.5 * g.stones.length;
        else if (g.libs.size === 2) sc += 1;
      }
    }
    // 救自己被叫吃的棋串
    const seen2 = new Set();
    for (const n of nb(i)) {
      if (board[n] === color && !seen2.has(n)) {
        const g = Engine.group(board, n);
        g.stones.forEach((s) => seen2.add(s));
        if (g.libs.size === 1 && own.libs.size >= 2) sc += 7 + 2 * g.stones.length;
      }
    }
    // 不填自己的眼
    if (!m.captured.length && nb(i).every((n) => board[n] === color)) sc -= 18;

    // 位置:避開邊線、偏好中央、就近應手
    const edge = Math.min(x, y, N - 1 - x, N - 1 - y);
    sc += edge === 0 ? -2.5 : edge === 1 ? 0.3 : 1;
    sc += 2.5 - 0.35 * Math.hypot(x - 4, y - 4);
    if (last && last.i !== undefined) {
      if (Math.hypot(x - (last.i % N), y - ((last.i / N) | 0)) <= 2.3) sc += 1.2;
    }
    sc += Math.min(own.libs.size, 4) * 0.4;

    // 預判:對手下一手最多能提幾顆
    let worst = 0;
    for (let j = 0; j < N * N; j++) {
      if (nbb[j]) continue;
      const r = Engine.tryMove(nbb, j % N, (j / N) | 0, opp, m.ko);
      if (r.ok && r.captured.length > worst) worst = r.captured.length;
    }
    sc -= 7 * worst;
    return sc + Math.random() * 0.6;
  }

  /** 回傳 {x,y} 或 {pass:true} */
  function choose(board, color, ko, last, oppPassed) {
    const moves = legalMoves(board, color, ko);
    if (!moves.length) return { pass: true };

    // 對手剛虛手,而且我方已領先 → 也虛手結束(開局階段不會這樣做)
    if (oppPassed) {
      const stones = board.filter(Boolean).length;
      if (stones >= 10) {
        const s = Engine.score(board, new Set());
        const mine = color === 2 ? s.white : s.black, theirs = color === 2 ? s.black : s.white;
        if (mine > theirs) return { pass: true };
      }
    }
    let best = null, bs = -Infinity;
    for (const m of moves) {
      const sc = evaluate(board, color, m, last);
      if (sc > bs) { bs = sc; best = m; }
    }
    if (bs < -3) return { pass: true };      // 剩下的都是壞棋 → 虛手
    return { x: best.i % N, y: (best.i / N) | 0 };
  }

  return { choose };
})();
