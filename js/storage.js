/**
 * storage.js
 * 管理 localStorage 進度、結局圖鑑與雙軌稱號（兩大入口完全互通）。
 * 以 question_id 與 ending_id 為鍵值，確保未來擴充題庫不遺失舊紀錄。
 */

const SAVE_KEY = "cat_life_quiz_save_v1";
const MUTE_KEY = "cat_life_quiz_mute_v1";

let memoryFallback = null;

function createEmptySave() {
  return {
    version: 1,
    attempts: 0,
    questions: {}, // { [questionId]: { cleared: bool, perfect: bool, attempts: number, lastEnding: string } }
    endings: {},   // { ["qId:endingId"]: { unlockedAt: number, level: string } }
    unlockedTitles: ["rookie"], // 已通知過的稱號 ID
  };
}

function normalizeSave(raw) {
  const base = createEmptySave();
  if (!raw || typeof raw !== "object") return base;

  if (typeof raw.attempts === "number" && Number.isFinite(raw.attempts)) {
    base.attempts = raw.attempts;
  }
  if (raw.questions && typeof raw.questions === "object" && !Array.isArray(raw.questions)) {
    base.questions = raw.questions;
  }
  if (raw.endings && typeof raw.endings === "object" && !Array.isArray(raw.endings)) {
    base.endings = raw.endings;
  }
  if (Array.isArray(raw.unlockedTitles)) {
    base.unlockedTitles = raw.unlockedTitles.filter((id) => typeof id === "string");
    if (!base.unlockedTitles.includes("rookie")) {
      base.unlockedTitles.unshift("rookie");
    }
  }
  return base;
}

export function loadSaveData() {
  try {
    const text = window.localStorage.getItem(SAVE_KEY);
    if (!text) {
      return memoryFallback ? normalizeSave(memoryFallback) : createEmptySave();
    }
    const parsed = JSON.parse(text);
    const normalized = normalizeSave(parsed);
    memoryFallback = normalized;
    return normalized;
  } catch {
    return memoryFallback ? normalizeSave(memoryFallback) : createEmptySave();
  }
}

export function saveData(data) {
  const normalized = normalizeSave(data);
  memoryFallback = normalized;
  try {
    window.localStorage.setItem(SAVE_KEY, JSON.stringify(normalized));
  } catch {
    // 隱私模式或空間不足時自動降級使用記憶體暫存
  }
  return normalized;
}

export function resetSaveData() {
  const fresh = createEmptySave();
  memoryFallback = fresh;
  try {
    window.localStorage.removeItem(SAVE_KEY);
  } catch {
    // ignore
  }
  return fresh;
}

export function loadMutePref() {
  try {
    return window.localStorage.getItem(MUTE_KEY) === "1";
  } catch {
    return false;
  }
}

export function saveMutePref(muted) {
  try {
    window.localStorage.setItem(MUTE_KEY, muted ? "1" : "0");
  } catch {
    // ignore
  }
}

export function makeEndingKey(questionId, endingId) {
  return `${questionId}:${endingId}`;
}

/**
 * 取得某題所有可收集的結局清單
 */
export function getQuestionEndings(question) {
  if (question.layout === "step_sequence" && question.endings) {
    return Object.entries(question.endings).map(([keyId, e]) => {
      const endingId = e.id || keyId;
      return {
        endingId,
        key: makeEndingKey(question.id, endingId),
        title: e.result_title,
        level: e.result_level,
        img: e.result_img,
        dialogue: e.dialogue || "",
        tip: e.tip || "",
        questionId: question.id,
        episode: question.episode || "",
        series: question.series || "",
        cameoCat: e.cameo_cat || null,
        sceneTitle: question.scene_title,
        unlockHint: e.unlock_hint || "",
      };
    });
  }
  return (question.options || []).map((opt) => ({
    endingId: opt.id,
    key: makeEndingKey(question.id, opt.id),
    title: opt.result_title,
    level: opt.result_level,
    img: opt.result_img,
    dialogue: opt.dialogue || "",
    tip: opt.tip || "",
    questionId: question.id,
    episode: question.episode || "",
    series: question.series || "",
    cameoCat: opt.cameo_cat || null,
    sceneTitle: question.scene_title,
    unlockHint: opt.unlock_hint || "",
  }));
}

/**
 * 記錄一次作答並回傳是否解鎖新結局
 */
