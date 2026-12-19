import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Flame,
  Heart,
  Moon,
  RotateCcw,
  Shield,
  Sun,
  Swords,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { MountainWarEngine } from './game/engine';
import { Minimap } from './components/Minimap';
import type { HudSnapshot, WeaponType } from './game/types';

const INITIAL_HUD: HudSnapshot = {
  phase: 'title',
  health: 100,
  maxHealth: 100,
  stamina: 100,
  maxStamina: 100,
  score: 0,
  day: 1,
  isNight: false,
  timeOfDay: 0.22,
  witchesRemaining: 0,
  witchesDefeated: 0,
  horsesTamed: 0,
  totalWildHorses: 10,
  isMounted: false,
  mountedHorseCoat: null,
  activeWeapon: 'sword',
  cameraMode: 'third',
  muted: false,
  nearbyPrompt: null,
  banner: null,
  playerPos: { x: 32, z: -8, yaw: -2.2 },
  minimapEntities: [],
  animalCount: 0,
  dogsAllied: 4,
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<MountainWarEngine | null>(null);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [dockOpen, setDockOpen] = useState(true);

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;
    const engine = new MountainWarEngine(el, (snapshot) => {
      setHud(snapshot);
    });
    engineRef.current = engine;

    const handleH = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'h') {
        setDockOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleH);

    return () => {
      window.removeEventListener('keydown', handleH);
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const healthPct = Math.max(0, Math.min(100, (hud.health / hud.maxHealth) * 100));
  const staminaPct = Math.max(0, Math.min(100, (hud.stamina / hud.maxStamina) * 100));

  const weapons: Array<{ id: WeaponType; label: string; key: string; icon: typeof Swords }> = [
    { id: 'sword', label: 'Épée', key: '1', icon: Swords },
    { id: 'bow', label: 'Arc', key: '2', icon: Crosshair },
    { id: 'spear', label: 'Feu', key: '3', icon: Flame },
  ];

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#0b1016]">
      {/* Dedicated WebGL Mount Container */}
      <div ref={mountRef} className="absolute inset-0 w-full h-full cursor-crosshair" />

      {/* TITLE SCREEN OVERLAY (over live 3D rotating alpine panorama) */}
      {hud.phase === 'title' && (
        <div className="pointer-events-none absolute inset-0 z-20 flex flex-col justify-between p-8 md:p-14 bg-gradient-to-t from-[#090d14]/85 via-[#090d14]/25 to-[#090d14]/45">
          <div className="flex items-center justify-between text-xs text-stone-200/85 tracking-wide">
            <span className="font-medium">Vallée alpine · Lac · Chevaux libres · Faune sauvage</span>
            <span className="hidden sm:inline">Nuit &amp; Raids de Sorcières</span>
          </div>

          <div className="max-w-xl pointer-events-auto">
            <h1 className="font-display text-4xl sm:text-6xl font-bold text-stone-50 tracking-tight leading-[1.06] drop-shadow-lg [text-wrap:balance]">
              Vallée des Cimes
            </h1>
            <p className="mt-4 text-sm sm:text-base text-stone-200/90 leading-relaxed max-w-md drop-shadow">
              Attrapez les chevaux sauvages en liberté, explorez le lac et le village de montagne au milieu des moutons, chiens, rats et lions, puis repoussez les sorcières à la tombée de la nuit.
            </p>
            <div className="mt-7 flex items-center gap-4">
              <button
                type="button"
                onClick={() => engineRef.current?.startGame()}
                className="px-8 py-3 bg-[#c8963e] hover:bg-[#d8a64d] active:scale-[0.98] text-[#11100d] font-semibold text-sm tracking-wide rounded-md shadow-lg transition-all cursor-pointer whitespace-nowrap shrink-0"
              >
                Jouer
              </button>
              <button
                type="button"
                onClick={() => {
                  engineRef.current?.startGame();
                  engineRef.current?.toggleDayNight();
                }}
                className="px-5 py-3 bg-[#151c27]/85 hover:bg-[#1f2938] text-stone-100 border border-stone-500/35 font-medium text-sm rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                Commencer la nuit
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-stone-300/80">
            <span>ZQSD / WASD : Déplacer</span>
            <span aria-hidden="true">·</span>
            <span>E : Attraper / Monter un cheval</span>
            <span aria-hidden="true">·</span>
            <span>Clic droit / J : Attaquer</span>
            <span aria-hidden="true">·</span>
            <span>N : Jour / Nuit</span>
          </div>
        </div>
      )}

      {/* ACTIVE GAMEPLAY HUD */}
      {hud.phase === 'playing' && (
        <>
          {/* Top-Left: Vitals & Weapons */}
          <div className="pointer-events-none absolute top-4 left-4 z-10 flex flex-col gap-2.5 max-w-[260px]">
            <div className="bg-[#0b1016]/82 border border-stone-500/25 rounded-md p-3 shadow-lg">
              <div className="flex items-center justify-between text-xs mb-1.5">
                <span className="flex items-center gap-1.5 font-medium text-stone-100">
                  <Heart className="w-3.5 h-3.5 text-[#d94f4f]" />
                  Santé
                </span>
                <span className="font-mono tabular-nums text-stone-200">
                  {hud.health}/{hud.maxHealth}
                </span>
              </div>
              <div className="w-48 h-2 bg-stone-800 rounded-sm overflow-hidden">
                <div
                  className="h-full bg-[#c93e3e] transition-all duration-150"
                  style={{ width: `${healthPct}%` }}
                />
              </div>

              <div className="flex items-center justify-between text-[11px] mt-2.5 mb-1">
                <span className="flex items-center gap-1.5 text-stone-300">
                  <Zap className="w-3 h-3 text-[#d8a64d]" />
                  {hud.isMounted ? 'Galop' : 'Endurance'}
                </span>
                <span className="font-mono tabular-nums text-stone-300">{hud.stamina}%</span>
              </div>
              <div className="w-48 h-1.5 bg-stone-800 rounded-sm overflow-hidden">
                <div
                  className="h-full bg-[#d8a64d] transition-all duration-100"
                  style={{ width: `${staminaPct}%` }}
                />
              </div>

              <div className="mt-2.5 pt-2 border-t border-stone-600/30 flex items-center justify-between text-[11px] text-stone-300">
                <span>Score <strong className="font-mono tabular-nums text-stone-100">{hud.score}</strong></span>
                <span aria-hidden="true">·</span>
                <span>Chevaux <strong className="font-mono tabular-nums text-[#e8be66]">{hud.horsesTamed}/{hud.totalWildHorses}</strong></span>
              </div>
            </div>

            {hud.isMounted && (
              <div className="bg-[#0b1016]/82 border border-[#c8963e]/45 rounded-md px-3 py-1.5 text-xs text-[#f0cf87]">
                En selle · {hud.mountedHorseCoat}
              </div>
            )}
          </div>

          {/* Top-Center: Day/Night Cycle & Wave Info */}
          <div className="pointer-events-none absolute top-4 left-1/2 -translate-x-1/2 z-10 flex flex-col items-center gap-2">
            <div className="bg-[#0b1016]/82 border border-stone-500/25 rounded-md px-4 py-2 flex items-center gap-3 shadow-lg">
              {hud.isNight ? (
                <Moon className="w-4 h-4 text-[#c282ff]" />
              ) : (
                <Sun className="w-4 h-4 text-[#f0be59]" />
              )}
              <span className="font-display text-sm font-semibold text-stone-100 tracking-wide whitespace-nowrap">
                {hud.isNight ? `Nuit ${hud.day}` : `Jour ${hud.day}`}
              </span>
              <span className="text-stone-500" aria-hidden="true">·</span>
              {hud.isNight ? (
                <span className="text-xs text-[#dfabff] font-medium whitespace-nowrap tabular-nums">
                  {hud.witchesRemaining} sorcières
                </span>
              ) : (
                <span className="text-xs text-stone-300 whitespace-nowrap tabular-nums">
                  {hud.animalCount} animaux · {hud.dogsAllied} chiens
                </span>
              )}
            </div>

            {/* Dynamic Event Banner */}
            {hud.banner && (
              <div
                className={`px-5 py-2.5 rounded-md border text-center shadow-xl max-w-md ${
                  hud.banner.tone === 'night'
                    ? 'bg-[#1b1026]/92 border-[#a855f7]/50 text-[#f1e1ff]'
                    : hud.banner.tone === 'tame'
                      ? 'bg-[#1f190e]/92 border-[#d8a64d]/50 text-[#fae7b8]'
                      : 'bg-[#0f1722]/92 border-stone-400/35 text-stone-100'
                }`}
              >
                <div className="font-display text-sm font-semibold tracking-wide">{hud.banner.title}</div>
                <div className="text-xs opacity-90 mt-0.5">{hud.banner.subtitle}</div>
              </div>
            )}
          </div>

          {/* Top-Right: Minimap */}
          <div className="pointer-events-none absolute top-4 right-4 z-10">
            <Minimap
              playerPos={hud.playerPos}
              entities={hud.minimapEntities}
              isNight={hud.isNight}
            />
          </div>

          {/* Contextual Wild Horse Catch / Mount Prompt */}
          {hud.nearbyPrompt && (
            <div className="pointer-events-auto absolute bottom-28 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center gap-1.5">
              <button
                type="button"
                onClick={() => engineRef.current?.triggerInteract()}
                className="bg-[#0b1016]/88 hover:bg-[#1a222f] border border-[#d8a64d]/60 rounded-md px-4 py-2 text-xs sm:text-sm text-stone-100 font-medium shadow-lg cursor-pointer flex items-center gap-2.5 whitespace-nowrap"
              >
                <span className="font-mono text-xs bg-[#d8a64d] text-[#111] font-semibold px-1.5 py-0.5 rounded-sm">
                  {hud.nearbyPrompt.action}
                </span>
                <span>{hud.nearbyPrompt.label}</span>
              </button>
              {hud.nearbyPrompt.progress !== undefined && (
                <div className="w-56 h-2 bg-stone-900/90 border border-[#d8a64d]/40 rounded-sm overflow-hidden">
                  <div
                    className="h-full bg-[#e3b34b] transition-all duration-75"
                    style={{ width: `${Math.round(hud.nearbyPrompt.progress * 100)}%` }}
                  />
                </div>
              )}
            </div>
          )}

          {/* Mobile Touch Action Buttons (visible only on small screens) */}
          <div className="md:hidden pointer-events-auto absolute bottom-24 right-4 z-20 flex flex-col gap-2">
            <button
              type="button"
              onClick={() => engineRef.current?.triggerAttack()}
              className="w-12 h-12 rounded-full bg-[#9b2226]/90 border border-stone-300/35 text-white flex items-center justify-center shadow-lg"
              aria-label="Attaquer"
            >
              <Swords className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => engineRef.current?.triggerJump()}
              className="w-12 h-12 rounded-full bg-[#151c27]/88 border border-stone-300/35 text-stone-100 text-xs font-semibold flex items-center justify-center shadow-lg"
              aria-label="Sauter"
            >
              Saut
            </button>
          </div>

          {/* Collapsible Bottom Control Dock (Zero Viewport Occlusion) */}
          <div className="pointer-events-auto absolute bottom-4 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center max-w-[95vw]">
            <button
              type="button"
              onClick={() => setDockOpen((v) => !v)}
              className="bg-[#0b1016]/82 hover:bg-[#161e2b] border border-stone-500/25 border-b-0 rounded-t-md px-3 py-1 text-[11px] text-stone-300 flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              {dockOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
              {dockOpen ? 'Masquer (H)' : 'Commandes (H)'}
            </button>

            {dockOpen && (
              <div className="bg-[#0b1016]/88 border border-stone-500/30 rounded-md px-3 py-2 shadow-2xl flex items-center gap-2 overflow-x-auto max-w-[95vw]">
                {/* Weapon Selector */}
                <div className="flex items-center gap-1 pr-2 border-r border-stone-600/35 shrink-0">
                  {weapons.map((w) => {
                    const Icon = w.icon;
                    const active = hud.activeWeapon === w.id;
                    return (
                      <button
                        key={w.id}
                        type="button"
                        onClick={() => engineRef.current?.setWeapon(w.id)}
                        className={`px-2.5 py-1.5 rounded text-xs font-medium flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                          active
                            ? 'bg-[#c8963e] text-[#111]'
                            : 'bg-[#171f2b] text-stone-200 hover:bg-[#222d3e]'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        <span>{w.label}</span>
                        <span className="opacity-65 font-mono text-[10px]">{w.key}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Primary Actions */}
                <button
                  type="button"
                  onClick={() => engineRef.current?.triggerAttack()}
                  className="px-3 py-1.5 rounded bg-[#9b2226] hover:bg-[#b52a2f] text-stone-100 text-xs font-medium flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Swords className="w-3.5 h-3.5" />
                  Attaquer (J)
                </button>

                <button
                  type="button"
                  onClick={() => engineRef.current?.toggleDayNight()}
                  className="px-3 py-1.5 rounded bg-[#1c2533] hover:bg-[#283548] text-stone-100 text-xs font-medium flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                >
                  {hud.isNight ? <Sun className="w-3.5 h-3.5 text-[#f0be59]" /> : <Moon className="w-3.5 h-3.5 text-[#c282ff]" />}
                  {hud.isNight ? 'Jour (N)' : 'Nuit / Sorcières (N)'}
                </button>

                <button
                  type="button"
                  onClick={() => engineRef.current?.rallyDogs()}
                  className="px-3 py-1.5 rounded bg-[#1c2533] hover:bg-[#283548] text-stone-100 text-xs font-medium flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Shield className="w-3.5 h-3.5 text-[#5bb8ff]" />
                  Chiens (T)
                </button>

                <button
                  type="button"
                  onClick={() => engineRef.current?.cycleCamera()}
                  className="px-2.5 py-1.5 rounded bg-[#1c2533] hover:bg-[#283548] text-stone-200 text-xs flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                  title="Changer la caméra (C)"
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Caméra</span>
                </button>

                <button
                  type="button"
                  onClick={() => engineRef.current?.toggleMute()}
                  className="p-1.5 rounded bg-[#1c2533] hover:bg-[#283548] text-stone-200 cursor-pointer shrink-0"
                  aria-label={hud.muted ? 'Activer le son' : 'Couper le son'}
                >
                  {hud.muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                </button>

                <button
                  type="button"
                  onClick={() => engineRef.current?.restartGame()}
                  className="p-1.5 rounded bg-[#1c2533] hover:bg-[#283548] text-stone-200 cursor-pointer shrink-0"
                  aria-label="Recommencer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        </>
      )}

      {/* GAME OVER OVERLAY */}
      {hud.phase === 'gameover' && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#090d14]/82 p-6">
          <div className="bg-[#111822] border border-stone-500/35 rounded-lg p-8 max-w-md w-full text-center shadow-2xl">
            <h2 className="font-display text-3xl font-bold text-stone-50 tracking-wide">
              Bataille perdue
            </h2>
            <p className="mt-2 text-sm text-stone-300">
              Les ombres des montagnes l’ont emporté cette nuit.
            </p>
            <div className="mt-6 grid grid-cols-3 gap-3 text-center py-4 border-y border-stone-600/30">
              <div>
                <div className="font-mono text-xl font-semibold text-[#e8be66] tabular-nums">{hud.score}</div>
                <div className="text-[11px] text-stone-400 mt-0.5">Score</div>
              </div>
              <div>
                <div className="font-mono text-xl font-semibold text-[#cf8bff] tabular-nums">{hud.witchesDefeated}</div>
                <div className="text-[11px] text-stone-400 mt-0.5">Sorcières</div>
              </div>
              <div>
                <div className="font-mono text-xl font-semibold text-stone-100 tabular-nums">{hud.horsesTamed}</div>
                <div className="text-[11px] text-stone-400 mt-0.5">Chevaux</div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => engineRef.current?.restartGame()}
              className="mt-6 w-full py-3 bg-[#c8963e] hover:bg-[#d8a64d] text-[#111] font-semibold text-sm rounded-md cursor-pointer transition-colors"
            >
              Rejouer
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
