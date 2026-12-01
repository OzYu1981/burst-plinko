/* Plinko physics engine — circle ball vs angled platform-bars.
   Real gravity / restitution / friction. Hidden per-peg tilt steers the ball:
   - normal play: bars angle OUTWARD (house edge) -> balls drift to low-mult edges
   - bonus drop: bars angle INWARD -> funnel toward center 50x
   Tilt is drawn FLAT unless debug=true (hidden mechanic). */
(function (global) {
  // 畫面基準尺寸：預設 430x880（V1.1/V2/V3 舊版沿用，不受影響）。
  // 各版本 HTML 可在載入 engine.js「之前」設定 window.PLINKO_DEVICE_SIZE = {W:寬, H:高} 來覆寫。
  // 正式版v1 設定為 540x960（= 1080x1920 的一半，9:16 直式比例，給高解析素材用）。
  const DEVICE_W = (global.PLINKO_DEVICE_SIZE && global.PLINKO_DEVICE_SIZE.W) || 430;
  const DEVICE_H = (global.PLINKO_DEVICE_SIZE && global.PLINKO_DEVICE_SIZE.H) || 880;
  const BOARD_TOP = 104, BOARD_BOTTOM = 648;
  const MARGIN = 18;

  function sign(x){ return x > 0 ? 1 : x < 0 ? -1 : 0; }
  function clamp(v,a,b){ return v<a?a:v>b?b:v; }
  function rand(a,b){ return a + Math.random()*(b-a); }

  class PlinkoEngine {
    constructor(canvas, params) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.params = params;
      this.rows = 8;
      this.cols = 7;
      this.dropPos = 0.5;
      this.theme = {};
      this.MARGIN = MARGIN;
      this.DEVICE_W = DEVICE_W;
      this.pegStates = {};   // V2: peg index -> {type, expireAt}
      this.extraPegs = [];   // V2: temporary added pegs
      this.onAfterRender = null;
      this.onLand = null;
      this.mults = [];
      this.balls = [];
      this.debug = false;
      this.onLand = null;
      this.flashGate = -1; this.flashT = 0;
      this._resize();
      this.build();
      this._loop = this._loop.bind(this);
      this._last = performance.now();
      requestAnimationFrame(this._loop);
    }

    _resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      this.canvas.width = DEVICE_W * dpr;
      this.canvas.height = DEVICE_H * dpr;
      this.canvas.style.width = DEVICE_W + 'px';
      this.canvas.style.height = DEVICE_H + 'px';
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    setRows(r){ this.rows = r; this.build(); }
    setMults(m){
      this.mults = m.slice();
      this.rebuildBinWidths();
    }

    // Recompute variable-width bins (high mult = narrow opening, low mult = wide)
    rebuildBinWidths() {
      const m = this.mults;
      if (!m || m.length !== this.bins) return;
      const usableW = DEVICE_W - 2 * MARGIN;

      // Manual override: use explicit pixel widths if provided
      // 支援兩種格式：
      //   陣列 [..]＝單一規格（長度需等於格數）
      //   物件 {10:[..], 14:[..], 16:[..]}＝依格數自動選用對應規格（正式版v1：7/11/13排各一套）
      const ovSrc = this.params.binWidthOverride;
      const override = Array.isArray(ovSrc) ? ovSrc : (ovSrc && ovSrc[this.bins]);
      let widths;
      if (Array.isArray(override) && override.length === this.bins) {
        const total = override.reduce((a,b)=>a+b, 0);
        const scale = usableW / total;
        widths = override.map(w => w * scale);
      } else {
        const jackpotMinW = (this.ballR * 2 + 4) * (this.params.minSlotScale || 1.15);
        const otherMinW  = (this.ballR * 2 + 4) * (this.params.minSlotScaleOuter || 1.4375);
        const minW = (j) => (j === this.jackpotBin || j === this.jackpotBin2) ? jackpotMinW : otherMinW;
        const raw = m.map(v => v > 0 ? 1 / v : 1);
        const sum = raw.reduce((a, b) => a + b, 0);
        widths = raw.map(r => (r / sum) * usableW);
        let clamped = 0;
        widths = widths.map((w, j) => { const mn=minW(j); if (w < mn) { clamped += mn - w; return mn; } return w; });
        if (clamped > 0) {
          const unclamped = widths.reduce((a, w) => a + (w > otherMinW ? w : 0), 0);
          if (unclamped > 0) widths = widths.map((w) => w > otherMinW ? w - clamped * (w / unclamped) : w);
        }
      }
      this.binWidths = widths;
      this.binLeftX = [];
      this.binRightX = [];
      this.binX = [];
      let x = MARGIN;
      for (let j = 0; j < this.bins; j++) {
        this.binLeftX.push(x);
        this.binRightX.push(x + widths[j]);
        this.binX[j] = x + widths[j] / 2;  // center for landing detection
        x += widths[j];
      }
      // jackpot bin is whichever center-most bin has the highest mult
      // (already set in build() — just update jackpotCX to new center)
      if (this.jackpotBin != null && this.binX[this.jackpotBin] != null) {
        this.jackpotCX = this.jackpotBin2 >= 0
          ? (this.binX[this.jackpotBin] + this.binX[this.jackpotBin2]) / 2
          : this.binX[this.jackpotBin];
      }
      // reposition gate pegs at new bin boundaries
      // cap gate peg radius so ball can always pass: clearance = slotW/2 - ballR > gatePegR + 1
      this.gatePegs = [];
      const gy = this.gatesY - this.gatePegR * 2 - 1;
      // 大獎格兩側的分隔釘可額外抬高（params.gateJackpotRaise，正式版v1 用來避開中央大星星）
      const jRaise = this.params.gateJackpotRaise || 0;
      for (let j = 1; j < this.bins; j++) {
        // 合併大獎格（偶數格的中央兩格）：兩半之間「不放」分隔釘，
        // 讓 6x 是一個完整開口（否則開口被切半，球的直徑會進不去）
        if (this.jackpotBin2 >= 0 && j === this.jackpotBin2) continue;
        const leftSlotW  = this.binWidths[j-1];
        const rightSlotW = this.binWidths[j];
        const narrower   = Math.min(leftSlotW, rightSlotW);
        // max safe radius: ball must fit through narrower side
        const maxR = Math.max(1, narrower / 2 - this.ballR - 2);
        const r    = Math.min(this.gatePegR, maxR);
        const isJackpotFlank = this.jackpotBin2 >= 0 && (j === this.jackpotBin || j === this.jackpotBin2 + 1);
        this.gatePegs.push({ x: this.binRightX[j-1], y: gy - (isJackpotFlank ? jRaise : 0), flashT: 0, r });
      }
    }
    setDebug(d){ this.debug = d; }

    build() {
      const R = this.rows;
      const usableW = DEVICE_W - 2 * MARGIN;
      // Traditional pyramid: row i has (startPegs + i) pegs, centered.
      // 第一排釘數可由 params.pegStartCount 覆寫（正式版v1 = 3：第1排3顆→第7排9顆）
      // 預設 2（舊版行為：第1排2顆）
      const startPegs = this.params.pegStartCount || 2;
      const bottomCount = startPegs + (R - 1); // = R+1
      this.bins = bottomCount + 1;          // one slot between each peg + two sides
      this.centerX = MARGIN + usableW / 2;
      this.firstRowY = (this.params.firstRowY != null) ? this.params.firstRowY : 140;
      this.lastRowY  = (this.params.lastRowY  != null) ? this.params.lastRowY  : 520;
      this.dropY     = (this.params.dropY     != null) ? this.params.dropY     : 92;
      this.rowGap    = R > 1 ? (this.lastRowY - this.firstRowY) / (R - 1) : 0;
      // peg spacing based on bottom row so pegs don't overlap
      this.pegGap  = usableW / (bottomCount + 1);
      this.ballR   = clamp(this.pegGap * 0.26, 4, 10);
      this.pegR    = clamp(this.pegGap * 0.18, 3, 8);

      // pyramid — clean regular layout, no jitter
      this.pegs = [];
      for (let i = 0; i < R; i++) {
        const count  = startPegs + i;  // 2, 3, 4, 5 …
        const span   = (count - 1) * this.pegGap;
        const startX = this.centerX - span / 2;
        const y      = this.firstRowY + i * this.rowGap;
        for (let k = 0; k < count; k++) {
          const x    = startX + k * this.pegGap;
          const side = x < this.centerX - 1 ? -1 : x > this.centerX + 1 ? 1 : (Math.random() < 0.5 ? -1 : 1);
          this.pegs.push({ x, y, side });
        }
      }
      this.pegsBottomY = this.firstRowY + (R - 1) * this.rowGap;
      this.gatesY      = (this.params.scoreY != null) ? this.params.scoreY : 580;
      this.binX        = [];
      for (let j = 0; j < this.bins; j++) {
        // bin centres aligned with gaps between bottom-row pegs
        const bottomSpan = (bottomCount - 1) * this.pegGap;
        const leftEdge   = this.centerX - bottomSpan / 2 - this.pegGap / 2;
        this.binX.push(leftEdge + j * this.pegGap);
      }
      this.exitY = this.gatesY + 4;
      // Gate pegs: small pegs on divider lines just above score row
      // placed at midpoints between bins, at gatesY - small offset
      this.gatePegR = clamp(this.pegGap * (this.params.gatePegSize || 0.10), 2, 5);
      this.gatePegs = [];
      for (let j = 1; j < this.bins; j++) {
        const gx = (this.binX[j] + this.binX[j-1]) / 2;
        const gy = this.gatesY - this.gatePegR * 2 - 1;
        this.gatePegs.push({ x: gx, y: gy, flashT: 0 });
      }
      // Jackpot: even bins → merge two center bins; odd bins → single center bin.
      if (this.bins % 2 === 0) {
        this.jackpotBin  = this.bins / 2 - 1;  // left of the two center bins
        this.jackpotBin2 = this.bins / 2;       // right of the two center bins
      } else {
        this.jackpotBin  = (this.bins - 1) / 2;
        this.jackpotBin2 = -1;
      }
      // visual center of jackpot box always at board centerX
      this.jackpotCX = this.centerX;
      // 修正：版面重建後，若倍率表已就緒就立刻重算變寬格，
      // 讓分隔釘永遠對齊分隔線（否則會停在均分的暫定位置上）
      if (this.mults && this.mults.length === this.bins) this.rebuildBinWidths();
    }

    // visual tilt only (debug) — collision is round-peg; outcome is predetermined.
    pegTilt(peg, bonus) {
      const dir = peg.side;
      return (bonus ? -dir : dir) * 0.18;
    }

    drop(opts) {
      const o = opts || {};
      const targetX = (o.targetBin != null && this.binX[o.targetBin] != null)
        ? this.binX[o.targetBin] : this.centerX;
      // ball spawns randomly within ±pegGap*dropSpread of the player's chosen drop position
      // 正式版v1：params.dropSpread = 0 → 球固定從念力漩渦「正中心」發出（舊版預設 1 維持隨機）
      const spread = this.params.dropSpread != null ? this.params.dropSpread : 1;
      const dropCenterX = MARGIN + (DEVICE_W - 2 * MARGIN) * this.dropPos;
      const startX = dropCenterX + (Math.random() * 2 - 1) * this.pegGap * spread;
      this.balls.push({
        x: clamp(startX, MARGIN + 8, DEVICE_W - MARGIN - 8),
        y: this.dropY,
        vx: rand(-0.05, 0.05),
        // 正式版v1：dropPopVy 給一點向上拋的初速（像從漩渦被擲出），舊版預設 0 直接落下
        vy: this.params.dropPopVy || 0,
        born: performance.now(),   // 出生時間（給「由小變大」的浮現動畫用）
        bonus: !!o.bonus,
        meta: o.meta || {},
        targetBin: o.targetBin,
        targetX: targetX,
        mult: o.mult,
        steps: 0,
        pegHits: {},
      });
    }

    _step(ball, dt) {
      const P = this.params;
      const g = P.gravity * P.weight * dt;
      const r = this.ballR;
      ball.vy += g;
      ball.vx *= 0.998;
      ball.vy = Math.min(ball.vy, 14);
      ball.x += ball.vx * dt;
      ball.y += ball.vy * dt;
      ball.steps++;

      // V2: ball trail tracking (every 2 steps to keep array compact)
      if (ball.steps % 2 === 0) {
        if (!ball.trail) ball.trail = [];
        ball.trail.push([ball.x, ball.y]);
        if (ball.trail.length > 10) ball.trail.shift();
      }

      // walls
      if (ball.x < MARGIN + r) { ball.x = MARGIN + r; ball.vx = Math.abs(ball.vx) * P.wallRest; }
      if (ball.x > DEVICE_W - MARGIN - r) { ball.x = DEVICE_W - MARGIN - r; ball.vx = -Math.abs(ball.vx) * P.wallRest; }

      // round-peg collisions — each peg is a BINARY DECISION POINT (left or right)
      // hidden guidance = biased probability per bounce, not a continuous lateral force
      const rr = r + this.pegR;
      // collide with main pegs (skip ghosted)
      for (let i = 0; i < this.pegs.length; i++) {
        const pegState = this.pegStates[i];
        if (pegState && pegState.type === 'ghosted') continue;
        const peg = this.pegs[i];
        // 被拔除（ghosted）的釘子：沒有碰撞（正式版 BUY 拔釘用；修正 V2 只有視覺變淡的問題）
        const pst = this.pegStates[i];
        if (pst && pst.type === 'ghosted') continue;
        // per-ball de-bounce: skip if THIS ball just hit THIS peg recently
        if (ball.pegHits && ball.pegHits[i] && ball.steps - ball.pegHits[i] < 4) continue;
        if (Math.abs(peg.y - ball.y) > rr * 2.5) continue;
        let dx = ball.x - peg.x, dy = ball.y - peg.y;
        let dist = Math.hypot(dx, dy);
        if (dist < rr) {
          if (dist < 0.0001) { dx = Math.random() > 0.5 ? 1 : -1; dy = -0.1; dist = Math.hypot(dx, dy); }
          let nx = dx / dist, ny = dy / dist;
          // push out of overlap
          ball.x += nx * (rr - dist); ball.y += ny * (rr - dist);
          // reflect velocity
          const vn = ball.vx * nx + ball.vy * ny;
          if (vn < 0) {
            const e = P.ballRest * P.pegRest;
            ball.vx -= (1 + e) * vn * nx;
            ball.vy -= (1 + e) * vn * ny;
            // tangential friction (light — keeps rolling feel)
            const tx = -ny, ty = nx;
            const vt = ball.vx * tx + ball.vy * ty;
            const f = clamp(P.ballFric + P.pegFric, 0, 0.3);
            ball.vx -= f * vt * tx;
            ball.vy -= f * vt * ty;
          }
          // BINARY DECISION: biased prob toward target bin, else random
          let bias = 0;
          if (ball.targetX != null && ball.y >= this.firstRowY) {
            const err = ball.targetX - ball.x;
            const maxD = (DEVICE_W - 2 * MARGIN) * 0.5;
            // stronger guidance lower in the board so top still looks natural;
            // normalize by 2 pegGaps so bias = full at 2+ bins away
            const prog = clamp((ball.y - this.firstRowY) / (this.gatesY - this.firstRowY), 0, 1);
            const norm = clamp(err / (this.pegGap * 2), -1, 1);
            bias = norm * P.guide * (0.4 + prog * 1.8);
          }
          const goRight = Math.random() < 0.5 + bias;
          const impulse = P.splitImpulse * (0.8 + Math.random() * 0.4);
          ball.vx += goRight ? impulse : -impulse;
          ball.vx = clamp(ball.vx, -6, 6);
          ball.vy = clamp(ball.vy, -7, 10);
          if (!ball.pegHits) ball.pegHits = {};
          ball.pegHits[i] = ball.steps;
          peg.flashT = 1.0; // trigger light-up
          // 正式版v1：記錄撞到它的球的樣式（加倍球=金/魔紅），發光顏色會跟著球走
          peg.flashStyle = ball.boostStyle || null;
          // 撞釘事件掛鉤（正式版用來噴粒子）
          if (this.onPegHit) this.onPegHit(peg, ball);
        }
      }
      // Gate pegs: small divider pegs above score row
      for (let gi = 0; gi < this.gatePegs.length; gi++) {
        const peg = this.gatePegs[gi];
        const pegR = peg.r || this.gatePegR;
        const grr = r + pegR;
        const key = 'g' + gi;
        if (ball.pegHits && ball.pegHits[key] && ball.steps - ball.pegHits[key] < 4) continue;
        if (Math.abs(peg.y - ball.y) > grr * 2.5) continue;
        let dx = ball.x - peg.x, dy = ball.y - peg.y;
        let dist = Math.hypot(dx, dy);
        if (dist < grr) {
          if (dist < 0.0001) { dx = Math.random() > 0.5 ? 1 : -1; dy = -0.1; dist = Math.hypot(dx, dy); }
          const nx = dx/dist, ny = dy/dist;
          ball.x += nx*(grr-dist); ball.y += ny*(grr-dist);
          const vn = ball.vx*nx + ball.vy*ny;
          if (vn < 0) {
            const e = P.ballRest * P.pegRest * 0.7;
            ball.vx -= (1+e)*vn*nx; ball.vy -= (1+e)*vn*ny;
          }
          ball.vx = clamp(ball.vx, -6, 6);
          ball.vy = clamp(ball.vy, -4, 10);
          if (!ball.pegHits) ball.pegHits = {};
          ball.pegHits[key] = ball.steps;
          peg.flashT = 1.0;
        }
      }
      // V2: extra (monster-added) pegs collision
      for (let ei = 0; ei < this.extraPegs.length; ei++) {
        const peg = this.extraPegs[ei];
        const key = 'e' + ei;
        if (ball.pegHits && ball.pegHits[key] && ball.steps - ball.pegHits[key] < 4) continue;
        if (Math.abs(peg.y - ball.y) > rr * 2.5) continue;
        let dx = ball.x - peg.x, dy = ball.y - peg.y;
        let dist = Math.hypot(dx, dy);
        if (dist < rr) {
          if (dist < 0.0001) { dx = Math.random() > 0.5 ? 1 : -1; dy = -0.1; dist = Math.hypot(dx, dy); }
          let nx = dx/dist, ny = dy/dist;
          ball.x += nx*(rr-dist); ball.y += ny*(rr-dist);
          const vn = ball.vx*nx + ball.vy*ny;
          if (vn < 0) {
            const e = P.ballRest * P.pegRest;
            ball.vx -= (1+e)*vn*nx; ball.vy -= (1+e)*vn*ny;
          }
          const goRight = Math.random() < 0.5;
          const impulse = P.splitImpulse * (0.8 + Math.random()*0.4);
          ball.vx += goRight ? impulse : -impulse;
          ball.vx = clamp(ball.vx, -6, 6);
          ball.vy = clamp(ball.vy, -7, 10);
          if (!ball.pegHits) ball.pegHits = {};
          ball.pegHits[key] = ball.steps;
          peg.flashT = 1.0;
        }
      }
    }

    _settle(ball) {
      // score and flash the PHYSICAL landing bin (what the player sees)
      const rawBin = this._nearestBin(ball.x);
      // remap jackpotBin2 → jackpotBin so both halves of even-bin jackpot award same mult
      const bin = (this.jackpotBin2 >= 0 && rawBin === this.jackpotBin2) ? this.jackpotBin : rawBin;
      const mult = this.mults[bin] != null ? this.mults[bin] : 1;
      this.flashGate = rawBin; this.flashT = 1;
      if (this.onLand) this.onLand({ bin, mult, bonus: ball.bonus, meta: ball.meta });
    }

    _nearestBin(x) {
      let best = 0, bd = Infinity;
      for (let j = 0; j < this.binX.length; j++) {
        const d = Math.abs(x - this.binX[j]);
        if (d < bd) { bd = d; best = j; }
      }
      return best;
    }

    _loop(now) {
      let dt = (now - this._last) / 16.666;
      this._last = now;
      if (dt > 4) dt = 4;
      try {
        const dead = [];
        for (const ball of this.balls) {
          for (let s = 0; s < 5; s++) this._step(ball, dt / 5);
          if (ball.y > this.exitY) dead.push(ball);
        }
        for (const ball of dead) {
          this.balls.splice(this.balls.indexOf(ball), 1);
          const rawBin2 = this._nearestBin(ball.x);
          const bin = (this.jackpotBin2 >= 0 && rawBin2 === this.jackpotBin2) ? this.jackpotBin : rawBin2;
          const mult = this.mults[bin] != null ? this.mults[bin] : 1;
          this.flashGate = rawBin2; this.flashT = 1;
          if (this.onLand) this.onLand({ bin, mult, bonus: ball.bonus, meta: ball.meta });
        }
        if (this.flashT > 0) this.flashT = Math.max(0, this.flashT - dt * 0.04);
        for (const peg of this.pegs) { if (peg.flashT > 0) peg.flashT = Math.max(0, peg.flashT - dt * 0.18); }
        for (const peg of this.extraPegs) { if (peg.flashT > 0) peg.flashT = Math.max(0, peg.flashT - dt * 0.18); }
        for (const peg of this.gatePegs) { if (peg.flashT > 0) peg.flashT = Math.max(0, peg.flashT - dt * 0.22); }
        this._render();
      } catch(e) {        console.error('[engine loop]', e.message, e.stack ? e.stack.slice(0,400) : '');
      }
      requestAnimationFrame(this._loop);
    }

    _render() {
      if (this.theme && this.theme.dark) { this._renderDark(); return; }
      const ctx = this.ctx;
      ctx.clearRect(0, 0, DEVICE_W, DEVICE_H);

      // board panel (spans from the drop zone down to the score row)
      const top = Math.min(this.dropY, this.firstRowY) - 24;
      const bottom = this.gatesY + 46;
      ctx.save();
      this._roundRect(MARGIN - 6, top, DEVICE_W - 2*(MARGIN-6), bottom - top, 22);
      ctx.fillStyle = '#fbf8f1';
      ctx.fill();
      ctx.lineWidth = 1.6; ctx.strokeStyle = '#5b574e'; ctx.setLineDash([5,4]); ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();

      // drop zone marker — shows the random-span width (top 3 pegs width)
      const dxx = MARGIN + (DEVICE_W - 2 * MARGIN) * this.dropPos;
      const span = this.pegGap;
      ctx.save();
      ctx.fillStyle = 'rgba(207,59,44,0.08)';
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(dxx - span, this.dropY - 20, span * 2, 30, 8);
      else ctx.rect(dxx - span, this.dropY - 20, span * 2, 30);
      ctx.fill();
      ctx.setLineDash([3, 4]); ctx.strokeStyle = 'rgba(207,59,44,.35)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(dxx, this.dropY + 2); ctx.lineTo(dxx, this.firstRowY - 2); ctx.stroke();
      ctx.restore();
      ctx.textAlign = 'center';
      ctx.fillStyle = '#cf3b2c'; ctx.font = '14px Gaegu, sans-serif';
      ctx.fillText('▼', dxx, this.dropY + 2);
      ctx.beginPath(); ctx.arc(dxx, this.dropY - 14, Math.max(5, this.ballR * 0.8), 0, Math.PI * 2);
      ctx.fillStyle = '#fbf8f1'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = '#2c2a26'; ctx.stroke();

    // pegs — filled circles, flash yellow-white on hit
      for (const peg of this.pegs) {
        const f = peg.flashT || 0;
        const r = this.pegR * (1 + f * 0.5);
        ctx.beginPath();
        ctx.arc(peg.x, peg.y, r, 0, Math.PI * 2);
        if (f > 0) {
          const bright = Math.floor(255 * (1 - f * 0.3));
          ctx.fillStyle = `rgb(255,${Math.floor(220 - f * 60)},${Math.floor(60 - f * 40)})`;
          ctx.shadowColor = '#ffcc44'; ctx.shadowBlur = 8 * f;
        } else {
          ctx.fillStyle = '#cf3b2c'; ctx.shadowBlur = 0;
        }
        ctx.fill();
        ctx.shadowBlur = 0;
      }

      // gates / multipliers — variable-width slots (high mult = narrow opening)
      const gy = this.gatesY;
      ctx.textAlign = 'center';
      for (let j = 0; j < this.bins; j++) {
        const m = this.mults[j];
        const isJ = j === this.jackpotBin;
        const isJ2 = j === this.jackpotBin2;
        if (isJ2) continue;
        const flash = (this.flashGate === j || this.flashGate === this.jackpotBin2) ? this.flashT : 0;
        // use variable widths if available, else fallback to equal
        const lx = this.binLeftX ? (isJ && this.jackpotBin2 >= 0 ? this.binLeftX[this.jackpotBin] : this.binLeftX[j]) : this.binX[j] - this.pegGap/2;
        const slotW = this.binWidths ? (isJ && this.jackpotBin2 >= 0
          ? this.binRightX[this.jackpotBin2] - this.binLeftX[this.jackpotBin]
          : this.binWidths[j]) : this.pegGap;
        const jx = isJ ? this.jackpotCX : (lx + slotW/2);
        // lane divider at left edge
        if (j > 0 && !(isJ && this.jackpotBin2 >= 0 && j === this.jackpotBin)) {
          ctx.strokeStyle = 'rgba(0,0,0,0.16)'; ctx.lineWidth = 1; ctx.setLineDash([2,3]);
          ctx.beginPath(); ctx.moveTo(lx, gy - 6); ctx.lineTo(lx, gy + 30); ctx.stroke();
          ctx.setLineDash([]);
        }
        // star above slot
        ctx.font = '11px serif';
        ctx.fillStyle = (j % 2 === 0) ? '#cf3b2c' : '#3f7a93';
        ctx.fillText('★', jx, gy - 2);
        if (isJ) {
          ctx.save();
          ctx.beginPath();
          ctx.moveTo(lx, gy+30); ctx.lineTo(lx, gy+8);
          ctx.quadraticCurveTo(lx, gy+2, lx+6, gy+2);
          ctx.lineTo(lx+slotW-6, gy+2);
          ctx.quadraticCurveTo(lx+slotW, gy+2, lx+slotW, gy+8);
          ctx.lineTo(lx+slotW, gy+30);
          ctx.lineWidth = 2; ctx.strokeStyle = '#e8b04b';
          ctx.fillStyle = flash ? `rgba(232,176,75,${0.35+flash*0.5})` : 'rgba(247,236,208,0.8)';
          ctx.fill(); ctx.stroke(); ctx.restore();
          ctx.fillStyle = '#9a6b14'; ctx.font = '700 14px Gaegu, sans-serif';
          ctx.fillText((m||50)+'x', jx, gy+17);
          ctx.fillStyle = '#9a6b14'; ctx.font = '8px Gaegu, sans-serif';
          ctx.fillText('怪物', jx, gy+27);
        } else {
          ctx.fillStyle = flash ? '#cf3b2c' : '#5b574e';
          ctx.font = '700 10px Gaegu, sans-serif';
          ctx.fillText(PlinkoTables.fmt(m), jx, gy+14);
        }
      }

      // Gate pegs (small, on divider lines above score row) — light render
      for (const peg of this.gatePegs) {
        const f = peg.flashT || 0; const r = peg.r || this.gatePegR;
        ctx.beginPath(); ctx.arc(peg.x, peg.y, r*(1+f*0.5), 0, Math.PI*2);
        ctx.fillStyle = f > 0 ? '#cf3b2c' : '#8a7060';
        ctx.fill(); ctx.lineWidth=1; ctx.strokeStyle='#5b574e'; ctx.stroke();
      }

      // balls
      for (const ball of this.balls) {
        ctx.beginPath();
        ctx.arc(ball.x, ball.y, this.ballR, 0, Math.PI*2);
        ctx.fillStyle = ball.bonus ? '#e8b04b' : '#fbf8f1';
        ctx.fill();
        ctx.lineWidth = 2; ctx.strokeStyle = '#2c2a26'; ctx.stroke();
      }
    }

    _anyBonusInFlight(){ return this.balls.some(b => b.bonus); }

    _anyBallActive() { return this.balls.length > 0; }

    _drawVeins(ctx, bx, by, bw, bh) {
      ctx.save(); ctx.globalAlpha = 0.14; ctx.strokeStyle = '#8a1500'; ctx.lineWidth = 1.5;
      const cx = bx + bw/2, cy = by + bh;
      for (let i = 0; i < 6; i++) {
        const a = -Math.PI*0.75 + Math.PI*1.5*(i/5);
        const tx = cx + Math.cos(a)*bw*0.48, ty = by + bh*0.4 + Math.sin(a)*bh*0.55;
        ctx.beginPath(); ctx.moveTo(cx, by+bh*0.72);
        ctx.quadraticCurveTo(cx+(tx-cx)*0.45+(i%2?20:-20), cy+(ty-cy)*0.55, tx, ty);
        ctx.stroke();
      }
      ctx.restore();
    }

    _renderDark() {
      const ctx = this.ctx; const T = this.theme;
      ctx.clearRect(0, 0, DEVICE_W, DEVICE_H);
      // full dark bg
      // 正式版v1：theme.transparentBg = true 時不填黑底，
      // 讓 HTML 層的背景圖（assets/bg_main.png）透出來；舊版維持黑底
      if (!this.theme.transparentBg) {
        ctx.fillStyle = '#0a0506'; ctx.fillRect(0, 0, DEVICE_W, DEVICE_H);
      }
      const top = Math.min(this.dropY, this.firstRowY) - 28;
      const bottom = this.gatesY + 54;
      const bx = MARGIN-8, bw = DEVICE_W-2*(MARGIN-8);
      // board panel
      // 正式版v1：theme.noBoardPanel = true 時不畫遊玩區的底板和橘色外框，
      // 讓 HTML 層的背景圖完整透出來；舊版維持原樣
      if (!this.theme.noBoardPanel) {
        ctx.save();
        this._roundRect(bx, top, bw, bottom-top, 18);
        ctx.fillStyle = 'rgba(14,6,8,0.92)'; ctx.fill();
        this._drawVeins(ctx, bx, top, bw, bottom-top);
        ctx.lineWidth=2; ctx.strokeStyle='#e8630a'; ctx.shadowColor='#e8630a'; ctx.shadowBlur=8;
        this._roundRect(bx, top, bw, bottom-top, 18); ctx.stroke(); ctx.shadowBlur=0;
        ctx.restore();
      }
      // atmospheric center glow
      // 正式版v1：theme.noCenterGlow = true 時不畫得分區的橘紅氛圍光（企劃指定移除）
      if (!this.theme.noCenterGlow) {
        const ag = ctx.createRadialGradient(this.centerX, this.gatesY, 8, this.centerX, this.gatesY, 240);
        ag.addColorStop(0,'rgba(220,60,0,0.40)'); ag.addColorStop(0.45,'rgba(140,25,0,0.16)'); ag.addColorStop(1,'rgba(0,0,0,0)');
        ctx.fillStyle=ag; ctx.fillRect(bx, this.firstRowY, bw, this.gatesY-this.firstRowY+40);
      }
      // drop zone ring
      const dxx = MARGIN+(DEVICE_W-2*MARGIN)*this.dropPos;
      const span = this.pegGap;
      // 正式版v1：theme.noDropZoneRect = true 時不畫發球提示底框（在背景圖上顯得突兀）
      if (!this.theme.noDropZoneRect) {
        ctx.save(); ctx.fillStyle='rgba(255,80,0,0.07)';
        if(ctx.roundRect) ctx.roundRect(dxx-span, this.dropY-18, span*2, 28, 6);
        else ctx.rect(dxx-span, this.dropY-18, span*2, 28);
        ctx.fill(); ctx.restore();
      }
      const dzR = Math.max(6, this.ballR*1.3);
      // 正式版v1：theme.noDropRing = true 時不畫發球圈（改由 v1-official 畫念力漩渦）
      if (!this.theme.noDropRing) {
        ctx.beginPath(); ctx.arc(dxx, this.dropY-dzR*0.5, dzR, 0, Math.PI*2);
        ctx.strokeStyle='rgba(255,100,20,0.7)'; ctx.lineWidth=2; ctx.shadowColor='rgba(255,80,0,0.6)'; ctx.shadowBlur=6; ctx.stroke(); ctx.shadowBlur=0;
      }
      // 正式版v1：theme.noDropGuide = true 時不畫落球虛線引導（落球位置流程已移除）
      if (this._anyBallActive() && !this.theme.noDropGuide) {
        ctx.save(); ctx.setLineDash([3,5]); ctx.strokeStyle='rgba(255,100,20,0.3)'; ctx.lineWidth=1;
        ctx.beginPath(); ctx.moveTo(dxx, this.dropY+dzR); ctx.lineTo(dxx, this.firstRowY-4); ctx.stroke(); ctx.restore();
      }
      // pegs (dark glowing caps) — skip ghosted-but-still-fading visual handled below
      for (let pi = 0; pi < this.pegs.length; pi++) {
        const peg = this.pegs[pi];
        const pegState = this.pegStates[pi];
        const isGhost = pegState && pegState.type === 'ghosted';
        const f = peg.flashT || 0; const r = this.pegR;
        const baseAlpha = isGhost ? 0.18 : 1.0;
        ctx.globalAlpha = baseAlpha;
        const gg = ctx.createRadialGradient(peg.x, peg.y, r*0.3, peg.x, peg.y, r*(2.5+f*1.5));
        gg.addColorStop(0, `rgba(255,80,10,${0.13+f*0.28})`); gg.addColorStop(1,'rgba(255,80,10,0)');
        ctx.beginPath(); ctx.arc(peg.x, peg.y, r*(2.5+f*1.5), 0, Math.PI*2); ctx.fillStyle=gg; ctx.fill();
        if (this.theme.pegImage) {
          // 正式版v1：用素材圖畫釘子（視覺比物理大，物理判定不變）
          const img = this.theme.pegImage;
          // 圖高 = 碰撞半徑 × pegImageScale（可由 theme 覆寫，預設 7；正式版v1 = 5.25 即縮小25%）
          const ih = r * (this.theme.pegImageScale || 7) * (1 + f * 0.15);  // 被撞到時稍微放大
          const iw = ih * img.width / img.height;        // 等比寬度
          ctx.drawImage(img, peg.x - iw/2, peg.y - ih/2, iw, ih);
          // 撞擊發光：用「加法混色」疊一層亮光，顏色跟著撞到它的球
          //（一般球=暖橘白、金加倍球=金色、中央加倍球=魔紅）
          if (f > 0) {
            const fc = peg.flashStyle === 'center' ? '255,80,200'
                     : peg.flashStyle === 'gold'   ? '255,200,40'
                     : '255,170,80';
            ctx.save();
            ctx.globalCompositeOperation = 'lighter';
            // 細修 2026-06-12：範圍縮小（3.4→2.3倍）、亮度拉高（中心100%、中段60%）
            const fg = ctx.createRadialGradient(peg.x, peg.y, 0, peg.x, peg.y, r * 2.3);
            fg.addColorStop(0, `rgba(${fc},${1.0 * f})`);
            fg.addColorStop(0.55, `rgba(${fc},${0.6 * f})`);
            fg.addColorStop(1, `rgba(${fc},0)`);
            ctx.fillStyle = fg;
            ctx.beginPath(); ctx.arc(peg.x, peg.y, r * 2.3, 0, Math.PI * 2); ctx.fill();
            ctx.restore();
          }
        } else {
          ctx.beginPath(); ctx.arc(peg.x, peg.y, r*(1+f*0.4), 0, Math.PI*2);
          ctx.fillStyle = f>0 ? `hsl(${20+f*18},100%,${33+f*22}%)` : (isGhost ? '#4a1a30' : '#7a1c00'); ctx.fill();
          ctx.beginPath(); ctx.arc(peg.x, peg.y-r*0.1, r*0.65, 0, Math.PI*2);
          ctx.fillStyle = f>0 ? `rgba(255,${170+f*70},0,0.95)` : (isGhost ? 'rgba(160,60,180,0.7)' : 'rgba(210,65,0,0.88)'); ctx.fill();
          ctx.beginPath(); ctx.arc(peg.x-r*0.22, peg.y-r*0.3, r*0.26, 0, Math.PI*2);
          ctx.fillStyle = `rgba(255,220,180,${0.38+f*0.38})`; ctx.fill();
        }
        ctx.globalAlpha = 1.0;
      }
      // V2: extra pegs (cyan/purple glow distinguishes them)
      for (const peg of this.extraPegs) {
        const r = this.pegR;
        const gg = ctx.createRadialGradient(peg.x, peg.y, r*0.3, peg.x, peg.y, r*3);
        gg.addColorStop(0, 'rgba(180,100,255,0.35)'); gg.addColorStop(1,'rgba(180,100,255,0)');
        ctx.beginPath(); ctx.arc(peg.x, peg.y, r*3, 0, Math.PI*2); ctx.fillStyle=gg; ctx.fill();
        ctx.beginPath(); ctx.arc(peg.x, peg.y, r, 0, Math.PI*2);
        ctx.fillStyle = '#5a1a8a'; ctx.fill();
        ctx.beginPath(); ctx.arc(peg.x, peg.y-r*0.1, r*0.65, 0, Math.PI*2);
        ctx.fillStyle = 'rgba(180,100,255,0.95)'; ctx.fill();
      }
      // score row
      // 正式版v1：theme.noScoreRow = true 時跳過原本的得分區繪製
      //（改由 v1-official.js 的 onAfterRender 畫新版：星星素材+發光間隔線+自適應數字）
      const gy = this.gatesY; ctx.textAlign='center';
      for (let j=0; this.theme.noScoreRow ? false : j<this.bins; j++) {
        const m=this.mults[j];
        const isJ = j === this.jackpotBin;
        const isJ2 = j === this.jackpotBin2;
        if (isJ2) continue;
        const fl = (this.flashGate===j||this.flashGate===this.jackpotBin2) ? this.flashT : 0;
        const lx = this.binLeftX ? (isJ && this.jackpotBin2 >= 0 ? this.binLeftX[this.jackpotBin] : this.binLeftX[j]) : this.binX[j] - this.pegGap/2;
        const slotW = this.binWidths ? (isJ && this.jackpotBin2 >= 0
          ? this.binRightX[this.jackpotBin2] - this.binLeftX[this.jackpotBin]
          : this.binWidths[j]) : this.pegGap;
        const jx = isJ ? this.jackpotCX : (lx + slotW/2);
        // divider line at left edge
        if (j > 0) {
          ctx.strokeStyle='rgba(232,99,10,0.22)'; ctx.lineWidth=1; ctx.setLineDash([]);
          ctx.beginPath(); ctx.moveTo(lx, gy-6); ctx.lineTo(lx, gy+46); ctx.stroke();
        }
        // triangle indicator (size proportional to slot width)
        const tw = Math.max(4, Math.min(8, slotW * 0.2));
        ctx.beginPath(); ctx.moveTo(jx-tw, gy-4); ctx.lineTo(jx+tw, gy-4); ctx.lineTo(jx, gy+tw*1.2); ctx.closePath();
        ctx.strokeStyle = fl>0 ? `rgba(255,${155+fl*100},0,1)` : (isJ ? 'rgba(232,176,64,0.85)' : 'rgba(190,45,0,0.65)');
        ctx.lineWidth=1.5; ctx.stroke();
        if (isJ) {
          const bw2=slotW, bh2=36;
          ctx.save();
          if(ctx.roundRect) ctx.roundRect(lx, gy+4, bw2, bh2, 8);
          else ctx.rect(lx, gy+4, bw2, bh2);
          ctx.fillStyle = fl>0 ? 'rgba(60,25,0,0.9)' : 'rgba(32,14,0,0.85)'; ctx.fill();
          ctx.strokeStyle = fl>0 ? `rgba(255,${170+fl*85},0,1)` : '#b87a08'; ctx.lineWidth=fl>0?2.5:1.8;
          if(fl>0){ctx.shadowColor='#ffa020';ctx.shadowBlur=12*fl;}
          ctx.stroke(); ctx.shadowBlur=0; ctx.restore();
          ctx.font='700 13px serif'; ctx.fillStyle='#e8b040'; ctx.fillText('★',jx,gy+18);
          ctx.font=`700 ${fl>0?17:15}px Gaegu,sans-serif`; ctx.fillStyle=fl>0?'#ffe060':'#ffd040';
          ctx.fillText(PlinkoTables.fmt(m),jx,gy+34);
        } else {
          ctx.font='10px serif'; ctx.fillStyle=(j%2===0)?'rgba(0,175,210,0.72)':'rgba(195,45,0,0.65)';
          ctx.fillText('☆',jx,gy+11);
          ctx.font=`${fl>0?'700 ':' '}9.5px Gaegu,sans-serif`;
          ctx.fillStyle=fl>0?'#ff9040':'rgba(0,175,210,0.88)';
          ctx.fillText(PlinkoTables.fmt(m),jx,gy+23);
        }
      }
      // Gate pegs — dark glowing render
      for (const peg of this.gatePegs) {
        const f = peg.flashT || 0; const r = peg.r || this.gatePegR;
        const gg = ctx.createRadialGradient(peg.x, peg.y, r*0.2, peg.x, peg.y, r*(2+f));
        gg.addColorStop(0, `rgba(255,80,10,${0.1+f*0.3})`); gg.addColorStop(1,'rgba(255,80,10,0)');
        ctx.beginPath(); ctx.arc(peg.x, peg.y, r*(2+f), 0, Math.PI*2); ctx.fillStyle=gg; ctx.fill();
        ctx.beginPath(); ctx.arc(peg.x, peg.y, r*(1+f*0.4), 0, Math.PI*2);
        ctx.fillStyle = f>0 ? '#cf5020' : '#5a2800'; ctx.fill();
        ctx.beginPath(); ctx.arc(peg.x, peg.y-r*0.1, r*0.55, 0, Math.PI*2);
        ctx.fillStyle = `rgba(210,65,0,${0.7+f*0.3})`; ctx.fill();
      }

      // balls (energy spheres with trail)
      for (const ball of this.balls) {
        // 正式版v1：加倍期間發射的球有專屬外觀
        // ball.boostStyle: 'gold'=一般格觸發的加倍球（金色）、'center'=中央觸發的加倍球（魔紅紫）
        const bs = ball.boostStyle;
        // trail
        if (ball.trail && ball.trail.length > 0) {
          const tl = ball.trail.length;
          for (let i = 0; i < tl; i++) {
            const [tx, ty] = ball.trail[i];
            const a = (i / tl) * 0.55;
            ctx.beginPath();
            ctx.arc(tx, ty, this.ballR * (0.3 + 0.7*i/tl), 0, Math.PI*2);
            ctx.fillStyle = bs==='center' ? `rgba(255,70,200,${a*0.75})`
                          : bs==='gold'   ? `rgba(255,200,40,${a*0.75})`
                          : ball.bonus ? `rgba(255,200,30,${a*0.7})` : `rgba(100,170,255,${a*0.7})`;
            ctx.fill();
          }
        }
        const br0=this.ballR; const isB=ball.bonus;
        // 出生動畫：0.38秒內由小變大（像從漩渦深處往前飛出來）
        const age = performance.now() - (ball.born || 0);
        const grow = Math.min(1, age / 380);
        const easeG = 1 - Math.pow(1 - grow, 2);
        const br = br0 * (0.3 + 0.7 * easeG);
        const bg=ctx.createRadialGradient(ball.x,ball.y,br*0.2,ball.x,ball.y,br*3.2);
        bg.addColorStop(0, bs==='center' ? 'rgba(255,60,200,0.55)'
                         : bs==='gold'   ? 'rgba(255,190,30,0.55)'
                         : isB?'rgba(255,200,0,0.48)':'rgba(80,160,255,0.48)');
        bg.addColorStop(1,'rgba(0,0,0,0)');
        ctx.beginPath(); ctx.arc(ball.x,ball.y,br*3.2,0,Math.PI*2); ctx.fillStyle=bg; ctx.fill();
        if (bs) {
          // 加倍球：程式畫的能量球（顏色依觸發來源區分）
          ctx.beginPath(); ctx.arc(ball.x,ball.y,br,0,Math.PI*2);
          const bb2=ctx.createRadialGradient(ball.x-br*0.28,ball.y-br*0.28,br*0.08,ball.x,ball.y,br);
          if (bs==='center'){ bb2.addColorStop(0,'#ffe2f8'); bb2.addColorStop(0.45,'#ff55cc'); bb2.addColorStop(1,'#7a0a60'); }
          else { bb2.addColorStop(0,'#fff4c0'); bb2.addColorStop(0.45,'#ffc230'); bb2.addColorStop(1,'#9a5a00'); }
          ctx.fillStyle=bb2; ctx.fill();
          ctx.strokeStyle = bs==='center' ? '#ff66d8' : '#ffd040'; ctx.lineWidth=1.5;
          ctx.shadowColor = bs==='center' ? '#ff30b8' : '#ffb000'; ctx.shadowBlur=10; ctx.stroke(); ctx.shadowBlur=0;
        } else if (this.theme.ballImage && !isB) {
          // 正式版v1：用素材圖畫球（assets/ball.png 能量球）
          // 圖直徑約為碰撞半徑的 3.2 倍（外圈光暈是圖的一部分，物理判定不變）
          // 滾動旋轉：依水平速度累積角度（往右滾=順時針），讓球看起來在滾不是在滑
          // （細修：轉動幅度加大 0.055 → 0.10）
          ball.rot = (ball.rot || 0) + ball.vx * 0.10;
          const img = this.theme.ballImage;
          const d = br * 3.2;
          ctx.save();
          ctx.translate(ball.x, ball.y);
          ctx.rotate(ball.rot);
          ctx.drawImage(img, -d/2, -d/2, d, d);
          ctx.restore();
        } else {
          ctx.beginPath(); ctx.arc(ball.x,ball.y,br,0,Math.PI*2);
          const bbg=ctx.createRadialGradient(ball.x-br*0.28,ball.y-br*0.28,br*0.08,ball.x,ball.y,br);
          if(isB){bbg.addColorStop(0,'#ffe060');bbg.addColorStop(1,'#b05000');}
          else{bbg.addColorStop(0,'#e0eeff');bbg.addColorStop(0.45,'#80b8ff');bbg.addColorStop(1,'#2060cc');}
          ctx.fillStyle=bbg; ctx.fill();
          ctx.strokeStyle=isB?'#ffcc30':'#60a0f8'; ctx.lineWidth=1.5;
          ctx.shadowColor=isB?'#ffa000':'#4080ff'; ctx.shadowBlur=8; ctx.stroke(); ctx.shadowBlur=0;
        }
      }
      // V2: extra/attacked-peg overlays + monster + mouth animations
      if (this.onAfterRender) this.onAfterRender(ctx);
    }
    _roundRect(x, y, w, h, r) {
      const ctx = this.ctx;
      ctx.beginPath();
      ctx.moveTo(x+r, y);
      ctx.arcTo(x+w, y, x+w, y+h, r);
      ctx.arcTo(x+w, y+h, x, y+h, r);
      ctx.arcTo(x, y+h, x, y, r);
      ctx.arcTo(x, y, x+w, y, r);
      ctx.closePath();
    }
  }

  global.PlinkoEngine = PlinkoEngine;
  global.PLINKO_DEVICE = { W: DEVICE_W, H: DEVICE_H };
})(window);