export function recordAttempt(questionId, endingId, resultLevel) {
  const data = loadSaveData();
  data.attempts += 1;

  const qRec = data.questions[questionId] || {
    cleared: false,
    perfect: false,
    attempts: 0,
    lastEnding: null,
  };
  qRec.attempts += 1;
  qRec.lastEnding = endingId;
  if (resultLevel === "perfect" || resultLevel === "partial") {
    qRec.cleared = true;
  }
  if (resultLevel === "perfect") {
    qRec.perfect = true;
  }
  data.questions[questionId] = qRec;

  const endingKey = makeEndingKey(questionId, endingId);
  const isNewEnding = !data.endings[endingKey];
  if (isNewEnding) {
    data.endings[endingKey] = {
      unlockedAt: Date.now(),
      level: resultLevel,
    };
  }

  saveData(data);
  return { save: data, isNewEnding, endingKey };
}

export function isQuestionCleared(questionId) {
  const data = loadSaveData();
  return Boolean(data.questions[questionId]?.cleared);
}

export function isQuestionPerfect(questionId) {
  const data = loadSaveData();
  return Boolean(data.questions[questionId]?.perfect);
}

export function getProgressSummary(allQuestions) {
  const data = loadSaveData();
  const allEndings = allQuestions.flatMap((q) => getQuestionEndings(q));
  const unlockedEndings = allEndings.filter((e) => Boolean(data.endings[e.key]));

  let clearedQuestions = 0;
  let perfectQuestions = 0;
  const episodeMap = new Map();
  for (const q of allQuestions) {
    if (data.questions[q.id]?.cleared) clearedQuestions += 1;
    if (data.questions[q.id]?.perfect) perfectQuestions += 1;
    const epKey = q.episode || "EP.01";
    if (!episodeMap.has(epKey)) episodeMap.set(epKey, []);
    episodeMap.get(epKey).push(q);
  }

  let perfectEpisodes = 0;
  let completedEpisodes = 0;
  const completedEpisodeSet = new Set();
  for (const [epKey, qs] of episodeMap.entries()) {
    if (qs.length === 0) continue;
    if (qs.every((q) => Boolean(data.questions[q.id]?.perfect))) {
      perfectEpisodes += 1;
    }
    if (
      qs.every((q) => {
        const es = getQuestionEndings(q);
        return es.length > 0 && es.every((e) => Boolean(data.endings[e.key]));
      })
    ) {
      completedEpisodes += 1;
      completedEpisodeSet.add(epKey);
    }
  }

  return {
    totalQuestions: allQuestions.length,
    clearedQuestions,
    perfectQuestions,
    totalEpisodes: episodeMap.size,
    perfectEpisodes,
    completedEpisodes,
    completedEpisodeSet,
    totalEndings: allEndings.length,
    unlockedEndingsCount: unlockedEndings.length,
    unlockedEndings,
    attempts: data.attempts,
    endingsMap: data.endings,
    questionsMap: data.questions,
  };
}

function evaluateQuirkyRule(rule, data, summary) {
  if (!rule || typeof rule !== "object") return { unlocked: false, progressText: null };
  switch (rule.type) {
    case "ending":
      return { unlocked: Boolean(data.endings[rule.ending_id]), progressText: null };
    case "any_ending":
      return {
        unlocked:
          Array.isArray(rule.ending_ids) &&
          rule.ending_ids.some((id) => Boolean(data.endings[id])),
        progressText: null,
      };
    case "all_endings": {
      const ids = Array.isArray(rule.ending_ids) ? rule.ending_ids : [];
      const done = ids.filter((id) => Boolean(data.endings[id])).length;
      const unlocked = ids.length > 0 && done >= ids.length;
      return {
        unlocked,
        progressText: !unlocked && ids.length > 1 ? `${done}/${ids.length}` : null,
      };
    }
    case "all_groups": {
      const groups = Array.isArray(rule.groups) ? rule.groups : [];
      const done = groups.filter(
        (grp) => Array.isArray(grp) && grp.some((id) => Boolean(data.endings[id]))
      ).length;
      const unlocked = groups.length > 0 && done >= groups.length;
      return {
        unlocked,
        progressText: !unlocked && groups.length > 0 ? `${done}/${groups.length}` : null,
      };
    }
    case "cameo_count": {
      const min = Number(rule.min_count) || 1;
      const count = (summary.unlockedEndings || []).filter(
        (e) => e.cameoCat && e.cameoCat === rule.cameo_cat
      ).length;
      const unlocked = count >= min;
      return {
        unlocked,
        progressText: !unlocked ? `${count}/${min}` : null,
      };
    }
    case "series_level_count": {
      const min = Number(rule.min_count) || 1;
      const seriesList = Array.isArray(rule.series) ? rule.series : [];
      const count = (summary.unlockedEndings || []).filter(
        (e) =>
          seriesList.includes(e.series) && (!rule.level || e.level === rule.level)
      ).length;
      const unlocked = count >= min;
      return {
        unlocked,
        progressText: !unlocked ? `${count}/${min}` : null,
      };
    }
    case "completed_episodes": {
      const min = Number(rule.min_episodes) || 1;
      const unlocked = summary.completedEpisodes >= min;
      return {
        unlocked,
        progressText: !unlocked ? `${summary.completedEpisodes}/${min} EP` : null,
      };
    }
    case "perfect_episodes": {
      const min = Number(rule.min_episodes) || 1;
      const unlocked = summary.perfectEpisodes >= min;
      return {
        unlocked,
        progressText: !unlocked ? `${summary.perfectEpisodes}/${min} EP` : null,
      };
    }
    case "all_collected":
      return {
        unlocked:
          summary.totalEndings > 0 && summary.unlockedEndingsCount >= summary.totalEndings,
        progressText: null,
      };
    default:
      return { unlocked: false, progressText: null };
  }
}

