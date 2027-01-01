/**
 * app.js
 * 主流程狀態機：
 * - 動態載入 data/catalog.json 與所有集數 JSON（新增集數免改核心程式）
 * - 首頁雙入口（照連載順序闖關／依主題 6 隻貓咪自由挑）
 * - 連續題保護提示（linked_prev）
 * - 五拍標準節奏（intro -> choice -> countdown -> result -> tip）
 * - 環境特效（normal / blackout / dusk）、貓貓動畫、粒子與圖鑑稱號面板
 */

import {
  evaluateTitles,
  exportSaveCode,
  exportSaveJson,
  getProgressSummary,
  getQuestionEndings,
  importSaveBackup,
  isQuestionCleared,
  isQuestionPerfect,
  loadSaveData,
  recordAttempt,
  resetSaveData,
} from "./storage.js";
import {
  initAudio,
  isMuted,
  playBlackout,
  playClick,
  playFlashlightScan,
  playMicrowaveCountdown,
  playMicrowaveDing,
  playPowerCheck,
  playPowerRestore,
  playResultSfx,
  playTimePass,
  playWashBubbles,
  toggleMute,
} from "./audio.js";
import {
  createSafeImage,
  getSvgPreset,
  isSafeAssetPath,
  renderGrid3,
  renderList3,
  renderStepSequence,
} from "./renderers.js";

const state = {
  catalog: null,
  episodes: [],
  allQuestions: [],
  questionById: new Map(),
  catById: new Map(),

  view: "home", // home | serial | topic | quiz
  selectedCatId: "all",
  selectedCatTab: "active", // active | completed
  galleryEpIndex: 0,
  entryMode: "serial", // serial | topic | random
  activeCatOverride: null, // "cat_04" | null
  playQueue: [],
  queueIndex: 0,
  currentQuestion: null,
  phase: "intro", // intro | choice | countdown | result
  activeTimers: [],
  mainAutoDeck: null,
  modalAutoDeck: null,
};

const dom = {
  shell: document.getElementById("app-shell"),
  stageBg: document.getElementById("stage-bg"),
  envOverlay: document.getElementById("env-overlay"),
  topNavLeft: document.getElementById("top-nav-left"),
  btnBack: document.getElementById("btn-back"),
  btnHome: document.getElementById("btn-home"),
  topBrand: document.getElementById("top-brand"),
  btnCollection: document.getElementById("btn-collection"),
  navBadge: document.getElementById("nav-progress-badge"),
  btnMute: document.getElementById("btn-mute"),
  muteIcon: document.getElementById("mute-icon"),
  mainView: document.getElementById("main-view"),
  countdownOverlay: document.getElementById("countdown-overlay"),
  particleLayer: document.getElementById("particle-layer"),
  toastContainer: document.getElementById("toast-container"),
  modalBackdrop: document.getElementById("modal-backdrop"),
  modalSheet: document.getElementById("modal-sheet"),
};

function clearTimers() {
  for (const id of state.activeTimers) {
    window.clearTimeout(id);
  }
  state.activeTimers = [];
}

function schedule(fn, ms) {
  const id = window.setTimeout(fn, ms);
  state.activeTimers.push(id);
  return id;
}

function isComingSoonQuestion(question) {
  return Boolean(question && question.status === "coming_soon");
}

function catImagePath(catCode) {
  if (!catCode) return "assets/cats/cat_04_idle.webp";
  if (catCode.startsWith("assets/")) return catCode;
  return `assets/cats/${catCode}.webp`;
}

function resolveStageCatImage(catCode) {
  if (state.activeCatOverride && typeof catCode === "string" && /^cat_\d+_/.test(catCode)) {
    return catImagePath(catCode.replace(/^cat_\d+_/, `${state.activeCatOverride}_`));
  }
  return catImagePath(catCode);
}

