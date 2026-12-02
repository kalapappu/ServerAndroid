import React, { useEffect, useState } from 'react';
import { Film, Image as ImageIcon, Loader2, Trash2, Upload, X } from 'lucide-react';
import type { DraftMediaBundle } from '../types';

interface ListingMediaUploaderProps {
  onBundleChange?: (bundle: DraftMediaBundle) => void;
}

export function ListingMediaUploader({ onBundleChange }: ListingMediaUploaderProps) {
  const [bundle, setBundle] = useState<DraftMediaBundle>({ thumbnail: null, mockups: [], video: null });
  const [uploadingSlot, setUploadingSlot] = useState<string | null>(null);
  const [message, setMessage] = useState<{ type: 'ok' | 'warn' | 'err'; text: string } | null>(null);

  const loadStaging = async () => {
    try {
      const resp = await fetch('/api/media/staging');
      if (!resp.ok) return;
      const data = await resp.json();
      if (data?.bundle) {
        setBundle(data.bundle);
        onBundleChange?.(data.bundle);
      }
    } catch {
      // Ignore transient error
    }
  };

  useEffect(() => {
    loadStaging();
    const onStagingUpdated = (ev: Event) => {
      const detail = (ev as CustomEvent<DraftMediaBundle | undefined>).detail;
      if (detail && typeof detail === 'object') {
        setBundle(detail);
        onBundleChange?.(detail);
      } else {
        void loadStaging();
      }
    };
    const onFocus = () => {
      void loadStaging();
    };
    window.addEventListener('pappu-media-staging-updated', onStagingUpdated);
    window.addEventListener('focus', onFocus);
    return () => {
      window.removeEventListener('pappu-media-staging-updated', onStagingUpdated);
      window.removeEventListener('focus', onFocus);
    };
  }, []);

  const readVideoDuration = (file: File): Promise<number | undefined> =>
    new Promise((resolve) => {
      try {
        const video = document.createElement('video');
        video.preload = 'metadata';
        const url = URL.createObjectURL(file);
        video.onloadedmetadata = () => {
          const d = Number.isFinite(video.duration) ? video.duration : undefined;
          URL.revokeObjectURL(url);
          resolve(d);
        };
        video.onerror = () => {
          URL.revokeObjectURL(url);
          resolve(undefined);
        };
        video.src = url;
      } catch {
        resolve(undefined);
      }
    });

  const uploadSingleFile = async (file: File, slot: 'thumbnail' | 'mockup' | 'video') => {
    setUploadingSlot(slot);
    setMessage(null);
    try {
      let durationSec: number | undefined;
      if (slot === 'video') {
        durationSec = await readVideoDuration(file);
        if (durationSec && (durationSec < 3 || durationSec > 16)) {
          setMessage({
            type: 'warn',
            text: `Video duration ${Math.round(durationSec)}s hai — Etsy 5 se 15 second (e.g. 8 sec) video recommend karta hai. Upload ho rahi hai, magar 8–15s best hai!`,
          });
        }
      }

      const qs = new URLSearchParams({
        slot,
        filename: file.name,
        mimeType: file.type || (slot === 'video' ? 'video/mp4' : 'image/jpeg'),
      });
      if (durationSec) qs.set('durationSec', String(Math.round(durationSec * 10) / 10));

      const resp = await fetch(`/api/media/upload?${qs.toString()}`, {
        method: 'POST',
        headers: { 'Content-Type': file.type || 'application/octet-stream' },
        body: file,
      });
      const data = await resp.json();
      if (!resp.ok || !data.ok) {
        throw new Error(data.error || 'Media upload failed.');
      }
      setBundle(data.bundle);
      onBundleChange?.(data.bundle);
      if (!durationSec || (durationSec >= 3 && durationSec <= 16)) {
        setMessage({
          type: 'ok',
          text: `Attached! Current Draft Media: ${data.summary}`,
        });
      }
    } catch (err) {
      setMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'Upload failed.',
      });
    } finally {
      setUploadingSlot(null);
    }
  };

  const handleMultiMockupSelect = async (files: FileList | null) => {
    if (!files || !files.length) return;
    const remainingSlots = Math.max(0, 4 - bundle.mockups.length);
    const list = Array.from(files).slice(0, remainingSlots > 0 ? remainingSlots : 4);
    for (const file of list) {
      await uploadSingleFile(file, 'mockup');
    }
  };

  const handleRemove = async (slot: 'thumbnail' | 'mockup' | 'video' | 'all', id?: string) => {
    const qs = new URLSearchParams({ slot });
    if (id) qs.set('id', id);
    const resp = await fetch(`/api/media/staging?${qs.toString()}`, { method: 'DELETE' });
    if (resp.ok) {
      const data = await resp.json();
      setBundle(data.bundle);
      onBundleChange?.(data.bundle);
    }
  };

  const totalCount = (bundle.thumbnail ? 1 : 0) + bundle.mockups.length + (bundle.video ? 1 : 0);

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <ImageIcon className="w-4 h-4 text-orange-700" />
            <h3 className="text-xs font-bold text-slate-900">
              Your Listing Media Bundle (1 Thumbnail + 4 Mockups + 8-Sec Video)
            </h3>
            {totalCount > 0 && (
              <span className="px-2 py-0.5 text-[10px] font-bold rounded bg-emerald-100 text-emerald-800">
                {totalCount} Ready for Draft
              </span>
            )}
          </div>
          <p className="text-[11px] text-slate-600 mt-0.5">
            Queue to Etsy (ya mobile par <code className="font-mono bg-white px-1 rounded">/queue</code> +{' '}
            <code className="font-mono bg-white px-1 rounded">YES</code>) karne par yeh sab images (Rank #1–#5) aur video khud Etsy Draft par upload ho jayengi!
          </p>
        </div>
        {totalCount > 0 && (
          <button
            type="button"
            onClick={() => handleRemove('all')}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-600 hover:text-red-700"
          >
            <Trash2 className="w-3 h-3" />
            <span>Clear All</span>
          </button>
        )}
      </div>

      {message && (
        <div
          className={`rounded-lg px-3 py-2 text-[11px] font-medium border ${
            message.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : message.type === 'warn'
                ? 'bg-amber-50 border-amber-300 text-amber-900'
                : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          {message.text}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {/* Slot 1: Main Thumbnail (Rank #1) */}
        <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-800">1. Main Thumbnail (Rank #1)</span>
            {bundle.thumbnail && (
              <button
                type="button"
                onClick={() => handleRemove('thumbnail')}
                className="text-slate-400 hover:text-red-600"
                title="Remove thumbnail"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          {bundle.thumbnail ? (
            <div className="relative rounded-md overflow-hidden border border-slate-200 bg-slate-100 aspect-square max-h-36 mx-auto">
              <img
                src={bundle.thumbnail.url}
                alt="Main Thumbnail"
                className="w-full h-full object-cover"
              />
            </div>
          ) : (
            <label className="flex flex-col items-center justify-center h-28 border border-dashed border-orange-300 rounded-lg cursor-pointer hover:bg-orange-50/40 transition-colors text-center px-2">
              {uploadingSlot === 'thumbnail' ? (
                <Loader2 className="w-5 h-5 text-orange-700 animate-spin" />
              ) : (
                <>
                  <Upload className="w-4 h-4 text-orange-700 mb-1" />
                  <span className="text-[11px] font-semibold text-slate-700">Upload 1 Thumbnail</span>
                  <span className="text-[10px] text-slate-400">JPG / PNG · Cover Photo</span>
                </>
              )}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) uploadSingleFile(f, 'thumbnail');
                  e.target.value = '';
                }}
              />
            </label>
          )}
        </div>

        {/* Slot 2: 4 Mockup Images (Rank #2 - #5) */}
        <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-800">
              2. 4 Mockups ({bundle.mockups.length}/4)
            </span>
            {bundle.mockups.length < 4 && (
              <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-orange-700 hover:text-orange-800 cursor-pointer">
                <Upload className="w-3 h-3" />
                <span>Add</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    handleMultiMockupSelect(e.target.files);
                    e.target.value = '';
                  }}
                />
              </label>
            )}
          </div>
          {bundle.mockups.length > 0 ? (
            <div className="grid grid-cols-2 gap-1.5">
              {bundle.mockups.map((m, idx) => (
                <div key={m.id} className="relative rounded border border-slate-200 overflow-hidden aspect-square bg-slate-100">
                  <img src={m.url} alt={`Mockup ${idx + 1}`} className="w-full h-full object-cover" />
                  <span className="absolute left-1 bottom-1 px-1 py-0.5 text-[9px] font-bold bg-black/70 text-white rounded">
                    #{idx + 2}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleRemove('mockup', m.id)}
                    className="absolute right-1 top-1 bg-white/90 rounded-full p-0.5 text-slate-700 hover:text-red-600"
                    title="Remove mockup"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <label className="flex flex-col items-center justify-center h-28 border border-dashed border-slate-300 rounded-lg cursor-pointer hover:bg-slate-50 transition-colors text-center px-2">
              {uploadingSlot === 'mockup' ? (
                <Loader2 className="w-5 h-5 text-orange-700 animate-spin" />
              ) : (
                <>
                  <ImageIcon className="w-4 h-4 text-slate-500 mb-1" />
                  <span className="text-[11px] font-semibold text-slate-700">Upload up to 4 Mockups</span>
                  <span className="text-[10px] text-slate-400">Select 1–4 JPG / PNG files</span>
                </>
              )}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                className="hidden"
                onChange={(e) => {
                  handleMultiMockupSelect(e.target.files);
                  e.target.value = '';
                }}
              />
            </label>
          )}
        </div>

        {/* Slot 3: 8-Sec Product Video */}
        <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-800">3. Product Video (5–15s)</span>
            {bundle.video && (
              <button
                type="button"
                onClick={() => handleRemove('video')}
                className="text-slate-400 hover:text-red-600"
                title="Remove video"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          {bundle.video ? (
            <div className="space-y-1.5">
              <video
                src={bundle.video.url}
                controls
                muted
                className="w-full h-24 rounded-md bg-black object-contain border border-slate-200"
              />
              <div className="flex items-center justify-between text-[10px] text-slate-500">
                <span className="truncate">{bundle.video.originalName}</span>
                <span className="font-mono shrink-0 ml-1">
                  {bundle.video.durationSec ? `${Math.round(bundle.video.durationSec)}s · ` : ''}
                  {(bundle.video.sizeBytes / (1024 * 1024)).toFixed(1)} MB
                </span>
              </div>
            </div>
          ) : (
            <label className="flex flex-col items-center justify-center h-28 border border-dashed border-slate-300 rounded-lg cursor-pointer hover:bg-slate-50 transition-colors text-center px-2">
              {uploadingSlot === 'video' ? (
                <Loader2 className="w-5 h-5 text-orange-700 animate-spin" />
              ) : (
                <>
                  <Film className="w-4 h-4 text-slate-500 mb-1" />
                  <span className="text-[11px] font-semibold text-slate-700">Upload 8-Sec Video</span>
                  <span className="text-[10px] text-slate-400">MP4 / MOV · Max 100 MB</span>
                </>
              )}
              <input
                type="file"
                accept="video/mp4,video/quicktime,video/webm"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) uploadSingleFile(f, 'video');
                  e.target.value = '';
                }}
              />
            </label>
          )}
        </div>
      </div>
    </div>
  );
}