/**
 * 評估雙軌稱號狀態，並標記本次新解鎖稱號（供 Toast 提示）
 */
export function evaluateTitles(catalog, allQuestions, persistNew = false) {
  const data = loadSaveData();
  const summary = getProgressSummary(allQuestions);
  const orthodoxList = catalog?.titles?.orthodox || [];
  const quirkyList = catalog?.titles?.quirky || [];

  const orthodoxStates = orthodoxList.map((t) => {
    let unlocked = false;
    let progressText = null;
    if (typeof t.min_perfect_episodes === "number") {
      unlocked = summary.perfectEpisodes >= t.min_perfect_episodes;
      if (!unlocked && t.min_perfect_episodes > 0) {
        progressText = `${summary.perfectEpisodes}/${t.min_perfect_episodes} EP`;
      }
    } else {
      unlocked =
        summary.clearedQuestions >= (t.min_cleared || 0) &&
        summary.perfectQuestions >= (t.min_perfect || 0);
    }
    return { ...t, unlocked, progressText, track: "orthodox" };
  });

  // 當前最高正統稱號
  let currentOrthodox = orthodoxStates[0] || {
    id: "rookie",
    icon: "🐣",
    name: "新手貓奴",
    unlocked: true,
  };
  for (const item of orthodoxStates) {
    if (item.unlocked) currentOrthodox = item;
  }

  const quirkyStates = quirkyList.map((t) => {
    const { unlocked, progressText } = evaluateQuirkyRule(t.rule, data, summary);
    return {
      ...t,
      unlocked,
      progressText,
      category: t.category || "quirky",
      track: "quirky",
    };
  });

  const allEvaluated = [...orthodoxStates, ...quirkyStates];
  const unlockedIdSet = new Set(allEvaluated.filter((i) => i.unlocked).map((i) => i.id));
  const newlyUnlocked = [];
  let titlesChanged = false;

  if (persistNew) {
    const filtered = data.unlockedTitles.filter((id) => unlockedIdSet.has(id));
    if (filtered.length !== data.unlockedTitles.length) {
      data.unlockedTitles = filtered;
      titlesChanged = true;
    }
  }

  for (const item of allEvaluated) {
    if (item.unlocked && !data.unlockedTitles.includes(item.id)) {
      newlyUnlocked.push(item);
      if (persistNew) {
        data.unlockedTitles.push(item.id);
        titlesChanged = true;
      }
    }
  }

  if (persistNew && titlesChanged) {
    saveData(data);
  }

  return {
    currentOrthodox,
    orthodoxStates,
    quirkyStates,
    newlyUnlocked,
    summary,
  };
}

/* =========================================================
   純前端存檔備份／匯入（繼承碼 CLQ1 + JSON 檔，含校驗與清理）
   ========================================================= */
const BACKUP_PREFIX = "CLQ1";
const MAX_BACKUP_LENGTH = 65536;
const SAFE_ID_RE = /^[a-zA-Z0-9_:-]{1,96}$/;
const ALLOWED_LEVELS = new Set(["perfect", "partial", "fail"]);
const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);

