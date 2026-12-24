// jimaku-learn: Netflix 日文字幕點詞查詞（MVP）
// 監聽 Netflix 字幕 DOM，斷詞後在字幕上方顯示可點的詞，點詞跳讀音+中文，可存單字。

const DICT = {
  "今日": ["きょう", "今天"], "明日": ["あした", "明天"], "昨日": ["きのう", "昨天"],
  "今": ["いま", "現在"], "ここ": ["ここ", "這裡"], "そこ": ["そこ", "那裡"],
  "私": ["わたし", "我"], "僕": ["ぼく", "我（男性）"], "あなた": ["あなた", "你"],
  "彼": ["かれ", "他"], "彼女": ["かのじょ", "她／女朋友"], "人": ["ひと", "人"],
  "行く": ["いく", "去"], "来る": ["くる", "來"], "帰る": ["かえる", "回去"],
  "見る": ["みる", "看"], "聞く": ["きく", "聽／問"], "話す": ["はなす", "說"],
  "食べる": ["たべる", "吃"], "飲む": ["のむ", "喝"], "買う": ["かう", "買"],
  "会う": ["あう", "見面"], "知る": ["しる", "知道"], "思う": ["おもう", "覺得"],
  "分かる": ["わかる", "懂"], "できる": ["できる", "能做到"], "する": ["する", "做"],
  "ある": ["ある", "有（無生命）"], "いる": ["いる", "有（有生命）"],
  "好き": ["すき", "喜歡"], "嫌い": ["きらい", "討厭"], "大丈夫": ["だいじょうぶ", "沒問題"],
  "本当": ["ほんとう", "真的"], "大変": ["たいへん", "辛苦／不得了"],
  "言葉": ["ことば", "詞語"], "字幕": ["じまく", "字幕"], "博物館": ["はくぶつかん", "博物館"],
  "学校": ["がっこう", "學校"], "家": ["いえ", "家"], "店": ["みせ", "店"],
  "電車": ["でんしゃ", "電車"], "時間": ["じかん", "時間"], "仕事": ["しごと", "工作"],
  "友達": ["ともだち", "朋友"], "家族": ["かぞく", "家人"], "映画": ["えいが", "電影"],
  "音楽": ["おんがく", "音樂"], "写真": ["しゃしん", "照片"], "電話": ["でんわ", "電話"],
  "ありがとう": ["ありがとう", "謝謝"], "すみません": ["すみません", "不好意思"],
  "お願い": ["おねがい", "拜託"], "ください": ["ください", "請給我／請做"],
  "つもり": ["つもり", "打算"], "ながら": ["ながら", "一邊…一邊…"],
  "は": ["は", "（主題助詞）"], "が": ["が", "（主詞助詞）"], "を": ["を", "（受詞助詞）"],
  "へ": ["へ", "往、到"], "に": ["に", "在／到／給"], "で": ["で", "在（場所）／用"],
  "と": ["と", "和／的話"], "も": ["も", "也"], "の": ["の", "的"],
  "か": ["か", "嗎（疑問）"], "ね": ["ね", "呢（確認）"], "よ": ["よ", "喔（強調）"],
  "だ": ["だ", "是（口語）"], "です": ["です", "是（禮貌）"],
  "ない": ["ない", "不／沒有"], "たい": ["たい", "想要"],
  "それで": ["それで", "所以／然後"], "さん": ["さん", "先生／小姐（敬稱）"],
  "くれる": ["くれる", "給我（別人給我）"], "あげる": ["あげる", "給（我給別人）"],
  "もらう": ["もらう", "收到"], "気持ち": ["きもち", "心情／感覺"], "気持ちよく": ["きもちよく", "舒服地／爽快地"],
  "指揮": ["しき", "指揮"], "ん": ["ん", "（口語，のだ的縮略）"], "なら": ["なら", "如果…的話"],
};

