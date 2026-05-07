'use client';

import { useState, useRef, useCallback, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { Popover, PopoverTrigger, PopoverContent } from '@/components/ui/popover';
import { ScrollArea } from '@/components/ui/scroll-area';
import { CharacterDialog } from '@/components/CharacterDialog';
import { Dice5, ChevronDown, Grid3X3, ImagePlus, Map, Minus, Plus, Sword, Trash2, Upload, UserPlus, Users } from 'lucide-react';
import { DiceDialog } from '@/components/DiceDialog';
import type { CharacterDef, MapToken } from '@/types';
import {
  loadState,
  saveCharacterDefs,
  saveMapEntries,
  saveActiveMapId,
  saveMapImage,
  deleteMapImage,
} from '@/lib/storage';

// Helper type for map entry metadata stored in state (image stored separately)
interface MapMeta {
  id: string;
  name: string;
  gridCols: number;
  gridVisible: boolean;
  tokens: MapToken[];
}

export default function Home() {
  // ===== STATE =====
  const [hydrated, setHydrated] = useState(false);
  const [mapMetas, setMapMetas] = useState<MapMeta[]>([]);
  const [activeMapId, setActiveMapId] = useState<string | null>(null);
  const [mapImages, setMapImages] = useState<Record<string, string>>({});
  const [mapDisplaySize, setMapDisplaySize] = useState({ width: 0, height: 0 });

  // Character roster (persists in sidebar)
  const [characterDefs, setCharacterDefs] = useState<CharacterDef[]>([]);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [diceDialogOpen, setDiceDialogOpen] = useState(false);

  // Drag state for moving tokens already on map
  const [activeDragTokenId, setActiveDragTokenId] = useState<string | null>(null);
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });

  // Drag state for dragging a character from sidebar onto map
  const [sidebarDragCharId, setSidebarDragCharId] = useState<string | null>(null);
  const [sidebarDragPos, setSidebarDragPos] = useState({ x: 0, y: 0 });

  const [hoverCell, setHoverCell] = useState<{ col: number; row: number } | null>(null);
  const [selectedTokenId, setSelectedTokenId] = useState<string | null>(null);
  const [dragTokenOverSidebar, setDragTokenOverSidebar] = useState(false);

  // Map zoom & pan state
  const [mapZoom, setMapZoom] = useState(1);
  const [panOffset, setPanOffset] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);

  // ===== REFS =====
  const sidebarRef = useRef<HTMLElement>(null);
  const gridCanvasRef = useRef<HTMLCanvasElement>(null);
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapWrapperRef = useRef<HTMLDivElement>(null);
  const mapImgObjRef = useRef<HTMLImageElement | null>(null);
  const mapFileInputRef = useRef<HTMLInputElement>(null);

  const tokenDragRef = useRef<{
    tokenId: string;
    startMouseX: number;
    startMouseY: number;
  } | null>(null);

  const sidebarDragRef = useRef<{
    characterId: string;
    startX: number;
    startY: number;
    isDragging: boolean;
  } | null>(null);

  const gridSizeRef = useRef(0);
  const gridColsRef = useRef(30);
  const gridRowsRef = useRef(0);
  const mapDisplaySizeRef = useRef({ width: 0, height: 0 });
  const mapZoomRef = useRef(1);
  const panOffsetRef = useRef({ x: 0, y: 0 });
  const panStartRef = useRef<{ startX: number; startY: number; startPanX: number; startPanY: number } | null>(null);

  // Keep refs in sync
  useEffect(() => { mapZoomRef.current = mapZoom; }, [mapZoom]);
  useEffect(() => { panOffsetRef.current = panOffset; }, [panOffset]);

  // ===== DERIVED: current active map =====
  const activeMeta = mapMetas.find((m) => m.id === activeMapId) ?? null;
  const activeMapImage = activeMapId ? mapImages[activeMapId] ?? null : null;

  // Non-passive wheel listener for zoom (Ctrl/Cmd + scroll) — zoom toward cursor
  useEffect(() => {
    const container = mapContainerRef.current;
    if (!container || !activeMapImage) return;
    const handler = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const oldZoom = mapZoomRef.current;
      const delta = e.deltaY > 0 ? -0.1 : 0.1;
      const newZoom = Math.min(4, Math.max(0.25, Math.round((oldZoom + delta) * 10) / 10));
      if (newZoom === oldZoom) return;

      // Zoom toward mouse cursor position
      const rect = container.getBoundingClientRect();
      const mouseX = e.clientX - rect.left;
      const mouseY = e.clientY - rect.top;
      const pan = panOffsetRef.current;

      // Map coordinate under cursor
      const mapX = (mouseX - pan.x) / oldZoom;
      const mapY = (mouseY - pan.y) / oldZoom;

      // New pan so cursor stays at same map point
      setPanOffset({ x: mouseX - mapX * newZoom, y: mouseY - mapY * newZoom });
      setMapZoom(newZoom);
    };
    container.addEventListener('wheel', handler, { passive: false });
    return () => container.removeEventListener('wheel', handler);
  }, [activeMapImage]);

  const gridCols = activeMeta?.gridCols ?? 30;
  const gridVisible = activeMeta?.gridVisible ?? true;
  const mapTokens = activeMeta?.tokens ?? [];

  // ===== COMPUTED =====
  const gridSize = mapDisplaySize.width > 0 ? mapDisplaySize.width / gridCols : 0;
  const gridRows = gridSize > 0 ? Math.ceil(mapDisplaySize.height / gridSize) : 0;

  // Keep refs in sync
  useEffect(() => { gridSizeRef.current = gridSize; }, [gridSize]);
  useEffect(() => { gridColsRef.current = gridCols; }, [gridCols]);
  useEffect(() => { gridRowsRef.current = gridRows; }, [gridRows]);
  useEffect(() => { mapDisplaySizeRef.current = mapDisplaySize; }, [mapDisplaySize]);

  // Center map when display size changes (new map loaded / container resized)
  useEffect(() => {
    if (mapDisplaySize.width === 0 || !mapContainerRef.current) return;
    const container = mapContainerRef.current;
    const zoom = mapZoomRef.current;
    setPanOffset({
      x: (container.clientWidth - mapDisplaySize.width * zoom) / 2,
      y: (container.clientHeight - mapDisplaySize.height * zoom) / 2,
    });
  }, [mapDisplaySize]);

  // Zoom toward viewport center (for toolbar buttons)
  const zoomTo = useCallback((newZoom: number) => {
    const container = mapContainerRef.current;
    if (!container) return;
    const oldZoom = mapZoomRef.current;
    const cw = container.clientWidth;
    const ch = container.clientHeight;
    const pan = panOffsetRef.current;

    const mapCenterX = (cw / 2 - pan.x) / oldZoom;
    const mapCenterY = (ch / 2 - pan.y) / oldZoom;

    setPanOffset({ x: cw / 2 - mapCenterX * newZoom, y: ch / 2 - mapCenterY * newZoom });
    setMapZoom(newZoom);
  }, []);

  // Reset zoom and recenter
  const resetZoom = useCallback(() => {
    const container = mapContainerRef.current;
    if (!container || mapDisplaySize.width === 0) return;
    setPanOffset({
      x: (container.clientWidth - mapDisplaySize.width) / 2,
      y: (container.clientHeight - mapDisplaySize.height) / 2,
    });
    setMapZoom(1);
  }, [mapDisplaySize]);

  // ===== HELPERS: update active map meta =====
  const updateActiveMeta = useCallback(
    (updater: (prev: MapMeta) => MapMeta) => {
      setMapMetas((prev) =>
        prev.map((m) => (m.id === activeMapId ? updater(m) : m)),
      );
    },
    [activeMapId],
  );

  const setGridCols = useCallback(
    (cols: number) => {
      updateActiveMeta((m) => ({ ...m, gridCols: cols }));
    },
    [updateActiveMeta],
  );

  const setGridVisible = useCallback(
    (visible: boolean) => {
      updateActiveMeta((m) => ({ ...m, gridVisible: visible }));
    },
    [updateActiveMeta],
  );

  const setMapTokens = useCallback(
    (updater: (prev: MapToken[]) => MapToken[]) => {
      updateActiveMeta((m) => ({ ...m, tokens: updater(m.tokens) }));
    },
    [updateActiveMeta],
  );

  // ===== LOAD FROM INDEXEDDB ON MOUNT =====
  useEffect(() => {
    let cancelled = false;
    loadState().then((state) => {
      if (cancelled) return;
      if (state.characterDefs) setCharacterDefs(state.characterDefs);
      if (state.mapEntries) setMapMetas(state.mapEntries);
      if (state.activeMapId) setActiveMapId(state.activeMapId);
      if (state.mapImages) setMapImages(state.mapImages);
      setHydrated(true);
    }).catch((err) => {
      console.error('Failed to load state from IndexedDB:', err);
      setHydrated(true);
    });
    return () => { cancelled = true; };
  }, []);

  // Reconstruct Image object when active map changes
  useEffect(() => {
    if (!activeMapImage) {
      mapImgObjRef.current = null;
      setMapDisplaySize({ width: 0, height: 0 });
      return;
    }
    const img = new Image();
    img.onload = () => { mapImgObjRef.current = img; };
    img.src = activeMapImage;
  }, [activeMapImage]);

  // ===== PERSIST TO INDEXEDDB ON STATE CHANGES =====
  useEffect(() => {
    if (!hydrated) return;
    saveCharacterDefs(characterDefs).catch(console.error);
  }, [hydrated, characterDefs]);

  useEffect(() => {
    if (!hydrated) return;
    saveMapEntries(mapMetas).catch(console.error);
  }, [hydrated, mapMetas]);

  useEffect(() => {
    if (!hydrated) return;
    saveActiveMapId(activeMapId).catch(console.error);
  }, [hydrated, activeMapId]);

  // Map images are saved at import time, no need to auto-persist on every render

  // Helper: find CharacterDef by id
  const getCharDef = useCallback(
    (id: string) => characterDefs.find((c) => c.id === id),
    [characterDefs],
  );

  // ===== MAP IMPORT (adds new map entry) =====
  const handleMapImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = reader.result as string;
      const mapId = `map-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const mapName = file.name.replace(/\.[^.]+$/, '') || '未命名地图';
      const newMeta: MapMeta = {
        id: mapId,
        name: mapName,
        gridCols: 30,
        gridVisible: true,
        tokens: [],
      };
      setMapMetas((prev) => [...prev, newMeta]);
      setMapImages((prev) => ({ ...prev, [mapId]: dataUrl }));
      setActiveMapId(mapId);
      // Persist the image immediately (large blob)
      await saveMapImage(mapId, dataUrl).catch(console.error);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  // ===== DELETE MAP =====
  const handleDeleteMap = useCallback(
    async (mapId: string) => {
      setMapMetas((prev) => {
        const next = prev.filter((m) => m.id !== mapId);
        // If deleting active map, switch to the last remaining or null
        if (mapId === activeMapId) {
          setActiveMapId(next.length > 0 ? next[next.length - 1].id : null);
        }
        return next;
      });
      setMapImages((prev) => {
        const next = { ...prev };
        delete next[mapId];
        return next;
      });
      await deleteMapImage(mapId).catch(console.error);
    },
    [activeMapId],
  );

  // ===== SWITCH MAP =====
  const handleSwitchMap = useCallback(
    (mapId: string) => {
      setActiveMapId(mapId);
      setSelectedTokenId(null);
      setActiveDragTokenId(null);
      setHoverCell(null);
      setMapZoom(1);
      setPanOffset({ x: 0, y: 0 });
    },
    [],
  );

  // ===== MAP DISPLAY SIZE =====
  useEffect(() => {
    if (!activeMapImage) return;
    const container = mapContainerRef.current;
    if (!container) return;
    const updateSize = () => {
      const img = mapImgObjRef.current;
      if (!img || !img.naturalWidth) return;
      const padding = 48;
      const cw = container.clientWidth - padding;
      const ch = container.clientHeight - padding;
      if (cw <= 0 || ch <= 0) return;
      const scale = Math.min(cw / img.naturalWidth, ch / img.naturalHeight);
      setMapDisplaySize({
        width: Math.round(img.naturalWidth * scale),
        height: Math.round(img.naturalHeight * scale),
      });
    };
    const timer = setTimeout(updateSize, 80);
    const observer = new ResizeObserver(updateSize);
    observer.observe(container);
    return () => { clearTimeout(timer); observer.disconnect(); };
  }, [activeMapImage]);

  // ===== GRID DRAWING =====
  useEffect(() => {
    const canvas = gridCanvasRef.current;
    if (!canvas || mapDisplaySize.width === 0 || mapDisplaySize.height === 0 || gridSize === 0) return;
    canvas.width = mapDisplaySize.width;
    canvas.height = mapDisplaySize.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!gridVisible) return;

    const cols = Math.ceil(canvas.width / gridSize);
    const rows = Math.ceil(canvas.height / gridSize);
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= cols; i++) {
      const x = Math.round(i * gridSize) + 0.5;
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, canvas.height); ctx.stroke();
    }
    for (let i = 0; i <= rows; i++) {
      const y = Math.round(i * gridSize) + 0.5;
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(canvas.width, y); ctx.stroke();
    }

    // Hover cell highlight
    if (hoverCell) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.07)';
      ctx.fillRect(hoverCell.col * gridSize, hoverCell.row * gridSize, gridSize, gridSize);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(hoverCell.col * gridSize + 0.5, hoverCell.row * gridSize + 0.5, gridSize - 1, gridSize - 1);
    }
  }, [mapDisplaySize, gridSize, gridVisible, hoverCell]);

  // ===== CHARACTER CREATION =====
  const handleCreateCharacter = (data: { name: string; avatar: string; color: string }) => {
    const id = `char-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setCharacterDefs((prev) => [...prev, { id, name: data.name, avatar: data.avatar, color: data.color }]);
  };

  const removeCharacterDef = (charId: string) => {
    setCharacterDefs((prev) => prev.filter((c) => c.id !== charId));
    // Remove tokens from ALL maps
    setMapMetas((prev) =>
      prev.map((m) => ({
        ...m,
        tokens: m.tokens.filter((t) => t.characterId !== charId),
      })),
    );
  };

  const placeToken = (characterId: string, col: number, row: number) => {
    const tokenId = `token-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setMapTokens((prev) => [...prev, { id: tokenId, characterId, col, row }]);
  };

  const removeToken = (tokenId: string) => {
    setMapTokens((prev) => prev.filter((t) => t.id !== tokenId));
    if (selectedTokenId === tokenId) setSelectedTokenId(null);
  };

  // ===== MIDDLE-MOUSE PAN =====
  const handleContainerMouseDown = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button === 1) {
      e.preventDefault();
      panStartRef.current = {
        startX: e.clientX,
        startY: e.clientY,
        startPanX: panOffsetRef.current.x,
        startPanY: panOffsetRef.current.y,
      };
      setIsPanning(true);
    }
  }, []);

  // ===== TOKEN DRAG ON MAP =====
  const handleTokenMouseDown = useCallback(
    (e: React.MouseEvent, tokenId: string) => {
      e.preventDefault();
      e.stopPropagation();
      tokenDragRef.current = { tokenId, startMouseX: e.clientX, startMouseY: e.clientY };
      setActiveDragTokenId(tokenId);
      setDragOffset({ x: 0, y: 0 });
    },
    [],
  );

  // ===== SIDEBAR DRAG → MAP =====
  const handleSidebarCharMouseDown = useCallback(
    (e: React.MouseEvent, charId: string) => {
      e.preventDefault();
      sidebarDragRef.current = { characterId: charId, startX: e.clientX, startY: e.clientY, isDragging: false };
    },
    [],
  );

  // Global mouse move/up
  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      // Middle-mouse panning
      if (panStartRef.current) {
        const dx = e.clientX - panStartRef.current.startX;
        const dy = e.clientY - panStartRef.current.startY;
        setPanOffset({
          x: panStartRef.current.startPanX + dx,
          y: panStartRef.current.startPanY + dy,
        });
        return;
      }
      if (tokenDragRef.current) {
        const zoom = mapZoomRef.current;
        setDragOffset({
          x: (e.clientX - tokenDragRef.current.startMouseX) / zoom,
          y: (e.clientY - tokenDragRef.current.startMouseY) / zoom,
        });
        const sidebar = sidebarRef.current;
        if (sidebar) {
          const rect = sidebar.getBoundingClientRect();
          const over = e.clientX >= rect.left && e.clientX <= rect.right && e.clientY >= rect.top && e.clientY <= rect.bottom;
          setDragTokenOverSidebar(over);
        }
        return;
      }
      if (sidebarDragRef.current) {
        const dx = e.clientX - sidebarDragRef.current.startX;
        const dy = e.clientY - sidebarDragRef.current.startY;
        if (!sidebarDragRef.current.isDragging && (Math.abs(dx) > 4 || Math.abs(dy) > 4)) {
          sidebarDragRef.current.isDragging = true;
          setSidebarDragCharId(sidebarDragRef.current.characterId);
        }
        if (sidebarDragRef.current.isDragging) {
          setSidebarDragPos({ x: e.clientX, y: e.clientY });
        }
      }
    };

    const handleMouseUp = (e: MouseEvent) => {
      // End middle-mouse pan
      if (panStartRef.current) {
        panStartRef.current = null;
        setIsPanning(false);
        return;
      }

      if (tokenDragRef.current) {
        const tokenId = tokenDragRef.current.tokenId;
        const sidebar = sidebarRef.current;
        if (sidebar) {
          const rect = sidebar.getBoundingClientRect();
          const overSidebar = e.clientX >= rect.left && e.clientX <= rect.right && e.clientY >= rect.top && e.clientY <= rect.bottom;
          if (overSidebar) {
            removeToken(tokenId);
            tokenDragRef.current = null;
            setActiveDragTokenId(null);
            setDragOffset({ x: 0, y: 0 });
            setDragTokenOverSidebar(false);
            return;
          }
        }
        const wrapper = mapWrapperRef.current;
        if (wrapper) {
          const rect = wrapper.getBoundingClientRect();
          const zoom = mapZoomRef.current;
          const mouseX = (e.clientX - rect.left) / zoom;
          const mouseY = (e.clientY - rect.top) / zoom;
          const gs = gridSizeRef.current;
          const ds = mapDisplaySizeRef.current;
          if (gs > 0 && mouseX >= 0 && mouseY >= 0 && mouseX <= ds.width && mouseY <= ds.height) {
            const maxCol = gridColsRef.current - 1;
            const maxRow = gridRowsRef.current - 1;
            const col = Math.max(0, Math.min(maxCol, Math.floor(mouseX / gs)));
            const row = Math.max(0, Math.min(maxRow, Math.floor(mouseY / gs)));
            setMapTokens((prev) => prev.map((t) => (t.id === tokenId ? { ...t, col, row } : t)));
          }
        }
        tokenDragRef.current = null;
        setActiveDragTokenId(null);
        setDragOffset({ x: 0, y: 0 });
        setDragTokenOverSidebar(false);
        return;
      }

      if (sidebarDragRef.current && sidebarDragRef.current.isDragging) {
        const charId = sidebarDragRef.current.characterId;
        const wrapper = mapWrapperRef.current;
        if (wrapper) {
          const rect = wrapper.getBoundingClientRect();
          const zoom = mapZoomRef.current;
          const mouseX = (e.clientX - rect.left) / zoom;
          const mouseY = (e.clientY - rect.top) / zoom;
          const gs = gridSizeRef.current;
          const ds = mapDisplaySizeRef.current;
          if (gs > 0 && mouseX >= 0 && mouseY >= 0 && mouseX <= ds.width && mouseY <= ds.height) {
            const maxCol = gridColsRef.current - 1;
            const maxRow = gridRowsRef.current - 1;
            const col = Math.max(0, Math.min(maxCol, Math.floor(mouseX / gs)));
            const row = Math.max(0, Math.min(maxRow, Math.floor(mouseY / gs)));
            placeToken(charId, col, row);
          }
        }
      }
      sidebarDragRef.current = null;
      setSidebarDragCharId(null);
    };

    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);
    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeMapId]);

  // ===== MAP MOUSE MOVE (hover cell) =====
  const handleMapMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!mapWrapperRef.current || gridSize === 0 || activeDragTokenId || sidebarDragCharId) return;
    const rect = mapWrapperRef.current.getBoundingClientRect();
    const x = (e.clientX - rect.left) / mapZoom;
    const y = (e.clientY - rect.top) / mapZoom;
    const col = Math.floor(x / gridSize);
    const row = Math.floor(y / gridSize);
    if (col >= 0 && col < gridCols && row >= 0 && row < gridRows) {
      setHoverCell({ col, row });
    } else {
      setHoverCell(null);
    }
  };

  const isCharOnMap = (charId: string) => mapTokens.some((t) => t.characterId === charId);

  // ===== RENDER =====
  const sidebarDragChar = sidebarDragCharId ? getCharDef(sidebarDragCharId) : null;

  return (
    <div className="flex h-screen bg-slate-950 text-slate-100 overflow-hidden select-none">
      {/* ===== LEFT SIDEBAR ===== */}
      <aside ref={sidebarRef} className={`w-72 flex flex-col border-r bg-slate-900/95 shrink-0 z-30 transition-colors duration-200 shadow-2xl shadow-black/20 ${dragTokenOverSidebar ? 'border-red-500/60 bg-red-950/20' : 'border-slate-800/70'}`}>
        {/* Header */}
        <div className="p-4 border-b border-slate-800/70 bg-slate-950/30">
          <div className="flex items-center gap-3">
            <div className="flex size-10 items-center justify-center rounded-lg border border-amber-500/30 bg-amber-500/10 text-amber-300">
              <Sword size={20} />
            </div>
            <div className="min-w-0">
              <h1 className="text-base font-bold text-slate-100 tracking-wide">
                TRPG 跑团桌面
              </h1>
              <p className="text-xs text-slate-500">
                创建角色，拖入地图，开始冒险
              </p>
            </div>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2">
            <div className="rounded-lg border border-slate-800 bg-slate-950/50 px-3 py-2">
              <div className="text-[11px] text-slate-500">地图</div>
              <div className="mt-1 text-lg font-semibold text-slate-100 tabular-nums">{mapMetas.length}</div>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-950/50 px-3 py-2">
              <div className="text-[11px] text-slate-500">角色</div>
              <div className="mt-1 text-lg font-semibold text-slate-100 tabular-nums">{characterDefs.length}</div>
            </div>
          </div>
        </div>

        {/* Drop-to-remove indicator */}
        {dragTokenOverSidebar && (
          <div className="px-3 py-2">
            <div className="flex items-center justify-center gap-2 rounded-lg border-2 border-dashed border-red-500/50 bg-red-950/30 py-3 text-red-400 animate-pulse">
              <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M3 6h18" /><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" /><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
              </svg>
              <span className="text-sm font-medium">松开移除棋子</span>
            </div>
          </div>
        )}

        {/* Character Roster */}
        <div className="flex-1 overflow-auto p-3">
          <div className="flex items-center justify-between mb-1">
            <span className="flex items-center gap-1.5 text-xs font-medium text-slate-400 uppercase tracking-wider">
              <Users size={14} />
              角色列表
            </span>
            <span className="text-xs text-slate-600">
              {characterDefs.length} 个角色
            </span>
          </div>
          <div className="mt-3 flex flex-col gap-2">
          {characterDefs.map((char) => {
            const onMap = isCharOnMap(char.id);
            return (
              <div
                key={char.id}
                className="flex items-center gap-3 p-2.5 rounded-lg transition-colors group bg-slate-800/45 hover:bg-slate-800/75 cursor-grab active:cursor-grabbing border border-slate-800/70"
                onMouseDown={(e) => handleSidebarCharMouseDown(e, char.id)}
              >
                {/* Avatar */}
                <div
                  className="size-10 rounded-full overflow-hidden border-2 shrink-0 shadow-sm shadow-black/40"
                  style={{ borderColor: char.color }}
                >
                  {char.avatar ? (
                    <img src={char.avatar} alt={char.name} className="size-full object-cover" draggable={false} />
                  ) : (
                    <div className="size-full flex items-center justify-center bg-slate-700 text-sm font-bold">
                      {char.name[0]}
                    </div>
                  )}
                </div>
                {/* Info */}
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium truncate">{char.name}</p>
                  <p className="text-xs text-slate-500">
                    {onMap ? '已放置' : '拖入地图'}
                  </p>
                </div>
                {/* Delete from roster */}
                <button
                  onClick={(e) => { e.stopPropagation(); removeCharacterDef(char.id); }}
                  className="text-slate-600 hover:text-red-400 opacity-0 group-hover:opacity-100 transition-opacity p-1"
                  title="删除角色"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            );
          })}
          {characterDefs.length === 0 && (
            <div className="rounded-lg border border-dashed border-slate-800 bg-slate-950/35 px-4 py-8 text-center">
              <div className="mx-auto mb-3 flex size-10 items-center justify-center rounded-lg bg-slate-800 text-slate-500">
                <Users size={18} />
              </div>
              <p className="text-sm text-slate-400 mb-1">还没有角色</p>
              <p className="text-xs text-slate-600">
                创建角色后拖入地图即可放置棋子
              </p>
            </div>
          )}
          </div>
        </div>

        {/* Bottom actions */}
        <div className="flex flex-col gap-2 p-3 border-t border-slate-800/70 bg-slate-950/25">
          <Button
            className="w-full bg-indigo-600 text-white font-medium shadow-lg shadow-indigo-950/30 hover:bg-indigo-500"
            onClick={() => setDiceDialogOpen(true)}
          >
            <Dice5 data-icon="inline-start" />
            投骰子
          </Button>
          <Button
            className="w-full bg-amber-600 hover:bg-amber-500 text-white font-medium shadow-lg shadow-amber-950/30"
            onClick={() => setDialogOpen(true)}
          >
            <UserPlus data-icon="inline-start" />
            创建角色
          </Button>
        </div>
      </aside>

      {/* ===== MAIN AREA ===== */}
      <main className="flex-1 flex flex-col min-w-0">
        {/* Toolbar */}
        <div className="min-h-12 border-b border-slate-800/70 flex flex-wrap items-center px-4 py-2 gap-3 shrink-0 bg-slate-900/45">
          {/* Map selector popover */}
          {mapMetas.length > 0 && (
            <Popover>
              <PopoverTrigger asChild>
                <Button variant="outline" size="sm" className="border-slate-700 text-slate-300 hover:text-white hover:bg-slate-800 h-8 gap-1.5">
                  <Map data-icon="inline-start" />
                  <span className="max-w-[120px] truncate">{activeMeta?.name ?? '选择地图'}</span>
                  <ChevronDown data-icon="inline-end" />
                </Button>
              </PopoverTrigger>
              <PopoverContent align="start" className="border-slate-700 bg-slate-900 p-2 w-72 shadow-xl shadow-black/50">
                <ScrollArea className="max-h-72">
                  <div className="flex flex-col gap-1">
                    {mapMetas.map((m) => {
                      const thumb = mapImages[m.id];
                      const isActive = m.id === activeMapId;
                      return (
                        <div
                          key={m.id}
                          className={`group/map flex items-center gap-3 p-2 rounded-lg cursor-pointer transition-colors ${isActive ? 'bg-amber-600/20 border border-amber-500/30' : 'hover:bg-slate-800 border border-transparent'}`}
                          onClick={() => { handleSwitchMap(m.id); }}
                        >
                          {/* Thumbnail */}
                          <div className="h-10 w-14 rounded overflow-hidden bg-slate-800 shrink-0 border border-slate-700/50">
                            {thumb ? (
                              <img src={thumb} alt={m.name} className="size-full object-cover" draggable={false} />
                            ) : (
                              <div className="size-full flex items-center justify-center">
                                <Map size={16} className="text-slate-600" />
                              </div>
                            )}
                          </div>
                          {/* Name & info */}
                          <div className="flex-1 min-w-0">
                            <p className={`text-sm font-medium truncate ${isActive ? 'text-amber-300' : 'text-slate-200'}`}>{m.name}</p>
                            <p className="text-xs text-slate-500">{m.gridCols}列 &middot; {m.tokens.length}棋子</p>
                          </div>
                          {/* Active indicator */}
                          {isActive && (
                            <div className="size-2 rounded-full bg-amber-400 shrink-0" />
                          )}
                          {/* Delete button */}
                          {!isActive && (
                            <button
                              onClick={(e) => { e.stopPropagation(); handleDeleteMap(m.id); }}
                              className="text-slate-600 hover:text-red-400 opacity-0 group-hover/map:opacity-100 transition-opacity p-1 shrink-0"
                              title="删除地图"
                            >
                              <Trash2 size={14} />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </ScrollArea>
              </PopoverContent>
            </Popover>
          )}

          {/* Import map button */}
          <Button variant="outline" size="sm" className="border-slate-700 text-slate-300 hover:text-white hover:bg-slate-800" onClick={() => mapFileInputRef.current?.click()}>
            <Upload data-icon="inline-start" />
            导入地图
          </Button>
          <input ref={mapFileInputRef} type="file" accept="image/*" className="hidden" onChange={handleMapImport} />

          {/* Delete current map */}
          {activeMeta && (
            <Button
              variant="outline"
              size="sm"
              className="border-slate-700 text-slate-400 hover:text-red-400 hover:border-red-800 hover:bg-red-950/30"
              onClick={() => handleDeleteMap(activeMeta.id)}
              title="删除当前地图"
            >
              <Trash2 data-icon="inline-start" />
            </Button>
          )}

          {activeMapImage && (
            <>
              <Separator orientation="vertical" className="h-6 bg-slate-700" />
              <div className="flex items-center gap-2">
                <Grid3X3 size={14} className="text-slate-400" />
                <Label className="text-xs text-slate-400 whitespace-nowrap">列数</Label>
                <Slider value={[gridCols]} onValueChange={([v]: number[]) => setGridCols(v)} min={8} max={60} step={1} className="w-28" />
                <span className="text-xs text-slate-400 w-8 text-center tabular-nums">{gridCols}</span>
              </div>
              <div className="flex items-center gap-2">
                <Label className="text-xs text-slate-400">显示网格</Label>
                <Switch checked={gridVisible} onCheckedChange={setGridVisible} />
              </div>
              <Separator orientation="vertical" className="h-6 bg-slate-700" />
              {/* Zoom controls */}
              <div className="flex items-center gap-1.5">
                <Button
                  variant="outline"
                  size="sm"
                  className="size-7 p-0 border-slate-700 text-slate-400 hover:text-white hover:bg-slate-800"
                  onClick={() => {
                    const newZ = Math.max(0.25, Math.round((mapZoom - 0.25) * 100) / 100);
                    zoomTo(newZ);
                  }}
                  title="缩小 (Ctrl+滚轮)"
                >
                  <Minus data-icon="inline-start" />
                </Button>
                <button
                  className="text-xs text-slate-400 hover:text-white tabular-nums min-w-[3rem] text-center px-1 cursor-pointer"
                  onClick={resetZoom}
                  title="重置缩放并居中"
                >
                  {Math.round(mapZoom * 100)}%
                </button>
                <Button
                  variant="outline"
                  size="sm"
                  className="size-7 p-0 border-slate-700 text-slate-400 hover:text-white hover:bg-slate-800"
                  onClick={() => {
                    const newZ = Math.min(4, Math.round((mapZoom + 0.25) * 100) / 100);
                    zoomTo(newZ);
                  }}
                  title="放大 (Ctrl+滚轮)"
                >
                  <Plus data-icon="inline-start" />
                </Button>
              </div>
              <div className="text-xs text-slate-500 ml-auto whitespace-nowrap">
                格子: {Math.round(gridSize)}px | {gridCols}x{gridRows}
              </div>
            </>
          )}
        </div>

        {/* Map Area */}
        <div
          ref={mapContainerRef}
          className="flex-1 overflow-hidden bg-slate-950 relative"
          style={{ cursor: isPanning ? 'grabbing' : activeMapImage ? 'grab' : 'default' }}
          onMouseDown={handleContainerMouseDown}
          onAuxClick={(e) => { if (e.button === 1) e.preventDefault(); }}
        >
          {activeMapImage && mapDisplaySize.width > 0 ? (
            <div
              ref={mapWrapperRef}
              className="absolute rounded-sm shadow-2xl shadow-black/50"
              style={{
                width: mapDisplaySize.width,
                height: mapDisplaySize.height,
                transform: `translate(${panOffset.x}px, ${panOffset.y}px) scale(${mapZoom})`,
                transformOrigin: '0 0',
                overflow: activeDragTokenId ? 'visible' : 'hidden',
              }}
              onMouseMove={handleMapMouseMove}
              onMouseLeave={() => setHoverCell(null)}
            >
              {/* Map Image */}
              <img src={activeMapImage} alt="Map" className="absolute inset-0 w-full h-full" draggable={false} />

              {/* Grid Canvas Overlay */}
              <canvas ref={gridCanvasRef} className="absolute inset-0 pointer-events-none" />

              {/* Map Tokens */}
              {mapTokens.map((token) => {
                const charDef = getCharDef(token.characterId);
                if (!charDef) return null;
                const isDragging = activeDragTokenId === token.id;
                const isSelected = selectedTokenId === token.id;
                const baseX = token.col * gridSize;
                const baseY = token.row * gridSize;
                const x = isDragging ? baseX + dragOffset.x : baseX;
                const y = isDragging ? baseY + dragOffset.y : baseY;
                const tokenSize = Math.max(20, gridSize * 0.82);
                const offset = (gridSize - tokenSize) / 2;

                return (
                  <div
                    key={token.id}
                    className="absolute group/token"
                    style={{
                      left: x + offset,
                      top: y + offset,
                      width: tokenSize,
                      height: tokenSize,
                      zIndex: isDragging ? 50 : isSelected ? 20 : 10,
                      transition: isDragging
                        ? 'none'
                        : 'left 0.2s cubic-bezier(0.22,1,0.36,1), top 0.2s cubic-bezier(0.22,1,0.36,1)',
                      cursor: isDragging ? 'grabbing' : 'grab',
                    }}
                    onMouseDown={(e) => handleTokenMouseDown(e, token.id)}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (!isDragging) setSelectedTokenId(selectedTokenId === token.id ? null : token.id);
                    }}
                  >
                    {/* Token Circle */}
                    <div
                      className="w-full h-full rounded-full overflow-hidden relative"
                      style={{
                        border: `${Math.max(2, gridSize * 0.06)}px solid ${isDragging && dragTokenOverSidebar ? '#ef4444' : charDef.color}`,
                        boxShadow: isDragging
                          ? dragTokenOverSidebar
                            ? '0 0 20px rgba(239,68,68,0.5), 0 4px 16px rgba(0,0,0,0.6)'
                            : `0 0 16px ${charDef.color}60, 0 4px 16px rgba(0,0,0,0.6)`
                          : isSelected
                            ? `0 0 8px ${charDef.color}40, 0 2px 8px rgba(0,0,0,0.4)`
                            : `0 2px 6px rgba(0,0,0,0.4)`,
                        transform: isDragging ? 'scale(1.12)' : 'scale(1)',
                        transition: isDragging ? 'none' : 'transform 0.15s ease, box-shadow 0.15s ease',
                      }}
                    >
                      {charDef.avatar ? (
                        <img src={charDef.avatar} alt={charDef.name} className="w-full h-full object-cover pointer-events-none" draggable={false} />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center bg-slate-700 text-sm font-bold text-white pointer-events-none">
                          {charDef.name[0]}
                        </div>
                      )}
                    </div>

                    {/* Name Label */}
                    {gridSize > 28 && (
                      <div
                        className="absolute left-1/2 -translate-x-1/2 text-white text-center whitespace-nowrap px-1.5 py-0.5 rounded pointer-events-none"
                        style={{
                          top: tokenSize + 3,
                          backgroundColor: 'rgba(0,0,0,0.75)',
                          fontSize: Math.max(9, Math.min(12, gridSize * 0.16)),
                          lineHeight: 1.2,
                        }}
                      >
                        {charDef.name}
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Drop zone highlight when dragging from sidebar */}
              {sidebarDragCharId && (
                <div className="absolute inset-0 pointer-events-none border-2 border-dashed border-amber-500/40 rounded-sm" />
              )}
            </div>
          ) : (
            /* Empty State */
            <div className="absolute inset-0 flex items-center justify-center p-8">
              <div className="text-center select-none max-w-md rounded-xl border border-slate-800 bg-slate-900/45 px-8 py-10 shadow-2xl shadow-black/20">
              <div className="size-20 mx-auto mb-6 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-center">
                <ImagePlus size={36} className="text-slate-600" />
              </div>
              <h2 className="text-xl font-semibold text-slate-300 mb-2">
                {mapMetas.length > 0 ? '选择或导入地图' : '导入地图开始冒险'}
              </h2>
              <p className="text-sm text-slate-500 mb-6">
                {mapMetas.length > 0
                  ? '从上方地图列表选择，或导入新地图'
                  : '支持 16:9 比例的地图图片，导入后自动绘制网格'}
              </p>
              <Button variant="outline" className="border-slate-700 text-slate-300 hover:text-white hover:bg-slate-800" onClick={() => mapFileInputRef.current?.click()}>
                <Upload data-icon="inline-start" />
                选择地图图片
              </Button>
              </div>
            </div>
          )}
        </div>
      </main>

      {/* ===== SIDEBAR DRAG GHOST ===== */}
      {sidebarDragChar && (
        <div
          className="fixed pointer-events-none z-50"
          style={{
            left: sidebarDragPos.x - 24,
            top: sidebarDragPos.y - 24,
            width: 48,
            height: 48,
          }}
        >
          <div
            className="w-full h-full rounded-full overflow-hidden border-2 shadow-lg"
            style={{ borderColor: sidebarDragChar.color, boxShadow: `0 0 20px ${sidebarDragChar.color}50` }}
          >
            {sidebarDragChar.avatar ? (
              <img src={sidebarDragChar.avatar} alt="" className="w-full h-full object-cover" draggable={false} />
            ) : (
              <div className="w-full h-full flex items-center justify-center bg-slate-700 text-sm font-bold text-white">
                {sidebarDragChar.name[0]}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ===== CHARACTER DIALOG ===== */}
      <CharacterDialog open={dialogOpen} onOpenChange={setDialogOpen} onCreate={handleCreateCharacter} />

      {/* ===== DICE DIALOG ===== */}
      <DiceDialog open={diceDialogOpen} onOpenChange={setDiceDialogOpen} />
    </div>
  );
}
