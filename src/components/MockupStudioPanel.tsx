import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Box,
  Check,
  Copy,
  CopyPlus,
  Download,
  FlipHorizontal2,
  FolderPlus,
  ImagePlus,
  Layers,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Send,
  Sliders,
  Sparkles,
  Trash2,
  Type as TypeIcon,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import {
  MOCKUP_SCENES,
  compositeMockupToCanvas,
  compositeTemplateToCanvas,
  generateTypographyArtworkDataUrl,
  type ArtworkPlacement,
  type MockupScene,
} from '../lib/mockups';
import {
  DEFAULT_MOCKUP_TEMPLATES,
  createNewCustomTemplate,
  getDefaultTemplateById,
  mergeTemplatesWithStore,
} from '../lib/mockupTemplates';
import type {
  AiMockupGenerateResponse,
  AiMockupStatus,
  LaunchPack,
  MockupRender,
  MockupTemplate,
  MockupTemplateCategory,
  MockupTemplatePlacement,
  MockupTemplateSurfaceKind,
  MockupTemplatesStoreState,
} from '../types';
import { Preview3D } from './Preview3D';
import { StudioToolsPanel } from './MockupStudioPhase3';
import { AiStudioCard } from './AiStudioPhase4';

interface MockupStudioPanelProps {
  packs: LaunchPack[];
  activePackId: string | null;
  onAttachMockupToPack: (packId: string, render: MockupRender) => Promise<void>;
}

type StudioTabMode = 'Digital Art' | 'Physical Products' | 'classic';
type AiMockupMode = 'auto' | 'free' | 'api' | 'puter';

interface PuterSdk {
  auth?: {
    isSignedIn: () => boolean;
    signIn: () => Promise<unknown>;
    getUser?: () => Promise<{ username?: string } | null>;
  };
  ai?: {
    txt2img: (
      prompt: string,
      options?: { model?: string; testMode?: boolean }
    ) => Promise<HTMLImageElement | string | { src?: string; url?: string }>;
  };
}

// Puter.com image models — LIVE catalog (api.puter.com, Dec 2026) se verified.
// SDXL Base+Lightning retired (catalog me likhe hain, runtime par deprecated). ZINDA + saste:
// workers-ai FLUX.1 Schnell (~3 credit) -> Banana/Flash refill (~1000/mo) par.
// 'auto' = FREE Schnell pehle (rukta nahi).
const PUTER_MODELS = [
  { id: 'auto', label: 'Auto Sasta (FREE FLUX → Nano Banana)' },
  { id: 'workers-ai:black-forest-labs/flux.1-schnell', label: 'FREE FLUX.1 Schnell (~3 credit)' },
  { id: 'google/gemini-nano-banana-2.1', label: 'Nano Banana 2.1 (fast + cheap)' },
] as const;

const PUTER_AUTO_ORDER: readonly string[] = [
  'workers-ai:black-forest-labs/flux.1-schnell',
  'google/gemini-nano-banana-2.1',
];

async function puterGenerateWithFallback(
  ai: NonNullable<PuterSdk['ai']>,
  prompt: string,
  selectedId: string,
): Promise<{ raw: HTMLImageElement | string | { src?: string; url?: string }; modelUsed: string }> {
  const order = selectedId === 'auto' ? [...PUTER_AUTO_ORDER] : [selectedId];
  let lastErr: unknown = null;
  for (const model of order) {
    try {
      const raw = await ai.txt2img(prompt, { model, testMode: false });
      return { raw, modelUsed: model };
    } catch (e) {
      lastErr = e;
    }
  }
  // Puter.js aksar Error ki jagah saada object {message, code} reject karta hai —
  // is liye har shape se asal message nikalo taake andaza lagana na pare.
  if (lastErr instanceof Error && lastErr.message) {
    throw lastErr;
  }
  if (typeof lastErr === 'object' && lastErr !== null && 'message' in lastErr) {
    const m = (lastErr as { message?: unknown }).message;
    if (typeof m === 'string' && m.trim()) throw new Error(m);
  }
  if (typeof lastErr === 'string' && lastErr.trim()) {
    throw new Error(lastErr);
  }
  throw new Error('Puter image generation fail ho gayi (login, quota ya network check karein).');
}

type PuterModelId = (typeof PUTER_MODELS)[number]['id'];

function getPuterSdk(): PuterSdk | undefined {
  if (typeof window === 'undefined') return undefined;
  return (window as Window & { puter?: PuterSdk }).puter;
}

async function resolvePuterImageToDataUrl(
  output: HTMLImageElement | string | { src?: string; url?: string }
): Promise<string> {
  if (typeof output === 'string') {
    return output;
  }
  const src =
    output instanceof HTMLImageElement
      ? output.src
      : typeof output === 'object' && output
        ? output.src || output.url || ''
        : '';
  if (!src) {
    throw new Error('Puter did not return an image.');
  }
  if (src.startsWith('data:image/')) {
    return src;
  }
  // If HTMLImageElement is already loaded or loads cleanly, try converting to PNG dataUrl for reliable export/pack attach
  if (output instanceof HTMLImageElement) {
    try {
      if (!output.complete || output.naturalWidth === 0) {
        await new Promise<void>((resolve, reject) => {
          output.onload = () => resolve();
          output.onerror = () => reject(new Error('Image load error'));
        });
      }
      if (output.naturalWidth > 0 && output.naturalHeight > 0) {
        const c = document.createElement('canvas');
        c.width = output.naturalWidth;
        c.height = output.naturalHeight;
        const ctx = c.getContext('2d');
        if (ctx) {
          ctx.drawImage(output, 0, 0);
          return c.toDataURL('image/png');
        }
      }
    } catch {
      // Cross-origin image element; return direct src which still previews cleanly
    }
  }
  return src;
}

const EMPTY_STORE_STATE: MockupTemplatesStoreState = {
  customTemplates: [],
  builtInOverrides: {},
};

