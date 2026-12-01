/* Plinko UI wiring — vanilla. Balance/bet/risk/rows/mode/drop/buy-bonus/history/params. */
(function () {
  const L = window.PLINKO_LAYOUT || {};
  const DEFAULTS = {
    /* 物理參數也允許各版本用 PLINKO_LAYOUT 覆寫（正式版v1 有自己調校的手感） */
    gravity:  L.gravity  != null ? L.gravity  : 0.55,
    weight:   L.weight   != null ? L.weight   : 0.8,
    wallRest: 0.5,
    ballRest: L.ballRest != null ? L.ballRest : 0.78,
    ballFric: L.ballFric != null ? L.ballFric : 0.05,
    pegRest:  L.pegRest  != null ? L.pegRest  : 0.65,
    pegFric:  L.pegFric  != null ? L.pegFric  : 0.08,
    tiltNoise: 0.16, guide: 0.38,
    splitImpulse: L.splitImpulse != null ? L.splitImpulse : 1.4,
    firstRowY: L.firstRowY != null ? L.firstRowY : 130,
    lastRowY:  L.lastRowY  != null ? L.lastRowY  : 600,
    dropY:     L.dropY     != null ? L.dropY     : 90,
    scoreY:    L.scoreY    != null ? L.scoreY    : 660,
    fabY:      L.fabY      != null ? L.fabY      : 718,
    barY:      L.barY      != null ? L.barY      : 760,
    popupX:    L.popupX    != null ? L.popupX    : 60,
    popupY:    L.popupY    != null ? L.popupY    : 170,
    popupScale: L.popupScale != null ? L.popupScale : 1,   /* 得分彈窗大小倍率 */
    popupAlign: L.popupAlign || 'left',  /* 'right'＝以右緣為基準（內容變長往左長），popupX 變成右緣的 X 座標 */
    /* 以下按鈕座標與格寬，也允許各版本用 PLINKO_LAYOUT 覆寫（正式版v1 因畫面比例不同需要） */
    stopBtnX:  L.stopBtnX != null ? L.stopBtnX : 298,
    stopBtnY:  L.stopBtnY != null ? L.stopBtnY : 724,
    gearX:     L.gearX    != null ? L.gearX    : 14,
    gearY:     L.gearY    != null ? L.gearY    : 724,
    /* BUY 鈕獨立座標（null = 舊版行為：跟著投球鈕 fabY+6、靠右 12px） */
    buyX:      L.buyX     != null ? L.buyX     : null,
    buyY:      L.buyY     != null ? L.buyY     : null,
    gatePegSize: L.gatePegSize != null ? L.gatePegSize : 0.10,
    gateJackpotRaise: L.gateJackpotRaise != null ? L.gateJackpotRaise : 0,  /* 大獎格兩側分隔釘抬高量 */
    dropSpread: L.dropSpread != null ? L.dropSpread : 1,  /* 發球隨機散布範圍（0=固定從中心發出） */
    dropPopVy: L.dropPopVy != null ? L.dropPopVy : 0,     /* 發球向上拋初速（負值=往上，正式版v1用） */
    pegStartCount: L.pegStartCount != null ? L.pegStartCount : 2,  /* 第一排釘數（正式版v1 = 3） */
    minSlotScale: 1.15,
    minSlotScaleOuter: 1.4375,
    binWidthOverride: L.binWidthOverride || [47, 45, 42, 33, 28, 33, 42, 45, 47],
  };
  // 存檔欄位名稱：預設 'plinkoParams'（舊版共用）。
  // 各版本可用 window.PLINKO_STORAGE_KEY 指定自己的欄位，避免不同畫面尺寸的設定互相干擾。
  const LS_KEY = window.PLINKO_STORAGE_KEY || 'plinkoParams';
  // load saved params from localStorage, fall back to defaults
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(LS_KEY) || '{}'); } catch(e){}
  const params = Object.assign({}, DEFAULTS, saved.params || {});

  function saveParams() {
    try { localStorage.setItem(LS_KEY, JSON.stringify({params, gameState: {bet:state.bet,risk:state.risk,rows:state.rows,dropPos:state.dropPos,barY:state.barY,fabY:state.fabY,totalBet:state.totalBet}})); } catch(e){}
  }
  function resetToFactory() {
    localStorage.removeItem(LS_KEY);
    Object.assign(params, DEFAULTS);
    location.reload();
  }
  const state = {
    balance: 10000,
    bet: saved.gameState?.bet || 100,
    risk: saved.gameState?.risk || 'med',
    rows: saved.gameState?.rows || 7,
    dropPos: saved.gameState?.dropPos ?? 0.5,
    barY: params.barY,
    fabY: params.fabY || 700,
    totalBet: saved.gameState?.totalBet || 0,
    mode: 'manual', bonusCost: 500,
    rtpTarget: 0.90, edgePref: 0.6, bonusCenter: 0.55, maxCenterProb: 0.02,
    autoOn: false, autoLeft: 0, autoTimer: null,
    autoCount: 10, autoInterval: 800,
    autoStopJackpot: false, autoStopLow: false, autoStopLowVal: 1000,
    paused: false,
    totalBet: 0, totalWin: 0, n: 0,
    history: [],
    mults: [], weights: [], bonusWeights: [],
  };

  const $ = s => document.querySelector(s);
  const canvas = $('#board');
  const engine = new PlinkoEngine(canvas, params);

  function refreshTable() {
    engine.rows = state.rows;
    engine.build();
    const b = engine.bins;
    state.mults = PlinkoTables.buildTable(b, state.risk);
    state.weights = PlinkoTables.buildWeights(state.mults, state.rtpTarget, state.edgePref, state.maxCenterProb);
    state.bonusWeights = PlinkoTables.buildBonusWeights(state.mults, state.bonusCenter);
    engine.setMults(state.mults);
    positionDropBar();
    updateRTP();
  }
  refreshTable();

  function positionDropBar() {
    const bar = document.getElementById('dropbar');
    if (bar) bar.style.top = Math.round(state.barY != null ? state.barY : engine.gatesY + 40) + 'px';
  }
  function positionFab() {
    const fab = document.getElementById('fab');
    const gear = document.getElementById('gear');
    const bb = document.getElementById('buyBonus');
    const stop = document.getElementById('stopBtn');
    const y = Math.round(params.fabY || 700);
    if (fab) { fab.style.bottom = 'auto'; fab.style.top = y + 'px'; }
    if (bb) {
      if (params.buyX != null || params.buyY != null) {
        // 正式版：BUY 鈕用獨立座標（與投球鈕脫鉤，可各自調整）
        bb.style.right = 'auto'; bb.style.bottom = 'auto';
        if (params.buyX != null) bb.style.left = Math.round(params.buyX) + 'px';
        bb.style.top = Math.round(params.buyY != null ? params.buyY : y + 6) + 'px';
      } else {
        // 舊版行為：跟著投球鈕
        bb.style.bottom = 'auto'; bb.style.top = (y + 6) + 'px';
      }
    }
    // gear and stop positioned independently below
    saveParams();
  }
  function positionStopAndGear() {
    const stop = document.getElementById('stopBtn');
    const gear = document.getElementById('gear');
    if (stop) { stop.style.right = 'auto'; stop.style.left = Math.round(params.stopBtnX || 298) + 'px'; stop.style.top = Math.round(params.stopBtnY || 724) + 'px'; stop.style.bottom = 'auto'; }
    if (gear) { gear.style.right = 'auto'; gear.style.left = Math.round(params.gearX || 14) + 'px'; gear.style.top = Math.round(params.gearY || 724) + 'px'; gear.style.bottom = 'auto'; }
    saveParams();
  }

  /* ---------- formatting ---------- */
  const money = n => Math.round(n).toLocaleString('en-US');

  function syncTop() {
    $('#balVal').textContent = money(state.balance);
    $('#betVal').textContent = money(state.bet);
    $('#dwBet').textContent = money(state.bet);
    const bc = $('#bonusCost'); if (bc) bc.textContent = money(state.bonusCost);
    updateDropBarLock();
  }

  /* ---------- drop / land ---------- */
  function canAfford(extra) { return state.balance >= state.bet + (extra || 0); }

  function doDrop(bonus, groupTag) {
    const extra = bonus ? state.bonusCost : 0;
    if (!canAfford(extra)) { shake(); showMoneyModal(); return false; }
    state.balance -= state.bet + extra;
    syncTop();
    const w = bonus ? state.bonusWeights : state.weights;
    const target = bonus ? PlinkoTables.pick(state.bonusWeights) : PlinkoTables.pick(state.weights);
    engine.drop({ bonus, meta: { bet: state.bet, targetBin: target, group: groupTag }, targetBin: target, mult: state.mults[target] });
    return true;
  }

  /* ---------- jackpot / win effects ---------- */
  let audioCtx = null;
  function getAudio() {
    if (!audioCtx) try { audioCtx = new (window.AudioContext || window.webkitAudioContext)(); } catch(e){}
    return audioCtx;
  }
  function playTone(freq, type, start, dur, vol, ctx) {
    try {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type; o.frequency.setValueAtTime(freq, ctx.currentTime + start);
      g.gain.setValueAtTime(0, ctx.currentTime + start);
      g.gain.linearRampToValueAtTime(vol, ctx.currentTime + start + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + start + dur);
      o.connect(g); g.connect(ctx.destination);
      o.start(ctx.currentTime + start); o.stop(ctx.currentTime + start + dur + 0.05);
    } catch(e){}
  }
  function playJackpotSound() {
    const ctx = getAudio(); if (!ctx) return;
    // rising fanfare: C5 E5 G5 C6
    [[523,0],[659,.15],[784,.30],[1047,.45],[1047,.60],[1319,.75]].forEach(([f,t]) =>
      playTone(f, 'sine', t, 0.35, 0.22, ctx));
    // low boom at start
    playTone(80, 'sawtooth', 0, 0.4, 0.18, ctx);
    // shimmer
    [0.05,0.1,0.15,0.2,0.25].forEach(t => playTone(2093+Math.random()*200,'triangle',t,0.12,0.06,ctx));
  }
  function playWinSound(mult) {
    const ctx = getAudio(); if (!ctx) return;
    const base = mult >= 1.4 ? 880 : 660;
    playTone(base, 'sine', 0, 0.18, 0.12, ctx);
    playTone(base*1.25, 'sine', 0.12, 0.15, 0.09, ctx);
  }
  function shakeDevice(intensity, dur) {
    const target = document.getElementById('stage') || document.body;
    target.style.animation = 'none'; void target.offsetWidth;
    // 中大獎震動樣式可由版本覆寫（正式版v1 = 'jackpotZoom' 縮放脈衝；舊版維持左右搖晃）
    const jackpotKf = window.PLINKO_JACKPOT_SHAKE_KF || 'jackpotShake';
    const kf = intensity > 1
      ? `${jackpotKf} ${dur}ms cubic-bezier(.36,.07,.19,.97) both`
      : `winShake ${dur}ms ease both`;
    // temporarily allow overflow so content isn't clipped during shake
    const prevOv = target.style.overflow;
    target.style.overflow = 'visible';
    target.style.animation = kf;
    setTimeout(() => {
      target.style.animation = '';
      target.style.overflow = prevOv;
    }, dur + 50);
  }
  function flashOverlay(color, dur, blend) {
    let overlay = document.getElementById('jackpotFlash');
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.id = 'jackpotFlash';
      overlay.style.cssText = 'position:absolute;inset:0;z-index:55;pointer-events:none;border-radius:inherit;transition:opacity .15s';
      const parent = document.getElementById('device') || document.body;
      parent.appendChild(overlay);
    }
    overlay.style.mixBlendMode = blend || 'normal';   // 混色模式（正式版v1 用 plus-lighter＝加法）
    overlay.style.background = color;
    overlay.style.opacity = '1';
    setTimeout(() => { overlay.style.opacity = '0'; }, dur * 0.35);
    setTimeout(() => { overlay.style.background = 'transparent'; }, dur);
  }
  function triggerJackpotFX(win) {
    playJackpotSound();
    shakeDevice(2, 380);
    // 中大獎的全畫面閃光：各版本可用 window.PLINKO_JACKPOT_FLASH 覆寫顏色/混色
    //（正式版v1＝紅色+加法50%；舊版維持黃光）
    const fx = window.PLINKO_JACKPOT_FLASH || { color: 'rgba(255,200,30,0.45)', blend: 'normal' };
    flashOverlay(fx.color, 500, fx.blend);
    try { navigator.vibrate && navigator.vibrate([80,30,80,30,120]); } catch(e){}
  }
  function triggerWinFX(mult) {
    playWinSound(mult);
    if (mult >= 1.4) shakeDevice(0.5, 140);
    try { navigator.vibrate && navigator.vibrate(40); } catch(e){}
  }
  // inject keyframes once
  (function(){
    const s = document.createElement('style');
    s.textContent = `
      @keyframes jackpotShake {
        0%,100%{transform:translateX(0) rotate(0)}
        10%{transform:translateX(-6px) rotate(-1.5deg)}
        20%{transform:translateX(6px) rotate(1.5deg)}
        30%{transform:translateX(-8px) rotate(-2deg)}
        40%{transform:translateX(8px) rotate(2deg)}
        50%{transform:translateX(-5px) rotate(-1deg)}
        60%{transform:translateX(5px) rotate(1deg)}
        70%{transform:translateX(-3px) rotate(-.5deg)}
        80%{transform:translateX(3px) rotate(.5deg)}
        90%{transform:translateX(-1px)}
      }
      @keyframes winShake {
        0%,100%{transform:translateX(0)}
        25%{transform:translateX(-3px)}
        50%{transform:translateX(3px)}
        75%{transform:translateX(-2px)}
      }
      /* 縮放脈衝震動（正式版v1 中大獎用：幅度小的放大縮小，不左右晃） */
      @keyframes jackpotZoom {
        0%,100%{transform:scale(1)}
        15%{transform:scale(1.022)}
        35%{transform:scale(0.988)}
        55%{transform:scale(1.012)}
        75%{transform:scale(0.995)}
      }`;
    document.head.appendChild(s);
  })();

  engine.onLand = ({ bin, mult, bonus, meta }) => {
    const bet = meta.bet || state.bet;
    const win = bet * mult;
    state.balance += win;
    state.n++;
    state.totalBet += bet + (bonus ? state.bonusCost : 0);
    state.totalWin += win;
    updateDropBarLock(); // check unlock threshold after each bet
    state.history.unshift({ n: state.n, bet, mult, win: win - bet - (bonus ? state.bonusCost : 0), bonus, ts: Date.now() });
    if (state.history.length > 500) state.history.pop();
    saveHistory();
    syncTop();
    renderHistory();
    toast(mult, win, bonus);
    resultPopup(mult, win, bonus);
    updateRTP();
    // jackpot visual + haptic + sound effects
    const isJackpot = bin === engine.jackpotBin || bin === engine.jackpotBin2;
    if (isJackpot) triggerJackpotFX(win);
    else if (mult >= 1.4) triggerWinFX(mult);
    // auto stop-on-jackpot
    if (state.autoOn && state.autoStopJackpot && isJackpot) {
      stopAuto(); exitActive();
    }
    if (window._v2OnLanded) { try { window._v2OnLanded({ mult, bonus, win, bet, bin, group: meta.group }); } catch(e){} }
  };

  /* ---------- result popup (position-adjustable) ---------- */
  let popupT;
  function resultPopup(mult, win, bonus) {
    const el = $('#resultPopup');
    if (!el) return;
    const good = mult >= 1;
    el.className = 'show ' + (bonus ? 'bonus' : (good ? 'win' : 'loss'));
    el.innerHTML = `${PlinkoTables.fmt(mult)} <span style="opacity:.85;font-size:.8em">${good ? '+' : ''}${money(win)}</span>`;
    clearTimeout(popupT);
    popupT = setTimeout(() => { el.className = ''; }, 1600);
  }

  /* ---------- out-of-credits modal (multi-step 儲值 / 轉帳) ---------- */
  let moneyModalEl = null;
  function ensureMoneyModal() {
    if (moneyModalEl) return moneyModalEl;
    const device = document.getElementById('device');
    const wrap = document.createElement('div');
    wrap.id = 'moneyModal';
    wrap.style.cssText = 'position:absolute;inset:0;z-index:60;display:none;align-items:center;justify-content:center;background:rgba(0,0,0,0.78);backdrop-filter:blur(4px);';
    wrap.innerHTML = `
<style>
#mmCard{width:272px;background:linear-gradient(180deg,#1e0f0a 0%,#0d0604 100%);border:1.5px solid #e8630a;border-radius:20px;padding:0;overflow:hidden;box-shadow:0 0 36px rgba(232,99,10,0.38);}
#mmCard .mmHead{background:linear-gradient(90deg,#2a1106,#1a0900);padding:13px 18px 11px;display:flex;align-items:center;gap:10px;border-bottom:1px solid rgba(232,99,10,0.25);}
#mmCard .mmHead .mmTitle{font-family:'Orbitron',sans-serif;font-weight:700;font-size:15px;color:#ff8030;letter-spacing:1px;flex:1;}
#mmCard .mmClose{font-size:18px;color:#7a5040;cursor:pointer;padding:2px 6px;}
#mmCard .mmBody{padding:16px 18px 18px;font-family:'Gaegu',sans-serif;}
.mmView{display:none;}.mmView.active{display:block;}
.mmSub{font-size:14px;color:#c8a890;line-height:1.45;margin-bottom:14px;text-align:center;}
.mmBtnRow{display:flex;gap:10px;margin-top:6px;}
.mmBtnPrimary{flex:1;padding:11px 8px;border:none;border-radius:12px;cursor:pointer;font-family:'Orbitron',sans-serif;font-weight:700;font-size:13px;letter-spacing:.5px;color:#1a0d05;background:linear-gradient(180deg,#ffd040,#e88010);box-shadow:0 0 12px rgba(255,200,60,0.45);}
.mmBtnSecondary{flex:1;padding:11px 8px;border:1.5px solid #e8630a;border-radius:12px;cursor:pointer;font-family:'Orbitron',sans-serif;font-weight:700;font-size:13px;letter-spacing:.5px;color:#ff8030;background:rgba(16,8,0,0.8);}
.mmBtnBack{display:block;width:100%;padding:8px;margin-top:10px;border:none;background:none;cursor:pointer;font-family:'Gaegu',sans-serif;font-size:13px;color:#7a5040;}
.mmChips{display:grid;grid-template-columns:1fr 1fr 1fr;gap:7px;margin-bottom:12px;}
.mmChip{padding:9px 4px;border:1.5px solid rgba(232,99,10,0.4);border-radius:10px;text-align:center;cursor:pointer;font-family:'Gaegu',sans-serif;font-weight:700;font-size:14px;color:#c8a890;background:rgba(16,8,0,0.6);transition:.12s;}
.mmChip:hover,.mmChip.sel{border-color:#e8630a;color:#ff8030;background:rgba(40,16,4,0.9);}
.mmChip.sel{box-shadow:0 0 8px rgba(232,99,10,0.35);}
.mmInput{width:100%;padding:9px 12px;background:rgba(16,8,0,0.8);border:1.5px solid rgba(232,99,10,0.35);border-radius:10px;color:#ff8030;font-family:'Gaegu',sans-serif;font-size:15px;font-weight:700;outline:none;box-sizing:border-box;margin-bottom:8px;}
.mmInput:focus{border-color:#e8630a;}
.mmInputLab{font-size:13px;color:#c8a890;margin-bottom:4px;}
.mmProcessBox{text-align:center;padding:8px 0;}
.mmSpinner{width:44px;height:44px;border:3px solid rgba(232,99,10,0.2);border-top-color:#e8630a;border-radius:50%;animation:mmSpin .8s linear infinite;margin:0 auto 12px;}
@keyframes mmSpin{to{transform:rotate(360deg);}}
.mmSuccessIcon{font-size:38px;text-align:center;margin-bottom:8px;}
.mmSuccessAmt{font-family:'Orbitron',sans-serif;font-weight:700;font-size:22px;color:#ffd040;text-align:center;margin-bottom:4px;}
.mmSuccessSub{font-size:13px;color:#c8a890;text-align:center;margin-bottom:14px;}
.mmNote{font-size:11px;color:#5a4030;text-align:center;margin-top:10px;}
</style>
<div id="mmCard">
  <div class="mmHead">
    <div class="mmTitle" id="mmTitleTxt">帳戶充值</div>
    <span class="mmClose" id="mmCloseBtn">✕</span>
  </div>
  <div class="mmBody">
    <!-- view 0: choose action -->
    <div class="mmView active" id="mmV0">
      <div class="mmSub">餘額不足<br>選擇充值方式繼續遊戲</div>
      <div class="mmBtnRow">
        <button class="mmBtnPrimary" id="mmGoTopup">💰 儲值</button>
        <button class="mmBtnSecondary" id="mmGoTransfer">🔄 轉帳</button>
      </div>
      <div class="mmNote">＊目前為虛擬分數，未串接真錢</div>
    </div>
    <!-- view 1: topup amount -->
    <div class="mmView" id="mmV1">
      <div class="mmSub">選擇儲值金額</div>
      <div class="mmChips" id="mmAmtChips">
        <div class="mmChip" data-v="1000">1,000</div>
        <div class="mmChip" data-v="5000">5,000</div>
        <div class="mmChip" data-v="10000">10,000</div>
        <div class="mmChip" data-v="30000">30,000</div>
        <div class="mmChip" data-v="50000">50,000</div>
        <div class="mmChip" data-v="custom">自訂</div>
      </div>
      <div id="mmCustomWrap" style="display:none">
        <div class="mmInputLab">輸入金額</div>
        <input class="mmInput" id="mmCustomAmt" type="number" min="100" step="100" placeholder="輸入金額...">
      </div>
      <button class="mmBtnPrimary" id="mmConfirmTopup" style="width:100%">確認儲值</button>
      <button class="mmBtnBack" id="mmBackFromTopup">← 返回</button>
    </div>
    <!-- view 2: transfer -->
    <div class="mmView" id="mmV2">
      <div class="mmSub">轉帳充值</div>
      <div class="mmInputLab">轉出帳號</div>
      <input class="mmInput" id="mmFromAcc" type="text" placeholder="請輸入帳號末 4 碼" maxlength="4">
      <div class="mmInputLab">轉帳金額</div>
      <input class="mmInput" id="mmTransAmt" type="number" min="100" step="100" placeholder="輸入金額...">
      <button class="mmBtnPrimary" id="mmConfirmTransfer" style="width:100%">確認轉帳</button>
      <button class="mmBtnBack" id="mmBackFromTransfer">← 返回</button>
    </div>
    <!-- view 3: processing -->
    <div class="mmView" id="mmV3">
      <div class="mmProcessBox">
        <div class="mmSpinner"></div>
        <div style="font-family:Gaegu;font-size:15px;color:#c8a890;" id="mmProcessTxt">處理中，請稍候…</div>
      </div>
    </div>
    <!-- view 4: success -->
    <div class="mmView" id="mmV4">
      <div class="mmSuccessIcon">✅</div>
      <div class="mmSuccessAmt" id="mmSuccessAmt">+10,000</div>
      <div class="mmSuccessSub" id="mmSuccessSub">儲值成功！</div>
      <div style="font-family:Gaegu;font-size:14px;color:#c8a890;text-align:center;margin-bottom:14px;">目前餘額：<b style="color:#ffd040" id="mmNewBal">—</b></div>
      <button class="mmBtnPrimary" id="mmDone" style="width:100%">開始遊戲 ▶</button>
    </div>
  </div>
</div>`;
    device.appendChild(wrap);
    // --- wire up ---
    let selectedAmt = 0;
    function showView(id) {
      wrap.querySelectorAll('.mmView').forEach(v=>v.classList.remove('active'));
      document.getElementById(id).classList.add('active');
    }
    function processAndSuccess(amount, label) {
      showView('mmV3');
      document.getElementById('mmProcessTxt').textContent = '處理中，請稍候…';
      setTimeout(() => {
        state.balance += amount; syncTop();
        document.getElementById('mmSuccessAmt').textContent = '+' + amount.toLocaleString();
        document.getElementById('mmSuccessSub').textContent = label + '成功！';
        document.getElementById('mmNewBal').textContent = Math.round(state.balance).toLocaleString();
        showView('mmV4');
      }, 1600);
    }
    // close
    document.getElementById('mmCloseBtn').onclick = hideMoneyModal;
    wrap.addEventListener('pointerdown', e => { if (e.target === wrap) hideMoneyModal(); });
    // view 0: choose
    document.getElementById('mmGoTopup').onclick = () => { document.getElementById('mmTitleTxt').textContent = '儲值'; showView('mmV1'); };
    document.getElementById('mmGoTransfer').onclick = () => { document.getElementById('mmTitleTxt').textContent = '轉帳'; showView('mmV2'); };
    // view 1: topup
    document.getElementById('mmAmtChips').addEventListener('click', e => {
      const chip = e.target.closest('.mmChip'); if (!chip) return;
      wrap.querySelectorAll('.mmChip').forEach(c=>c.classList.remove('sel'));
      chip.classList.add('sel');
      const v = chip.dataset.v;
      if (v === 'custom') { document.getElementById('mmCustomWrap').style.display='block'; selectedAmt=0; }
      else { document.getElementById('mmCustomWrap').style.display='none'; selectedAmt=parseInt(v,10); }
    });
    document.getElementById('mmCustomAmt').oninput = e => { selectedAmt = parseInt(e.target.value,10)||0; };
    document.getElementById('mmConfirmTopup').onclick = () => {
      const amt = selectedAmt > 0 ? selectedAmt : 0;
      if (amt < 100) { document.getElementById('mmCustomAmt').focus(); return; }
      processAndSuccess(amt, '儲值');
    };
    document.getElementById('mmBackFromTopup').onclick = () => { document.getElementById('mmTitleTxt').textContent='帳戶充值'; showView('mmV0'); };
    // view 2: transfer
    document.getElementById('mmConfirmTransfer').onclick = () => {
      const acc = document.getElementById('mmFromAcc').value.trim();
      const amt = parseInt(document.getElementById('mmTransAmt').value,10)||0;
      if (acc.length < 4) { document.getElementById('mmFromAcc').focus(); return; }
      if (amt < 100) { document.getElementById('mmTransAmt').focus(); return; }
      processAndSuccess(amt, '轉帳');
    };
    document.getElementById('mmBackFromTransfer').onclick = () => { document.getElementById('mmTitleTxt').textContent='帳戶充值'; showView('mmV0'); };
    // view 4: done
    document.getElementById('mmDone').onclick = hideMoneyModal;
    moneyModalEl = wrap;
    return wrap;
  }
  function showMoneyModal() {
    if (state.autoOn) stopAuto();
    if (typeof exitActive === 'function') exitActive();
    const m = ensureMoneyModal();
    // reset to view 0
    m.querySelectorAll('.mmView').forEach(v=>v.classList.remove('active'));
    document.getElementById('mmV0').classList.add('active');
    document.getElementById('mmTitleTxt').textContent='帳戶充值';
    m.querySelectorAll('.mmChip').forEach(c=>c.classList.remove('sel'));
    document.getElementById('mmCustomWrap').style.display='none';
    m.style.display = 'flex';
  }
  function hideMoneyModal() {
    if (moneyModalEl) moneyModalEl.style.display = 'none';
  }
  window._uiUpdateDropBarLock = updateDropBarLock;
  window._uiShowMoneyModal = showMoneyModal;

  /* click on balance box → open top-up modal */
  const balBox = document.getElementById('balBox');
  if (balBox) {
    balBox.style.cursor = 'pointer';
    balBox.title = '點擊儲值';
    balBox.addEventListener('click', showMoneyModal);
  }

  /* ---------- 回大廳 button (injected into device) ---------- */
  (function () {
    const device = document.getElementById('device');
    if (!device) return;
    // inject styles
    const sty = document.createElement('style');
    sty.textContent = `
      #lobbyConfirm{
        position:absolute; inset:0; z-index:65; display:none;
        align-items:center; justify-content:center;
        background:rgba(0,0,0,0.72); backdrop-filter:blur(4px);
      }
      #lobbyConfirm .lc-card{
        width:242px; background:linear-gradient(180deg,#1e0f0a,#0d0604);
        border:1.5px solid #e8630a; border-radius:18px; padding:22px 18px;
        box-shadow:0 0 30px rgba(232,99,10,0.35); text-align:center;
        font-family:'Gaegu',sans-serif;
      }
      #lobbyConfirm .lc-title{
        font-family:'Orbitron',sans-serif; font-weight:700; font-size:15px;
        color:#ff8030; letter-spacing:1px; margin-bottom:8px;
      }
      #lobbyConfirm .lc-sub{ font-size:14px; color:#c8a890; margin-bottom:18px; line-height:1.4; }
      #lobbyConfirm .lc-row{ display:flex; gap:10px; }
      #lobbyConfirm .lc-ok{
        flex:1; padding:10px; border:none; border-radius:12px; cursor:pointer;
        font-family:'Orbitron',sans-serif; font-weight:700; font-size:13px;
        color:#1a0d05; background:linear-gradient(180deg,#ffd040,#e88010);
      }
      #lobbyConfirm .lc-cancel{
        flex:1; padding:10px; border:1.5px solid #e8630a; border-radius:12px;
        cursor:pointer; font-family:'Orbitron',sans-serif; font-weight:700;
        font-size:13px; color:#ff8030; background:rgba(16,8,0,0.8);
      }
    `;
    device.appendChild(sty);
    // confirm dialog (triggered by drawer button)
    const dlg = document.createElement('div');
    dlg.id = 'lobbyConfirm';
    dlg.innerHTML = `
      <div class="lc-card">
        <div class="lc-title">返回大廳</div>
        <div class="lc-sub">確定要離開遊戲<br>並返回大廳嗎？</div>
        <div class="lc-row">
          <button class="lc-ok" id="lcOk">確定</button>
          <button class="lc-cancel" id="lcCancel">取消</button>
        </div>
      </div>`;
    device.appendChild(dlg);
    dlg.querySelector('#lcCancel').addEventListener('click', () => { dlg.style.display = 'none'; });
    dlg.addEventListener('pointerdown', e => { if (e.target === dlg) dlg.style.display = 'none'; });
    dlg.querySelector('#lcOk').addEventListener('click', () => {
      // Navigate to lobby — replace with real URL when lobby is built
      const lobbyUrl = window.LOBBY_URL || 'lobby.html';
      window.location.href = lobbyUrl;
    });
  })();

  /* ---------- toast (disabled — resultPopup handles result display) ---------- */
  let toastT;
  function toast(mult, win, bonus) {
    // toast removed per user request; resultPopup at top-left shows the result
  }

  function shake() {
    const d = $('#device');
    d.classList.remove('shake'); void d.offsetWidth; d.classList.add('shake');
  }

  /* ---------- history persistence (48h TTL) ---------- */
  const HIST_KEY = 'plinkoHistory';
  const HIST_TTL = 48 * 60 * 60 * 1000; // 48 hours in ms
  function pruneHistory(arr) {
    const cutoff = Date.now() - HIST_TTL;
    return arr.filter(h => h.ts && h.ts >= cutoff);
  }
  function saveHistory() {
    try { localStorage.setItem(HIST_KEY, JSON.stringify(state.history)); } catch(e) {}
  }
  function loadHistory() {
    try {
      const raw = localStorage.getItem(HIST_KEY);
      if (raw) {
        const arr = JSON.parse(raw);
        state.history = pruneHistory(Array.isArray(arr) ? arr : []);
        saveHistory(); // re-save pruned list
      }
    } catch(e) { state.history = []; }
  }
  loadHistory();
  // also re-prune on tab focus (user comes back after time away)
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      state.history = pruneHistory(state.history);
      saveHistory(); renderHistory();
    }
  });

  /* ---------- history ---------- */
  function chip(h) {
    return `<div class="hchip ${h.win >= 0 ? 'win' : 'loss'}${h.bonus ? ' bz' : ''}">${PlinkoTables.fmt(h.mult)}</div>`;
  }
  function renderHistory() {
    $('#hrailChips').innerHTML = state.history.slice(0, 5).map(chip).join('');
    if ($('#histPanel').classList.contains('open')) renderHistPanel();
  }
  function renderHistPanel() {
    const rows = state.history.map(h => `
      <div class="trow">
        <span>#${h.n}</span>
        <span>${money(h.bet)}${h.bonus ? ' ★' : ''}</span>
        <span class="${h.win >= 0 ? 'win' : 'loss'}">${PlinkoTables.fmt(h.mult)}</span>
        <span class="${h.win >= 0 ? 'win' : 'loss'}">${h.win >= 0 ? '+' : ''}${money(h.win)}</span>
      </div>`).join('') || '<div class="empty">尚無紀錄，先投幾顆球！</div>';
    $('#histRows').innerHTML = rows;
  }

  /* ---------- RTP ---------- */
  function updateRTP() {
    const exp = state.weights && state.weights.length ? PlinkoTables.expectedRTP(state.mults, state.weights) * 100 : 0;
    const ee = $('#rtpExp'); if (ee) ee.textContent = exp.toFixed(1) + '%';
    const rtp = state.totalBet > 0 ? (state.totalWin / state.totalBet * 100) : 0;
    const el = $('#rtpVal');
    if (el) el.textContent = state.n > 0 ? rtp.toFixed(1) + '%' : '—';
    const ne = $('#rtpN'); if (ne) ne.textContent = state.n;
  }

  /* ---------- bet stepper ---------- */
  const BETS = [10, 25, 50, 100, 250, 500, 1000, 2500];
  function stepBet(dir) {
    let i = BETS.indexOf(state.bet);
    if (i === -1) i = 3;
    i = Math.max(0, Math.min(BETS.length - 1, i + dir));
    state.bet = BETS[i];
    syncTop();
  }

  /* ---------- auto ---------- */
  function startAuto() {
    state.autoOn = true;
    state.autoLeft = state.autoCount > 0 ? state.autoCount : Infinity;
    $('#fab').classList.add('auto');
    tickAuto();
  }
  function stopAuto() {
    state.autoOn = false; clearTimeout(state.autoTimer);
    $('#fab').classList.remove('auto');
    $('#fabIcon').textContent = '▶';
  }
  function tickAuto() {
    if (!state.autoOn) return;
    const stopLow = state.autoStopLow && state.balance <= state.autoStopLowVal;
    if (!isFinite(state.autoLeft) ? !canAfford() || stopLow : (state.autoLeft <= 0 || !canAfford() || stopLow)) {
      stopAuto(); exitActive(); return;
    }
    doDrop(false);
    if (isFinite(state.autoLeft)) {
      state.autoLeft--;
      $('#fabIcon').textContent = state.autoLeft > 0 ? state.autoLeft : '▶';
    } else {
      $('#fabIcon').textContent = '∞';
    }
    state.autoTimer = setTimeout(tickAuto, state.autoInterval);
  }

  /* ---------- active-mode (tap-to-fire) ---------- */
  state.activeMode = false;

  /* ---------- tap hint (manual mode) ---------- */
  let tapHintEl = null;
  function ensureTapHint() {
    if (tapHintEl) return tapHintEl;
    const el = document.createElement('div');
    el.id = 'tapHint';
    el.innerHTML = '👆 點擊螢幕任意位置發球';
    el.style.cssText = [
      'position:absolute',
      'left:50%',
      'top:48%',
      'transform:translateX(-50%) translateY(-50%)',
      'z-index:28',
      'padding:10px 22px',
      'background:rgba(20,10,4,0.82)',
      'border:1.5px solid rgba(232,99,10,0.7)',
      'border-radius:30px',
      'color:#f0c890',
      "font-family:'Orbitron',sans-serif",
      'font-weight:700',
      'font-size:14px',
      'letter-spacing:.5px',
      'pointer-events:none',
      'opacity:0',
      'transition:opacity .3s',
      'animation:none',
      'white-space:nowrap',
    ].join(';');
    const dev = document.getElementById('device');
    dev.appendChild(el);
    // inject blink keyframe once
    if (!document.getElementById('tapHintStyle')) {
      const s = document.createElement('style');
      s.id = 'tapHintStyle';
      s.textContent = '@keyframes tapBlink{0%,100%{opacity:1}50%{opacity:.35}}';
      document.head.appendChild(s);
    }
    tapHintEl = el;
    return el;
  }
  let tapHintTimer = null;
  function showTapHint() {
    if (state.mode !== 'manual') return;
    const el = ensureTapHint();
    clearTimeout(tapHintTimer);
    el.style.transition = 'opacity .3s';
    el.style.animation = 'none'; void el.offsetWidth;
    el.style.opacity = '1';
    el.style.animation = 'tapBlink 1.1s ease-in-out infinite';
  }
  function hideTapHint() {
    if (!tapHintEl) return;
    tapHintEl.style.animation = 'none';
    tapHintEl.style.opacity = '0';
    clearTimeout(tapHintTimer);
  }

  function enterActive() {
    state.activeMode = true;
    $('#fab').style.display = 'none';
    $('#stopBtn').style.display = 'grid';
    $('#dropbar').style.display = 'flex';
    if (state.mode === 'manual') showTapHint();
  }
  function exitActive() {
    state.activeMode = false;
    hideTapHint();
    if (state.autoOn) stopAuto();
    $('#fab').style.display = 'grid';
    $('#stopBtn').style.display = 'none';
    $('#dropbar').style.display = 'none';
  }

  /* ---------- wire controls ---------- */
  $('#fab').onclick = () => {
    if (state.mode === 'auto') { state.autoOn ? stopAuto() : (startAuto(), enterActive()); }
    else { enterActive(); } // manual: just enter active mode, wait for screen tap to drop
  };
  // tap anywhere on screen to fire (when active); exclude drop-bar area and open drawer
  document.getElementById('device').addEventListener('pointerdown', function(e) {
    if (!state.activeMode) return;
    if (window.__infoOpen) return;                       // 遊戲說明視窗開啟時 → 不發球
    const dropbar = document.getElementById('dropbar');
    if (dropbar && dropbar.contains(e.target)) return;   // ignore drop bar
    // ignore taps when drawer is open
    const drawer = document.getElementById('drawer');
    if (drawer && drawer.classList.contains('open')) return;
    if (e.target.closest('#stopBtn,#gear,#paramWin,#drawer,#histPanel,#hrail,#buyBonus,#soundBtn,#volPanel,#lobbyConfirm')) return; // ignore controls（含BUY/靜音/音量面板/回大廳對話框，修正誤發球）
    hideTapHint(); // dismiss hint on first tap
    e.stopPropagation();
    doDrop(false);
  });
  $('#betMinus').onclick = () => stepBet(-1);
  $('#betPlus').onclick = () => stepBet(1);
  $('#buyBonus').onclick = () => doDrop(true);
  document.getElementById('stopBtn').onclick = exitActive;

  document.querySelectorAll('#riskSeg div').forEach(d => d.onclick = () => {
    document.querySelectorAll('#riskSeg div').forEach(x => x.classList.remove('sel'));
    d.classList.add('sel'); state.risk = d.dataset.v; refreshTable();
  });
  document.querySelectorAll('#modeSeg div').forEach(d => d.onclick = () => {
    document.querySelectorAll('#modeSeg div').forEach(x => x.classList.remove('sel'));
    d.classList.add('sel'); state.mode = d.dataset.v;
    const ap = document.getElementById('autoPanel');
    if (ap) ap.style.display = state.mode === 'auto' ? 'flex' : 'none';
    if (state.mode === 'manual') { stopAuto(); $('#fabIcon').textContent = '▶'; }
    else $('#fabIcon').textContent = '▶';
  });
  $('#rowsSel').onchange = e => { state.rows = +e.target.value; refreshTable(); };

  /* drawer — opening STOPS the game; user must press play again after closing */
  function openDrawer() {
    $('#drawer').classList.add('open');
    // fully stop any ongoing session
    if (state.autoOn) stopAuto();
    if (state.activeMode) exitActive();
    state.paused = false;
  }
  function closeDrawer() {
    $('#drawer').classList.remove('open');
    state.paused = false;
    // game stays stopped — user must press play button to restart
  }
  $('#drawerPeek').onclick = () => $('#drawer').classList.contains('open') ? closeDrawer() : openDrawer();
  $('#drawerGrab').onclick = () => closeDrawer();

  /* auto config chips */
  function wireChips(groupId, onSelect) {
    document.querySelectorAll('#'+groupId+' .achip').forEach(c => {
      c.onclick = () => {
        document.querySelectorAll('#'+groupId+' .achip').forEach(x => x.classList.remove('sel'));
        c.classList.add('sel');
        onSelect(c.dataset.v);
      };
    });
  }
  wireChips('autoCountChips', v => { state.autoCount = parseInt(v); });
  wireChips('autoIntChips',   v => { state.autoInterval = parseInt(v); });
  const sjEl = document.getElementById('autoStopJackpot');
  if (sjEl) sjEl.onchange = () => { state.autoStopJackpot = sjEl.checked; };
  const slEl = document.getElementById('autoStopLow');
  if (slEl) slEl.onchange = () => { state.autoStopLow = slEl.checked; };
  const slvEl = document.getElementById('autoStopLowVal');
  if (slvEl) slvEl.oninput = () => { state.autoStopLowVal = parseFloat(slvEl.value)||0; };

  /* ---------- drop-bar unlock (cumulative bet >= 5000) ---------- */
  const DROP_UNLOCK_THRESHOLD = 5000;
  let dropBarUnlocked = state.totalBet >= DROP_UNLOCK_THRESHOLD;

  function updateDropBarLock() {
    // 正式版v1：落球位置流程已整個移除，不再顯示「累積5000解鎖」提示
    if (window.PLINKO_NO_DROP_UNLOCK) return;
    const bar = document.getElementById('dropbar');
    if (!bar) return;
    const isNowUnlocked = state.totalBet >= DROP_UNLOCK_THRESHOLD;
    if (isNowUnlocked && !dropBarUnlocked) {
      dropBarUnlocked = true;
      // brief unlock flash
      showDropUnlockToast();
    }
    const slider = document.getElementById('dropPos');
    const lockIcon = document.getElementById('dropLock');
    if (slider) {
      slider.disabled = !dropBarUnlocked;
      slider.style.opacity = dropBarUnlocked ? '1' : '0.35';
      slider.style.pointerEvents = dropBarUnlocked ? 'auto' : 'none';
    }
    if (lockIcon) {
      lockIcon.style.display = dropBarUnlocked ? 'none' : 'flex';
    }
  }

  function showDropUnlockToast() {
    let t = document.getElementById('dropUnlockMsg');
    if (!t) {
      t = document.createElement('div');
      t.id = 'dropUnlockMsg';
      t.style.cssText = [
        'position:absolute','left:50%','top:50%',
        'transform:translateX(-50%) translateY(-50%)',
        'z-index:50','padding:26px 38px',
        'background:linear-gradient(160deg,rgba(20,10,2,0.97),rgba(10,5,1,0.97))',
        'border:2.5px solid #e8630a',
        'border-radius:26px',
        'box-shadow:0 0 40px rgba(232,99,10,0.65), 0 0 80px rgba(232,99,10,0.25)',
        "color:#f0c890;font-family:'Orbitron',sans-serif",
        'font-size:19px','font-weight:700','letter-spacing:.5px',
        'text-align:center','line-height:1.6',
        'pointer-events:none','opacity:0',
        'transition:opacity .4s','white-space:nowrap',
      ].join(';');
      document.getElementById('device').appendChild(t);
    }
    t.innerHTML = dropBarUnlocked
      ? '🔓 落球位置調整已解鎖！<br><span style="font-size:11px;opacity:.7;font-family:Gaegu,sans-serif">現在可以自由拖動落球BAR</span>'
      : `🔒 累積遊玩超過 <b style="color:#e8630a">${DROP_UNLOCK_THRESHOLD.toLocaleString()}</b><br><span style="font-size:11px;opacity:.7;font-family:Gaegu,sans-serif">可解鎖落球位置調整</span>`;
    // glow highlight on the drop bar
    const bar = document.getElementById('dropbar');
    if (bar) {
      bar.style.transition = 'box-shadow .35s, outline .35s';
      bar.style.outline = '2px solid #e8630a';
      bar.style.boxShadow = '0 0 18px 4px rgba(232,99,10,0.6)';
      bar.style.borderRadius = '30px';
    }
    // fade in
    t.style.opacity = '0';
    void t.offsetWidth;
    t.style.transition = 'opacity .35s';
    t.style.opacity = '1';
    clearTimeout(t._tid);
    // wait 2s then fade out toast + glow
    t._tid = setTimeout(() => {
      t.style.transition = 'opacity .5s';
      t.style.opacity = '0';
      if (bar) {
        bar.style.transition = 'box-shadow .5s, outline .5s';
        bar.style.outline = 'none';
        bar.style.boxShadow = 'none';
      }
    }, 3000);
  }

  function injectDropLock() {
    const bar = document.getElementById('dropbar');
    if (!bar || document.getElementById('dropLock')) return;
    const lk = document.createElement('div');
    lk.id = 'dropLock';
    lk.innerHTML = '🔒';
    lk.style.cssText = [
      'position:absolute','left:50%','top:-30px',
      'transform:translateX(-50%)',
      'cursor:pointer','font-size:20px',
      'display:flex','align-items:center','gap:5px',
      "font-family:'Gaegu',sans-serif",
      'color:rgba(240,200,144,0.55)',
      'user-select:none','white-space:nowrap','font-size:18px',
    ].join(';');
    lk.onclick = () => showDropUnlockToast();
    bar.style.position = 'absolute';
    bar.appendChild(lk);
  }

  /* ---------- drop-position bar ---------- */
  injectDropLock();
  updateDropBarLock();
  $('#dropPos').oninput = function () {
    if (!dropBarUnlocked) return;
    state.dropPos = parseFloat(this.value); engine.dropPos = state.dropPos;
  };
  engine.dropPos = state.dropPos;

  /* history panel */
  $('#hrailMore').onclick = () => { $('#histPanel').classList.add('open'); renderHistPanel(); };
  $('#histClose').onclick = () => $('#histPanel').classList.remove('open');

  /* params window */
  $('#gear').onclick = () => $('#paramWin').classList.toggle('open');
  $('#pwCollapse').onclick = () => $('#paramWin').classList.remove('open');
  $('#pwSee').onclick = () => $('#paramWin').classList.toggle('see');
  $('#resetStats').onclick = () => {
    state.totalBet = state.totalWin = state.n = 0; updateRTP();
  };

  // sliders -> physics params (engine, live)
  function bindSlider(id, key, fmt) {
    const el = document.getElementById(id);
    const out = document.getElementById(id + 'V');
    if (!el) return;
    const apply = () => { params[key] = parseFloat(el.value); if (out) out.textContent = fmt ? fmt(params[key]) : el.value; saveParams(); };
    el.value = params[key] != null ? params[key] : el.value;
    el.oninput = apply; apply();
  }
  // sliders -> game params (recompute weights)
  function bindGame(id, key, fmt) {
    const el = document.getElementById(id);
    const out = document.getElementById(id + 'V');
    if (!el) return;
    const apply = () => { state[key] = parseFloat(el.value); if (out) out.textContent = fmt ? fmt(state[key]) : el.value; refreshTable(); };
    el.oninput = apply;
    if (out) out.textContent = fmt ? fmt(state[key]) : el.value;
  }
  bindSlider('pGravity', 'gravity', v => v.toFixed(2));
  bindSlider('pWeight', 'weight', v => v.toFixed(2));
  bindSlider('pBallRest', 'ballRest', v => v.toFixed(2));
  bindSlider('pBallFric', 'ballFric', v => v.toFixed(2));
  bindSlider('pPegRest', 'pegRest', v => v.toFixed(2));
  bindSlider('pPegFric', 'pegFric', v => v.toFixed(2));
  bindSlider('pGuide', 'guide', v => v.toFixed(2));
  bindSlider('pImpulse', 'splitImpulse', v => v.toFixed(2));
  // layout sliders -> rebuild geometry (no table change)
  function bindLayout(id, key, fmt) {
    const el = document.getElementById(id);
    const out = document.getElementById(id + 'V');
    if (!el) return;
    const apply = () => { params[key] = parseFloat(el.value); if (out) out.textContent = fmt ? fmt(params[key]) : el.value; engine.build(); positionDropBar(); saveParams(); };
    el.value = params[key] != null ? params[key] : el.value;
    el.oninput = apply;
    if (out) out.textContent = fmt ? fmt(params[key]) : el.value;
  }
  bindLayout('pDropY', 'dropY', v => Math.round(v));
  bindLayout('pFirstY', 'firstRowY', v => Math.round(v));
  bindLayout('pLastY', 'lastRowY', v => Math.round(v));
  bindLayout('pScoreY', 'scoreY', v => Math.round(v));
  bindLayout('pGatePeg', 'gatePegSize', v => parseFloat(v).toFixed(2));
  // bar Y -> state
  (function(){
    const el=document.getElementById('pBarY'), out=document.getElementById('pBarYV');
    if(el){
      el.value = state.barY || 640;
      const apply=()=>{ state.barY=parseFloat(el.value); if(out) out.textContent=Math.round(state.barY); positionDropBar(); saveParams(); };
      el.oninput=apply; if(out) out.textContent=Math.round(state.barY);
    }
  })();
  // FAB Y -> state
  (function(){
    const el=document.getElementById('pFabY'), out=document.getElementById('pFabYV');
    if(el){
      el.value = state.fabY || params.fabY || 700;
      const apply=()=>{ state.fabY=parseFloat(el.value); params.fabY=state.fabY; if(out) out.textContent=Math.round(state.fabY); positionFab(); };
      el.oninput=apply; if(out) out.textContent=Math.round(state.fabY);
    }
  })();
  // Stop btn X/Y + Gear X/Y independent params
  (function(){
    function bindPos(id, key, applyFn) {
      const el=document.getElementById(id), out=document.getElementById(id+'V');
      if(!el) return;
      el.value = params[key] != null ? params[key] : parseFloat(el.value);
      const apply=()=>{ params[key]=parseFloat(el.value); if(out) out.textContent=Math.round(params[key]); applyFn(); saveParams(); };
      el.oninput=apply; if(out) out.textContent=Math.round(params[key]||parseFloat(el.value));
    }
    bindPos('pStopX','stopBtnX',positionStopAndGear);
    bindPos('pStopY','stopBtnY',positionStopAndGear);
    bindPos('pGearX','gearX',positionStopAndGear);
    bindPos('pGearY','gearY',positionStopAndGear);
    /* BUY 鈕獨立座標滑桿（正式版v1 的參數面板才有這兩支滑桿，舊版自動略過） */
    bindPos('pBuyX','buyX',positionFab);
    bindPos('pBuyY','buyY',positionFab);
  })();
  // factory reset
  const resetBtn=document.getElementById('factoryReset');
  if(resetBtn) resetBtn.onclick=resetToFactory;
  bindGame('pRtp', 'rtpTarget', v => Math.round(v * 100) + '%');
  bindGame('pEdge', 'edgePref', v => Math.round(v * 100) + '%');
  bindGame('pBonusC', 'bonusCenter', v => Math.round(v * 100) + '%');
  bindGame('pMaxCenter', 'maxCenterProb', v => (v * 100).toFixed(1) + '%');

  /* result popup position + size sliders（得分彈窗：位置 X/Y + 大小倍率） */
  (function(){
    const elX=document.getElementById('pPopupX'), outX=document.getElementById('pPopupXV');
    const elY=document.getElementById('pPopupY'), outY=document.getElementById('pPopupYV');
    const elS=document.getElementById('pPopupScale'), outS=document.getElementById('pPopupScaleV');
    const pop=document.getElementById('resultPopup');
    function place(){
      if(!pop) return;
      // 直接用 params 的座標（來源＝PLINKO_LAYOUT 或存檔），不再被隱藏的開發者滑桿綁架
      if(params.popupX==null) params.popupX=60;
      if(params.popupY==null) params.popupY=170;
      if(params.popupScale==null) params.popupScale=1;
      if (params.popupAlign === 'right') {
        /* 右緣基準：popupX = 彈窗右緣的 X 座標，內容變長時往左延伸 */
        const W = (window.PLINKO_DEVICE && window.PLINKO_DEVICE.W) || 430;
        pop.style.left = 'auto';
        pop.style.right = Math.round(W - params.popupX)+'px';
      } else {
        /* 左緣基準（舊版行為）：內容變長時往右延伸 */
        pop.style.right = 'auto';
        pop.style.left = Math.round(params.popupX)+'px';
      }
      pop.style.top = Math.round(params.popupY)+'px';
      pop.style.zoom = params.popupScale;   /* 用 zoom 縮放整個彈窗（不影響彈出動畫） */
      if(outX) outX.textContent=Math.round(params.popupX);
      if(outY) outY.textContent=Math.round(params.popupY);
      if(outS) outS.textContent=params.popupScale.toFixed(2);
      saveParams();
    }
    // 開發者滑桿（隱藏面板）：拖動時才把值寫回 params，再重新定位
    if(elX){ elX.value = params.popupX!=null?params.popupX:60; elX.oninput=()=>{ params.popupX=parseFloat(elX.value); place(); saveParams(); }; }
    if(elY){ elY.value = params.popupY!=null?params.popupY:170; elY.oninput=()=>{ params.popupY=parseFloat(elY.value); place(); saveParams(); }; }
    if(elS){ elS.value = params.popupScale!=null?params.popupScale:1; elS.oninput=()=>{ params.popupScale=parseFloat(elS.value); place(); saveParams(); }; }
    place();
  })();

  /* scaling */
  function scale() {
    const D = window.PLINKO_DEVICE;
    const s = Math.min(window.innerWidth / D.W, window.innerHeight / D.H);
    $('#device').style.transform = `translate(-50%,-50%) scale(${s})`;
  }
  window.addEventListener('resize', scale);
  scale();
  positionFab();
  positionStopAndGear();
  positionDropBar();
  if (window.PLINKO_THEME) engine.theme = window.PLINKO_THEME;
  window.engine = engine; // expose for external theming
  // V2 hooks (no-ops unless v2-features.js is loaded)
  window.state = state;
  window._uiDoDrop = doDrop;
  window._uiEnterActive = enterActive;
  window._uiSyncTop = syncTop;

  syncTop(); renderHistory(); updateRTP();
})();
