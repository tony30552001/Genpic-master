# 實作計畫：影片旁白試聽、背景配樂與角色／產品生圖

> 狀態：提案（未實作）。第一階段為旁白試聽＋背景配樂；第二階段為角色與產品以圖片模型生成參考圖，第一階段完成後才開始。
> 定案 prototype 封存於本機 throwaway 分支 `prototype/video-audio-ui`（C2：`9f21534`；G3＋H2：`fc948bb`），不推送。

## 目標

1. **旁白語音試聽**：在挑選台灣中文旁白人聲（曉臻、雲哲、曉雨）時可直接試聽固定範例句；首次由 Azure AI Speech 合成後快取於 Azure Blob，之後試聽不再重複計費。
2. **背景配樂（BGM）**：
   - 內建 7 首 **CC0 1.0** 純器樂配樂（免署名、可商用），並支援使用者上傳 MP3／WAV。
   - 合成時無縫循環、片頭淡入、片尾淡出，並依旁白自動避讓（Smart Ducking），提供「輕柔／適中／偏強」三段音量。
   - AI 發想分鏡時依主題與語氣推薦一首內建配樂（使用者可切換或關閉）。
3. **角色與產品生圖（第二階段）**：以文字生成正面圖，再以正面圖為參考補生其他角度。

---

## 第一階段：旁白試聽與背景配樂

### 1. CC0 配樂曲庫（單一來源）

來源為 `FreePD CC0`（Internet Archive 典藏，Kevin MacLeod 與 Bryan Teoh 的公眾領域作品）。原本採用的 AERIS MUSIC 曲目由同一範本生成，試聽時聽起來都像同一首，已全數替換；新增曲目前須比對前 15 秒試聽確認風格可明顯區分。下載後統一以 FFmpeg 轉為 `48kHz / stereo / 128kbps MP3`，並以 `loudnorm` 做響度正規化，存放於 `api/assets/bgm/`；`api/assets/bgm/LICENSES.md` 紀錄每首出處與 CC0 1.0 聲明。

| `trackId` | 中文名稱 | 風格標籤 | 來源（CC0 1.0） | 適用場景 |
| --- | --- | --- | --- | --- |
| `corporate-bright` | 明亮企業 | 輕快正向 | FreePD `upbeat/Inventing Flight.mp3` | 產品發表、公司簡介、成果展示 |
| `corporate-clean` | 清爽簡約 | 乾淨俐落 | FreePD `upbeat/From Page to Practice.mp3` | 操作教學、SOP 流程導覽 |
| `upbeat-energy` | 活力動感 | 節奏明快 | FreePD `misc/Funkeriffic.mp3` | 活動宣傳、快節奏介紹 |
| `upbeat-playful` | 輕鬆活潑 | 親切有趣 | FreePD `upbeat/here_we_go.mp3` | 日常分享、生活化短片 |
| `warm-chill` | 溫暖舒緩 | 柔和感性 | FreePD `misc/Wisdom in the Sun.mp3` | 品牌故事、溫馨回顧 |
| `calm-ambient` | 平靜專注 | 低調陪襯 | FreePD `misc/Infinite Peace.mp3` | 長篇解說、知識型簡報 |
| `lofi-focus` | 質感 Lofi | 現代沉穩 | FreePD `electronic/Meditating Beat.mp3` | 深度講解、設計與科技展示 |

- `api/_shared/videoBgm.js` 定義曲目清單、中繼資料、音量檔位與檔案解析；`/api/me` 以 `videoSettings.bgmTracks` 回傳給前端，前端與 AI 代理都依此清單運作。
- 試聽與合成共用同一份資產：
  - 前端試聽：`GET /api/video-audio/bgm/:trackId` 由 `api/assets/bgm/<id>.mp3` 串流並加長效 `Cache-Control`。
  - 合成：`videoRenders.js` 首次使用某曲目時上傳到 Blob `generated` 容器的 `videos/bgm-presets/<id>-<sha256 前 12 碼>.mp3`（檔案內容變更即換新名稱），再簽發既有短效 SAS URL。內建與自訂配樂走同一套 Blob SAS 介面，不需把音檔打包進 Docker 映像或修改 `blob.py`。