function shuffleQuestions(list) {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function bgImagePath(bgCode) {
  if (!bgCode) return "";
  if (bgCode.startsWith("assets/")) return bgCode;
  return `assets/bg/${bgCode}.webp`;
}

function setStageEnvironment(bgCode = "", envFx = "normal") {
  const path = bgImagePath(bgCode);
  if (path && isSafeAssetPath(path)) {
    dom.stageBg.style.backgroundImage = `url("${path}")`;
    dom.stageBg.classList.add("visible");
  } else {
    dom.stageBg.style.backgroundImage = "";
    dom.stageBg.classList.remove("visible");
  }

  dom.envOverlay.className = "env-overlay";
  dom.shell.classList.remove("theme-dark");

  if (envFx === "blackout") {
    // 重新觸發斷電閃爍動畫
    void dom.envOverlay.offsetWidth;
    dom.envOverlay.classList.add("env-blackout");
    dom.shell.classList.add("theme-dark");
    playBlackout();
  } else if (envFx === "dusk") {
    dom.envOverlay.classList.add("env-dusk");
    dom.shell.classList.add("theme-dark");
  }
}

function restoreBlackoutLight() {
  if (dom.envOverlay.classList.contains("env-blackout")) {
    dom.envOverlay.classList.add("light-restored");
    dom.shell.classList.remove("theme-dark");
    playPowerRestore();
  }
}

function updateTopBar() {
  const summary = getProgressSummary(state.allQuestions);
  dom.navBadge.textContent = `${summary.unlockedEndingsCount}/${summary.totalEndings}`;
  const isHome = state.view === "home";
  const isQuiz = state.view === "quiz";
  dom.topNavLeft.classList.toggle("hidden", isHome);
  dom.btnBack.classList.toggle("hidden", !isQuiz);
  dom.btnHome.classList.toggle("compact", isQuiz);
  dom.topBrand.classList.toggle("hidden", !isHome);

  const muted = isMuted();
  dom.muteIcon.textContent = muted ? "🔇" : "🔊";
  dom.btnMute.setAttribute("aria-pressed", String(muted));
}

/* =========================================================
   粒子特效與稱號解鎖 Toast
   ========================================================= */
function spawnParticles(fxType) {
  dom.particleLayer.replaceChildren();
  const palette = {
    confetti: ["🎉", "✨", "⭐", "🎊", "💛"],
    frost: ["❄️", "🧊", "🐧", "💨"],
    spice: ["🌶️", "🔥", "💥", "💢"],
    burst: ["💥", "🍪", "🔦", "⚡"],
    alert: ["🚨", "🐯", "❗", "⚡"],
    sparkle: ["✨", "🫧", "💧"],
    stink: ["🤢", "💨", "🦠", "😵"],
    sweat: ["💦", "😅", "💧"],
    fire: ["🔥", "⚡", "💥", "🚨"],
  };
  const symbols = palette[fxType];
  if (!symbols) return;

  const count = fxType === "confetti" ? 22 : 16;
  for (let i = 0; i < count; i += 1) {
    const el = document.createElement("span");
    el.className = "particle-item";
    el.textContent = symbols[i % symbols.length];
    el.style.left = `${4 + Math.random() * 90}%`;
    el.style.animationDelay = `${Math.random() * 0.45}s`;
    el.style.setProperty("--dur", `${1.25 + Math.random() * 0.9}s`);
    el.style.setProperty("--dx", `${(Math.random() - 0.5) * 90}px`);
    el.style.setProperty("--rot", `${(Math.random() - 0.5) * 520}deg`);
    dom.particleLayer.appendChild(el);
  }

  schedule(() => {
    dom.particleLayer.replaceChildren();
  }, 2600);
}

function showTitleToast(newTitles) {
  if (!Array.isArray(newTitles) || newTitles.length === 0) return;

  newTitles.forEach((title, idx) => {
    window.setTimeout(() => {
      const toast = document.createElement("button");
      toast.type = "button";
      toast.className = "toast-item";
      toast.setAttribute("aria-label", `關閉通知：${title.name}`);

      const icon = document.createElement("span");
      icon.className = "toast-icon";
      icon.textContent = title.icon || "🏅";

      const body = document.createElement("div");
      body.className = "toast-body";

      const heading = document.createElement("span");
      heading.className = "toast-title";
      heading.textContent =
        title.track === "system"
          ? title.name
          : title.track === "orthodox"
          ? `稱號升級！${title.name}`
          : `解鎖稱號！${title.name}`;

      const desc = document.createElement("span");
      desc.className = "toast-desc";
      desc.textContent = title.desc || "";

      const closeHint = document.createElement("span");
      closeHint.className = "toast-close";
      closeHint.setAttribute("aria-hidden", "true");
      closeHint.textContent = "✕";

      body.append(heading, desc);
      toast.append(icon, body, closeHint);
      dom.toastContainer.appendChild(toast);

      let dismissed = false;
      const dismiss = () => {
        if (dismissed) return;
        dismissed = true;
        toast.classList.add("toast-leaving");
        window.setTimeout(() => toast.remove(), 240);
      };

      toast.addEventListener("click", dismiss);
      window.setTimeout(dismiss, 2400);
    }, idx * 320);
  });
}

/* =========================================================
   視圖 1：首頁雙入口
   ========================================================= */
function renderHome() {
  clearTimers();
  state.view = "home";
  state.currentQuestion = null;
  setStageEnvironment("bg_home", "normal");
  updateTopBar();

  const { currentOrthodox, quirkyStates, summary } = evaluateTitles(
    state.catalog,
    state.allQuestions,
    false
  );
  const unlockedQuirkyCount = quirkyStates.filter((t) => t.unlocked).length;

  const frag = document.createDocumentFragment();

  // Hero 卡片
  const hero = document.createElement("section");
  hero.className = "paper-card home-hero";

  const h1 = document.createElement("h1");
  h1.className = "hero-title";
  const titleBtn = document.createElement("button");
  titleBtn.type = "button";
  titleBtn.className = "hero-title-btn";
  titleBtn.setAttribute("aria-label", `查看正統稱號：${currentOrthodox.name}`);
  titleBtn.textContent = `${currentOrthodox.icon} ${currentOrthodox.name}`;
  titleBtn.addEventListener("click", () => {
    playClick();
    openCollectionModal("titles", "orthodox");
  });
  h1.appendChild(titleBtn);

  // 待機主角貓（嚴格靜止不浮動）
  const catWrap = document.createElement("div");
  catWrap.className = "hero-cat-wrap";
  catWrap.appendChild(
    createSafeImage("assets/cats/cat_04_idle.webp", "總主持灰奶虎斑貓待機坐姿", "cat-still", {
      eager: true,
    })
  );

  hero.append(h1, catWrap);
  frag.appendChild(hero);

  // 雙入口選擇區
  const entryGrid = document.createElement("section");
  entryGrid.className = "entry-grid";

  const allSerialDone =
    state.allQuestions.length > 0 &&
    state.allQuestions.every((q) => isQuestionPerfect(q.id));

  const serialBtn = document.createElement("button");
  serialBtn.type = "button";
  serialBtn.className = `entry-card ${allSerialDone ? "entry-disabled" : "featured"}`.trim();
  serialBtn.disabled = allSerialDone;
  if (allSerialDone) {
    serialBtn.append(
      createEntryIcon("✨"),
      createEntryBody(
        "照連載順序闖關",
        "暫無新連載",
        "目前沒有新連載，敬請期待下一集！（可改從下方依主題挑戰重溫）"
      )
    );
  } else {
    serialBtn.append(
      createEntryIcon("🔥"),
      createEntryBody(
        "照連載順序闖關",
        "推薦新手",
        "從 EP.01 一路追到最新集數"
      ),
      createEntryArrow()
    );
    serialBtn.addEventListener("click", () => {
      playClick();
      renderSerialView();
    });
  }

  const topicBtn = document.createElement("button");
  topicBtn.type = "button";
  topicBtn.className = "entry-card";
  topicBtn.append(
    createEntryIcon("🐱"),
    createEntryBody(
      "依主題挑戰",
      "進度互通",
      "挑選你喜歡的領域與站台貓貓，直接挑戰感興趣的生活題目！"
    ),
    createEntryArrow()
  );
  topicBtn.addEventListener("click", () => {
    playClick();
    renderTopicView();
  });

  entryGrid.append(serialBtn, topicBtn);
  frag.appendChild(entryGrid);

  // 底部進度摘要條（已收集結局／歪樓稱號，雙入口完全互通）
  const strip = document.createElement("div");
  strip.className = "status-strip";

  const stats = [
    {
      val: `${summary.unlockedEndingsCount} / ${summary.totalEndings}`,
      label: "已收集結局",
      onClick: () => openCollectionModal("endings", null),
    },
    {
      val: `${unlockedQuirkyCount} / ${quirkyStates.length}`,
      label: "歪樓稱號",
      onClick: () => openCollectionModal("titles", "quirky"),
    },
  ];
  for (const s of stats) {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "stat-chip stat-chip-btn";
    const v = document.createElement("span");
    v.className = "stat-value";
    v.textContent = s.val;
    const l = document.createElement("span");
    l.className = "stat-label";
    l.textContent = s.label;
    chip.append(v, l);
    chip.addEventListener("click", () => {
      playClick();
      s.onClick();
    });
    strip.appendChild(chip);
  }
  frag.appendChild(strip);

  dom.mainView.replaceChildren(frag);
}

function createEntryIcon(emoji) {
  const el = document.createElement("div");
  el.className = "entry-icon";
  el.textContent = emoji;
  return el;
}

function createEntryBody(titleText, tagText, descText) {
  const body = document.createElement("div");
  body.className = "entry-body";

  const row = document.createElement("div");
  row.className = "entry-title-row";

  const title = document.createElement("span");
  title.className = "entry-title";
  title.textContent = titleText;

  const tag = document.createElement("span");
  tag.className = "tag-pill accent";
  tag.textContent = tagText;

  row.append(title, tag);

  const desc = document.createElement("p");
  desc.className = "entry-desc";
  desc.textContent = descText;

  body.append(row, desc);
  return body;
}

function createEntryArrow() {
  const arr = document.createElement("span");
  arr.className = "entry-arrow";
  arr.setAttribute("aria-hidden", "true");
  arr.textContent = "›";
  return arr;
}

/* =========================================================
   視圖 2：照連載順序闖關
   ========================================================= */
function renderSerialView() {
  clearTimers();
  state.view = "serial";
  state.currentQuestion = null;
  setStageEnvironment("bg_home", "normal");
  updateTopBar();

  const frag = document.createDocumentFragment();

  const nav = document.createElement("div");
  nav.className = "view-nav-header";
  const titlePill = document.createElement("span");
  titlePill.className = "tag-pill accent";
  titlePill.textContent = "🔥 連載順序模式";
  nav.append(titlePill);
  frag.appendChild(nav);

  // 找出尚未達成完美過關的第一題，只顯示其所屬 EP（不顯示後續 EP，且不給跳關）
  const currentIdx = state.allQuestions.findIndex((q) => !isQuestionPerfect(q.id));

  if (currentIdx === -1) {
    const doneCard = document.createElement("section");
    doneCard.className = "paper-card coming-soon-card";

    const badge = document.createElement("span");
    badge.className = "coming-soon-badge";
    badge.textContent = "👑 全數連載已通關";

    const title = document.createElement("h3");
    title.className = "coming-soon-title";
    title.textContent = "目前沒有新連載喔！";

    const desc = document.createElement("p");
    desc.className = "coming-soon-text";
    desc.textContent = "最新集數正在籌備中，歡迎先到「依主題挑戰」或「結局圖鑑」重溫與收集彩蛋結局！";

    const backHomeBtn = document.createElement("button");
    backHomeBtn.type = "button";
    backHomeBtn.className = "btn btn-secondary";
    backHomeBtn.textContent = "🏠 回到首頁";
    backHomeBtn.addEventListener("click", () => {
      playClick();
      renderHome();
    });

    doneCard.append(badge, title, desc, backHomeBtn);
    frag.appendChild(doneCard);
    dom.mainView.replaceChildren(frag);
    return;
  }

  const currentQuestion = state.allQuestions[currentIdx];
  const activeEpisode = state.episodes.find((ep) =>
    ep.questions.some((q) => q.id === currentQuestion.id)
  );

  const epList = document.createElement("div");
  epList.className = "episode-list";

  if (activeEpisode) {
    const card = document.createElement("article");
    card.className = "paper-card episode-card";

    const top = document.createElement("div");
    top.className = "episode-top";

    const thumb = document.createElement("div");
    thumb.className = "episode-thumb";
    thumb.appendChild(
      createSafeImage(activeEpisode.cover_cat, `${activeEpisode.id} 封面貓貓`, "cat-still")
    );

    const meta = document.createElement("div");
    meta.className = "episode-meta";

    const epBadge = document.createElement("span");
    epBadge.className = "tag-pill accent";
    epBadge.textContent = `${activeEpisode.id} · ${activeEpisode.badge || "連載"}`;

    const h2 = document.createElement("h2");
    h2.className = "episode-name";
    h2.textContent = activeEpisode.title;

    const p = document.createElement("p");
    p.className = "episode-sub";
    p.textContent = activeEpisode.subtitle || "";

    meta.append(epBadge, h2, p);
    top.append(thumb, meta);

    const qList = document.createElement("div");
    qList.className = "q-mini-list";

    activeEpisode.questions.forEach((q) => {
      const isComingSoon = isComingSoonQuestion(q);
      const globalIdx = isComingSoon
        ? -1
        : state.allQuestions.findIndex((item) => item.id === q.id);
      const isLocked = !isComingSoon && globalIdx > currentIdx;
      qList.appendChild(
        createQuestionRowButton(q, state.allQuestions, globalIdx, {
          showEpisode: false,
          showSeries: false,
          entryMode: "serial",
          locked: isLocked,
        })
      );
    });

    card.append(top, qList);
    epList.appendChild(card);
  }

  frag.appendChild(epList);
  dom.mainView.replaceChildren(frag);
}

/* =========================================================
   視圖 3：依主題挑戰（第一頁：6 隻貓咪選擇；第二頁：單一貓咪題目頁）
   ========================================================= */
function renderTopicView() {
  clearTimers();
  state.view = "topic";
  state.selectedCatId = null;
  state.currentQuestion = null;
  setStageEnvironment("bg_home", "normal");
  updateTopBar();

  const frag = document.createDocumentFragment();

  const nav = document.createElement("div");
  nav.className = "view-nav-header";
  nav.append(createTagPill("🐱 依主題挑戰", "accent"));
  frag.appendChild(nav);

  // 6 隻貓咪網格（點進單一貓咪進入新頁面）
  const roster = document.createElement("section");
  roster.className = "cat-roster-grid";

  for (const cat of state.catalog.cats || []) {
    const isHostRandom = cat.id === "cat_04";
    const count = state.allQuestions.filter((q) => q.host_cat === cat.id).length;
    const card = document.createElement("button");
    card.type = "button";
    card.className = "cat-filter-card";

    const av = document.createElement("div");
    av.className = "cat-filter-avatar";
    av.appendChild(
      createSafeImage(cat.avatar, cat.name, "cat-still", {
        placeholderLabel: "待補立繪",
        placeholderOnly: cat.avatar_ready === false,
      })
    );

    const nm = document.createElement("span");
    nm.className = "cat-filter-name";
    nm.textContent = cat.short_name || cat.name;

    const ct = document.createElement("span");
    ct.className = "cat-filter-count";
    const cgStatus = getCatEndingCgStatus(cat.id);
    if (cgStatus.unlocked && cat.ending_cg?.img) {
      ct.classList.add("cg-unlocked");
      ct.textContent = "🌟 結局 CG 已解鎖";
    } else if (isHostRandom) {
      const unfinishedHostCount = state.allQuestions.filter(
        (q) => q.host_cat === "cat_04" && !isQuestionPerfect(q.id)
      ).length;
      ct.textContent =
        unfinishedHostCount > 0 ? `${unfinishedHostCount} 題可玩` : "🎲 隨機登場";
    } else {
      ct.textContent = count > 0 ? `${count} 題可玩` : "即將登場";
    }

    card.append(av, nm, ct);
    card.addEventListener("click", () => {
      playClick();
      renderCatTopicDetailView(cat.id, "active");
    });

    roster.appendChild(card);
  }
  frag.appendChild(roster);

  dom.mainView.replaceChildren(frag);
}

function isQuestionAllEndingsUnlocked(question) {
  const save = loadSaveData();
  const endings = getQuestionEndings(question);
  return endings.length > 0 && endings.every((e) => Boolean(save.endings[e.key]));
}

/**
 * 方案 A：共用動態高度自動分頁引擎
 * 先於同幀量測容器剩餘可用高度與各卡片實際高度，塞得下就單頁呈現、會超出需要滑動才自動拆成左右滑動多頁。
 */
function mountAutoPagedDeck(items, hostEl, options = {}) {
  const {
    context = "main",
    columns = 1,
    rowGap = 8,
    gridClass = "gallery-ep-grid",
    itemLabel = "項目",
    formatPageLabel = null,
  } = options;

  let currentPage = 0;

  function computeAvailableHeights() {
    const pagerReserve = 50;
    if (context === "modal") {
      const sheetStyle = window.getComputedStyle(dom.modalSheet);
      const padV =
        (parseFloat(sheetStyle.paddingTop) || 18) + (parseFloat(sheetStyle.paddingBottom) || 20);
      const sheetGap = parseFloat(sheetStyle.rowGap || sheetStyle.gap) || 14;
      const modalMaxH = Math.floor(window.innerHeight * 0.85) - 6;
      const children = Array.from(dom.modalSheet.children);
      let otherH = 0;
      for (const ch of children) {
        if (ch !== hostEl) {
          otherH += ch.getBoundingClientRect().height;
        }
      }
      const chromeH = padV + otherH + sheetGap * Math.max(0, children.length - 1);
      const availableNoPager = Math.max(120, Math.floor(modalMaxH - chromeH));
      const availableWithPager = Math.max(120, availableNoPager - pagerReserve);
      return { availableNoPager, availableWithPager };
    }

    const hostTop = hostEl.getBoundingClientRect().top;
    const cardEl = hostEl.closest(".deck-card") || hostEl;
    const cardPadB = parseFloat(window.getComputedStyle(cardEl).paddingBottom) || 10;
    const availableNoPager = Math.max(140, Math.floor(window.innerHeight - hostTop - cardPadB - 18));
    const availableWithPager = Math.max(140, availableNoPager - pagerReserve);
    return { availableNoPager, availableWithPager };
  }

  function buildPageElement(pageRows) {
    const pageEl = document.createElement("div");
    pageEl.className = "deck-page";
    if (columns === 2) {
      const grid = document.createElement("div");
      grid.className = gridClass;
      for (const row of pageRows) {
        for (const el of row) grid.appendChild(el);
      }
      pageEl.appendChild(grid);
    } else {
      for (const row of pageRows) {
        for (const el of row) pageEl.appendChild(el);
      }
    }
    return pageEl;
  }

  function relayout(targetPage = currentPage) {
    if (!hostEl.isConnected || items.length === 0) return;

    // 步驟 1：先於單頁容器量測每張卡片在當前寬度的真實高度
    const rows = [];
    for (let i = 0; i < items.length; i += columns) {
      rows.push(items.slice(i, i + columns));
    }

    const measureScroller = document.createElement("div");
    measureScroller.className = "deck-scroller";
    measureScroller.appendChild(buildPageElement(rows));
    hostEl.replaceChildren(measureScroller);

    const { availableNoPager, availableWithPager } = computeAvailableHeights();

    const rowHeights = rows.map((row) =>
      Math.ceil(Math.max(...row.map((el) => el.getBoundingClientRect().height || 0)))
    );
    const totalH =
      rowHeights.reduce((acc, h) => acc + h, 0) + rowGap * Math.max(0, rows.length - 1);

    // 單頁塞得下，不出現頁碼列
    if (totalH <= availableNoPager) {
      currentPage = 0;
      return;
    }

    // 步驟 2：依可用高度貪婪裝頁（保底每頁至少 1 列）
    const pages = [];
    let curRows = [];
    let curH = 0;
    for (let i = 0; i < rows.length; i += 1) {
      const rh = rowHeights[i];
      const nextH = curRows.length === 0 ? rh : curH + rowGap + rh;
      if (curRows.length > 0 && nextH > availableWithPager) {
        pages.push(curRows);
        curRows = [rows[i]];
        curH = rh;
      } else {
        curRows.push(rows[i]);
        curH = nextH;
      }
    }
    if (curRows.length > 0) pages.push(curRows);

    if (pages.length <= 1) {
      currentPage = 0;
      return;
    }

    // 步驟 3：建立多頁橫向輪播＋頁碼控制列
    const scroller = document.createElement("div");
    scroller.className = "deck-scroller";
    pages.forEach((pageRows) => {
      scroller.appendChild(buildPageElement(pageRows));
    });

    const pager = document.createElement("div");
    pager.className = "deck-pager";

    const prevBtn = document.createElement("button");
    prevBtn.type = "button";
    prevBtn.className = "deck-arrow-btn";
    prevBtn.setAttribute("aria-label", `上一頁${itemLabel}`);
    prevBtn.textContent = "‹";

    const dotsWrap = document.createElement("div");
    dotsWrap.className = "deck-dots";
    const dotBtns = pages.map((_, idx) => {
      const dot = document.createElement("button");
      dot.type = "button";
      dot.className = `deck-dot ${idx === 0 ? "active" : ""}`.trim();
      dot.setAttribute("aria-label", `第 ${idx + 1} 頁`);
      dot.addEventListener("click", () => {
        playClick();
        goToPage(idx);
      });
      dotsWrap.appendChild(dot);
      return dot;
    });

    const pageNum = document.createElement("span");
    pageNum.className = "deck-page-num";

    const nextBtn = document.createElement("button");
    nextBtn.type = "button";
    nextBtn.className = "deck-arrow-btn";
    nextBtn.setAttribute("aria-label", `下一頁${itemLabel}`);
    nextBtn.textContent = "›";

    function syncPager(pageIdx) {
      currentPage = Math.max(0, Math.min(pages.length - 1, pageIdx));
      dotBtns.forEach((d, idx) => d.classList.toggle("active", idx === currentPage));
      const flatPageItems = pages[currentPage].flat();
      pageNum.textContent = formatPageLabel
        ? formatPageLabel(flatPageItems, currentPage, pages.length)
        : `${currentPage + 1} / ${pages.length}`;
      prevBtn.disabled = currentPage === 0;
      nextBtn.disabled = currentPage === pages.length - 1;
    }

    function goToPage(pageIdx, instant = false) {
      const clamped = Math.max(0, Math.min(pages.length - 1, pageIdx));
      const width = scroller.clientWidth || 1;
      scroller.scrollTo({ left: clamped * width, behavior: instant ? "auto" : "smooth" });
      syncPager(clamped);
    }

    prevBtn.addEventListener("click", () => {
      playClick();
      goToPage(currentPage - 1);
    });

    nextBtn.addEventListener("click", () => {
      playClick();
      goToPage(currentPage + 1);
    });

    let rafPending = false;
    scroller.addEventListener("scroll", () => {
      if (rafPending) return;
      rafPending = true;
      window.requestAnimationFrame(() => {
        rafPending = false;
        const width = scroller.clientWidth || 1;
        const idx = Math.round(scroller.scrollLeft / width);
        if (idx !== currentPage) {
          syncPager(idx);
        }
      });
    });

    pager.append(prevBtn, dotsWrap, pageNum, nextBtn);
    hostEl.replaceChildren(scroller, pager);

    const safeTarget = Math.max(0, Math.min(pages.length - 1, targetPage));
    goToPage(safeTarget, true);
  }

  const controller = { hostEl, relayout };
  if (context === "modal") {
    state.modalAutoDeck = controller;
  } else {
    state.mainAutoDeck = controller;
  }

  relayout(0);
  return controller;
}

/**
 * 準備貓咪主題關卡自動分頁容器（回傳掛載完 DOM 後呼叫的 layout 回呼）
 */
function preparePagedQuestionDeck(questions, queue, hostCard) {
  const deckWrap = document.createElement("div");
  deckWrap.className = "auto-deck-wrap";
  hostCard.appendChild(deckWrap);

  const itemEls = questions.map((q) => {
    const qIdx = queue.findIndex((item) => item.id === q.id);
    return createQuestionRowButton(q, queue, qIdx >= 0 ? qIdx : 0, {
      showEpisode: false,
      showLinkedTag: false,
      entryMode: "topic",
    });
  });

  return () =>
    mountAutoPagedDeck(itemEls, deckWrap, {
      context: "main",
      columns: 1,
      rowGap: 8,
      itemLabel: "關卡",
    });
}

function createRandomCameoButton() {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "q-row-btn random-cameo-btn";

  const avatar = document.createElement("div");
  avatar.className = "random-cameo-avatar";
  avatar.appendChild(
    createSafeImage("assets/cats/cat_04_happy.webp", "總主持虎斑完美通關開心貼圖", "cat-still", {
      eager: true,
    })
  );

  const body = document.createElement("div");
  body.className = "q-row-left";

  const title = document.createElement("span");
  title.className = "q-row-title";
  title.textContent = "隨機客串";

  const tags = document.createElement("div");
  tags.className = "q-row-tags";
  tags.append(createTagPill("總主持虎斑隨機出題代班！", "accent"));

  body.append(title, tags);

  const dice = document.createElement("span");
  dice.className = "random-cameo-dice";
  dice.setAttribute("aria-hidden", "true");
  dice.textContent = "🎲";

  btn.append(avatar, body, dice);
  btn.addEventListener("click", () => {
    playClick();
    const queue = shuffleQuestions(state.allQuestions);
    if (queue.length > 0) {
      tryStartQuestion(queue[0], queue, 0, true, "random");
    }
  });

  return btn;
}

function getCatEndingCgStatus(catId) {
  const catQuestions = state.allQuestions.filter((q) => q.host_cat === catId);
  const completed = catQuestions.filter((q) => isQuestionAllEndingsUnlocked(q)).length;
  const total = catQuestions.length;
  return {
    unlocked: total > 0 && completed === total,
    total,
    completed,
  };
}

let activeCgLightbox = null;
let cgLightboxKeyHandler = null;

function closeCgLightbox() {
  if (cgLightboxKeyHandler) {
    window.removeEventListener("keydown", cgLightboxKeyHandler);
    cgLightboxKeyHandler = null;
  }
  if (activeCgLightbox) {
    activeCgLightbox.remove();
    activeCgLightbox = null;
  }
}

function openCatEndingCgModal(cat) {
  const cg = cat?.ending_cg;
  if (!cg || !cg.img) return;

  closeCgLightbox();

  const backdrop = document.createElement("div");
  backdrop.className = "cg-lightbox-backdrop";
  backdrop.setAttribute("role", "dialog");
  backdrop.setAttribute("aria-modal", "true");
  backdrop.setAttribute("aria-label", cg.title || `${cat.short_name || cat.name} 破關結局 CG`);

  const card = document.createElement("div");
  card.className = "cg-lightbox-card";

  const header = document.createElement("div");
  header.className = "cg-lightbox-header";

  const titleWrap = document.createElement("div");
  titleWrap.className = "cg-lightbox-title-wrap";
  titleWrap.append(createTagPill("✨ 破關結局 CG", "accent"));

  const h3 = document.createElement("h3");
  h3.className = "cg-lightbox-title";
  h3.textContent = cg.title || `${cat.short_name || cat.name} 的破關結局`;
  titleWrap.appendChild(h3);

  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = "icon-btn";
  closeBtn.setAttribute("aria-label", "關閉破關結局 CG 瀏覽");
  closeBtn.textContent = "✕";
  closeBtn.addEventListener("click", () => {
    playClick();
    closeCgLightbox();
  });

  header.append(titleWrap, closeBtn);

  const frame = document.createElement("div");
  frame.className = "cg-lightbox-frame";
  frame.appendChild(
    createSafeImage(cg.img, cg.title || `${cat.name} 破關結局 CG`, "cg-lightbox-img", {
      eager: true,
      placeholderLabel: "結局 CG 待補",
    })
  );

  const caption = document.createElement("p");
  caption.className = "cg-lightbox-caption";
  caption.textContent = cg.caption || "恭喜達成全結局制霸！";

  card.append(header, frame, caption);
  backdrop.appendChild(card);

  backdrop.addEventListener("click", (e) => {
    if (e.target === backdrop) {
      playClick();
      closeCgLightbox();
    }
  });

  cgLightboxKeyHandler = (e) => {
    if (e.key === "Escape") {
      closeCgLightbox();
    }
  };
  window.addEventListener("keydown", cgLightboxKeyHandler);

  document.body.appendChild(backdrop);
  activeCgLightbox = backdrop;
}

function createCatEndingCgSection(selectedCat, catQuestions, completedList, expanded = false) {
  const cg = selectedCat?.ending_cg;
  if (!cg || !cg.img) return null;

  const total = catQuestions.length;
  const completed = completedList.length;
  const unlocked = total > 0 && completed === total;

  if (unlocked) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `paper-card cat-ending-cg-card unlocked ${expanded ? "expanded" : ""}`.trim();
    btn.setAttribute("aria-label", `放大瀏覽破關結局 CG：${cg.title || selectedCat.name}`);

    const thumb = document.createElement("div");
    thumb.className = "cat-ending-cg-thumb";
    thumb.appendChild(
      createSafeImage(cg.img, cg.title || `${selectedCat.name} 破關結局 CG`, "cg-thumb-img", {
        eager: true,
        placeholderLabel: "結局 CG 待補",
      })
    );

    const body = document.createElement("div");
    body.className = "cat-ending-cg-body";

    const badgeRow = document.createElement("div");
    badgeRow.className = "cat-ending-cg-badges";
    badgeRow.append(createTagPill("✨ 破關結局 CG", "ok"), createTagPill("🔍 點擊放大", "accent"));

    const title = document.createElement("div");
    title.className = "cat-ending-cg-title";
    title.textContent = cg.title || `${selectedCat.short_name || selectedCat.name} 破關結局`;

    const desc = document.createElement("p");
    desc.className = "cat-ending-cg-desc";
    desc.textContent = cg.caption || "已達成全結局制霸，點擊欣賞 4:3 完整插畫！";

    body.append(badgeRow, title, desc);
    btn.append(thumb, body);

    btn.addEventListener("click", () => {
      playClick();
      openCatEndingCgModal(selectedCat);
    });
    return btn;
  }

  const card = document.createElement("section");
  card.className = "paper-card cat-ending-cg-card locked";
  card.setAttribute("aria-label", "破關結局 CG 尚未解鎖");

  const lockIcon = document.createElement("div");
  lockIcon.className = "cat-ending-cg-lock-box";
  lockIcon.setAttribute("aria-hidden", "true");
  lockIcon.textContent = "🔒";

  const body = document.createElement("div");
  body.className = "cat-ending-cg-body";

  const title = document.createElement("div");
  title.className = "cat-ending-cg-title";
  title.textContent = "專屬破關結局 CG（未解鎖）";

  const desc = document.createElement("p");
  desc.className = "cat-ending-cg-desc";
  if (total === 0) {
    desc.textContent = "專屬題目籌備中，待題目登場並集齊全結局後就會解鎖溫馨 4:3 CG 喔！";
  } else {
    desc.textContent = `全結局進度 ${completed} / ${total} 題｜集齊本貓全部結局，即可解鎖 4:3 破關 CG！`;
  }

  body.append(title, desc);

  if (total > 0) {
    const bar = document.createElement("div");
    bar.className = "cat-ending-cg-progress";
    const fill = document.createElement("div");
    fill.className = "cat-ending-cg-progress-fill";
    fill.style.width = `${Math.round((completed / total) * 100)}%`;
    bar.appendChild(fill);
    body.appendChild(bar);
  }

  card.append(lockIcon, body);
  return card;
}

