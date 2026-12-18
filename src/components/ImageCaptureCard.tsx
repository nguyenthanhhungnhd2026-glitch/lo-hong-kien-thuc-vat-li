import React, { useRef, useState } from 'react';
import { Camera, EyeOff, ImagePlus, RotateCw, Trash2 } from 'lucide-react';
import { compressImageFile, maskTop12Percent, rotateImage90 } from '../utils/imageProcessor';

interface ImageCaptureCardProps {
  title: string;
  subtitle: string;
  imageDataUrl: string | null;
  onChange: (dataUrl: string | null) => void;
  showMaskButton?: boolean;
  disabled?: boolean;
}

export const ImageCaptureCard: React.FC<ImageCaptureCardProps> = ({
  title,
  subtitle,
  imageDataUrl,
  onChange,
  showMaskButton = false,
  disabled = false,
}) => {
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const [processing, setProcessing] = useState(false);
  const [masked, setMasked] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setLocalError(null);
    setProcessing(true);
    try {
      const compressed = await compressImageFile(file);
      setMasked(false);
      onChange(compressed);
    } catch (err) {
      setLocalError((err as Error).message || 'Không thể xử lý ảnh.');
    } finally {
      setProcessing(false);
    }
  };

  const handleRotate = async () => {
    if (!imageDataUrl || processing) return;
    setProcessing(true);
    try {
      const rotated = await rotateImage90(imageDataUrl);
      onChange(rotated);
    } catch (err) {
      setLocalError((err as Error).message || 'Không thể xoay ảnh.');
    } finally {
      setProcessing(false);
    }
  };

  const handleMaskTop = async () => {
    if (!imageDataUrl || processing) return;
    setProcessing(true);
    try {
      const maskedUrl = await maskTop12Percent(imageDataUrl);
      setMasked(true);
      onChange(maskedUrl);
    } catch (err) {
      setLocalError((err as Error).message || 'Không thể che mép trên ảnh.');
    } finally {
      setProcessing(false);
    }
  };

  const handleClear = () => {
    setMasked(false);
    setLocalError(null);
    onChange(null);
  };

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col gap-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
          <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>
        </div>
        {imageDataUrl && (
          <button
            type="button"
            onClick={handleClear}
            disabled={disabled || processing}
            aria-label="Xóa ảnh"
            className="min-h-[44px] min-w-[44px] -mr-2 -mt-2 flex items-center justify-center text-slate-400 hover:text-rose-600 transition-colors"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        )}
      </div>

      <input
        ref={galleryInputRef}
        type="file"
        accept="image/*"
        onChange={handleFile}
        className="hidden"
        disabled={disabled}
      />
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleFile}
        className="hidden"
        disabled={disabled}
      />

      {!imageDataUrl ? (
        <div className="border border-dashed border-slate-300 rounded-xl bg-slate-50 p-4 flex flex-col items-center justify-center text-center gap-3 min-h-[168px]">
          <div className="text-xs text-slate-500 max-w-xs">
            {processing ? 'Đang nén ảnh rõ nét (1400px)...' : 'Chụp trực tiếp bằng camera hoặc chọn ảnh có sẵn trong máy'}
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2 w-full">
            <button
              type="button"
              onClick={() => cameraInputRef.current?.click()}
              disabled={disabled || processing}
              className="min-h-[44px] px-4 py-2 bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white text-xs font-semibold rounded-xl inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0"
            >
              <Camera className="w-4 h-4" />
              Chụp ảnh
            </button>
            <button
              type="button"
              onClick={() => galleryInputRef.current?.click()}
              disabled={disabled || processing}
              className="min-h-[44px] px-4 py-2 bg-white border border-slate-200 hover:bg-slate-100 disabled:opacity-50 text-slate-700 text-xs font-semibold rounded-xl inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0"
            >
              <ImagePlus className="w-4 h-4" />
              Chọn từ máy
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-2.5">
          <div className="relative rounded-xl overflow-hidden border border-slate-200 bg-slate-900/5 max-h-72 flex items-center justify-center">
            <img
              src={imageDataUrl}
              alt={title}
              className="max-h-72 w-auto object-contain"
              referrerPolicy="no-referrer"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleRotate}
              disabled={disabled || processing}
              className="min-h-[44px] px-3 py-2 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 text-slate-700 text-xs font-medium rounded-xl inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <RotateCw className="w-3.5 h-3.5" />
              Xoay 90°
            </button>

            {showMaskButton && (
              <button
                type="button"
                onClick={handleMaskTop}
                disabled={disabled || processing || masked}
                className={`min-h-[44px] px-3 py-2 text-xs font-medium rounded-xl inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                  masked
                    ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                    : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                }`}
              >
                <EyeOff className="w-3.5 h-3.5" />
                {masked ? 'Đã che 12% mép trên' : 'Che 12% mép trên ảnh'}
              </button>
            )}
          </div>
        </div>
      )}

      {localError && (
        <p className="text-xs text-rose-600 font-medium">{localError}</p>
      )}
    </div>
  );
};