### 2. 旁白語音試聽與快取

- 新增 `api/video-audio/index.js`，於 `api/server.js` 註冊：
  - `GET /api/video-audio/voices/:voiceId/preview`
  - `GET /api/video-audio/bgm/:trackId`
- 固定試聽句：`歡迎使用智繪影片旁白，這段試聽能協助您挑選最適合影片風格的語音。`
- 快取鍵：`videos/voice-previews/${voiceId}-${sha256(voiceId + text).slice(0, 8)}.wav`。
  - 先驗證登入、速率限制與 `isValidSpeechVoice(voiceId)`。
  - Blob 已有快取時直接串流 `audio/wav`（`Cache-Control: private, max-age=604800`），不呼叫 Azure AI Speech。
  - 無快取時以 `resolveSpeechConfig(tenantId)` 與 `synthesizeSpeech()` 合成（in-flight Promise 去重防止併發重複呼叫），寫入 Blob 後回傳。

### 3. 自訂配樂上傳（MP3／WAV）

- **資料庫遷移**：`db/migrations/047_audio_uploads.sql` 更新 **`uploads`** 資料表（見 `db/migrations/020_owner_scoped_uploads.sql`、`api/_shared/uploads.js`；不是 `user_uploads`）的 `purpose` CHECK 約束為 `('document', 'image', 'audio')`。
  - CI/CD 不跑 migration；推送程式碼前先在正式 PostgreSQL 執行 `node api/scripts/migrate.cjs 047_audio_uploads.sql`。
- **上傳與讀取**：
  - `api/_shared/uploadStorage.js`：`PURPOSE_LIMITS` 加入 `audio: 20 * 1024 * 1024`（20 MB）。
  - `api/uploads/index.js`：允許 `purpose === "audio"`，接受 `audio/mpeg`、`audio/mp3`、`audio/wav`、`audio/x-wav`、`audio/wave`。Windows 常把 MP3／WAV 標成 `application/octet-stream`，因此需依副檔名推斷型別並檢查檔頭（MP3：`ID3` 或 frame sync；WAV：`RIFF....WAVE`），檔頭不符時明確拒絕。
  - 新增 `GET /api/uploads/:id/audio`：驗證擁有權與 `ready` 狀態後串流回傳供試聽。
  - 前端以 `fetch`＋Bearer Token 取得 Blob，再交給 Web Audio 解碼播放（`<audio src>` 無法帶驗證標頭）。
- `api/_shared/videoProjects.js`：建立專案時若 `storyboard.global.bgm?.source === "upload"`，驗證該 `uploadId` 為目前使用者擁有的 `audio`／`ready` 上傳檔。

### 4. 分鏡 Schema、段落快取與 AI 推薦

- `api/_shared/videoStoryboard.js` 與 `src/lib/videoStoryboard.js` 同步擴充 `storyboard.global.bgm`：
  - `null`（無配樂，預設）
  - `{ source: "preset", trackId: "<id>", volume: "low" | "medium" | "high" }`
  - `{ source: "upload", uploadId: "<uuid>", fileName: "<string>", volume: "low" | "medium" | "high" }`
