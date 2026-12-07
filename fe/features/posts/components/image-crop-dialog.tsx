'use client';

import Cropper, { type ReactCropperElement } from 'react-cropper';
import type CropperJS from 'cropperjs';
import { useEffect, useRef, useState } from 'react';
import { Crop, RotateCw, X } from 'lucide-react';

type AspectChoice = 'original' | 'free' | '16:9' | '4:3' | '1:1' | '3:4';

const ASPECTS: { value: AspectChoice; label: string; ratio?: number }[] = [
  { value: 'original', label: 'Theo ảnh gốc' },
  { value: 'free', label: 'Crop tự do' },
  { value: '16:9', label: '16:9', ratio: 16 / 9 },
  { value: '4:3', label: '4:3', ratio: 4 / 3 },
  { value: '1:1', label: '1:1', ratio: 1 },
  { value: '3:4', label: '3:4', ratio: 3 / 4 },
];

function getAspectRatio(choice: AspectChoice, originalAspect: number, rotation: number) {
  if (choice === 'free') return Number.NaN;
  if (choice === 'original') return rotation % 180 === 90 ? 1 / originalAspect : originalAspect;
  return ASPECTS.find((aspect) => aspect.value === choice)?.ratio ?? originalAspect;
}

async function exportCrop(cropper: CropperJS, file: File) {
  const canvas = cropper.getCroppedCanvas({
    maxWidth: 2400,
    maxHeight: 2400,
    imageSmoothingEnabled: true,
    imageSmoothingQuality: 'high',
  });
  if (!canvas || canvas.width < 1 || canvas.height < 1) throw new Error('Chưa chọn được vùng ảnh cần cắt.');

  const mimeType = file.type === 'image/png' || file.type === 'image/webp' ? file.type : 'image/jpeg';
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((result) => result ? resolve(result) : reject(new Error('Không thể xuất ảnh đã chỉnh sửa.')), mimeType, 0.92);
  });
  const extension = mimeType === 'image/png' ? 'png' : mimeType === 'image/webp' ? 'webp' : 'jpg';
  const baseName = file.name.replace(/\.[^.]+$/, '') || 'image';
  return new File([blob], `${baseName}-edited.${extension}`, { type: mimeType, lastModified: Date.now() });
}

