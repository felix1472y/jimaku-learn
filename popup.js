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

chrome.storage.local.get({ saved: [], stats: {} }, ({ saved, stats }) => {
  function renderStats() {
    const today = dayKey();
    const savedToday = saved.filter((x) => x.at && dayKey(x.at) === today).length;
    const active = new Set([...saved.filter((x) => x.at).map((x) => dayKey(x.at)), ...Object.keys(stats)]);
    const streak = streakDays(active);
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
    const url = URL.createObjectURL(new Blob([buildCsv(saved)], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "jimaku-words.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const backupStatus = document.getElementById("backup-status");
  document.getElementById("backup").onclick = () => {
    chrome.storage.local.get({ settings: DEFAULTS }, ({ settings }) => {
      const data = { app: "jimaku-learn", version: 1, exportedAt: new Date().toISOString(), saved, stats, settings };
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `jimaku-backup-${dayKey()}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      backupStatus.textContent = `已備份 ${saved.length} 個單字（不含 API key）。`;
    });
  };
  const importFile = document.getElementById("import-file");
  document.getElementById("import").onclick = () => importFile.click();
  importFile.onchange = async () => {
    const file = importFile.files[0];
    importFile.value = "";
    if (!file) return;
    const data = parseBackup(await file.text());
    if (!data) { backupStatus.textContent = "匯入失敗：不是有效的備份 JSON，現有資料未更動。"; return; }
    const { added, updated } = mergeBackup(saved, stats, data);
    const set = { saved, stats };
    if (data.settings && typeof data.settings === "object") set.settings = { ...DEFAULTS, ...data.settings };
    chrome.storage.local.set(set, () => {
      backupStatus.textContent = `匯入完成：新增 ${added}、更新 ${updated}，共 ${saved.length} 個單字。設定已套用，重新打開 popup 生效。`;
      renderList();
      renderStats();
    });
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
  const now = Date.now();
  const due = dueWords(saved, now);
  const dueCountEl = document.getElementById("due-count");
  let idx = 0;
  const requeued = new Set(); // 本輪已重排過的詞，只重排一次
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
      // 區分：一開始就沒到期（或還沒存生詞）vs 真的把本輪複習完
      wordEl.textContent = !saved.length
        ? "還沒有生詞，先去存幾個吧"
        : !due.length
          ? "沒有到期單字"
          : "複習完了 🎉";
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
    if (cur?.retry) {
      // 本輪重測：不升級、不改到期日（第一次按忘了已排明天），也不重複計 stats
      idx++;
      render();
      return;
    }
    const item = saved.find((s) => s.word === cur.word);
    if (item) {
      Object.assign(item, gradeItem(item, remembered));
      const today = dayKey();
      stats[today] = (stats[today] || 0) + 1;
      pruneStats(stats);
      chrome.storage.local.set({ saved, stats });
      renderStats();
    }
    if (!remembered && cur && !requeued.has(cur.word)) {
      requeued.add(cur.word);
      due.push({ ...cur, retry: true }); // 排到本輪隊尾再測一次
    }
    idx++;
    render();
  }
  againBtn.onclick = () => grade(false);
  goodBtn.onclick = () => grade(true);
  // SRS 鍵盤快捷鍵：空白鍵顯示答案，1=記得（常用放左邊）、2=忘了，V 發音
  document.addEventListener("keydown", (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const t = e.target;
    if (t.matches("input, select, textarea") || t.isContentEditable) return;
    if (!due[idx]) return;
    const shown = showBtn.style.display === "none";
    if ((e.key === " " || e.key === "Enter") && !shown) {
      e.preventDefault();
      showBtn.click();
    } else if (shown && e.key === "1") grade(true);
    else if (shown && e.key === "2") grade(false);
    else if (e.key.toLowerCase() === "v") speakJa(due[idx].word);
  });
  renderList();
  render();
});

chrome.storage.local.get({ apiKey: "" }, ({ apiKey }) => {
  const el = document.getElementById("api-key");
  el.value = apiKey;
  el.onchange = () => chrome.storage.local.set({ apiKey: el.value.trim() });
});