- `storyboardNeedsRender()`：`storyboard.global?.bgm` 非 `null` 時必須走 `video-render-service` 混音。
- **段落快取不得因後製設定失效（成本風險）**：`api/_shared/videoProjects.js` 的 `findReusableJobs` 以 `jobs.storyboard = $N::jsonb` 比對，而 `buildSegments`（`api/_shared/videoStoryboard.js`）會把整個 `storyboard.global` 放進 `segment.storyboard`。寫入段落的 `storyboard` 必須排除只影響後製合成的欄位（`bgm`、`voice`、`subtitles`、`transition`），避免只換配樂或音量就重新呼叫影片模型。實作時先確認這四個欄位是否確實不影響影片模型輸入，並以測試鎖住「只改 bgm 仍重用既有段落」。
- `api/_shared/videoStoryboardAgent.js`：
  - `SCHEMA` 加入 `global.bgm` 欄位說明與 7 首 `trackId` 的適用氛圍。
  - 發想分鏡時依內容語氣推薦一首內建配樂；使用者表明不要音樂時填 `null`。
  - `SCRIPT_RULES` 同步補上：腳本要求「不要背景音樂」時將 `global.bgm` 設為 `null`（目前只會關閉原生音訊）。
  - **修訂保護**：比照角色圖片，自訂配樂的 `uploadId` 不送進 `agentInput`；`agentStoryboard` 合併結果時保留原自訂配樂，除非使用者明確要求更換或移除，避免 LLM 遺失或捏造 UUID。

### 5. `video-render-service` 混音與自動避讓

- `app/main.py`：`RenderRequest` 新增選填 `bgm: BgmTrack | None`（`url`、`volume: "low" | "medium" | "high"`、`duckForNarration: bool = True`），納入 `assert_blob_urls` 檢查與下載流程。
- `app/media.py`：
  - `_can_stream_copy()` 在 `bgm is not None` 時回傳 `False`。
  - `has_any_audio` 必須納入 `bgm`，避免「純畫面＋配樂（無旁白、無原音）」被判定為無音軌。
  - 以 `-stream_loop -1 -i <bgm_path>` 循環覆蓋 `total_duration`，並明確取 `[<bgm_idx>:a:0]`（MP3 可能夾帶 ID3 封面圖，會被誤認為影像軌）；統一轉為 `48kHz / stereo / fltp`。
  - 淡入 `min(0.6, total_duration / 3)`、淡出 `min(1.5, total_duration / 2)`，避免極短片淡入淡出重疊。
  - 音量檔位（基準／避讓目標）：`low` `0.18`／約 `0.08`；`medium`（預設）`0.30`／約 `0.12`；`high` `0.45`／約 `0.18`。
  - **Smart Ducking**：旁白必須**先單獨混成 `[narr_mix]`**，再 `asplit=2[narr_out][narr_sc]`，只以 `[narr_sc]` 作為配樂 `sidechaincompress` 的側鏈（attack 約 80ms、release 約 450ms，說話時壓到基準約 40%），避免影片原音觸發壓低配樂。最後將原音（若有）、`[narr_out]` 與避讓後的配樂 `amix`，再接 `alimiter=limit=0.95`。
- `smoke.py`：新增「配樂＋旁白避讓＋淡出」端對端測試，並**量測旁白段與空檔段的配樂 RMS 差異**（Azure Speech WAV 電平偏低，`threshold` 預設值可能無法觸發），確保 `az acr build` 在 Debian FFmpeg 7.1 直接驗證。
- **模型原生音訊規則**：影片只要有任一幕旁白或設定配樂（`hasSoundtrack`，`api/_shared/videoStoryboard.js` 與 `src/lib/videoStoryboard.js` 的 `storyboardHasSoundtrack`），`api/_shared/videoRenders.js` 就讓全片所有影片 clip 的 `sourceAudio` 為 `"mute"`；兩者皆無才保留（`"keep"`）。`createVideoProject` 同時把 `generateAudio` 改為 `false`，不為會被靜音的原生音訊付費，前端「含音訊」選項停用並說明原因。原因：MiniMax 固定生成原生音訊，常含模型自創的含糊人聲，與旁白並存時聽起來像另一種語言。

### 6. 前端 UI/UX（定案：C2「混音時間軸・概覽」）

實作前依 `emil-design-eng`、`apple-design`、`find-animation-opportunities`、`animation-vocabulary` 審查。

