// 在 Netflix 頁面環境執行，接收 content.js 的跳轉事件
document.addEventListener("jimaku-seek", (e) => {
  try {
    const api = window.netflix.appContext.state.playerApp.getAPI().videoPlayer;
    const id = api.getAllPlayerSessionIds()[0];
    api.getVideoPlayerBySessionId(id).seek(e.detail);
  } catch (err) {
    console.warn("[jimaku-learn] seek failed", err);
  }
});
