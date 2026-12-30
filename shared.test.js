const { test } = require("node:test");
const assert = require("node:assert");
const { DEFAULTS, dayKey, gradeItem, streakDays, mergeBackup, setCache, clampXY, isJapaneseToken, hasKanji, normalizeSubtitle, readingCandidates, pushHistory, seekMs, dueWords, pruneStats, buildCsv, parseBackup } = require("./shared.js");

test("DEFAULTS 形狀", () => {
  assert.equal(DEFAULTS.targetLang, "zh-TW");
  assert.equal(DEFAULTS.fontSize, 28);
});

test("dayKey 補零", () => {
  assert.equal(dayKey(new Date(2026, 0, 5, 12).getTime()), "2026-01-05");
});

test("gradeItem 記得升 level、封頂、忘了歸零", () => {
  const now = 1_000_000;
  assert.deepEqual(gradeItem({ level: 0 }, true, now), { level: 1, due: now + 3 * 86400000 });
  assert.deepEqual(gradeItem({ level: 4 }, true, now), { level: 4, due: now + 30 * 86400000 });
  assert.deepEqual(gradeItem({ level: 3 }, false, now), { level: 0, due: now + 1 * 86400000 });
  assert.equal(gradeItem({}, true, now).level, 1);
});

test("streakDays 今天沒活動從昨天起算、斷了歸零", () => {
  const now = new Date(2026, 11, 30, 12).getTime();
  assert.equal(streakDays(new Set(["2026-12-30", "2026-12-29", "2026-12-27"]), now), 2);
  assert.equal(streakDays(new Set(["2026-12-29", "2026-12-28"]), now), 2);
  assert.equal(streakDays(new Set(["2026-12-27"]), now), 0);
});

test("mergeBackup 去重、保留較高 level、stats 取 max、跳過壞資料", () => {
  const saved = [{ word: "猫", level: 2 }, { word: "犬", level: 0 }];
  const stats = { "2026-12-30": 5 };
  const r = mergeBackup(saved, stats, {
    saved: [{ word: "猫", level: 1 }, { word: "犬", level: 3 }, { word: "鳥", level: 0 }, { level: 9 }, null],
    stats: { "2026-12-30": 3, "2026-12-29": 7 },
  });
  assert.deepEqual(r, { added: 1, updated: 1 });
  assert.equal(saved.length, 3);
  assert.equal(saved.find((x) => x.word === "猫").level, 2);
  assert.equal(saved.find((x) => x.word === "犬").level, 3);
  assert.deepEqual(stats, { "2026-12-30": 5, "2026-12-29": 7 });
});

test("setCache LRU 淘汰與更新順序", () => {
  const m = new Map();
  setCache(m, "a", 1, 2); setCache(m, "b", 2, 2); setCache(m, "a", 9, 2); setCache(m, "c", 3, 2);
  assert.deepEqual([...m.keys()], ["a", "c"]);
  assert.equal(m.get("a"), 9);
});

test("clampXY 夾在視窗內、元素比視窗大時貼左上", () => {
  assert.deepEqual(clampXY(-5, 999, 200, 60, 1000, 800), { left: 0, top: 740 });
  assert.deepEqual(clampXY(100, 100, 2000, 900, 1000, 800), { left: 0, top: 0 });
  assert.deepEqual(clampXY(100, 100, 200, 60, 1000, 800), { left: 100, top: 100 });
});

test("isJapaneseToken / hasKanji / normalizeSubtitle", () => {
  assert.ok(isJapaneseToken("猫")); assert.ok(isJapaneseToken("ねこ")); assert.ok(isJapaneseToken("ネコ"));
  assert.ok(!isJapaneseToken("hello")); assert.ok(!isJapaneseToken("123"));
  assert.ok(hasKanji("食べる")); assert.ok(!hasKanji("たべる"));
  assert.equal(normalizeSubtitle("  猫が\n  好き  "), "猫が 好き");
});

test("readingCandidates 原詞→去尾假名→逐漢字", () => {
  assert.deepEqual(readingCandidates("食べる"), ["食べる", "食"]);
  assert.deepEqual(readingCandidates("博物館"), ["博物館", "博", "物", "館"]);
  assert.deepEqual(readingCandidates("ねこ"), ["ねこ"]);
});

test("pushHistory 鄰近重複移指標、新句 append、cap 200 調整 loopIdx", () => {
  const h = [{ text: "a", time: 1 }, { text: "b", time: 2 }];
  assert.deepEqual(pushHistory(h, 1, -1, "a", 9), { histIdx: 0, loopIdx: -1 });
  assert.equal(h.length, 2);
  assert.deepEqual(pushHistory(h, 1, -1, "c", 3), { histIdx: 2, loopIdx: -1 });
  const big = Array.from({ length: 200 }, (_, i) => ({ text: "t" + i, time: i }));
  const r = pushHistory(big, 199, 5, "new", 999);
  assert.equal(big.length, 200); assert.equal(r.histIdx, 199); assert.equal(r.loopIdx, 4);
});

test("seekMs 提前 0.5 秒不低於 0", () => {
  assert.equal(seekMs(10), 9500); assert.equal(seekMs(0.3), 0);
});

test("dueWords 無 due 或已到期", () => {
  const saved = [{ word: "a" }, { word: "b", due: 100 }, { word: "c", due: 9999 }];
  assert.deepEqual(dueWords(saved, 1000).map((x) => x.word), ["a", "b"]);
});

test("pruneStats 只留一年內", () => {
  const now = new Date(2026, 11, 30).getTime();
  assert.deepEqual(pruneStats({ "2025-01-01": 1, "2026-12-29": 2 }, now), { "2026-12-29": 2 });
});

test("buildCsv BOM、引號跳脫、缺欄位", () => {
  const csv = buildCsv([{ word: 'a"b', reading: "r", meaning: "m" }]);
  assert.equal(csv, '\uFEFF"a""b","r","m",""');
});

test("parseBackup 壞 JSON 與缺 saved 回 null", () => {
  assert.equal(parseBackup("not json"), null);
  assert.equal(parseBackup('{"stats":{}}'), null);
  assert.deepEqual(parseBackup('{"saved":[]}'), { saved: [] });
});