const segmenter = new Intl.Segmenter("ja", { granularity: "word" });
let overlay, popup, tokensEl, zhEl, lastText = "", shownText = "", lastUrl = location.href;
const history = []; // {text, time}
const CACHE_MAX = 500;
const zhCache = new Map();
const dictCache = new Map();
function setCache(map, key, val) {
  if (map.has(key)) map.delete(key);
  map.set(key, val);
  if (map.size > CACHE_MAX) map.delete(map.keys().next().value);
}
let histIdx = -1, popupHovered = false, loopOn = false, shadowOn = false, loopIdx = -1, lastLoopSeek = 0;
function updateOverlayOutline() {
  if (!overlay) return;
  overlay.style.outline = loopOn ? "2px solid #ffd966" : shadowOn ? "2px solid #4fc3f7" : "none";
}
const DEFAULTS = { furigana: true, zh: true, zhBlur: true, controls: true, fontSize: 28, targetLang: "zh-TW" };
let settings = { ...DEFAULTS };
let savedWords = new Set();
chrome.storage.local.get({ saved: [] }, ({ saved }) => { savedWords = new Set(saved.map((x) => x.word)); if (lastText) renderSubtitle(lastText); });
chrome.storage.local.get({ settings: DEFAULTS }, ({ settings: s }) => { settings = { ...DEFAULTS, ...s }; applySettings(); });
chrome.storage.onChanged.addListener((changes) => {
  if (changes.settings) { settings = { ...DEFAULTS, ...changes.settings.newValue }; applySettings(); if (lastText) renderSubtitle(lastText); }
  if (changes.saved) { savedWords = new Set(changes.saved.newValue.map((x) => x.word)); if (lastText) renderSubtitle(lastText); }
});
function applySettings() {
  if (!overlay) return;
  overlay.style.fontSize = settings.fontSize + "px";
  zhEl.style.display = settings.zh ? "block" : "none";
  zhEl.style.filter = settings.zhBlur ? "" : "none";
  overlay.querySelector("#jimaku-controls").style.display = settings.controls ? "flex" : "none";
}

function ensureOverlay() {
  if (overlay && document.body.contains(overlay)) return;
  overlay = document.createElement("div");
  overlay.id = "jimaku-overlay";
  overlay.innerHTML = '<div id="jimaku-tokens"></div><div id="jimaku-zh"></div><div id="jimaku-controls"><button id="jimaku-prev">← 上一句</button><button id="jimaku-next">下一句 →</button><button id="jimaku-grammar">文法</button></div>';
  document.body.appendChild(overlay);
  popup = document.createElement("div");
  popup.id = "jimaku-popup";
  popup.style.display = "none";
  document.body.appendChild(popup);
  popup.addEventListener("mouseenter", () => { popupHovered = true; });
  document.addEventListener("mousemove", (e) => {
    if (popup.style.display !== "block" || !popupHovered) return;
    const r = popup.getBoundingClientRect();
    const pad = 30;
    if (e.clientX < r.left - pad || e.clientX > r.right + pad || e.clientY < r.top - pad || e.clientY > r.bottom + pad) {
      popupHovered = false;
      popup.style.display = "none";
      document.querySelector("video")?.play();
    }
  });
  tokensEl = overlay.querySelector("#jimaku-tokens");
  zhEl = overlay.querySelector("#jimaku-zh");
  zhEl.addEventListener("mouseenter", () => { if (settings.zhBlur) zhEl.style.filter = "none"; });
  zhEl.addEventListener("mouseleave", () => { zhEl.style.filter = settings.zhBlur ? "" : "none"; });
  makeDraggable(overlay, "overlayPos");
  applySettings();
  overlay.querySelector("#jimaku-prev").onclick = () => seekHistory(-1);
  overlay.querySelector("#jimaku-next").onclick = () => seekHistory(1);
  overlay.querySelector("#jimaku-grammar").onclick = () => showGrammar(shownText);
}

