// 畫畫樂園 App：iOS 專案（app/ios，由 npx cap add ios 產生）的客製設定。可以重複執行（已改過的不會再改）。
// 加 --check 只檢查不修改：設定少了任何一項就失敗（雲端打包前跑一次）。
//   - 只支援 iPad（TARGETED_DEVICE_FAMILY = 2）、只能橫向、全螢幕（不支援分割畫面，鎖方向必須）
//   - 存相簿用的說明文字（分享選單按「儲存影像」時 iOS 會問；沒寫這個 key 會閃退）
//   - 隱藏狀態列、出口加密申報（沒用加密 → 送審不用每次填）、App 語言繁中
//   - 隱私清單 PrivacyInfo.xcprivacy（不追蹤、不收集；@capacitor/filesystem 用到檔案時間 API，理由 C617.1）
// 用法：node app/ios-setup.mjs [--check]
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { createHash } from "crypto";

const APP = path.dirname(fileURLToPath(import.meta.url));
const IOS = path.join(APP, "ios/App");
const PLIST = path.join(IOS, "App/Info.plist");
const PBX = path.join(IOS, "App.xcodeproj/project.pbxproj");
const PRIVACY = path.join(IOS, "App/PrivacyInfo.xcprivacy");
const CHECK = process.argv.includes("--check");
const problems = [];

// ── Info.plist：用字串處理（檔案小、格式固定）；每個 key 設成指定值 ──
const LANDSCAPE = "\t<array>\n\t\t<string>UIInterfaceOrientationLandscapeLeft</string>\n\t\t<string>UIInterfaceOrientationLandscapeRight</string>\n\t</array>";
const WANT = [
  ["CFBundleDevelopmentRegion", "\t<string>zh-Hant</string>"],
  ["CFBundleLocalizations", "\t<array>\n\t\t<string>zh-Hant</string>\n\t</array>"],
  ["UISupportedInterfaceOrientations", LANDSCAPE],
  ["UISupportedInterfaceOrientations~ipad", LANDSCAPE],
  ["UIRequiresFullScreen", "\t<true/>"],
  ["UIStatusBarHidden", "\t<true/>"],
  ["UIViewControllerBasedStatusBarAppearance", "\t<false/>"],
  ["ITSAppUsesNonExemptEncryption", "\t<false/>"],
  ["NSPhotoLibraryAddUsageDescription", "\t<string>讓大人把小朋友畫好的畫存進「照片」。</string>"],
  ["UIRequiredDeviceCapabilities", "\t<array>\n\t\t<string>arm64</string>\n\t</array>"],   // 模板預設 armv7（32 位元，早就沒有這種 iPad）
];
let plist = fs.readFileSync(PLIST, "utf8").replace(/\r\n/g, "\n");
for (const [key, val] of WANT) {
  // 找 <key>X</key> 後面緊接的一個值（<string>…</string>、<true/>、<false/>、<array>…</array>）
  const re = new RegExp("(\\t*<key>" + key.replace(/[~]/g, "\\$&") + "</key>\\n)\\s*(<string>[^<]*</string>|<true/>|<false/>|<array>[\\s\\S]*?</array>)");
  const m = plist.match(re);
  const norm = s => s.replace(/\s+/g, "");
  if (m && norm(m[2]) === norm(val)) continue;
  if (CHECK) { problems.push(`Info.plist：${key} 不是指定值`); continue; }
  plist = m ? plist.replace(re, `$1${val}`) : plist.replace(/\n<\/dict>\n<\/plist>/, `\n\t<key>${key}</key>\n${val}\n</dict>\n</plist>`);
}
if (!CHECK) fs.writeFileSync(PLIST, plist);

// ── project.pbxproj：只支援 iPad；把 PrivacyInfo.xcprivacy 加進 App 的資源 ──
let pbx = fs.readFileSync(PBX, "utf8").replace(/\r\n/g, "\n");
const famBad = (pbx.match(/TARGETED_DEVICE_FAMILY = "1,2";/g) || []).length;
const famOk = (pbx.match(/TARGETED_DEVICE_FAMILY = 2;/g) || []).length;
if (famBad) { if (CHECK) problems.push("專案還支援 iPhone（TARGETED_DEVICE_FAMILY）"); else pbx = pbx.replaceAll('TARGETED_DEVICE_FAMILY = "1,2";', "TARGETED_DEVICE_FAMILY = 2;"); }
else if (famOk !== 2) problems.push(`TARGETED_DEVICE_FAMILY 應有 2 處（Debug／Release），實際 ${famOk}`);

