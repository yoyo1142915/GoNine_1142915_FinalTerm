1142915+FinalTerm  九路圍棋 Web 版
================================

【用 Visual Studio 開啟】
1. 雙擊 GoNine.sln(Visual Studio 2022,需安裝「ASP.NET 與網頁程式開發」工作負載與 .NET 8 SDK)。
2. 按 F5 或 Ctrl+F5,瀏覽器會自動開啟 http://localhost:5199 。

【不想用 Visual Studio 也能玩】
直接雙擊 GoNine/wwwroot/index.html 用瀏覽器開啟即可(全部是靜態網頁,音效為 Web Audio 即時合成,不需外部檔案)。
若要放到 GitHub Pages,把 wwwroot 內的檔案放到儲存庫根目錄即可。

【檔案結構】
GoNine/wwwroot/index.html    頁面(標題:1142915+FinalTerm 九路圍棋)
GoNine/wwwroot/css/style.css 霓虹介面樣式
GoNine/wwwroot/js/engine.js  規則引擎:氣、提子、禁自殺、打劫、面積計分
GoNine/wwwroot/js/audio.js   Web Audio 合成音效
GoNine/wwwroot/js/main.js    繪圖、動畫、粒子、操作、新手教學、棋譜回放
GoNine/Program.cs            僅負責以本機伺服器提供 wwwroot 靜態檔

【操作】
滑鼠移到棋盤:合法交叉點出現能量定位框,點擊落子。
P = 虛手、U = 悔棋;回放時 ←/→ 切換、空白鍵播放/暫停。