function renderCatTopicDetailView(catId, tabMode = "active") {
  clearTimers();
  closeCgLightbox();
  state.view = "topic";
  state.selectedCatId = catId;
  state.selectedCatTab = tabMode;
  state.currentQuestion = null;
  setStageEnvironment("bg_home", "normal");
  updateTopBar();

  const selectedCat = state.catById.get(catId);
  if (!selectedCat) {
    renderTopicView();
    return;
  }

  const isHostCat = catId === "cat_04";
  const catQuestions = state.allQuestions.filter((q) => q.host_cat === catId);
  const allHostPerfect = isHostCat && catQuestions.every((q) => isQuestionPerfect(q.id));
  const completedList = catQuestions.filter((q) => isQuestionAllEndingsUnlocked(q));
  const activeList = catQuestions
    .filter((q) => !isQuestionAllEndingsUnlocked(q))
    .sort((a, b) => Number(isQuestionPerfect(a.id)) - Number(isQuestionPerfect(b.id)));

  const frag = document.createDocumentFragment();

  // 頂部三欄精簡導覽：[← 返回] [🏆 全結局 N] [🐱 貓咪簡稱]
  const nav = document.createElement("div");
  nav.className = "view-nav-header topic-detail-nav";

  if (tabMode === "completed") {
    nav.append(
      createBackButton("← 返回", () => renderCatTopicDetailView(catId, "active")),
      createTagPill("🏆 全結局", "ok"),
      createTagPill(`🐱 ${selectedCat.short_name || selectedCat.name}`, "accent")
    );
  } else {
    nav.append(createBackButton("← 返回", renderTopicView));

    if (catQuestions.length > 0) {
      const compBtn = document.createElement("button");
      compBtn.type = "button";
      compBtn.className = "completed-link-btn";
      compBtn.disabled = completedList.length === 0;
      compBtn.textContent = "🏆 全結局";
      compBtn.setAttribute("aria-label", `查看全結局解鎖關卡，共 ${completedList.length} 題`);
      compBtn.addEventListener("click", () => {
        playClick();
        renderCatTopicDetailView(catId, "completed");
      });
      nav.appendChild(compBtn);
    }

    nav.append(createTagPill(`🐱 ${selectedCat.short_name || selectedCat.name}`, "accent"));
  }
  frag.appendChild(nav);

  // 單貓破關結局 CG 欄位（集齊該貓全部題目之全結局即解鎖；0 題時維持溫柔鎖定提示）
  const isCgExpanded = tabMode === "active" && activeList.length === 0 && catQuestions.length > 0;
  const cgSection = createCatEndingCgSection(selectedCat, catQuestions, completedList, isCgExpanded);
  if (cgSection) {
    frag.appendChild(cgSection);
  }

  state.mainAutoDeck = null;
  let afterMountLayout = null;

  if (catQuestions.length === 0) {
    if (isHostCat) {
      const listCard = document.createElement("section");
      listCard.className = "paper-card deck-card";
      listCard.appendChild(createRandomCameoButton());
      frag.appendChild(listCard);
    } else {
      const soon = document.createElement("section");
      soon.className = "paper-card coming-soon-card";

      const av = document.createElement("div");
      av.className = "coming-soon-avatar";
      av.appendChild(
        createSafeImage(selectedCat.avatar, selectedCat.name, "cat-still", {
          placeholderLabel: "待補立繪",
          placeholderOnly: selectedCat.avatar_ready === false,
        })
      );

      const badge = document.createElement("span");
      badge.className = "coming-soon-badge";
      badge.textContent = "✨ 即將登場 Coming Soon";

      const title = document.createElement("h3");
      title.className = "coming-soon-title";
      title.textContent = `${selectedCat.name} 的專屬題目籌備中！`;

      const desc = document.createElement("p");
      desc.className = "coming-soon-text";
      desc.textContent = `${selectedCat.role}｜${selectedCat.coming_soon_note || "新集數題庫更新後就會自動出現喔！"}`;

      const backCats = document.createElement("button");
      backCats.type = "button";
      backCats.className = "btn btn-secondary";
      backCats.textContent = "🐾 返回選其他貓咪";
      backCats.addEventListener("click", () => {
        playClick();
        renderTopicView();
      });

      soon.append(av, badge, title, desc, backCats);
      frag.appendChild(soon);
    }
  } else if (tabMode === "completed") {
    if (completedList.length === 0) {
      const emptyCard = document.createElement("section");
      emptyCard.className = "paper-card coming-soon-card";
      const t = document.createElement("h3");
      t.className = "coming-soon-title";
      t.textContent = "還沒有全結局解鎖的關卡喔！";
      const d = document.createElement("p");
      d.className = "coming-soon-text";
      d.textContent = "把任一關卡的所有成功與翻車結局都收集齊，就會進駐到這裡！";
      const backBtn = document.createElement("button");
      backBtn.type = "button";
      backBtn.className = "btn btn-secondary";
      backBtn.textContent = "← 回到關卡列表";
      backBtn.addEventListener("click", () => {
        playClick();
        renderCatTopicDetailView(catId, "active");
      });
      emptyCard.append(t, d, backBtn);
      frag.appendChild(emptyCard);
    } else {
      const listCard = document.createElement("section");
      listCard.className = "paper-card deck-card";
      afterMountLayout = preparePagedQuestionDeck(completedList, completedList, listCard);
      frag.appendChild(listCard);
    }
  } else if (activeList.length === 0) {
    if (isHostCat) {
      // 總主持專屬關卡皆已全結局制霸，主畫面顯示「隨機客串」關卡按鈕
      const listCard = document.createElement("section");
      listCard.className = "paper-card deck-card";
      listCard.appendChild(createRandomCameoButton());
      frag.appendChild(listCard);
    } else {
      // 全部關卡都已經全結局制霸
      const doneCard = document.createElement("section");
      doneCard.className = "paper-card coming-soon-card";
      const badge = document.createElement("span");
      badge.className = "coming-soon-badge";
      badge.textContent = "🏆 全結局制霸";
      const t = document.createElement("h3");
      t.className = "coming-soon-title";
      t.textContent = `${selectedCat.short_name || selectedCat.name} 的全部結局都收集完囉！`;
      const d = document.createElement("p");
      d.className = "coming-soon-text";
      d.textContent = "可以點下方按鈕進入全結局殿堂重溫，或回去挑選其他貓咪！";
      const goComp = document.createElement("button");
      goComp.type = "button";
      goComp.className = "btn btn-primary";
      goComp.textContent = "🏆 查看全結局關卡";
      goComp.addEventListener("click", () => {
        playClick();
        renderCatTopicDetailView(catId, "completed");
      });
      doneCard.append(badge, t, d, goComp);
      frag.appendChild(doneCard);
    }
  } else {
    const listCard = document.createElement("section");
    listCard.className = "paper-card deck-card";
    if (allHostPerfect) {
      const cameoWrap = document.createElement("div");
      cameoWrap.className = "random-cameo-slot";
      cameoWrap.appendChild(createRandomCameoButton());
      listCard.appendChild(cameoWrap);
    }
    afterMountLayout = preparePagedQuestionDeck(activeList, activeList, listCard);
    frag.appendChild(listCard);
  }

  dom.mainView.replaceChildren(frag);
  if (afterMountLayout) {
    afterMountLayout();
  }
}