function fnv1a32Hex(str) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < str.length; i += 1) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

function utf8ToBase64(text) {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return window.btoa(binary);
}

function base64ToUtf8(b64) {
  const binary = window.atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

function sanitizeImportedSave(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return null;
  }

  const out = createEmptySave();
  if (typeof raw.attempts === "number" && Number.isFinite(raw.attempts) && raw.attempts >= 0) {
    out.attempts = Math.min(1000000, Math.floor(raw.attempts));
  }

  if (raw.questions && typeof raw.questions === "object" && !Array.isArray(raw.questions)) {
    for (const [qId, rec] of Object.entries(raw.questions)) {
      if (FORBIDDEN_KEYS.has(qId) || !SAFE_ID_RE.test(qId)) continue;
      if (!rec || typeof rec !== "object" || Array.isArray(rec)) continue;
      const lastEnding =
        typeof rec.lastEnding === "string" && SAFE_ID_RE.test(rec.lastEnding)
          ? rec.lastEnding
          : null;
      const attempts =
        typeof rec.attempts === "number" && Number.isFinite(rec.attempts) && rec.attempts >= 0
          ? Math.min(100000, Math.floor(rec.attempts))
          : 0;
      const perfect = Boolean(rec.perfect);
      const cleared = Boolean(rec.cleared) || perfect;
      out.questions[qId] = { cleared, perfect, attempts, lastEnding };
    }
  }

  if (raw.endings && typeof raw.endings === "object" && !Array.isArray(raw.endings)) {
    for (const [eKey, rec] of Object.entries(raw.endings)) {
      if (FORBIDDEN_KEYS.has(eKey) || !SAFE_ID_RE.test(eKey) || !eKey.includes(":")) continue;
      if (!rec || typeof rec !== "object" || Array.isArray(rec)) continue;
      const level = ALLOWED_LEVELS.has(rec.level) ? rec.level : "fail";
      const unlockedAt =
        typeof rec.unlockedAt === "number" && Number.isFinite(rec.unlockedAt) && rec.unlockedAt > 0
          ? Math.floor(rec.unlockedAt)
          : Date.now();
      out.endings[eKey] = { unlockedAt, level };
    }
  }

  if (Array.isArray(raw.unlockedTitles)) {
    const titleSet = new Set(["rookie"]);
    for (const id of raw.unlockedTitles) {
      if (typeof id === "string" && !FORBIDDEN_KEYS.has(id) && SAFE_ID_RE.test(id)) {
        titleSet.add(id);
      }
    }
    out.unlockedTitles = Array.from(titleSet);
  }

  return out;
}

/**
 * 匯出精簡繼承碼（格式：CLQ1:<8碼校驗>:<base64>）
 */
export function exportSaveCode() {
  const data = loadSaveData();
  const compact = {
    v: 1,
    a: data.attempts,
    q: data.questions,
    e: data.endings,
    t: data.unlockedTitles,
  };
  const b64 = utf8ToBase64(JSON.stringify(compact));
  const checksum = fnv1a32Hex(b64);
  return `${BACKUP_PREFIX}:${checksum}:${b64}`;
}

/**
 * 匯出完整格式化 JSON 備份檔文字
 */
export function exportSaveJson() {
  const payload = {
    app: "cat-life-quiz",
    formatVersion: 1,
    exportedAt: new Date().toISOString(),
    save: loadSaveData(),
  };
  return JSON.stringify(payload, null, 2);
}

/**
 * 解析並驗證繼承碼或 JSON 備份字串（不含任何副作用）
 */
