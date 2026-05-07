'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Dices } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { ALL_DIE_TYPES, DIE_CONFIGS, type DieTypeKey } from '@/lib/dice-core';
import { DiceSimulator } from '@/lib/dice-simulator';

interface DiceDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

interface DiceResult {
  dieType: DieTypeKey;
  values: number[];
  total: number;
}

function darkenColor(hex: string, amount: number): string {
  const num = Number.parseInt(hex.replace('#', ''), 16);
  const r = Math.max(0, ((num >> 16) & 0xff) - amount);
  const g = Math.max(0, ((num >> 8) & 0xff) - amount);
  const b = Math.max(0, (num & 0xff) - amount);
  return `rgb(${r},${g},${b})`;
}

export function DiceDialog({ open, onOpenChange }: DiceDialogProps) {
  const simulatorRef = useRef<DiceSimulator | null>(null);
  const [canvasElement, setCanvasElement] = useState<HTMLCanvasElement | null>(null);
  const [dieType, setDieType] = useState<DieTypeKey>('d6');
  const [diceCount, setDiceCount] = useState(2);
  const [isRolling, setIsRolling] = useState(false);
  const [result, setResult] = useState<DiceResult | null>(null);

  useLayoutEffect(() => {
    if (!open || !canvasElement) return;

    const simulator = new DiceSimulator(canvasElement);
    simulator.setDieType(dieType);
    simulator.setDiceCount(diceCount);
    simulator.onRollStart(() => {
      setIsRolling(true);
      setResult(null);
    });
    simulator.onRollComplete((values) => {
      setIsRolling(false);
      setResult({
        dieType: simulator.getDieType(),
        values,
        total: values.reduce((sum, value) => sum + value, 0),
      });
    });
    simulatorRef.current = simulator;

    return () => {
      simulator.dispose();
      if (simulatorRef.current === simulator) {
        simulatorRef.current = null;
      }
      setIsRolling(false);
    };
  // The simulator lives only while the dialog is open.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canvasElement, open]);

  useEffect(() => {
    if (open) simulatorRef.current?.setDieType(dieType);
  }, [dieType, open]);

  useEffect(() => {
    if (open) simulatorRef.current?.setDiceCount(diceCount);
  }, [diceCount, open]);

  const selectDieType = useCallback((type: DieTypeKey) => {
    if (isRolling) return;
    setDieType(type);
    setResult(null);
    simulatorRef.current?.setDieType(type);
  }, [isRolling]);

  const selectDiceCount = useCallback((count: number) => {
    if (isRolling) return;
    setDiceCount(count);
    setResult(null);
    simulatorRef.current?.setDiceCount(count);
  }, [isRolling]);

  const roll = useCallback(() => {
    simulatorRef.current?.roll();
  }, []);

  const activeConfig = DIE_CONFIGS[result?.dieType ?? dieType];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[82vh] w-[min(980px,calc(100vw-2rem))] flex-col overflow-hidden border-slate-700 bg-slate-950 p-0 text-slate-100 shadow-2xl shadow-black/60 sm:max-w-none">
        <DialogHeader className="shrink-0 border-b border-slate-800 bg-slate-900/80 px-5 py-4">
          <DialogTitle className="flex items-center gap-2 text-base text-amber-300">
            <Dices size={18} />
            投骰子
          </DialogTitle>
          <DialogDescription className="sr-only">
            选择骰子类型和数量，在独立 3D 界面中投掷骰子。
          </DialogDescription>
        </DialogHeader>

        <div className="relative min-h-0 flex-1">
          <canvas ref={setCanvasElement} className="absolute inset-0 size-full" />

          {result && (
            <div className="absolute left-1/2 top-4 z-10 flex -translate-x-1/2 flex-col items-center gap-2 rounded-xl border border-white/10 bg-black/60 px-5 py-3 shadow-xl shadow-black/30 backdrop-blur">
              <div className="flex flex-wrap justify-center gap-2">
                {result.values.map((value, index) => (
                  <div
                    key={`${value}-${index}`}
                    className="flex size-11 items-center justify-center rounded-lg text-xl font-bold shadow-lg"
                    style={{
                      background: `linear-gradient(135deg, ${activeConfig.color}, ${darkenColor(activeConfig.color, 24)})`,
                      color: activeConfig.numberColor,
                      animation: `dicePopIn 0.3s cubic-bezier(0.34,1.56,0.64,1) ${index * 60}ms both`,
                    }}
                  >
                    {value}
                  </div>
                ))}
              </div>
              <div className="text-sm text-white/70">
                {result.values.length > 1 ? (
                  <>
                    {result.values.length}
                    {activeConfig.label} 总计：
                    <span className="text-base font-bold text-amber-300">{result.total}</span>
                  </>
                ) : (
                  <>
                    {activeConfig.label} 结果：
                    <span className="text-base font-bold text-amber-300">{result.total}</span>
                  </>
                )}
              </div>
            </div>
          )}

          <div className="absolute bottom-5 left-1/2 z-10 flex -translate-x-1/2 flex-col items-center gap-3">
            <div className="flex gap-1 rounded-xl border border-white/10 bg-black/50 p-1 backdrop-blur">
              {ALL_DIE_TYPES.map((type) => {
                const config = DIE_CONFIGS[type];
                const active = type === dieType;
                return (
                  <button
                    key={type}
                    type="button"
                    className="h-8 min-w-10 rounded-lg px-2 text-xs font-bold text-white/45 transition-colors hover:bg-white/10 hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
                    style={active ? { backgroundColor: `${config.color}99`, color: '#fff' } : undefined}
                    disabled={isRolling}
                    onClick={() => selectDieType(type)}
                  >
                    {config.label}
                  </button>
                );
              })}
            </div>

            <div className="flex gap-1 rounded-xl border border-white/10 bg-black/50 p-1 backdrop-blur">
              {[1, 2, 3, 4, 5].map((count) => (
                <button
                  key={count}
                  type="button"
                  className="size-8 rounded-lg text-sm font-semibold text-white/45 transition-colors hover:bg-white/10 hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
                  style={count === diceCount ? { backgroundColor: 'rgba(255,255,255,0.16)', color: '#fff' } : undefined}
                  disabled={isRolling}
                  onClick={() => selectDiceCount(count)}
                >
                  {count}
                </button>
              ))}
            </div>

            <Button
              className="h-11 min-w-56 bg-red-700 text-base font-bold tracking-wide text-white shadow-lg shadow-red-950/40 hover:bg-red-600"
              disabled={isRolling}
              onClick={roll}
            >
              <Dices data-icon="inline-start" />
              {isRolling ? '投掷中...' : '投掷骰子'}
            </Button>
          </div>
        </div>
      </DialogContent>

      <style jsx global>{`
        @keyframes dicePopIn {
          0% {
            opacity: 0;
            transform: scale(0.3) rotateZ(-15deg);
          }
          100% {
            opacity: 1;
            transform: scale(1) rotateZ(0deg);
          }
        }
      `}</style>
    </Dialog>
  );
}
