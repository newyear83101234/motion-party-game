# 畫畫樂園 iPad App 上架準備報告

> 2026-11-09 整理。分支 `claude/hopeful-herschel-e0cc50`（還沒合併到 master、網頁版沒有任何改變）。
> 外部事實（價格、規定、版本）都是 2026-11-09 查的，送審前要再確認一次。

## 〇、2026-12-07 更新（最新，先看這段）

**原版保留**：網頁版（含獵魔女團）完全沒動，小孩照常在網址上玩；另打標籤 `draw-original-2026-12-07` 指著上架前的原版。App 版是建置腳本從網頁版「複製一份再拿掉東西」，兩邊互不影響。

**這次做的**：
1. App 版跟上網頁版最新的 v=13（手機橫放版）。
2. **版權清理**（助手逐張看過 36 線稿、36 貼紙、6 背景、31 個介面圖）：
   - 獵魔女團 38 個檔：照舊整組拿掉，App 裡檔名與內容都查不到殘留。
   - 「有笑臉的蒸汽火車」（交通工具 vehicle-2）很像湯瑪士小火車 → App 版把臉換成圓形車頭門，魔法筆配色也跟著搬過去。
   - 背景音樂原本是 Gemini Lyria 生成，**Gemini API 條款不允許用在給 18 歲以下使用的服務** → App 版改用我用程式自己作的音樂盒曲（`app/make-bgm.py`，80 秒無縫循環，完全自有）。
   - 開發用的測試幾何圖、程式註解裡的別家 App 名稱，不進 App。
   - 確認沒問題：字型（粉圓，OFL 授權檔有附）、音效（Kenney／Freesound 都是 CC0＋自製）、程式套件（Capacitor，MIT）。
   - 形象有點像但不算侵權（信心低，沒改）：戴粉紅蝴蝶結的貓貼紙、小丑魚、藍身粉耳象。想更保險可以再換。
3. **打包固定用 Xcode 26.4**：Xcode 27 打包的話，iPad 會被允許把 App 拉成小視窗（Apple TN3192），版面還沒為這個準備。
4. **沒有 Mac 也能先驗編譯**：新增 GitHub Actions「畫畫樂園 App 試編譯」（公開 repo 免費、不簽章、不上傳），每次改 `app/` 自動跑。
5. 8 張商店截圖用最新版重拍（2732×2048）。
6. 安裝三個審過的 skill（只有說明文件、沒有程式）：`apple-appstore-reviewer`（GitHub 官方）、`capacitor-app-store`、`capacitor-apple-review-preflight`（Capgo，Capacitor 的公司），送審前用它們再跑一次預審。

**2026-11 之後 Apple 新增、這次補上的填寫項目**（App Store Connect 網頁上要填）：
- **年齡分級新問卷**（4+／9+／13+／16+／18+）：全部選「無」；2026-09 起多一題「有沒有社群媒體功能」→ 選「沒有」。預計結果 4+。
- **App 輔助使用（Accessibility）標籤**：官方說「自願」，但有開發者回報沒填會卡上線 → **要填**。誠實答法：VoiceOver、語音控制、較大字體、深色介面、減少動態、字幕、口述影像 都選「不支援」（畫畫遊戲以圖像操作為主；照實填不會被退件）。
- **德州等州的兒童 App 年齡驗證法**：Apple 說「法律要求的地區才必須」；本 App 不登入、不連網、不收集資料，先不接 Apple 的年齡範圍 API。若 Apple 之後寄信要求，再處理。

**你（阿葉）要做的，按順序**：
1. 👤 用 iPhone 的 **Apple Developer App** 申請個人開發者帳號（拍證件、付 99 美元／年）。
2. ✅（12-08 完成）聯絡信箱用現在的 Gmail，已填進隱私頁與 App 關於頁，隱私頁已上線（網址見第五段）。
3. ✅（12-08 阿葉決定）兒童類別年齡層選「5 歲以下」，描述維持「3～10 歲」不用改。
4. 帳號下來後照第四段 2～11 步（註冊套件 ID → 建 App → API 金鑰 → Codemagic → TestFlight 帶小孩試玩 → 填商店頁 → 送審）。每一步卡住截圖給我。

## 一、結論（11-09 版）

