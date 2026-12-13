const { app, BrowserWindow } = require("electron");
app.whenReady().then(() => {
  const win = new BrowserWindow({
    width: 960,
    height: 720,
    show: true,
    webPreferences: { backgroundThrottling: false },
  });
  win.webContents.setAudioMuted(true);
  win.loadURL("about:blank");
});
