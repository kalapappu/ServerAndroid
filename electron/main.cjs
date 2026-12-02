const { app, BrowserWindow, Menu, session, shell, dialog } = require('electron');
const path = require('path');

const CHROME_VERSION = process.versions && process.versions.chrome ? process.versions.chrome : '134.0.0.0';
const CHROME_USER_AGENT = `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${CHROME_VERSION} Safari/537.36`;
const fs = require('fs');
const net = require('net');
const http = require('http');
const { spawn, execFileSync } = require('child_process');

// Single instance lock so Telegram Bot never polls twice on the same PC
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.exit(0);
}

let mainWindow = null;
let serverProcess = null;
let activePort = 3000;

const BLANK_ENV_TEMPLATE = `# ==============================================================================
# Pappu Only Etsy — Buyer API Keys Configuration
# S S Soft Automation Technologies (admin@sairatex.com)
# ==============================================================================
# Apni keys "=" ke foran baad paste karein, Ctrl+S se Save karein,
# phir App menu mein "API Keys & Setup -> Restart Engine & Reload Keys" click karein.
# ==============================================================================

# 1. Primary & Backup Free AI Text Keys (7-AI Auto-Fallback)
# Gemini AI API Key (FREE ya Paid — aistudio.google.com/apikey)
GEMINI_API_KEY=
# Groq Cloud (FREE ultra-fast Llama — console.groq.com/keys)
GROQ_API_KEY=
# OpenRouter API Key (Optional Backup AI — openrouter.ai)
OPENROUTER_API_KEY=
# GitHub Models Token (FREE — github.com/marketplace/models)
GITHUB_MODELS_TOKEN=
# Mistral AI API Key (FREE tier — console.mistral.ai)
MISTRAL_API_KEY=
# NVIDIA NIM API Key (FREE credits — build.nvidia.com)
NVIDIA_API_KEY=

# 2. Telegram Bot Token (FREE — @BotFather se hasil karein)
TELEGRAM_BOT_TOKEN=

# 3. Etsy Open API v3 (Optional — developers.etsy.com se free Keystring)
ETSY_API_KEYSTRING=
ETSY_SHARED_SECRET=

# 4. Optional: Sirf apni Telegram Chat ID allow karne ke liye
TELEGRAM_ALLOWED_CHAT_ID=

# 5. AI Mockup Providers (Optional — Pollinations & Studio Mockup bina key ke bhi FREE chalte hain!)
# Cloudflare Workers AI (FREE ~150 FLUX images/day — dash.cloudflare.com)
CLOUDFLARE_ACCOUNT_ID=
CLOUDFLARE_API_TOKEN=
# Pollinations AI (Optional speed key)
POLLINATIONS_API_KEY=
# Leonardo.ai Studio API (Optional)
LEONARDO_API_KEY=

# 6. License Verification Server (Do NOT change)
KEYVAULT_VERIFY_URL=https://script.google.com/macros/s/AKfycbzMgkZGfRpF-45hOSPr0O31TLf8frCg-06-J_qobSEm4cwooCar3WpIUlOwQD1vTA8DXA/exec
`;

function getUserConfigPaths() {
  const userDir = app.getPath('userData');
  const envPath = path.join(userDir, '.env');
  const dataDir = path.join(userDir, 'data');
  if (!fs.existsSync(userDir)) fs.mkdirSync(userDir, { recursive: true });
  if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
  if (!fs.existsSync(envPath)) {
    fs.writeFileSync(envPath, BLANK_ENV_TEMPLATE, 'utf8');
  }
  return { userDir, envPath, dataDir };
}

function findAvailablePort(startPort) {
  return new Promise((resolve) => {
    const tester = net.createServer();
    tester.once('error', () => resolve(findAvailablePort(startPort + 1)));
    tester.once('listening', () => {
      const port = tester.address().port;
      tester.close(() => resolve(port));
    });
    tester.listen(startPort, '127.0.0.1');
  });
}

function waitForServerReady(port, timeoutMs = 20000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const check = () => {
      const req = http.get(`http://127.0.0.1:${port}/api/config/status`, (res) => {
        res.resume();
        if (res.statusCode === 200) {
          resolve();
        } else if (Date.now() - start > timeoutMs) {
          reject(new Error(`Server responded with status ${res.statusCode}`));
        } else {
          setTimeout(check, 250);
        }
      });
      req.on('error', () => {
        if (Date.now() - start > timeoutMs) {
          reject(new Error('Local Pappu Only Etsy engine timed out starting.'));
        } else {
          setTimeout(check, 250);
        }
      });
    };
    check();
  });
}

function stopBackendServer() {
  if (!serverProcess) return;
  const proc = serverProcess;
  serverProcess = null;
  const pid = proc.pid;
  try {
    if (proc.stdin && !proc.stdin.destroyed) {
      proc.stdin.end();
    }
  } catch {
    // Ignore
  }
  if (pid && process.platform === 'win32') {
    try {
      execFileSync('taskkill', ['/PID', String(pid), '/T', '/F'], {
        stdio: 'ignore',
        windowsHide: true,
        timeout: 3000,
      });
      return;
    } catch {
      // Fall through to proc.kill
    }
  }
  try {
    proc.kill('SIGKILL');
  } catch {
    // Ignore already exited
  }
}

