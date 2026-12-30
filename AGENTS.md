# jimaku-learn — Agent 指南

個人用的 Chrome 擴充功能（Manifest V3）：在 Netflix 看日文字幕學日文——假名注音、點詞查義、一鍵存單字、SRS 複習、影子跟讀、AI 文法解析（選填）。

## 架構

無 build step、無框架、無相依套件，改完在 `chrome://extensions` reload 即生效。

| 檔案 | 職責 |
|---|---|
| `manifest.json` | MV3 設定。權限只有 `storage`；host 權限：Netflix、MyMemory、Jisho、OpenAI |
| `shared.js` | content/popup 共用：`DEFAULTS`、`INTERVALS`、dayKey、SRS 評分、streak、備份合併（純邏輯，有測試） |
| `content.js`（~490 行） | 主邏輯：字幕攔截與渲染、點詞彈窗、存詞、快捷鍵、跟讀、AI 解析 |
| `content.css` | 字幕浮層與彈窗樣式 |
| `page.js`（10 行） | 注入頁面 context，攔 Netflix 播放器 API（content script 摸不到的東西走這裡） |
| `popup.html` / `popup.js` | 設定、SRS 複習、生詞列表、CSV 匯出、JSON 備份/匯入 |

## 資料（chrome.storage.local）

- `settings`：`{ furigana, zh, zhBlur, controls, fontSize, targetLang }`，預設值在 `shared.js` 的 `DEFAULTS`，content/popup 共用一份。
- `saved`：生詞陣列，元素 `{ word, reading, meaning, sentence, at, level, due }`。`level` 0–4 對應複習間隔 1/3/7/14/30 天（shared.js `INTERVALS`），`due` 為下次到期 timestamp。以 `word` 為唯一鍵，去重/刪除都用它。
- `stats`：`{ "YYYY-MM-DD": 複習次數 }`，保留一年。
- `apiKey`：使用者自填的 OpenAI key。**絕不寫進程式碼、commit、備份檔或 log。**

備份格式（popup.js）：`{ app: "jimaku-learn", version: 1, exportedAt, saved, stats, settings }`，不含 apiKey。匯入合併規則：同詞保留 level 較高者、stats 逐日取 max、格式錯誤不動現有資料。改格式要升 `version` 並保持舊版可匯入。

## 外部 API

- 字典：Jisho（`jisho.org/api/v1/search/words`）
- 翻譯：MyMemory（`api.mymemory.translated.net`，ja→zh-TW/en）
- AI 文法：OpenAI chat completions，僅在使用者填了 apiKey 時啟用

三者都可能失敗或限流：新程式碼要走既有的 fallback/快取路徑，不要假設一定成功，也不要在字幕渲染的熱路徑上加同步等待。

## 改程式的規矩

1. **先提案、確認後再改**（專案主人定的工作方式）：功能改動先講清楚做什麼、改哪幾個檔、大約幾行，等確認再動手。純 bug fix 可直接改，但要說明根因。
2. **只做 Netflix**，不要擅自擴充到其他串流網站；先把功能做深。
3. 不引入 build 工具、框架或 npm 相依；維持「clone 下來 load unpacked 就能跑」。
4. Netflix 是 SPA：換集/換頁不重載，content.js 有重置邏輯，改字幕攔截時注意別破壞它；字幕位置 clamp 依真實寬高計算，別改回固定值。
5. 快捷鍵：A 上一句、D 下一句、S 重播、L 單句循環、P 影子跟讀、G 文法解析、Esc 關閉。新增快捷鍵要避開 Netflix 原生鍵位與輸入框情境。
6. UI 文案用繁體中文；popup 深色底（#141414）、Netflix 紅（#e50914）點綴，沿用現有風格。
7. 改完至少跑 `node --check` 過語法與 `node --test`（shared.test.js），並說明手動驗證步驟（reload 擴充功能 → Netflix 開一集日文字幕 → 驗什麼）。無法真機驗證時明說，不要宣稱已驗證。
8. commit 訊息：`type: 繁體中文描述`（feat/fix/style/docs），一個 commit 一件事。

## 不要做

- 不要把 apiKey 或任何金鑰 commit 進 repo。
- 不要為了「上架 Chrome Web Store」改架構或加權限；上架等功能成熟再說，新增權限前先問。
- 不要刪使用者資料的遷移路徑：改 `saved`/`settings` 結構時，舊資料要能讀（缺欄位給預設值）。
