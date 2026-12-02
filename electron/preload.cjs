const { contextBridge } = require('electron');

const chromeVersion = process.versions && process.versions.chrome ? process.versions.chrome : '134.0.0.0';
const chromeUserAgent = `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${chromeVersion} Safari/537.36`;

contextBridge.exposeInMainWorld('pappuDesktop', {
  isElectron: true,
  platform: process.platform,
  chromeUserAgent,
});
