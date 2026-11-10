// ontabs-play/inputManager.ts
// Unifica teclado, touch e gamepad em eventos de precisão musical:
// - onLaneDown(lane, source): disparo inicial da nota (ignora auto-repeat do SO)
// - onLaneUp(lane, source): liberação/abafamento da nota (release envelope)
// - isLaneHeld(lane): consulta em tempo real para notas sustentadas (long notes / hold)

import { GamepadManager } from './gamepadManager';
import { KeyBindings } from './types';

export type LaneInputHandler = (lane: number, source: 'keyboard' | 'touch' | 'gamepad') => void;
export type StrumHandler = () => void;

export class InputManager {
  private bindings: KeyBindings;
  private gamepad: GamepadManager;
  private laneDownHandlers = new Set<LaneInputHandler>();
  private laneUpHandlers = new Set<LaneInputHandler>();
  private strumHandlers = new Set<StrumHandler>();
  private heldLanes = new Set<number>();

  private keydownListener?: (e: KeyboardEvent) => void;
  private keyupListener?: (e: KeyboardEvent) => void;
  private unsubGamepadDown?: () => void;
  private unsubGamepadUp?: () => void;

  constructor(bindings: KeyBindings, gamepad: GamepadManager) {
    this.bindings = bindings;
    this.gamepad = gamepad;
  }

  updateBindings(bindings: KeyBindings) {
    this.bindings = bindings;
  }

  isLaneHeld(lane: number): boolean {
    return this.heldLanes.has(lane);
  }

  getHeldLanes(): number[] {
    return Array.from(this.heldLanes);
  }

  private resolveKeyToLane(key: string): number {
    const k = key.toLowerCase();
    // 1. Mapeamento configurado (ex: a, s, d, f, g)
    let lane = this.bindings.keyboard.findIndex((bind) => bind.toLowerCase() === k);

    // 2. Mapeamento numérico universal (1, 2, 3, 4, 5)
    if (lane < 0 && ['1', '2', '3', '4', '5'].includes(k)) {
      lane = parseInt(k, 10) - 1;
    }

    // 3. Mapeamento gamer / duas mãos (d, f, j, k, l)
    if (lane < 0) {
      const altIndex = ['d', 'f', 'j', 'k', 'l'].indexOf(k);
      if (altIndex >= 0) lane = altIndex;
    }

    return lane;
  }

  attach(): void {
    // 1. Pressionar Tecla (Keydown) — IGNORA auto-repeat repetitivo do sistema operacional
    this.keydownListener = (e: KeyboardEvent) => {
      if (e.repeat) return; // Essencial para sustentação limpa sem re-ataques de metralhadora

      const lane = this.resolveKeyToLane(e.key);
      if (lane >= 0) {
        e.preventDefault();
        this.heldLanes.add(lane);
        this.emitLaneDown(lane, 'keyboard');
      }
    };
    window.addEventListener('keydown', this.keydownListener);

    // 2. Soltar Tecla (Keyup) — Aciona a cauda de release e encerra o hold
    this.keyupListener = (e: KeyboardEvent) => {
      const lane = this.resolveKeyToLane(e.key);
      if (lane >= 0) {
        e.preventDefault();
        this.heldLanes.delete(lane);
        this.emitLaneUp(lane, 'keyboard');
      }
    };
    window.addEventListener('keyup', this.keyupListener);

    // 3. Gamepad Button Down
    this.unsubGamepadDown = this.gamepad.onButtonDown(({ buttonIndex }) => {
      const laneBtns = this.bindings.gamepadButtons ?? [];
      const lane = laneBtns.indexOf(buttonIndex);
      if (lane >= 0) {
        this.heldLanes.add(lane);
        this.emitLaneDown(lane, 'gamepad');
        return;
      }
      if (this.bindings.gamepadStrumButtons?.includes(buttonIndex)) {
        this.strumHandlers.forEach((cb) => cb());
      }
    });

    // 4. Gamepad Button Up
    this.unsubGamepadUp = this.gamepad.onButtonUp?.(({ buttonIndex }) => {
      const laneBtns = this.bindings.gamepadButtons ?? [];
      const lane = laneBtns.indexOf(buttonIndex);
      if (lane >= 0) {
        this.heldLanes.delete(lane);
        this.emitLaneUp(lane, 'gamepad');
      }
    });
  }

  detach(): void {
    if (this.keydownListener) window.removeEventListener('keydown', this.keydownListener);
    if (this.keyupListener) window.removeEventListener('keyup', this.keyupListener);
    this.unsubGamepadDown?.();
    this.unsubGamepadUp?.();
    this.heldLanes.clear();
  }

  /** Controles Touch (Mobile) */
  touchDown(lane: number): void {
    this.heldLanes.add(lane);
    this.emitLaneDown(lane, 'touch');
  }

  touchUp(lane: number): void {
    this.heldLanes.delete(lane);
    this.emitLaneUp(lane, 'touch');
  }

  touchHit(lane: number): void {
    this.touchDown(lane);
    setTimeout(() => this.touchUp(lane), 180);
  }

  private emitLaneDown(lane: number, source: 'keyboard' | 'touch' | 'gamepad') {
    this.laneDownHandlers.forEach((cb) => cb(lane, source));
  }

  private emitLaneUp(lane: number, source: 'keyboard' | 'touch' | 'gamepad') {
    this.laneUpHandlers.forEach((cb) => cb(lane, source));
  }

  onLaneDown(cb: LaneInputHandler) {
    this.laneDownHandlers.add(cb);
    return () => this.laneDownHandlers.delete(cb);
  }

  onLaneUp(cb: LaneInputHandler) {
    this.laneUpHandlers.add(cb);
    return () => this.laneUpHandlers.delete(cb);
  }

  // Compatibilidade retroativa com código existente
  onLaneHit(cb: LaneInputHandler) {
    return this.onLaneDown(cb);
  }

  onStrum(cb: StrumHandler) {
    this.strumHandlers.add(cb);
    return () => this.strumHandlers.delete(cb);
  }
}