- **共用 hook** `src/hooks/useAudioPreview.js`：以單一 Web Audio `AudioContext` 解碼（依片段 id 快取 `AudioBuffer`）並播放，管理載入／播放／錯誤狀態與卸載時停止、關閉 context；語音與配樂試聽互斥。切換專案或開始生成時主動停止試聽。
- **服務**：在 `src/services/` 對應的影片服務新增取得語音試聽、內建配樂與上傳音檔（沿用既有 `uploadFile`，`purpose: "audio"`）的函式。
- **「聲音」卡**（`AudioCard.jsx`，全片設定下方，Web 與 Phone 共用）；「全片設定」移除語音欄位，收合摘要顯示「聲音：人聲 · 配樂名」。`< lg` 預設收合，避免半高 `StoryboardSheet` 把第 1 幕擠出畫面。
- **試聽混音**：以 Web Audio API（`GainNode`）播放 8–10 秒真實混音示範（淡入 → 旁白時壓低到約 40% → 回升 → 淡出），三段音量的避讓差異可實際聽到；進度只顯示在按鈕的進度環，不在全片時間軸跑假播放線。
- **控制列**：旁白人聲 chip → Popover（每列：試聽＋名稱＋描述＋勾選）；配樂 chip → Popover（無配樂／7 首內建含 AI 推薦標記／自訂上傳／上傳按鈕，每列可試聽）；選了配樂才顯示「輕柔／適中／偏強」segmented。
- **時間軸（概覽）**：整片完整顯示、內部不放文字；頂部時間刻度（>60 秒每 20 秒，否則每 5 秒）；旁白列為淡色區塊；配樂列為 SVG 避讓曲線（淡入、旁白段壓低、淡出）。
  - 音量切換的曲線過場改用包覆群組 `transform: scaleY(level / 0.45)`、`transform-origin: bottom`，`220ms cubic-bezier(0.22, 1, 0.36, 1)`（不使用只有 Chromium 支援的 `transition-[d]`）；reduced-motion 沿用 repo 的 motion token 慣例（token 縮為 0.01ms，即直接切換）。
  - 每幕為覆蓋全高的 button，hover／focus 高亮並在下方 `aria-live` 列即時顯示「第 N 幕 · 起–迄　旁白」（零延遲，不加過場）；點擊 `scrollIntoView` 跳到分鏡卡並短暫亮框，reduced-motion 時改為 `behavior: "auto"` 與靜態邊框淡入淡出。
  - 觸控裝置：每幕僅約 10px，改以 `setPointerCapture` 支援水平拖曳預覽，下方摘要列提供「前往第 N 幕」按鈕（手機開啟 `ShotEditor`）。
  - 無旁白時改顯示「目前尚無旁白，配樂將以穩定音量播放」，並淡化人聲 chip。
  - 無配樂時配樂列顯示虛線「加入配樂」按鈕，開啟同一 Popover。
- **試聽按鈕**：進度環＋Play／Pause／Loader 交疊 blur 過場；語音首次合成顯示載入中。不加裝飾性跳動音波條。
- 沿用既有 `PopoverContent` 的 origin-aware 動畫，以及 `src/index.css` 對 `hover:` 的 `(hover: hover) and (pointer: fine)` 隔離。
- 完成後以 `verify-pixora` 進行 1440px 與 390px 截圖驗證，確認無橫向溢出、互動正常。

### 第一階段 Todos