function createBackButton(label, onClick) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "back-link";
  btn.textContent = label;
  btn.addEventListener("click", () => {
    playClick();
    onClick();
  });
  return btn;
}

function createTagPill(text, variant = "") {
  const el = document.createElement("span");
  el.className = `tag-pill ${variant}`.trim();
  el.textContent = text;
  return el;
}

function createQuestionRowButton(question, queue, index, options = {}) {
  const showEpisode = options.showEpisode !== false;
  const showSeries = options.showSeries !== false;
  const showLinkedTag = options.showLinkedTag !== false;
  const entryMode = options.entryMode || "serial";
  const isComingSoon = isComingSoonQuestion(question);
  const isLocked = Boolean(options.locked);
  const isDisabled = isLocked || isComingSoon;
  const save = loadSaveData();
  const endings = isComingSoon ? [] : getQuestionEndings(question);
  const unlockedCount = endings.filter((e) => Boolean(save.endings[e.key])).length;
  const perfect = !isComingSoon && isQuestionPerfect(question.id);
  const cleared = !isComingSoon && isQuestionCleared(question.id);

  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = `q-row-btn ${isComingSoon ? "coming-soon" : isLocked ? "locked" : ""}`.trim();
  btn.disabled = isDisabled;

  const left = document.createElement("div");
  left.className = "q-row-left";

  const title = document.createElement("span");
  title.className = "q-row-title";
  title.textContent = question.scene_title;

  const tags = document.createElement("div");
  tags.className = "q-row-tags";
  if (showEpisode) {
    tags.append(createTagPill(question.episode));
  }
  if (showSeries && question.series) {
    tags.append(createTagPill(`#${question.series}`));
  }
  if (isComingSoon) {
    tags.append(createTagPill("✨ 即將登場", "warn"));
  } else {
    tags.append(createTagPill(`結局 ${unlockedCount}/${endings.length}`));
  }

  if (
    !isComingSoon &&
    showLinkedTag &&
    question.linked_prev &&
    !isQuestionCleared(question.linked_prev)
  ) {
    tags.append(createTagPill(question.linked_prev_label || "建議先玩上集", "warn"));
  }

  left.append(title, tags);

  const status = document.createElement("span");
  status.className = "q-row-status";
  if (isComingSoon) {
    status.textContent = "✨ 即將登場";
    status.style.color = "#9c6817";
  } else if (isLocked) {
    status.textContent = "🔒 待解鎖";
    status.style.color = "#8c7a6b";
  } else if (perfect) {
    status.textContent = "👑 完美";
    status.style.color = "#2f774e";
  } else if (cleared) {
    status.textContent = "✅ 通關";
    status.style.color = "#9c6817";
  } else {
    status.textContent = "▶ 挑戰";
    status.style.color = "#c96432";
  }

  btn.append(left, status);
  if (!isDisabled) {
    btn.addEventListener("click", () => {
      playClick();
      tryStartQuestion(question, queue, index, false, entryMode);
    });
  }

  return btn;
}

/* =========================================================
   連續題保護與進入遊戲五拍節奏
   ========================================================= */
function tryStartQuestion(
  question,
  queue,
  index,
  bypassLinkedWarning = false,
  entryMode = state.entryMode
) {
  const mode = entryMode || "serial";
  if (
    !bypassLinkedWarning &&
    question.linked_prev &&
    !isQuestionCleared(question.linked_prev)
  ) {
    const prevQ = state.questionById.get(question.linked_prev);
    if (prevQ) {
      openLinkedWarningModal(question, prevQ, queue, index, mode);
      return;
    }
  }

  state.view = "quiz";
  state.entryMode = mode;
  if (mode === "topic") {
    state.activeCatOverride = null;
  } else if (mode === "random") {
    state.activeCatOverride = "cat_04";
  } else {
    // 連載入口：約 1/2 機率由總主持虎斑 (cat_04) 登場
    state.activeCatOverride = Math.random() < 0.5 ? "cat_04" : null;
  }

  state.playQueue = queue || [question];
  state.queueIndex = typeof index === "number" ? index : 0;
  state.currentQuestion = question;
  enterIntroPhase();
}

