import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Heart, Pause, Play, RotateCcw, Shield, Star, Volume2, VolumeX } from 'lucide-react';
import { soundEngine } from './game/audio';
import { NeonDashEngine } from './game/engine';
import type { GameStatus, HudSnapshot } from './game/types';

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<NeonDashEngine | null>(null);
  const gameOverTimestampRef = useRef<number>(0);

  const [status, setStatus] = useState<GameStatus>('TITLE_MENU');
  const [muted, setMuted] = useState<boolean>(() => soundEngine.isMuted());
  const [hud, setHud] = useState<HudSnapshot>({
    score: 0,
    highScore: 0,
    lives: 3,
    hasShield: false,
    starsCollected: 0,
    speedLevel: 1,
    isNewRecord: false,
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const engine = new NeonDashEngine(canvas, {
      onHudUpdate: (snapshot) => {
        setHud(snapshot);
      },
      onStatusChange: (nextStatus) => {
        if (nextStatus === 'GAME_OVER') {
          gameOverTimestampRef.current = performance.now();
        }
        setStatus(nextStatus);
      },
    });

    engineRef.current = engine;
    engine.startLoop();

    const handleResize = () => {
      engine.resize();
    };
    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
      engine.destroy();
      engineRef.current = null;
    };
  }, []);

  const handleStart = useCallback(() => {
    engineRef.current?.startGame();
  }, []);

  const handleTogglePause = useCallback(() => {
    engineRef.current?.togglePause();
  }, []);

  const handleToggleMute = useCallback(() => {
    const nextMuted = soundEngine.toggleMute();
    setMuted(nextMuted);
  }, []);

  // Keyboard controls
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const key = e.key;

      if (key === 'ArrowLeft' || key === 'a' || key === 'A') {
        e.preventDefault();
        engineRef.current?.setKey('left', true);
        return;
      }
      if (key === 'ArrowRight' || key === 'd' || key === 'D') {
        e.preventDefault();
        engineRef.current?.setKey('right', true);
        return;
      }

      if (key === 'Escape' || key === 'p' || key === 'P') {
        if (status === 'PLAYING' || status === 'PAUSED') {
          e.preventDefault();
          engineRef.current?.togglePause();
        }
        return;
      }

      if (key === 'm' || key === 'M') {
        e.preventDefault();
        handleToggleMute();
        return;
      }

      if (key === 'Enter' || key === ' ') {
        if (status === 'TITLE_MENU') {
          e.preventDefault();
          handleStart();
        } else if (status === 'GAME_OVER') {
          if (performance.now() - gameOverTimestampRef.current > 350) {
            e.preventDefault();
            handleStart();
          }
        } else if (status === 'PAUSED') {
          e.preventDefault();
          handleTogglePause();
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const key = e.key;
      if (key === 'ArrowLeft' || key === 'a' || key === 'A') {
        engineRef.current?.setKey('left', false);
      } else if (key === 'ArrowRight' || key === 'd' || key === 'D') {
        engineRef.current?.setKey('right', false);
      }
    };

    const onVisibilityChange = () => {
      if (document.hidden && status === 'PLAYING') {
        engineRef.current?.togglePause();
      }
    };

    const onBlur = () => {
      engineRef.current?.clearKeys();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [status, handleStart, handleToggleMute, handleTogglePause]);

  // Pointer / Touch drag controls on canvas
  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    engineRef.current?.handlePointerDown(e.pointerId, e.clientX);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    engineRef.current?.handlePointerMove(e.pointerId, e.clientX, e.pointerType === 'touch');
  };

  const onPointerUpOrCancel = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    engineRef.current?.handlePointerUp(e.pointerId);
  };

  return (
    <main className="relative w-full h-dvh overflow-hidden bg-[#05070e] text-slate-100 select-none">
      {/* Game Canvas */}
      <canvas
        ref={canvasRef}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUpOrCancel}
        onPointerCancel={onPointerUpOrCancel}
        className="block w-full h-full touch-none cursor-crosshair"
        aria-label="Área de juego de Neon Dash"
      />

      {/* Top HUD */}
      <header className="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-start justify-between gap-4 px-4 py-3 sm:px-6 sm:py-4">
        {/* Left: Score & Record */}
        <div className="flex flex-col gap-0.5">
          {status !== 'TITLE_MENU' ? (
            <>
              <div className="flex items-baseline gap-2.5">
                <span className="text-xs font-medium text-slate-400">Puntos</span>
                <span className="text-2xl sm:text-3xl font-bold tracking-tight text-cyan-300 tabular-nums">
                  {hud.score}
                </span>
              </div>
              <div className="flex items-center gap-2 text-xs text-slate-400 tabular-nums">
                <span>Récord: {hud.highScore}</span>
                <span aria-hidden="true">·</span>
                <span>Velocidad x{hud.speedLevel.toFixed(1)}</span>
              </div>
            </>
          ) : (
            <div className="text-xs font-medium text-slate-400 tabular-nums pt-2">
              {hud.highScore > 0 ? `Récord: ${hud.highScore}` : ''}
            </div>
          )}
        </div>

        {/* Right: Lives, Shield indicator & Controls */}
        <div className="flex items-center gap-2 sm:gap-3">
          {status !== 'TITLE_MENU' && (
            <div
              className="flex items-center gap-2 sm:gap-3 mr-1 sm:mr-2"
              aria-label={`Vidas restantes: ${hud.lives} de 3`}
            >
              {hud.hasShield && (
                <div
                  className="flex items-center gap-1 text-xs font-semibold text-emerald-300"
                  title="Escudo activo"
                >
                  <Shield className="w-4 h-4 fill-emerald-400/30 text-emerald-300" />
                  <span className="hidden sm:inline">Escudo</span>
                </div>
              )}

              <div className="flex items-center gap-1.5">
                {[0, 1, 2].map((index) => {
                  const active = index < hud.lives;
                  return (
                    <Heart
                      key={index}
                      className={`w-5 h-5 sm:w-6 sm:h-6 transition-transform duration-150 ${
                        active
                          ? 'fill-rose-500 text-rose-400'
                          : 'fill-transparent text-slate-700'
                      }`}
                    />
                  );
                })}
              </div>
            </div>
          )}

          {(status === 'PLAYING' || status === 'PAUSED') && (
            <button
              type="button"
              onClick={handleTogglePause}
              aria-label={status === 'PAUSED' ? 'Reanudar juego' : 'Pausar juego'}
              title={status === 'PAUSED' ? 'Reanudar (P)' : 'Pausar (P)'}
              className="pointer-events-auto flex items-center justify-center w-11 h-11 rounded-lg bg-slate-900/75 border border-slate-700/80 text-slate-200 hover:text-cyan-300 hover:border-cyan-400/60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            >
              {status === 'PAUSED' ? <Play className="w-5 h-5" /> : <Pause className="w-5 h-5" />}
            </button>
          )}

          <button
            type="button"
            onClick={handleToggleMute}
            aria-label={muted ? 'Activar sonido' : 'Silenciar sonido'}
            title={muted ? 'Activar sonido (M)' : 'Silenciar sonido (M)'}
            className="pointer-events-auto flex items-center justify-center w-11 h-11 rounded-lg bg-slate-900/75 border border-slate-700/80 text-slate-200 hover:text-cyan-300 hover:border-cyan-400/60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          >
            {muted ? <VolumeX className="w-5 h-5 text-slate-400" /> : <Volume2 className="w-5 h-5 text-cyan-300" />}
          </button>
        </div>
      </header>

      {/* Title Menu Overlay */}
      {status === 'TITLE_MENU' && (
        <section
          className="absolute inset-0 z-20 flex items-center justify-center p-4 sm:p-6 bg-slate-950/35"
          aria-label="Pantalla de inicio"
        >
          <div className="w-full max-w-md rounded-2xl bg-[#090f20]/94 border border-cyan-500/35 shadow-[0_0_40px_rgba(0,240,255,0.12)] p-6 sm:p-8 text-center">
            <h1 className="neon-title text-4xl sm:text-5xl font-extrabold tracking-tight text-cyan-300">
              Neon Dash
            </h1>
            <p className="mt-3 text-sm sm:text-base text-slate-300 leading-relaxed">
              Pilota tu nave en el espacio profundo, esquiva los peligros y sobrevive todo lo que puedas.
            </p>

            <div className="mt-6 space-y-3 text-left border-t border-b border-slate-800 py-5 text-sm text-slate-300">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 font-semibold text-cyan-300 shrink-0">Mover:</span>
                <span>Flechas o teclas A / D en PC. Arrastra el dedo en móvil.</span>
              </div>
              <div className="flex items-start gap-3">
                <span className="mt-0.5 font-semibold text-rose-400 shrink-0">Esquivar:</span>
                <span>Evita los bloques rojos que caen. Tienes 3 vidas.</span>
              </div>
              <div className="flex items-start gap-3">
                <span className="mt-0.5 font-semibold text-amber-300 shrink-0">Sumar:</span>
                <span>Recoge las estrellas doradas para ganar puntos extra.</span>
              </div>
              <div className="flex items-start gap-3">
                <span className="mt-0.5 font-semibold text-emerald-300 shrink-0">Escudo:</span>
                <span>El escudo verde aparece de vez en cuando y te protege de un golpe.</span>
              </div>
            </div>

            {hud.highScore > 0 && (
              <p className="mt-5 text-sm font-medium text-amber-300 tabular-nums">
                Récord actual: {hud.highScore} puntos
              </p>
            )}

            <button
              type="button"
              onClick={handleStart}
              className="mt-6 w-full min-h-[48px] px-6 py-3 rounded-xl bg-cyan-400 hover:bg-cyan-300 active:scale-[0.98] text-slate-950 font-bold text-base tracking-wide shadow-[0_0_24px_rgba(34,211,238,0.45)] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-200 whitespace-nowrap"
            >
              Jugar
            </button>
          </div>
        </section>
      )}

      {/* Pause Overlay */}
      {status === 'PAUSED' && (
        <section
          className="absolute inset-0 z-20 flex items-center justify-center p-4 bg-slate-950/75"
          aria-label="Juego en pausa"
        >
          <div className="w-full max-w-sm rounded-2xl bg-[#090f20]/95 border border-slate-700/80 p-6 sm:p-7 text-center shadow-2xl">
            <h2 className="text-2xl font-bold text-slate-100">Juego en pausa</h2>
            <p className="mt-2 text-sm text-slate-400 tabular-nums">
              Puntuación actual: {hud.score}
            </p>

            <div className="mt-6 flex flex-col gap-3">
              <button
                type="button"
                onClick={handleTogglePause}
                className="w-full min-h-[46px] px-5 py-2.5 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-bold text-base transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-200 whitespace-nowrap"
              >
                Continuar
              </button>
              <button
                type="button"
                onClick={handleStart}
                className="w-full min-h-[46px] px-5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold text-sm border border-slate-700 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 whitespace-nowrap"
              >
                Reiniciar partida
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Game Over Overlay */}
      {status === 'GAME_OVER' && (
        <section
          className="absolute inset-0 z-20 flex items-center justify-center p-4 sm:p-6 bg-slate-950/75"
          aria-label="Fin del juego"
        >
          <div className="w-full max-w-md rounded-2xl bg-[#090f20]/95 border border-rose-500/35 shadow-[0_0_45px_rgba(255,42,109,0.16)] p-6 sm:p-8 text-center">
            <h2 className="neon-gameover text-3xl sm:text-4xl font-extrabold tracking-tight text-rose-400">
              Fin del juego
            </h2>

            {hud.isNewRecord && hud.score > 0 && (
              <p className="mt-2 text-sm font-semibold text-amber-300">
                ¡Nuevo récord personal!
              </p>
            )}

            <div className="mt-6 grid grid-cols-2 gap-4 border-t border-b border-slate-800 py-5">
              <div>
                <div className="text-xs font-medium text-slate-400">Puntuación</div>
                <div className="mt-1 text-3xl font-bold text-cyan-300 tabular-nums">
                  {hud.score}
                </div>
              </div>
              <div>
                <div className="text-xs font-medium text-slate-400">Récord</div>
                <div className="mt-1 text-3xl font-bold text-amber-300 tabular-nums">
                  {hud.highScore}
                </div>
              </div>
            </div>

            <div className="mt-4 flex items-center justify-center gap-4 text-xs text-slate-400 tabular-nums">
              <span className="flex items-center gap-1.5">
                <Star className="w-3.5 h-3.5 fill-amber-300 text-amber-300" />
                Estrellas: {hud.starsCollected}
              </span>
              <span aria-hidden="true">·</span>
              <span>Velocidad máxima: x{hud.speedLevel.toFixed(1)}</span>
            </div>

            <button
              type="button"
              onClick={handleStart}
              className="mt-6 w-full min-h-[48px] flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-cyan-400 hover:bg-cyan-300 active:scale-[0.98] text-slate-950 font-bold text-base tracking-wide shadow-[0_0_24px_rgba(34,211,238,0.45)] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-200 whitespace-nowrap"
            >
              <RotateCcw className="w-4 h-4" />
              Volver a jugar
            </button>
          </div>
        </section>
      )}
    </main>
  );
}