1. **`bgm-cc0-assets`**：下載並驗證 7 首 CC0 MP3，轉碼與響度正規化後放入 `api/assets/bgm/`，建立 `LICENSES.md` 與 `api/_shared/videoBgm.js`。
2. **`db-migration-audio`**：`047_audio_uploads.sql`（`uploads.purpose` 加 `audio`）；擴充 `uploadStorage.js` 與 `api/uploads/index.js`（副檔名推斷、檔頭檢查、`GET /api/uploads/:id/audio`）。
3. **`voice-bgm-endpoints`**：`api/video-audio/index.js`（語音試聽＋Blob 快取、內建 BGM 串流），註冊於 `api/server.js`；`api/me/index.js` 回傳 `bgmTracks`；更新 `api/openapi.js`。
4. **`storyboard-bgm-agent`**：前後端 `global.bgm` schema、段落快取排除後製欄位、上傳擁有權檢查、預設配樂上傳 Blob、`videoRenderClient.js` 傳遞 `bgm`、AI 推薦與修訂保護、`SCRIPT_RULES` 同步。
5. **`render-service-bgm`**：`main.py`、`media.py`、`smoke.py` 實作循環、淡入淡出、三段音量與旁白側鏈避讓（含 RMS 實測），以本地與 `az acr build --no-push` 驗證。
6. **`frontend-audio-ui`**：`useAudioPreview`、`AudioCard`、`GlobalCard` 移除語音欄位、`StoryboardBoard`／`StoryboardSheet`／`VideoWorkspace` 接線，依上方 UI/動效規格打磨。
7. **`audio-bgm-verification`**：前後端單元測試（`videoBgm`、`videoAudio`、`videoStoryboard`、`videoRenders`、`videoProjects` 段落重用、`AudioCard`），執行 `vitest`、`pnpm lint`、`pnpm build`、`node --check` 與 `verify-pixora`。

### 部署順序

- 推送前先於正式 PostgreSQL 執行 `node api/scripts/migrate.cjs 047_audio_uploads.sql`。
- 同時更動 `services/video-render-service/` 與 `api/`＋`src/`，推送後會觸發 `Deploy video render service` 與 `Azure Static Web Apps CI/CD`，兩者都須綠燈。
- 不保留過時相容分支；合約、OpenAPI 與測試在同一次變更內更新。

---

## 第二階段：角色與產品以圖片模型生成參考圖

### 現況

- `global.characters` 每項需 2–4 張使用者上傳圖（`uploadIds[0]` 為正面，1–3 為參考），最多 3 個（`api/_shared/videoStoryboard.js`）；UI 在 `CharacterList.jsx`。
- 可沿用的生圖流程：`useVideoStoryboard.generateFrame()`（`generateImage` → `waitForImageJob` → `imageUrlToFile` → `uploadFile(file, "image")` → `setPreviews`）。模型由租戶政策決定：無參考圖走 `defaultModel`，有 `referenceUploadId` 走 `defaultEditModel`；不新增後端端點、不加前端模型選擇。

### 已確認的決策

- 兩種生成方式：
  1. **文字生成正面圖**：只要有外觀描述即可生成（名稱選填），搭配全片風格，`aspectRatio: "1:1"`、`purpose: "freeform"`、`imageLanguage: "none"`。
  2. **補生角度**：以正面圖為 `referenceUploadId`，用編輯模型生成其他角度。
- 「先挑再收」：正面圖生成後顯示候選，可「採用／重新生成」；採用後才出現「補生角度」，依剩餘名額（最多到 4 張）生成候選，每張可「採用／捨棄」。只有採用的圖才上傳並寫入 `uploadIds`。
- 「一次補齊」的併發上限為 2，每格獨立處理錯誤（含 429 限流），避免同時送 3 筆觸發租戶每分鐘限流。
- 新增類型 `kind: "character" | "product"`（必填），提示詞依類型區分：
  - 角色：全身正面、中性站姿、淺灰純色背景、均勻柔光、無文字；角度為側面、背面、3/4 側。
  - 產品：正面商品照、白底、棚拍柔光、主體完整入鏡、無文字或浮水印；角度為 45° 斜側、側面、背面。
  - 補生角度的提示詞要求保留外觀、配色、比例與細節，只改變視角。

### 架構