function openLinkedWarningModal(question, prevQ, queue, index, entryMode = "serial") {
  const frag = document.createDocumentFragment();

  const header = document.createElement("div");
  header.className = "modal-header";
  const h3 = document.createElement("h3");
  h3.className = "modal-title";
  h3.textContent = "🔗 連續劇情反轉提醒";
  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = "icon-btn";
  closeBtn.textContent = "✕";
  closeBtn.addEventListener("click", closeModal);
  header.append(h3, closeBtn);

  const msg = document.createElement("p");
  msg.className = "stage-speech";
  msg.style.margin = "0";
  msg.textContent = `這題是「${prevQ.scene_title}」的下集反轉劇情！${question.linked_prev_label || "建議先玩上集"}，笑點跟反轉感會加倍喔！`;

  const goPrevBtn = document.createElement("button");
  goPrevBtn.type = "button";
  goPrevBtn.className = "btn btn-primary";
  goPrevBtn.textContent = `⏪ 先去玩上集：${prevQ.episode}`;
  goPrevBtn.addEventListener("click", () => {
    playClick();
    closeModal();
    const prevIdx = state.allQuestions.findIndex((q) => q.id === prevQ.id);
    tryStartQuestion(prevQ, state.allQuestions, prevIdx, true, entryMode);
  });

  const playAnywayBtn = document.createElement("button");
  playAnywayBtn.type = "button";
  playAnywayBtn.className = "btn btn-secondary";
  playAnywayBtn.textContent = "照樣直接玩這題 ›";
  playAnywayBtn.addEventListener("click", () => {
    playClick();
    closeModal();
    tryStartQuestion(question, queue, index, true, entryMode);
  });

  frag.append(header, msg, goPrevBtn, playAnywayBtn);
  openModal(frag);
}

/* ---------- 舞台視覺區塊（有 scene_img 時並排顯示貓咪＋情境圖；無則維持單貓咪） ---------- */
function createStageVisual(catCode, catAlt, sceneImg, sceneAlt) {
  if (typeof sceneImg === "string" && sceneImg.trim()) {
    const dual = document.createElement("div");
    dual.className = "stage-dual-visuals";

    const catFrame = document.createElement("div");
    catFrame.className = "stage-visual-frame";
    catFrame.appendChild(
      createSafeImage(resolveStageCatImage(catCode), catAlt, "cat-still", { eager: true })
    );

    const sceneFrame = document.createElement("div");
    sceneFrame.className = "stage-visual-frame";
    sceneFrame.appendChild(
      createSafeImage(sceneImg.trim(), sceneAlt || "題目情境圖", "", {
        eager: true,
        placeholderLabel: "情境圖待補",
      })
    );

    dual.append(catFrame, sceneFrame);
    return dual;
  }

  const catBox = document.createElement("div");
  catBox.className = "stage-cat-box";
  catBox.appendChild(
    createSafeImage(resolveStageCatImage(catCode), catAlt, "cat-still", { eager: true })
  );
  return catBox;
}

/* ---------- 第 1 拍：開場 (intro) ---------- */
function enterIntroPhase() {
  clearTimers();
  state.phase = "intro";
  const q = state.currentQuestion;
  setStageEnvironment(q.bg, q.env_fx);
  updateTopBar();

  const frag = document.createDocumentFragment();

  // 若透過直接跳過警告進來，仍保留輕量上集提示橫幅
  if (q.linked_prev && !isQuestionCleared(q.linked_prev)) {
    const prevQ = state.questionById.get(q.linked_prev);
    if (prevQ) {
      const banner = document.createElement("div");
      banner.className = "linked-banner";
      const txt = document.createElement("span");
      txt.textContent = `💡 ${q.linked_prev_label || "建議先玩上集"}`;
      const jump = document.createElement("button");
      jump.type = "button";
      jump.textContent = "先玩上集";
      jump.addEventListener("click", () => {
        playClick();
        const prevIdx = state.allQuestions.findIndex((item) => item.id === prevQ.id);
        tryStartQuestion(prevQ, state.allQuestions, prevIdx, true);
      });
      banner.append(txt, jump);
      frag.appendChild(banner);
    }
  }

  const card = document.createElement("section");
  card.className = "paper-card stage-card phase-intro";

  const title = document.createElement("h2");
  title.className = "stage-scene-title";
  title.textContent = q.scene_title;

  // 嚴格規範：開場待機貓靜止穩坐，禁止上下浮動
  const visualBlock = createStageVisual(q.intro_cat, "貓貓待機坐姿", q.scene_img, q.scene_title);

  const speech = document.createElement("p");
  speech.className = "stage-speech";
  speech.textContent = q.intro_text || q.question;

  const startBtn = document.createElement("button");
  startBtn.type = "button";
  startBtn.className = "btn btn-primary";
  startBtn.textContent = "🐾 幫貓貓出主意！";
  startBtn.addEventListener("click", () => {
    playClick();
    enterChoicePhase();
  });

  card.append(title, visualBlock, speech, startBtn);
  frag.appendChild(card);

  dom.mainView.replaceChildren(frag);
}

/* ---------- 第 2 拍：作答 (choice) ---------- */
function enterChoicePhase() {
  clearTimers();
  state.phase = "choice";
  const q = state.currentQuestion;
  updateTopBar();

  const frag = document.createDocumentFragment();

  const card = document.createElement("section");
  card.className = "paper-card stage-card phase-choice";

  const title = document.createElement("h2");
  title.className = "stage-scene-title";
  title.textContent = q.scene_title;

  // 嚴格規範：思考貓靜止穩坐，禁止上下浮動
  const visualBlock = createStageVisual(q.think_cat, "貓貓托腮思考中", q.scene_img, q.scene_title);

  const speech = document.createElement("p");
  speech.className = "stage-speech";
  speech.textContent = q.question;

  const choiceHost = document.createElement("div");

  const onAnswer = (resultObj) => {
    enterCountdownPhase(resultObj);
  };

  if (q.layout === "grid_3") {
    renderGrid3(q, choiceHost, onAnswer);
  } else if (q.layout === "list_3") {
    renderList3(q, choiceHost, onAnswer);
  } else if (q.layout === "step_sequence") {
    renderStepSequence(q, choiceHost, onAnswer);
  } else {
    renderList3(q, choiceHost, onAnswer);
  }

  card.append(title, visualBlock, speech, choiceHost);
  frag.appendChild(card);

  dom.mainView.replaceChildren(frag);
}

/* ---------- 第 3 拍：倒數／轉場 (countdown) ---------- */
function enterCountdownPhase(resultObj) {
  clearTimers();
  state.phase = "countdown";
  const q = state.currentQuestion;
  const mode = q.countdown || "microwave";

  dom.countdownOverlay.className = "countdown-overlay";
  dom.countdownOverlay.replaceChildren();

  if (mode === "flashlight_scan") {
    dom.countdownOverlay.classList.add("mode-flashlight");
    const beam = document.createElement("div");
    beam.className = "flashlight-beam";

    const box = document.createElement("div");
    box.className = "countdown-box";
    const icon = document.createElement("div");
    icon.className = "countdown-icon";
    icon.textContent = "🔦";
    const num = document.createElement("div");
    num.className = "countdown-num";
    num.textContent = "掃描中…";
    const label = document.createElement("div");
    label.className = "countdown-label";
    label.textContent = "強光手電筒正在左右搜索暗處！";
    box.append(icon, num, label);

    dom.countdownOverlay.append(beam, box);
    playFlashlightScan();

    schedule(() => {
      dom.countdownOverlay.classList.add("hidden");
      enterResultPhase(resultObj);
    }, 1500);
    return;
  }

  const box = document.createElement("div");
  box.className = `countdown-box ${mode === "microwave" ? "microwave-shake" : ""}`.trim();

  const icon = document.createElement("div");
  icon.className = "countdown-icon";
  if (typeof q.countdown_icon === "string" && q.countdown_icon) {
    icon.textContent = q.countdown_icon;
  } else if (mode === "wash_timer") {
    icon.textContent = "🫧";
  } else if (mode === "power_check") {
    icon.textContent = "⚡";
  } else if (mode === "time_pass") {
    icon.textContent = "⏰";
  } else if (mode === "action_timer") {
    icon.textContent = "✨";
  } else {
    const mwSvg = getSvgPreset("microwave_oven");
    if (mwSvg) {
      icon.appendChild(mwSvg);
    } else {
      icon.textContent = "🍱";
    }
  }

  const num = document.createElement("div");
  num.className = "countdown-num";
  num.textContent = "3";

  const label = document.createElement("div");
  label.className = "countdown-label";
  const labelMap = {
    wash_timer: "努力搓洗急救中⋯⋯",
    power_check: "啟動電源開關測試中⋯⋯",
    time_pass: "時間經過確認中⋯⋯",
    action_timer: "努力處理中⋯⋯",
    microwave: "微波爐嗡嗡運轉中⋯⋯",
  };
  label.textContent =
    (typeof q.countdown_label === "string" && q.countdown_label) ||
    labelMap[mode] ||
    labelMap.microwave;

  box.append(icon, num, label);

  if (mode === "wash_timer") {
    const bubbles = document.createElement("div");
    bubbles.className = "bubble-stage";
    for (let i = 0; i < 3; i += 1) {
      const dot = document.createElement("span");
      dot.className = "bubble-dot";
      bubbles.appendChild(dot);
    }
    box.appendChild(bubbles);
    playWashBubbles();
  } else if (mode === "power_check") {
    playPowerCheck();
  } else if (mode === "time_pass" || mode === "action_timer") {
    playTimePass();
  } else {
    playMicrowaveCountdown();
  }

  dom.countdownOverlay.appendChild(box);

  const stepsMap = {
    wash_timer: ["3", "2", "1", "✨"],
    power_check: ["3", "2", "1"],
    time_pass: ["3", "2", "1"],
    action_timer: ["3", "2", "1"],
    microwave: ["3", "2", "1", "叮！"],
  };
  const steps = stepsMap[mode] || stepsMap.microwave;
  steps.forEach((txt, idx) => {
    schedule(() => {
      num.textContent = txt;
      if (idx === steps.length - 1) {
        box.classList.remove("microwave-shake");
        if (mode === "microwave") {
          playMicrowaveDing();
        }
      }
    }, idx * 380);
  });

  schedule(() => {
    dom.countdownOverlay.classList.add("hidden");
    enterResultPhase(resultObj);
  }, steps.length * 380 + 260);
}