async function startBackendServer() {
  stopBackendServer();
  // Brief pause so Windows releases port 3000 cleanly before re-binding (keeps origin consistent!)
  await new Promise((r) => setTimeout(r, 250));
  const { envPath, dataDir } = getUserConfigPaths();
  activePort = await findAvailablePort(3000);

  const appRoot = app.getAppPath();
  // Unpacked server bundle sits outside asar for reliable Node execution
  const unpackedRoot = appRoot.replace('app.asar', 'app.asar.unpacked');
  const candidateServers = [
    path.join(unpackedRoot, 'dist-server', 'server.mjs'),
    path.join(appRoot, 'dist-server', 'server.mjs'),
    path.join(__dirname, '..', 'dist-server', 'server.mjs'),
  ];
  const serverEntry = candidateServers.find((p) => fs.existsSync(p));
  if (!serverEntry) {
    throw new Error('Bundled backend engine (dist-server/server.mjs) not found.');
  }

  const candidateDists = [
    path.join(unpackedRoot, 'dist'),
    path.join(appRoot, 'dist'),
    path.join(__dirname, '..', 'dist'),
  ];
  const distDir = candidateDists.find((p) => fs.existsSync(path.join(p, 'index.html'))) || candidateDists[0];

  // Use Electron's built-in Node runtime (ZERO Node.js installation needed on buyer's PC!)
  // Pipe stdin so backend instantly self-terminates if Electron exits or crashes (zero Task Manager zombies!)
  serverProcess = spawn(process.execPath, [serverEntry], {
    cwd: path.dirname(serverEntry),
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: '1',
      PAPPU_ELECTRON_PARENT: '1',
      NODE_ENV: 'production',
      PORT: String(activePort),
      PAPPU_HOST: '127.0.0.1',
      PAPPU_ENV_PATH: envPath,
      PAPPU_DATA_DIR: dataDir,
      PAPPU_DIST_DIR: distDir,
      APP_URL: `http://127.0.0.1:${activePort}`,
    },
    stdio: ['pipe', 'ignore', 'ignore'],
    windowsHide: true,
  });

  await waitForServerReady(activePort);
  return activePort;
}

function openKeysInNotepad() {
  const { envPath } = getUserConfigPaths();
  if (process.platform === 'win32') {
    spawn('notepad.exe', [envPath], { detached: true, stdio: 'ignore' }).unref();
  } else {
    shell.openPath(envPath);
  }
}

async function restartEngineAndReload() {
  try {
    const port = await startBackendServer();
    if (mainWindow && !mainWindow.isDestroyed()) {
      await mainWindow.loadURL(`http://127.0.0.1:${port}`);
    }
    dialog.showMessageBox(mainWindow, {
      type: 'info',
      title: 'Pappu Only Etsy — Engine Reloaded',
      message: 'API Keys & Telegram Bot Successfully Reloaded!',
      detail: 'Aapki saved keys ab active ho chuki hain.',
    });
  } catch (err) {
    dialog.showErrorBox('Reload Failed', String(err?.message || err));
  }
}