function clampPos(el, left, top) {
  const w = el.offsetWidth || 200;
  const h = el.offsetHeight || 60;
  const x = Math.min(Math.max(0, left), Math.max(0, window.innerWidth - w));
  const y = Math.min(Math.max(0, top), Math.max(0, window.innerHeight - h));
  return { left: x + "px", top: y + "px" };
}

function makeDraggable(el, key) {
  chrome.storage.local.get(key, (d) => {
    if (d[key]) {
      const pos = clampPos(el, parseFloat(d[key].left) || 0, parseFloat(d[key].top) || 0);
      el.style.left = pos.left;
      el.style.top = pos.top;
      el.style.bottom = "auto";
      el.style.transform = "none";
    }
  });
  window.addEventListener("resize", () => {
    if (el.style.bottom !== "auto") return;
    const pos = clampPos(el, parseFloat(el.style.left) || 0, parseFloat(el.style.top) || 0);
    el.style.left = pos.left;
    el.style.top = pos.top;
  });
  el.addEventListener("pointerdown", (e) => {
    if (e.target.closest("button")) return;
    const startX = e.clientX, startY = e.clientY;
    const rect = el.getBoundingClientRect();
    let moved = false;
    const move = (ev) => {
      if (Math.abs(ev.clientX - startX) + Math.abs(ev.clientY - startY) < 5) return;
      moved = true;
      const pos = clampPos(el, rect.left + ev.clientX - startX, rect.top + ev.clientY - startY);
      el.style.left = pos.left;
      el.style.top = pos.top;
      el.style.bottom = "auto";
      el.style.transform = "none";
    };
    const up = () => {
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerup", up);
      if (moved) {
        chrome.storage.local.set({ [key]: { left: el.style.left, top: el.style.top } });
        el.addEventListener("click", (ce) => { ce.stopPropagation(); ce.preventDefault(); }, { capture: true, once: true });
      }
    };
    document.addEventListener("pointermove", move);
    document.addEventListener("pointerup", up);
  });
}

async function lookupWord(word, needTranslation = true) {
  const lang = settings.targetLang === "en" ? "en" : "zh-TW";
  if ((lang === "zh-TW" || !needTranslation) && DICT[word]) return DICT[word];
  if (dictCache.has(word)) {
    const cached = dictCache.get(word);
    if (!cached) return null;
    if (!needTranslation) return [cached.reading, cached.en];
    if (lang === "en") return [cached.reading, cached.en];
    if (cached.hasMeaning) return [cached.reading, cached.meaning];
    let zh = "";
    try {
      if (cached.en) {
        const tr = await fetch(`https://api.mymemory.translated.net/get?q=${encodeURIComponent(cached.en)}&langpair=en|zh-TW`);
        zh = (await tr.json())?.responseData?.translatedText || "";
      }
    } catch {}
    const meaning = zh ? `${zh}（${cached.en}）` : cached.en;
    setCache(dictCache, word, { reading: cached.reading, en: cached.en, meaning, hasMeaning: true });
    return [cached.reading, meaning];
  }
  try {
    const r = await fetch(`https://jisho.org/api/v1/search/words?keyword=${encodeURIComponent(word)}`);
    const d = await r.json();
    const hit = (d.data || []).find((e) => e.japanese?.some((j) => j.word === word || j.reading === word)) || d.data?.[0];
    if (!hit) {
      setCache(dictCache, word, null);
      return null;
    }
    const reading = hit.japanese?.[0]?.reading || "";
    const en = hit.senses?.[0]?.english_definitions?.slice(0, 3).join("; ") || "";
    if (!needTranslation || lang === "en") {
      setCache(dictCache, word, { reading, en, meaning: en, hasMeaning: false });
      return [reading, en];
    }
    let zh = "";
    try {
      if (en) {
        const tr = await fetch(`https://api.mymemory.translated.net/get?q=${encodeURIComponent(en)}&langpair=en|zh-TW`);
        zh = (await tr.json())?.responseData?.translatedText || "";
      }
    } catch {}
    const meaning = zh ? `${zh}（${en}）` : en;
    setCache(dictCache, word, { reading, en, meaning, hasMeaning: true });
    return [reading, meaning];
  } catch { return null; }
}