/* ---------- 第 4 & 5 拍：揭曉 (result) + 收尾真知識 (tip) ---------- */
function enterResultPhase(resultObj) {
  clearTimers();
  state.phase = "result";
  const q = state.currentQuestion;

  // 停電模式若選對獲救結局，自動移除遮罩恢復明亮
  if (q.env_fx === "blackout" && resultObj.restore_light) {
    restoreBlackoutLight();
  }

  // 寫入進度並檢查稱號解鎖
  const { isNewEnding } = recordAttempt(q.id, resultObj.id, resultObj.result_level);
  const { newlyUnlocked } = evaluateTitles(state.catalog, state.allQuestions, true);
  updateTopBar();

  // 播放結果音效與粒子特效
  playResultSfx(resultObj.result_level, resultObj.fx, Boolean(resultObj.cameo_cat));
  spawnParticles(resultObj.fx);
  showTitleToast(newlyUnlocked);

  const frag = document.createDocumentFragment();

  const card = document.createElement("section");
  const isGoldGlow = resultObj.cat_anim === "celebrate" || resultObj.result_level === "perfect";
  card.className = `paper-card result-card ${isGoldGlow ? "gold-glow" : ""}`.trim();

  // 結果橫幅
  const banner = document.createElement("div");
  banner.className = `result-banner level-${resultObj.result_level}`;

  const levelMeta = {
    perfect: "🌟 完美過關 PERFECT",
    partial: "😅 微妙過關 PARTIAL",
    fail: "💥 貓貓翻車啦 FAIL",
  };
  const lvTag = document.createElement("span");
  lvTag.className = "result-level-tag";
  lvTag.textContent = levelMeta[resultObj.result_level] || "結果揭曉";

  const titleText = document.createElement("span");
  titleText.className = "result-title-text";
  titleText.textContent = resultObj.result_title;

  banner.append(lvTag, titleText);

  // 雙圖卡片（左：貓貓反應圖 + 客串小老虎；右：專屬結果物件圖）
  const dual = document.createElement("div");
  dual.className = "dual-visuals";

  const catFrame = document.createElement("div");
  catFrame.className = "visual-frame";

  let animClass = "";
  if (resultObj.cat_anim === "celebrate") animClass = "anim-celebrate";
  else if (resultObj.cat_anim === "shiver") animClass = "anim-shiver";
  else if (resultObj.cat_anim === "wobble") animClass = "anim-wobble";
  else if (resultObj.cat_anim === "cameo") animClass = "anim-shiver";

  catFrame.appendChild(
    createSafeImage(resolveStageCatImage(resultObj.cat_mood), "貓貓反應表情", animClass, { eager: true })
  );

  // 客串角色側面彈入（例：cat_03_fierce 兇兇抓包小老虎）
  if (resultObj.cameo_cat) {
    const cameoWrap = document.createElement("div");
    cameoWrap.className = "cameo-overlay-cat";
    cameoWrap.appendChild(
      createSafeImage(catImagePath(resultObj.cameo_cat), "客串角色", "", { eager: true })
    );
    const cameoBadge = document.createElement("span");
    cameoBadge.className = "cameo-badge";
    cameoBadge.textContent = resultObj.cameo_label || "🐯 抓包！";
    catFrame.append(cameoWrap, cameoBadge);
  }

  const catCap = document.createElement("span");
  catCap.className = "visual-caption";
  catCap.textContent = "貓貓反應";
  catFrame.appendChild(catCap);

  const resFrame = document.createElement("div");
  resFrame.className = "visual-frame";
  resFrame.appendChild(
    createSafeImage(resultObj.result_img, resultObj.result_title, "", {
      eager: true,
      placeholderLabel: "結果圖待補",
    })
  );
  const resCap = document.createElement("span");
  resCap.className = "visual-caption";
  resCap.textContent = isNewEnding ? "✨ 新結局解鎖" : "結果現場";
  resFrame.appendChild(resCap);

  dual.append(catFrame, resFrame);

  // 情境台詞
  const dialogue = document.createElement("p");
  dialogue.className = "result-dialogue";
  dialogue.textContent = resultObj.dialogue;

  // 第 5 拍：1 句簡短真知識
  const tipBox = document.createElement("div");
  tipBox.className = "tip-box";
  const tipLabel = document.createElement("div");
  tipLabel.className = "tip-label";
  tipLabel.textContent = "💡 貓貓生活真知識";
  const tipText = document.createElement("p");
  tipText.className = "tip-text";
  tipText.textContent = resultObj.tip;
  tipBox.append(tipLabel, tipText);

  // 操作按鈕區（再試別的選項；本題本次或曾達成 perfect 完美過關即顯示往下一關前進）
  const canAdvance = isQuestionPerfect(q.id);
  const retryBtn = document.createElement("button");
  retryBtn.type = "button";
  retryBtn.className = "btn btn-secondary";
  retryBtn.textContent = "🔄 再試別的選項";
  retryBtn.addEventListener("click", () => {
    playClick();
    // 若上一次黑畫面被開燈，重試時恢復原本環境氣氛
    setStageEnvironment(q.bg, q.env_fx);
    enterChoicePhase();
  });

  let actionBlock;
  if (canAdvance) {
    const btnRow = document.createElement("div");
    btnRow.className = "btn-row";

    let nextIdx = -1;
    if (state.entryMode === "topic") {
      const len = state.playQueue.length;
      for (let offset = 1; offset < len; offset += 1) {
        const idx = (state.queueIndex + offset) % len;
        if (!isQuestionPerfect(state.playQueue[idx].id)) {
          nextIdx = idx;
          break;
        }
      }
    } else if (state.queueIndex + 1 < state.playQueue.length) {
      nextIdx = state.queueIndex + 1;
    }

    const nextBtn = document.createElement("button");
    nextBtn.type = "button";
    nextBtn.className = "btn btn-primary";
    if (nextIdx >= 0) {
      nextBtn.textContent = "往下一關前進 ›";
      nextBtn.addEventListener("click", () => {
        playClick();
        tryStartQuestion(state.playQueue[nextIdx], state.playQueue, nextIdx, true, state.entryMode);
      });
    } else if (state.entryMode === "topic") {
      nextBtn.textContent = "🐱 挑別隻貓咪";
      nextBtn.addEventListener("click", () => {
        playClick();
        renderTopicView();
      });
    } else {
      nextBtn.textContent = "🏆 看圖鑑與稱號";
      nextBtn.addEventListener("click", () => {
        playClick();
        openCollectionModal("endings");
      });
    }

    btnRow.append(retryBtn, nextBtn);
    actionBlock = btnRow;
  } else {
    actionBlock = retryBtn;
  }

  // 最下方結局收集（精簡顯示 1/n）
  const save = loadSaveData();
  const qEndings = getQuestionEndings(q);
  const qUnlocked = qEndings.filter((e) => Boolean(save.endings[e.key])).length;
  const meter = document.createElement("div");
  meter.className = "ending-meter";
  meter.textContent = `📖 結局收集 ${qUnlocked}/${qEndings.length}`;

  card.append(banner, dual, dialogue, tipBox, actionBlock, meter);
  frag.appendChild(card);

  dom.mainView.replaceChildren(frag);
}

/* =========================================================
   圖鑑與雙軌稱號 Modal
   ========================================================= */
function openModal(contentFrag) {
  dom.modalSheet.replaceChildren(contentFrag);
  dom.modalBackdrop.classList.remove("hidden");
}

function closeModal() {
  state.modalAutoDeck = null;
  closeDetailPopup();
  dom.modalBackdrop.classList.add("hidden");
  dom.modalSheet.replaceChildren();
}

let activeDetailPopup = null;

function closeDetailPopup() {
  if (activeDetailPopup) {
    activeDetailPopup.remove();
    activeDetailPopup = null;
  }
}

function openDetailPopup(contentFrag) {
  closeDetailPopup();
  const backdrop = document.createElement("div");
  backdrop.className = "detail-popup-backdrop";
  backdrop.setAttribute("role", "dialog");
  backdrop.setAttribute("aria-modal", "true");

  const card = document.createElement("div");
  card.className = "detail-popup-card";
  card.appendChild(contentFrag);

  backdrop.appendChild(card);
  backdrop.addEventListener("click", (e) => {
    if (e.target === backdrop) {
      playClick();
      closeDetailPopup();
    }
  });

  dom.shell.appendChild(backdrop);
  activeDetailPopup = backdrop;
}

function openEndingHintPopup(end) {
  const frag = document.createDocumentFragment();

  const header = document.createElement("div");
  header.className = "modal-header";
  const h4 = document.createElement("h4");
  h4.className = "modal-title";
  h4.textContent = "🐾 貓貓解鎖小提示";
  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = "icon-btn";
  closeBtn.textContent = "✕";
  closeBtn.addEventListener("click", () => {
    playClick();
    closeDetailPopup();
  });
  header.append(h4, closeBtn);

  const targetQ = state.questionById.get(end.questionId);
  const chapter = document.createElement("button");
  chapter.type = "button";
  chapter.className = "detail-chapter-row detail-chapter-btn";
  chapter.setAttribute("aria-label", `前往關卡：${end.sceneTitle || ""}`);

  const chapterMain = document.createElement("div");
  chapterMain.className = "detail-chapter-main";
  if (end.episode) chapterMain.appendChild(createTagPill(end.episode, "accent"));
  if (end.series) chapterMain.appendChild(createTagPill(`#${end.series}`));
  const sceneSpan = document.createElement("span");
  sceneSpan.className = "detail-scene-name";
  sceneSpan.textContent = end.sceneTitle || "";
  chapterMain.appendChild(sceneSpan);

  const arrowSpan = document.createElement("span");
  arrowSpan.className = "detail-chapter-arrow";
  arrowSpan.setAttribute("aria-hidden", "true");
  arrowSpan.textContent = "›";

  chapter.append(chapterMain, arrowSpan);
  chapter.addEventListener("click", () => {
    if (!targetQ) return;
    playClick();
    closeModal();
    const qIdx = state.allQuestions.findIndex((q) => q.id === targetQ.id);
    tryStartQuestion(targetQ, state.allQuestions, qIdx >= 0 ? qIdx : 0);
  });

  const hintBox = document.createElement("div");
  hintBox.className = "detail-hint-box";
  hintBox.textContent = `💡 ${end.unlockHint || "試試看不同的選項或步驟順序吧！"}`;

  const okBtn = document.createElement("button");
  okBtn.type = "button";
  okBtn.className = "btn btn-primary";
  okBtn.textContent = "我知道了！";
  okBtn.addEventListener("click", () => {
    playClick();
    closeDetailPopup();
  });

  frag.append(header, chapter, hintBox, okBtn);
  openDetailPopup(frag);
}

function openEndingDetailPopup(end) {
  const frag = document.createDocumentFragment();

  const header = document.createElement("div");
  header.className = "modal-header";
  const h4 = document.createElement("h4");
  h4.className = "modal-title";
  h4.textContent = "💡 結局詳細說明與原理";
  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = "icon-btn";
  closeBtn.textContent = "✕";
  closeBtn.addEventListener("click", () => {
    playClick();
    closeDetailPopup();
  });
  header.append(h4, closeBtn);

  const titleEl = document.createElement("div");
  titleEl.className = "detail-ending-title";
  titleEl.textContent = end.title;

  const targetQ = state.questionById.get(end.questionId);
  const chapter = document.createElement("button");
  chapter.type = "button";
  chapter.className = "detail-chapter-row detail-chapter-btn";
  chapter.setAttribute("aria-label", `前往關卡：${end.sceneTitle || ""}`);

  const chapterMain = document.createElement("div");
  chapterMain.className = "detail-chapter-main";
  if (end.episode) chapterMain.appendChild(createTagPill(end.episode, "accent"));
  if (end.series) chapterMain.appendChild(createTagPill(`#${end.series}`));
  const sceneSpan = document.createElement("span");
  sceneSpan.className = "detail-scene-name";
  sceneSpan.textContent = end.sceneTitle || "";
  chapterMain.appendChild(sceneSpan);

  const arrowSpan = document.createElement("span");
  arrowSpan.className = "detail-chapter-arrow";
  arrowSpan.setAttribute("aria-hidden", "true");
  arrowSpan.textContent = "›";

  chapter.append(chapterMain, arrowSpan);
  chapter.addEventListener("click", () => {
    if (!targetQ) return;
    playClick();
    closeModal();
    const qIdx = state.allQuestions.findIndex((q) => q.id === targetQ.id);
    tryStartQuestion(targetQ, state.allQuestions, qIdx >= 0 ? qIdx : 0);
  });

  frag.append(header, titleEl, chapter);

  if (end.dialogue) {
    const dlg = document.createElement("p");
    dlg.className = "result-dialogue";
    dlg.textContent = end.dialogue;
    frag.appendChild(dlg);
  }

  if (end.tip) {
    const tipBox = document.createElement("div");
    tipBox.className = "tip-box";
    const tipLabel = document.createElement("div");
    tipLabel.className = "tip-label";
    tipLabel.textContent = "💡 生活真知識原理";
    const tipText = document.createElement("p");
    tipText.className = "tip-text";
    tipText.textContent = end.tip;
    tipBox.append(tipLabel, tipText);
    frag.appendChild(tipBox);
  }

  const okBtn = document.createElement("button");
  okBtn.type = "button";
  okBtn.className = "btn btn-secondary";
  okBtn.textContent = "返回結局圖鑑";
  okBtn.addEventListener("click", () => {
    playClick();
    closeDetailPopup();
  });
  frag.appendChild(okBtn);

  openDetailPopup(frag);
}