function buildAppMenu() {
  const template = [
    {
      label: 'API Keys & Setup',
      submenu: [
        {
          label: 'Open API Keys Setup Screen (Easy Form)',
          accelerator: 'CmdOrCtrl+K',
          click: () => {
            if (mainWindow && !mainWindow.isDestroyed()) {
              mainWindow.webContents.executeJavaScript('window.dispatchEvent(new CustomEvent("pappu:open-api-keys"))').catch(() => undefined);
            }
          },
        },
        {
          label: 'Open Raw Keys File (Notepad Backup)',
          click: () => openKeysInNotepad(),
        },
        {
          label: 'Restart Engine & Reload Keys',
          accelerator: 'CmdOrCtrl+Shift+R',
          click: () => restartEngineAndReload(),
        },
        { type: 'separator' },
        {
          label: 'Open Config Folder',
          click: () => shell.openPath(getUserConfigPaths().userDir),
        },
        { type: 'separator' },
        {
          label: 'Exit Pappu Only Etsy',
          accelerator: 'Alt+F4',
          click: () => {
            stopBackendServer();
            app.exit(0);
          },
        },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { role: 'togglefullscreen' },
      ],
    },
    {
      label: 'Help & Support',
      submenu: [
        {
          label: 'About Pappu Only Etsy',
          click: () => {
            dialog.showMessageBox(mainWindow, {
              type: 'info',
              title: 'Pappu Only Etsy — Desktop Edition',
              message: 'Pappu Only Etsy — Commercial Windows Edition',
              detail:
                'Developed by S S Soft Automation Technologies\nSupport: admin@sairatex.com\nWhatsApp: +92 316 1146799\n\nTip: Press Ctrl+K anytime to add or edit your Gemini / Telegram API keys.',
            });
          },
        },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// ============================================================================
// PHASE 4: Compact In-App AI Studio & AI Chat Workspace Support (Electron PC).
// Strictly app-side framing (webviewTag + persist:ai_studio + Chrome UA).
// ZERO external page DOM modification, ZERO CSS/JS injection, ZERO scraping.
// ============================================================================

app.on('web-contents-created', (_event, contents) => {
  try {
    if (contents.getType() !== 'webview') return;
    contents.setUserAgent(CHROME_USER_AGENT);
    contents.setWindowOpenHandler(({ url }) => {
      const target = String(url || '');
      if (/^https:\/\/([a-z0-9-]+\.)?perchance\.org(\/|$)/i.test(target)) {
        try {
          contents.loadURL(target);
        } catch {
          // Ignore navigation errors
        }
        return { action: 'deny' };
      }
      if (!target || target === 'about:blank' || /^https:\/\/(accounts\.google\.com|([a-z0-9-]+\.)?puter\.com)/i.test(target)) {
        return {
          action: 'allow',
          overrideBrowserWindowOptions: {
            width: 480,
            height: 660,
            autoHideMenuBar: true,
            webPreferences: {
              partition: 'persist:ai_studio',
              contextIsolation: true,
              nodeIntegration: false,
            },
          },
        };
      }
      return { action: 'deny' };
    });
  } catch {
    // Non-fatal
  }
});

function createWindow() {
  const iconCandidates = [
    path.join(__dirname, 'icon.ico'),
    path.join(__dirname, 'icon.png'),
    path.join(__dirname, '..', 'public', 'assets', 'pappu-logo.png'),
  ];
  const iconPath = iconCandidates.find((p) => fs.existsSync(p));

  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 1024,
    minHeight: 680,
    title: 'Pappu Only Etsy — Commercial Desktop Edition',
    backgroundColor: '#090d16',
    icon: iconPath,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: true,
    },
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  // Intercept AI Studio / AI Chat routes so they ALWAYS stay inside Main Workspace Area (never external Chrome)
  mainWindow.webContents.setWindowOpenHandler(({ url, frameName }) => {
    if (
      frameName === 'pappu-ai-image' ||
      frameName === 'pappu-ai-chat' ||
      /^https:\/\/([a-z0-9-]+\.)?perchance\.org\/ai-text-to-image-generator/i.test(url || '')
    ) {
      const mode = frameName === 'pappu-ai-chat' || /#edit$/i.test(url || '') ? 'chat' : 'image';
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents
          .executeJavaScript(
            `window.dispatchEvent(new CustomEvent('pappu:open-ai-workspace', { detail: { mode: ${JSON.stringify(mode)} } }))`
          )
          .catch(() => undefined);
      }
      return { action: 'deny' };
    }
    if (
      !url ||
      url === 'about:blank' ||
      url.startsWith('http://127.0.0.1') ||
      url.startsWith('http://localhost') ||
      /^https:\/\/([a-z0-9-]+\.)?puter\.com(\/|$)/i.test(url)
    ) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 520,
          height: 680,
          autoHideMenuBar: true,
          webPreferences: {
            contextIsolation: true,
            nodeIntegration: false,
          },
        },
      };
    }
    shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
    stopBackendServer();
  });

  // Lightweight loading screen while local backend initializes (<1s)
  mainWindow.loadURL(
    'data:text/html;charset=utf-8,' +
      encodeURIComponent(`
      <!doctype html>
      <html>
        <body style="margin:0;height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;background:#090d16;color:#f8fafc;font-family:Segoe UI,system-ui,sans-serif;">
          <h2 style="margin:0 0 8px;font-size:24px;color:#22d3ee;">Pappu Only Etsy</h2>
          <p style="margin:0;color:#94a3b8;font-size:14px;">Starting Desktop Automation Engine &amp; Telegram Bot...</p>
        </body>
      </html>
    `)
  );
}

app.on('second-instance', () => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  }
});

app.whenReady().then(async () => {
  try {
    session.fromPartition('persist:ai_studio').setUserAgent(CHROME_USER_AGENT);
  } catch {
    // Non-fatal
  }
  buildAppMenu();
  createWindow();
  try {
    const port = await startBackendServer();
    if (mainWindow && !mainWindow.isDestroyed()) {
      await mainWindow.loadURL(`http://127.0.0.1:${port}`);
    }
  } catch (err) {
    dialog.showErrorBox(
      'Pappu Only Etsy — Startup Error',
      `Could not start local engine:\n${err?.message || err}`
    );
  }
});

app.on('before-quit', () => {
  stopBackendServer();
});

app.on('window-all-closed', () => {
  stopBackendServer();
  app.exit(0);
});

process.on('exit', () => {
  stopBackendServer();
});