async function lookupReading(word) {
  const candidates = [word, word.replace(/[\u3040-\u309f]+$/, ""), ...word.match(/\p{Script=Han}/gu) || []];
  for (const c of [...new Set(candidates)].filter(Boolean)) {
    const entry = await lookupWord(c, false);
    if (entry?.[0]) return entry;
  }
  return null;
}

let popupSeq = 0;
async function showPopup(word, sentence) {
  const seq = ++popupSeq;
  popupHovered = false;
  document.querySelector("video")?.pause();
  popup.innerHTML = "";
  const title = document.createElement("div");
  title.className = "jimaku-word";
  title.textContent = word;
  const meaning = document.createElement("div");
  meaning.className = "jimaku-meaning";
  meaning.textContent = "查詢中…";
  popup.append(title, meaning);
  popup.style.display = "block";
  const entry = await lookupWord(word, true);
  if (seq !== popupSeq) return;
  title.textContent = entry ? `${word}　${entry[0]}` : word;
  meaning.textContent = entry ? entry[1] : "（字典還沒有這個詞）";
  const btn = document.createElement("button");
  btn.className = "jimaku-save";
  if (savedWords.has(word)) {
    btn.textContent = "已存 ✓";
    btn.disabled = true;
  } else {
    btn.textContent = "＋ 存單字";
    btn.onclick = () => {
      chrome.storage.local.get({ saved: [] }, ({ saved }) => {
        if (!saved.some((s) => s.word === word)) {
          saved.push({ word, reading: entry?.[0] || "", meaning: entry?.[1] || "", sentence, at: Date.now() });
          chrome.storage.local.set({ saved });
        }
        btn.textContent = "已存 ✓";
        btn.disabled = true;
      });
    };
  }
  popup.append(btn);
  popup.style.display = "block";
}


const PARTICLES = {
  "は": "主題助詞：提示話題「至於…」", "が": "主詞助詞：標示動作主體",
  "を": "受詞助詞：標示動作對象", "へ": "方向助詞：往、到",
  "に": "格助詞：在／到／給／時間點", "で": "格助詞：在（場所）／用（手段）",
  "と": "並列／引用：和／的話", "も": "也、都", "の": "所有／修飾：的",
  "から": "從、因為", "まで": "到…為止", "より": "比…更（比較）",
  "か": "疑問", "ね": "確認語氣：呢", "よ": "強調語氣：喔",
  "けど": "轉折：雖然…但是", "のに": "明明…卻", "ながら": "一邊…一邊…",
  "たら": "假定：如果…的話", "れば": "假定：如果…", "なら": "假定：如果是…",
  "て": "て形連接", "たい": "想要做…", "ない": "否定",
  "つもり": "打算…", "はず": "應該…（推測）", "かもしれない": "也許…",
  "なければならない": "必須…", "てもいい": "可以…", "てはいけない": "不可以…",
  "てしまう": "…完了／不小心…", "ている": "正在…／狀態持續",
  "てくる": "…而來", "ていく": "…而去", "てあげる": "為別人做…",
  "てくれる": "別人為我做…", "てもらう": "請別人為我做…",
};

function analyzeGrammar(text) {
  const notes = [];
  for (const [p, desc] of Object.entries(PARTICLES)) {
    if (text.includes(p)) notes.push(`「${p}」${desc}`);
  }
  if (/ました|でした/.test(text)) notes.push("過去禮貌形：ました／でした");
  else if (/ます|です/.test(text)) notes.push("禮貌形：ます／です");
  if (/だろう|でしょう/.test(text)) notes.push("推測：だろう／でしょう（大概…吧）");
  if (/う$|よう$/.test(text.replace(/[。！？!?]$/, ""))) notes.push("意向形：…吧／打算…");
  return notes;
}

