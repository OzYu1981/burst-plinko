/* Plinko V2 features — Multi-ball (A) · Monster Attack pegs (C) · Bonus Stack (K) · Monster Mouth (J).
   Dark mode (I) is the base theme. Loads AFTER ui.js; uses window hooks it exposes. */
(function () {
  const engine = window.engine;
  if (!engine) { console.warn('V2: engine missing'); return; }

  const V = {
    ballCount: 1,
    bonusStack: 0,
    bonusStackTimer: null,
    bonusStackMs: 60000,
    attackEveryN: 3,
    ballsSinceAttack: 0,
    pegRespawnAfter: 5,
    pegRespawn: {},        // pegIdx -> balls remaining
    attacks: [],           // active attack visuals
    groups: {},            // groupId -> {bins:[], count, bet}
    mouthT: 0, chompT: 0, idle: 0,
  };
  window.V = V;

  /* ---------------- BONUS STACK (K) ---------------- */
  function pulseStack() {
    V.bonusStack++;
    refreshStack(); applyStack();
    clearTimeout(V.bonusStackTimer);
    V.bonusStackTimer = setTimeout(() => { V.bonusStack = 0; applyStack(); refreshStack(); }, V.bonusStackMs);
  }
  function applyStack() {
    if (V.bonusStack >= 5) engine.params._stackMul = 2.6;
    else if (V.bonusStack >= 3) engine.params._stackMul = 1.7;
    else if (V.bonusStack >= 1) engine.params._stackMul = 1.25;
    else engine.params._stackMul = 1.0;
  }
  function refreshStack() {
    const bar = document.getElementById('bonusBar');
    const fill = document.getElementById('bonusFill');
    const label = document.getElementById('bonusStackLabel');
    if (!bar) return;
    if (V.bonusStack <= 0) { bar.style.display = 'none'; return; }
    bar.style.display = 'block';
    if (fill) fill.style.width = Math.min(100, (V.bonusStack / 5) * 100) + '%';
    if (label) {
      const tier = V.bonusStack >= 5 ? '★ 保底中央' : V.bonusStack >= 3 ? '⚡ 強力漏斗' : '◐ 輕導向';
      label.textContent = `BONUS ×${V.bonusStack} · ${tier}`;
    }
  }
  // apply the stack multiplier to engine.params.guide for the duration of each step
  const _origStep = engine._step.bind(engine);
  engine._step = function (ball, dt) {
    const m = engine.params._stackMul || 1.0;
    if (m !== 1.0) {
      const g = engine.params.guide;
      engine.params.guide = g * m;
      _origStep(ball, dt);
      engine.params.guide = g;
    } else _origStep(ball, dt);
  };

  /* ---------------- MULTI-BALL (A) ---------------- */
  function dropMulti(bonus) {
    const n = V.ballCount;
    const gid = 'g' + Date.now();
    if (n > 1) V.groups[gid] = { bins: [], count: n, bet: window.state ? window.state.bet : 100 };
    let fired = 0;
    for (let i = 0; i < n; i++) {
      setTimeout(() => {
        const ok = window._uiDoDrop(bonus, n > 1 ? gid : null);
        if (!ok && i === 0 && fired === 0) { /* not enough balance for first */ }
        fired++;
      }, i * 140);
    }
  }

  /* ---------------- LANDING HOOK ---------------- */
  window._v2OnLanded = function (info) {
    V.ballsSinceAttack++;

    // peg respawn countdown
    Object.keys(V.pegRespawn).forEach(idx => {
      if (--V.pegRespawn[idx] <= 0) { delete engine.pegStates[idx]; delete V.pegRespawn[idx]; }
    });
    engine.extraPegs = engine.extraPegs.filter(p => (p.life = (p.life == null ? V.pegRespawnAfter : p.life) - 1) > 0);

    // monster attack every N balls
    if (V.ballsSinceAttack >= V.attackEveryN) { V.ballsSinceAttack = 0; monsterAttack(); }

    // connection bonus
    if (info.group && V.groups[info.group]) {
      const g = V.groups[info.group];
      g.bins.push(info.bin);
      if (g.bins.length >= g.count) { finalizeGroup(g); delete V.groups[info.group]; }
    }

    // mouth chomp on center
    if (info.bin === Math.floor(engine.bins / 2)) V.chompT = 1.0;
  };

  function finalizeGroup(g) {
    const counts = {};
    g.bins.forEach(b => counts[b] = (counts[b] || 0) + 1);
    let maxSame = 0, bestBin = -1;
    Object.keys(counts).forEach(k => { if (counts[k] > maxSame) { maxSame = counts[k]; bestBin = +k; } });
    if (maxSame >= 3) {
      const mul = maxSame === g.count ? 2.0 : 1.5;
      const base = engine.mults[bestBin] || 1;
      const bonus = Math.round(g.bet * base * (mul - 1) * maxSame);
      if (window.state) { window.state.balance += bonus; window.state.totalWin += bonus; window._uiSyncTop && window._uiSyncTop(); }
      const el = document.getElementById('toast');
      if (el) { el.className = 'toast show bonus'; el.innerHTML = `<b>${maxSame}連線!</b> <span>+${bonus}</span>`; setTimeout(() => el.className = 'toast', 1900); }
    }
  }

  /* ---------------- MONSTER ATTACK (C) ---------------- */
  function monsterAttack() {
    if (!engine.pegs.length) return;
    const idx = Math.floor(Math.random() * engine.pegs.length);
    const peg = engine.pegs[idx];
    const type = Math.random() < 0.55 ? 'ghosted' : 'extra';
    // pick a random side (left or right) and a point on that edge near the peg's Y
    const side = Math.random() < 0.5 ? 'left' : 'right';
    const MARGIN = engine.MARGIN || 16;
    const sx = side === 'left' ? MARGIN - 22 : (engine.DEVICE_W || 422) - MARGIN + 22;
    const sy = peg.y + (Math.random() * 40 - 20); // same height band as peg
    V.attacks.push({ peg: { x: peg.x, y: peg.y }, origin: { x: sx, y: sy }, type, side, started: performance.now() });
    setTimeout(() => {
      if (type === 'ghosted') { engine.pegStates[idx] = { type: 'ghosted' }; V.pegRespawn[idx] = V.pegRespawnAfter; }
      else {
        const ox = peg.x + (Math.random() * 2 - 1) * engine.pegGap * 0.5;
        const oy = peg.y + (Math.random() < 0.5 ? -1 : 1) * engine.rowGap * 0.45;
        engine.extraPegs.push({ x: ox, y: oy, flashT: 0, life: V.pegRespawnAfter });
      }
    }, 760);
  }

  /* ---------------- RENDER (J + attack visuals + monster) ---------------- */
  engine.onAfterRender = function (ctx) {
    V.idle += 0.02;
    drawMonster(ctx);
    drawAttacks(ctx);
  };
  function drawMonster(ctx) {
    const MARGIN = engine.MARGIN || 16;
    const W = engine.DEVICE_W || 422;
    const topY = engine.firstRowY, botY = engine.lastRowY;
    const pulse = 0.6 + Math.sin(V.idle) * 0.4;
    const sides = [{ x: MARGIN - 14, dir: 1 }, { x: W - MARGIN + 14, dir: -1 }];
    for (const { x: sx, dir } of sides) {
      for (let k = 0; k < 3; k++) {
        const frac = 0.2 + k * 0.28;
        const sy = topY + (botY - topY) * frac + Math.sin(V.idle * 0.8 + k * 2) * 8;
        const reach = (22 + k * 8) * pulse;
        const tx = sx + dir * reach;
        const cp1x = sx + dir * reach * 0.4, cp1y = sy + Math.sin(V.idle + k) * 14;
        const cp2x = sx + dir * reach * 0.75, cp2y = sy + Math.sin(V.idle * 1.2 + k * 1.5) * 10;
        const alpha = 0.10 + 0.08 * pulse;
        ctx.save();
        ctx.strokeStyle = `rgba(180,40,10,${alpha})`;
        ctx.lineWidth = 3 + k * 1.5; ctx.lineCap = 'round';
        ctx.shadowColor = `rgba(220,60,10,${alpha * 0.8})`; ctx.shadowBlur = 5;
        ctx.beginPath(); ctx.moveTo(sx, sy);
        ctx.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, tx, sy + Math.sin(V.idle * 0.9 + k * 0.7) * 5);
        ctx.stroke(); ctx.restore();
      }
    }
  }
  function drawMouth(ctx) {
    const cb = Math.floor(engine.bins / 2), cx = engine.binX[cb], gy = engine.gatesY;
    let near = 0;
    for (const b of engine.balls)
      if (Math.abs(b.x - cx) < engine.pegGap * 2 && b.y > engine.firstRowY + (engine.lastRowY - engine.firstRowY) * 0.5)
        near = Math.max(near, 1 - Math.abs(b.x - cx) / (engine.pegGap * 2));
    V.mouthT += (Math.max(near, V.chompT * 0.4) - V.mouthT) * 0.18;
    if (V.chompT > 0) V.chompT = Math.max(0, V.chompT - 0.04);
    const open = V.mouthT;
    if (open < 0.02 && V.chompT < 0.02) return;
    const mw = engine.pegGap * 1.5;
    ctx.save(); ctx.strokeStyle = 'rgba(255,80,30,0.9)'; ctx.lineWidth = 1.5; ctx.fillStyle = 'rgba(90,10,0,0.55)';
    for (const dir of [1, -1]) {
      const baseY = dir === 1 ? gy + 2 : gy + 40;
      ctx.beginPath(); ctx.moveTo(cx - mw / 2, baseY);
      for (let i = 0; i <= 5; i++) {
        const tx = cx - mw / 2 + mw * (i / 5);
        const ty = baseY - dir * (10 * open) + (i % 2 ? -dir * 4 * open : dir * 4 * open);
        ctx.lineTo(tx, ty);
      }
      ctx.lineTo(cx + mw / 2, baseY); ctx.closePath(); ctx.fill(); ctx.stroke();
    }
    ctx.restore();
  }
  function drawAttacks(ctx) {
    const now = performance.now();
    for (let i = V.attacks.length - 1; i >= 0; i--) {
      const a = V.attacks[i], dt = (now - a.started) / 760;
      if (dt > 1.7) { V.attacks.splice(i, 1); continue; }
      const t = Math.min(1, dt);
      // origin: side edge; target: the peg
      const sx = a.origin ? a.origin.x : (a.side === 'left' ? 0 : (engine.DEVICE_W || 422));
      const sy = a.origin ? a.origin.y : a.peg.y;
      const tx = a.peg.x, ty = a.peg.y;
      // tentacle: organic bezier curve from edge toward peg
      const cp1x = sx + (tx - sx) * 0.3 + (a.side === 'left' ? 10 : -10);
      const cp1y = sy + Math.sin(now * 0.003 + i) * 18;
      const cp2x = sx + (tx - sx) * 0.7;
      const cp2y = ty + Math.sin(now * 0.004 + i * 1.3) * 12;
      // tip moves along the bezier by t
      const endX = cubicBezier(sx, cp1x, cp2x, tx, t);
      const endY = cubicBezier(sy, cp1y, cp2y, ty, t);
      ctx.save();
      const col = a.type === 'ghosted' ? 'rgba(185,80,225,' : 'rgba(100,185,255,';
      // thick organic tentacle body (multiple strokes for glow)
      for (let s = 3; s >= 0; s--) {
        ctx.strokeStyle = col + (s === 0 ? '0.9)' : `${0.15 + s * 0.08})`);
        ctx.lineWidth = s === 0 ? 2 : (s * 3 + 2);
        ctx.shadowColor = col + '0.7)'; ctx.shadowBlur = s === 0 ? 8 : 0;
        ctx.beginPath(); ctx.moveTo(sx, sy);
        // draw curve up to t
        const steps = 16;
        for (let k = 1; k <= steps; k++) {
          const kt = (k / steps) * t;
          ctx.lineTo(cubicBezier(sx, cp1x, cp2x, tx, kt), cubicBezier(sy, cp1y, cp2y, ty, kt));
        }
        ctx.stroke(); ctx.shadowBlur = 0;
      }
      // burst at peg when tip arrives
      if (t >= 0.65) {
        const bt = (t - 0.65) / 0.35, br = 10 + bt * 20;
        const g = ctx.createRadialGradient(tx, ty, 2, tx, ty, br);
        g.addColorStop(0, col + `${0.65 * (1 - bt)})`);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(tx, ty, br, 0, Math.PI * 2); ctx.fill();
        // ripple ring
        ctx.strokeStyle = col + `${0.5 * (1 - bt)})`;
        ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(tx, ty, br * 0.6, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.restore();
    }
  }
  // cubic bezier helper
  function cubicBezier(p0, p1, p2, p3, t) {
    const u = 1 - t;
    return u*u*u*p0 + 3*u*u*t*p1 + 3*u*t*t*p2 + t*t*t*p3;
  }

  /* ---------------- UI WIRING ---------------- */
  document.querySelectorAll('#ballCountSeg div').forEach(d => d.onclick = function () {
    document.querySelectorAll('#ballCountSeg div').forEach(x => x.classList.remove('sel'));
    this.classList.add('sel'); V.ballCount = parseInt(this.dataset.v, 10);
  });

  // override fab + buyBonus + tap to drop multi
  const fab = document.getElementById('fab'), buy = document.getElementById('buyBonus');
  const _origFab = fab.onclick;   // ui.js handler (handles auto mode)
  fab.onclick = (e) => {
    if (window.state && window.state.mode === 'auto') { _origFab && _origFab.call(fab, e); return; }
    dropMulti(false); window._uiEnterActive && window._uiEnterActive();
  };
  buy.onclick = () => { pulseStack(); dropMulti(true); window._uiEnterActive && window._uiEnterActive(); };
  // tap-to-fire in active mode → multi
  document.getElementById('device').addEventListener('pointerdown', function (e) {
    if (!window.state || !window.state.activeMode) return;
    if (window.__infoOpen) return;                                         // 遊戲說明視窗開啟時 → 不發球
    if (e.target.closest('#dropbar,#stopBtn,#gear,#paramWin,#drawer,#histPanel,#hrail,#buyBonus,#fab,#soundBtn,#volPanel,#lobbyConfirm,#infoBtn,#infoModal')) return;
    e.stopPropagation();
    dropMulti(false);
  }, true); // capture phase → runs before ui.js handler, stops it

  // rebuild clears peg states
  const _origBuild = engine.build.bind(engine);
  engine.build = function () { engine.pegStates = {}; engine.extraPegs = []; V.pegRespawn = {}; V.attacks = []; _origBuild(); };

  refreshStack(); applyStack();
  console.log('Plinko V2 features loaded ✨');
})();
