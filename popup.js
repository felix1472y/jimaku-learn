const DEFAULTS = { furigana: true, zh: true, zhBlur: true, controls: true, fontSize: 28 };
chrome.storage.local.get({ settings: DEFAULTS }, ({ settings }) => {
  const s = { ...DEFAULTS, ...settings };
  for (const key of ["furigana", "zh", "zhBlur", "controls"]) {
    const el = document.getElementById("set-" + key);
    el.checked = s[key];
    el.onchange = () => { s[key] = el.checked; chrome.storage.local.set({ settings: s }); };
  }
  const fs = document.getElementById("set-fontSize");
  fs.value = s.fontSize;
  document.getElementById("fontSize-val").textContent = s.fontSize + "px";
  fs.oninput = () => {
    s.fontSize = Number(fs.value);
    document.getElementById("fontSize-val").textContent = s.fontSize + "px";
    chrome.storage.local.set({ settings: s });
  };
});

chrome.storage.local.get({ saved: [] }, ({ saved }) => {
  document.getElementById("count").textContent = `(${saved.length})`;
  const list = document.getElementById("list");
  if (!saved.length) list.innerHTML = '<div class="empty">還沒有存單字，看劇時點字幕裡的詞存下來。</div>';
  for (const s of [...saved].reverse()) {
    const div = document.createElement("div");
    div.className = "item";
    div.innerHTML = `<span class="word"></span> <span class="reading"></span><div class="meaning"></div><div class="sentence"></div>`;
    div.querySelector(".word").textContent = s.word;
    div.querySelector(".reading").textContent = s.reading;
    div.querySelector(".meaning").textContent = s.meaning;
    div.querySelector(".sentence").textContent = s.sentence;
    list.appendChild(div);
  }
  document.getElementById("export").onclick = () => {
    const csv = saved.map((s) => [s.word, s.reading, s.meaning, s.sentence].map((v) => `"${(v || "").replaceAll('"', '""')}"`).join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = "jimaku-words.csv";
    a.click();
  };
});
