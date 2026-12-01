/* ============================================================
   v1-official.js — BurstGame Plinko 正式版 v1 專屬功能
   ------------------------------------------------------------
   這個檔案只給「Plinko Game 正式版v1.html」使用，
   共用的 engine.js / ui.js / tables.js 都不修改，
   正式版要加的功能全部集中在這裡，方便管理。

   目前進度（一步一步完成，勿跳步）：
   ✅ 步驟1：檔案骨架 + 素材自動載入系統（本檔）
   ⬜ 步驟2：套美術素材（背景、角色、釘子、球…）
   ⬜ 步驟3：新功能（6x星星特效、BUY拔釘Bonus、待機/遊戲中雙狀態）
   ⬜ 步驟4：細部調整
   ============================================================ */

(function () {
  'use strict';

  /* ----------------------------------------------------------
     【素材自動載入系統】
     用法：把去背 PNG 丟進 assets/ 資料夾、檔名照下面的表，
     重新整理網頁就會自動套用；沒放的素材會維持目前 CSS 畫的樣子。
     ---------------------------------------------------------- */
  const ASSET_LIST = {
    bg_main:    'assets/bg_main.png',     // 整張遊戲背景（藤蔓、街景，不含UI）
    char_bg:    'assets/char_bg.png',     // 角色區背景層（閃電雲層街景，無人物，之後可做loop動態）
    char_boy:   'assets/char_boy.png',    // 角色區人物層（去背男孩）
    peg_candle: 'assets/peg_candle.png',  // 蠟燭造型釘子（舊版，備用）
    peg_gem:    'assets/peg_gem.png',     // 紅寶石三角釘（2026-06-12 企劃指定新款，優先使用）
    ball:       'assets/ball.png',        // 球（能量球造型）
    monster:    'assets/monster.png',     // 地底怪物（去背、獨立圖層，蹲在 6x 星星上方守寶）
    peg_tri:    'assets/peg_tri.png',     // 黑曜石三角釘（精緻版A案，2026-06-12 企劃最終定案）
    peg_demon:  'assets/peg_demon.png',   // 惡魔之眼釘（備用）
    peg_eye:    'assets/peg_eye.png',     // 荊棘紅眼珠釘（備用）
    peg_bulb:   'assets/peg_bulb.png',    // 復古聖誕燈泡釘（備用）
    star_frame: 'assets/star_frame.png',  // 中央紅星質感雕紋框（B案，進度填在框內）
    divider:    'assets/divider.png',     // 火焰分隔線（黑底原圖，用加法混色繪製保留光暈）
    vortex:     'assets/vortex.png',      // 念力漩渦發球器（黑底原圖，加法混色＋程式旋轉）
    ledge:      'assets/ledge.png',       // 前景土層（坑口斷層，分隔地面與地底）
    slot_star:  'assets/slot_star.png',   // 中央 6x 大星星格
  };

  // 載入完成的圖片會放在這裡，例如 V1_ASSETS.peg_candle 就是釘子圖
  const V1_ASSETS = {};
  window.V1_ASSETS = V1_ASSETS;

  /* ----------------------------------------------------------
     【載入進度 + 載入畫面】
     每張圖（成功或失敗都算）解析後更新進度條；全部解析完套用素材並淡出載入畫面。
     ---------------------------------------------------------- */
  const TOTAL_ASSETS = Object.keys(ASSET_LIST).length;
  let pending = TOTAL_ASSETS;
  let resolved = 0;
  const loadStartT = performance.now();

  function bumpLoadProgress() {
    resolved++;
    const pct = Math.round(resolved / TOTAL_ASSETS * 100);
    const fill = document.getElementById('ldBarFill');
    const pctEl = document.getElementById('ldPct');
    if (fill) fill.style.width = pct + '%';
    if (pctEl) pctEl.textContent = pct + '%';
  }
  function hideLoadingScreen() {
    const ls = document.getElementById('loadingScreen');
    if (!ls) return;
    const minShow = 1300;   // 最少顯示 1.3 秒（避免快連線一閃而過）
    const wait = Math.max(0, minShow - (performance.now() - loadStartT));
    setTimeout(function () {
      ls.classList.add('done');                                  // 觸發 CSS 淡出
      setTimeout(function () { if (ls.parentNode) ls.parentNode.removeChild(ls); }, 650);
    }, wait);
  }

  // 逐一嘗試載入：載入成功 → 存進 V1_ASSETS；失敗（檔案不存在）→ 略過不報錯
  for (const key of Object.keys(ASSET_LIST)) {
    const img = new Image();
    img.onload = function () {
      V1_ASSETS[key] = img;
      bumpLoadProgress();
      if (--pending === 0) { onAssetsReady(); hideLoadingScreen(); }
    };
    img.onerror = function () {
      // 檔案還沒放進 assets/，先用 CSS/Canvas 畫的版本
      bumpLoadProgress();
      if (--pending === 0) { onAssetsReady(); hideLoadingScreen(); }
    };
    img.src = ASSET_LIST[key];
  }

  /* ----------------------------------------------------------
     【素材就緒後的套用】（步驟2）
     每樣素材獨立判斷：有檔就套、沒檔就維持程式畫的線框風格。
     ---------------------------------------------------------- */
  function onAssetsReady() {
    const loaded = Object.keys(V1_ASSETS);
    console.log('[正式版v1] 素材檢查完成，已載入 ' + loaded.length + ' 個：', loaded.join(', ') || '（目前 assets/ 是空的，畫面維持線框風格）');

    const E = window.engine;
    if (!E) return;

    // 1. 整張背景：掛在 #device 的 CSS 背景上，並叫引擎不要再填黑底（讓背景透出來）
    if (V1_ASSETS.bg_main) {
      const dev = document.getElementById('device');
      dev.style.backgroundImage = "url('assets/bg_main.png')";
      dev.style.backgroundSize = 'cover';
      dev.style.backgroundPosition = 'center';
      E.theme.transparentBg = true;
      // 細修：不畫遊玩區的底板和橘框，讓藤蔓背景完整透出（企劃 2026-06-11 指定）
      E.theme.noBoardPanel = true;
      // 細修：不畫發球提示底框（企劃反映在背景上看起來黑黑的很突兀）
      E.theme.noDropZoneRect = true;
      // 念力漩渦發球器啟用：關掉原本的發球圈（漩渦在 drawVortex 畫）
      E.theme.noDropRing = true;
      // 移除落球虛線引導（落球位置調整流程已整個拿掉，2026-06-12 企劃指定）
      E.theme.noDropGuide = true;
      // 細修：移除得分區的橘紅氛圍光（企劃指定）
      E.theme.noCenterGlow = true;
      // 細修：場景壓暗層（企劃反映背景太亮、前景跳不出來）
      const dim = document.getElementById('sceneDim');
      if (dim) dim.style.display = 'block';
    }

    // 1.5 地底循環影片：A=待機loop（怪物蓄力微動/紅光脈動/碎落石），B=6x命中爆發（怪物紅光爆發似衝出後回原地）。
    //     怪物已合進影片→隱藏靜態 monsterImg。PLINKO_BG_VIDEO 設 false 可關閉（退回靜態 bg_main + monster 圖）。
    (function setupBgVideo() {
      const bv  = document.getElementById('bgVideo');
      const bvB = document.getElementById('bgVideoB');
      const aSrc = (window.PLINKO_BG_VIDEO   !== undefined) ? window.PLINKO_BG_VIDEO   : 'assets/video/underground.mp4';
      const bSrc = (window.PLINKO_BG_VIDEO_B !== undefined) ? window.PLINKO_BG_VIDEO_B : 'assets/video/underground_burst.mp4';
      if (!bv || !aSrc) return;
      bv.src = aSrc; bv.loop = true; bv.muted = true;
      bv.style.display = 'block'; bv.style.opacity = '1';
      bv.play().catch(() => {});
      window.V1_bgVid = bv;
      // 影片成功載入才隱藏靜態怪物（怪物已在影片裡）；若影片載入失敗就維持靜態怪物圖當後備
      bv.addEventListener('loadeddata', () => {
        window.__bgVideoActive = true;
        const mon = document.getElementById('monsterImg');
        if (mon) mon.style.display = 'none';
      });
      bv.addEventListener('error', () => {
        bv.style.display = 'none';
        if (bvB) bvB.style.display = 'none';
      });
      let useB = !!(bvB && bSrc);
      if (useB) {
        bvB.loop = false; bvB.muted = true;        // 影片靜音（怒吼用 mp3 配音）
        bvB.src = bSrc;
        bvB.style.display = 'block'; bvB.style.opacity = '0';  // 預設透明墊在 A 之上（DOM 在後→不透明時自動蓋過 A）
        window.V1_bgVidB = bvB;
      }
      let busy = false;
      // 播放一次「怪物爆發」：切到 B → 2 倍速播放 + 開聲 → 播完淡出回 A
      function burst() {
        if (!useB || busy) return;
        busy = true;
        bvB.playbackRate = 2;                          // 2 倍速播放（怒吼更乾脆有衝擊）
        bvB.muted = true;                              // 影片靜音，怒吼改用 mp3 配音（V1_playBurstSound，已配 2 倍速）
        if (window.V1_playBurstSound) window.V1_playBurstSound();   // 同步播怪物怒吼 mp3
        bvB.style.opacity = '1';
        try { bvB.currentTime = 0; } catch (e) {}
        const done = () => {
          bvB.removeEventListener('ended', done);
          bvB.style.opacity = '0';                     // 退回透明→露出底下 A
          busy = false;
        };
        bvB.addEventListener('ended', done);
        bvB.play().catch(() => done());                // 播不動就直接收掉
        setTimeout(done, 6000);                        // 保險：2倍速約2秒就播完，6秒一定收
      }
      window.V1_monsterBurst = burst;                  // 對外：6x 命中時（有機率）呼叫一次
      // 6x 命中觸發「不甘心的怒吼」的機率（0~1，預設 0.5＝五成）。想更稀有就調小、每次都吼就設 1。
      if (window.V1_MONSTER_ROAR_CHANCE == null) window.V1_MONSTER_ROAR_CHANCE = 0.5;
    })();

    // 2. 角色區：優化版改用「循環動畫影片」取代 charBg+charImg 雙層圖。
    //    用兩支影片：A=charVideo（無閃電，平常 loop）、B=charVideoB（有閃電＋自帶雷聲，隨機插播）。
    //    兩支首尾都是同一張乾淨底圖→在交界處切換完全無縫。
    //    PLINKO_CHAR_VIDEO 設 false ＝退回雙層靜態圖。
    const charVid  = document.getElementById('charVideo');
    const charVidB = document.getElementById('charVideoB');
    const charVidSrc  = (window.PLINKO_CHAR_VIDEO   !== undefined) ? window.PLINKO_CHAR_VIDEO   : 'assets/video/char_anim.mp4';
    const charVidBSrc = (window.PLINKO_CHAR_VIDEO_B !== undefined) ? window.PLINKO_CHAR_VIDEO_B : 'assets/video/char_anim_lightning.mp4';
    if (charVid && charVidSrc) {
      const bgImg = document.getElementById('charBg'), img = document.getElementById('charImg');
      if (bgImg) bgImg.style.display = 'none';
      if (img) img.style.display = 'none';

      // ---- A/B 兩支影片的交替播放控制 ----
      const A = charVid, B = charVidB;
      A.loop = false; A.muted = true; A.volume = 0.3;  // 先靜音（autoplay 需要），解鎖後開到 30%
      A.src = charVidSrc;
      A.style.display = 'block'; A.style.opacity = '1'; A.style.zIndex = '1';
      let useB = !!(B && charVidBSrc);           // 有 B 影片才啟用閃電插播
      if (useB) {
        B.loop = false; B.muted = true;            // 影片靜音（雷聲用 mp3 配音）
        B.src = charVidBSrc;
        B.style.display = 'block'; B.style.opacity = '0'; B.style.zIndex = '0';
      }
      // ★ iOS 修正：角色影片「一律靜音」。原因＝iOS 只要有 video 在播聲音，就會搶走音訊 session、
      //   把整個 Web Audio（含 BGM）打斷，導致 BGM 一直被關。雷聲改用 Web Audio 合成（sfxThunder）。
      function applyCharAudio() {
        A.muted = true;
        if (useB) B.muted = true;
      }
      window.V1_applyCharAudio = applyCharAudio;   // 供 unlockAudio / 靜音切換呼叫
      // 把某支設為「上層顯示中」、另一支退到下層透明
      function show(top, bottom) {
        top.style.opacity = '1'; top.style.zIndex = '1';
        if (bottom) { bottom.style.opacity = '0'; bottom.style.zIndex = '0'; }
      }
      let aCount = 0;                            // 已連續播幾次 A
      let aTarget = 3 + Math.floor(Math.random() * 2);  // 這輪播 3~4 次 A 後插一次 B
      // 播 A（無閃電）：播完→若達標就插 B，否則再播一次 A
      function playA() {
        show(A, B);
        applyCharAudio();
        try { A.currentTime = 0; } catch (e) {}
        A.play().catch(() => {});
      }
      // 播 B（有閃電）：只播一次，播完回到 A。影片靜音，雷聲改用 mp3 配音（V1_playCharBSound）。
      function playB() {
        if (!useB) { playA(); return; }
        show(B, A);
        A.muted = true; B.muted = true;              // 影片全靜音（聲音交給 mp3 配音，iOS 才不會切 BGM）
        try { B.currentTime = 0; } catch (e) {}
        B.play().catch(() => { playA(); });          // 萬一 B 播不動就退回 A，不卡住
        if (window.V1_playCharBSound) window.V1_playCharBSound();   // 同步播閃電雷聲 mp3
      }
      A.addEventListener('ended', () => {
        aCount++;
        if (useB && aCount >= aTarget) {
          aCount = 0;
          aTarget = 3 + Math.floor(Math.random() * 2);  // 下一輪重新隨機 3~4 次
          playB();
        } else {
          playA();
        }
      });
      if (useB) B.addEventListener('ended', () => { playA(); });  // 閃電播完回到平常 loop

      window.V1_charVid = A;                      // 供首次互動補播
      window.V1_charVidB = B;
      // 對外：手動觸發一次閃電版（之後 6x 命中可呼叫；當下這輪 A 播完才會接 B）
      window.V1_lightningStrike = () => { if (useB) { aCount = aTarget; } };
      playA();                                    // 開始：先播無閃電 loop
    } else {
      // 後備：雙層靜態圖
      if (V1_ASSETS.char_bg) {
        const bgImg = document.getElementById('charBg');
        if (bgImg) { bgImg.src = 'assets/char_bg.png'; bgImg.style.display = 'block'; }
      }
      if (V1_ASSETS.char_boy) {
        const img = document.getElementById('charImg');
        if (img) { img.src = 'assets/char_boy.png'; img.style.display = 'block'; }
      }
    }
    {
      const slot = document.getElementById('charSlot');
      const area = document.getElementById('charArea');
      if (slot) slot.style.display = 'none';
      if (area) area.style.height = '250px';   // 角色區高度：街景接到土層線（太高會把土層蓋掉）
    }

    // 2.5 怪物圖層：放在地底背景上、釘陣畫布後（之後 6x 命中時做受擊演出）
    //     ★若已啟用「地底循環影片」（怪物已合進影片）→ 不顯示靜態怪物圖，只保留坑底紅光
    if (V1_ASSETS.monster) {
      const m = document.getElementById('monsterImg');
      if (m) {
        m.src = 'assets/monster.png';
        m.style.display = window.__bgVideoActive ? 'none' : 'block';
      }
      // 接地紅光跟著怪物一起顯示
      const g = document.getElementById('monsterGlow');
      if (g) g.style.display = 'block';
    }

    // 2.6 前景土層：坑口斷層，視覺上分隔「地面小鎮」與「地底釘陣」
    if (V1_ASSETS.ledge) {
      const l = document.getElementById('ledgeImg');
      if (l) { l.src = 'assets/ledge.png'; l.style.display = 'block'; }
    }

    // 3. 釘子 + 4. 能量球：交給引擎用圖片繪製（物理判定不變，只換外觀）
    //    釘子優先序（2026-06-12 企劃定案：回歸最早的蠟燭燈籠）
    //    備用素材都在 assets/：peg_tri（黑曜三角）、peg_demon（惡魔之眼）、
    //    peg_eye（荊棘眼珠）、peg_bulb（聖誕燈泡）、peg_gem（紅寶石三角）
    E.theme.pegImageScale = 6.56;   // 燈籠大小（2026-06-12 企劃調整：5.25 再放大25% → 6.56）
    if (V1_ASSETS.peg_candle)      E.theme.pegImage = V1_ASSETS.peg_candle;
    else if (V1_ASSETS.peg_tri)    E.theme.pegImage = V1_ASSETS.peg_tri;
    else if (V1_ASSETS.peg_demon)  E.theme.pegImage = V1_ASSETS.peg_demon;
    else if (V1_ASSETS.peg_eye)    E.theme.pegImage = V1_ASSETS.peg_eye;
    else if (V1_ASSETS.peg_bulb)   E.theme.pegImage = V1_ASSETS.peg_bulb;
    else if (V1_ASSETS.peg_gem)    E.theme.pegImage = V1_ASSETS.peg_gem;
    if (V1_ASSETS.ball)       E.theme.ballImage = V1_ASSETS.ball;

    console.log('[正式版v1] 素材已套用到畫面');

    /* ----- 新版得分區（2026-06-12 企劃指定重做）-----
       關掉引擎原本的得分區，改用下面的自訂繪製：
       星星素材 + 發光間隔線 + 依格寬自適應的倍率數字（11/13排窄格也清晰） */
    E.theme.noScoreRow = true;
    E.onAfterRender = drawOfficialScoreRow;
  }

  /* ==========================================================
     【集星系統｜步驟B：累積記錄 + 由下而上填滿 + 24小時保存】
     規格（2026-06-12 企劃確認）：
     - 球掉進哪一格，該格星星進度 +1
     - 一般格滿 100 顆、中央大獎格滿 50 顆（下面參數可手動改）
     - 進度存在玩家裝置（localStorage），從當日首次落球起算保留 24 小時，到期歸零
     - 填滿後的觸發演出（閃爍→飛星→倍率加倍）是步驟C，本步先做累積與填滿視覺
     ========================================================== */

  // ★ 集星參數（可手動修改；也可在瀏覽器控制台改 window.V1_STAR_CONFIG 即時測試）
  const STAR_CONFIG = {
    goalNormal: 100,   // 一般格：累積幾顆球填滿
    goalCenter: 100,   // 中央大獎格：累積幾顆球填滿（2026-06-12 企劃改為100）
    keepHours:  24,    // 進度保留時數（從當日第一顆落球起算）
  };
  window.V1_STAR_CONFIG = STAR_CONFIG;

  // 集星進度（prog[格數] = 各格累積數陣列；不同排數各自獨立記錄）
  const starState = { dayStart: 0, prog: {} };

  function loadStars() {
    try {
      const s = JSON.parse(localStorage.getItem('plinkoStarsV1') || 'null');
      if (s) { starState.dayStart = s.dayStart || 0; starState.prog = s.prog || {}; }
    } catch (e) {}
    // 超過保留時數 → 全部歸零，等下一顆球重新起算
    if (starState.dayStart && Date.now() - starState.dayStart > STAR_CONFIG.keepHours * 3600 * 1000) {
      starState.dayStart = 0; starState.prog = {}; saveStars();
      console.log('[正式版v1] 集星進度已過期（超過' + STAR_CONFIG.keepHours + '小時），歸零重計');
    }
  }
  function saveStars() {
    try { localStorage.setItem('plinkoStarsV1', JSON.stringify(starState)); } catch (e) {}
  }
  // 取得目前格數的進度陣列（沒有就建一個全 0 的）
  function slotProg(bins) {
    if (!starState.prog[bins]) starState.prog[bins] = new Array(bins).fill(0);
    return starState.prog[bins];
  }
  // 該格的填滿目標（中央大獎格用 goalCenter）
  function starGoal(E, j) {
    return j === E.jackpotBin ? STAR_CONFIG.goalCenter : STAR_CONFIG.goalNormal;
  }
  // 球落格時記錄一筆
  function recordStarHit(bin) {
    const E = window.engine; if (!E) return;
    if (!starState.dayStart) starState.dayStart = Date.now();   // 當日首球：開始計時
    const arr = slotProg(E.bins);
    const j = (E.jackpotBin2 >= 0 && bin === E.jackpotBin2) ? E.jackpotBin : bin;  // 合併大獎格歸到同一格
    if (arr[j] < starGoal(E, j)) arr[j]++;
    saveStars();
  }
  loadStars();

  // 掛上落球事件：包住原本的 onLand（派彩照常），加一筆集星記錄
  (function () {
    const E = window.engine; if (!E) return;
    const orig = E.onLand;
    E.onLand = function (info) {
      if (orig) orig(info);
      try { recordStarHit(info.bin); } catch (e) {}
    };
  })();

  /* ==========================================================
     【集星觸發系統｜步驟C：演出 + 倍率加倍 + 10球倒數 + 排隊】
     流程（2026-06-12 企劃確認）：
     星星填滿 → 排入佇列（不可同時觸發，先滿先演）
     → 閃爍提示 → 星星飛向倍率數字 → 倍率變色加倍（一般×2、中央×5）
     → 維持 10 次發球（發出的球變成專屬外觀）→ 恢復原倍率 → 換下一個排隊者
     ========================================================== */

  // ★ 觸發參數（可手動修改；也可在控制台改 window.V1_BOOST_CONFIG）
  const BOOST_CONFIG = {
    multNormal: 2,     // 一般格觸發：倍率 ×2
    multCenter: 10,    // 中央大獎格觸發：倍率 ×10（6x→60x，2026-06-12 企劃改）
    balls:      10,    // 一般格加倍維持幾次發球
    ballsCenter: 5,    // 中央加倍只有 5 次發球（倍率高所以球少）
    blinkMs:    1400,  // 閃爍提示時間（毫秒）
    flyMs:      700,   // 飛星時間（毫秒）
  };
  window.V1_BOOST_CONFIG = BOOST_CONFIG;

  // 觸發狀態：queue=排隊中、anim=演出中、active=加倍進行中
  const boost = { queue: [], anim: null, active: null };
  window.V1_BOOST = boost;   // 方便除錯查看

  // 星星填滿 → 排入佇列（同一格不重複排）
  function enqueueBoost(j) {
    const E = window.engine;
    if (boost.queue.some(q => q.j === j && q.bins === E.bins)) return;
    if (boost.active && boost.active.j === j && boost.active.bins === E.bins) return;
    if (boost.anim && boost.anim.j === j && boost.anim.bins === E.bins) return;
    boost.queue.push({ bins: E.bins, j });
    tryStartNext();
  }
  // 沒有演出/加倍進行中時，啟動佇列的下一個
  function tryStartNext() {
    if (boost.active || boost.anim || !boost.queue.length) return;
    const E = window.engine;
    // 排數已切換的舊項目直接略過
    while (boost.queue.length && boost.queue[0].bins !== E.bins) boost.queue.shift();
    if (!boost.queue.length) return;
    const item = boost.queue[0];
    boost.anim = { bins: item.bins, j: item.j, isCenter: item.j === E.jackpotBin, phase: 'blink', t0: performance.now() };
  }
  // 飛星命中數字 → 套用加倍
  function applyBoostNow(a) {
    const E = window.engine;
    const mult = a.isCenter ? BOOST_CONFIG.multCenter : BOOST_CONFIG.multNormal;
    E.mults[a.j] = +(E.mults[a.j] * mult).toFixed(2);
    if (a.isCenter && E.jackpotBin2 >= 0) E.mults[E.jackpotBin2] = E.mults[a.j];
    if (window.state) window.state.mults = E.mults.slice();   // 同步給 UI
    const nBalls = a.isCenter ? BOOST_CONFIG.ballsCenter : BOOST_CONFIG.balls;  // 中央球數較少
    boost.active = { bins: a.bins, j: a.j, isCenter: a.isCenter, ballsLeft: nBalls, mult, ending: false };
    boost.queue.shift();
    console.log('[正式版v1] 加倍觸發：第' + (a.j + 1) + '格 ×' + mult + '，維持' + nBalls + '球');
  }
  // 10球發完且最後一顆加倍球落地 → 恢復原倍率
  function endBoost() {
    const E = window.engine;
    const a = boost.active; if (!a) return;
    if (a.bins === E.bins) {
      E.mults[a.j] = +(E.mults[a.j] / a.mult).toFixed(2);
      if (a.isCenter && E.jackpotBin2 >= 0) E.mults[E.jackpotBin2] = E.mults[a.j];
      if (window.state) window.state.mults = E.mults.slice();
    }
    boost.active = null;
    console.log('[正式版v1] 加倍結束，倍率恢復');
    tryStartNext();
  }
  // 每幀檢查：排數切換取消加倍／10球發完且場上加倍球清空 → 結束
  function boostFrameCheck() {
    const E = window.engine;
    if (boost.active && boost.active.bins !== E.bins) { boost.active = null; tryStartNext(); return; }
    if (boost.anim && boost.anim.bins !== E.bins) { boost.anim = null; tryStartNext(); return; }
    if (boost.active && boost.active.ballsLeft <= 0) {
      const flying = E.balls.some(b => b.boostStyle);
      if (!flying) endBoost();
    }
  }

  // 集星填滿時排入佇列：包住步驟B的記錄函式
  const _origRecord = recordStarHit;
  recordStarHit = function (bin) {
    _origRecord(bin);
    const E = window.engine;
    const j = (E.jackpotBin2 >= 0 && bin === E.jackpotBin2) ? E.jackpotBin : bin;
    if ((slotProg(E.bins)[j] || 0) >= starGoal(E, j)) enqueueBoost(j);
  };

  // 發球計數 + 加倍球標記：包住發球函式（手動/自動/多球都會經過這裡）
  (function () {
    const orig = window._uiDoDrop;
    if (!orig) return;
    window._uiDoDrop = function (bonus, group) {
      // BUY 演出期間（提示+觸手）完全禁止發球——
      // 修正：避免演出中發出的球「落地時剛好吃到 ×10 新倍率」的漏洞
      if (buyFx.pendingStart || buyFx.tentacles.length) {
        showBlockMsg('Bonus 演出中…');   // 中央黃字短提示（連按重觸發、約0.7秒消失）
        return false;
      }
      // ★修正（2026-06-16）：Bonus／集星加倍的「球數」用完後，要等場上球落地、倍率恢復才算結束；
      //   這段空檔若連點會多發球、且全部吃到加大倍率 → 派彩灌水。所以球數用完就禁止再發球。
      if (buyFx.active && buyFx.active.ballsLeft <= 0) {
        showBlockMsg('Bonus 球已用完');   // 中央黃字短提示
        return false;
      }
      if (boost.active && boost.active.ballsLeft <= 0) {
        showBlockMsg('加倍球已發完');   // 中央黃字短提示
        return false;   // 加倍球已發完，等落地恢復倍率前不可再發
      }
      // 發球位置＝漩渦目前的漂移位置（讓每顆球的起點都不同）
      const E2 = window.engine;
      const W2 = (window.PLINKO_DEVICE && window.PLINKO_DEVICE.W) || 540;
      const savedPos = E2.dropPos;
      const offFrac = vortexDriftPx() / (W2 - 2 * E2.MARGIN);
      E2.dropPos = Math.max(0, Math.min(1, savedPos + offFrac));
      const ok = orig(bonus, group);
      E2.dropPos = savedPos;     // 還原玩家設定的位置
      if (ok) { vortexPulse = 1; sfxDrop(); }   // 發球瞬間：漩渦爆亮放大 + 能量咻聲
      // BUY Bonus 的球數倒數＋金色球標記（2026-06-12 企劃指定：Bonus 球是金色的）
      if (ok && buyFx.active && buyFx.active.ballsLeft > 0) {
        const E3 = window.engine;
        const bb2 = E3.balls[E3.balls.length - 1];
        if (bb2) { bb2.boostStyle = 'gold'; bb2.meta = Object.assign(bb2.meta || {}, { bonusBall: true }); }  // 標記：這是 Bonus 球（派彩才吃 ×10）
        buyFx.active.ballsLeft--;
        if (buyFx.active.ballsLeft <= 0) buyFx.active.ending = true;
        setBuyLabel();
      }
      if (ok && boost.active && boost.active.ballsLeft > 0) {
        const E = window.engine;
        const b = E.balls[E.balls.length - 1];
        if (b) { b.boostStyle = boost.active.isCenter ? 'center' : 'gold'; b.meta = Object.assign(b.meta || {}, { boostBall: { j: boost.active.j, mult: boost.active.mult } }); }  // 標記：這是加倍球（派彩才吃加大倍率）
        boost.active.ballsLeft--;
        if (boost.active.ballsLeft <= 0) boost.active.ending = true;     // 發完10顆，等球落地後恢復
      }
      return ok;
    };
  })();

  // 換倍率表（排數/風險切換）時：若加倍仍有效就重新套上，避免被新表洗掉
  (function () {
    const E = window.engine; if (!E) return;
    const origSet = E.setMults.bind(E);
    E.setMults = function (m) {
      origSet(m);
      const a = boost.active;
      if (a && a.bins === E.bins) {
        E.mults[a.j] = +(E.mults[a.j] * a.mult).toFixed(2);
        if (a.isCenter && E.jackpotBin2 >= 0) E.mults[E.jackpotBin2] = E.mults[a.j];
      }
      // BUY Bonus 進行中：新表也要重新乘上 ×10
      if (buyFx.active && buyFx.active.bins === E.bins) applyBuyMults(true);
    };
  })();

  /* ----------------------------------------------------------
     【粒子特效系統】（2026-06-12 企劃要求）
     用途：集星中的星星微噴粒子、加倍球撞釘噴色、落格爆發提示
     用加法混色繪製，數量有上限避免影響效能
     ---------------------------------------------------------- */
  const FX = { parts: [] };
  // 噴粒子：x,y=位置，colRGB='255,200,40' 格式，n=數量
  // opt.up=true 往上噴（集星用）；opt.speed=速度；opt.size=大小
  function spawnParts(x, y, colRGB, n, opt) {
    opt = opt || {};
    for (let i = 0; i < n; i++) {
      const ang = opt.up ? (-Math.PI / 2 + (Math.random() - 0.5) * 1.1)
                         : Math.random() * Math.PI * 2;
      const sp = (opt.speed || 1) * (0.4 + Math.random() * 1.2);
      FX.parts.push({
        x: x, y: y,
        vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp,
        life: 1, col: colRGB,
        size: (opt.size || 2) * (0.6 + Math.random() * 0.8),
      });
    }
    if (FX.parts.length > 150) FX.parts.splice(0, FX.parts.length - 150);  // 上限保護
  }
  function updateDrawParts(ctx) {
    if (!FX.parts.length) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = FX.parts.length - 1; i >= 0; i--) {
      const p = FX.parts[i];
      p.x += p.vx; p.y += p.vy; p.vy += 0.02; p.life -= 0.025;
      if (p.life <= 0) { FX.parts.splice(i, 1); continue; }
      ctx.fillStyle = `rgba(${p.col},${p.life * 0.9})`;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.size * p.life, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }
  // 各格的顏色規則（2026-06-12 企劃定案）：倍率 1x 以下＝黃色、1x 以上＝青色
  // （用倍率判斷，自動適用 7/11/13 排）
  function isYellowSlot(E, j) {
    return (E.mults[j] || 0) < 1;
  }
  // 各格的粒子顏色（跟星星同色系）
  function slotColRGB(E, j) {
    if (j === E.jackpotBin) return '255,90,40';
    return isYellowSlot(E, j) ? '255,216,74' : '53,216,255';
  }

  /* ---- 落石系統（6x 命中震動時，坑頂搖落碎石的情境演出）---- */
  const ROCKS = [];
  window.V1_ROCKS = ROCKS;   // 除錯用
  function spawnRocks(n) {
    const E = window.engine;
    const topY = 252;   // 坑口土層下緣（落石的出生高度）
    for (let i = 0; i < n; i++) {
      // 每顆石頭有自己的不規則形狀（5個頂點）
      const verts = [];
      const sz = 3.2 + Math.random() * 4.6;   // 細修：加大（太小在暗背景上看不見）
      for (let v = 0; v < 5; v++) {
        const ang = (v / 5) * Math.PI * 2;
        const rr = sz * (0.7 + Math.random() * 0.6);
        verts.push([Math.cos(ang) * rr, Math.sin(ang) * rr]);
      }
      ROCKS.push({
        x: 50 + Math.random() * 440,
        y: topY + Math.random() * 26,
        vx: (Math.random() - 0.5) * 0.5,
        vy: 0.4 + Math.random() * 1.3,
        rot: Math.random() * Math.PI * 2,
        vr: (Math.random() - 0.5) * 0.12,   // 旋轉速度
        verts: verts,
        delay: Math.random() * 380,          // 錯開掉落時間
        born: performance.now(),
      });
    }
    if (ROCKS.length > 40) ROCKS.splice(0, ROCKS.length - 40);
    // 坑口揚起一點塵土
    for (let i = 0; i < 6; i++) {
      spawnParts(80 + Math.random() * 380, topY + 4, '150,110,80', 1, { up: false, speed: 0.5, size: 1.6 });
    }
  }
  function updateDrawRocks(_mainCtx) {
    // 2026-06-12 企劃指定：落石畫在「角色與土層後面」的專屬圖層（#rockCanvas），
    // 看起來是從坑口後方深處掉落，有縱深感
    const rc = document.getElementById('rockCanvas');
    if (!rc) return;
    const ctx = rc.getContext('2d');
    ctx.clearRect(0, 0, rc.width, rc.height);
    if (!ROCKS.length) return;
    const now = performance.now();
    ctx.save();
    for (let i = ROCKS.length - 1; i >= 0; i--) {
      const r = ROCKS[i];
      if (now - r.born < r.delay) continue;          // 還沒輪到它掉
      r.x += r.vx; r.y += r.vy; r.vy += 0.07;        // 重力加速
      r.rot += r.vr;
      if (r.y > 930) { ROCKS.splice(i, 1); continue; }
      ctx.translate(r.x, r.y);
      ctx.rotate(r.rot);
      // 石頭本體（暗棕）+ 受紅光的微亮邊
      ctx.beginPath();
      r.verts.forEach((v, k) => k === 0 ? ctx.moveTo(v[0], v[1]) : ctx.lineTo(v[0], v[1]));
      ctx.closePath();
      ctx.fillStyle = 'rgb(68,42,32)';                // 提亮石頭本體
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,120,55,0.5)';       // 紅光描邊更明顯
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      // 偶爾拖一點塵粒
      if (Math.random() < 0.05) spawnParts(r.x, r.y, '140,100,70', 1, { speed: 0.3, size: 1 });
    }
    ctx.restore();
  }

  // 加倍球撞釘 → 噴該球顏色的粒子（一般球不噴，保持乾淨）
  (function () {
    const E = window.engine; if (!E) return;
    E.onPegHit = function (peg, ball) {
      sfxPeg();   // 所有球碰釘都發出清脆「叮」（函式宣告已被提升，可在此使用）
      if (!ball.boostStyle) return;
      const col = ball.boostStyle === 'center' ? '255,80,200' : '255,200,40';
      spawnParts(peg.x, peg.y, col, 5, { speed: 1.5, size: 2 });
    };
  })();

  // 落格爆發提示（強化版）：一般格=星色粒子，中央=金紅雙色大爆發（明顯區分）
  (function () {
    const E = window.engine; if (!E) return;
    const orig = E.onLand;
    E.onLand = function (info) {
      // ★派彩正確性修正（2026-06-16）：加倍是「把格子倍率值乘大」，但只有「加倍球/Bonus球」才該吃到。
      //   若有非加倍球（例如加倍生效前就發出、還在空中的球）落進加倍格，要用「原本倍率」派彩，不能跟著加大。
      //   依球身上的標記(info.meta)判斷，並在派彩(orig)之前先修正 info.mult。
      try {
        const jb = (E.jackpotBin2 >= 0 && info.bin === E.jackpotBin2) ? E.jackpotBin : info.bin;
        if (boost.active && jb === boost.active.j && boost.active.mult) {
          const isBoostBall = info.meta && info.meta.boostBall && info.meta.boostBall.j === boost.active.j;
          if (!isBoostBall) info.mult = +(info.mult / boost.active.mult).toFixed(2);   // 非加倍球→去掉加倍
        }
        if (buyFx.active && BUY_CONFIG.mult) {
          const isBonusBall = info.meta && info.meta.bonusBall;
          if (!isBonusBall) info.mult = +(info.mult / BUY_CONFIG.mult).toFixed(2);     // 非Bonus球→去掉×10
        }
      } catch (e) {}
      if (orig) orig(info);
      try {
        const j = (E.jackpotBin2 >= 0 && info.bin === E.jackpotBin2) ? E.jackpotBin : info.bin;
        const cx = j === E.jackpotBin ? E.jackpotCX : E.binLeftX[j] + E.binWidths[j] / 2;
        // 落格粒子（2026-06-12 細修：改小、不搶戲；中央仍是金紅雙色與一般格區分）
        if (j === E.jackpotBin) {
          spawnParts(cx, E.gatesY + 2, '255,200,60', 10, { speed: 1.8, size: 2 });
          spawnParts(cx, E.gatesY + 2, '255,70,30', 6, { speed: 1.3, size: 1.6 });
          spawnRocks(12);   // 6x 命中：震動搖落坑頂碎石（情境演出）
          // 6x 命中：有「機率」觸發地底怪物「不甘心的怒吼」爆發演出（影片 B）。
          // 機率＝window.V1_MONSTER_ROAR_CHANCE（0~1，預設 0.5＝五成），調這個值即可改觸發頻率。
          const roarChance = (window.V1_MONSTER_ROAR_CHANCE != null) ? window.V1_MONSTER_ROAR_CHANCE : 0.5;
          if (window.V1_monsterBurst && Math.random() < roarChance) window.V1_monsterBurst();
        } else {
          spawnParts(cx, E.gatesY + 4, slotColRGB(E, j), 6, { speed: 1.4, size: 1.6 });
          // 低倍格（ui.js 的中獎音只在 mult>=1.4 才響）→ 這裡補柔和落地音（函式宣告已提升）
          if ((info.mult || 0) < 1.4) sfxLand();
        }
      } catch (e) {}
    };
  })();

  /* ----------------------------------------------------------
     【念力漩渦發球器】（2026-06-12 企劃選定 A 方案）
     設定：上方男孩用念力凝聚能量，球從漩渦中心生成落下。
     - 跟著「落球位置」滑桿移動（位置直接讀 engine.dropPos）
     - 平時緩慢旋轉 + 微吸入粒子；發球瞬間爆亮放大
     ---------------------------------------------------------- */
  let vortexPulse = 0;   // 發球瞬間的爆亮（1 → 0 衰減）
  let vortexImg = null;  // 處理過的漩渦圖（黑底→透明）

  // 漩渦的左右隨機漂移（兩組不同週期的正弦疊加＝平滑的偽隨機游移，約 ±24px）
  // 球發出時也用同一個位置 → 每顆球的落點起點都不一樣
  function vortexDriftPx() {
    const t = performance.now();
    return Math.sin(t * 0.00058) * 14 + Math.sin(t * 0.00103 + 1.7) * 10;
  }
  // 下一顆球的顏色（給漩渦光暈配色用）：一般=藍、金加倍/BUY Bonus=金、中央加倍=魔紅
  function nextBallColRGB() {
    if (buyFx.active && buyFx.active.ballsLeft > 0) return '255,200,40';   // BUY Bonus 金球
    if (boost.active && boost.active.ballsLeft > 0) {
      return boost.active.isCenter ? '255,80,200' : '255,200,40';
    }
    return '90,160,255';
  }
  // 把「亮度」轉成「透明度」：黑色完全透明、越亮越實
  //（發球區的畫布是透明的，黑底圖直接畫會變黑塊，必須先處理）
  function lumaToAlpha(img) {
    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    const x = c.getContext('2d');
    x.drawImage(img, 0, 0);
    const d = x.getImageData(0, 0, c.width, c.height);
    for (let i = 0; i < d.data.length; i += 4) {
      d.data[i + 3] = Math.max(d.data[i], d.data[i + 1], d.data[i + 2]);  // alpha = 最亮通道
    }
    x.putImageData(d, 0, 0);
    return c;
  }
  function drawVortex(ctx, E) {
    if (!vortexImg && V1_ASSETS.vortex) vortexImg = lumaToAlpha(V1_ASSETS.vortex);
    const img = vortexImg;
    const W = (window.PLINKO_DEVICE && window.PLINKO_DEVICE.W) || 540;
    const cx = E.MARGIN + (W - 2 * E.MARGIN) * E.dropPos + vortexDriftPx();  // 跟著落球位置 + 隨機漂移
    const cy = E.dropY - 6;
    const t = performance.now();
    if (vortexPulse > 0) vortexPulse = Math.max(0, vortexPulse - 0.05);
    // 細修 2026-06-12：尺寸加大一倍（46→92）、依「下一顆球的顏色」配光暈
    const s = 92 * (1 + vortexPulse * 0.28 + Math.sin(t * 0.002) * 0.035);  // 呼吸 + 發球爆亮
    const col = nextBallColRGB();
    if (img) {
      // 1) 外圈光暈（加法混色，顏色＝球色：一般藍 / 金加倍金 / 中央魔紅）
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const halo = ctx.createRadialGradient(cx, cy, 2, cx, cy, s * 0.62);
      halo.addColorStop(0, `rgba(${col},${0.34 + vortexPulse * 0.3})`);
      halo.addColorStop(0.55, `rgba(${col},${0.13 + vortexPulse * 0.12})`);
      halo.addColorStop(1, `rgba(${col},0)`);
      ctx.fillStyle = halo;
      ctx.beginPath(); ctx.arc(cx, cy, s * 0.62, 0, Math.PI * 2); ctx.fill();
      // 2) 主漩渦（順時針慢轉）
      ctx.translate(cx, cy);
      ctx.rotate(t * 0.0013);
      ctx.globalAlpha = 0.85 + vortexPulse * 0.15;
      ctx.drawImage(img, -s / 2, -s / 2, s, s);
      // 3) 內層反向漩渦（逆時針、較小較淡 → 雙層交錯的華麗感）
      ctx.rotate(-t * 0.0013 * 2.4);
      ctx.globalAlpha = 0.45 + vortexPulse * 0.2;
      const s2 = s * 0.58;
      ctx.drawImage(img, -s2 / 2, -s2 / 2, s2, s2);
      ctx.restore(); ctx.globalAlpha = 1;
      // 4) 暗黑核心：中心一顆吸光的黑核（暗黑感、也是球浮現的「洞口」）
      ctx.save();
      const core = ctx.createRadialGradient(cx, cy, 1, cx, cy, s * 0.14);
      core.addColorStop(0, 'rgba(0,0,0,0.88)');
      core.addColorStop(0.7, 'rgba(10,0,5,0.5)');
      core.addColorStop(1, 'rgba(10,0,5,0)');
      ctx.fillStyle = core;
      ctx.beginPath(); ctx.arc(cx, cy, s * 0.14, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    // 5) 吸入粒子：從外圈被吸進中心（顏色跟球色連動）
    if (Math.random() < 0.35 + vortexPulse * 0.5) {
      const ang = Math.random() * Math.PI * 2;
      const rr = s * 0.5 + Math.random() * 14;
      FX.parts.push({
        x: cx + Math.cos(ang) * rr, y: cy + Math.sin(ang) * rr,
        vx: -Math.cos(ang) * 1.3, vy: -Math.sin(ang) * 1.3 - 0.02,
        life: 0.85, col: col, size: 1.6,
      });
    }
  }

  /* ==========================================================
     【BUY 拔釘 Bonus｜步驟3】（2026-06-12 實作，規格為企劃 2026-06-11 確認）
     按 BUY 花 500 → 觸手從兩側伸出拔走 5 顆隨機釘子（回收 V2 觸手畫法）
     → 接下來 10 次發球：少 5 顆釘 + 所有倍率 ×10（6x→60x）
     → 10 球發完且最後一顆落地 → 釘子復原、倍率恢復
     ========================================================== */

  // ★ BUY 參數（可手動修改；控制台 window.V1_BUY_CONFIG）
  const BUY_CONFIG = {
    costMult: 10,     // 購買價格 = BET × 10
    pegs: 5,          // 拔除幾顆釘子
    balls: 1,         // 效果只有 1 顆球的機會（2026-06-12 企劃改：10→1）
    mult: 10,         // 期間所有倍率 ×10（2026-06-19 企劃改回：×20太高 → ×10，6x→60x）
    tentacleMs: 360,  // 單條觸手伸出時間（細修：再快再俐落 550→360）
    staggerMs: 240,   // 觸手「一隻接一隻」的間隔
    bannerMs: 1000,   // 「購買成功」提示顯示多久後才開始觸手演出
  };
  window.V1_BUY_CONFIG = BUY_CONFIG;
  // 目前的購買價格（隨 BET 變動）
  function buyCost() {
    return (window.state ? window.state.bet : 100) * BUY_CONFIG.costMult;
  }

  /* ==========================================================
     【音效系統】（2026-06-19）
     - SFX：Web Audio 即時合成（球碰釘、按鈕、發球…）走 sfxMaster 總閘，靜音一鍵切
     - BGM：<audio> 背景音樂循環
     - 瀏覽器規定：音訊必須首次使用者互動後才能播放 → unlockAudio
     - 靜音狀態存 localStorage，下次記住
     ========================================================== */
  const SOUND = { muted: false, unlocked: false, bgm: null };
  window.V1_SOUND = SOUND;

  // 裝置判斷：手機跟 PC 的喇叭/音訊管道不同，BGM 與音效的「合適比例」也不同 → 各自套用一組預設值。
  const IS_MOBILE = /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1);
  const BGM_CAP = 0.45, SFX_CAP = 3.0;     // 滑桿 100% 對應的最大值（音效上限拉高到 3.0＝多 50% 空間，可調更大聲）
  // 預設值（手機 / 電腦各一組）；之後玩家用音量面板調整會覆寫並存檔
  let BGM_VOL = IS_MOBILE ? 0.225 : 0.21;  // BGM 目標音量（手機預設＝滑桿50%＝0.45×0.5）
  let SFX_GAIN = IS_MOBILE ? 0.75 : 1.0;   // 其他音效總音量閘（手機預設＝滑桿25%＝3.0×0.25；想更大聲再往上拉）
  // 音量設定版本：改過預設/上限就 +1，更新時清掉舊存檔讓新預設生效（玩家之後再自行微調）
  try {
    const VOL_VER = 3;
    if (+localStorage.getItem('plinkoVolVerV1') !== VOL_VER) {
      localStorage.removeItem('plinkoBgmVolV1');
      localStorage.removeItem('plinkoSfxGainV1');
      localStorage.setItem('plinkoVolVerV1', VOL_VER);
    }
  } catch (e) {}
  try { const b = parseFloat(localStorage.getItem('plinkoBgmVolV1')); if (!isNaN(b)) BGM_VOL = b; } catch (e) {}
  try { const s = parseFloat(localStorage.getItem('plinkoSfxGainV1')); if (!isNaN(s)) SFX_GAIN = s; } catch (e) {}

  let sfxCtx = null, sfxMaster = null;
  function getSfx() {
    if (!sfxCtx) {
      try {
        sfxCtx = new (window.AudioContext || window.webkitAudioContext)();
        sfxMaster = sfxCtx.createGain();
        sfxMaster.gain.value = SOUND.muted ? 0 : SFX_GAIN;   // 總音量閘（靜音時為 0；手機×1.3、電腦×1.0）
        sfxMaster.connect(sfxCtx.destination);
        // iOS 保險：context 被新影片聲音打斷/暫停時自動恢復，避免 BGM 被切掉
        sfxCtx.addEventListener && sfxCtx.addEventListener('statechange', function () {
          if (sfxCtx && sfxCtx.state !== 'running' && !SOUND.muted) sfxCtx.resume().catch(() => {});
        });
      } catch (e) {}
    }
    return sfxCtx;
  }
  // 對外：影片播放等時機呼叫，確保音訊 context 仍在運行（被打斷時恢復）
  function resumeAudioCtx() { const c = getSfx(); if (c && c.state !== 'running' && !SOUND.muted) c.resume().catch(() => {}); }
  window.V1_resumeAudioCtx = resumeAudioCtx;
  function tone(freq, type, start, dur, vol) {
    const c = getSfx(); if (!c || !sfxMaster) return;
    try {
      const o = c.createOscillator(), g = c.createGain();
      o.type = type; o.frequency.setValueAtTime(freq, c.currentTime + start);
      g.gain.setValueAtTime(0, c.currentTime + start);
      g.gain.linearRampToValueAtTime(vol, c.currentTime + start + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + start + dur);
      o.connect(g); g.connect(sfxMaster);
      o.start(c.currentTime + start); o.stop(c.currentTime + start + dur + 0.05);
    } catch (e) {}
  }
  // 滑音（頻率從 f1 滑到 f2，用於發球 whoosh）
  function glide(f1, f2, type, dur, vol) {
    const c = getSfx(); if (!c || !sfxMaster) return;
    try {
      const o = c.createOscillator(), g = c.createGain();
      o.type = type; o.frequency.setValueAtTime(f1, c.currentTime);
      o.frequency.exponentialRampToValueAtTime(Math.max(1, f2), c.currentTime + dur);
      g.gain.setValueAtTime(vol, c.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + dur);
      o.connect(g); g.connect(sfxMaster);
      o.start(); o.stop(c.currentTime + dur + 0.05);
    } catch (e) {}
  }
  function noiseBurst(start, dur, vol) {   // 白噪音爆破（破碎聲的底）
    const c = getSfx(); if (!c || !sfxMaster) return;
    try {
      const n = Math.floor(c.sampleRate * dur);
      const buf = c.createBuffer(1, n, c.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
      const src = c.createBufferSource(); src.buffer = buf;
      const g = c.createGain();
      g.gain.setValueAtTime(vol, c.currentTime + start);
      g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + start + dur);
      src.connect(g); g.connect(sfxMaster);
      src.start(c.currentTime + start);
    } catch (e) {}
  }

  // ---- 各種 SFX ----
  const sfxBuy        = () => { tone(660, 'triangle', 0, 0.09, 0.20); tone(990, 'triangle', 0.08, 0.14, 0.20); };          // 購買「叮叮」
  const sfxBonusStart = () => { [523, 659, 784, 1046].forEach((f, i) => tone(f, 'sine', i * 0.09, 0.22, 0.18)); tone(120, 'sawtooth', 0, 0.28, 0.10); };  // 成功號角
  const sfxShatter    = () => { noiseBurst(0, 0.16, 0.28); tone(150, 'square', 0, 0.07, 0.14); };                           // 釘子碎裂
  // 球碰釘：金屬碰撞聲——多個「非諧波」頻率疊加（金屬獨有的鈴響感）+ 撞擊瞬間高頻雜訊
  let _lastPegSfx = 0;
  function sfxPeg() {
    const now = performance.now();
    if (now - _lastPegSfx < 20) return;   // 節流：最密 20ms 一次
    _lastPegSfx = now;
    const c = getSfx(); if (!c || !sfxMaster) return;
    try {
      const base = 540 + Math.random() * 300;            // 基頻隨機（每次音色微變）
      const ratios = [1, 1.74, 2.39, 3.12, 4.05];        // 非整數倍比 = 金屬不和諧泛音
      ratios.forEach((r, i) => {
        const o = c.createOscillator(), g = c.createGain();
        o.type = 'sine';
        o.frequency.value = base * r;
        const vol = 0.085 * Math.pow(0.6, i);            // 高泛音越弱
        g.gain.setValueAtTime(vol, c.currentTime);
        g.gain.exponentialRampToValueAtTime(0.0007, c.currentTime + 0.13 * Math.pow(0.82, i));
        o.connect(g); g.connect(sfxMaster);
        o.start(); o.stop(c.currentTime + 0.18);
      });
      noiseBurst(0, 0.018, 0.045);                       // 撞擊瞬間的金屬「鏘」高頻
    } catch (e) {}
  }
  // 按鈕：短促「嗒」
  function sfxButton() { tone(430, 'square', 0, 0.04, 0.10); tone(880, 'sine', 0.01, 0.05, 0.05); }
  // 發球：能量「咻」（下滑音＋極短噪音）
  function sfxDrop() { glide(720, 240, 'sawtooth', 0.16, 0.10); noiseBurst(0, 0.06, 0.05); }
  // 落格（低倍）柔和提示音：短促柔和的「噗叮」，不太大聲（ui.js 只有 mult>=1.4 才有中獎音，這裡補低倍）
  function sfxLand() { tone(430, 'sine', 0, 0.08, 0.085); tone(645, 'sine', 0.02, 0.07, 0.045); }
  // 雷聲：先「劈」一下高頻噪音（閃電擊中），再接一段低頻隆隆（雷的尾韻）
  function sfxThunder() {
    noiseBurst(0, 0.07, 0.30);                 // 劈裂瞬間的高頻爆音
    glide(90, 38, 'sawtooth', 1.4, 0.22);      // 低頻下滑＝雷的隆隆滾動
    tone(55, 'sine', 0.05, 1.2, 0.18);         // 更低的次低音，加厚體感
    noiseBurst(0.18, 0.9, 0.12);               // 後段悶悶的回響噪音
  }
  // 怪物怒吼：低頻咆哮（鋸齒波快速顫動）＋下滑嘶吼＋噪音氣音，合成「獸吼」感
  function sfxRoar() {
    const c = getSfx(); if (!c || !sfxMaster) return;
    try {
      const t0 = c.currentTime;
      // 主體咆哮：低頻鋸齒，先升後降，加 LFO 顫動（吼叫的粗糙感）
      const o = c.createOscillator(), g = c.createGain(), lfo = c.createOscillator(), lg = c.createGain();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(70, t0);
      o.frequency.exponentialRampToValueAtTime(150, t0 + 0.25);
      o.frequency.exponentialRampToValueAtTime(55, t0 + 1.1);
      lfo.type = 'sine'; lfo.frequency.value = 28;        // 28Hz 顫動＝粗糙吼聲
      lg.gain.value = 22; lfo.connect(lg); lg.connect(o.frequency);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.32, t0 + 0.12);
      g.gain.exponentialRampToValueAtTime(0.0008, t0 + 1.2);
      o.connect(g); g.connect(sfxMaster);
      o.start(t0); lfo.start(t0); o.stop(t0 + 1.3); lfo.stop(t0 + 1.3);
      // 上層嘶吼：高一點的鋸齒下滑
      glide(320, 90, 'sawtooth', 0.9, 0.10);
      // 氣音／口腔噪音
      noiseBurst(0.02, 0.5, 0.10);
      noiseBurst(0.4, 0.6, 0.07);
    } catch (e) {}
  }

  /* ---- BGM 背景音樂（Web Audio buffer 播放）----
     ★ iOS 關鍵：iPhone 不允許用程式設定 <audio>.volume（唯讀），所以 BGM 滑桿在手機沒效。
        改成把 bgm 解碼成 buffer、用 GainNode 控音量（bgmGainNode），手機才調得動。
        BGM 接「自己的 gain → destination」（獨立於音效的 sfxMaster，兩條滑桿互不影響）。 */
  // BGM_VOL 已在上方依裝置定義
  let bgmBuffer = null, bgmSource = null, bgmGainNode = null, bgmLoading = false;
  function loadBgmBuffer(cb) {
    const c = getSfx(); if (!c) return;
    if (bgmBuffer) { cb && cb(); return; }
    if (bgmLoading) return;
    bgmLoading = true;
    fetch('assets/bgm.m4a')
      .then(function (r) { return r.ok ? r.arrayBuffer() : Promise.reject(); })
      .then(function (ab) { return c.decodeAudioData(ab); })
      .then(function (buf) { bgmBuffer = buf; bgmLoading = false; cb && cb(); })
      .catch(function () { bgmLoading = false; });
  }
  function startBgm() {
    if (SOUND.bgmStarted) return;
    const c = getSfx(); if (!c) return;
    if (!bgmBuffer) { loadBgmBuffer(startBgm); return; }   // 還沒載好 → 載完再啟動
    try {
      bgmSource = c.createBufferSource(); bgmSource.buffer = bgmBuffer; bgmSource.loop = true;
      bgmGainNode = c.createGain();
      bgmGainNode.gain.value = 0;                          // 從 0 淡入
      bgmSource.connect(bgmGainNode); bgmGainNode.connect(c.destination);
      bgmSource.start();
      SOUND.bgmStarted = true;
      const target = SOUND.muted ? 0 : BGM_VOL;
      bgmGainNode.gain.linearRampToValueAtTime(target, c.currentTime + 1.2);   // 淡入
    } catch (e) { SOUND.bgmStarted = false; }
  }

  /* ---- 影片配音（從影片提取的 mp3）：用 Web Audio decodeAudioData→buffer 播放 ----
     ★ iOS 關鍵：影片本身全靜音，聲音改用「音訊 buffer」播放（非媒體元素），跟 BGM/SFX 在同一個
        AudioContext 裡混音，不會互相切掉。走 sfxMaster → 靜音鈕一起控。
     - char_anim / underground＝待機環境音：迴圈播放、音量 30%
     - char_anim_lightning / underground_burst＝事件音：B 影片播放時觸發一次（怒吼配合 2 倍速影片→playbackRate 2） */
  const VA_FILES = {
    charA: 'assets/audio/char_anim.mp3',
    charB: 'assets/audio/char_anim_lightning.mp3',
    undA:  'assets/audio/underground.mp3',
    undB:  'assets/audio/underground_burst.mp3',
  };
  const VA_BUF = {};      // key -> AudioBuffer（null＝載入失敗/沒檔案）
  const VA_LOOP = {};     // key -> {src,g}（環境音迴圈節點）
  let vaLoaded = false;
  function loadVideoAudio() {
    if (vaLoaded) return;
    const c = getSfx(); if (!c) return;
    vaLoaded = true;
    Object.keys(VA_FILES).forEach(function (k) {
      fetch(VA_FILES[k])
        .then(function (r) { return r.ok ? r.arrayBuffer() : Promise.reject(); })
        .then(function (ab) { return c.decodeAudioData(ab); })
        .then(function (buf) { VA_BUF[k] = buf; if (k === 'charA' || k === 'undA') startAmbient(k, 0.3); })
        .catch(function () { VA_BUF[k] = null; });   // 沒檔案就略過（不影響其他）
    });
  }
  // 待機環境音：迴圈播放（音量預設 0.3）
  function startAmbient(k, vol) {
    const c = getSfx(); if (!c || !sfxMaster || !VA_BUF[k] || VA_LOOP[k]) return;
    try {
      const src = c.createBufferSource(); src.buffer = VA_BUF[k]; src.loop = true;
      const g = c.createGain(); g.gain.value = vol;
      src.connect(g); g.connect(sfxMaster);    // 走總音量閘 → 靜音時一起靜
      src.start();
      VA_LOOP[k] = { src: src, g: g };
    } catch (e) {}
  }
  // 事件音：播一次（vol 音量、rate 速度）
  function playVA(k, vol, rate) {
    const c = getSfx(); if (!c || !sfxMaster || !VA_BUF[k]) return;
    try {
      const src = c.createBufferSource(); src.buffer = VA_BUF[k];
      if (rate) src.playbackRate.value = rate;
      const g = c.createGain(); g.gain.value = vol;
      src.connect(g); g.connect(sfxMaster);
      src.start();
    } catch (e) {}
  }
  window.V1_playCharBSound = function () { if (!SOUND.muted) playVA('charB', 0.7, 1); };   // 角色閃電雷聲
  window.V1_playBurstSound = function () { if (!SOUND.muted) playVA('undB', 0.7, 2); };    // 怪物怒吼（配 2 倍速影片）

  /* ---- 首次互動解鎖音訊（瀏覽器自動播放限制）---- */
  function unlockAudio() {
    const c = getSfx();
    if (c && c.state === 'suspended') c.resume().catch(() => {});
    startBgm();                                  // 每次手勢都嘗試，直到 BGM 真的播起來（手機常第一次失敗）
    loadVideoAudio();                            // 載入並啟動影片配音（環境音迴圈 + 備妥事件音）
    // 解鎖後把角色影片的聲音打開（50%）
    if (window.V1_applyCharAudio) window.V1_applyCharAudio();
    if (SOUND.unlocked) return;                  // 以下只在「首次」解鎖時做一次
    SOUND.unlocked = true;
    // 補播角色動畫：只有在 A、B 兩支都停住（沒任何一支在播）時才補播 A，避免在 B 播放中硬叫 A 造成雙重排程
    const a = window.V1_charVid, b = window.V1_charVidB;
    if (a && a.paused && (!b || b.paused)) a.play().catch(() => {});
    // 補播地底待機影片（手機保險）
    if (window.V1_bgVid && window.V1_bgVid.paused) window.V1_bgVid.play().catch(() => {});
  }
  ['pointerdown', 'touchstart', 'click', 'keydown'].forEach(ev =>
    window.addEventListener(ev, unlockAudio, { once: false }));

  /* ---- 靜音切換 ---- */
  // 喇叭圖示（橘色 SVG，跟齒輪/回大廳鈕同色系）
  const SVG_SOUND_ON = '<svg width="20" height="20" viewBox="0 0 24 24" fill="#e8630a" stroke="#e8630a" stroke-width="1.3" stroke-linejoin="round"><path d="M4 9v6h4l5 4V5L8 9H4z"/><path d="M16 8.5a4 4 0 0 1 0 7" fill="none" stroke-width="2" stroke-linecap="round"/><path d="M18.6 6a7 7 0 0 1 0 12" fill="none" stroke-width="2" stroke-linecap="round"/></svg>';
  const SVG_SOUND_OFF = '<svg width="20" height="20" viewBox="0 0 24 24" fill="#e8630a" stroke="#e8630a" stroke-width="1.3" stroke-linejoin="round"><path d="M4 9v6h4l5 4V5L8 9H4z"/><path d="M16.5 9.5l5 5M21.5 9.5l-5 5" fill="none" stroke-width="2" stroke-linecap="round"/></svg>';
  function applyMute() {
    if (sfxMaster) sfxMaster.gain.value = SOUND.muted ? 0 : SFX_GAIN;
    if (bgmGainNode) bgmGainNode.gain.value = SOUND.muted ? 0 : BGM_VOL;   // BGM 走 Web Audio gain
    if (window.V1_applyCharAudio) window.V1_applyCharAudio();   // 同步角色影片靜音/音量
    try { localStorage.setItem('plinkoMutedV1', SOUND.muted ? '1' : '0'); } catch (e) {}
    const btn = document.getElementById('soundBtn');
    if (btn) btn.innerHTML = SOUND.muted ? SVG_SOUND_OFF : SVG_SOUND_ON;
  }
  function toggleMute() {
    SOUND.muted = !SOUND.muted;
    if (!SOUND.muted) startBgm();   // 取消靜音時補播 BGM（startBgm 內有 bgmStarted 防重複）
    applyMute();
  }
  window.V1_toggleMute = toggleMute;

  /* ---- 按鈕點擊音效（委派監聽：只有控制鈕響，遊玩區點擊發球不算）---- */
  document.addEventListener('pointerdown', function (e) {
    if (e.target.closest('#fab,#buyBonus,#gear,#stopBtn,#betMinus,#betPlus,#soundBtn,#infoBtn,#infoClose,#drawerPeek,#drawerGrab,.seg div,.achip,#hrailMore,#histClose,#rowsSel')) {
      sfxButton();
    }
  }, true);

  /* ---- 音量面板：點喇叭鈕 → 跳出「BGM / 音效」兩條音量滑桿（玩家自訂、存 localStorage）---- */
  // 設定 BGM 音量（0~BGM_CAP）：即時套用＋存檔
  function setBgmVol(v) {
    BGM_VOL = Math.max(0, Math.min(BGM_CAP, v));
    if (bgmGainNode) bgmGainNode.gain.value = BGM_VOL;   // Web Audio gain 控音量（手機才調得動）
    try { localStorage.setItem('plinkoBgmVolV1', BGM_VOL); } catch (e) {}
  }
  // 設定音效總音量（0~SFX_CAP）：即時套用＋存檔
  function setSfxGain(g) {
    SFX_GAIN = Math.max(0, Math.min(SFX_CAP, g));
    if (sfxMaster) sfxMaster.gain.value = SFX_GAIN;
    try { localStorage.setItem('plinkoSfxGainV1', SFX_GAIN); } catch (e) {}
  }
  (function () {
    const dev = document.getElementById('device');
    if (!dev) return;
    // 喇叭鈕（圓形霓虹，點了開/關音量面板）
    const btn = document.createElement('div');
    btn.id = 'soundBtn';
    btn.style.cssText = [
      'position:absolute', 'left:16px', 'top:120px', 'z-index:41',
      'width:46px', 'height:46px', 'border-radius:50%',
      'background:rgba(0,0,0,0.85)', 'border:1.5px solid #e8630a',
      'box-shadow:0 0 12px rgba(232,99,10,0.3)',
      'display:grid', 'place-items:center', 'cursor:pointer',
      'user-select:none', '-webkit-tap-highlight-color:transparent',
    ].join(';');
    btn.innerHTML = SVG_SOUND_ON;
    dev.appendChild(btn);
    // 面板樣式
    const st = document.createElement('style');
    st.textContent = `
      #volPanel{ position:absolute; left:70px; top:120px; z-index:40; display:none; width:186px; box-sizing:border-box;
        padding:13px 15px; background:rgba(12,12,14,0.96); border:1.5px solid rgba(255,55,28,0.7); border-radius:14px;
        box-shadow:0 0 22px rgba(255,40,20,0.32); color:#ece6e0; font-family:'Noto Sans TC',sans-serif; }
      #volPanel .vp-row{ display:flex; justify-content:space-between; align-items:center; font-size:12.5px; color:#fff; margin-bottom:6px; }
      #volPanel .vp-val{ color:#ff8030; font-family:'Orbitron',sans-serif; font-size:11px; }
      #volPanel input[type=range]{ -webkit-appearance:none; appearance:none; width:100%; height:5px; border-radius:3px;
        background:rgba(255,255,255,0.18); outline:none; margin:0 0 14px; }
      #volPanel input[type=range]:last-child{ margin-bottom:0; }
      #volPanel input[type=range]::-webkit-slider-thumb{ -webkit-appearance:none; appearance:none; width:16px; height:16px;
        border-radius:50%; background:#e8630a; border:2px solid #ffae6a; box-shadow:0 0 8px rgba(232,99,10,0.7); cursor:pointer; }
      #volPanel input[type=range]::-moz-range-thumb{ width:14px; height:14px; border-radius:50%; background:#e8630a; border:2px solid #ffae6a; cursor:pointer; }
    `;
    document.head.appendChild(st);
    // 面板
    const panel = document.createElement('div');
    panel.id = 'volPanel';
    panel.innerHTML =
      '<div class="vp-row"><span>🎵 背景音樂</span><span class="vp-val" id="vpBgmVal"></span></div>' +
      '<input type="range" id="vpBgm" min="0" max="100" step="1">' +
      '<div class="vp-row"><span>🔊 音效</span><span class="vp-val" id="vpSfxVal"></span></div>' +
      '<input type="range" id="vpSfx" min="0" max="100" step="1">';
    dev.appendChild(panel);
    const elBgm = panel.querySelector('#vpBgm'), elSfx = panel.querySelector('#vpSfx');
    const valBgm = panel.querySelector('#vpBgmVal'), valSfx = panel.querySelector('#vpSfxVal');
    function syncUI() {
      const bp = Math.round(BGM_VOL / BGM_CAP * 100), sp = Math.round(SFX_GAIN / SFX_CAP * 100);
      elBgm.value = bp; elSfx.value = sp; valBgm.textContent = bp + '%'; valSfx.textContent = sp + '%';
    }
    syncUI();
    elBgm.oninput = function () { setBgmVol(this.value / 100 * BGM_CAP); valBgm.textContent = this.value + '%'; };
    elSfx.oninput = function () { setSfxGain(this.value / 100 * SFX_CAP); valSfx.textContent = this.value + '%'; };
    function togglePanel(show) {
      const open = (show == null) ? (panel.style.display !== 'block') : show;
      panel.style.display = open ? 'block' : 'none';
      if (open) syncUI();
    }
    btn.onclick = function (e) { e.stopPropagation(); togglePanel(); };
    panel.addEventListener('pointerdown', function (e) { e.stopPropagation(); });   // 面板內操作不穿透
    // 點面板與鈕以外 → 關閉
    document.addEventListener('pointerdown', function (e) {
      if (panel.style.display === 'block' && !panel.contains(e.target) && !btn.contains(e.target)) togglePanel(false);
    });
    window.V1_setBgmVol = setBgmVol; window.V1_setSfxGain = setSfxGain;
  })();
  applyMute();   // 初始套用音效總閘（SOUND.muted 預設 false）

  /* ---- info（ⓘ）按鈕：在音量鈕下方；點擊跳出「遊戲規則＋特色」圖文說明視窗 ----
     視窗開啟時 window.__infoOpen=true → 三個發球判斷都會擋住，不會誤發球 */
  (function () {
    const dev = document.getElementById('device');
    if (!dev) return;
    // info 圓鈕（樣式對齊音量鈕，位置在它正下方 top:174）
    const ib = document.createElement('div');
    ib.id = 'infoBtn';
    ib.title = '遊戲說明';
    ib.style.cssText = [
      'position:absolute', 'left:16px', 'top:174px', 'z-index:30',
      'width:46px', 'height:46px', 'border-radius:50%',
      'background:rgba(0,0,0,0.85)', 'border:1.5px solid #e8630a',
      'box-shadow:0 0 12px rgba(232,99,10,0.3)',
      'display:grid', 'place-items:center', 'cursor:pointer',
      'user-select:none', '-webkit-tap-highlight-color:transparent',
    ].join(';');
    ib.innerHTML = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#e8630a" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><circle cx="12" cy="7.6" r="0.6" fill="#e8630a" stroke="none"/></svg>';
    dev.appendChild(ib);

    // 樣式（注入一次）
    const st = document.createElement('style');
    st.textContent = `
      #infoModal{ position:absolute; inset:0; z-index:80; display:none; }
      #infoModal.open{ display:block; }
      #infoModal .io-scrim{ position:absolute; inset:0; background:rgba(0,0,0,0.62); backdrop-filter:blur(3px); -webkit-backdrop-filter:blur(3px); }
      #infoModal .io-card{
        position:absolute; left:50%; top:50%; transform:translate(-50%,-50%);
        width:430px; max-height:80%; overflow-y:auto; box-sizing:border-box;
        background:rgba(12,12,14,0.94); border:1.5px solid rgba(255,55,28,0.7);
        border-radius:18px; box-shadow:0 0 26px rgba(255,40,20,0.35);
        padding:20px 20px 22px; color:#ece6e0; font-family:'Noto Sans TC',sans-serif;
      }
      #infoModal .io-card::-webkit-scrollbar{ width:5px; } #infoModal .io-card::-webkit-scrollbar-thumb{ background:rgba(232,99,10,0.5); border-radius:3px; }
      #infoModal .io-title{ font-family:'Orbitron',sans-serif; font-weight:700; font-size:20px; letter-spacing:1px; color:#fff; text-align:center; margin-bottom:2px; }
      #infoModal .io-titlezh{ text-align:center; font-size:13px; color:#e8630a; letter-spacing:3px; margin-bottom:16px; }
      #infoModal .io-close{ position:absolute; top:12px; right:14px; width:30px; height:30px; border-radius:50%; border:1px solid rgba(255,255,255,0.25); background:rgba(0,0,0,0.4); color:#fff; font-size:16px; line-height:28px; text-align:center; cursor:pointer; }
      #infoModal .io-sec{ font-size:15px; font-weight:700; color:#ff8030; margin:16px 0 8px; padding-left:9px; border-left:3px solid #e8630a; }
      #infoModal .io-row{ display:flex; align-items:center; gap:12px; margin:11px 0; }
      #infoModal .io-row img{ width:46px; height:46px; object-fit:contain; flex:none; filter:drop-shadow(0 0 6px rgba(255,60,20,0.5)); }
      #infoModal .io-row .t{ font-size:13.5px; line-height:1.5; color:#d8d2cc; }
      #infoModal .io-row .t b{ color:#fff; }
      #infoModal .io-step{ font-size:13.5px; line-height:1.7; color:#d8d2cc; margin:6px 0; }
      #infoModal .io-step b{ color:#00c8d8; }
    `;
    document.head.appendChild(st);

    // 視窗內容（圖文）
    const modal = document.createElement('div');
    modal.id = 'infoModal';
    modal.innerHTML = `
      <div class="io-scrim"></div>
      <div class="io-card">
        <div class="io-close" id="infoClose">✕</div>
        <div class="io-title">BURST PLINKO</div>
        <div class="io-titlezh">遊 戲 說 明</div>

        <div class="io-sec">玩法</div>
        <div class="io-step">1. 按 <b>▶ 開始</b> 進入發球模式。</div>
        <div class="io-step">2. <b>點擊螢幕</b> 發射能量球（點一下發一顆）。</div>
        <div class="io-step">3. 球穿過釘陣落入底部倍率格 → 贏得 <b>押注 × 倍率</b>。</div>
        <div class="io-step">4. 按 <b>■ 紅色鈕</b> 結束發球。</div>

        <div class="io-sec">倍率格 &amp; 特色</div>
        <div class="io-row">
          <img src="assets/slot_star.png" onerror="this.style.display='none'">
          <div class="t"><b>中央 6x 大星星</b>：全場最高倍率！命中時觸發地底怪物爆發＋全屏震動演出。</div>
        </div>
        <div class="io-row">
          <img src="assets/ball.png" onerror="this.style.display='none'">
          <div class="t"><b>集星加倍</b>：球落格會累積星星，集滿後該格倍率翻倍（一般 ×2、中央 ×5），維持 10 顆球。</div>
        </div>
        <div class="io-row">
          <img src="assets/vortex.png" onerror="this.style.display='none'">
          <div class="t"><b>念力漩渦發球器</b>：能量球由漩渦擲出，每球落點略有不同。</div>
        </div>

        <div class="io-sec">BUY · 購買 Bonus</div>
        <div class="io-step">花費 <b>押注 × 10</b> 立即購買特殊回合：拔除 5 根釘子、獲得 1 顆球、且期間 <b>全倍率 ×10</b>（6x→60x）。</div>
      </div>
    `;
    dev.appendChild(modal);

    function openInfo(e) { if (e) e.stopPropagation(); window.__infoOpen = true; modal.classList.add('open'); }
    function closeInfo(e) { if (e) e.stopPropagation(); window.__infoOpen = false; modal.classList.remove('open'); }
    ib.onclick = openInfo;
    modal.querySelector('#infoClose').onclick = closeInfo;
    modal.querySelector('.io-scrim').onclick = closeInfo;          // 點視窗外（遮罩）關閉
    // 點卡片內部不關閉、也不穿透發球
    modal.querySelector('.io-card').addEventListener('pointerdown', (e) => e.stopPropagation());
    window.V1_openInfo = openInfo;
  })();

  /* ---- 遊戲選項設置：置中彈窗的遮罩 + X關閉接線（2026-06-19）---- */
  (function () {
    const dev = document.getElementById('device');
    const drawer = document.getElementById('drawer');
    if (!dev || !drawer) return;
    // 建遮罩（在彈窗之後、底部觸發列之上）
    const scrim = document.createElement('div');
    scrim.id = 'optScrim';
    dev.appendChild(scrim);
    function closeMenu() { drawer.classList.remove('open'); }
    // 開關狀態 → 同步遮罩
    new MutationObserver(function () {
      scrim.classList.toggle('on', drawer.classList.contains('open'));
    }).observe(drawer, { attributes: true, attributeFilter: ['class'] });
    scrim.onclick = closeMenu;                        // 點遮罩關閉
    const x = document.getElementById('optClose');
    if (x) x.onclick = function (e) { e.stopPropagation(); closeMenu(); };   // 點 X 關閉
    // 選單內「回遊戲畫面」＝關閉選單（與 X 同義，2026-06-19 企劃指定）
    const back = document.getElementById('optBackGame');
    if (back) back.onclick = function (e) { e.stopPropagation(); closeMenu(); };
  })();

  /* ---- 左下圓鈕改為「回大廳」：覆蓋 ui.js 原本的「開物理參數面板」（2026-06-19）----
     物理參數面板是開發用的，玩家不需要 → 移除 UI 入口（面板元素保留，開發可由 console 開啟） */
  (function () {
    const gear = document.getElementById('gear');
    if (!gear) return;
    gear.onclick = function (e) {
      e.stopPropagation();
      const dlg = document.getElementById('lobbyConfirm');
      if (dlg) dlg.style.display = 'flex';   // 顯示回大廳確認對話框
    };
  })();

  /* ==========================================================
     【全站公告系統】（2026-06-19，假資料模擬熱度）
     - 頂部跑馬燈：玩家名｜遊戲名｜中獎金額，無縫循環滾動
     - 大獎彈窗：JP/高額大獎時在發球區位置彈出（隨機間隔觸發）
     ========================================================== */
  (function () {
    // 誇張、好笑、不重複的假玩家名（降低「假感」）
    const NAMES = [
      '歐皇上身', '非酋退散', '一夜暴富', '提款機剋星', '莊家剋星', '逢賭必贏', '手氣爆棚', '財神乾兒子',
      '宇宙最強', '錦鯉轉世', '躺著也中', '梭哈不眨眼', '人民幣玩家', '賭場之王', '幸運爆擊', '歐氣滿滿',
      '天選之人', '運氣開掛', '一秒一萬', '閉眼狂中', '財運亨通哥', '穩如老狗', '越夜越旺', '凌晨還在贏',
      '老天賞飯吃', '金光閃閃', '下注如呼吸', '數鈔數到手軟', '銀行VIP', '對帳單嚇死人', '把把都中', '歐到爆',
      '賭神他二舅', '見好不收', '中到不想中', '紅單收割機', '提款大隊長', '今晚吃龍蝦', 'win到失眠', '玄學大師',
      '阿嬤的金孫', '隔壁老王', '低調發財', '小資翻身', '夜市賭聖', '退休基金GG', '上分上癮', '逆風翻盤王',
      '我全都要', 'ALL IN 哥', '幸運E', '神之手氣', '財神跟班', '中獎慣犯', '歐皇預備役', '台北吳彥祖',
      // 參考圖加入的名單
      'Game_Henry', 'Game_Hannah', 'Game_OZ', 'Vinson Zz', 'Game_Vic', 'Game_Ben',
      'Game_Yuru', 'Severus', 'Herban', 'Wz Cheng', 'Ann', 'Game_Ririka',
    ];
    const GAMES = ['Burst Plinko', 'Lucky Wheel', 'Neon Slots', 'Dragon Fortune', 'Mega Crash', 'Gold Rush', 'Mystic Dice', 'Thunder Spin', 'Phantom Plinko', 'Cosmic Win', 'Vegas Night', 'Pixel Gold', 'Crypto Crash', 'Wild Joker'];
    const rnd = (arr) => arr[Math.floor(Math.random() * arr.length)];
    const fmtMoney = (n) => n.toLocaleString('en-US');
    const winAmount = () => Math.round((500 + Math.random() * 79500) / 100) * 100;       // 跑馬燈：500~80,000
    const jackpotAmount = () => Math.round((80000 + Math.random() * 420000) / 1000) * 1000; // 彈窗：8萬~50萬
    // 洗牌取 n 個不重複（避免同一批出現太多重複名字）
    function pickShuffled(arr, n) {
      const a = arr.slice();
      for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1));[a[i], a[j]] = [a[j], a[i]]; }
      return a.slice(0, n);
    }

    // ---- 跑馬燈 ----
    function buildMarquee() {
      const track = document.getElementById('mqTrack');
      if (!track) return;
      const names = pickShuffled(NAMES, 16);   // 一批 16 個不重複名字
      let items = '';
      names.forEach((nm) => {
        const padL = 30 + Math.floor(Math.random() * 60);   // 隨機間距（30~90px）→ 不等距、更隨機
        items += '<span class="mqItem" style="padding-left:' + padL + 'px"><span class="mqDot">◆</span> <span class="mqName">' + nm +
          '</span> 在 <span class="mqGame">' + rnd(GAMES) + '</span> 中獎 <span class="mqAmt">' + fmtMoney(winAmount()) + '</span></span>';
      });
      track.innerHTML = items + items;   // 複製一份 → 配合 -50% 動畫無縫循環
    }
    buildMarquee();
    setInterval(buildMarquee, 64000);    // 每跑完一圈（64s）換一批假資料

    // ---- 大獎彈窗 ----
    const bw = document.getElementById('bigWin');
    let bwTimer = null;
    function showBigWin() {
      if (!bw) return;
      const name = rnd(NAMES);
      const isJP = Math.random() < 0.45;
      const amt = jackpotAmount();
      const amtTxt = amt >= 10000 ? (Math.round(amt / 1000) / 10) + '萬' : fmtMoney(amt);
      bw.innerHTML = '<div class="bwTop">★ ' + (isJP ? 'JACKPOT 大獎' : '恭喜中獎') + ' ★</div>' +
        '<div class="bwMain">玩家 <b>' + name + '</b> 中 ' + (isJP ? 'JP大獎' : '大獎') + ' <span class="bwAmt">' + amtTxt + '</span></div>';
      bw.classList.add('show');
      clearTimeout(bwTimer);
      bwTimer = setTimeout(() => bw.classList.remove('show'), 1500);   // 顯示 1.5 秒（2026-06-19 企劃指定）
    }
    window.V1_showBigWin = showBigWin;   // 除錯用：可手動觸發
    // 隨機間隔觸發（40~80 秒一次，頻率調低）
    function scheduleBigWin() {
      const delay = 40000 + Math.random() * 40000;
      setTimeout(() => { showBigWin(); scheduleBigWin(); }, delay);
    }
    setTimeout(scheduleBigWin, 12000);   // 開場 12 秒後才出現第一次
  })();

  /* ---- 畫面中央的「購買成功」大字提示 ---- */
  function showBonusBanner(text) {
    let el = document.getElementById('bonusBanner');
    if (!el) {
      el = document.createElement('div');
      el.id = 'bonusBanner';
      el.style.cssText = [
        'position:absolute', 'left:50%', 'top:42%',
        'transform:translate(-50%,-50%) scale(.6)',
        'z-index:60', "font-family:Cinzel,serif", 'font-weight:700', 'font-size:30px',
        'color:#ffd84a', 'text-shadow:0 0 18px rgba(255,160,20,.95),0 2px 6px #000',
        'letter-spacing:2px', 'opacity:0', 'pointer-events:none', 'white-space:nowrap',
        'transition:transform .22s cubic-bezier(.4,1.6,.5,1),opacity .2s',
      ].join(';');
      document.getElementById('device').appendChild(el);
    }
    el.textContent = text;
    requestAnimationFrame(() => { el.style.opacity = '1'; el.style.transform = 'translate(-50%,-50%) scale(1)'; });
    setTimeout(() => { el.style.opacity = '0'; el.style.transform = 'translate(-50%,-50%) scale(.85)'; }, BUY_CONFIG.bannerMs - 80);
  }

  // 禁止發球的「短提示」（畫面中央黃字）：連按會重觸發，每次顯示後約 0.7 秒自動消失。
  // 用獨立元素 + 單一計時器（每次按都 clear 重設），不跟 showBonusBanner 互搶。
  let blockMsgTimer = null;
  function showBlockMsg(text) {
    let el = document.getElementById('blockMsg');
    if (!el) {
      el = document.createElement('div');
      el.id = 'blockMsg';
      el.style.cssText = [
        'position:absolute', 'left:50%', 'top:42%',
        'transform:translate(-50%,-50%) scale(.8)',
        'z-index:61', 'font-family:Cinzel,serif', 'font-weight:700', 'font-size:28px',
        'color:#ffd84a', 'text-shadow:0 0 18px rgba(255,160,20,.95),0 2px 6px #000',
        'letter-spacing:2px', 'opacity:0', 'pointer-events:none', 'white-space:nowrap',
        'transition:transform .14s cubic-bezier(.4,1.6,.5,1),opacity .14s',
      ].join(';');
      document.getElementById('device').appendChild(el);
    }
    el.textContent = text;
    el.style.opacity = '1'; el.style.transform = 'translate(-50%,-50%) scale(1)';
    clearTimeout(blockMsgTimer);   // 連按 → 重設計時器，重新數 0.7 秒
    blockMsgTimer = setTimeout(() => { el.style.opacity = '0'; el.style.transform = 'translate(-50%,-50%) scale(.85)'; }, 700);
  }

  // 小震動（拔釘瞬間用，幅度小）
  // 注意：要對外層 #stage 做「純位移」，不能動 #device（它身上有等比縮放，
  // 蓋掉縮放會讓畫面瞬間縮小再放大——2026-06-12 修正）
  function microShake() {
    const st = document.getElementById('stage');
    if (st && st.animate) {
      st.animate([
        { transform: 'translateY(0)' },
        { transform: 'translateY(5px)' },
        { transform: 'translateY(-4px)' },
        { transform: 'translateY(2px)' },
        { transform: 'translateY(0)' },
      ], { duration: 180 });
    }
  }

  // BUY 狀態：tentacles=演出中的觸手、active=效果進行中
  const buyFx = { tentacles: [], active: null, pendingGhosts: [] };
  window.V1_BUY = buyFx;

  // 小提示（用現成的 toast 元件）
  function showToast(msg, kind) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.className = 'toast show ' + (kind || 'bad');
    el.textContent = msg;
    setTimeout(() => { el.className = 'toast'; }, 1600);
  }

  // BUY 按鈕的字樣（平常 / 效果中）
  function setBuyLabel() {
    const bb = document.getElementById('buyBonus');
    if (!bb) return;
    if (buyFx.active) {
      bb.innerHTML = '×' + BUY_CONFIG.mult + '<br><small style="font-size:9px;opacity:.8">剩' + buyFx.active.ballsLeft + '球</small>';
    } else {
      bb.innerHTML = 'BUY<br><small style="font-size:9px;opacity:.8">' + buyCost().toLocaleString() + '</small>';
    }
  }

  // 所有倍率 ×10 / 恢復
  function applyBuyMults(on) {
    const E = window.engine;
    for (let j = 0; j < E.mults.length; j++) {
      E.mults[j] = +(on ? E.mults[j] * BUY_CONFIG.mult : E.mults[j] / BUY_CONFIG.mult).toFixed(2);
    }
    if (window.state) window.state.mults = E.mults.slice();
  }

  // 按下 BUY：扣款＋購買音效＋按鈕回饋 → 中央「購買成功」提示 → 提示結束才派觸手
  function startBuyBonus() {
    const E = window.engine, S = window.state;
    if (!E || !S) return;
    if (buyFx.active || buyFx.tentacles.length || buyFx.pendingStart) { showToast('Bonus 進行中'); return; }
    const cost = buyCost();   // 價格 = BET × 10
    if (S.balance < cost) { showToast('餘額不足'); return; }
    S.balance -= cost;
    if (window._uiSyncTop) window._uiSyncTop();

    // 1) 購買回饋：音效 + BUY 鈕彈一下
    sfxBuy();
    const bb = document.getElementById('buyBonus');
    if (bb && bb.animate) {
      bb.animate([
        { transform: 'scale(1)' }, { transform: 'scale(1.18)' }, { transform: 'scale(1)' },
      ], { duration: 280, easing: 'ease-out' });
    }

    // 2) 中央大字提示 + 成功音效
    buyFx.pendingStart = true;
    setTimeout(() => {
      showBonusBanner('BONUS ×' + BUY_CONFIG.mult + ' 購買成功！');
      sfxBonusStart();
    }, 220);

    // 3) 提示放完才開始觸手演出
    setTimeout(() => {
      buyFx.pendingStart = false;
      const picks = [];
      let guard = 0;
      while (picks.length < Math.min(BUY_CONFIG.pegs, E.pegs.length) && guard++ < 500) {
        const i = Math.floor(Math.random() * E.pegs.length);
        if (!picks.includes(i) && !(E.pegStates && E.pegStates[i])) picks.push(i);
      }
      const now = performance.now();
      const W = (window.PLINKO_DEVICE && window.PLINKO_DEVICE.W) || 540;
      picks.forEach((idx, k) => {
        const peg = E.pegs[idx];
        const side = peg.x < W / 2 ? 'left' : 'right';
        buyFx.tentacles.push({
          idx: idx,
          px: peg.x, py: peg.y,
          sx: side === 'left' ? E.MARGIN - 26 : W - E.MARGIN + 26,   // 從畫面側邊伸出
          sy: peg.y + (Math.random() * 44 - 22),
          t0: now + k * BUY_CONFIG.staggerMs,
          grabbed: false,
        });
      });
      buyFx.pendingGhosts = [];
      buyFx.binsAtStart = E.bins;
      console.log('[正式版v1] BUY Bonus：觸手出動，目標 ' + picks.length + ' 顆釘');
    }, 220 + BUY_CONFIG.bannerMs);
  }

  // 三次貝茲曲線取點（觸手身體用，跟 V2 同手法）
  function cubicAt(p0, p1, p2, p3, t) {
    const u = 1 - t;
    return u*u*u*p0 + 3*u*u*t*p1 + 3*u*t*t*p2 + t*t*t*p3;
  }

  // 觸手演出：伸向釘子 → 抓住（釘子消失+粒子）→ 縮回；全部完成後啟動效果
  function drawBuyTentacles(ctx, E) {
    if (!buyFx.tentacles.length) return;
    const now = performance.now();
    for (let i = buyFx.tentacles.length - 1; i >= 0; i--) {
      const a = buyFx.tentacles[i];
      const el = now - a.t0;
      if (el < 0) continue;                          // 還沒輪到（錯開出場）
      const T = BUY_CONFIG.tentacleMs;
      const k = el / T;
      if (k > 1.65) { buyFx.tentacles.splice(i, 1); continue; }   // 演出結束
      // 0~1 伸出去，1~1.65 縮回來
      const reach = k <= 1 ? (k * k * (3 - 2 * k)) : Math.max(0, 1 - (k - 1) / 0.65);
      // 抓住瞬間：釘子「破碎」＋小震動＋碎裂音效
      if (k >= 0.92 && !a.grabbed) {
        a.grabbed = true;
        E.pegStates[a.idx] = { type: 'ghosted' };
        buyFx.pendingGhosts.push(a.idx);
        // 破碎效果：燈籠玻璃碎片（亮橘）+ 鐵框碎片（暗紅），帶重力四散
        spawnParts(a.px, a.py, '255,170,60', 9, { speed: 2.4, size: 2.6 });
        spawnParts(a.px, a.py, '140,40,30', 7, { speed: 1.7, size: 2.2 });
        spawnParts(a.px, a.py, '255,255,220', 4, { speed: 3.0, size: 1.4 });  // 火花
        sfxShatter();
        microShake();
      }
      // 控制點（有機的彎曲）
      const cp1x = a.sx + (a.px - a.sx) * 0.3 + Math.sin(now * 0.003 + i) * 14;
      const cp1y = a.sy + Math.sin(now * 0.004 + i * 1.3) * 16;
      const cp2x = a.sx + (a.px - a.sx) * 0.72;
      const cp2y = a.py + Math.sin(now * 0.0035 + i * 0.7) * 10;
      ctx.save();
      ctx.lineCap = 'round';
      // === 觸手身體（2026-06-12 升級版）===
      // 1) 沿主曲線取點，每點疊加「行進波蠕動」（兩組波沿身體跑，根部/尖端擺幅小、中段大）
      const N = 22;
      const pts = [];
      for (let q = 0; q <= N; q++) {
        const t = (q / N) * reach;
        let x = cubicAt(a.sx, cp1x, cp2x, a.px, t);
        let y = cubicAt(a.sy, cp1y, cp2y, a.py, t);
        // 路徑切線 → 法線方向（蠕動沿法線擺）
        const t2 = Math.min(reach, t + 0.04);
        const dx = cubicAt(a.sx, cp1x, cp2x, a.px, t2) - x;
        const dy = cubicAt(a.sy, cp1y, cp2y, a.py, t2) - y;
        const len = Math.hypot(dx, dy) || 1;
        const nx = -dy / len, ny = dx / len;
        const amp = Math.sin((t / Math.max(0.01, reach)) * Math.PI);   // 中段擺最大
        const wig = Math.sin(t * 9 - now * 0.013 + i * 2.1) * 4.6 * amp
                  + Math.sin(t * 17 + now * 0.021 + i) * 2.2 * amp;
        pts.push([x + nx * wig, y + ny * wig, t]);
      }
      // 2) 一段一段畫：寬度從根部粗（13）漸縮到尖端細（1.6），前細後粗的錐形
      //（細修 2026-06-12：觸手加粗 8→13）
      for (let q = 1; q < pts.length; q++) {
        const frac = pts[q][2] / Math.max(0.01, reach);   // 0=根部 1=尖端
        const wBase = 13 * (1 - frac) + 1.6;
        // 外層：暗紅肉身
        ctx.strokeStyle = 'rgba(118,18,28,0.95)';
        ctx.lineWidth = wBase;
        ctx.beginPath(); ctx.moveTo(pts[q-1][0], pts[q-1][1]); ctx.lineTo(pts[q][0], pts[q][1]); ctx.stroke();
        // 內芯：較亮的血色（也跟著變細）
        ctx.strokeStyle = 'rgba(225,70,60,0.55)';
        ctx.lineWidth = Math.max(0.6, wBase * 0.42);
        ctx.beginPath(); ctx.moveTo(pts[q-1][0], pts[q-1][1]); ctx.lineTo(pts[q][0], pts[q][1]); ctx.stroke();
      }
      // 3) 吸盤點：身體下側每隔幾節一顆暗色小圓，增加「噁心」細節
      for (let q = 3; q < pts.length - 2; q += 3) {
        const frac = pts[q][2] / Math.max(0.01, reach);
        const r2 = (13 * (1 - frac) + 1.6) * 0.26;
        if (r2 < 0.8) continue;
        ctx.fillStyle = 'rgba(60,8,14,0.9)';
        ctx.beginPath(); ctx.arc(pts[q][0], pts[q][1] + r2 * 1.1, r2, 0, Math.PI * 2); ctx.fill();
      }
      // 觸手尖端的光效：抓取前端有一顆發亮的能量尖（加法混色）＋沿途灑粒子
      if (k <= 1) {
        const tipX = pts[pts.length - 1][0];
        const tipY = pts[pts.length - 1][1];
        ctx.globalCompositeOperation = 'lighter';
        const tg = ctx.createRadialGradient(tipX, tipY, 0, tipX, tipY, 9);
        tg.addColorStop(0, 'rgba(255,120,90,0.95)');
        tg.addColorStop(1, 'rgba(255,60,40,0)');
        ctx.fillStyle = tg;
        ctx.beginPath(); ctx.arc(tipX, tipY, 9, 0, Math.PI * 2); ctx.fill();
        ctx.globalCompositeOperation = 'source-over';
        if (Math.random() < 0.5) spawnParts(tipX, tipY, '255,90,60', 1, { speed: 0.7, size: 1.3 });
      }
      ctx.restore();
    }
    // 全部觸手收工 → 正式啟動 Bonus
    if (!buyFx.tentacles.length && buyFx.pendingGhosts.length && !buyFx.active) {
      buyFx.active = { ballsLeft: BUY_CONFIG.balls, ghosted: buyFx.pendingGhosts.slice(), bins: buyFx.binsAtStart, ending: false };
      buyFx.pendingGhosts = [];
      applyBuyMults(true);
      setBuyLabel();
      // 啟動提示：畫面中央金色大字（2026-06-12 企劃指定）
      showBonusBanner('倍率 ×' + BUY_CONFIG.mult + '・' + BUY_CONFIG.balls + ' 顆球');
      tone(784, 'sine', 0, 0.2, 0.18); tone(1046, 'sine', 0.1, 0.25, 0.18);
      console.log('[正式版v1] BUY Bonus 啟動：全倍率 ×' + BUY_CONFIG.mult);
    }
  }

  // Bonus 結束：倍率恢復、釘子長回來
  function endBuyBonus() {
    const E = window.engine;
    const a = buyFx.active; if (!a) return;
    if (a.bins === E.bins) {
      applyBuyMults(false);
      a.ghosted.forEach(idx => { delete E.pegStates[idx]; });
    }
    buyFx.active = null;
    setBuyLabel();
    // 結束提示：畫面中央（2026-06-12 企劃指定）
    showBonusBanner('BONUS 結束・倍率恢復');
    tone(659, 'sine', 0, 0.18, 0.15); tone(523, 'sine', 0.1, 0.22, 0.15);
    console.log('[正式版v1] BUY Bonus 結束');
  }

  // 每幀檢查：排數切換取消／10球發完且場上清空 → 結束
  function buyFrameCheck() {
    const E = window.engine;
    if (buyFx.active && buyFx.active.bins !== E.bins) { buyFx.active = null; setBuyLabel(); return; }
    if (buyFx.tentacles.length && buyFx.binsAtStart !== E.bins) { buyFx.tentacles = []; buyFx.pendingGhosts = []; return; }
    if (buyFx.active && buyFx.active.ballsLeft <= 0 && E.balls.length === 0) endBuyBonus();
  }

  // 接管 BUY 按鈕（蓋掉 V2 的「買=發 bonus 球」行為）
  (function () {
    const bb = document.getElementById('buyBonus');
    if (!bb) return;
    bb.onclick = startBuyBonus;
    setBuyLabel();
  })();

  // BET 變動時同步更新 BUY 鈕上的價格（價格=BET×10）
  // 做法：每幀偵測 BET 是否變動，有變才更新按鈕文字（避免每幀寫 DOM）
  let _lastBetSeen = null;
  function syncBuyLabelIfBetChanged() {
    if (buyFx.active) return;
    const bet = window.state ? window.state.bet : null;
    if (bet !== _lastBetSeen) { _lastBetSeen = bet; setBuyLabel(); }
  }

  // Bonus 期間（含演出中）禁止調整 BET（2026-06-12 企劃指定）
  document.addEventListener('click', function (e) {
    const busy = buyFx.active || buyFx.pendingStart || buyFx.tentacles.length;
    if (!busy) return;
    if (e.target.closest('#betMinus,#betPlus')) {
      e.stopPropagation(); e.preventDefault();
      showToast('Bonus 期間無法調整 BET');
    }
  }, true);   // capture 階段攔截，原本的加減注處理不會執行

  // 除錯用（瀏覽器控制台）：
  //   window.V1_DEBUG.fill(格index) → 直接把該格填滿並觸發演出（0起算；中央=jackpotBin）
  //   window.V1_DEBUG.state()       → 查看佇列/演出/加倍狀態
  window.V1_DEBUG = {
    fill(j) { const E = window.engine; const arr = slotProg(E.bins); arr[j] = starGoal(E, j); saveStars(); enqueueBoost(j); },
    state() { return { queue: boost.queue, active: boost.active, anim: boost.anim }; }
  };

  // 演出繪製（閃爍 → 飛星），由得分區繪製每幀呼叫，畫在最上層
  function drawBoostAnim(ctx, E, uniFs, uniStarR) {
    const a = boost.anim; if (!a) return;
    const now = performance.now(), el = now - a.t0;
    const gy = E.gatesY;
    const isC = a.isCenter;
    const cx = isC ? E.jackpotCX : E.binLeftX[a.j] + E.binWidths[a.j] / 2;
    const starY = isC ? gy + 2 : gy + 9;
    const numY = isC ? gy + 38 : gy + 21 + uniFs / 2 + 3;
    const R = isC ? 21 : uniStarR;
    const col = isC ? '#ff5028' : (isYellowSlot(E, a.j) ? '#ffd84a' : '#35d8ff');

    if (a.phase === 'blink') {
      const T = BOOST_CONFIG.blinkMs;
      if (isC) {
        // 中央：華麗變身——金星素材旋轉放大淡入 + 金色光環擴散
        const k = Math.min(1, el / T);
        ctx.save();
        ctx.translate(cx, starY);
        ctx.rotate(Math.sin(el * 0.004) * 0.25);
        const s = R * 2.8 * (0.6 + 0.5 * k);
        ctx.globalAlpha = 0.4 + 0.6 * k;
        if (V1_ASSETS.slot_star) ctx.drawImage(V1_ASSETS.slot_star, -s / 2, -s / 2, s, s);
        else { starPath(ctx, 0, 0, s * 0.42); ctx.fillStyle = '#ffd040'; ctx.fill(); }
        ctx.restore(); ctx.globalAlpha = 1;
        // 擴散光環 ×2
        for (let i = 0; i < 2; i++) {
          const rr = (el * 0.055 + i * 26) % 58 + 8;
          ctx.strokeStyle = `rgba(255,190,60,${Math.max(0, 0.55 - rr / 95)})`;
          ctx.lineWidth = 2;
          ctx.beginPath(); ctx.arc(cx, starY, rr, 0, Math.PI * 2); ctx.stroke();
        }
      } else {
        // 一般格：實心星強烈閃爍
        const blink = Math.sin(el * 0.024) > 0;
        starPath(ctx, cx, starY, R * (1.1 + 0.25 * Math.sin(el * 0.02)));
        ctx.fillStyle = blink ? '#ffffff' : col;
        ctx.shadowColor = col; ctx.shadowBlur = 14;
        ctx.fill(); ctx.shadowBlur = 0;
      }
      if (el >= T) {
        a.phase = 'fly'; a.t0 = now;
        // 飛行開始：該格星星進度歸零（恢復外框）
        const arr = slotProg(E.bins); arr[a.j] = 0; saveStars();
      }
    } else {
      // 飛星：星星飛向倍率數字（緩動），縮小+拖光
      const T = BOOST_CONFIG.flyMs;
      const k = Math.min(1, el / T);
      const ease = k * k * (3 - 2 * k);
      const y = starY + (numY - starY) * ease;
      const s = R * (1.1 - 0.45 * ease);
      ctx.save();
      starPath(ctx, cx, y, s);
      ctx.fillStyle = isC ? '#ffd040' : col;
      ctx.shadowColor = isC ? '#ffb020' : col; ctx.shadowBlur = 16;
      ctx.fill();
      ctx.restore();
      if (k >= 1) { applyBoostNow(a); boost.anim = null; }
    }
  }

  /* ==========================================================
     【新版得分區繪製】
     - 間隔線：紅色發光裂紋（程式畫，高度顏色可調、可隨閃光連動）
     - 小星星：外側黃、內側青（程式畫，格子變窄自動縮小）
     - 中央大獎：金色大星星素材（assets/slot_star.png）+ 6x 金字
     - 倍率數字：依格寬自動縮放 + 暗色底膠囊，窄格也讀得清楚
     - 球落格時（flashGate）該格會發亮
     ========================================================== */

  // 畫五角星路徑（cx,cy=中心，r=外圈半徑）
  function starPath(ctx, cx, cy, r) {
    const inner = r * 0.45;
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const ang = -Math.PI / 2 + i * Math.PI / 5;
      const rr = i % 2 === 0 ? r : inner;
      const x = cx + Math.cos(ang) * rr, y = cy + Math.sin(ang) * rr;
      i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    }
    ctx.closePath();
  }

  // 星形「邊框上的一點」：frac=0~1 繞外框一圈（給環繞光點用）
  function starPerimPoint(cx, cy, r, frac) {
    const inner = r * 0.45;
    const t = ((frac % 1) + 1) % 1 * 10;
    const seg = Math.floor(t), f = t - seg;
    function vert(i) {
      const ang = -Math.PI / 2 + (i % 10) * Math.PI / 5;
      const rr = (i % 2 === 0) ? r : inner;
      return [cx + Math.cos(ang) * rr, cy + Math.sin(ang) * rr];
    }
    const a = vert(seg), b = vert(seg + 1);
    return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
  }

  // 圓角矩形（相容沒有 roundRect 的瀏覽器）
  function rrect(ctx, x, y, w, h, r) {
    if (ctx.roundRect) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); }
    else { ctx.beginPath(); ctx.rect(x, y, w, h); }
  }

  // 間隔線：細緻火焰裂紋（參考設計圖，細而精緻；形狀固定不抖動）
  const CRACK_JITTER = [0, 0.8, -0.7, 0.5, -0.9, 0.4, -0.3, 0];
  function drawCrack(ctx, x, yTop, yBot, seed) {
    const segs = CRACK_JITTER.length - 1;
    // 計算一次折線路徑（中段振幅最大、兩端收尖，像火焰裂縫）
    function tracePath() {
      ctx.beginPath();
      for (let i = 0; i <= segs; i++) {
        const t = i / segs;
        const taper = Math.sin(t * Math.PI);          // 兩端 0、中間 1
        const jx = x + CRACK_JITTER[(i + seed) % CRACK_JITTER.length] * taper * 1.6;
        const y = yTop + (yBot - yTop) * t;
        i === 0 ? ctx.moveTo(jx, y) : ctx.lineTo(jx, y);
      }
    }
    ctx.save();
    ctx.lineCap = 'round';
    // 第1層：外圈柔光（深紅）
    ctx.strokeStyle = 'rgba(220,40,5,0.30)';
    ctx.lineWidth = 2.4;
    ctx.shadowColor = 'rgba(255,60,10,0.7)'; ctx.shadowBlur = 5;
    tracePath(); ctx.stroke();
    ctx.shadowBlur = 0;
    // 第2層：中間橘紅
    ctx.strokeStyle = 'rgba(255,110,30,0.65)';
    ctx.lineWidth = 1.2;
    tracePath(); ctx.stroke();
    // 第3層：亮芯（細、偏金）
    ctx.strokeStyle = 'rgba(255,210,120,0.9)';
    ctx.lineWidth = 0.6;
    tracePath(); ctx.stroke();
    ctx.restore();
  }

  // 星星「由下而上填滿」共用繪製：在星形範圍內，從底部往上填 ratio 比例
  function fillStarBottomUp(ctx, cx, cy, r, ratio, fillStyle) {
    if (ratio <= 0) return;
    ctx.save();
    starPath(ctx, cx, cy, r);
    ctx.clip();                                  // 只在星形內作畫
    const top = cy + r - (2 * r) * Math.min(1, ratio);  // 填滿高度由 ratio 決定
    ctx.fillStyle = fillStyle;
    ctx.fillRect(cx - r - 1, top, r * 2 + 2, 2 * r);
    ctx.restore();
  }

  // 中央大獎格：
  // 平常＝紅色外框星（由下而上填滿）；演出中＝交給 drawBoostAnim 畫變身；
  // 加倍中＝顯示金色素材星 + 30x 金字 + 剩餘球數
  function drawJackpotSlot(ctx, E, fl) {
    const gy = E.gatesY;
    const cx = E.jackpotCX;
    const mergedW = E.binRightX[E.jackpotBin2] - E.binLeftX[E.jackpotBin];
    const R = Math.max(16, Math.min(23, mergedW * 0.75)) * (1 + fl * 0.15);  // 星形外圈半徑
    const cy = gy + 2;                                                        // 星形中心
    const centerAnim   = boost.anim   && boost.anim.bins   === E.bins && boost.anim.isCenter;
    const centerActive = boost.active && boost.active.bins === E.bins && boost.active.isCenter;
    // 命中時的光環
    if (fl > 0) {
      const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, R * 2.4);
      g.addColorStop(0, `rgba(255,80,40,${0.5 * fl})`);
      g.addColorStop(1, 'rgba(255,80,40,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(cx, cy, R * 2.4, 0, Math.PI * 2); ctx.fill();
    }
    if (centerActive) {
      // 加倍進行中：金色素材星（微脈動）
      const pulse = 1 + Math.sin(performance.now() * 0.005) * 0.05;
      const s = R * 2.7 * pulse;
      if (V1_ASSETS.slot_star) ctx.drawImage(V1_ASSETS.slot_star, cx - s / 2, cy - s / 2, s, s);
      else { starPath(ctx, cx, cy, R * 1.1); ctx.fillStyle = '#ffd040'; ctx.fill(); }
    } else if (!centerAnim) {
      // 平常：紅色外框星 + 由下而上填滿
      // （細修 2026-06-12：待機時微微呼吸縮放 + 一顆光點沿外框循環繞行）
      const now = performance.now();
      const breathe = 1 + Math.sin(now * 0.0028) * 0.045;   // 呼吸縮放
      const Rb = R * breathe;
      const prog = slotProg(E.bins)[E.jackpotBin] || 0;
      const ratio = prog / starGoal(E, E.jackpotBin);
      const full = ratio >= 1;
      const fillGrad = ctx.createLinearGradient(cx, cy + Rb, cx, cy - Rb);
      fillGrad.addColorStop(0, 'rgba(255,60,20,0.92)');
      fillGrad.addColorStop(1, 'rgba(255,140,40,0.92)');
      if (V1_ASSETS.star_frame) {
        // 質感版（細修：放大 + 提亮，之前在暗背景上看不見）
        // 1) 常駐的微紅背光：把星框跟後面的怪物分開
        const bgGlow = ctx.createRadialGradient(cx, cy, 2, cx, cy, Rb * 2.1);
        const glowA = full ? (0.40 + Math.sin(now * 0.006) * 0.18) : 0.22;
        bgGlow.addColorStop(0, `rgba(255,60,25,${glowA})`);
        bgGlow.addColorStop(1, 'rgba(255,60,25,0)');
        ctx.fillStyle = bgGlow;
        ctx.beginPath(); ctx.arc(cx, cy, Rb * 2.1, 0, Math.PI * 2); ctx.fill();
        // 2) 進度填充（在框內）
        fillStarBottomUp(ctx, cx, cy, Rb * 0.86, ratio, fillGrad);
        // 3) 雕紋框（放大），邊緣帶紅色外光暈讓星形輪廓清楚（2026-06-12 企劃指定）
        const fs2 = Rb * 3.6;
        ctx.save();
        ctx.shadowColor = 'rgba(255,55,25,0.95)';   // 紅色邊緣外光暈（沿星形輪廓發光）
        ctx.shadowBlur = 12;
        ctx.drawImage(V1_ASSETS.star_frame, cx - fs2 / 2, cy - fs2 / 2, fs2, fs2);
        ctx.restore();
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';   // 疊一次提亮雕紋本體
        ctx.globalAlpha = 0.55;
        ctx.drawImage(V1_ASSETS.star_frame, cx - fs2 / 2, cy - fs2 / 2, fs2, fs2);
        ctx.restore(); ctx.globalAlpha = 1;
      } else {
        // 後備：程式畫的紅框星
        fillStarBottomUp(ctx, cx, cy, Rb, ratio, fillGrad);
        starPath(ctx, cx, cy, Rb);
        ctx.lineWidth = 1.3;
        if (full) {
          const pulse = 0.6 + Math.sin(now * 0.006) * 0.4;
          ctx.strokeStyle = '#ff7040';
          ctx.shadowColor = '#ff5020'; ctx.shadowBlur = 8 * pulse;
        } else {
          ctx.strokeStyle = '#e03418';
        }
        ctx.stroke(); ctx.shadowBlur = 0;
      }
      // 環繞光條：沿星形外框循環繞行（細修 2026-06-12：光條拉長5倍、繞行放慢一半）
      const frac = (now % 5600) / 5600;            // 一圈 5.6 秒（原 2.6 秒）
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      const TRAIL = 16;                            // 光條節數（拖出約 1/3 圈的長尾）
      for (let t = 0; t < TRAIL; t++) {
        const k = t / TRAIL;
        const [px, py] = starPerimPoint(cx, cy, Rb, frac - t * 0.021);
        ctx.fillStyle = `rgba(255,${160 - k * 90},${70 - k * 40},${0.9 * (1 - k)})`;
        ctx.beginPath(); ctx.arc(px, py, 1.9 * (1 - k * 0.7), 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
      // 集星中：星星裡微微噴出紅色粒子
      if (ratio > 0 && !full && Math.random() < 0.06 + ratio * 0.10) {
        spawnParts(cx + (Math.random() - 0.5) * Rb, cy + Rb * 0.4, '255,90,40', 1, { up: true, speed: 0.5, size: 1.5 });
      }
    }
    // （2026-06-12 細修：落格不畫光圈，提示交給粒子效果）
    // 加倍中：剩餘球數提示（小字）
    if (centerActive) {
      ctx.font = '600 9px \'Exo 2\',sans-serif';
      ctx.fillStyle = '#ffd040';
      ctx.fillText('剩' + boost.active.ballsLeft + '球', cx, gy + 56);
    }
    // 6x 大字（Cinzel 金色襯線體 + 金色漸層，跟一般格字體區隔）
    const fs = 26 + fl * 4;
    ctx.font = `700 ${fs}px Cinzel,serif`;
    const grad6 = ctx.createLinearGradient(cx, gy + 22, cx, gy + 46);
    grad6.addColorStop(0, fl > 0 ? '#fff3b0' : '#ffe9a0');
    grad6.addColorStop(0.55, '#ff9a1a');
    grad6.addColorStop(1, '#b85e00');
    ctx.shadowColor = 'rgba(0,0,0,0.9)'; ctx.shadowBlur = 5;
    ctx.fillStyle = grad6;
    ctx.fillText(PlinkoTables.fmt(E.mults[E.jackpotBin]), cx, gy + 44);
    ctx.shadowBlur = 0;
  }

  // 得分區主繪製（掛在 engine.onAfterRender，每幀呼叫）
  function drawOfficialScoreRow(ctx) {
    const E = window.engine;
    if (!E || !E.theme.noScoreRow || !E.binLeftX) return;
    boostFrameCheck();   // 觸發系統的每幀檢查（10球發完恢復、排數切換取消等）
    buyFrameCheck();     // BUY Bonus 的每幀檢查
    syncBuyLabelIfBetChanged();   // BET 變動 → BUY 價格跟著更新
    const gy = E.gatesY;
    ctx.save();
    ctx.textAlign = 'center';

    // 1) 間隔線（跳過合併大獎格中間那條）
    //    2026-06-12 企劃定案：單條紅色細線 + 微光暈，上端延伸到分隔釘（碰點）處
    for (let j = 1; j < E.bins; j++) {
      if (E.jackpotBin2 >= 0 && j === E.jackpotBin2) continue;
      const dx = E.binLeftX[j];
      // 大獎格兩側的線跟著碰點一起抬高（避開中央大星星）
      const isJackpotFlank = E.jackpotBin2 >= 0 && (j === E.jackpotBin || j === E.jackpotBin2 + 1);
      const raise = isJackpotFlank ? (E.params.gateJackpotRaise || 0) : 0;
      const topY = gy - (E.gatePegR * 2 + 1) - 4 - raise;   // 上端＝分隔釘（球的碰點）位置
      const botY = gy + 36;                                  // 下端＝數字下方
      const barW = 1.1;                              // 更細
      ctx.save();
      ctx.fillStyle = 'rgba(255,70,35,0.8)';         // 紅色
      ctx.shadowColor = 'rgba(255,60,20,0.55)';      // 微微紅光暈
      ctx.shadowBlur = 4;
      rrect(ctx, dx - barW / 2, topY, barW, botY - topY, 0.8); ctx.fill();
      ctx.restore();
    }

    // 全排統一字級／星星大小：以「最窄的非大獎格」為基準，視覺整齊
    //（7排最窄33→字約11px；11/13排最窄24~27→字約9px，都讀得清楚）
    let minW = Infinity;
    for (let j = 0; j < E.bins; j++) {
      if (j === E.jackpotBin || j === E.jackpotBin2) continue;
      if (E.binWidths[j] < minW) minW = E.binWidths[j];
    }
    const uniFs = Math.max(9, Math.min(13, minW * 0.34));
    const uniStarR = Math.max(4.5, Math.min(7.5, minW * 0.20));

    // 2) 各格星星 + 倍率數字
    for (let j = 0; j < E.bins; j++) {
      const isJ = j === E.jackpotBin, isJ2 = j === E.jackpotBin2;
      if (isJ2) continue;
      const fl = (E.flashGate === j || (E.jackpotBin2 >= 0 && E.flashGate === E.jackpotBin2 && isJ)) ? E.flashT : 0;
      if (isJ) { drawJackpotSlot(ctx, E, fl); continue; }

      const w = E.binWidths[j];
      const cx = E.binLeftX[j] + w / 2;
      // 配色：倍率 1x 以下＝黃色、1x 以上＝青色（自動適用各排數）
      const col = isYellowSlot(E, j) ? '#ffd84a' : '#35d8ff';

      // 這格是否正在演出／加倍中
      const animHere  = boost.anim   && boost.anim.bins   === E.bins && boost.anim.j   === j;
      const boostHere = boost.active && boost.active.bins === E.bins && boost.active.j === j;

      // 版面（依參考圖）：星星在上、數字在下
      // 正常狀態無光暈，只有落格閃亮（fl>0）時才發光
      // 小星星：空心細框 + 集星進度由下而上填滿（演出中改由 drawBoostAnim 畫）
      if (!animHere) {
        const starR = uniStarR * (1 + fl * 0.55);   // 落格時放大更明顯
        const sProg = slotProg(E.bins)[j] || 0;
        const sRatio = sProg / starGoal(E, j);
        const sFull = sRatio >= 1;
        fillStarBottomUp(ctx, cx, gy + 9, starR, sRatio, col);
        starPath(ctx, cx, gy + 9, starR);
        ctx.lineWidth = fl > 0 ? 1.6 : 0.9;
        ctx.strokeStyle = fl > 0 ? '#ffffff' : col;
        if (fl > 0) { ctx.shadowColor = col; ctx.shadowBlur = 14; }
        else if (sFull) {
          const pulse = 0.5 + Math.sin(performance.now() * 0.006 + j) * 0.5;
          ctx.shadowColor = col; ctx.shadowBlur = 7 * pulse;
        }
        ctx.stroke(); ctx.shadowBlur = 0;
        // （2026-06-12 細修：落格不畫光圈，提示交給粒子效果）
        // 集星中：星星微噴同色粒子
        if (sRatio > 0 && !sFull && Math.random() < 0.04 + sRatio * 0.08) {
          spawnParts(cx + (Math.random() - 0.5) * starR, gy + 9 + starR * 0.4, slotColRGB(E, j), 1, { up: true, speed: 0.45, size: 1.3 });
        }
      }

      // 倍率數字（Exo 2 細版、全排統一字級；2026-06-12 企劃指定：不加暗色底圖）
      // 加倍中：金色發光字 + 剩餘球數
      ctx.font = `400 ${uniFs + 1}px 'Exo 2',sans-serif`;
      const label = PlinkoTables.fmt(E.mults[j]);
      ctx.fillStyle = boostHere ? '#ffe060' : (fl > 0 ? '#ffffff' : col);
      if (fl > 0 || boostHere) { ctx.shadowColor = boostHere ? '#ffb000' : col; ctx.shadowBlur = 7; }
      ctx.fillText(label, cx, gy + 21 + uniFs + 1);
      ctx.shadowBlur = 0;
      if (boostHere) {
        ctx.font = '600 8px \'Exo 2\',sans-serif';
        ctx.fillStyle = '#ffd040';
        ctx.fillText('剩' + boost.active.ballsLeft + '球', cx, gy + 21 + uniFs + 13);
      }
    }

    // 3) 念力漩渦發球器（跟著落球位置移動）
    drawVortex(ctx, E);
    // 3.5) BUY 觸手拔釘演出
    drawBuyTentacles(ctx, E);
    // 3.6) 落石（6x 命中震動時的坑頂碎石）
    updateDrawRocks(ctx);
    // 4) 觸發演出（閃爍→飛星），畫在最上層
    drawBoostAnim(ctx, E, uniFs, uniStarR);
    // 5) 粒子特效（集星噴發、撞釘、落格爆發、漩渦吸入）
    updateDrawParts(ctx);
    ctx.restore();
  }

  /* ----------------------------------------------------------
     【移除 V2 遺留的觸手演出】（2026-06-11 企劃確認：正式版不應有此表演）
     v2-features.js 是 V2 實驗版的特效檔，裡面有兩種觸手：
     1. 「怪物攻擊」：每投 3 球就伸觸手隨機拔/加一顆釘子 → 會影響物理路徑，
        與正式版規格衝突（拔釘只允許發生在 BUY Bonus，見檔頭規格3）
     2. 「環境觸手」：畫面左右兩側一直蠕動的裝飾觸手
     這裡只關掉正式版的，V2 舊版本不受影響。
     注意：v2-features.js 的「多球發射」（球數 x1/x3/x5）功能保留不動。
     ---------------------------------------------------------- */
  if (window.V) {
    // 把「每 N 球攻擊一次」的 N 設成無限大 → 永遠不會觸發怪物攻擊
    window.V.attackEveryN = Infinity;
    window.V.ballsSinceAttack = 0;
  }
  // 取消 V2 掛上的「畫面額外繪製」（環境觸手 + 攻擊觸手的畫圖都在這裡面）
  // 之後步驟3 做 6x 星星特效時，正式版會掛上自己的繪製函式
  if (window.engine) {
    window.engine.onAfterRender = null;
  }
  console.log('[正式版v1] 已移除 V2 觸手演出（怪物攻擊 + 環境觸手）');

  /* ----------------------------------------------------------
     【修正 Play 鈕行為】（2026-06-11 企劃確認）
     正式版流程：
       按 Play ＝ 只代表「遊戲開始」（進入發球模式），不會直接發球
       玩家點擊螢幕 ＝ 才會發球（點一下發一顆，支援球數 x1/x3/x5）
       按紅色停止鈕 ＝ 結束發球模式
     背景說明：V2 特效檔把 Play 鈕改成「按下去馬上發一顆」，
     這裡把它改回 V3 原始流程。自動模式不受影響（Play = 開始/停止自動）。
     ---------------------------------------------------------- */
  (function () {
    const fab = document.getElementById('fab');
    if (!fab) return;
    const v2Handler = fab.onclick;   // 保留 V2 的處理（自動模式要靠它）
    fab.onclick = function (e) {
      // 自動模式：交給原本的處理（開始/停止自動連發）
      if (window.state && window.state.mode === 'auto') {
        if (v2Handler) v2Handler.call(fab, e);
        return;
      }
      // 手動模式：只進入「發球模式」，等玩家點擊螢幕才發球
      if (window._uiEnterActive) window._uiEnterActive();
    };
    console.log('[正式版v1] Play鈕已修正：按下只開始遊戲，點擊螢幕才發球');
  })();

  /* ----------------------------------------------------------
     【修正：發球後提示沒消失】（2026-06-11 企劃回報）
     原因：V2 特效檔搶先攔截了螢幕點擊（發球後就把事件擋下），
     原本負責隱藏「點擊螢幕任意位置發球」提示的程式沒機會執行。
     這裡補一個同步監聽：玩家有效點擊發球時，把提示一起藏起來。
     （下次再按 Play 進入發球模式時，提示會照常重新出現）
     ---------------------------------------------------------- */
  document.getElementById('device').addEventListener('pointerdown', function (e) {
    if (!window.state || !window.state.activeMode) return;                 // 不在發球模式 → 不管
    if (window.__infoOpen) return;                                         // 遊戲說明視窗開啟時 → 不發球
    if (e.target.closest('#dropbar,#stopBtn,#gear,#paramWin,#drawer,#histPanel,#hrail,#buyBonus,#fab,#soundBtn,#volPanel,#lobbyConfirm,#infoBtn,#infoModal')) return; // 點到控制鈕 → 不算發球
    const hint = document.getElementById('tapHint');
    if (hint) { hint.style.animation = 'none'; hint.style.opacity = '0'; } // 隱藏提示
  }, true); // capture 模式：跟 V2 的攔截同層，保證執行得到

  /* ----------------------------------------------------------
     【預留：步驟3 的功能掛載點】
     之後會在這裡加上——
     1. 6x 星星格特效：球落入中央格 → 星星閃亮 + 畫面震動 + 背景怪物紅光
        （掛在 engine.onLand，判斷 bin === engine.jackpotBin）
        ※ 演出可回收 v2-features.js 的觸手動畫（drawAttacks 的貝茲曲線畫法）
     2. BUY 拔釘 Bonus：隨機 ghost 5 顆釘、倒數 10 球、倍率 x10
        ※ 拔釘時用「觸手伸出來拔走釘子」的演出（回收 V2 觸手動畫，
           這是觸手唯一允許出現的時機之一，企劃 2026-06-11 確認＝建議1）
     3. 待機 / 遊戲中雙狀態切換（Play鈕 ⇄ 停止鈕、簡易畫面 ⇄ 完整美術）
     ---------------------------------------------------------- */

  console.log('[正式版v1] v1-official.js 已載入（步驟1：骨架 + 素材系統）');
})();