export function MockupStudioPanel({ packs, activePackId, onAttachMockupToPack }: MockupStudioPanelProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const jsonImportRef = useRef<HTMLInputElement | null>(null);
  const dragRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    origOffsetX: number;
    origOffsetY: number;
  }>({ active: false, startX: 0, startY: 0, origOffsetX: 0, origOffsetY: 0 });

  // Active Studio Tab: 6 Real Studio Photos (default) OR 35 Built-in HTML5 Canvas Templates (Digital Art / Physical Products)
  const [studioTab, setStudioTab] = useState<StudioTabMode>('classic');

  // Existing 6 Classic Studio Scenes state (100% preserved)
  const [selectedScene, setSelectedScene] = useState<MockupScene>(MOCKUP_SCENES[0]);
  const [classicPlacement, setClassicPlacement] = useState<ArtworkPlacement>({
    scale: 0.92,
    offsetX: 0,
    offsetY: 0,
    rotation: 0,
    skewX: 0,
    skewY: 0,
    opacity: MOCKUP_SCENES[0].defaultOpacity,
    blendMode: MOCKUP_SCENES[0].defaultBlend,
    glassSheen: false,
    flipScene: false,
  });

  // 35 Ready Templates + Custom Templates persisted in store.json
  const [templatesStoreState, setTemplatesStoreState] = useState<MockupTemplatesStoreState>(EMPTY_STORE_STATE);
  const allTemplates = useMemo(() => mergeTemplatesWithStore(templatesStoreState), [templatesStoreState]);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(DEFAULT_MOCKUP_TEMPLATES[0].id);
  const selectedTemplate = useMemo(
    () => allTemplates.find((t) => t.id === selectedTemplateId) || allTemplates[0],
    [allTemplates, selectedTemplateId]
  );

  // Active Template Placement (editable live + drag + saveable back to template)
  const [tplPlacement, setTplPlacement] = useState<MockupTemplatePlacement>(DEFAULT_MOCKUP_TEMPLATES[0].placement);
  const [preferOfflineView, setPreferOfflineView] = useState(false);
  const [showPlacementGuide, setShowPlacementGuide] = useState(true);
  const [show3dPreview, setShow3dPreview] = useState(false);

  // Inline Edit Name / Prompt state for currently selected template
  const [editingTemplate, setEditingTemplate] = useState(false);
  const [editName, setEditName] = useState('');
  const [editProductType, setEditProductType] = useState('');
  const [editPrompt, setEditPrompt] = useState('');
  const [editSurfaceKind, setEditSurfaceKind] = useState<MockupTemplateSurfaceKind>('glass_frame');

  // "+ Add New Template" drawer state
  const [showAddModal, setShowAddModal] = useState(false);
  const [newName, setNewName] = useState('');
  const [newCategory, setNewCategory] = useState<MockupTemplateCategory>('Digital Art');
  const [newProductType, setNewProductType] = useState('');
  const [newPrompt, setNewPrompt] = useState('');
  const [newSurfaceKind, setNewSurfaceKind] = useState<MockupTemplateSurfaceKind>('glass_frame');
  const [creatingNewTemplate, setCreatingNewTemplate] = useState(false);

  // Blank Scene AI Generation status for selected template
  const [generatingBlankScene, setGeneratingBlankScene] = useState(false);
  const [templateNotice, setTemplateNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [savingPlacementOk, setSavingPlacementOk] = useState(false);

  // Artwork source (shared seamlessly across ALL 35 templates + 6 classic scenes!)
  const [artworkMode, setArtworkMode] = useState<'upload' | 'typography'>('typography');
  const [uploadedArtwork, setUploadedArtwork] = useState<string | null>(null);

  // Typography artwork builder defaults
  const [headline, setHeadline] = useState('SLOW\nMORNINGS');
  const [subline, setSubline] = useState('EST. 2026 · STUDIO EDITION');
  const [typoStyle, setTypoStyle] = useState<'minimal' | 'editorial' | 'botanical' | 'planner'>('botanical');
  const [inkColor, setInkColor] = useState('#1E293B');
  const [accentColor, setAccentColor] = useState('#C2410C');

  const [targetPackId, setTargetPackId] = useState<string>(activePackId || packs[0]?.id || '');
  const [attachedOk, setAttachedOk] = useState(false);
  const [copiedImg, setCopiedImg] = useState(false);
  const [sendingMediaSlot, setSendingMediaSlot] = useState<'thumbnail' | 'mockup' | null>(null);
  const [sentMediaMsg, setSentMediaMsg] = useState<string | null>(null);

  // AI Mockup Generator state (Existing direct generator — 100% preserved + Puter.com + Live Daily Quota Box!)
  const [aiProduct, setAiProduct] = useState('Minimalist matte ceramic coffee mug');
  const [aiScene, setAiScene] = useState('Warm sunlit wooden cafe table, soft morning shadows');
  const [aiMode, setAiMode] = useState<AiMockupMode>('api');
  const previousNonPuterModeRef = useRef<'auto' | 'free' | 'api'>('api');
  const activeAiModeRef = useRef<AiMockupMode>('api');
  const [puterModel, setPuterModel] = useState<PuterModelId>('auto');
  const [puterAuthBusy, setPuterAuthBusy] = useState(false);
  const [puterSignedIn, setPuterSignedIn] = useState(false);
  const [includeDesignInAi, setIncludeDesignInAi] = useState(false);
  const [aiGenerating, setAiGenerating] = useState(false);
  const [aiStatus, setAiStatus] = useState<AiMockupStatus | null>(null);
  const [quotaCapInput, setQuotaCapInput] = useState('20');
  const [savingQuotaCap, setSavingQuotaCap] = useState(false);
  const [quotaSavedFlash, setQuotaSavedFlash] = useState(false);
  const [aiResult, setAiResult] = useState<AiMockupGenerateResponse | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [attachedAiOk, setAttachedAiOk] = useState(false);

  // Load AI status + persistent templates from store.json
  useEffect(() => {
    const loadAiStatus = () => {
      fetch('/api/mockup/status')
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (d) {
            const st = d as AiMockupStatus;
            setAiStatus(st);
            setQuotaCapInput(String(st.dailyCap));
          }
        })
        .catch(() => undefined);
    };
    loadAiStatus();

    fetch('/api/mockup/templates')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.ok && d.state) {
          setTemplatesStoreState(d.state as MockupTemplatesStoreState);
        }
      })
      .catch(() => undefined);

    window.addEventListener('pappu-keys-updated', loadAiStatus);
    return () => window.removeEventListener('pappu-keys-updated', loadAiStatus);
  }, []);

  // Sync placement & edit fields whenever selected template changes
  useEffect(() => {
    if (!selectedTemplate) return;
    setTplPlacement({ ...selectedTemplate.placement });
    setEditName(selectedTemplate.name);
    setEditProductType(selectedTemplate.productType);
    setEditPrompt(selectedTemplate.scenePrompt);
    setEditSurfaceKind(selectedTemplate.surfaceKind);
    setPreferOfflineView(false);
    setEditingTemplate(false);
  }, [selectedTemplate?.id]);

  useEffect(() => {
    if (activePackId) {
      setTargetPackId(activePackId);
    } else if (!targetPackId && packs[0]?.id) {
      setTargetPackId(packs[0].id);
    }
  }, [activePackId, packs, targetPackId]);

  const activeArtworkSrc =
    artworkMode === 'upload'
      ? uploadedArtwork
      : generateTypographyArtworkDataUrl({ headline, subline, accentColor, inkColor, style: typoStyle });

  // Unified Live Canvas Render (handles both 35 Templates Dual-Engine AND 6 Classic Studio Scenes!)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let cancelled = false;
    if (studioTab === 'classic') {
      compositeMockupToCanvas(canvas, selectedScene, activeArtworkSrc, classicPlacement, 1200).catch((err) => {
        if (!cancelled) console.error('Mockup render error:', err);
      });
    } else if (selectedTemplate) {
      compositeTemplateToCanvas(canvas, selectedTemplate, activeArtworkSrc, tplPlacement, {
        outputSize: 1200,
        preferOffline: preferOfflineView,
        showGuide: showPlacementGuide,
      }).catch((err) => {
        if (!cancelled) console.error('Template render error:', err);
      });
    }
    return () => {
      cancelled = true;
    };
  }, [
    studioTab,
    selectedScene,
    classicPlacement,
    selectedTemplate,
    tplPlacement,
    activeArtworkSrc,
    preferOfflineView,
    showPlacementGuide,
  ]);

  const persistTemplatesState = async (nextState: MockupTemplatesStoreState) => {
    setTemplatesStoreState(nextState);
    try {
      await fetch('/api/mockup/templates', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ state: nextState }),
      });
    } catch {
      // Keep UI responsive; local state still updated
    }
  };

  const updateTemplateInStore = async (tplId: string, patch: Partial<MockupTemplate>) => {
    const isBuiltIn = Boolean(getDefaultTemplateById(tplId));
    if (isBuiltIn) {
      const prevOv = templatesStoreState.builtInOverrides[tplId] || {};
      const nextState: MockupTemplatesStoreState = {
        ...templatesStoreState,
        builtInOverrides: {
          ...templatesStoreState.builtInOverrides,
          [tplId]: {
            ...prevOv,
            ...patch,
            updatedAt: new Date().toISOString(),
          },
        },
      };
      await persistTemplatesState(nextState);
    } else {
      const nextCustoms = templatesStoreState.customTemplates.map((c) =>
        c.id === tplId ? { ...c, ...patch, updatedAt: new Date().toISOString() } : c
      );
      await persistTemplatesState({
        ...templatesStoreState,
        customTemplates: nextCustoms,
      });
    }
  };

  // Category-filtered dropdown groups
  const templatesInActiveCategory = useMemo(() => {
    if (studioTab === 'classic') return [];
    return allTemplates.filter((t) => t.category === studioTab);
  }, [allTemplates, studioTab]);

  const digitalArtCount = useMemo(
    () => allTemplates.filter((t) => t.category === 'Digital Art').length,
    [allTemplates]
  );
  const physicalCount = useMemo(
    () => allTemplates.filter((t) => t.category === 'Physical Products').length,
    [allTemplates]
  );

  const handleSwitchStudioTab = (nextTab: StudioTabMode) => {
    setStudioTab(nextTab);
    setTemplateNotice(null);
    if (nextTab !== 'classic') {
      const currentMatches = selectedTemplate && selectedTemplate.category === nextTab;
      if (!currentMatches) {
        const firstInTab = allTemplates.find((t) => t.category === nextTab);
        if (firstInTab) setSelectedTemplateId(firstInTab.id);
      }
    }
  };

  const handleSelectScene = (scene: MockupScene) => {
    setSelectedScene(scene);
    setClassicPlacement((prev) => ({
      ...prev,
      blendMode: scene.defaultBlend,
      opacity: scene.defaultOpacity,
      offsetX: 0,
      offsetY: 0,
      rotation: 0,
      skewX: 0,
      skewY: 0,
    }));
    if (scene.id === 'ipad-planner' && artworkMode === 'typography') {
      setTypoStyle('planner');
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setUploadedArtwork(reader.result);
        setArtworkMode('upload');
      }
    };
    reader.readAsDataURL(file);
  };

  // Interactive Pointer Drag directly on Canvas (Move design by hand / mouse / touch!)
  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(e.pointerId);
    const curOffX = studioTab === 'classic' ? classicPlacement.offsetX : tplPlacement.offsetX;
    const curOffY = studioTab === 'classic' ? classicPlacement.offsetY : tplPlacement.offsetY;
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      origOffsetX: curOffX,
      origOffsetY: curOffY,
    };
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragRef.current.active) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const dxNorm = ((e.clientX - dragRef.current.startX) / rect.width) * 4;
    const dyNorm = ((e.clientY - dragRef.current.startY) / rect.height) * 4;
    const clamp = (v: number) => Math.max(-1.2, Math.min(1.2, Math.round(v * 100) / 100));

    if (studioTab === 'classic') {
      setClassicPlacement((prev) => ({
        ...prev,
        offsetX: clamp(dragRef.current.origOffsetX + dxNorm),
        offsetY: clamp(dragRef.current.origOffsetY + dyNorm),
      }));
    } else {
      setTplPlacement((prev) => ({
        ...prev,
        offsetX: clamp(dragRef.current.origOffsetX + dxNorm),
        offsetY: clamp(dragRef.current.origOffsetY + dyNorm),
      }));
    }
  };

  const handleCanvasPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (dragRef.current.active) {
      dragRef.current.active = false;
      try {
        canvasRef.current?.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
    }
  };

  // Render clean high-res export canvas (never includes orange guide lines!)
  const renderExportCanvas = async (outputSize = 1600): Promise<HTMLCanvasElement> => {
    const offscreen = document.createElement('canvas');
    if (studioTab === 'classic') {
      await compositeMockupToCanvas(offscreen, selectedScene, activeArtworkSrc, classicPlacement, outputSize);
    } else if (selectedTemplate) {
      await compositeTemplateToCanvas(offscreen, selectedTemplate, activeArtworkSrc, tplPlacement, {
        outputSize,
        preferOffline: preferOfflineView,
        showGuide: false,
      });
    }
    return offscreen;
  };

  const handleDownloadCanvasPng = async () => {
    const offscreen = await renderExportCanvas(1600);
    const dataUrl = offscreen.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = dataUrl;
    const slug = (studioTab === 'classic' ? selectedScene.id : selectedTemplate?.id || 'mockup').replace(
      /[^a-z0-9-_]/gi,
      '-'
    );
    a.download = `pappu-${slug}-${Date.now()}.png`;
    a.click();
  };

  const handleCopyMockupImage = async () => {
    const offscreen = await renderExportCanvas(1600);
    offscreen.toBlob(async (blob) => {
      if (!blob) return;
      try {
        if (navigator.clipboard && 'ClipboardItem' in window) {
          await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
          setCopiedImg(true);
          setTimeout(() => setCopiedImg(false), 1800);
        }
      } catch {
        if (targetPackId) {
          await handleAttachToPack();
        }
      }
    }, 'image/png');
  };

  // 1-Click Send Canvas Mockup directly to Listing Media Staging (Thumbnail #1 or Mockup #2-5) for Etsy Draft /queue!
  const handleSendToListingMedia = async (slot: 'thumbnail' | 'mockup') => {
    setSendingMediaSlot(slot);
    setSentMediaMsg(null);
    try {
      const offscreen = await renderExportCanvas(1400);
      const blob = await new Promise<Blob | null>((resolve) => offscreen.toBlob(resolve, 'image/png'));
      if (!blob) throw new Error('Could not export canvas image.');
      const slug = (studioTab === 'classic' ? selectedScene.id : selectedTemplate?.id || 'mockup').replace(
        /[^a-z0-9-_]/gi,
        '-'
      );
      const resp = await fetch(
        `/api/media/upload?slot=${slot}&filename=${encodeURIComponent(`${slug}.png`)}&mimeType=${encodeURIComponent(
          'image/png'
        )}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'image/png' },
          body: blob,
        }
      );
      const data = await resp.json();
      if (!resp.ok || !data.ok) {
        throw new Error(data.error || 'Media upload failed');
      }
      window.dispatchEvent(new CustomEvent('pappu-media-staging-updated', { detail: data.bundle }));
      setSentMediaMsg(
        slot === 'thumbnail'
          ? `Thumbnail (Rank #1) set! (${data.summary})`
          : `Mockup Listing Media mein add ho gaya! (${data.summary})`
      );
      setTimeout(() => setSentMediaMsg(null), 4000);
    } catch (err) {
      setSentMediaMsg(err instanceof Error ? err.message : 'Failed to stage mockup.');
    } finally {
      setSendingMediaSlot(null);
    }
  };

  const handleAttachToPack = async () => {
    if (!targetPackId) return;
    const offscreen = await renderExportCanvas(1000);
    const dataUrl = offscreen.toDataURL('image/jpeg', 0.9);
    const render: MockupRender = {
      id: `mck-${Date.now()}`,
      sceneId: studioTab === 'classic' ? selectedScene.id : selectedTemplate?.id || 'template',
      sceneName: studioTab === 'classic' ? selectedScene.name : selectedTemplate?.name || 'Template Mockup',
      dataUrl,
      createdAt: new Date().toISOString(),
    };
    await onAttachMockupToPack(targetPackId, render);
    setAttachedOk(true);
    setTimeout(() => setAttachedOk(false), 2000);
  };

  // Template Management Actions
  const handleSaveTemplateMeta = async () => {
    if (!selectedTemplate) return;
    const nextBlend: GlobalCompositeOperation =
      editSurfaceKind === 'fabric_paper' ? 'multiply' : 'source-over';
    const nextSheen = editSurfaceKind === 'glass_frame' || editSurfaceKind === 'screen';
    const nextPlacement: MockupTemplatePlacement = {
      ...tplPlacement,
      blendMode: nextBlend,
      glassSheen: nextSheen,
    };
    setTplPlacement(nextPlacement);
    await updateTemplateInStore(selectedTemplate.id, {
      name: editName.trim() || selectedTemplate.name,
      productType: editProductType.trim() || selectedTemplate.productType,
      scenePrompt: editPrompt.trim() || selectedTemplate.scenePrompt,
      surfaceKind: editSurfaceKind,
      placement: nextPlacement,
    });
    setEditingTemplate(false);
    setTemplateNotice({ type: 'ok', text: `"${editName.trim() || selectedTemplate.name}" store.json mein save ho gaya!` });
  };

  const handleSavePlacementToTemplate = async () => {
    if (!selectedTemplate) return;
    await updateTemplateInStore(selectedTemplate.id, {
      placement: { ...tplPlacement },
    });
    setSavingPlacementOk(true);
    setTemplateNotice({ type: 'ok', text: 'Placement area + perspective settings is template par permanent save ho gayi!' });
    setTimeout(() => setSavingPlacementOk(false), 2000);
  };

  const handleGenerateTemplateBlankScene = async (tplOverride?: MockupTemplate) => {
    const target = tplOverride || selectedTemplate;
    if (!target) return;
    setGeneratingBlankScene(true);
    setTemplateNotice(null);
    try {
      const resp = await fetch('/api/mockup/templates/generate-scene', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          templateId: target.id,
          scenePrompt: editingTemplate && !tplOverride ? editPrompt : target.scenePrompt,
          productType: editingTemplate && !tplOverride ? editProductType : target.productType,
          category: target.category,
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data.ok || !data.aiSceneUrl) {
        setTemplateNotice({
          type: 'err',
          text: data.messageRomanUrdu || data.error || 'Blank scene generate nahi ho saka.',
        });
        return;
      }

      if (typeof data.todayUsed === 'number' && typeof data.dailyCap === 'number') {
        setAiStatus((prev) =>
          prev
            ? {
                ...prev,
                todayUsed: data.todayUsed,
                dailyCap: data.dailyCap,
                remaining: Math.max(0, data.dailyCap - data.todayUsed),
              }
            : prev
        );
      }

      await updateTemplateInStore(target.id, {
        aiSceneUrl: data.aiSceneUrl,
        ...(editingTemplate && !tplOverride
          ? {
              name: editName.trim() || target.name,
              productType: editProductType.trim() || target.productType,
              scenePrompt: editPrompt.trim() || target.scenePrompt,
            }
          : {}),
      });
      setPreferOfflineView(false);
      setTemplateNotice({
        type: 'ok',
        text: data.messageRomanUrdu || 'Cloudflare AI Blank Scene generate aur PC mein cache ho gaya!',
      });
    } catch (err) {
      setTemplateNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Blank scene request failed.',
      });
    } finally {
      setGeneratingBlankScene(false);
    }
  };

  const handleDuplicateTemplate = async () => {
    if (!selectedTemplate) return;
    const copy: MockupTemplate = {
      ...selectedTemplate,
      id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      number: undefined,
      name: `${selectedTemplate.name} (Copy)`,
      subgroup: 'Custom',
      isBuiltIn: false,
      placement: { ...tplPlacement },
      offlineStyle: { ...selectedTemplate.offlineStyle },
      updatedAt: new Date().toISOString(),
    };
    const nextState: MockupTemplatesStoreState = {
      ...templatesStoreState,
      customTemplates: [copy, ...templatesStoreState.customTemplates],
    };
    await persistTemplatesState(nextState);
    setSelectedTemplateId(copy.id);
    setEditingTemplate(true);
    setTemplateNotice({
      type: 'ok',
      text: `Copy ban gayi: "${copy.name}" — ab aap iska naam, prompt aur placement free edit kar sakte hain!`,
    });
  };

  const handleDeleteCustomTemplate = async () => {
    if (!selectedTemplate || selectedTemplate.isBuiltIn) return;
    const nextCustoms = templatesStoreState.customTemplates.filter((c) => c.id !== selectedTemplate.id);
    await persistTemplatesState({
      ...templatesStoreState,
      customTemplates: nextCustoms,
    });
    const fallback = allTemplates.find((t) => t.id !== selectedTemplate.id && t.category === selectedTemplate.category);
    setSelectedTemplateId(fallback?.id || DEFAULT_MOCKUP_TEMPLATES[0].id);
    setTemplateNotice({ type: 'ok', text: `Custom template "${selectedTemplate.name}" delete kar diya gaya.` });
  };

  const handleResetBuiltInTemplate = async () => {
    if (!selectedTemplate || !selectedTemplate.isBuiltIn) return;
    const def = getDefaultTemplateById(selectedTemplate.id);
    if (!def) return;
    const nextOverrides = { ...templatesStoreState.builtInOverrides };
    delete nextOverrides[selectedTemplate.id];
    await persistTemplatesState({
      ...templatesStoreState,
      builtInOverrides: nextOverrides,
    });
    setTplPlacement({ ...def.placement });
    setEditName(def.name);
    setEditProductType(def.productType);
    setEditPrompt(def.scenePrompt);
    setEditSurfaceKind(def.surfaceKind);
    setEditingTemplate(false);
    setTemplateNotice({ type: 'ok', text: `"${def.name}" wapas default settings par reset ho gaya!` });
  };

  const handleCreateNewTemplate = async (generateAiImmediately: boolean) => {
    if (!newName.trim() || !newPrompt.trim()) {
      setTemplateNotice({ type: 'err', text: 'Template Name aur Scene Prompt dono likhna zaroori hai.' });
      return;
    }
    setCreatingNewTemplate(true);
    setTemplateNotice(null);
    try {
      const created = createNewCustomTemplate({
        name: newName.trim(),
        category: newCategory,
        productType: newProductType.trim() || newName.trim(),
        scenePrompt: newPrompt.trim(),
        surfaceKind: newSurfaceKind,
      });

      let aiSceneUrl: string | null = null;
      let extraMsg = '';

      if (generateAiImmediately) {
        const resp = await fetch('/api/mockup/templates/generate-scene', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            templateId: created.id,
            scenePrompt: created.scenePrompt,
            productType: created.productType,
            category: created.category,
          }),
        });
        const data = await resp.json();
        if (resp.ok && data.ok && data.aiSceneUrl) {
          aiSceneUrl = data.aiSceneUrl;
          extraMsg = ' + Cloudflare AI Blank Scene ready!';
          if (typeof data.todayUsed === 'number' && typeof data.dailyCap === 'number') {
            setAiStatus((prev) =>
              prev
                ? {
                    ...prev,
                    todayUsed: data.todayUsed,
                    dailyCap: data.dailyCap,
                    remaining: Math.max(0, data.dailyCap - data.todayUsed),
                  }
                : prev
            );
          }
        } else {
          extraMsg = ` (AI scene skipped: ${data.messageRomanUrdu || 'Offline studio active'})`;
        }
      }

      const finalTpl: MockupTemplate = { ...created, aiSceneUrl };
      const nextState: MockupTemplatesStoreState = {
        ...templatesStoreState,
        customTemplates: [finalTpl, ...templatesStoreState.customTemplates],
      };
      await persistTemplatesState(nextState);
      setStudioTab(finalTpl.category);
      setSelectedTemplateId(finalTpl.id);
      setShowAddModal(false);
      setNewName('');
      setNewProductType('');
      setNewPrompt('');
      setTemplateNotice({
        type: 'ok',
        text: `Naya template "${finalTpl.name}" save ho gaya${extraMsg} Ab canvas par design placement adjust karke Save Placement dabayein!`,
      });
    } catch (err) {
      setTemplateNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not create template.',
      });
    } finally {
      setCreatingNewTemplate(false);
    }
  };

  // JSON Export / Import for Custom Templates
  const handleExportTemplatesJson = () => {
    const blob = new Blob([JSON.stringify(templatesStoreState, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pappu-mockup-templates-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportTemplatesJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const parsed = JSON.parse(String(reader.result || '{}')) as Partial<MockupTemplatesStoreState>;
        const importedCustoms = Array.isArray(parsed.customTemplates) ? parsed.customTemplates : [];
        const importedOverrides =
          parsed.builtInOverrides && typeof parsed.builtInOverrides === 'object' ? parsed.builtInOverrides : {};
        const mergedCustomsMap = new Map<string, MockupTemplate>();
        for (const t of templatesStoreState.customTemplates) mergedCustomsMap.set(t.id, t);
        for (const t of importedCustoms) {
          if (t?.id && t?.name) mergedCustomsMap.set(t.id, { ...t, isBuiltIn: false });
        }
        const nextState: MockupTemplatesStoreState = {
          customTemplates: Array.from(mergedCustomsMap.values()),
          builtInOverrides: {
            ...templatesStoreState.builtInOverrides,
            ...importedOverrides,
          },
        };
        await persistTemplatesState(nextState);
        setTemplateNotice({
          type: 'ok',
          text: `JSON Templates successfully import ho gayi (${importedCustoms.length} custom templates)!`,
        });
      } catch {
        setTemplateNotice({ type: 'err', text: 'Invalid JSON template file.' });
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  // Live Daily AI Mockup Quota Cap Save (1–200, instant, no restart!)
  const handleSaveDailyQuotaCap = async () => {
    const val = Math.max(1, Math.min(200, Math.round(Number(quotaCapInput) || 20)));
    setSavingQuotaCap(true);
    try {
      const resp = await fetch('/api/mockup/quota-cap', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dailyCap: val }),
      });
      const data = await resp.json();
      if (resp.ok && data.ok) {
        setQuotaCapInput(String(data.dailyCap));
        setAiStatus((prev) =>
          prev
            ? { ...prev, dailyCap: data.dailyCap, todayUsed: data.todayUsed, remaining: data.remaining }
            : prev
        );
        setQuotaSavedFlash(true);
        setTimeout(() => setQuotaSavedFlash(false), 1800);
      }
    } finally {
      setSavingQuotaCap(false);
    }
  };

  const resetPlacement = () => {
    if (studioTab === 'classic') {
      setClassicPlacement({
        scale: 0.92,
        offsetX: 0,
        offsetY: 0,
        rotation: 0,
        skewX: 0,
        skewY: 0,
        opacity: selectedScene.defaultOpacity,
        blendMode: selectedScene.defaultBlend,
        glassSheen: false,
        flipScene: false,
      });
    } else if (selectedTemplate) {
      const def = getDefaultTemplateById(selectedTemplate.id) || selectedTemplate;
      setTplPlacement({ ...def.placement });
    }
  };

  const ensurePuterSignedIn = async (): Promise<boolean> => {
    const puter = getPuterSdk();
    if (!puter?.auth || !puter?.ai) {
      throw new Error('Puter.js SDK load nahi hua — internet check karein ya doosra provider chunein.');
    }
    if (puter.auth.isSignedIn()) {
      setPuterSignedIn(true);
      return true;
    }
    setPuterAuthBusy(true);
    try {
      await puter.auth.signIn();
    } finally {
      setPuterAuthBusy(false);
    }
    const ok = Boolean(puter.auth.isSignedIn());
    setPuterSignedIn(ok);
    return ok;
  };

  const handleAiModeChange = async (nextMode: AiMockupMode) => {
    activeAiModeRef.current = nextMode;
    setAiError(null);

    if (nextMode !== 'puter') {
      previousNonPuterModeRef.current = nextMode;
      setAiMode(nextMode);
      return;
    }

    setAiMode('puter');
    const puter = getPuterSdk();
    if (!puter?.auth || !puter?.ai) {
      const fallback = previousNonPuterModeRef.current;
      activeAiModeRef.current = fallback;
      setAiMode(fallback);
      setAiError('Puter.js SDK available nahi hai (offline ya blocked) — pichle provider par wapas kar diya gaya.');
      return;
    }

    if (puter.auth.isSignedIn()) {
      setPuterSignedIn(true);
      return;
    }

    try {
      const signedIn = await ensurePuterSignedIn();
      if (activeAiModeRef.current !== 'puter') {
        return;
      }
      if (!signedIn) {
        const fallback = previousNonPuterModeRef.current;
        activeAiModeRef.current = fallback;
        setAiMode(fallback);
        setAiError('Puter login cancel kar diya gaya — wapas pichle provider par switch kar diya hai.');
      }
    } catch (err) {
      if (activeAiModeRef.current !== 'puter') {
        return;
      }
      const fallback = previousNonPuterModeRef.current;
      activeAiModeRef.current = fallback;
      setAiMode(fallback);
      const msg = err instanceof Error ? err.message : 'Puter login cancel ya fail ho gaya.';
      setAiError(`${msg} — wapas pichle provider par switch kar diya hai.`);
    }
  };

  const handleGenerateAiMockup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!aiProduct.trim()) {
      setAiError('Pehle product ka naam likhein (e.g. ceramic coffee mug).');
      return;
    }
    setAiGenerating(true);
    setAiError(null);

    if (aiMode === 'puter') {
      try {
        const signedIn = await ensurePuterSignedIn();
        if (activeAiModeRef.current !== 'puter') {
          return;
        }
        if (!signedIn) {
          const fallback = previousNonPuterModeRef.current;
          activeAiModeRef.current = fallback;
          setAiMode(fallback);
          setAiError('Puter login zaroori hai — cancel hone par pichle provider par wapas kar diya gaya.');
          return;
        }

        const puter = getPuterSdk();
        if (!puter?.ai) {
          throw new Error('Puter.js AI service ready nahi hai.');
        }

        const fullPrompt = `Commercial Etsy product photography mockup of ${aiProduct.trim()}${
          aiScene.trim() ? `, placed in ${aiScene.trim()}` : ', on a clean sunlit studio table'
        }, soft natural daylight, crisp realistic shadows and textures, editorial product composition, ultra high resolution, no watermarks, no text overlays.`;

        const { raw: rawOutput, modelUsed } = await puterGenerateWithFallback(puter.ai, fullPrompt, puterModel);
        const imageDataUrl = await resolvePuterImageToDataUrl(rawOutput);

        setAiResult({
          ok: true,
          provider: `Puter.com (${modelUsed})`,
          providerId: 'puter',
          messageRomanUrdu: `Puter.com (${modelUsed}) se HD mockup tayyar hai! (Aapke Puter account se generate hua — server Cloudflare quota 0 kharch hua.)`,
          imageDataUrl,
          promptUsed: fullPrompt,
          todayUsed: aiStatus?.todayUsed ?? 0,
          dailyCap: aiStatus?.dailyCap ?? 20,
          attempts: [],
        });
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : typeof err === 'object' && err && 'message' in err
              ? String((err as { message?: unknown }).message)
              : 'Puter image generation fail ho gayi (login, quota ya network check karein).';
        setAiError(`Puter.com error: ${msg}`);
      } finally {
        setAiGenerating(false);
      }
      return;
    }

    try {
      const designToSend =
        includeDesignInAi && artworkMode === 'upload' && uploadedArtwork ? uploadedArtwork : undefined;
      const resp = await fetch('/api/mockup/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          product: aiProduct.trim(),
          scene: aiScene.trim(),
          mode: aiMode,
          designImage: designToSend,
        }),
      });
      const data = (await resp.json()) as AiMockupGenerateResponse & { error?: string };
      if (!resp.ok) {
        throw new Error(data.error || 'AI mockup generation failed.');
      }
      setAiResult(data);
      setAiStatus((prev) =>
        prev
          ? {
              ...prev,
              todayUsed: data.todayUsed,
              dailyCap: data.dailyCap,
              remaining: Math.max(0, data.dailyCap - data.todayUsed),
            }
          : prev
      );
      if (data.providerId === 'studio_compositor' && data.sceneId) {
        const matched = MOCKUP_SCENES.find((s) => s.id === data.sceneId);
        if (matched) {
          setStudioTab('classic');
          handleSelectScene(matched);
        }
      }
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'AI mockup request failed.');
    } finally {
      setAiGenerating(false);
    }
  };

  const handleDownloadAiMockup = async () => {
    if (!aiResult?.imageDataUrl) return;
    const src = aiResult.imageDataUrl;
    const filename = `pappu-ai-mockup-${Date.now()}.png`;
    try {
      if (src.startsWith('data:') || src.startsWith('blob:')) {
        const a = document.createElement('a');
        a.href = src;
        a.download = filename;
        a.click();
        return;
      }
      const resp = await fetch(src);
      const blob = await resp.blob();
      const objUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objUrl;
      a.download = filename;
      a.click();
      setTimeout(() => URL.revokeObjectURL(objUrl), 2000);
    } catch {
      const a = document.createElement('a');
      a.href = src;
      a.download = filename;
      a.click();
    }
  };

  const handleAttachAiToPack = async () => {
    if (!targetPackId || !aiResult?.imageDataUrl) return;
    const render: MockupRender = {
      id: `mck-ai-${Date.now()}`,
      sceneId: aiResult.providerId,
      sceneName: `AI Mockup (${aiResult.provider})`,
      dataUrl: aiResult.imageDataUrl,
      createdAt: new Date().toISOString(),
    };
    await onAttachMockupToPack(targetPackId, render);
    setAttachedAiOk(true);
    setTimeout(() => setAttachedAiOk(false), 2000);
  };

  // Active placement getters/setters for the right-hand controls panel
  const activePlacement = studioTab === 'classic' ? classicPlacement : tplPlacement;
  const patchActivePlacement = (patch: Partial<MockupTemplatePlacement>) => {
    if (studioTab === 'classic') {
      setClassicPlacement((prev) => ({ ...prev, ...patch }));
    } else {
      setTplPlacement((prev) => ({ ...prev, ...patch }));
    }
  };

  const isBuiltInModified =
    Boolean(selectedTemplate?.isBuiltIn) && Boolean(templatesStoreState.builtInOverrides[selectedTemplate.id]);

  // Subgroups for clean Dropdown inside Digital Art & Physical Products tabs
  const wallArtTemplates = templatesInActiveCategory.filter((t) => t.subgroup === 'Wall Art and Prints');
  const digitalProdTemplates = templatesInActiveCategory.filter((t) => t.subgroup === 'Digital Products');
  const physicalProdTemplates = templatesInActiveCategory.filter((t) => t.subgroup === 'Physical Products');
  const customTabTemplates = templatesInActiveCategory.filter((t) => t.subgroup === 'Custom');

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left: AI Mockup Generator + 35 Templates Studio & Live Interactive Canvas */}
      <div className="lg:col-span-7 space-y-5">
        {/* 1. AI Mockup Generator (Cloudflare FLUX.1 Schnell + Live Daily Quota Box) */}
        <form onSubmit={handleGenerateAiMockup} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-orange-600" />
                <span>AI Mockup Generator (Cloudflare FLUX · Zero Watermark)</span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Cloudflare FLUX (FREE · Zero Watermark) → Leonardo API → Nano Banana → Built-in Studio → Pro Prompt
              </p>
            </div>
            {aiStatus && (
              <div className="flex flex-wrap items-center gap-2">
                <div className="text-xs font-mono text-slate-700 bg-slate-100 px-2.5 py-1 rounded-md">
                  AI Quota: {aiStatus.todayUsed}/{aiStatus.dailyCap} today
                </div>
                <div className="flex items-center gap-1 bg-slate-50 border border-slate-200 rounded-md px-2 py-0.5">
                  <span className="text-[11px] font-medium text-slate-600">Daily Limit:</span>
                  <input
                    type="number"
                    min={1}
                    max={200}
                    value={quotaCapInput}
                    onChange={(e) => setQuotaCapInput(e.target.value)}
                    className="w-12 text-xs font-mono text-center border border-slate-300 rounded bg-white text-slate-900 py-0.5"
                    aria-label="Daily AI Mockup Limit"
                  />
                  <button
                    type="button"
                    onClick={handleSaveDailyQuotaCap}
                    disabled={savingQuotaCap}
                    className="text-[11px] font-semibold px-1.5 py-0.5 rounded bg-slate-900 text-white hover:bg-slate-700 disabled:opacity-50"
                  >
                    {quotaSavedFlash ? 'Saved ✓' : 'Set'}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Live Cloudflare FLUX Readiness Indicator */}
          {aiStatus && (
            <div
              className={`rounded-lg px-3 py-2 text-[11px] font-medium border ${
                aiStatus.providers.cloudflare
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-amber-50 border-amber-200 text-amber-900'
              }`}
            >
              {aiStatus.providers.cloudflare ? (
                <span>
                  <strong>Cloudflare FLUX.1 Schnell ACTIVE ✓</strong> — Ultra-realistic studio mockups &amp; blank template scenes, ZERO watermark (~40–58 HD FREE/day)!
                </span>
              ) : (
                <span>
                  <strong>Cloudflare FLUX abhi connected nahi:</strong> Top bar mein <strong>API Keys</strong> button par click karke apni FREE Cloudflare Account ID + API Token save karein — tab tak neeche 35 Templates ka <strong>Offline HTML5+JSON Studio</strong> 100% FREE chal raha hai!
                </span>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Product</label>
              <input
                type="text"
                value={aiProduct}
                onChange={(e) => setAiProduct(e.target.value)}
                placeholder="e.g. Minimalist Moroccan ceramic plate"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white text-slate-900"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Scene / Background</label>
              <input
                type="text"
                value={aiScene}
                onChange={(e) => setAiScene(e.target.value)}
                placeholder="e.g. Sunlit wooden cafe table, cozy natural light"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white text-slate-900"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <select
                value={aiMode}
                onChange={(e) => handleAiModeChange(e.target.value as AiMockupMode)}
                disabled={puterAuthBusy}
                className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-800"
              >
                <option value="api">Cloudflare / API Only (NO Pollinations · Zero Watermark)</option>
                <option value="puter">Puter.com (Sign-in · Auto Sasta / FREE FLUX / Banana / Flash)</option>
                <option value="auto">Auto Best (Cloudflare → Leonardo → Pollinations Backup)</option>
                <option value="free">Free Only (Cloudflare → Pollinations → Studio)</option>
              </select>

              {aiMode === 'puter' && (
                <select
                  value={puterModel}
                  onChange={(e) => setPuterModel(e.target.value as PuterModelId)}
                  aria-label="Puter.com AI Image Model"
                  className="px-2.5 py-1.5 text-xs font-medium border border-orange-300 rounded-lg bg-orange-50/70 text-slate-900"
                >
                  {PUTER_MODELS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              )}

              {aiMode === 'puter' && (
                <span
                  className={`text-[11px] font-medium px-2 py-1 rounded-md border ${
                    puterSignedIn
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-slate-50 border-slate-200 text-slate-600'
                  }`}
                >
                  {puterAuthBusy
                    ? 'Puter Sign-In...'
                    : puterSignedIn
                      ? 'Puter Signed In ✓'
                      : 'Puter Sign-In on Generate'}
                </span>
              )}

              {aiMode !== 'puter' && uploadedArtwork && (
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeDesignInAi}
                    onChange={(e) => setIncludeDesignInAi(e.target.checked)}
                    className="accent-orange-700"
                  />
                  <span>Use uploaded PNG</span>
                </label>
              )}
            </div>
            <button
              type="submit"
              disabled={aiGenerating || puterAuthBusy}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-orange-700 text-white text-xs font-semibold rounded-lg hover:bg-orange-800 transition-colors disabled:opacity-60 whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>
                {puterAuthBusy
                  ? 'Signing in to Puter...'
                  : aiGenerating
                    ? aiMode === 'puter'
                      ? `Generating via Puter (${puterModel})...`
                      : 'Generating AI Mockup...'
                    : aiMode === 'puter'
                      ? 'Generate via Puter.com'
                      : 'Generate AI Mockup'}
              </span>
            </button>
          </div>

          {aiError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-xs text-red-800">{aiError}</div>
          )}

          {aiResult && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="space-y-1">
                  <div className="text-xs font-semibold text-emerald-900">{aiResult.messageRomanUrdu}</div>
                  {aiResult.attempts && aiResult.attempts.length > 0 && (
                    <div className="text-[11px] text-amber-800">Note: {aiResult.attempts.join(' · ')}</div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setAiResult(null)}
                  className="text-slate-400 hover:text-slate-700 shrink-0"
                  aria-label="Close AI mockup preview"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {aiResult.imageDataUrl && aiResult.providerId !== 'studio_compositor' && (
                <div className="space-y-3">
                  <div className="rounded-lg overflow-hidden border border-slate-200 bg-white max-h-[420px] flex items-center justify-center">
                    <img
                      src={aiResult.imageDataUrl}
                      alt={`${aiProduct} mockup`}
                      className="w-full h-auto max-h-[420px] object-contain"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleDownloadAiMockup}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-900 text-white text-xs font-semibold rounded-lg hover:bg-slate-800"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download HD PNG</span>
                    </button>
                    {targetPackId && (
                      <button
                        type="button"
                        onClick={handleAttachAiToPack}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-700 text-white text-xs font-semibold rounded-lg hover:bg-emerald-800"
                      >
                        {attachedAiOk ? <Check className="w-3.5 h-3.5" /> : <FolderPlus className="w-3.5 h-3.5" />}
                        <span>{attachedAiOk ? 'Attached to Pack' : 'Attach AI Mockup to Pack'}</span>
                      </button>
                    )}
                  </div>
                </div>
              )}

              {aiResult.providerId === 'studio_compositor' && (
                <p className="text-xs text-slate-700">
                  Neeche Live Studio Canvas ko automatic matched scene par set kar diya gaya hai — apna design adjust karke
                  unlimited FREE HD export karein!
                </p>
              )}

              {aiResult.fallbackPrompt && (
                <div className="space-y-2 bg-white border border-slate-200 rounded-lg p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-slate-600">
                      Ready-to-Paste Pro Prompt (Canva / Leonardo / Ideogram)
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(aiResult.fallbackPrompt || '');
                        setCopiedPrompt(true);
                        setTimeout(() => setCopiedPrompt(false), 1800);
                      }}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-orange-700 hover:text-orange-800"
                    >
                      {copiedPrompt ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedPrompt ? 'Copied' : 'Copy Prompt'}</span>
                    </button>
                  </div>
                  <p className="text-xs font-mono text-slate-800 leading-relaxed">{aiResult.fallbackPrompt}</p>
                </div>
              )}
            </div>
          )}
        </form>

        {/* PHASE 4: AI Studio — Image + Chat buttons, guide, paste/upload attach zone */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <AiStudioCard
            currentPrompt={
              aiResult?.promptUsed ||
              aiResult?.fallbackPrompt ||
              [aiProduct, aiScene].filter((s) => s && s.trim()).join(' — ') ||
              'handmade Etsy product mockup'
            }
            targetPackId={targetPackId}
            canAttach={packs.length > 0 && Boolean(targetPackId)}
            onAttach={async (dataUrl: string) => {
              const render: MockupRender = {
                id: `mck-aistudio-${Date.now()}`,
                sceneId: 'ai-studio-image',
                sceneName: 'AI Studio Image',
                dataUrl,
                createdAt: new Date().toISOString(),
              };
              await onAttachMockupToPack(targetPackId, render);
            }}
          />
        </section>

        {/* PHASE 3: Studio Tools — AI Brand Builder, Logo & Banner Design, Make Products */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <StudioToolsPanel />
        </section>

        {/* 2. Ready-Made Mockup Templates Manager (Digital Art / Physical Products Dropdown + 6 Classic Scenes) */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-sm font-semibold text-slate-900 flex items-center gap-2">
                <Layers className="w-4 h-4 text-orange-700" />
                <span>Ready-Made Mockup Templates &amp; Studio Scenes</span>
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                41 Real Studio Photo Mockups Built-In (20 Digital Art + 15 Physical + 6 Classic) · Instant Offline 0.2s + 1-Click AI Custom Scene
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setNewCategory(studioTab === 'Physical Products' ? 'Physical Products' : 'Digital Art');
                  setNewSurfaceKind(studioTab === 'Physical Products' ? 'fabric_paper' : 'glass_frame');
                  setShowAddModal((v) => !v);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-orange-700 text-white text-xs font-semibold rounded-lg hover:bg-orange-800 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add New Template</span>
              </button>
              <button
                type="button"
                onClick={handleExportTemplatesJson}
                className="px-2.5 py-1.5 bg-slate-100 text-slate-700 text-xs font-medium rounded-lg hover:bg-slate-200"
                title="Export all custom templates as JSON"
              >
                Export JSON
              </button>
              <input
                ref={jsonImportRef}
                type="file"
                accept="application/json,.json"
                onChange={handleImportTemplatesJson}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => jsonImportRef.current?.click()}
                className="px-2.5 py-1.5 bg-slate-100 text-slate-700 text-xs font-medium rounded-lg hover:bg-slate-200"
                title="Import templates from JSON"
              >
                Import JSON
              </button>
            </div>
          </div>

          {/* Category Tabs: 6 Classic Studio Photos | Digital Art (20 Real Photos) | Physical (15 Real Photos) */}
          <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => handleSwitchStudioTab('classic')}
              className={`py-2 px-2 text-xs font-semibold rounded-md transition-colors ${
                studioTab === 'classic' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              6 Classic Studio Photos
            </button>
            <button
              type="button"
              onClick={() => handleSwitchStudioTab('Digital Art')}
              className={`py-2 px-2 text-xs font-semibold rounded-md transition-colors ${
                studioTab === 'Digital Art' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Digital Art ({digitalArtCount} Photos)
            </button>
            <button
              type="button"
              onClick={() => handleSwitchStudioTab('Physical Products')}
              className={`py-2 px-2 text-xs font-semibold rounded-md transition-colors ${
                studioTab === 'Physical Products'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Physical ({physicalCount} Photos)
            </button>
          </div>

          {/* "+ Add New Template" Inline Form */}
          {showAddModal && (
            <div className="rounded-xl border border-orange-200 bg-orange-50/50 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold text-slate-900">Create Custom Mockup Template</h4>
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="text-slate-400 hover:text-slate-700"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Template Name</label>
                  <input
                    type="text"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="e.g. Boho Arch Frame Above Bench"
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Category</label>
                  <select
                    value={newCategory}
                    onChange={(e) => {
                      const cat = e.target.value as MockupTemplateCategory;
                      setNewCategory(cat);
                      setNewSurfaceKind(cat === 'Digital Art' ? 'glass_frame' : 'fabric_paper');
                    }}
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-900"
                  >
                    <option value="Digital Art">Digital Art</option>
                    <option value="Physical Products">Physical Products</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Product Type</label>
                  <input
                    type="text"
                    value={newProductType}
                    onChange={(e) => setNewProductType(e.target.value)}
                    placeholder="e.g. Framed Wall Art / Linen Tote"
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Surface Blending</label>
                  <select
                    value={newSurfaceKind}
                    onChange={(e) => setNewSurfaceKind(e.target.value as MockupTemplateSurfaceKind)}
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-900"
                  >
                    <option value="glass_frame">Frame / Glass (Clean Overlay + Sheen)</option>
                    <option value="fabric_paper">Fabric / Paper / Ceramic (Multiply)</option>
                    <option value="screen">Digital Screen (Clean Overlay)</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Blank Scene Prompt (AI generates an EMPTY scene with no artwork)
                </label>
                <textarea
                  rows={2}
                  value={newPrompt}
                  onChange={(e) => setNewPrompt(e.target.value)}
                  placeholder="e.g. oak wood frame hanging on textured limewash wall above wooden bench, warm morning sunlight"
                  className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-900"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={creatingNewTemplate}
                  onClick={() => handleCreateNewTemplate(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-orange-700 text-white text-xs font-semibold rounded-lg hover:bg-orange-800 disabled:opacity-60"
                >
                  <Wand2 className="w-3.5 h-3.5" />
                  <span>{creatingNewTemplate ? 'Generating Blank Scene...' : 'Create & Generate AI Blank Scene'}</span>
                </button>
                <button
                  type="button"
                  disabled={creatingNewTemplate}
                  onClick={() => handleCreateNewTemplate(false)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 bg-white border border-slate-300 text-slate-800 text-xs font-semibold rounded-lg hover:bg-slate-50 disabled:opacity-60"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Create Offline Instant (0 Quota)</span>
                </button>
              </div>
            </div>
          )}

          {templateNotice && (
            <div
              className={`rounded-lg px-3 py-2 text-xs border ${
                templateNotice.type === 'ok'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-amber-50 border-amber-200 text-amber-900'
              }`}
            >
              {templateNotice.text}
            </div>
          )}

          {/* Dropdown Selector & Management Controls for Digital Art / Physical Products */}
          {studioTab !== 'classic' && selectedTemplate ? (
            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-end gap-2.5">
                <div className="flex-1">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Select {studioTab} Template (Dropdown List)
                  </label>
                  <select
                    value={selectedTemplate.id}
                    onChange={(e) => setSelectedTemplateId(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg bg-white text-slate-900"
                  >
                    {studioTab === 'Digital Art' && wallArtTemplates.length > 0 && (
                      <optgroup label="DIGITAL ART — WALL ART AND PRINTS (1–10)">
                        {wallArtTemplates.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.number ? `${t.number}. ` : ''}
                            {t.name} {t.aiSceneUrl ? '★ Real Studio Photo' : '· Offline Canvas'}
                          </option>
                        ))}
                      </optgroup>
                    )}
                    {studioTab === 'Digital Art' && digitalProdTemplates.length > 0 && (
                      <optgroup label="DIGITAL ART — DIGITAL PRODUCTS (11–20)">
                        {digitalProdTemplates.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.number ? `${t.number}. ` : ''}
                            {t.name} {t.aiSceneUrl ? '★ Real Studio Photo' : '· Offline Canvas'}
                          </option>
                        ))}
                      </optgroup>
                    )}
                    {studioTab === 'Physical Products' && physicalProdTemplates.length > 0 && (
                      <optgroup label="PHYSICAL PRODUCTS (21–35)">
                        {physicalProdTemplates.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.number ? `${t.number}. ` : ''}
                            {t.name} {t.aiSceneUrl ? '★ Real Studio Photo' : '· Offline Canvas'}
                          </option>
                        ))}
                      </optgroup>
                    )}
                    {customTabTemplates.length > 0 && (
                      <optgroup label="MY CUSTOM TEMPLATES">
                        {customTabTemplates.map((t) => (
                          <option key={t.id} value={t.id}>
                            [Custom] {t.name} {t.aiSceneUrl ? '★ Real Photo' : '· Offline Canvas'}
                          </option>
                        ))}
                      </optgroup>
                    )}
                  </select>
                </div>

                <button
                  type="button"
                  disabled={generatingBlankScene}
                  onClick={() => handleGenerateTemplateBlankScene()}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg hover:bg-slate-800 transition-colors disabled:opacity-60 whitespace-nowrap"
                >
                  <Wand2 className="w-3.5 h-3.5 text-orange-400" />
                  <span>
                    {generatingBlankScene
                      ? 'Generating Blank Scene...'
                      : selectedTemplate.aiSceneUrl
                        ? 'Regenerate AI Blank Scene'
                        : 'Generate AI Blank Scene (3s)'}
                  </span>
                </button>
              </div>

              {/* Selected Template Summary + Action Buttons (Edit, Duplicate, Reset / Delete, Offline Toggle) */}
              <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs text-slate-700">
                    <span className="font-semibold text-slate-900">{selectedTemplate.name}</span>
                    <span className="text-slate-400 mx-1.5">·</span>
                    <span>{selectedTemplate.productType}</span>
                    <span className="text-slate-400 mx-1.5">·</span>
                    <span className="font-medium text-orange-700">
                      {selectedTemplate.aiSceneUrl && !preferOfflineView
                        ? selectedTemplate.aiSceneUrl.startsWith('/mockups/')
                          ? 'Real Studio Photo (Built-In · Instant Offline)'
                          : 'Custom AI Blank Photo (Cached)'
                        : 'Offline HTML5+JSON Canvas (0.2s · Unlimited)'}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {selectedTemplate.aiSceneUrl && (
                      <button
                        type="button"
                        onClick={() => setPreferOfflineView((v) => !v)}
                        className="px-2 py-1 text-[11px] font-medium rounded border border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
                      >
                        {preferOfflineView ? 'Use Real Studio Photo' : 'Switch to Offline Canvas'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setEditingTemplate((v) => !v)}
                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded border border-slate-300 bg-white text-slate-800 hover:bg-slate-100"
                    >
                      <Pencil className="w-3 h-3" />
                      <span>{editingTemplate ? 'Close Edit' : 'Edit Prompt'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleDuplicateTemplate}
                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded border border-slate-300 bg-white text-slate-800 hover:bg-slate-100"
                    >
                      <CopyPlus className="w-3 h-3" />
                      <span>Duplicate</span>
                    </button>
                    {selectedTemplate.isBuiltIn ? (
                      <button
                        type="button"
                        onClick={handleResetBuiltInTemplate}
                        disabled={!isBuiltInModified}
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                        title="Restore original built-in prompt and placement"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Reset to Default</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={handleDeleteCustomTemplate}
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded border border-red-200 bg-red-50 text-red-700 hover:bg-red-100"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Delete</span>
                      </button>
                    )}
                  </div>
                </div>

                {!editingTemplate ? (
                  <p className="text-[11px] text-slate-600 font-mono leading-relaxed">
                    Prompt: {selectedTemplate.scenePrompt}
                  </p>
                ) : (
                  <div className="space-y-2.5 pt-2 border-t border-slate-200">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">Name</label>
                        <input
                          type="text"
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white text-slate-900"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">Product Type</label>
                        <input
                          type="text"
                          value={editProductType}
                          onChange={(e) => setEditProductType(e.target.value)}
                          className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white text-slate-900"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">Surface Mode</label>
                        <select
                          value={editSurfaceKind}
                          onChange={(e) => setEditSurfaceKind(e.target.value as MockupTemplateSurfaceKind)}
                          className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white text-slate-900"
                        >
                          <option value="glass_frame">Frame / Glass</option>
                          <option value="fabric_paper">Fabric / Paper / Ceramic</option>
                          <option value="screen">Digital Screen</option>
                        </select>
                      </div>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                        Editable Blank Scene Prompt
                      </label>
                      <textarea
                        rows={2}
                        value={editPrompt}
                        onChange={(e) => setEditPrompt(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white text-slate-900"
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={handleSaveTemplateMeta}
                        className="inline-flex items-center gap-1 px-3 py-1.5 bg-emerald-700 text-white text-xs font-semibold rounded-md hover:bg-emerald-800"
                      >
                        <Save className="w-3.5 h-3.5" />
                        <span>Save Template</span>
                      </button>
                      <button
                        type="button"
                        disabled={generatingBlankScene}
                        onClick={() => handleGenerateTemplateBlankScene()}
                        className="inline-flex items-center gap-1 px-3 py-1.5 bg-slate-900 text-white text-xs font-semibold rounded-md hover:bg-slate-800 disabled:opacity-50"
                      >
                        <Wand2 className="w-3.5 h-3.5 text-orange-400" />
                        <span>Save &amp; Generate AI Blank Scene</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : (
            /* Existing 6 Classic Studio Blank Photography Scenes (100% Preserved!) */
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {MOCKUP_SCENES.map((scene) => {
                const active = scene.id === selectedScene.id;
                return (
                  <button
                    key={scene.id}
                    type="button"
                    onClick={() => handleSelectScene(scene)}
                    className={`text-left rounded-lg overflow-hidden border transition-colors ${
                      active ? 'border-orange-600 ring-2 ring-orange-600/20' : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="aspect-[4/3] bg-slate-100 overflow-hidden">
                      <img
                        src={scene.imageUrl}
                        alt={scene.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="p-2.5 bg-white">
                      <div className="text-xs font-semibold text-slate-900 truncate">{scene.name}</div>
                      <div className="text-[11px] text-slate-500 truncate">{scene.category}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* 3. Unified Live Interactive Pro Canvas Stage (Mouse/Touch Drag + Flip + HD Export + Send to Listing Media) */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                {studioTab === 'classic' ? selectedScene.name : selectedTemplate?.name}
              </h2>
              <div className="text-xs text-slate-500">
                {studioTab === 'classic'
                  ? `${selectedScene.category} · ${selectedScene.aspectLabel} · Drag design directly on canvas`
                  : `${selectedTemplate?.category} · ${selectedTemplate?.productType} · Drag design by hand on canvas`}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setShow3dPreview((v) => !v)}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                  show3dPreview
                    ? 'bg-cyan-600 text-white border-cyan-500'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
                title="Optional lightweight 3D preview (Wall Frame, Mug, Tote Bag) — Default OFF"
              >
                <Box className="w-3.5 h-3.5" />
                <span>{show3dPreview ? '3D Preview: ON' : '3D Preview (Optional)'}</span>
              </button>
              <button
                type="button"
                onClick={() => patchActivePlacement({ flipScene: !activePlacement.flipScene })}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                  activePlacement.flipScene
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
                title="Flip scene horizontally left/right"
              >
                <FlipHorizontal2 className="w-3.5 h-3.5" />
                <span>Flip</span>
              </button>
              {studioTab !== 'classic' && (
                <button
                  type="button"
                  onClick={() => setShowPlacementGuide((v) => !v)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                    showPlacementGuide
                      ? 'bg-orange-50 text-orange-800 border-orange-300'
                      : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  <Sliders className="w-3.5 h-3.5" />
                  <span>{showPlacementGuide ? 'Guide On' : 'Guide Off'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleDownloadCanvasPng}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-900 text-white text-xs font-semibold rounded-lg hover:bg-slate-800 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>HD PNG</span>
              </button>
              <button
                type="button"
                onClick={handleCopyMockupImage}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-orange-700 text-white text-xs font-semibold rounded-lg hover:bg-orange-800 transition-colors whitespace-nowrap"
              >
                {copiedImg ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedImg ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
          </div>

          {show3dPreview && (
            <Preview3D
              designImageUrl={activeArtworkSrc}
              onClose={() => setShow3dPreview(false)}
            />
          )}

          <div className="w-full rounded-lg overflow-hidden bg-slate-100 border border-slate-200 flex items-center justify-center relative">
            <canvas
              ref={canvasRef}
              onPointerDown={handleCanvasPointerDown}
              onPointerMove={handleCanvasPointerMove}
              onPointerUp={handleCanvasPointerUp}
              onPointerCancel={handleCanvasPointerUp}
              className="w-full h-auto max-h-[540px] object-contain block cursor-grab active:cursor-grabbing touch-none"
            />
          </div>

          {/* 1-Click Send Mockup Directly to Listing Media (for Etsy Draft /queue + YES) */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-100">
            <span className="text-[11px] text-slate-500">
              Send directly to Etsy Draft Listing Media (Thumbnail Rank #1 or 4 Mockups):
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={sendingMediaSlot !== null}
                onClick={() => handleSendToListingMedia('thumbnail')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-emerald-700 text-white text-xs font-semibold rounded-lg hover:bg-emerald-800 disabled:opacity-50"
              >
                <ImagePlus className="w-3.5 h-3.5" />
                <span>{sendingMediaSlot === 'thumbnail' ? 'Sending...' : 'Set as Listing Thumbnail #1'}</span>
              </button>
              <button
                type="button"
                disabled={sendingMediaSlot !== null}
                onClick={() => handleSendToListingMedia('mockup')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-slate-800 text-white text-xs font-semibold rounded-lg hover:bg-slate-900 disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{sendingMediaSlot === 'mockup' ? 'Sending...' : 'Add as Listing Mockup'}</span>
              </button>
            </div>
          </div>
          {sentMediaMsg && (
            <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-1.5 text-xs font-medium text-emerald-900">
              {sentMediaMsg}
            </div>
          )}
        </div>
      </div>

      {/* Right: Artwork Source + Pro Placement & Perspective Controls + Save to Launch Pack */}
      <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-6">
        <div>
          <h3 className="font-display text-sm font-semibold text-slate-900 mb-3">Artwork Source</h3>
          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setArtworkMode('upload')}
              className={`inline-flex items-center justify-center gap-1.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                artworkMode === 'upload' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Upload PNG / SVG</span>
            </button>
            <button
              type="button"
              onClick={() => setArtworkMode('typography')}
              className={`inline-flex items-center justify-center gap-1.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                artworkMode === 'typography'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <TypeIcon className="w-3.5 h-3.5" />
              <span>Design Studio</span>
            </button>
          </div>
        </div>

        {artworkMode === 'upload' ? (
          <div className="space-y-3">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/svg+xml"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="w-full py-7 px-4 border border-dashed border-slate-300 rounded-lg bg-slate-50 hover:bg-slate-100/70 transition-colors text-center"
            >
              <Upload className="w-5 h-5 text-slate-500 mx-auto mb-2" />
              <div className="text-sm font-semibold text-slate-800">
                {uploadedArtwork ? 'Replace Uploaded Design' : 'Upload Transparent PNG / JPG / SVG'}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                Works instantly across all 35 Templates &amp; 6 Classic Studio Scenes
              </div>
            </button>
          </div>
        ) : (
          <div className="space-y-3.5">
            <div className="grid grid-cols-4 gap-1 p-1 bg-slate-100 rounded-lg">
              {(['botanical', 'minimal', 'editorial', 'planner'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setTypoStyle(st)}
                  className={`py-1.5 text-xs font-medium capitalize rounded-md transition-colors ${
                    typoStyle === st ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Primary Headline (Line breaks allowed)
              </label>
              <textarea
                rows={2}
                value={headline}
                onChange={(e) => setHeadline(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Subline / Stamp</label>
              <input
                type="text"
                value={subline}
                onChange={(e) => setSubline(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="flex items-center justify-between px-3 py-2 border border-slate-200 rounded-lg text-xs text-slate-700">
                <span>Ink Color</span>
                <input
                  type="color"
                  value={inkColor}
                  onChange={(e) => setInkColor(e.target.value)}
                  className="w-6 h-6 border-0 bg-transparent cursor-pointer"
                />
              </label>
              <label className="flex items-center justify-between px-3 py-2 border border-slate-200 rounded-lg text-xs text-slate-700">
                <span>Accent Color</span>
                <input
                  type="color"
                  value={accentColor}
                  onChange={(e) => setAccentColor(e.target.value)}
                  className="w-6 h-6 border-0 bg-transparent cursor-pointer"
                />
              </label>
            </div>
          </div>
        )}

        {/* Realism, Perspective & Placement Area Controls */}
        <div className="pt-5 border-t border-slate-100 space-y-3.5">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Surface Realism &amp; Perspective Placement
            </h3>
            <button
              type="button"
              onClick={resetPlacement}
              className="inline-flex items-center gap-1 text-xs text-slate-600 hover:text-orange-700"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-center">
            <div>
              <label className="block text-xs text-slate-600 mb-1">Blend Mode</label>
              <select
                value={activePlacement.blendMode}
                onChange={(e) =>
                  patchActivePlacement({ blendMode: e.target.value as GlobalCompositeOperation })
                }
                className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="multiply">Multiply (Fabric, Paper, Wood, Ceramic)</option>
                <option value="source-over">Normal (Glass, Frames &amp; Screens)</option>
                <option value="darken">Darken (Soft Vintage Ink)</option>
              </select>
            </div>

            <label className="flex items-center gap-2 px-3 py-2 border border-slate-200 rounded-lg text-xs text-slate-700 cursor-pointer mt-4 sm:mt-5">
              <input
                type="checkbox"
                checked={Boolean(activePlacement.glassSheen)}
                onChange={(e) => patchActivePlacement({ glassSheen: e.target.checked })}
                className="accent-orange-700"
              />
              <span>Glass / Frame Sheen</span>
            </label>
          </div>

          {/* Template Print Area Box Controls (move & resize the target frame/shirt area on AI blank scenes) */}
          {studioTab !== 'classic' && (
            <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 space-y-2">
              <div className="text-[11px] font-semibold text-slate-700">
                Design Placement Area (Frame / Print Zone)
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <div className="flex justify-between text-[11px] text-slate-600 mb-0.5">
                    <span>Area Left (X)</span>
                    <span className="font-mono">{Math.round(tplPlacement.x * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min="0.02"
                    max="0.82"
                    step="0.01"
                    value={tplPlacement.x}
                    onChange={(e) => setTplPlacement((p) => ({ ...p, x: Number(e.target.value) }))}
                    className="w-full accent-orange-700"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-[11px] text-slate-600 mb-0.5">
                    <span>Area Top (Y)</span>
                    <span className="font-mono">{Math.round(tplPlacement.y * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min="0.02"
                    max="0.82"
                    step="0.01"
                    value={tplPlacement.y}
                    onChange={(e) => setTplPlacement((p) => ({ ...p, y: Number(e.target.value) }))}
                    className="w-full accent-orange-700"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-[11px] text-slate-600 mb-0.5">
                    <span>Area Width</span>
                    <span className="font-mono">{Math.round(tplPlacement.w * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min="0.12"
                    max="0.92"
                    step="0.01"
                    value={tplPlacement.w}
                    onChange={(e) => setTplPlacement((p) => ({ ...p, w: Number(e.target.value) }))}
                    className="w-full accent-orange-700"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-[11px] text-slate-600 mb-0.5">
                    <span>Area Height</span>
                    <span className="font-mono">{Math.round(tplPlacement.h * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min="0.12"
                    max="0.92"
                    step="0.01"
                    value={tplPlacement.h}
                    onChange={(e) => setTplPlacement((p) => ({ ...p, h: Number(e.target.value) }))}
                    className="w-full accent-orange-700"
                  />
                </div>
              </div>
            </div>
          )}

          <div className="space-y-2.5">
            <div>
              <div className="flex justify-between text-xs text-slate-600 mb-1">
                <span>Artwork Scale</span>
                <span className="font-mono tabular-nums">{Math.round(activePlacement.scale * 100)}%</span>
              </div>
              <input
                type="range"
                min="0.35"
                max="1.55"
                step="0.02"
                value={activePlacement.scale}
                onChange={(e) => patchActivePlacement({ scale: Number(e.target.value) })}
                className="w-full accent-orange-700"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <div className="flex justify-between text-xs text-slate-600 mb-1">
                  <span>Move X (or Drag)</span>
                  <span className="font-mono tabular-nums">{Math.round(activePlacement.offsetX * 100)}</span>
                </div>
                <input
                  type="range"
                  min="-1"
                  max="1"
                  step="0.02"
                  value={activePlacement.offsetX}
                  onChange={(e) => patchActivePlacement({ offsetX: Number(e.target.value) })}
                  className="w-full accent-orange-700"
                />
              </div>
              <div>
                <div className="flex justify-between text-xs text-slate-600 mb-1">
                  <span>Move Y (or Drag)</span>
                  <span className="font-mono tabular-nums">{Math.round(activePlacement.offsetY * 100)}</span>
                </div>
                <input
                  type="range"
                  min="-1"
                  max="1"
                  step="0.02"
                  value={activePlacement.offsetY}
                  onChange={(e) => patchActivePlacement({ offsetY: Number(e.target.value) })}
                  className="w-full accent-orange-700"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <div className="flex justify-between text-xs text-slate-600 mb-1">
                  <span>Perspective Tilt X</span>
                  <span className="font-mono tabular-nums">{activePlacement.skewX || 0}°</span>
                </div>
                <input
                  type="range"
                  min="-22"
                  max="22"
                  step="1"
                  value={activePlacement.skewX || 0}
                  onChange={(e) => patchActivePlacement({ skewX: Number(e.target.value) })}
                  className="w-full accent-orange-700"
                />
              </div>
              <div>
                <div className="flex justify-between text-xs text-slate-600 mb-1">
                  <span>Perspective Tilt Y</span>
                  <span className="font-mono tabular-nums">{activePlacement.skewY || 0}°</span>
                </div>
                <input
                  type="range"
                  min="-22"
                  max="22"
                  step="1"
                  value={activePlacement.skewY || 0}
                  onChange={(e) => patchActivePlacement({ skewY: Number(e.target.value) })}
                  className="w-full accent-orange-700"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <div className="flex justify-between text-xs text-slate-600 mb-1">
                  <span>Rotation</span>
                  <span className="font-mono tabular-nums">{activePlacement.rotation}°</span>
                </div>
                <input
                  type="range"
                  min="-35"
                  max="35"
                  step="1"
                  value={activePlacement.rotation}
                  onChange={(e) => patchActivePlacement({ rotation: Number(e.target.value) })}
                  className="w-full accent-orange-700"
                />
              </div>
              <div>
                <div className="flex justify-between text-xs text-slate-600 mb-1">
                  <span>Ink Opacity</span>
                  <span className="font-mono tabular-nums">{Math.round(activePlacement.opacity * 100)}%</span>
                </div>
                <input
                  type="range"
                  min="0.4"
                  max="1"
                  step="0.02"
                  value={activePlacement.opacity}
                  onChange={(e) => patchActivePlacement({ opacity: Number(e.target.value) })}
                  className="w-full accent-orange-700"
                />
              </div>
            </div>
          </div>

          {studioTab !== 'classic' && (
            <button
              type="button"
              onClick={handleSavePlacementToTemplate}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg hover:bg-slate-800 transition-colors"
            >
              {savingPlacementOk ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Save className="w-3.5 h-3.5" />}
              <span>{savingPlacementOk ? 'Placement Saved to store.json ✓' : 'Save Placement to Template'}</span>
            </button>
          )}
        </div>

        {/* Attach to Saved Launch Pack (100% Preserved) */}
        <div className="pt-5 border-t border-slate-100 space-y-3">
          <h3 className="font-display text-sm font-semibold text-slate-900">Attach to Etsy Launch Pack</h3>
          {packs.length === 0 ? (
            <p className="text-xs text-slate-500">
              Save a listing in the SEO Builder first to bundle this mockup into a downloadable Etsy Launch Pack.
            </p>
          ) : (
            <div className="flex gap-2">
              <select
                value={targetPackId}
                onChange={(e) => setTargetPackId(e.target.value)}
                className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white text-slate-800 truncate"
              >
                {packs.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleAttachToPack}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg hover:bg-slate-800 whitespace-nowrap"
              >
                {attachedOk ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <FolderPlus className="w-3.5 h-3.5" />}
                <span>{attachedOk ? 'Attached' : 'Attach'}</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