- **打包方式**：用 Capacitor 8（把網頁包成 iPad App 的工具，免費、開源）。App 版內容由腳本從網頁版自動複製，**拿掉獵魔女團**，其他功能一樣。
- **不用買 Mac**：用 Codemagic 雲端幫忙編譯、簽章、上傳（個人帳號每月 500 分鐘免費，一次大約 10～20 分鐘）。
- **總費用**：只有 Apple 開發者年費 99 美元。其他都免費。
- **已經做好**：App 專案、建置腳本、家長關卡、存相簿、離線字型、App 圖示與開機畫面、雲端打包設定、隱私權政策頁、商店頁文字草稿、8 張商店截圖（`app/store/`）。
- **測試**：網頁版原本的整套測試 202 項全過（網頁版沒受影響）；App 版專用測試 24 項全過，模擬沒有網路時**完全沒有連外請求、沒有缺檔**；拿網頁版整套測試跑 App 版，前 149 項全過，到「按齒輪開設定」被家長關卡擋下（這正是要的效果）。
- **兩位審查官**：索隆、米卡莎都認為資料流與家長關卡沒問題；送審前必須先處理「聯絡信箱」「隱私頁上線」「兒童年齡層」三件事（第六段）。
- **還不能做（要等帳號）**：簽章、上傳、TestFlight（Apple 的測試版安裝）、在真的 iPad 上試玩、送審。

## 二、做了什麼

| 檔案 | 用途 |
|---|---|
| `app/build-www.mjs` | 從網頁版複製出 App 內容（`app/www`），拿掉獵魔女團 38 個檔與程式裡的 kpop 資料，掛上 App 專用檔。網頁版改過、對不上就停下來報錯，不會靜靜漏改 |
| `app/overlay/js/draw-app.js`＋`css/draw-app.css` | App 專用：家長關卡（兩位數乘一位數，用國字出題）、存相簿改走 iPad 分享選單、設定裡加「ℹ️ 關於／隱私權政策」、藏掉「加入主畫面」提示 |
| `app/assets/huninn-app.woff2` | App 用的粉圓字型（只含畫面上的 301 個字，60KB），App 不用連 Google Fonts |
| `app/ios/` | iPad 專案（只支援 iPad、只能橫向、隱藏狀態列、隱私清單） |
| `app/ios-setup.mjs` | iOS 設定（可重複執行；`--check` 檢查有沒有漏） |
| `app/make-art.py` | 產生 App 圖示與開機畫面（用遊戲的變色龍吉祥物） |
| `app/test-app.cjs` | App 版測試（24 項）：模擬沒網路、模擬 iPad 原生功能 |
| `app/store/` | 8 張商店截圖（13 吋 iPad 橫向 2732×2048） |
| `codemagic.yaml` | 雲端打包設定 |
| `draw-privacy.html` | 隱私權政策＋支援頁（中英文） |

**拿掉的獵魔女團**：10 張線稿（含縮圖、魔法筆配色）、6 張扭蛋貼紙、演唱會舞台背景、主題圖示；程式裡的貼紙組、世界場景、舞台背景色。App 剩 6 個主題、36 張線稿、36 張貼紙。

**跟網頁版不一樣的地方（只有這些）**：
1. 按齒輪（設定）要先答一題乘法（國字出題，例「十八 乘以 三 等於多少？」）。連錯 3 次，1 分鐘內不出新題。
2. 按 📥 存相簿要先答一題，答對後打開 iPad 分享選單（選「儲存影像」就存進照片，也能傳給家人）。
3. 設定裡多一顆 ℹ️：關於、隱私權政策、素材來源。
4. 沒有「加入主畫面」提示。

## 三、打包方案與費用（2026-11-09 查）

| 方案 | 費用 | 要不要 Mac | 難度 | 結論 |
|---|---|---|---|---|
| **Codemagic** | 個人帳號每月 500 分鐘免費，超過每分鐘 0.095 美元 | 不用 | 低（自動簽章、直接上傳） | ✅ 第一選擇 |
| GitHub Actions | 公開 repo 免費 | 不用 | 中（簽章要試錯） | 備案 |
| VoltBuilder | 約 15 美元／月（有 15 天試用） | 不用 | 低～中 | 付費備案（要先問阿葉） |
| Capawesome Cloud | 19 美元／月起，沒有免費版 | 不用 | 低 | 不需要 |
| Capgo Build | 14 美元／月起 | 不用，但憑證要自己做 | 中 | 不需要 |
| Xcode Cloud | 開發者計畫含 25 小時／月 | **第一次設定要 Mac** | — | ❌ 不可行 |
| Ionic Appflow | 2025-02 停止賣給新客戶 | — | — | ❌ 不可選 |

App Store Connect（建 App、填商店頁、上傳截圖、送審）全部可以在 Windows 的瀏覽器完成。

## 四、阿葉要做的步驟（Claude 不能代做的打 👤）