async function showGrammar(text) {
  if (!text) return;
  const seq = ++popupSeq;
  popupHovered = false;
  document.querySelector("video")?.pause();
  popup.innerHTML = "";
  const title = document.createElement("div");
  title.className = "jimaku-word";
  const keys = Object.keys(PARTICLES).sort((a, b) => b.length - a.length);
  let rest = text;
  while (rest) {
    let matched = null, at = -1;
    for (const k of keys) {
      const i = rest.indexOf(k);
      if (i >= 0 && (at < 0 || i < at || (i === at && k.length > matched.length))) { matched = k; at = i; }
    }
    if (!matched) { title.append(rest); break; }
    if (at > 0) title.append(rest.slice(0, at));
    const mark = document.createElement("span");
    mark.className = "jimaku-mark";
    mark.textContent = matched;
    title.appendChild(mark);
    rest = rest.slice(at + matched.length);
  }
  const body = document.createElement("div");
  body.className = "jimaku-meaning";
  body.style.whiteSpace = "pre-line";
  const notes = analyzeGrammar(text);
  body.textContent = notes.length ? notes.join("\n") : "（未辨識到常見文型）";
  popup.append(title, body);
  popup.style.display = "block";
  const { apiKey } = await chrome.storage.local.get({ apiKey: "" });
  if (!apiKey || seq !== popupSeq || popup.style.display !== "block") return;
  const aiBtn = document.createElement("button");
  aiBtn.className = "jimaku-save";
  aiBtn.textContent = "AI 詳細解析";
  aiBtn.onclick = async () => {
    aiBtn.textContent = "解析中…";
    aiBtn.disabled = true;
    try {
      const r = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({
          model: "gpt-4o-mini",
          messages: [{ role: "user", content: `用繁體中文解析這句日文的文法：助詞作用、動詞活用與原形、文型、整句翻譯。簡潔條列。\n\n${text}` }],
        }),
      });
      const d = await r.json().catch(() => null);
      if (seq !== popupSeq) return;
      if (!r.ok) {
        const errMsg = d?.error?.message || r.statusText || "未知錯誤";
        body.textContent = `（AI 解析失敗 ${r.status}：${errMsg}）`;
        aiBtn.textContent = "重試 AI 解析";
        aiBtn.disabled = false;
        return;
      }
      body.textContent = d?.choices?.[0]?.message?.content || "（AI 解析失敗）";
      aiBtn.remove();
    } catch {
      if (seq !== popupSeq) return;
      aiBtn.textContent = "AI 解析失敗，重試";
      aiBtn.disabled = false;
    }
  };
  popup.appendChild(aiBtn);
}

function renderSubtitle(text) {
  shownText = text;
  ensureOverlay();
  tokensEl.innerHTML = "";
  for (const { segment } of segmenter.segment(text)) {
    const span = document.createElement("span");
    span.textContent = segment;
    if (/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(segment)) {
      span.className = "jimaku-token" + (savedWords.has(segment) ? " jimaku-saved" : "");
      span.onclick = () => showPopup(segment, text);
      if (settings.furigana && /\p{Script=Han}/u.test(segment)) {
        lookupReading(segment).then((entry) => {
          if (entry?.[0] && entry[0] !== segment && span.isConnected) {
            span.innerHTML = "";
            const ruby = document.createElement("ruby");
            ruby.textContent = segment;
            const rt = document.createElement("rt");
            rt.textContent = entry[0];
            ruby.appendChild(rt);
            span.appendChild(ruby);
          }
        });
      }
    }
    tokensEl.appendChild(span);
  }
  overlay.style.display = text ? "block" : "none";
  if (text && overlay.style.bottom === "auto") {
    const pos = clampPos(overlay, parseFloat(overlay.style.left) || 0, parseFloat(overlay.style.top) || 0);
    overlay.style.left = pos.left;
    overlay.style.top = pos.top;
  }
  if (!text) { popupHovered = false; popup.style.display = "none"; return; }
  const video = document.querySelector("video");
  const time = video ? video.currentTime : 0;
  const existing = history.findIndex((h, i) => Math.abs(i - histIdx) <= 1 && h.text === text);
  if (existing >= 0) {
    histIdx = existing;
  } else if (!history.length || history[history.length - 1].text !== text) {
    history.push({ text, time });
    if (history.length > 200) { history.splice(0, history.length - 200); if (loopIdx >= 0) loopIdx -= 1; }
    histIdx = history.length - 1;
  }
  const lang = settings.targetLang === "en" ? "en" : "zh-TW";
  zhEl.textContent = lang === "en" ? "Translating..." : "翻譯中…";
  translateSub(text, lang).then((tr) => {
    if (lastText === text && settings.targetLang === lang) {
      zhEl.textContent = tr || (lang === "en" ? "(No translation)" : "（無翻譯）");
    }
  });
}

