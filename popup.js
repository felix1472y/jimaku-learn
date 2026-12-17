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