1. 👤 用 iPhone／iPad 的 **Apple Developer App** 申請個人開發者（拍證件、同意條款、付 99 美元）。核准通常要幾天。
2. 👤 到 developer.apple.com →「Identifiers」註冊套件 ID：`io.github.newyear83101234.drawpark`（建議用這個，**上傳過一次就不能改**）。
3. 👤 App Store Connect →「我的 App」→ 新增 App：平台 iOS、名稱「畫畫樂園」、主要語言繁體中文、套件 ID 選上一步那個、SKU 隨便填（例：drawpark01）。
4. 👤 App Store Connect →「使用者與存取權限」→「整合」→ 產生 API 金鑰（權限選「App 管理」），**下載 .p8 檔（只能下載一次）**，記下金鑰 ID、Issuer ID。.p8 不要傳給任何人、不要放進資料夾同步區。
5. 👤 用 GitHub 帳號登入 codemagic.io → 加入 `motion-party-game` 這個 repo → Teams → Integrations → Developer Portal → 填入步驟 4 的金鑰，名稱取 `codemagic`。
6. 👤 在 Codemagic 按「Start new build」→ 分支選 `claude/hopeful-herschel-e0cc50`（或合併後的 master）→ 工作流程選 `draw-app-ios`。第一次失敗很正常，把錯誤畫面截圖給 Claude 修。
7. 👤 成功後 App Store Connect 會出現這個版本 → TestFlight → 把自己加進「內部測試」→ iPad 裝 TestFlight App 安裝，**帶小孩實際玩一輪**（畫畫速度、存相簿、聲音、齒輪的題目）。
8. 👤 決定聯絡信箱 → Claude 填進隱私頁 → 把 `draw-privacy.html` 推上 master，用瀏覽器打開網址確認看得到。
9. 👤 App Store Connect →「商務」（Business）頁：宣告歐盟 DSA「不是交易者」（不宣告的話歐盟區不能上架）。
10. 👤＋Claude：填商店頁（第五段的文字可以直接貼）、上傳 `app/store/` 的 8 張截圖、年齡分級問卷、「專為兒童製作」與年齡層、App 隱私（未收集資料）、內容權利問卷（有沒有用到第三方內容：沒有）、版權欄、審核備註（第五段有草稿）、**選定要送審的建置版本**。
11. 👤 按「提交審查」。

**要阿葉先決定的事**：
- ✅ 隱私頁聯絡信箱：12-08 阿葉決定用現在的 Gmail，已上線。
- 隱私權政策頁要放到網路上，需要把 `draw-privacy.html` **推上 master**（網頁版其他東西不受影響）。要合併整個分支或只推這一頁，請阿葉點頭。
- ✅ 兒童類別年齡層：12-08 阿葉決定選「**5 歲以下**」（送審時在後台選這個，通過後不能改）。
- **App 名稱**：查過 App Store 台灣區、美國區沒有同名的「畫畫樂園」（只看搜尋前 15 筆；最接近的是「色彩樂園」「彩虹繪樂園」）。最後以 App Store Connect 建立時有沒有被擋為準。備用名稱（查過沒撞名）：畫畫小島、畫畫星球、彩虹畫室。
- 個人開發者在 App Store 上會**公開顯示 Apple 帳號上的本名**當作「開發者」。

## 五、商店頁草稿

> 字數上限：名稱、副標題各 30 字；促銷文字 170 字；描述 4000 字；關鍵字 100 字（逗號分隔、不加空格、不用重複名稱裡的字）。

- **名稱**：畫畫樂園
- **副標題**：小朋友的著色畫畫遊戲・離線無廣告
- **主要類別**：娛樂；**次要類別**：教育（索隆：著色遊戲放「教育」當主類別可能被問教育性，信心低）
- **價格**：免費（沒有內購）
- **促銷文字**：
  畫好的角色會跑進自己的小世界走來走去！36 張線稿、10 種魔法畫筆、扭蛋貼紙本、拼圖和躲貓貓。完全離線、沒有廣告、沒有內購。
- **描述**：

  給 3～10 歲小朋友的畫畫、著色遊戲。用手指畫，填色不會超出線，畫完角色還會動起來！

  【36 張線稿】動物、交通工具、恐龍、公主、海洋、甜點，每個主題分一顆星到三顆星，從大塊簡單到細緻挑戰。

  【10 種畫筆】馬克筆、蠟筆、彩虹筆、水彩、噴漆、霓虹、星星、鉛筆、粉筆，還有「魔法筆」——塗到哪裡，配好的顏色就出現在哪裡。

  【顏色和材質】30 種顏色（含膚色），還有亮粉、漸層、彩虹與愛心、星星、雪花等圖樣。

  【畫完的驚喜】完成大章、扭蛋貼紙、把畫彈成音樂、回放畫畫過程。

  【我的小世界】畫好的角色會被剪下來，住進主題場景裡走來走去，點一下還會跳。

  【更多玩法】鏡子魔法畫（對稱畫）、刮刮樂、把自己的畫變成拼圖、變色龍躲貓貓、每日扭蛋、貼紙本收集。

  【作品牆】作品自動存在 iPad 上，隨時接著畫；拍照做成相片卡。

  【給家長】
  ・完全離線，不需要網路
  ・不用帳號、沒有廣告、沒有內購、不收集任何資料
  ・設定與「存到相簿」需要大人答對算術題才能使用
  ・作品只存在這台 iPad 上