function seekHistory(dir) {
  const target = histIdx + dir;
  if (target < 0 || target >= history.length) return;
  if (dir === 0 && histIdx < 0) return;
  histIdx = target;
  const ms = Math.max(0, Math.floor((history[histIdx].time - 0.5) * 1000));
  document.dispatchEvent(new CustomEvent("jimaku-seek", { detail: ms }));
}

async function translateSub(text, lang = "zh-TW") {
  const key = `${lang}|${text}`;
  if (zhCache.has(key)) return zhCache.get(key);
  try {
    const r = await fetch(`https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=ja|${lang}`);
    const d = await r.json();
    setCache(zhCache, key, d?.responseData?.translatedText || "");
  } catch { setCache(zhCache, key, ""); }
  return zhCache.get(key);
}

function currentSubtitle() {
  const el = document.querySelector(".player-timedtext-text-container");
  return el ? el.textContent.replace(/\s+/g, " ").trim() : "";
}

setInterval(() => {
  if (location.href !== lastUrl) {
    lastUrl = location.href;
    history.length = 0;
    histIdx = -1;
    loopIdx = -1;
    loopOn = false;
    shadowOn = false;
    lastText = "";
    shownText = "";
    updateOverlayOutline();
    if (overlay) overlay.style.display = "none";
    if (popup) { popupHovered = false; popup.style.display = "none"; }
  }
  if (!location.pathname.startsWith("/watch/")) return;
  const text = currentSubtitle();
  if (loopOn && loopIdx >= 0 && text && history[loopIdx] && text !== history[loopIdx].text && Date.now() - lastLoopSeek > 1500) {
    lastLoopSeek = Date.now();
    histIdx = loopIdx;
    const ms = Math.max(0, Math.floor((history[loopIdx].time - 0.5) * 1000));
    document.dispatchEvent(new CustomEvent("jimaku-seek", { detail: ms }));
    return;
  }
  if (text !== lastText) {
    const prev = lastText;
    lastText = text;
    if (shadowOn && prev && !loopOn) {
      const v = document.querySelector("video");
      if (v && !v.paused) {
        v.pause();
        if (!text) return;
      }
    }
    renderSubtitle(text);
  }
}, 300);

const pageScript = document.createElement("script");
pageScript.src = chrome.runtime.getURL("page.js");
document.documentElement.appendChild(pageScript);
pageScript.onload = () => pageScript.remove();

document.addEventListener("keydown", (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey || e.target.matches("input, textarea")) return;
  if (!location.pathname.startsWith("/watch/")) return;
  const key = e.key.toLowerCase();
  if (key === "a") seekHistory(-1);
  else if (key === "d") seekHistory(1);
  else if (key === "s") seekHistory(0);
  else if (key === "g") showGrammar(shownText);
  else if (key === "l") {
    loopOn = !loopOn;
    loopIdx = histIdx;
    updateOverlayOutline();
  }
  else if (key === "p") {
    shadowOn = !shadowOn;
    updateOverlayOutline();
  }
  else if (key === "escape" && popup?.style.display === "block") {
    popupHovered = false;
    popup.style.display = "none";
    document.querySelector("video")?.play();
  }
});

console.log("[jimaku-learn] loaded");
