// ontabs-play/components/Highway.tsx
// Canvas puro. O GameEngine desenha direto aqui via RAF — o React só monta
// o <canvas> uma vez e nunca mais re-renderiza por causa da animação.

import { useEffect, useRef } from 'react';
import { GameEngine } from '../gameEngine';

interface HighwayProps {
  engine: GameEngine | null;
  laneCount: number;
  laneColors: string[];
  /** Diretiva 011: as teclas mostradas são as mesmas que o teclado aciona (laneKeys) */
  keyLabels?: string[];
}

export function Highway({ engine, laneCount, laneColors, keyLabels }: HighwayProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !engine) return;

    const resize = () => {
      const rect = canvas.parentElement!.getBoundingClientRect();
      canvas.width = rect.width * window.devicePixelRatio;
      canvas.height = rect.height * window.devicePixelRatio;
      canvas.style.width = `${rect.width}px`;
      canvas.style.height = `${rect.height}px`;
      const ctx = canvas.getContext('2d')!;
      ctx.scale(window.devicePixelRatio, window.devicePixelRatio);
      engine.attachCanvas(ctx, {
        laneCount,
        width: rect.width,
        height: rect.height,
        hitZoneY: rect.height - 90,
        laneColors,
      });
    };

    resize();
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, [engine, laneCount, laneColors]);

  return (
    <div className="otp-highway">
      <canvas ref={canvasRef} />
      <div className="otp-hitzone-labels">
        {Array.from({ length: laneCount }).map((_, i) => {
          const keyLabel = (keyLabels?.[i] ?? `${i + 1}`).toUpperCase();
          const stringHint = laneCount >= 6
            ? ['6ª (E)', '5ª (A)', '4ª (D)', '3ª (G)', '2ª (B)', '1ª (e)'][i]
            : ['6ª', '5ª', '4ª', '3ª', '1ª/2ª'][i];

          return (
            <div
              key={i}
              className="otp-lane-label"
              style={{
                background: laneColors[i % laneColors.length],
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                boxShadow: `0 0 10px ${laneColors[i % laneColors.length]}`,
              }}
            >
              <span style={{ fontSize: 13, fontWeight: 900, color: '#000', lineHeight: 1 }}>
                {keyLabel}
              </span>
              <span style={{ fontSize: 9, fontWeight: 700, color: 'rgba(0,0,0,0.65)', lineHeight: 1 }}>
                {stringHint || `(${i + 1})`}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