export function ImageCropDialog({ file, title, onCancel, onConfirm, initialAspect = 'original' }: {
  file: File;
  title: string;
  onCancel: () => void;
  onConfirm: (file: File) => Promise<void> | void;
  initialAspect?: AspectChoice;
}) {
  const [imageUrl, setImageUrl] = useState('');
  const cropperRef = useRef<ReactCropperElement>(null);
  const [aspectChoice, setAspectChoice] = useState<AspectChoice>(initialAspect);
  const [originalAspect, setOriginalAspect] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const url = URL.createObjectURL(file);
    const activationTimer = window.setTimeout(() => setImageUrl(url), 0);
    return () => {
      window.clearTimeout(activationTimer);
      URL.revokeObjectURL(url);
    };
  }, [file]);

  const updateAspect = (choice: AspectChoice, currentRotation = rotation) => {
    setAspectChoice(choice);
    cropperRef.current?.cropper.setAspectRatio(getAspectRatio(choice, originalAspect, currentRotation));
  };

  const rotateImage = () => {
    const nextRotation = (rotation + 90) % 360;
    setRotation(nextRotation);
    cropperRef.current?.cropper.rotate(90);
    cropperRef.current?.cropper.setAspectRatio(getAspectRatio(aspectChoice, originalAspect, nextRotation));
  };

  const changeZoom = (value: number) => {
    setZoom(value);
    cropperRef.current?.cropper.zoomTo(value);
  };

  const confirm = async () => {
    const cropper = cropperRef.current?.cropper;
    if (!cropper || !ready) return;
    setBusy(true);
    setError('');
    try {
      await onConfirm(await exportCrop(cropper, file));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không thể chỉnh sửa ảnh.');
      setBusy(false);
    }
  };

  return <div className="fixed inset-0 z-[120] flex items-center justify-center overflow-y-auto bg-slate-950/70 p-3 sm:p-6" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) onCancel(); }}>
    <section role="dialog" aria-modal="true" aria-labelledby="image-crop-title" className="my-auto max-h-[calc(100dvh-1.5rem)] w-full max-w-4xl overflow-x-hidden overflow-y-auto rounded-xl bg-white shadow-2xl sm:max-h-[calc(100dvh-3rem)]">
      <header className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
        <div className="flex items-center gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-50 text-vnx-primary"><Crop size={19} /></span><div><h2 id="image-crop-title" className="font-bold text-slate-900">{title}</h2><p className="mt-0.5 text-xs text-slate-500">Kéo khung cắt để chọn vùng ảnh; kéo ảnh để căn chỉnh.</p></div></div>
        <button type="button" aria-label="Đóng" disabled={busy} onClick={onCancel} className="rounded-md p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-50"><X size={20} /></button>
      </header>
      <div className="relative h-[min(58dvh,520px)] min-h-[180px] bg-slate-950 sm:min-h-[280px]">
        {imageUrl && <Cropper
          ref={cropperRef}
          src={imageUrl}
          style={{ height: '100%', width: '100%' }}
          aspectRatio={Number.NaN}
          viewMode={1}
          dragMode="crop"
          autoCropArea={1}
          responsive
          restore={false}
          guides
          center
          highlight
          background={false}
          movable
          zoomable
          zoomOnWheel={false}
          rotatable
          minCropBoxWidth={40}
          minCropBoxHeight={40}
          ready={() => {
            const cropper = cropperRef.current?.cropper;
            if (!cropper) return;
            const image = cropper.getImageData();
            const ratio = image.naturalWidth / image.naturalHeight;
            if (Number.isFinite(ratio) && ratio > 0) setOriginalAspect(ratio);
            cropper.setAspectRatio(getAspectRatio(aspectChoice, ratio, rotation));
            setReady(true);
          }}
          crop={() => setError('')}
        />}
      </div>
      <div className="grid gap-5 p-5 sm:grid-cols-[1fr_auto] sm:items-end">
        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_180px] sm:items-end">
          <label className="block text-sm font-medium text-slate-700">Thu phóng <span className="ml-1 text-slate-500">{zoom.toFixed(1)}×</span><input aria-label="Thu phóng ảnh" type="range" min={1} max={3} step={0.05} value={zoom} onChange={(event) => changeZoom(Number(event.target.value))} className="mt-2 block w-full accent-blue-700" /></label>
          <label className="block text-sm font-medium text-slate-700">Tỷ lệ khung<select value={aspectChoice} onChange={(event) => updateAspect(event.target.value as AspectChoice)} className="mt-2 h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm">{ASPECTS.map((aspect) => <option key={aspect.value} value={aspect.value}>{aspect.label}</option>)}</select></label>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2"><button type="button" disabled={busy || !ready} onClick={rotateImage} className="inline-flex h-10 items-center gap-2 rounded-md border border-slate-300 px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"><RotateCw size={16} /> Xoay 90°</button><button type="button" disabled={busy} onClick={onCancel} className="h-10 rounded-md border border-slate-300 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50">Hủy</button><button type="button" disabled={busy || !ready} onClick={() => void confirm()} className="inline-flex h-10 items-center gap-2 rounded-md bg-vnx-primary px-4 text-sm font-semibold text-white hover:bg-vnx-primary-hover disabled:opacity-50">{busy ? 'Đang tải lên...' : 'Dùng ảnh này'}</button></div>
        {error && <p role="alert" className="text-sm text-red-700 sm:col-span-2">{error}</p>}
      </div>
    </section>
  </div>;
}
