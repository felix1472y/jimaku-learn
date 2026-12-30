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

if (typeof module !== "undefined") module.exports = { DEFAULTS, INTERVALS, dayKey, gradeItem, streakDays, mergeBackup };