export function parseAndValidateBackup(rawText) {
  if (typeof rawText !== "string") {
    return { ok: false, error: "請先貼上繼承碼或選擇備份檔。" };
  }
  const trimmed = rawText.trim();
  if (!trimmed) {
    return { ok: false, error: "內容為空，請先貼上繼承碼或選擇備份檔。" };
  }
  if (trimmed.length > MAX_BACKUP_LENGTH) {
    return { ok: false, error: "備份內容超過 64 KB 上限，請確認檔案是否正確。" };
  }

  let candidateObj = null;

  if (trimmed.startsWith(`${BACKUP_PREFIX}:`)) {
    const cleaned = trimmed.replace(/\s+/g, "");
    const parts = cleaned.split(":");
    if (parts.length !== 3 || parts[0] !== BACKUP_PREFIX) {
      return { ok: false, error: "繼承碼格式不正確，請重新完整複製。" };
    }
    const [, checksum, b64] = parts;
    if (!/^[0-9a-f]{8}$/i.test(checksum) || !b64) {
      return { ok: false, error: "繼承碼校驗碼格式錯誤，請確認未遺漏字元。" };
    }
    if (fnv1a32Hex(b64) !== checksum.toLowerCase()) {
      return { ok: false, error: "繼承碼校驗未通過（可能複製漏字或誤改），請重新複製。" };
    }
    try {
      const parsed = JSON.parse(base64ToUtf8(b64));
      if (!parsed || typeof parsed !== "object" || parsed.v !== 1) {
        return { ok: false, error: "繼承碼版本不支援或資料損毀。" };
      }
      candidateObj = {
        version: 1,
        attempts: parsed.a,
        questions: parsed.q,
        endings: parsed.e,
        unlockedTitles: parsed.t,
      };
    } catch {
      return { ok: false, error: "繼承碼解碼失敗，請確認已完整複製。" };
    }
  } else {
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed && typeof parsed === "object" && parsed.save && typeof parsed.save === "object") {
        candidateObj = parsed.save;
      } else {
        candidateObj = parsed;
      }
    } catch {
      return { ok: false, error: "無法辨識格式，請貼上 CLQ1 開頭的繼承碼或 .json 備份檔。" };
    }
  }

  const sanitized = sanitizeImportedSave(candidateObj);
  if (!sanitized) {
    return { ok: false, error: "備份資料結構無效，請確認來源檔案正確。" };
  }

  const hasAnyKeys =
    Object.keys(sanitized.endings).length > 0 ||
    Object.keys(sanitized.questions).length > 0 ||
    sanitized.attempts > 0;
  if (!hasAnyKeys && !trimmed.startsWith(`${BACKUP_PREFIX}:`)) {
    return { ok: false, error: "檔案中未偵測到有效的遊戲進度資料。" };
  }

  return {
    ok: true,
    data: sanitized,
    endingCount: Object.keys(sanitized.endings).length,
    perfectCount: Object.values(sanitized.questions).filter((q) => q.perfect).length,
  };
}

/**
 * 匯入備份存檔（預設採 merge 智慧合併，保留兩邊已解鎖結局與最佳通關紀錄）
 */
export function importSaveBackup(rawText, mode = "merge") {
  const parsed = parseAndValidateBackup(rawText);
  if (!parsed.ok) {
    return parsed;
  }

  const incoming = parsed.data;
  const current = loadSaveData();
  const prevEndingCount = Object.keys(current.endings).length;

  let nextSave;
  if (mode === "replace") {
    nextSave = incoming;
  } else {
    nextSave = createEmptySave();
    nextSave.attempts = Math.max(current.attempts, incoming.attempts);

    const allQIds = new Set([
      ...Object.keys(current.questions),
      ...Object.keys(incoming.questions),
    ]);
    for (const qId of allQIds) {
      const a = current.questions[qId];
      const b = incoming.questions[qId];
      if (a && b) {
        const perfect = Boolean(a.perfect || b.perfect);
        nextSave.questions[qId] = {
          cleared: Boolean(a.cleared || b.cleared || perfect),
          perfect,
          attempts: Math.max(a.attempts || 0, b.attempts || 0),
          lastEnding: b.lastEnding || a.lastEnding || null,
        };
      } else {
        nextSave.questions[qId] = { ...(b || a) };
      }
    }

    const allEKeys = new Set([
      ...Object.keys(current.endings),
      ...Object.keys(incoming.endings),
    ]);
    for (const eKey of allEKeys) {
      const a = current.endings[eKey];
      const b = incoming.endings[eKey];
      if (a && b) {
        nextSave.endings[eKey] = {
          unlockedAt: Math.min(a.unlockedAt || Date.now(), b.unlockedAt || Date.now()),
          level: a.level || b.level,
        };
      } else {
        nextSave.endings[eKey] = { ...(b || a) };
      }
    }

    nextSave.unlockedTitles = Array.from(
      new Set(["rookie", ...(current.unlockedTitles || []), ...(incoming.unlockedTitles || [])])
    );
  }

  const saved = saveData(nextSave);
  const totalEndings = Object.keys(saved.endings).length;
  return {
    ok: true,
    save: saved,
    totalEndings,
    addedEndings: Math.max(0, totalEndings - prevEndingCount),
  };
}