function openCollectionModal(activeTab = "titles", titleTrack = null) {
  const { currentOrthodox, orthodoxStates, quirkyStates, summary } = evaluateTitles(
    state.catalog,
    state.allQuestions,
    false
  );

  const frag = document.createDocumentFragment();

  const header = document.createElement("div");
  header.className = "modal-header";
  const h3 = document.createElement("h3");
  h3.className = "modal-title";
  h3.textContent = "📖 圖鑑與雙軌稱號";
  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = "icon-btn";
  closeBtn.textContent = "✕";
  closeBtn.addEventListener("click", closeModal);
  header.append(h3, closeBtn);

  const tabs = document.createElement("div");
  tabs.className = "modal-tabs";

  const tabTitles = document.createElement("button");
  tabTitles.type = "button";
  tabTitles.className = `tab-btn ${activeTab === "titles" ? "active" : ""}`.trim();
  tabTitles.textContent = "🏅 雙軌稱號";
  tabTitles.addEventListener("click", () => {
    playClick();
    openCollectionModal("titles", null);
  });

  const tabEndings = document.createElement("button");
  tabEndings.type = "button";
  tabEndings.className = `tab-btn ${activeTab === "endings" ? "active" : ""}`.trim();
  tabEndings.textContent = `🖼️ 結局圖鑑 (${summary.unlockedEndingsCount}/${summary.totalEndings})`;
  tabEndings.addEventListener("click", () => {
    playClick();
    openCollectionModal("endings", null);
  });

  tabs.append(tabTitles, tabEndings);
  frag.append(header, tabs);

  state.modalAutoDeck = null;
  let afterModalMount = null;

  if (activeTab === "titles") {
    const quirkyFunStates = quirkyStates.filter((t) => (t.category || "quirky") !== "collector");
    const collectorStates = quirkyStates.filter((t) => t.category === "collector");

    if (!titleTrack) {
      // 第一層：兩個獨立按鈕進入下一層
      const orthoUnlocked = orthodoxStates.filter((t) => t.unlocked).length;
      const quirkyUnlocked = quirkyStates.filter((t) => t.unlocked).length;

      const trackWrap = document.createElement("div");
      trackWrap.className = "track-entry-list";

      const orthoBtn = document.createElement("button");
      orthoBtn.type = "button";
      orthoBtn.className = "track-entry-btn";
      orthoBtn.append(
        createEntryIcon(currentOrthodox?.icon || "🏅"),
        createEntryBody(
          "正統稱號（累計完美通關 EP）",
          `${orthoUnlocked}/${orthodoxStates.length}`,
          `目前稱號：${currentOrthodox?.name || "新手貓奴"}・已完成 ${summary.perfectEpisodes} EP`
        ),
        createEntryArrow()
      );
      orthoBtn.addEventListener("click", () => {
        playClick();
        openCollectionModal("titles", "orthodox");
      });

      const quirkyBtn = document.createElement("button");
      quirkyBtn.type = "button";
      quirkyBtn.className = "track-entry-btn";
      quirkyBtn.append(
        createEntryIcon("🎭"),
        createEntryBody(
          "歪樓／收集狂稱號",
          `${quirkyUnlocked}/${quirkyStates.length}`,
          `歪樓彩蛋與跨集全圖鑑收集（已制霸 ${summary.completedEpisodes} EP）`
        ),
        createEntryArrow()
      );
      quirkyBtn.addEventListener("click", () => {
        playClick();
        openCollectionModal("titles", "quirky");
      });

      trackWrap.append(orthoBtn, quirkyBtn);
      frag.appendChild(trackWrap);
    } else if (titleTrack === "quirky") {
      // 第二層：歪樓／收集狂雙分流入口（歪樓 a/b ＋ 收集狂稱號 c/d）
      const subBar = document.createElement("div");
      subBar.className = "view-nav-header";

      const backTrackBtn = document.createElement("button");
      backTrackBtn.type = "button";
      backTrackBtn.className = "back-link";
      backTrackBtn.textContent = "← 返回雙軌稱號";
      backTrackBtn.addEventListener("click", () => {
        playClick();
        openCollectionModal("titles", null);
      });

      subBar.append(backTrackBtn, createTagPill("歪樓／收集狂稱號", "accent"));

      const funUnlocked = quirkyFunStates.filter((t) => t.unlocked).length;
      const colUnlocked = collectorStates.filter((t) => t.unlocked).length;

      const subWrap = document.createElement("div");
      subWrap.className = "track-entry-list";

      const funBtn = document.createElement("button");
      funBtn.type = "button";
      funBtn.className = "track-entry-btn";
      funBtn.append(
        createEntryIcon("🤪"),
        createEntryBody(
          "歪樓稱號",
          `${funUnlocked}/${quirkyFunStates.length}`,
          "單題與組合翻車彩蛋稱號"
        ),
        createEntryArrow()
      );
      funBtn.addEventListener("click", () => {
        playClick();
        openCollectionModal("titles", "quirky_fun");
      });

      const colBtn = document.createElement("button");
      colBtn.type = "button";
      colBtn.className = "track-entry-btn";
      colBtn.append(
        createEntryIcon("🏆"),
        createEntryBody(
          "收集狂稱號",
          `${colUnlocked}/${collectorStates.length}`,
          `跨集累計與 10～40 EP 全圖鑑制霸（已制霸 ${summary.completedEpisodes} EP）`
        ),
        createEntryArrow()
      );
      colBtn.addEventListener("click", () => {
        playClick();
        openCollectionModal("titles", "collector");
      });

      subWrap.append(funBtn, colBtn);
      frag.append(subBar, subWrap);
    } else {
      // 稱號清單層（orthodox / quirky_fun / collector），統一採方案 A 動態高度自動分頁
      const subBar = document.createElement("div");
      subBar.className = "view-nav-header";

      const isSubQuirky = titleTrack === "quirky_fun" || titleTrack === "collector";
      const backTrackBtn = document.createElement("button");
      backTrackBtn.type = "button";
      backTrackBtn.className = "back-link";
      backTrackBtn.textContent = isSubQuirky ? "← 返回上一層" : "← 返回雙軌稱號";
      backTrackBtn.addEventListener("click", () => {
        playClick();
        openCollectionModal("titles", isSubQuirky ? "quirky" : null);
      });

      const headingMap = {
        orthodox: "正統稱號",
        quirky_fun: "歪樓稱號",
        collector: "收集狂稱號",
      };
      const trackHeading = createTagPill(headingMap[titleTrack] || "雙軌稱號", "accent");
      subBar.append(backTrackBtn, trackHeading);

      const deckWrap = document.createElement("div");
      deckWrap.className = "auto-deck-wrap";
      const items =
        titleTrack === "orthodox"
          ? orthodoxStates
          : titleTrack === "collector"
          ? collectorStates
          : quirkyFunStates;
      const itemEls = items.map((t) => createTitleItemRow(t));
      afterModalMount = () =>
        mountAutoPagedDeck(itemEls, deckWrap, {
          context: "modal",
          columns: 1,
          rowGap: 8,
          itemLabel: "稱號",
        });

      frag.append(subBar, deckWrap);
    }
  } else if (typeof titleTrack === "number") {
    afterModalMount = renderEndingGalleryByEpisode(summary, frag, titleTrack);
  } else {
    afterModalMount = renderEndingEpisodeIndex(summary, frag);
  }

  // 底部功能列（左側備份／匯入存檔，右側清除存檔，維持同行零增高）
  const danger = document.createElement("div");
  danger.className = "danger-zone";

  const backupBtn = document.createElement("button");
  backupBtn.type = "button";
  backupBtn.className = "btn-text-backup";
  backupBtn.textContent = "📦 備份／匯入存檔";
  backupBtn.addEventListener("click", () => {
    playClick();
    openBackupPopup(activeTab, titleTrack);
  });

  const resetBtn = document.createElement("button");
  resetBtn.type = "button";
  resetBtn.className = "btn-text-danger";
  resetBtn.textContent = "🗑️ 清除本機遊戲存檔";
  resetBtn.addEventListener("click", () => {
    if (window.confirm("確定要清除所有已解鎖結局與稱號紀錄嗎？")) {
      resetSaveData();
      closeModal();
      renderHome();
    }
  });
  danger.append(backupBtn, resetBtn);
  frag.appendChild(danger);

  openModal(frag);
  if (afterModalMount) {
    afterModalMount();
  }
}

/**
 * 次級彈窗：純前端存檔備份／匯入（繼承碼複製貼上＋.json 檔案下載／選檔）
 */
function openBackupPopup(returnTab = "titles", returnTrack = null) {
  const frag = document.createDocumentFragment();

  const header = document.createElement("div");
  header.className = "detail-popup-header";
  const title = document.createElement("h4");
  title.className = "detail-popup-title";
  title.textContent = "📦 換機備份／匯入存檔";
  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = "icon-btn";
  closeBtn.setAttribute("aria-label", "關閉備份視窗");
  closeBtn.textContent = "✕";
  closeBtn.addEventListener("click", () => {
    playClick();
    closeDetailPopup();
  });
  header.append(title, closeBtn);

  // 區塊 1：匯出給新手機
  const exportSec = document.createElement("div");
  exportSec.className = "backup-section";

  const exportLabel = document.createElement("div");
  exportLabel.className = "backup-label";
  exportLabel.textContent = "1. 匯出目前進度（貼到 LINE Keep 或下載備份檔）";

  const codeBox = document.createElement("textarea");
  codeBox.className = "backup-textarea";
  codeBox.readOnly = true;
  codeBox.rows = 3;
  codeBox.value = exportSaveCode();
  codeBox.setAttribute("aria-label", "目前存檔繼承碼");
  codeBox.addEventListener("click", () => codeBox.select());

  const exportBtns = document.createElement("div");
  exportBtns.className = "btn-row";

  const copyBtn = document.createElement("button");
  copyBtn.type = "button";
  copyBtn.className = "btn btn-primary btn-sm";
  copyBtn.textContent = "📋 複製繼承碼";
  copyBtn.addEventListener("click", async () => {
    playClick();
    const code = codeBox.value;
    let copied = false;
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      try {
        await navigator.clipboard.writeText(code);
        copied = true;
      } catch {
        copied = false;
      }
    }
    if (!copied) {
      codeBox.focus();
      codeBox.select();
      try {
        copied = document.execCommand("copy");
      } catch {
        copied = false;
      }
    }
    setStatus(
      copied ? "✅ 已複製繼承碼！可貼到 LINE Keep 或備忘錄保存。" : "⚠️ 請長按上方框內文字手動複製。",
      copied ? "ok" : "warn"
    );
  });

  const downloadBtn = document.createElement("button");
  downloadBtn.type = "button";
  downloadBtn.className = "btn btn-secondary btn-sm";
  downloadBtn.textContent = "💾 下載 .json";
  downloadBtn.addEventListener("click", () => {
    playClick();
    const jsonText = exportSaveJson();
    const now = new Date();
    const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(
      now.getDate()
    ).padStart(2, "0")}`;
    const blob = new Blob([jsonText], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `cat-life-quiz-backup-${stamp}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatus("💾 已下載備份檔！換手機時點下方「選擇 .json 檔」即可還原。", "ok");
  });

  exportBtns.append(copyBtn, downloadBtn);
  exportSec.append(exportLabel, codeBox, exportBtns);

  // 區塊 2：匯入並合併進度
  const importSec = document.createElement("div");
  importSec.className = "backup-section";

  const importLabel = document.createElement("div");
  importLabel.className = "backup-label";
  importLabel.textContent = "2. 匯入舊手機紀錄（自動與本機進度合併保留）";

  const inputBox = document.createElement("textarea");
  inputBox.className = "backup-textarea";
  inputBox.rows = 3;
  inputBox.placeholder = "貼上 CLQ1:... 繼承碼，或點下方選擇 .json 備份檔";
  inputBox.setAttribute("aria-label", "貼上繼承碼或備份檔內容");

  const fileInput = document.createElement("input");
  fileInput.type = "file";
  fileInput.accept = ".json,.txt,application/json,text/plain";
  fileInput.className = "hidden";

  const importBtns = document.createElement("div");
  importBtns.className = "btn-row";

  const applyBtn = document.createElement("button");
  applyBtn.type = "button";
  applyBtn.className = "btn btn-primary btn-sm";
  applyBtn.textContent = "📥 匯入並還原";

  const fileBtn = document.createElement("button");
  fileBtn.type = "button";
  fileBtn.className = "btn btn-secondary btn-sm";
  fileBtn.textContent = "📂 選擇 .json 檔";

  const statusEl = document.createElement("p");
  statusEl.className = "backup-status hidden";

  function setStatus(msg, tone = "ok") {
    statusEl.textContent = msg;
    statusEl.className = `backup-status tone-${tone}`;
  }

  function handleImportText(rawText) {
    const res = importSaveBackup(rawText, "merge");
    if (!res.ok) {
      setStatus(`❌ ${res.error}`, "fail");
      return;
    }

    evaluateTitles(state.catalog, state.allQuestions, true);
    updateTopBar();
    if (state.view === "home") {
      renderHome();
    } else if (state.view === "serial") {
      renderSerialView();
    } else if (state.view === "topic") {
      if (state.selectedCatId) {
        renderCatTopicDetailView(state.selectedCatId, state.selectedCatTab || "active");
      } else {
        renderTopicView();
      }
    }

    // 關閉備份次級彈窗並重繪圖鑑彈窗，立刻顯示還原後的進度與稱號
    closeDetailPopup();
    openCollectionModal(returnTab, returnTrack);
    showTitleToast([
      {
        track: "system",
        icon: "📦",
        name: `存檔匯入成功（已解鎖 ${res.totalEndings} 結局）`,
        desc: res.addedEndings > 0 ? `本次新增匯入 ${res.addedEndings} 個結局紀錄` : "已與本機進度完成合併",
      },
    ]);
  }

  applyBtn.addEventListener("click", () => {
    playClick();
    handleImportText(inputBox.value);
  });

  fileBtn.addEventListener("click", () => {
    playClick();
    fileInput.value = "";
    fileInput.click();
  });

  fileInput.addEventListener("change", () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    if (file.size > 65536) {
      setStatus("❌ 檔案超過 64 KB 上限，請確認是否選錯檔案。", "fail");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      handleImportText(String(reader.result || ""));
    };
    reader.onerror = () => {
      setStatus("❌ 讀取檔案失敗，請重試。", "fail");
    };
    reader.readAsText(file, "utf-8");
  });

  importBtns.append(applyBtn, fileBtn);
  importSec.append(importLabel, inputBox, fileInput, importBtns);

  frag.append(header, exportSec, importSec, statusEl);
  openDetailPopup(frag);
}

