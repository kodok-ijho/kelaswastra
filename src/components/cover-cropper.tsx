'use client';
import { useEffect, useRef, useState } from 'react';

export const COVER_WIDTH = 1280;
export const COVER_HEIGHT = 720;

export type CoverCrop = {
  zoom: number;
  panX: number;
  panY: number;
};

export const DEFAULT_COVER_CROP: CoverCrop = { zoom: 1, panX: 0, panY: 0 };

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export function computeCoverRect(
  naturalWidth: number,
  naturalHeight: number,
  frameWidth: number,
  frameHeight: number,
  crop: CoverCrop,
) {
  const baseScale = Math.max(frameWidth / naturalWidth, frameHeight / naturalHeight);
  const scale = baseScale * clamp(crop.zoom, 1, 3);
  const drawW = naturalWidth * scale;
  const drawH = naturalHeight * scale;
  const maxX = Math.max(0, (drawW - frameWidth) / 2);
  const maxY = Math.max(0, (drawH - frameHeight) / 2);
  const drawX = (frameWidth - drawW) / 2 + clamp(crop.panX, -1, 1) * maxX;
  const drawY = (frameHeight - drawH) / 2 + clamp(crop.panY, -1, 1) * maxY;
  return { drawX, drawY, drawW, drawH, maxX, maxY };
}

export async function cropCoverToFile(file: File, crop: CoverCrop): Promise<File> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Gambar sampul tidak dapat dibaca browser.'));
      el.src = url;
    });
    if (!img.naturalWidth || !img.naturalHeight)
      throw new Error('Ukuran gambar sampul tidak valid.');
    const canvas = document.createElement('canvas');
    canvas.width = COVER_WIDTH;
    canvas.height = COVER_HEIGHT;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Browser tidak mendukung pemotongan gambar.');
    ctx.fillStyle = '#fcfbf7';
    ctx.fillRect(0, 0, COVER_WIDTH, COVER_HEIGHT);
    const { drawX, drawY, drawW, drawH } = computeCoverRect(
      img.naturalWidth,
      img.naturalHeight,
      COVER_WIDTH,
      COVER_HEIGHT,
      crop,
    );
    ctx.drawImage(img, drawX, drawY, drawW, drawH);
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (result) =>
          result ? resolve(result) : reject(new Error('Gagal memproses gambar sampul.')),
        'image/jpeg',
        0.92,
      );
    });
    const baseName = file.name.replace(/\.[^.]+$/, '') || 'sampul';
    return new File([blob], `${baseName}.jpg`, { type: 'image/jpeg' });
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function CoverCropper({
  file,
  crop,
  disabled,
  onChange,
}: {
  file: File;
  crop: CoverCrop;
  disabled?: boolean;
  onChange: (next: CoverCrop) => void;
}) {
  const frameRef = useRef<HTMLDivElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startPanX: number;
    startPanY: number;
    maxX: number;
    maxY: number;
  } | null>(null);
  const [size, setSize] = useState<{ file: File; w: number; h: number } | null>(null);
  const activeSize = size?.file === file ? size : null;

  useEffect(() => {
    const url = URL.createObjectURL(file);
    if (imgRef.current) imgRef.current.src = url;
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [file]);

  const rect = activeSize
    ? computeCoverRect(activeSize.w, activeSize.h, COVER_WIDTH, COVER_HEIGHT, crop)
    : null;

  return (
    <div className="cover-cropper">
      <div
        ref={frameRef}
        className="cover-crop-frame"
        onPointerDown={(e) => {
          if (disabled || !activeSize || !frameRef.current) return;
          const bounds = frameRef.current.getBoundingClientRect();
          const frameRect = computeCoverRect(
            activeSize.w,
            activeSize.h,
            bounds.width,
            bounds.height,
            crop,
          );
          if (frameRect.maxX === 0 && frameRect.maxY === 0) return;
          dragRef.current = {
            pointerId: e.pointerId,
            startX: e.clientX,
            startY: e.clientY,
            startPanX: crop.panX,
            startPanY: crop.panY,
            maxX: frameRect.maxX,
            maxY: frameRect.maxY,
          };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const drag = dragRef.current;
          if (!drag || drag.pointerId !== e.pointerId) return;
          const dx = e.clientX - drag.startX;
          const dy = e.clientY - drag.startY;
          onChange({
            ...crop,
            panX: drag.maxX > 0 ? clamp(drag.startPanX + dx / drag.maxX, -1, 1) : 0,
            panY: drag.maxY > 0 ? clamp(drag.startPanY + dy / drag.maxY, -1, 1) : 0,
          });
        }}
        onPointerUp={() => {
          dragRef.current = null;
        }}
        onPointerCancel={() => {
          dragRef.current = null;
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          ref={imgRef}
          alt="Atur posisi sampul kelas"
          draggable={false}
          onLoad={(e) =>
            setSize({ file, w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })
          }
          style={
            rect
              ? {
                  position: 'absolute',
                  maxWidth: 'none',
                  width: `${(rect.drawW / COVER_WIDTH) * 100}%`,
                  height: `${(rect.drawH / COVER_HEIGHT) * 100}%`,
                  left: `${(rect.drawX / COVER_WIDTH) * 100}%`,
                  top: `${(rect.drawY / COVER_HEIGHT) * 100}%`,
                }
              : { opacity: 0 }
          }
        />
      </div>
      <div className="cover-crop-controls">
        <label className="cover-crop-zoom">
          <span>Perbesar ({crop.zoom.toFixed(1)}×)</span>
          <input
            type="range"
            min={1}
            max={3}
            step={0.05}
            disabled={disabled}
            value={crop.zoom}
            onChange={(e) => onChange({ ...crop, zoom: Number(e.target.value) })}
          />
        </label>
        <button
          type="button"
          className="text-button"
          disabled={disabled}
          onClick={() => onChange(DEFAULT_COVER_CROP)}
        >
          Reset
        </button>
      </div>
      <small className="upload-file-name">
        Geser gambar untuk memilih area tampil (rasio 16:9). Gambar otomatis dipotong 1280×720 saat
        diunggah.
      </small>
    </div>
  );
}
