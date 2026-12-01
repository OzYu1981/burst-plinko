/* Plinko multiplier tables (Plan B: risk = volatility/feel, house edge via hidden tilt).
   bins = rows + 1 (always odd because rows is even -> exact center jackpot). */
(function (global) {
  // relative shape per risk: edge / near / mid / jackpot(center)
  const RISK = {
    low:  { edge: 0.5, near: 1.0, mid: 1.6, jackpot: 9 },
    med:  { edge: 0.3, near: 0.7, mid: 2.2, jackpot: 26 },
    high: { edge: 0.2, near: 0.5, mid: 3.5, jackpot: 130 },
  };

  // Multiplier table tuned for EDGE-GUIDED physical distribution.
  // Measured: edges=66%, near=17%, mid=12%, jackpot(center)=1.8%
  // Each row gives ~90% measured RTP against this distribution.
  function buildTable(bins, risk) {
    const n = bins;
    const tpl = {
      // Tuned for guide=0.38: center hits ~4%, non-center EV~0.645 → each gives ~90% RTP
      low:  [0.45, 0.8, 1.0, 1.2, 1.5,  4,   1.5, 1.2, 1.0, 0.8, 0.45],
      med:  [0.35, 0.6, 0.8, 1.2, 1.5,  6,   1.5, 1.2, 0.8, 0.6, 0.35],
      high: [0.10, 0.2, 0.3, 0.5, 0.8,  16,  0.8, 0.5, 0.3, 0.2, 0.10],
    };
    const template = tpl[risk] || tpl.med;
    if (n === template.length) return template.slice();
    // 偶數格（正式版v1：第1排3顆釘 → 10格）：中央兩格合併成大獎格，
    // 兩格都直接給 jackpot 倍率（例如 6x），左右兩側再各自內插
    if (n % 2 === 0) {
      const jackpot = template[(template.length - 1) / 2];          // 模板正中央的大獎倍率
      const leftTpl = template.slice(0, (template.length - 1) / 2); // 模板左半（不含大獎）
      const side = n / 2 - 1;                                       // 單側格數
      const left = [];
      for (let j = 0; j < side; j++) {
        const t = side > 1 ? j / (side - 1) * (leftTpl.length - 1) : 0;
        const lo = Math.floor(t), hi = Math.min(lo + 1, leftTpl.length - 1);
        left.push(+(leftTpl[lo] + (t - lo) * (leftTpl[hi] - leftTpl[lo])).toFixed(2));
      }
      return left.concat([jackpot, jackpot], left.slice().reverse());
    }
    const arr = [];
    for (let j = 0; j < n; j++) {
      const t = j / (n - 1) * (template.length - 1);
      const lo = Math.floor(t), hi = Math.min(lo + 1, template.length - 1);
      arr.push(+(template[lo] + (t - lo) * (template[hi] - template[lo])).toFixed(2));
    }
    return arr;
  }

  function fmt(m) {
    if (m >= 100) return m + 'x';
    if (Number.isInteger(m)) return m + 'x';
    return m + 'x';
  }

  // Normal weights: engineered to hit an EXACT target RTP, edge-weighted ("win less, lose more").
  // edgePref (0..1) shapes how outward the distribution leans (feel/variance), RTP stays = target.
  function buildWeights(mults, rtpTarget, edgePref, maxCenterProb) {
    const n = mults.length, c = (n - 1) / 2;
    // 偶數格：中央兩格（合併大獎）一起當作 center 處理
    const isC = n % 2 === 0
      ? (j) => j === n / 2 - 1 || j === n / 2
      : (j) => j === c;
    const k = 0.2 + edgePref * 3;
    const g = []; let gs = 0;
    for (let j = 0; j < n; j++) {
      if (isC(j)) { g.push(0); continue; }
      const d = Math.abs(j - c) / c;          // 0..1
      const w = Math.pow(d, k) + 0.04;        // higher edgePref -> more edge weight
      g.push(w); gs += w;
    }
    for (let j = 0; j < n; j++) g[j] /= gs;   // normalize over non-center
    const A = mults.reduce((s, m, j) => isC(j) ? s : s + g[j] * m, 0);
    const mc = mults[Math.floor(c)];          // 大獎倍率（偶數格時兩格同值）
    let pc = (rtpTarget - A) / (mc - A);
    pc = Math.max(0, Math.min(maxCenterProb != null ? maxCenterProb : 0.5, pc));
    // 偶數格：大獎機率 pc 平分給中央兩格
    const cShare = n % 2 === 0 ? pc / 2 : pc;
    return mults.map((m, j) => isC(j) ? cShare : (1 - pc) * g[j]);
  }

  // Bonus weights: heavily concentrated on the center jackpot (the funnel effect).
  function buildBonusWeights(mults, centerChance) {
    const n = mults.length, c = (n - 1) / 2;
    // 偶數格：中央兩格一起當 center（機率平分）
    const isC = n % 2 === 0
      ? (j) => j === n / 2 - 1 || j === n / 2
      : (j) => j === c;
    const cShare = n % 2 === 0 ? centerChance / 2 : centerChance;
    const rest = 1 - centerChance; let rs = 0; const g = [];
    for (let j = 0; j < n; j++) {
      if (isC(j)) { g.push(0); continue; }
      const d = Math.abs(j - c) / c;
      const v = Math.exp(-d * 3);
      g.push(v); rs += v;
    }
    return mults.map((m, j) => isC(j) ? cShare : rest * g[j] / rs);
  }

  function pick(w) {
    const r = Math.random(); let a = 0;
    for (let j = 0; j < w.length; j++) { a += w[j]; if (r <= a) return j; }
    return w.length - 1;
  }

  // Pick a target bin biased toward the player's drop position (0..1), while keeping the
  // center jackpot probability house-controlled (independent of where you drop).
  function pickWithDrop(weights, dropPos) {
    const n = weights.length, c = (n - 1) / 2;
    // 偶數格：中央兩格一起當 center 鎖定機率
    const isC = n % 2 === 0
      ? (j) => j === n / 2 - 1 || j === n / 2
      : (j) => j === c;
    const tc = dropPos * (n - 1);
    const sigma = Math.max(1.0, n * 0.30);
    const wc = n % 2 === 0 ? weights[n/2 - 1] + weights[n/2] : weights[c];
    const arr = new Array(n); let s = 0;
    for (let j = 0; j < n; j++) {
      if (isC(j)) { arr[j] = 0; continue; }
      const k = Math.exp(-Math.pow((j - tc) / sigma, 2));
      arr[j] = weights[j] * k; s += arr[j];
    }
    for (let j = 0; j < n; j++) {
      if (isC(j)) continue;
      arr[j] = s > 0 ? arr[j] / s * (1 - wc) : (1 - wc) / (n - 1);
    }
    if (n % 2 === 0) { arr[n/2 - 1] = wc / 2; arr[n/2] = wc / 2; }
    else arr[c] = wc;
    return pick(arr);
  }

  function expectedRTP(mults, w) {
    return mults.reduce((s, m, j) => s + m * w[j], 0);
  }

  global.PlinkoTables = { buildTable, fmt, RISK, buildWeights, buildBonusWeights, pick, pickWithDrop, expectedRTP };
})(window);