- **Schema**：前後端 character 加 `kind`；`videoStoryboardAgent.js` 的 `agentCharacters` 帶出 `kind`，`createCast` 的文字模式描述區分角色與產品。
- **Migration**：開啟舊專案會經 `inspectVideoStoryboard` → `normalizeStoryboard` 重新驗證，因此需要 `048_character_kind.sql`，為既有 `video_projects.storyboard` 及存有分鏡 JSON 的 `video_sessions` 內的角色補 `kind = 'character'`。
- **正面圖不可被靜默替換**：後端只存有序 `uploadIds`，不存角度鍵值。有其他角度圖時不允許清空正面圖（只能「替換正面圖」），否則側面圖會被升格成 `uploadIds[0]`。跳格填入的角度在重開後依序補位，UI 以「參考圖 1–3」呈現順序，不承諾固定角度位置。
- **草稿角色不得鎖住 AI 修訂**：`useVideoStoryboard.js` 的 `missingAngle()` 會把少於 2 張圖的角色判為 `invalid` 並鎖住修訂。新加入、未滿 2 張的角色先存在本地草稿，湊滿 2 張才寫入 `global.characters`；同時把錯誤文案改為指向「角色與產品」。
- **保留既有功能**：保留 `imageLabel`（對應腳本 `@Image1`）下拉選單；分鏡卡「設為角色」（`promoteReference`）建立的單圖角色在 H2 中自動展開。
- **Hook**：新增 `src/hooks/useCharacterImageGeneration.js`，負責候選狀態、AbortController、過期檢查（角色已刪或名額已滿時不套用）、上傳與錯誤；`useVideoStoryboard` 只提供 `previews`、`setPreviews`、`updateCharacter`。關閉看板、切換 `kind` 時中止進行中的生成並清除舊候選。

### UI（定案：G3 角度槽位＋H2 逐項展開）

- 區塊標題「角色與產品」加「選用」標記與說明「外觀需跨鏡頭一致時加入」；沒有角色時只顯示虛線按鈕「加入角色或產品」。
- 每個角色收合成一行摘要（button，`aria-expanded`）：正面圖頭像（無則佔位圖示）、名稱（空白顯示「未命名」）、類型・「N 張參考圖」或琥珀色「還缺 N 張」；生成中顯示轉圈；chevron 旋轉。一次只展開一個，新增角色自動展開。
- 展開／收合：`grid-template-rows` 0fr→1fr 搭配內層 `opacity`，展開 `220ms cubic-bezier(0.22, 1, 0.36, 1)`、收合 `160ms cubic-bezier(0.4, 0, 0.2, 1)`；收合區設 `inert`；reduced-motion 取消高度動畫，只保留 `150ms` 淡入淡出。列按鈕 `:active { transform: scale(0.985) }`、`120ms ease-out`。
- 展開內容（G3）：名稱＋類型切換（角色／產品，`radiogroup` 支援左右鍵）＋外觀描述；角度槽位 `grid-cols-2 sm:grid-cols-4`（`max-w-md`），空格有「上傳」與「AI」；沒有正面圖時其他格顯示「先有正面圖」；未填外觀描述時「AI」旁顯示提示「填寫外觀描述即可 AI 生成」。
- 候選圖：內側藍框；主按鈕「採用」，「重新生成／捨棄」為拉開間距的次要動作；可點擊放大檢視。載入完成以 scale-in＋blur 過場（`opacity 0, scale(0.97), blur(2px)` → 正常，`200ms cubic-bezier(0.22, 1, 0.36, 1)`），批次時 `40ms` stagger，不阻擋點擊。失敗顯示原因與「重試」。
- 底部「N／4 張」與「一次補齊 N 個角度」；刪除鈕加按壓回饋，已有圖片時需行內二次確認。
- 列表下方「新增角色或產品（N／3）」，達上限時隱藏。
- 錯誤沿用既有呈現方式，不靜默吞錯。

### 第二階段 Todos

8. **`character-kind-schema`**：character 加 `kind`（前後端 normalize、agent、`createCast`、`048_character_kind.sql` 與測試）。
9. **`character-gen-hook`**：`useCharacterImageGeneration`（文字生成正面圖、補生角度、併發上限 2、候選、中止與過期檢查）及單元測試。
10. **`character-gen-ui`**：依定案設計更新 `CharacterList.jsx`（Web／Phone 共用）、草稿角色與 `missingAngle()` 文案、正面圖替換規則，並通過 lint、vitest、build 與 `verify-pixora`。