- **關鍵字**：著色,填色,塗鴉,畫圖,繪畫,兒童,幼兒,學齡前,恐龍,公主,動物,貼紙,拼圖,親子,無廣告,離線
- **隱私權政策網址**：https://newyear83101234.github.io/motion-party-game/draw-privacy.html（推上 master 後生效）
- **支援網址**：同上（頁面最下面有聯絡方式）
- **版權**：2026 阿葉的本名（英文或中文）
- **年齡分級問卷**：所有內容類題目（暴力、恐怖、賭博、醫療、成人內容…）都選「無」；沒有不受限的網路存取、沒有使用者自製內容分享、沒有聊天、沒有廣告 → 預計 **4+**
- **「專為兒童製作」**：是 → **兒童類別年齡層選「5 歲以下」**（12-08 阿葉已決定）。審核通過後這個選擇不能改。
- **App 隱私（隱私標籤）**：「是否從這個 App 收集資料？」選「否」→ 顯示「未收集資料」
- **歐盟 DSA 交易者身分**：免費、沒有廣告和內購的個人興趣作品 → 建議宣告「不是交易者」（宣告是交易者的話，地址、電話、email 會公開）
- **出口加密**：已在 App 設定裡宣告「沒有使用加密」，上傳後不用每次回答

- **審核備註**（App Review Information，給審查員看；另外要填聯絡人電話與信箱）：

  這是給 3～10 歲兒童的離線著色遊戲，不需要登入，所有圖片、音樂、字型都在 App 裡，不連網路、沒有任何第三方 SDK。設定（首頁右上角齒輪）與「存到相簿」（作品牆或拍照後的 📥）在家長關卡後面：畫面會用國字出一題乘法（例：「十八 乘以 三 等於多少？」），用螢幕上的數字鍵輸入答案（這題是 54）。連錯 3 次會鎖 1 分鐘。答對後存相簿會打開 iOS 分享選單。隱私權政策也可以在 App 內的設定 → ℹ️ 看到。所有內容（36 張線稿、畫筆引擎、貼紙、拼圖、躲貓貓、音效）都內建在 App 裡，可完全離線使用，作品存在本機，並使用 iPad 原生分享選單。背景音樂為開發者自製；圖案由開發者以 AI 工具製作；字型為 SIL OFL、音效為 CC0。

  **（建議貼英文版，審查員都看得懂）**：
  This is an offline coloring and drawing game for children aged 3–10. No login, no network access, no third-party SDKs, no ads, no in-app purchases, and no data collection. All content (36 line-art pages, the brush engine, stickers, puzzle and hide-and-seek modes, sounds and music) is bundled in the app and works fully offline; artwork is stored only on the device. Settings (gear icon, top right of the home screen) and "Save to Photos" (📥 in the gallery or after taking a photo) are behind a parental gate: a multiplication question written in Chinese numerals, answered with the on-screen keypad (example: 「十八 乘以 三」= 18 × 3 = 54). Three wrong answers lock the gate for one minute. After passing the gate, Save to Photos opens the native iOS share sheet. The privacy policy is also available in-app under Settings → ℹ️. Music was composed by the developer; illustrations were made by the developer with AI tools; the font is under SIL OFL and sound effects are CC0.

- **截圖**（13 吋 iPad 橫向 2732×2048）：`app/store/` 8 張（畫畫、十種畫筆、我的小世界、首頁主題、貼紙本、鏡子畫、拼圖、躲貓貓），用 App 版內容在電腦上自動截的。拿到 TestFlight 後也可以改用 iPad 真機截圖。重截指令見第八段。

## 六、審查官結論（2026-11-09）

