import type { Vec3 } from './camera';

export interface Pose {
  pos: Vec3;
  target: Vec3;
}

export class Predictor {
  private history: { t: number; pose: Pose }[] = [];

  push(t: number, pose: Pose) {
    this.history.push({ t, pose });
    while (this.history.length > 2 && t - this.history[0].t > 200) this.history.shift();
  }

  ahead(ms: number): Pose | null {
    if (this.history.length < 2) return null;
    const a = this.history[0];
    const b = this.history[this.history.length - 1];
    const f = ms / Math.max(1, b.t - a.t);
    const move = (from: Vec3, to: Vec3): Vec3 => [to[0] + (to[0] - from[0]) * f, to[1] + (to[1] - from[1]) * f, to[2] + (to[2] - from[2]) * f];
    const pos = move(a.pose.pos, b.pose.pos);
    const target = move(a.pose.target, b.pose.target);
    if (Math.hypot(pos[0] - b.pose.pos[0], pos[1] - b.pose.pos[1], pos[2] - b.pose.pos[2]) < 0.005) return null;
    pos[1] = Math.max(0.15, pos[1]);
    return { pos, target };
  }
}
