// content.js 與 popup.js 共用：設定預設、日期、SRS 與備份合併純邏輯。
// 瀏覽器靠載入順序共用 scope（manifest content_scripts / popup script tag），Node 測試靠 module.exports。
const DEFAULTS = { furigana: true, zh: true, zhBlur: true, controls: true, fontSize: 28, targetLang: "zh-TW" };
const INTERVALS = [1, 3, 7, 14, 30]; // SRS 複習間隔（天），level 0–4

const dayKey = (t = Date.now()) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

// 評分後的新 level 與下次到期時間。
function gradeItem(item, remembered, now = Date.now()) {
  const level = remembered ? Math.min((item.level || 0) + 1, INTERVALS.length - 1) : 0;
  return { level, due: now + INTERVALS[level] * 86400000 };
}

// 連續活躍天數：active 為 dayKey 集合，今天沒活動就從昨天起算。
function streakDays(active, now = Date.now()) {
  let streak = 0;
  const d = new Date(now);
  if (!active.has(dayKey(d))) d.setDate(d.getDate() - 1);
  while (active.has(dayKey(d))) { streak++; d.setDate(d.getDate() - 1); }
  return streak;
}

// 備份匯入合併：同詞保留 level 較高者、stats 逐日取 max。就地修改 saved/stats，回傳統計。
function mergeBackup(saved, stats, data) {
  let added = 0, updated = 0;
  for (const item of data.saved) {
    if (!item || typeof item.word !== "string" || !item.word) continue;
    const cur = saved.find((x) => x.word === item.word);
    if (!cur) { saved.push(item); added++; }
    else if ((item.level || 0) > (cur.level || 0)) { Object.assign(cur, item); updated++; }
  }
  if (data.stats && typeof data.stats === "object") {
    for (const [k, v] of Object.entries(data.stats)) {
      if (typeof v === "number") stats[k] = Math.max(stats[k] || 0, v);
    }
  }
  return { added, updated };
}


// LRU 寫入：重複 key 更新順序，超過上限淘汰最舊。
function setCache(map, key, val, max = 500) {
  if (map.has(key)) map.delete(key);
  map.set(key, val);
  if (map.size > max) map.delete(map.keys().next().value);
}

// 把座標夾在視窗內（元素寬高由呼叫端量好傳入）。
function clampXY(left, top, w, h, vw, vh) {
  return {
    left: Math.min(Math.max(0, left), Math.max(0, vw - w)),
    top: Math.min(Math.max(0, top), Math.max(0, vh - h)),
  };
}

const isJapaneseToken = (s) => /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(s);
const hasKanji = (s) => /\p{Script=Han}/u.test(s);
const normalizeSubtitle = (s) => s.replace(/\s+/g, " ").trim();

// 讀音查詢候選：原詞 → 去尾假名 → 逐漢字，去重去空。
function readingCandidates(word) {
  const candidates = [word, word.replace(/[\u3040-\u309f]+$/, ""), ...(word.match(/\p{Script=Han}/gu) || [])];
  return [...new Set(candidates)].filter(Boolean);
}

// 字幕歷史推進：鄰近重複只移指標、新句 append 並 cap 200。回傳 { histIdx, loopIdx }。
function pushHistory(history, histIdx, loopIdx, text, time) {
  const existing = history.findIndex((h, i) => Math.abs(i - histIdx) <= 1 && h.text === text);
  if (existing >= 0) return { histIdx: existing, loopIdx };
  if (!history.length || history[history.length - 1].text !== text) {
    history.push({ text, time });
    if (history.length > 200) { history.splice(0, history.length - 200); if (loopIdx >= 0) loopIdx -= 1; }
    return { histIdx: history.length - 1, loopIdx };
  }
  return { histIdx, loopIdx };
}

// 跳回某句的 seek 毫秒（提前 0.5 秒，不低於 0）。
const seekMs = (timeSec) => Math.max(0, Math.floor((timeSec - 0.5) * 1000));

// 到期單字（無 due 視為到期）。
const dueWords = (saved, now = Date.now()) => saved.filter((s) => !s.due || s.due <= now);

// stats 只留一年內。
function pruneStats(stats, now = Date.now()) {
  const cutoff = now - 365 * 86400000;
  for (const k of Object.keys(stats)) {
    const [y, m, d] = k.split("-").map(Number);
    if (new Date(y, m - 1, d) < cutoff) delete stats[k];
  }
  return stats;
}

// Anki CSV：四欄、引號跳脫、BOM。
function buildCsv(saved) {
  const csv = saved.map((s) => [s.word, s.reading, s.meaning, s.sentence].map((v) => `"${(v || "").replaceAll('"', '""')}"`).join(",")).join("\n");
  return "\uFEFF" + csv;
}

// 備份檔驗證：回傳 data 或 null（格式錯誤不動現有資料）。
function parseBackup(text) {
  let data;
  try { data = JSON.parse(text); } catch { return null; }
  return data && Array.isArray(data.saved) ? data : null;
}

if (typeof module !== "undefined") module.exports = { DEFAULTS, INTERVALS, dayKey, gradeItem, streakDays, mergeBackup, setCache, clampXY, isJapaneseToken, hasKanji, normalizeSubtitle, readingCandidates, pushHistory, seekMs, dueWords, pruneStats, buildCsv, parseBackup };
