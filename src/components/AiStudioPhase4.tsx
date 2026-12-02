import React, { useEffect, useRef, useState } from 'react';
import {
  ClipboardPaste,
  Download,
  ExternalLink,
  ImagePlus,
  MessageCircle,
  Minus,
  Plus,
  RefreshCw,
  Send,
  SlidersHorizontal,
  X,
} from 'lucide-react';

// ============================================================================
// PHASE 4 — White-label Compact In-App AI Studio & AI Chat Workspace Frame.
// 100% App-Side Framing: ZERO CSS/JS injection into external site, ZERO scraping,
// ZERO auto-generation. Our own app frame physically covers top & bottom bars
// while keeping the compact studio cleanly inside the Main Workspace Area
// (Left Sidebar + Top Header remain completely intact).
// ============================================================================

const AI_HOST = ['perchance', 'org'].join('.');
const AI_IMAGE_URL = `https://${AI_HOST}/ai-text-to-image-generator`;
const AI_CHAT_URL = `${AI_IMAGE_URL}#edit`;

const MASK_PREFS_KEY = 'pappu_ai_frame_mask_v1';

interface MaskOffsets {
  imageTop: number;
  imageBottom: number;
  chatTop: number;
  chatBottom: number;
}

const DEFAULT_MASK_OFFSETS: MaskOffsets = {
  imageTop: 52,
  imageBottom: 48,
  chatTop: 56,
  chatBottom: 44,
};

interface DesktopBridge {
  isElectron?: boolean;
  platform?: string;
  chromeUserAgent?: string;
}

declare global {
  interface Window {
    pappuDesktop?: DesktopBridge;
  }
}

interface WebviewElement extends HTMLElement {
  src: string;
  reload?: () => void;
  loadURL?: (url: string) => Promise<void> | void;
}

function isElectronDesktop(): boolean {
  if (typeof window === 'undefined') return false;
  if (window.pappuDesktop?.isElectron) return true;
  return /\bElectron\//i.test(navigator.userAgent || '');
}

function getChromeUserAgent(): string {
  if (typeof window !== 'undefined' && window.pappuDesktop?.chromeUserAgent) {
    return window.pappuDesktop.chromeUserAgent;
  }
  return 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36';
}

function loadMaskOffsets(): MaskOffsets {
  try {
    const raw = localStorage.getItem(MASK_PREFS_KEY);
    if (!raw) return DEFAULT_MASK_OFFSETS;
    const parsed = JSON.parse(raw) as Partial<MaskOffsets>;
    return {
      imageTop: clampMask(parsed.imageTop, DEFAULT_MASK_OFFSETS.imageTop),
      imageBottom: clampMask(parsed.imageBottom, DEFAULT_MASK_OFFSETS.imageBottom),
      chatTop: clampMask(parsed.chatTop, DEFAULT_MASK_OFFSETS.chatTop),
      chatBottom: clampMask(parsed.chatBottom, DEFAULT_MASK_OFFSETS.chatBottom),
    };
  } catch {
    return DEFAULT_MASK_OFFSETS;
  }
}

function clampMask(val: unknown, fallback: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(140, Math.round(n)));
}

export function openAiStudioWindow(kind: 'image' | 'chat'): boolean {
  const url = kind === 'chat' ? AI_CHAT_URL : AI_IMAGE_URL;
  // In Electron Desktop, keep studio strictly inside Main Workspace Area (never external Chrome)
  if (isElectronDesktop()) {
    window.dispatchEvent(new CustomEvent('pappu:open-ai-workspace', { detail: { mode: kind } }));
    return true;
  }
  try {
    const ua = (typeof navigator !== 'undefined' && navigator.userAgent) || '';
    const sw = (typeof window !== 'undefined' && window.screen && window.screen.width) || 9999;
    const sh = (typeof window !== 'undefined' && window.screen && window.screen.height) || 9999;
    const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua) || Math.min(sw, sh) < 520;
    if (isMobile) {
      const w = window.open(url, '_blank');
      return !!w;
    }
  } catch {
    // Fall through to compact popup below
  }
  const name = kind === 'chat' ? 'pappu-ai-chat' : 'pappu-ai-image';
  const specs = 'width=430,height=740,toolbar=no,menubar=no,location=no,scrollbars=yes,resizable=yes';
  try {
    const w = window.open(url, name, specs);
    if (w) {
      try {
        w.focus();
      } catch {
        // Ignore focus errors
      }
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      return true;
    } catch {
      return false;
    }
  }
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result || ''));
    r.onerror = () => reject(new Error('File read failed'));
    r.readAsDataURL(file);
  });
}

