const DEFAULTS = { furigana: true, zh: true, zhBlur: true, controls: true, fontSize: 28, targetLang: "zh-TW" };
chrome.storage.local.get({ settings: DEFAULTS }, ({ settings }) => {
  const s = { ...DEFAULTS, ...settings };
  for (const key of ["furigana", "zh", "zhBlur", "controls"]) {
    const el = document.getElementById("set-" + key);
    el.checked = s[key];
    el.onchange = () => { s[key] = el.checked; chrome.storage.local.set({ settings: s }); };
  }
  const lang = document.getElementById("set-targetLang");
  lang.value = s.targetLang === "en" ? "en" : "zh-TW";
  lang.onchange = () => { s.targetLang = lang.value; chrome.storage.local.set({ settings: s }); };
  const fs = document.getElementById("set-fontSize");
  fs.value = s.fontSize;
  document.getElementById("fontSize-val").textContent = s.fontSize + "px";
  fs.oninput = () => {
    s.fontSize = Number(fs.value);
    document.getElementById("fontSize-val").textContent = s.fontSize + "px";
    chrome.storage.local.set({ settings: s });
  };
});

const dayKey = (t = Date.now()) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
chrome.storage.local.get({ saved: [], stats: {} }, ({ saved, stats }) => {
  function renderStats() {
    const today = dayKey();
    const savedToday = saved.filter((x) => x.at && dayKey(x.at) === today).length;
    const active = new Set([...saved.filter((x) => x.at).map((x) => dayKey(x.at)), ...Object.keys(stats)]);
    let streak = 0; const d = new Date();
    if (!active.has(dayKey(d))) d.setDate(d.getDate() - 1);
    while (active.has(dayKey(d))) { streak++; d.setDate(d.getDate() - 1); }
    document.getElementById("stats").textContent = `今日存詞 ${savedToday} ・ 今日複習 ${stats[today] || 0} ・ 連續 ${streak} 天`;
  }
  renderStats();

  const countEl = document.getElementById("count");
  const list = document.getElementById("list");
  function renderList() {
    countEl.textContent = `(${saved.length})`;
    list.innerHTML = "";
    if (!saved.length) {
      list.innerHTML = '<div class="empty">還沒有存單字，看劇時點字幕裡的詞存下來。</div>';
      return;
    }
    for (const s of [...saved].reverse()) {
      const div = document.createElement("div");
      div.className = "item";
      div.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><div><span class="word"></span> <span class="reading"></span></div><button class="del" style="background:#333;padding:3px 8px;font-size:12px">刪除</button></div><div class="meaning"></div><div class="sentence"></div>`;
      div.querySelector(".word").textContent = s.word;
      div.querySelector(".reading").textContent = s.reading;
      div.querySelector(".meaning").textContent = s.meaning;
      div.querySelector(".sentence").textContent = s.sentence;
      div.querySelector(".del").onclick = () => {
        const i = saved.findIndex((x) => x.word === s.word);
        if (i >= 0) saved.splice(i, 1);
        const di = due.findIndex((x) => x.word === s.word);
        if (di >= 0) {
          if (di < idx) idx--;
          due.splice(di, 1);
          render();
        }
        chrome.storage.local.set({ saved });
        renderList();
        renderStats();
      };
      list.appendChild(div);
    }
  }

  document.getElementById("export").onclick = () => {
    const csv = saved.map((s) => [s.word, s.reading, s.meaning, s.sentence].map((v) => `"${(v || "").replaceAll('"', '""')}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "jimaku-words.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  function speakJa(text) {
    if (!text || !window.speechSynthesis) return;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "ja-JP";
    u.rate = 0.9;
    speechSynthesis.speak(u);
  }

  // SRS 複習：間隔 1/3/7/14/30 天
  const INTERVALS = [1, 3, 7, 14, 30];
  const now = Date.now();
  const due = saved.filter((s) => !s.due || s.due <= now);
  const dueCountEl = document.getElementById("due-count");
  let idx = 0;
  const wordEl = document.getElementById("review-word");
  const speakBtn = document.getElementById("review-speak");
  const showBtn = document.getElementById("review-show");
  const againBtn = document.getElementById("review-again");
  const goodBtn = document.getElementById("review-good");
  function render() {
    const remaining = Math.max(0, due.length - idx);
    dueCountEl.textContent = remaining ? `(${remaining} 到期)` : "";
    const cur = due[idx];
    document.getElementById("review-reading").textContent = "";
    document.getElementById("review-meaning").textContent = "";
    document.getElementById("review-sentence").textContent = cur?.sentence || "";
    againBtn.style.display = goodBtn.style.display = "none";
    if (!cur) {
      wordEl.textContent = "複習完了 🎉";
      speakBtn.style.display = showBtn.style.display = "none";
      return;
    }
    wordEl.textContent = cur.word;
    speakBtn.style.display = showBtn.style.display = "";
  }
  speakBtn.onclick = () => speakJa(due[idx]?.word);
  showBtn.onclick = () => {
    const cur = due[idx];
    if (!cur) return;
    document.getElementById("review-reading").textContent = cur.reading || "";
    document.getElementById("review-meaning").textContent = cur.meaning || "";
    showBtn.style.display = "none";
    againBtn.style.display = goodBtn.style.display = "";
  };
  function grade(remembered) {
    const cur = due[idx];
    const item = saved.find((s) => s.word === cur.word);
    if (item) {
      item.level = remembered ? Math.min((item.level || 0) + 1, INTERVALS.length - 1) : 0;
      item.due = Date.now() + INTERVALS[item.level] * 86400000;
      const today = dayKey();
      stats[today] = (stats[today] || 0) + 1;
      const cutoff = Date.now() - 365 * 86400000;
      for (const k of Object.keys(stats)) {
        const [y, m, dd] = k.split("-").map(Number);
        if (new Date(y, m - 1, dd) < cutoff) delete stats[k];
      }
      chrome.storage.local.set({ saved, stats });
      renderStats();
    }
    idx++;
    render();
  }
  againBtn.onclick = () => grade(false);
  goodBtn.onclick = () => grade(true);
  renderList();
  render();
});

chrome.storage.local.get({ apiKey: "" }, ({ apiKey }) => {
  const el = document.getElementById("api-key");
  el.value = apiKey;
  el.onchange = () => chrome.storage.local.set({ apiKey: el.value.trim() });
});