**索隆（上架與商店政策）**：目前不可送審——帳號、聯絡信箱、隱私頁上線都還沒好；其他設定大致正確。
- ✅ 隱私頁聯絡信箱已填、頁面已上線（12-08）
- ✅ 年齡層：12-08 阿葉決定「5 歲以下」，跟描述一致
- 🔴 報告漏了截圖 → 已補 8 張（`app/store/`，尺寸 2732×2048 已驗證）
- 🟡 `armv7` 要改 `arm64` → 已改（`ios-setup.mjs` 會自動套用與檢查）
- 🟡 建置編號工具 agvtool 需要 `VERSIONING_SYSTEM` → 已補
- 🟡 主類別「教育」可能被問 → 改建議「娛樂」為主
- 🟡 描述別用「原創」（素材是 AI 生成）→ 已拿掉
- 🟡 審核備註要說明家長關卡怎麼過 → 已補草稿；漏掉的 DSA、內容權利、選建置版本 → 已補進第四段
- 🟡 `UIRequiresFullScreen`（鎖橫向用）從 iPadOS 26 起標為「之後會淘汰」，現在送審沒問題 → 列入追蹤
- 做得好：家長關卡、完全離線、套件 ID 一致、只手動打包不浪費免費分鐘數、建置腳本對不上就停

**米卡莎（兒少隱私）**：有條件通過。資料流沒問題（零連網、零 SDK、零外部連結，隱私清單與「未收集資料」一致）。
- 🔴 隱私頁聯絡方式、上線 → 同上
- ✅ 年齡層 → 同上（已決定 5 歲以下）
- 🟡 家長關卡 9～10 歲有紙筆可能解得出來（信心低；算術題是業界常見做法）→ 加了「連錯 3 次鎖 1 分鐘」，防小孩一直換題亂猜
- 🟡 隱私政策補「iCloud 備份可能包含 App 資料（由 Apple 帳號決定）」「沒有資料可查閱或刪除」「來信只用來回覆」→ 已補（隱私頁與 App 內關於頁）
- 🟢 存相簿放在關卡後面是保守而正確的做法；沒找到繞過關卡的路（VoiceOver、鍵盤都會進關卡），要在 TestFlight 真機再試一次
- 做得好：零 SDK、零連結、暫存檔用完就刪、App 本身不傳圖

兩位都提醒：AI 生成素材（ChatGPT 線稿、Gemini 音樂）的商用條款，阿葉上架前自己看一下條款。

## 七、已知風險與待辦

**帳號下來後才能做的**：
- [ ] Codemagic 第一次實跑（簽章、上傳）——沒有 Mac，Xcode 專案從來沒有真的編譯過，第一次可能要修
- [ ] TestFlight 裝到真的 iPad 試：畫筆速度、存相簿（分享選單「儲存影像」）、背景音樂、從背景切回來聲音還在不在、開 VoiceOver 按齒輪也要跳題目
- [ ] 商店頁、截圖、問卷填寫與送審
- [ ] 追蹤：Apple 之後淘汰 `UIRequiresFullScreen` 時，iPad 可能被拉成小視窗，畫面要能跟著縮放

**已知風險**：
- **作品可能被系統清掉**：Capacitor 官方文件說，iPad 儲存空間不足時，iOS 可能清掉 App 裡網頁的資料（作品牆存在這裡）。網頁版也有同樣的問題。之後可以加「作品另存一份到 App 的檔案區」的備份。
- **存相簿要過家長關卡**：小朋友自己按 📥 會被擋，要找大人。這是 Apple 兒童類別比較保守的做法（有前例：能把圖分享出去的兒童 App 被要求加家長關卡）。
- App 圖示目前用吉祥物放大（原圖 600 像素，放大到 1024 會有點軟），之後可以請 GPT 重畫一張 1024 的。
- 線稿 PNG 一張約 2MB，App 約 83MB（App Store 規定 200MB 以下可以用行動網路下載，沒問題）。

## 八、給之後的 Claude：怎麼重建

```
cd app
npm ci                       # 第一次
node build-www.mjs           # 從網頁版產生 app/www（網頁版改過、修補點對不上會停）
node ios-setup.mjs --check   # iOS 設定檢查
npx cap sync ios             # 把 www 複製進 iOS 專案
node test-app.cjs            # App 版測試（模擬離線＋iPad 原生）
```
- 網頁版加了新中文字 → `node build-www.mjs --font`（要網路）重產字型，commit `app/assets/`。
- 網頁版升 `?v=` 版號 → `build-www.mjs` 的 PATCHES 裡兩處 `?v=12` 要跟著改。
- 重截商店圖：`cd app/www && python -m http.server 8766`，另一個視窗 `DPR=2 DRAW_URL=http://127.0.0.1:8766/index.html node tools/draw-test/tour.js <輸出資料夾> 1366 1024`
- 換圖示：改 `app/make-art.py` 或直接換 `app/ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png`（1024×1024、不能有透明）。
