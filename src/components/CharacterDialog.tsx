'use client';

import { useState, useRef, useCallback, useEffect } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Slider } from '@/components/ui/slider';

const PREVIEW_SIZE = 200;
const AVATAR_SIZE = 128;
const TOKEN_COLORS = [
  '#ef4444', '#f97316', '#eab308', '#22c55e',
  '#3b82f6', '#8b5cf6', '#ec4899', '#06b6d4',
];

interface CharacterDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreate: (data: { name: string; avatar: string; color: string }) => void;
}

export function CharacterDialog({ open, onOpenChange, onCreate }: CharacterDialogProps) {
  const [name, setName] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  const [imgPos, setImgPos] = useState({ x: 0, y: 0 });
  const [imgScale, setImgScale] = useState(1);
  const [color, setColor] = useState(TOKEN_COLORS[0]);
  const [isDragging, setIsDragging] = useState(false);
  const [imgLoaded, setImgLoaded] = useState(false);

  const dragStartRef = useRef({ x: 0, y: 0, imgX: 0, imgY: 0 });
  const photoImgRef = useRef<HTMLImageElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // Reset state when dialog closes
  useEffect(() => {
    if (!open) {
      setName('');
      setPhoto(null);
      setImgPos({ x: 0, y: 0 });
      setImgScale(1);
      setColor(TOKEN_COLORS[0]);
      setIsDragging(false);
      setImgLoaded(false);
      photoImgRef.current = null;
    }
  }, [open]);

  // Load photo
  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;
      setPhoto(dataUrl);
      setImgPos({ x: 0, y: 0 });
      setImgScale(1);
      setImgLoaded(false);
      const img = new Image();
      img.onload = () => {
        photoImgRef.current = img;
        setImgLoaded(true);
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  };

  // Render preview canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !open) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const size = PREVIEW_SIZE;
    ctx.clearRect(0, 0, size, size);

    // Dark background
    ctx.fillStyle = '#1e1e2e';
    ctx.fillRect(0, 0, size, size);

    // Circle clip
    ctx.save();
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
    ctx.clip();

    if (photo && imgLoaded && photoImgRef.current) {
      const img = photoImgRef.current;
      const baseScale = Math.max(size / img.naturalWidth, size / img.naturalHeight);
      const scale = baseScale * imgScale;
      const dw = img.naturalWidth * scale;
      const dh = img.naturalHeight * scale;
      const dx = size / 2 - dw / 2 + imgPos.x;
      const dy = size / 2 - dh / 2 + imgPos.y;
      ctx.drawImage(img, dx, dy, dw, dh);
    }

    ctx.restore();

    // Border ring
    ctx.strokeStyle = color;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, size / 2 - 2, 0, Math.PI * 2);
    ctx.stroke();
  }, [open, photo, imgLoaded, imgPos, imgScale, color]);

  // Mouse handlers for dragging photo in preview
  const handleCanvasMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!photo) return;
    setIsDragging(true);
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      imgX: imgPos.x,
      imgY: imgPos.y,
    };
  };

  const handleCanvasMouseMove = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      if (!isDragging) return;
      const dx = e.clientX - dragStartRef.current.x;
      const dy = e.clientY - dragStartRef.current.y;
      setImgPos({
        x: dragStartRef.current.imgX + dx,
        y: dragStartRef.current.imgY + dy,
      });
    },
    [isDragging],
  );

  const handleCanvasMouseUp = useCallback(() => {
    setIsDragging(false);
  }, []);

  // Generate default avatar (initial letter + color)
  const generateDefaultAvatar = useCallback(
    (charName: string, charColor: string): string => {
      const canvas = document.createElement('canvas');
      canvas.width = AVATAR_SIZE;
      canvas.height = AVATAR_SIZE;
      const ctx = canvas.getContext('2d');
      if (!ctx) return '';

      // Circle background with color
      ctx.beginPath();
      ctx.arc(AVATAR_SIZE / 2, AVATAR_SIZE / 2, AVATAR_SIZE / 2, 0, Math.PI * 2);
      ctx.fillStyle = charColor;
      ctx.fill();

      // Letter
      ctx.fillStyle = '#ffffff';
      ctx.font = `bold ${AVATAR_SIZE * 0.5}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(charName[0] || '?', AVATAR_SIZE / 2, AVATAR_SIZE / 2);

      return canvas.toDataURL('image/png');
    },
    [],
  );

  // Generate avatar from photo
  const generatePhotoAvatar = useCallback((): string => {
    if (!photoImgRef.current || !photo) return '';

    const canvas = document.createElement('canvas');
    canvas.width = AVATAR_SIZE;
    canvas.height = AVATAR_SIZE;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';

    const ratio = AVATAR_SIZE / PREVIEW_SIZE;

    // Circle clip
    ctx.beginPath();
    ctx.arc(AVATAR_SIZE / 2, AVATAR_SIZE / 2, AVATAR_SIZE / 2, 0, Math.PI * 2);
    ctx.clip();

    // Background
    ctx.fillStyle = '#1e1e2e';
    ctx.fillRect(0, 0, AVATAR_SIZE, AVATAR_SIZE);

    const img = photoImgRef.current;
    const baseScale = Math.max(
      PREVIEW_SIZE / img.naturalWidth,
      PREVIEW_SIZE / img.naturalHeight,
    );
    const scale = baseScale * imgScale;
    const dw = img.naturalWidth * scale * ratio;
    const dh = img.naturalHeight * scale * ratio;
    const dx =
      (PREVIEW_SIZE / 2 - (img.naturalWidth * scale) / 2 + imgPos.x) * ratio;
    const dy =
      (PREVIEW_SIZE / 2 - (img.naturalHeight * scale) / 2 + imgPos.y) * ratio;
    ctx.drawImage(img, dx, dy, dw, dh);

    return canvas.toDataURL('image/png');
  }, [photo, imgPos, imgScale]);

  // Handle create
  const handleCreate = () => {
    if (!name.trim()) return;
    const avatar = photo ? generatePhotoAvatar() : generateDefaultAvatar(name.trim(), color);
    onCreate({ name: name.trim(), avatar, color });
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>创建角色</DialogTitle>
          <p className="text-sm text-muted-foreground">设置角色名称、照片和标记颜色</p>
        </DialogHeader>
        <div className="space-y-4">
          {/* Name */}
          <div className="space-y-2">
            <Label>角色名称</Label>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="输入角色名称..."
            />
          </div>

          {/* Photo Upload */}
          <div className="space-y-2">
            <Label>角色照片（可选）</Label>
            <Input type="file" accept="image/*" onChange={handlePhotoUpload} />
          </div>

          {/* Photo Preview */}
          {photo && (
            <div className="flex flex-col items-center gap-3">
              <canvas
                ref={canvasRef}
                width={PREVIEW_SIZE}
                height={PREVIEW_SIZE}
                className="cursor-move"
                style={{ borderRadius: '50%' }}
                onMouseDown={handleCanvasMouseDown}
                onMouseMove={handleCanvasMouseMove}
                onMouseUp={handleCanvasMouseUp}
                onMouseLeave={handleCanvasMouseUp}
              />
              <div className="w-full space-y-1">
                <Label className="text-xs text-muted-foreground">缩放</Label>
                <Slider
                  value={[imgScale]}
                  onValueChange={([v]: number[]) => setImgScale(v)}
                  min={1}
                  max={3}
                  step={0.05}
                />
              </div>
              <p className="text-xs text-muted-foreground">
                拖拽图片调整位置，滑块调整缩放
              </p>
            </div>
          )}

          {/* Color Picker */}
          <div className="space-y-2">
            <Label>标记颜色</Label>
            <div className="flex gap-2 flex-wrap">
              {TOKEN_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  className={`w-8 h-8 rounded-full border-2 transition-all ${
                    color === c
                      ? 'border-white scale-110'
                      : 'border-transparent hover:border-muted-foreground/50'
                  }`}
                  style={{ backgroundColor: c }}
                  onClick={() => setColor(c)}
                />
              ))}
            </div>
          </div>

          {/* Create Button */}
          <Button
            className="w-full bg-amber-600 hover:bg-amber-700 text-white"
            onClick={handleCreate}
            disabled={!name.trim()}
          >
            创建角色
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
