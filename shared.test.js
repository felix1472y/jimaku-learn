const { test } = require("node:test");
const assert = require("node:assert");
const { DEFAULTS, dayKey, gradeItem, streakDays, mergeBackup } = require("./shared.js");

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