// 建置編號：codemagic.yaml 用 agvtool 每次 +1，agvtool 要專案設 VERSIONING_SYSTEM = apple-generic（Apple QA1827）
const verN = (pbx.match(/VERSIONING_SYSTEM = "apple-generic";/g) || []).length;
if (verN === 0) {
  if (CHECK) problems.push("專案沒設 VERSIONING_SYSTEM（agvtool 改不了建置編號）");
  else pbx = pbx.replaceAll("\t\t\t\tCURRENT_PROJECT_VERSION = 1;\n", '\t\t\t\tCURRENT_PROJECT_VERSION = 1;\n\t\t\t\tVERSIONING_SYSTEM = "apple-generic";\n');
}

const REF = "D1A7A0022F00000000000001", BUILD = "D1A7A0022F00000000000002";   // 自訂的固定 ID（24 位十六進位，不跟 Xcode 產生的撞）
if (!pbx.includes(REF)) {
  if (CHECK) problems.push("PrivacyInfo.xcprivacy 沒加進 Xcode 專案");
  else {
    const edits = [
      ["/* End PBXBuildFile section */", `\t\t${BUILD} /* PrivacyInfo.xcprivacy in Resources */ = {isa = PBXBuildFile; fileRef = ${REF} /* PrivacyInfo.xcprivacy */; };\n/* End PBXBuildFile section */`],
      ["/* End PBXFileReference section */", `\t\t${REF} /* PrivacyInfo.xcprivacy */ = {isa = PBXFileReference; lastKnownFileType = text.xml; path = PrivacyInfo.xcprivacy; sourceTree = "<group>"; };\n/* End PBXFileReference section */`],
      ["\t\t\t\t504EC3131FED79650016851F /* Info.plist */,\n", `\t\t\t\t504EC3131FED79650016851F /* Info.plist */,\n\t\t\t\t${REF} /* PrivacyInfo.xcprivacy */,\n`],
      ["\t\t\t\t50B271D11FEDC1A000F3C39B /* public in Resources */,\n", `\t\t\t\t50B271D11FEDC1A000F3C39B /* public in Resources */,\n\t\t\t\t${BUILD} /* PrivacyInfo.xcprivacy in Resources */,\n`],
    ];
    for (const [find, rep] of edits) {
      const n = pbx.split(find).length - 1;
      if (n !== 1) { console.error(`❌ project.pbxproj 找不到插入點（出現 ${n} 次）：${find.trim()}\n   Capacitor 的 iOS 模板變了，請手動檢查`); process.exit(1); }
      pbx = pbx.replace(find, rep);
    }
  }
}
if (!CHECK) fs.writeFileSync(PBX, pbx);

// ── 隱私清單 ──
const PRIVACY_XML = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>NSPrivacyTracking</key>
	<false/>
	<key>NSPrivacyTrackingDomains</key>
	<array/>
	<key>NSPrivacyCollectedDataTypes</key>
	<array/>
	<key>NSPrivacyAccessedAPITypes</key>
	<array>
		<dict>
			<key>NSPrivacyAccessedAPIType</key>
			<string>NSPrivacyAccessedAPICategoryFileTimestamp</string>
			<key>NSPrivacyAccessedAPITypeReasons</key>
			<array>
				<string>C617.1</string>
			</array>
		</dict>
	</array>
</dict>
</plist>
`;
if (!fs.existsSync(PRIVACY) || fs.readFileSync(PRIVACY, "utf8").replace(/\r\n/g, "\n") !== PRIVACY_XML) {
  if (CHECK) problems.push("PrivacyInfo.xcprivacy 不存在或內容不對");
  else fs.writeFileSync(PRIVACY, PRIVACY_XML);
}

// ── 圖示、開機畫面不能是 Capacitor 預設的藍色 logo（比對 Capacitor 8.6 模板原檔的 sha256 前 16 碼） ──
const DEFAULT_SHA = new Set(["29e4777e319de3ee", "1b5002b74a5500e6"]);
const sha = f => createHash("sha256").update(fs.readFileSync(f)).digest("hex").slice(0, 16);
const XC = path.join(IOS, "App/Assets.xcassets");
for (const f of ["AppIcon.appiconset/AppIcon-512@2x.png", "Splash.imageset/splash-2732x2732.png", "Splash.imageset/splash-2732x2732-1.png", "Splash.imageset/splash-2732x2732-2.png"])
  if (DEFAULT_SHA.has(sha(path.join(XC, f)))) problems.push(`${f} 還是 Capacitor 預設圖：請執行 python app/make-art.py`);

if (problems.length) { console.error("❌ iOS 設定沒過：\n  " + problems.join("\n  ")); process.exit(1); }
console.log(CHECK ? "✅ iOS 設定檢查通過" : "✅ iOS 設定完成");
