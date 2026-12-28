import { hostViewPath } from './compiler/ts/host-face.js';
import {
  isSymbolicLink,
  linkedViewRefusal,
  type LinkFs,
} from './compiler/ts/host-face/view-link.js';

export interface ViewFs extends LinkFs {
  readFileSync(path: string, encoding: 'utf8'): string;
  writeFileSync(path: string, text: string): void;
  statSync(path: string): { isFile(): boolean };
}

export function writeView(fs: ViewFs, path: string, view: string): void {
  const viewPath = hostViewPath(path);
  let current: string | undefined;
  try {
    if (fs.statSync(viewPath).isFile()) current = fs.readFileSync(viewPath, 'utf8');
  } catch {
    current = undefined;
  }
  if (current === view) return;
  if (isSymbolicLink(fs, viewPath)) throw new Error(linkedViewRefusal(viewPath));
  fs.writeFileSync(viewPath, view);
}
