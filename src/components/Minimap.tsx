import { useEffect, useRef } from 'react';
import {
  LAKE_CENTER_X,
  LAKE_CENTER_Z,
  LAKE_RADIUS_X,
  LAKE_RADIUS_Z,
  PLAY_RADIUS,
} from '../game/noise';
import type { MinimapEntity } from '../game/types';

interface MinimapProps {
  playerPos: { x: number; z: number; yaw: number };
  entities: MinimapEntity[];
  isNight: boolean;
}

export function Minimap({ playerPos, entities, isNight }: MinimapProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const size = 148;
    const r = size / 2;
    const scale = (r - 6) / PLAY_RADIUS;

    ctx.clearRect(0, 0, size, size);
    ctx.save();
    ctx.beginPath();
    ctx.arc(r, r, r - 2, 0, Math.PI * 2);
    ctx.clip();

    // Base valley ground
    ctx.fillStyle = isNight ? '#111a26' : '#243525';
    ctx.fillRect(0, 0, size, size);

    // Subtle mountain ridge ring
    ctx.strokeStyle = isNight ? 'rgba(130, 155, 195, 0.18)' : 'rgba(215, 226, 210, 0.2)';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(r, r, r - 10, 0, Math.PI * 2);
    ctx.stroke();

    // Lake basin
    ctx.fillStyle = isNight ? '#13314d' : '#287ca0';
    ctx.beginPath();
    ctx.ellipse(
      r + LAKE_CENTER_X * scale,
      r + LAKE_CENTER_Z * scale,
      LAKE_RADIUS_X * scale,
      LAKE_RADIUS_Z * scale,
      0,
      0,
      Math.PI * 2,
    );
    ctx.fill();

    // Entities
    for (let i = 0; i < entities.length; i++) {
      const e = entities[i];
      const px = r + e.x * scale;
      const py = r + e.z * scale;
      switch (e.kind) {
        case 'house':
          ctx.fillStyle = '#c9a679';
          ctx.fillRect(px - 2.5, py - 2.5, 5, 5);
          break;
        case 'horse_wild':
          ctx.fillStyle = '#f5c542';
          ctx.beginPath();
          ctx.arc(px, py, 2.8, 0, Math.PI * 2);
          ctx.fill();
          break;
        case 'horse_tamed':
          ctx.strokeStyle = '#ffd966';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(px, py, 3.3, 0, Math.PI * 2);
          ctx.stroke();
          break;
        case 'dog':
          ctx.fillStyle = '#5bb8ff';
          ctx.beginPath();
          ctx.arc(px, py, 2.1, 0, Math.PI * 2);
          ctx.fill();
          break;
        case 'guard':
          ctx.fillStyle = '#7ea8d8';
          ctx.fillRect(px - 1.8, py - 1.8, 3.6, 3.6);
          break;
        case 'predator':
          ctx.fillStyle = '#e86f3e';
          ctx.beginPath();
          ctx.arc(px, py, 2.2, 0, Math.PI * 2);
          ctx.fill();
          break;
        case 'witch':
          ctx.fillStyle = '#c95cff';
          ctx.beginPath();
          ctx.arc(px, py, 3.4, 0, Math.PI * 2);
          ctx.fill();
          break;
        case 'prey':
          ctx.fillStyle = 'rgba(235, 232, 220, 0.55)';
          ctx.beginPath();
          ctx.arc(px, py, 1.3, 0, Math.PI * 2);
          ctx.fill();
          break;
      }
    }

    // Player directional triangle
    const plx = r + playerPos.x * scale;
    const ply = r + playerPos.z * scale;
    ctx.save();
    ctx.translate(plx, ply);
    ctx.rotate(-playerPos.yaw + Math.PI);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(0, -5.5);
    ctx.lineTo(4, 4);
    ctx.lineTo(0, 2);
    ctx.lineTo(-4, 4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.restore();

    // Outer compass ring
    ctx.strokeStyle = 'rgba(235, 226, 206, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(r, r, r - 2, 0, Math.PI * 2);
    ctx.stroke();

    // Subtle North letter
    ctx.fillStyle = 'rgba(245, 236, 215, 0.78)';
    ctx.font = '600 9px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('N', r, 11);
  }, [playerPos, entities, isNight]);

  return (
    <div className="flex flex-col items-end gap-1.5">
      <canvas
        ref={canvasRef}
        width={148}
        height={148}
        className="w-[132px] h-[132px] md:w-[148px] md:h-[148px] rounded-full shadow-lg"
      />
      <div className="flex items-center gap-2.5 text-[10px] text-stone-200/85 bg-[#0b1016]/75 px-2.5 py-1 rounded">
        <span className="flex items-center gap-1">
          <span className="w-2 h-2 rounded-full bg-[#f5c542]" />
          Chevaux
        </span>
        <span className="flex items-center gap-1">
          <span className="w-2 h-2 rounded-full bg-[#c95cff]" />
          Sorcières
        </span>
        <span className="flex items-center gap-1">
          <span className="w-2 h-2 rounded-full bg-[#5bb8ff]" />
          Chiens
        </span>
      </div>
    </div>
  );
}
