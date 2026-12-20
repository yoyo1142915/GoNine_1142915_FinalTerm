// 1142915+FinalTerm 九路圍棋 Web 版
// 這個專案只負責把 wwwroot 內的靜態網頁(HTML/CSS/JS)用本機伺服器開起來。
var builder = WebApplication.CreateBuilder(args);
var app = builder.Build();

app.UseDefaultFiles();   // 預設開啟 wwwroot/index.html
app.UseStaticFiles();

app.Run();