function normalizeImage(dataUrl: string): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const MAX = 2048;
        const scale = Math.min(1, MAX / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
        if (scale >= 1 && dataUrl.length < 6000000) {
          resolve(dataUrl);
          return;
        }
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(img.naturalWidth * scale));
        c.height = Math.max(1, Math.round(img.naturalHeight * scale));
        const ctx = c.getContext('2d');
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, c.width, c.height);
        resolve(c.toDataURL('image/png'));
      } catch {
        resolve(dataUrl);
      }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

// ----------------------------------------------------------------------------
// Compact App-Masked Studio Frame (440px wide, strictly inside Main Workspace)
// Physically covers external top & bottom bars using OUR OWN app frame only!
// ----------------------------------------------------------------------------

interface AppMaskedStudioFrameProps {
  mode: 'image' | 'chat';
  onModeChange: (mode: 'image' | 'chat') => void;
  onClose?: () => void;
  compactHeight?: number;
}

export function AppMaskedStudioFrame({
  mode,
  onModeChange,
  onClose,
  compactHeight = 680,
}: AppMaskedStudioFrameProps) {
  const isElectron = isElectronDesktop();
  const chromeUA = getChromeUserAgent();
  const targetUrl = mode === 'chat' ? AI_CHAT_URL : AI_IMAGE_URL;

  const [offsets, setOffsets] = useState<MaskOffsets>(() => loadMaskOffsets());
  const [showMaskTune, setShowMaskTune] = useState(false);
  const [loading, setLoading] = useState(isElectron);
  const [popupNote, setPopupNote] = useState<string | null>(null);
  const webviewRef = useRef<WebviewElement | null>(null);

  const topMask = mode === 'chat' ? offsets.chatTop : offsets.imageTop;
  const bottomMask = mode === 'chat' ? offsets.chatBottom : offsets.imageBottom;

  const updateOffset = (which: 'top' | 'bottom', delta: number) => {
    setOffsets((prev) => {
      const key: keyof MaskOffsets =
        mode === 'chat'
          ? which === 'top'
            ? 'chatTop'
            : 'chatBottom'
          : which === 'top'
            ? 'imageTop'
            : 'imageBottom';
      const next = { ...prev, [key]: clampMask(prev[key] + delta, prev[key]) };
      try {
        localStorage.setItem(MASK_PREFS_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage error
      }
      return next;
    });
  };

  const resetMask = () => {
    setOffsets(DEFAULT_MASK_OFFSETS);
    try {
      localStorage.setItem(MASK_PREFS_KEY, JSON.stringify(DEFAULT_MASK_OFFSETS));
    } catch {
      // Ignore storage error
    }
  };

  useEffect(() => {
    if (!isElectron) return;
    const wv = webviewRef.current;
    if (!wv) return;
    setLoading(true);
    const onStopLoading = () => setLoading(false);
    const onStartLoading = () => setLoading(true);
    wv.addEventListener('did-stop-loading', onStopLoading);
    wv.addEventListener('did-finish-load', onStopLoading);
    wv.addEventListener('did-fail-load', onStopLoading);
    wv.addEventListener('did-start-loading', onStartLoading);
    return () => {
      wv.removeEventListener('did-stop-loading', onStopLoading);
      wv.removeEventListener('did-finish-load', onStopLoading);
      wv.removeEventListener('did-fail-load', onStopLoading);
      wv.removeEventListener('did-start-loading', onStartLoading);
    };
  }, [isElectron, mode]);

  const handleReload = () => {
    if (isElectron && webviewRef.current) {
      setLoading(true);
      try {
        if (typeof webviewRef.current.reload === 'function') {
          webviewRef.current.reload();
        } else {
          webviewRef.current.src = targetUrl;
        }
      } catch {
        setLoading(false);
      }
    }
  };

  const handleOpenCompactPopup = () => {
    const ok = openAiStudioWindow(mode);
    setPopupNote(
      ok
        ? 'Compact 430x740 window khul rahi hai — image Copy karke yahan Paste ya Upload karein.'
        : 'Popup blocked — browser mein popups allow karein.'
    );
    setTimeout(() => setPopupNote(null), 3200);
  };

  return (
    <div
      className="w-full max-w-[440px] rounded-xl border border-slate-700/80 bg-slate-950 text-slate-100 shadow-xl overflow-hidden flex flex-col shrink-0"
      style={{ height: `${compactHeight}px` }}
    >
      {/* App-Owned Top Cover Header (physically sits above cropped top edge — zero external branding) */}
      <div className="relative z-20 flex items-center justify-between gap-2 px-3 py-2.5 bg-slate-900 border-b border-slate-800 shrink-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <div className="inline-flex rounded-lg bg-slate-950 p-0.5 border border-slate-800">
            <button
              type="button"
              onClick={() => onModeChange('image')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap ${
                mode === 'image' ? 'bg-orange-600 text-white' : 'text-slate-300 hover:text-white'
              }`}
            >
              <ImagePlus className="w-3 h-3" />
              <span>Image Studio</span>
            </button>
            <button
              type="button"
              onClick={() => onModeChange('chat')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap ${
                mode === 'chat' ? 'bg-cyan-600 text-white' : 'text-slate-300 hover:text-white'
              }`}
            >
              <MessageCircle className="w-3 h-3" />
              <span>AI Chat</span>
            </button>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setShowMaskTune((v) => !v)}
            title="Adjust app top and bottom cover height"
            className={`p-1.5 rounded-md border text-xs transition-colors ${
              showMaskTune
                ? 'bg-cyan-600/20 border-cyan-500/60 text-cyan-300'
                : 'border-slate-700 text-slate-300 hover:bg-slate-800 hover:text-white'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
          </button>
          {isElectron && (
            <button
              type="button"
              onClick={handleReload}
              title="Reload studio view"
              className="p-1.5 rounded-md border border-slate-700 text-slate-300 hover:bg-slate-800 hover:text-white"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          )}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              title="Close studio panel"
              className="p-1.5 rounded-md border border-slate-700 text-slate-300 hover:bg-slate-800 hover:text-white"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Optional App-Side Frame Mask Fine-Tune Strip (adjusts OUR app frame only — zero external DOM changes) */}
      {showMaskTune && (
        <div className="relative z-20 px-3 py-2 bg-slate-900/95 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px] shrink-0">
          <div className="flex items-center gap-1.5">
            <span className="text-slate-400">Top Cover:</span>
            <button
              type="button"
              onClick={() => updateOffset('top', -6)}
              className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200"
              aria-label="Decrease top cover"
            >
              <Minus className="w-3 h-3" />
            </button>
            <span className="font-mono w-9 text-center text-cyan-300">{topMask}px</span>
            <button
              type="button"
              onClick={() => updateOffset('top', 6)}
              className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200"
              aria-label="Increase top cover"
            >
              <Plus className="w-3 h-3" />
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-slate-400">Bottom Cover:</span>
            <button
              type="button"
              onClick={() => updateOffset('bottom', -6)}
              className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200"
              aria-label="Decrease bottom cover"
            >
              <Minus className="w-3 h-3" />
            </button>
            <span className="font-mono w-9 text-center text-cyan-300">{bottomMask}px</span>
            <button
              type="button"
              onClick={() => updateOffset('bottom', 6)}
              className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200"
              aria-label="Increase bottom cover"
            >
              <Plus className="w-3 h-3" />
            </button>
          </div>

          <button
            type="button"
            onClick={resetMask}
            className="text-[10px] font-semibold text-slate-300 hover:text-white underline"
          >
            Reset
          </button>
        </div>
      )}

      {/* Clipped Compact Viewport: Our own app clips top bar via negative top offset & covers bottom bar via solid app footer */}
      <div className="relative flex-1 overflow-hidden bg-slate-950">
        {isElectron ? (
          <>
            {loading && (
              <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-slate-950/90 text-slate-300 text-xs gap-2 pointer-events-none">
                <RefreshCw className="w-4 h-4 animate-spin text-cyan-400" />
                <span>{mode === 'chat' ? 'Loading AI Chat Workspace...' : 'Loading AI Image Studio...'}</span>
              </div>
            )}
            <div
              className="absolute inset-x-0"
              style={{
                top: `-${topMask}px`,
                bottom: `-${bottomMask}px`,
              }}
            >
              {React.createElement('webview', {
                key: mode,
                ref: (el: WebviewElement | null) => {
                  webviewRef.current = el;
                },
                src: targetUrl,
                partition: 'persist:ai_studio',
                useragent: chromeUA,
                allowpopups: 'true',
                style: {
                  width: '100%',
                  height: '100%',
                  border: '0',
                  display: 'flex',
                  background: '#090d16',
                },
              })}
            </div>
          </>
        ) : (
          /* Normal Web Browser / Preview mode: Exact 440px masked workspace layout preview + safe compact popup opener */
          <div className="h-full flex flex-col items-center justify-center p-5 text-center space-y-4 bg-gradient-to-b from-slate-900/70 to-slate-950">
            <div className="w-12 h-12 rounded-2xl bg-slate-800/90 border border-slate-700 flex items-center justify-center">
              {mode === 'chat' ? (
                <MessageCircle className="w-6 h-6 text-cyan-400" />
              ) : (
                <ImagePlus className="w-6 h-6 text-orange-400" />
              )}
            </div>
            <div className="space-y-1.5 max-w-xs">
              <h4 className="text-sm font-semibold text-white">
                {mode === 'chat' ? 'AI Chat Assistant (Compact Frame)' : 'AI Image Studio (Compact Frame)'}
              </h4>
              <p className="text-xs text-slate-300 leading-relaxed">
                Windows <strong className="text-cyan-300">.exe</strong> mein ye tool seedha isi{' '}
                <strong className="text-white">440px compact box</strong> ke andar khulta hai — upar ka{' '}
                <span className="font-mono text-cyan-300">{topMask}px</span> aur neeche ka{' '}
                <span className="font-mono text-cyan-300">{bottomMask}px</span> aapki apni app ka frame khud chhupa
                deta hai (bina external site ko chhede).
              </p>
              <p className="text-[11px] text-slate-400 leading-relaxed">
                Normal web browser preview mein security header ki wajah se embedded view sirf PC `.exe` mein load
                hota hai — browser mein test karne ke liye neeche compact window button dabayein.
              </p>
            </div>
            <button
              type="button"
              onClick={handleOpenCompactPopup}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>{mode === 'chat' ? 'Open Compact AI Chat (430x740)' : 'Open Compact Image Studio (430x740)'}</span>
            </button>
            {popupNote && <p className="text-[11px] font-medium text-emerald-400">{popupNote}</p>}
          </div>
        )}
      </div>

      {/* App-Owned Bottom Cover Mask Bar (physically covers lower external bar without modifying external site) */}
      <div
        className="relative z-20 px-3 bg-slate-900 border-t border-slate-800 flex items-center justify-between gap-2 text-[11px] text-slate-400 shrink-0 select-none"
        style={{ height: `${Math.max(30, bottomMask)}px` }}
      >
        <span className="truncate font-medium text-slate-300">
          {mode === 'chat' ? 'AI Chat Workspace · Scroll inside' : 'Image Studio · Right-click Copy -> Paste here'}
        </span>
        <span className="text-[10px] font-mono text-slate-500 shrink-0">
          {isElectron ? 'PC Embedded' : 'Web Preview'}
        </span>
      </div>
    </div>
  );
}

// ----------------------------------------------------------------------------
// AI Studio card for Mockup Studio (buttons + compact embedded frame + attach)
// ----------------------------------------------------------------------------

interface AiStudioCardProps {
  currentPrompt: string;
  targetPackId: string;
  canAttach: boolean;
  onAttach: (dataUrl: string) => Promise<void>;
}

export function AiStudioCard({ currentPrompt, canAttach, onAttach }: AiStudioCardProps) {
  const [toast, setToast] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [previewName, setPreviewName] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const [attaching, setAttaching] = useState(false);
  const [attachedOk, setAttachedOk] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  const [embeddedMode, setEmbeddedMode] = useState<'image' | 'chat' | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);

  const flash = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2400);
  };

  // Listen for Electron main-process routing event so Studio links stay strictly inside workspace
  useEffect(() => {
    const onWorkspaceOpen = (ev: Event) => {
      const detail = (ev as CustomEvent<{ mode?: 'image' | 'chat' }>).detail;
      if (detail?.mode === 'image') {
        setEmbeddedMode('image');
      }
    };
    window.addEventListener('pappu:open-ai-workspace', onWorkspaceOpen);
    return () => window.removeEventListener('pappu:open-ai-workspace', onWorkspaceOpen);
  }, []);

  const acceptImageFile = async (file: File) => {
    if (!/^image\/(png|jpe?g|webp)$/i.test(file.type)) {
      setHint('Sirf PNG / JPG / WEBP image yahan lagayein.');
      return;
    }
    setHint(null);
    try {
      const raw = await readFileAsDataUrl(file);
      setPreview(await normalizeImage(raw));
      setPreviewName(file.name || 'studio-image.png');
      setAttachedOk(false);
    } catch {
      setHint('Image read nahi ho saki — dobara try karein.');
    }
  };

  // Ctrl+V paste image ONLY when this AI Studio card is actively visible (never hijacks other tabs)
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (!cardRef.current || cardRef.current.offsetParent === null) return;
      const activeEl = document.activeElement as HTMLElement | null;
      if (
        activeEl &&
        (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA' || activeEl.isContentEditable)
      ) {
        return;
      }
      const items = e.clipboardData?.items;
      if (!items) return;
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        if (it.type && it.type.startsWith('image/')) {
          const f = it.getAsFile();
          if (f) {
            e.preventDefault();
            acceptImageFile(f);
            break;
          }
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openImageStudio = async () => {
    const ok = await copyText(currentPrompt);
    setEmbeddedMode('image');
    flash(ok ? 'Prompt copied! Compact Image Studio open.' : 'Compact Image Studio open.');
  };

  const openChat = () => {
    setEmbeddedMode('chat');
    flash('Compact AI Chat open inside workspace.');
  };

  const pasteFromClipboard = async () => {
    setHint(null);
    try {
      const nav = navigator as Navigator & { clipboard?: { read?: () => Promise<ClipboardItem[]> } };
      if (!nav.clipboard?.read) {
        setHint('Is browser mein button-paste supported nahi — card par click karke Ctrl+V dabayein.');
        return;
      }
      const items = await nav.clipboard.read();
      for (const item of items) {
        const type = item.types.find((t) => t.startsWith('image/'));
        if (type) {
          const blob = await item.getType(type);
          await acceptImageFile(new File([blob], 'pasted-image.png', { type }));
          return;
        }
      }
      setHint('Clipboard mein koi image nahi mili — pehle image Copy karein, phir dobara dabayein.');
    } catch {
      setHint('Clipboard blocked hai — card par click karke Ctrl+V dabayein.');
    }
  };

  const attachToPack = async () => {
    if (!preview || !canAttach || attaching) return;
    setAttaching(true);
    try {
      await onAttach(preview);
      setAttachedOk(true);
      setTimeout(() => setAttachedOk(false), 2500);
    } finally {
      setAttaching(false);
    }
  };

  return (
    <div ref={cardRef} className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-display text-sm font-semibold text-slate-900">AI Studio — Image + Chat</h3>
        {toast && (
          <span className="px-2.5 py-1 rounded-md bg-emerald-600 text-white text-[11px] font-semibold">{toast}</span>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={openImageStudio}
          title="Open compact Image Studio inside workspace"
          className="inline-flex items-center gap-1.5 px-4 py-2 bg-orange-700 text-white text-xs font-semibold rounded-lg hover:bg-orange-800 whitespace-nowrap"
        >
          <ImagePlus className="w-3.5 h-3.5" />
          <span>AI Image Studio</span>
        </button>
        <button
          type="button"
          onClick={openChat}
          title="Open compact AI Chat inside workspace"
          className="inline-flex items-center gap-1.5 px-4 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg hover:bg-slate-800 whitespace-nowrap"
        >
          <MessageCircle className="w-3.5 h-3.5" />
          <span>AI Chat Assistant</span>
        </button>
      </div>

      <div className={embeddedMode ? 'grid grid-cols-1 xl:grid-cols-[440px_1fr] gap-5 items-start' : 'space-y-4'}>
        {embeddedMode && (
          <AppMaskedStudioFrame
            mode={embeddedMode}
            onModeChange={(next) => setEmbeddedMode(next)}
            onClose={() => setEmbeddedMode(null)}
            compactHeight={640}
          />
        )}

        <div className="space-y-4 min-w-0">
          <div className="rounded-lg bg-white border border-slate-200 p-3">
            <div className="text-[11px] font-semibold text-slate-600 mb-1">Current prompt (auto-copied on open):</div>
            <div className="text-xs font-mono text-slate-800 break-words">{currentPrompt}</div>
          </div>

          <p className="text-xs text-slate-600 leading-relaxed rounded-lg bg-cyan-50 border border-cyan-200 px-3 py-2">
            Prompt paste karein, Art Style/Shape aur How many chunein, Generate dabayein, neeche scroll karke pasand ki
            image Copy karke yahan Ctrl+V Paste karein ya Download karke Upload karein.
          </p>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              const f = e.dataTransfer?.files?.[0];
              if (f) acceptImageFile(f);
            }}
            className={`rounded-xl border-2 border-dashed p-4 text-center transition-colors ${
              dragOver ? 'border-orange-500 bg-orange-50' : 'border-slate-300 bg-slate-50/60'
            }`}
          >
            {preview ? (
              <div className="space-y-2">
                <img
                  src={preview}
                  alt="Attached studio preview"
                  className="mx-auto max-h-52 rounded-lg border border-slate-200 bg-white object-contain"
                />
                <div className="text-[11px] font-mono text-slate-500 truncate">{previewName}</div>
              </div>
            ) : (
              <div className="py-4 text-xs text-slate-500">
                Image yahan <strong>drop</strong> karein — ya neeche buttons se layein.
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={pasteFromClipboard}
              title="Paste the copied image from clipboard"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-white whitespace-nowrap"
            >
              <ClipboardPaste className="w-3.5 h-3.5" />
              <span>Paste Copied Image</span>
            </button>
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              title="Upload a downloaded image file"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-white whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Upload Generated Image</span>
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) acceptImageFile(f);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={attachToPack}
              disabled={!preview || !canAttach || attaching}
              title={canAttach ? 'Attach this image to the selected pack' : 'Select a launch pack first'}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{attaching ? 'Attaching...' : attachedOk ? 'Attached!' : 'Attach to Pack'}</span>
            </button>
          </div>
          {hint && <div className="text-[11px] text-amber-800">{hint}</div>}
          {!canAttach && (
            <div className="text-[11px] text-slate-500">
              Attach ke liye pehle Launch Pack select karein (neeche pack dropdown) — paste/upload tab bhi kaam karega.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ----------------------------------------------------------------------------
// Assistant tab panel (Left Sidebar + Top Nav -> compact in-app workspace)
// ----------------------------------------------------------------------------

export function AiAssistantTabPanel() {
  const [mode, setMode] = useState<'chat' | 'image'>('chat');

  useEffect(() => {
    const onWorkspaceOpen = (ev: Event) => {
      const detail = (ev as CustomEvent<{ mode?: 'image' | 'chat' }>).detail;
      if (detail?.mode === 'chat' || detail?.mode === 'image') {
        setMode(detail.mode);
      }
    };
    window.addEventListener('pappu:open-ai-workspace', onWorkspaceOpen);
    return () => window.removeEventListener('pappu:open-ai-workspace', onWorkspaceOpen);
  }, []);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[440px_1fr] gap-6 items-start">
      <AppMaskedStudioFrame mode={mode} onModeChange={setMode} compactHeight={680} />

      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-slate-900 flex items-center justify-center shrink-0">
            <MessageCircle className="w-5 h-5 text-white" />
          </div>
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900">AI Chat Assistant</h3>
            <p className="text-xs text-slate-500">Compact Workspace · Left Sidebar &amp; Top Header Intact</p>
          </div>
        </div>

        <p className="text-sm text-slate-600 leading-relaxed">
          Apne email + verification code se 1 baar login karein — phir PC app ke har restart par logged-in rahenge.
          Sawal poochein, Etsy listings sudharwayein, ya 1 click mein <strong>Image Studio</strong> par switch karein.
        </p>

        <div className="rounded-lg bg-slate-50 border border-slate-200 p-4 space-y-2 text-xs text-slate-700">
          <div className="font-semibold text-slate-900">App-Side Clean Framing (Zero External Tampering):</div>
          <ul className="list-disc pl-4 space-y-1">
            <li>Compact 440px window seedha Main Workspace ke andar khulti hai — external browser nahi khulta.</li>
            <li>Top aur Bottom cover aapki apni app ka frame chhupata hai (upar sliders icon se pixel adjust kar sakte hain).</li>
            <li>Aakhri generated image tak smooth scroll karein, Right-Click Copy karein, aur Tab 3 mein Ctrl+V Paste karein.</li>
          </ul>
        </div>
      </div>
    </div>
  );
}