function createEndingCard(end, unlocked) {
  const card = document.createElement("div");
  card.className = `ending-card ${unlocked ? "clickable" : "locked"}`.trim();

  const thumb = document.createElement("div");
  thumb.className = "ending-thumb";
  if (unlocked) {
    thumb.appendChild(createSafeImage(end.img, end.title));
  } else {
    thumb.textContent = "❓";
  }

  const title = document.createElement("span");
  title.className = "ending-card-title";
  title.textContent = unlocked ? end.title : "尚未解鎖結局";

  card.append(thumb, title);

  if (unlocked) {
    card.setAttribute("role", "button");
    card.setAttribute("tabindex", "0");
    card.setAttribute("aria-label", `查看「${end.title}」詳細原理`);
    const openDetail = () => {
      playClick();
      openEndingDetailPopup(end);
    };
    card.addEventListener("click", openDetail);
    card.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        openDetail();
      }
    });
  } else if (end.unlockHint) {
    const pawBtn = document.createElement("button");
    pawBtn.type = "button";
    pawBtn.className = "ending-paw-btn";
    pawBtn.setAttribute("aria-label", "查看解鎖方向提示");
    pawBtn.title = "點我看貓貓提示";
    pawBtn.textContent = "🐾";
    pawBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      playClick();
      openEndingHintPopup(end);
    });
    card.appendChild(pawBtn);
  }

  return card;
}

function buildEpisodeGalleryPages(summary) {
  return state.episodes.map((ep, globalIdx) => {
    const playableQs = (ep.questions || []).filter((q) => !isComingSoonQuestion(q));
    const endings = playableQs.flatMap((q) => getQuestionEndings(q));
    const unlockedCount = endings.filter((e) => Boolean(summary.endingsMap[e.key])).length;
    const isComingSoon = ep.status === "coming_soon" || endings.length === 0;
    return {
      globalIdx,
      id: ep.id,
      title: ep.title,
      endings,
      unlockedCount,
      isComingSoon,
    };
  });
}

/**
 * 結局圖鑑第一層：EP 雙欄總覽（採方案 A 依彈窗可用高度自動分頁）
 */
function renderEndingEpisodeIndex(summary, frag) {
  const epPages = buildEpisodeGalleryPages(summary);
  if (epPages.length === 0) return null;

  const deckWrap = document.createElement("div");
  deckWrap.className = "auto-deck-wrap";

  const cardEls = epPages.map((ep) => {
    const isAll = !ep.isComingSoon && ep.endings.length > 0 && ep.unlockedCount === ep.endings.length;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `gallery-ep-card ${ep.isComingSoon ? "coming-soon" : isAll ? "all-clear" : ""}`.trim();
    btn.disabled = ep.isComingSoon;
    btn.dataset.epId = ep.id;

    const topRow = document.createElement("div");
    topRow.className = "gallery-ep-card-top";

    const idEl = document.createElement("span");
    idEl.className = "gallery-ep-card-id";
    idEl.textContent = ep.id;

    const countEl = document.createElement("span");
    countEl.className = `gallery-ep-card-count ${isAll ? "done" : ep.isComingSoon ? "soon" : ""}`.trim();
    countEl.textContent = ep.isComingSoon
      ? "即將登場"
      : isAll
      ? `${ep.unlockedCount}/${ep.endings.length} ✓`
      : `${ep.unlockedCount}/${ep.endings.length}`;

    topRow.append(idEl, countEl);

    const titleEl = document.createElement("span");
    titleEl.className = "gallery-ep-card-title";
    titleEl.textContent = ep.title;

    btn.append(topRow, titleEl);
    if (!ep.isComingSoon) {
      btn.addEventListener("click", () => {
        playClick();
        openCollectionModal("endings", ep.globalIdx);
      });
    }
    return btn;
  });

  frag.appendChild(deckWrap);

  return () =>
    mountAutoPagedDeck(cardEls, deckWrap, {
      context: "modal",
      columns: 2,
      rowGap: 8,
      itemLabel: "集數",
      formatPageLabel: (pageEls, pageIdx, totalPages) => {
        const firstId = pageEls[0]?.dataset?.epId || "";
        const lastId = pageEls[pageEls.length - 1]?.dataset?.epId || "";
        const range = firstId && lastId && firstId !== lastId ? `${firstId}～${lastId}` : firstId;
        return range ? `${range} · ${pageIdx + 1}/${totalPages}` : `${pageIdx + 1} / ${totalPages}`;
      },
    });
}

/**
 * 結局圖鑑第二層：單一 EP 結局縮圖（移除內層 EP 膠囊，改採方案 A 動態高度自動分頁）
 */
function renderEndingGalleryByEpisode(summary, frag, selectedEpIndex = 0) {
  const allEpPages = buildEpisodeGalleryPages(summary);
  if (allEpPages.length === 0) return null;

  const safeGlobalIdx = Math.max(0, Math.min(allEpPages.length - 1, selectedEpIndex));
  const ep = allEpPages[safeGlobalIdx];
  state.galleryEpIndex = ep.globalIdx;

  // 第二層頂部導覽：返回集數總覽 ＋ 本集進度標籤
  const subBar = document.createElement("div");
  subBar.className = "view-nav-header gallery-sub-bar";

  const backBtn = document.createElement("button");
  backBtn.type = "button";
  backBtn.className = "back-link";
  backBtn.textContent = "← 返回集數";
  backBtn.addEventListener("click", () => {
    playClick();
    openCollectionModal("endings", null);
  });

  const progressPill = createTagPill(`${ep.id} · ${ep.unlockedCount}/${ep.endings.length}`, "accent");
  subBar.append(backBtn, progressPill);

  const deckWrap = document.createElement("div");
  deckWrap.className = "auto-deck-wrap";

  const cardEls = ep.endings.map((end) =>
    createEndingCard(end, Boolean(summary.endingsMap[end.key]))
  );

  frag.append(subBar, deckWrap);

  return () =>
    mountAutoPagedDeck(cardEls, deckWrap, {
      context: "modal",
      columns: 2,
      rowGap: 10,
      gridClass: "ending-grid",
      itemLabel: "結局",
    });
}

function createTitleItemRow(title) {
  const row = document.createElement("div");
  row.className = `title-item ${title.unlocked ? "unlocked" : "locked"}`.trim();

  const icon = document.createElement("span");
  icon.className = "title-item-icon";
  icon.textContent = title.unlocked ? title.icon : "🔒";

  const info = document.createElement("div");
  info.className = "title-item-info";

  const name = document.createElement("span");
  name.className = "title-item-name";
  name.textContent = title.name;

  const desc = document.createElement("span");
  desc.className = "title-item-desc";
  desc.textContent = title.desc;

  info.append(name, desc);

  const badgeText = title.unlocked ? "已解鎖" : title.progressText || "未解鎖";
  const badge = createTagPill(badgeText, title.unlocked ? "ok" : "");
  row.append(icon, info, badge);
  return row;
}

/* =========================================================
   啟動初始化：動態載入 catalog.json 與所有集數 JSON
   ========================================================= */
async function fetchJson(url) {
  const res = await fetch(url, { cache: "no-cache" });
  if (!res.ok) {
    throw new Error(`無法載入 ${url} (HTTP ${res.status})`);
  }
  return res.json();
}

async function bootstrapApp() {
  // 綁定頂部按鈕
  dom.btnBack.addEventListener("click", () => {
    playClick();
    if (state.entryMode === "topic" && state.selectedCatId) {
      renderCatTopicDetailView(state.selectedCatId, state.selectedCatTab || "active");
    } else if (state.entryMode === "random") {
      renderCatTopicDetailView("cat_04", "active");
    } else {
      renderSerialView();
    }
  });

  dom.btnHome.addEventListener("click", () => {
    playClick();
    renderHome();
  });

  dom.btnCollection.addEventListener("click", () => {
    playClick();
    openCollectionModal("titles");
  });

  dom.btnMute.addEventListener("click", () => {
    toggleMute();
    updateTopBar();
  });

  dom.modalBackdrop.addEventListener("click", (e) => {
    if (e.target === dom.modalBackdrop) {
      closeModal();
    }
  });

  // 視窗縮放／手機旋轉時重新計算自動分頁（180ms 防抖）
  let resizeTimer = null;
  window.addEventListener("resize", () => {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => {
      if (state.modalAutoDeck && !dom.modalBackdrop.classList.contains("hidden")) {
        state.modalAutoDeck.relayout();
      } else if (state.mainAutoDeck && state.mainAutoDeck.hostEl.isConnected) {
        state.mainAutoDeck.relayout();
      }
    }, 180);
  });

  // 首次互動解鎖 Web Audio
  window.addEventListener("pointerdown", () => initAudio(), { once: true });

  try {
    const catalog = await fetchJson("data/catalog.json");
    state.catalog = catalog;

    for (const cat of catalog.cats || []) {
      state.catById.set(cat.id, cat);
    }

    const epPromises = (catalog.episodes || []).map(async (epMeta) => {
      const epData = await fetchJson(epMeta.file);
      const questions = (epData.questions || []).map((q) => ({
        ...q,
        episode: epData.episode || epMeta.id,
        episodeTitle: epData.title || epMeta.title,
      }));
      return {
        ...epMeta,
        title: epData.title || epMeta.title,
        questions,
      };
    });

    state.episodes = await Promise.all(epPromises);
    state.allQuestions = state.episodes.flatMap((ep) =>
      ep.questions.filter((q) => !isComingSoonQuestion(q))
    );
    state.questionById = new Map(state.allQuestions.map((q) => [q.id, q]));

    renderHome();
  } catch (err) {
    const errCard = document.createElement("section");
    errCard.className = "paper-card";
    const h2 = document.createElement("h2");
    h2.className = "section-title";
    h2.textContent = "😿 題庫載入失敗";
    const p = document.createElement("p");
    p.className = "section-sub";
    p.textContent = `請透過本機 HTTP 伺服器或 GitHub Pages 開啟本頁（瀏覽器不允許 file:// 直接讀取 JSON）。詳細資訊：${err.message}`;
    errCard.append(h2, p);
    dom.mainView.replaceChildren(errCard);
  }
}

bootstrapApp();
