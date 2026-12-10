import { createDevice } from 'typeshade/runtime';
import { DEFAULTS, type OceanSettings } from '../settings.ts';
import { createOcean, type CameraState, type SunState } from './ocean.ts';

interface Preset {
  wind: number;
  sunElevation: number;
  sunAzimuth: number;
  cam: CameraState;
  shore: boolean;
}

const nearShore: CameraState = {
  tx: -484.54,
  tz: 404.84,
  azimuth: 0.9727,
  elevation: 0.02,
  radius: 20,
  height: 3,
  fov: 0.9,
};
const openSea: CameraState = {
  tx: -900,
  tz: -900,
  azimuth: 4.114,
  elevation: 0.05,
  radius: 20,
  height: 3,
  fov: 0.9,
};
const PRESETS: Record<string, Preset> = {
  A: { wind: 12, sunElevation: 0.5, sunAzimuth: 2.9, cam: nearShore, shore: true },
  B: { wind: 12, sunElevation: 0.5, sunAzimuth: 2.9, cam: openSea, shore: false },
  C: { wind: 18, sunElevation: 1.0, sunAzimuth: 2.9, cam: openSea, shore: false },
  D: {
    wind: 8,
    sunElevation: 0.08,
    sunAzimuth: -2.169,
    cam: { ...openSea, elevation: 0, height: 2 },
    shore: false,
  },
};

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const params = new URLSearchParams(location.search);
const FRAME_MS = 1000 / 60;

function fail(message: string) {
  const box = $('notice');
  box.hidden = false;
  box.textContent = message;
  $('stage').classList.add('is-failed');
}

function showFallback(reason: string) {
  $('stage').classList.add('is-fallback');
  $('fallback-reason').textContent = reason;
  console.warn(reason);
}

const coarse = matchMedia('(pointer: coarse)').matches || innerWidth < 600;
let scale = coarse ? 0.5 : 0.75;
if (params.has('scale')) scale = Number(params.get('scale'));

async function start() {
  if (!('gpu' in navigator))
    throw Object.assign(new Error('navigator.gpu is missing'), { fallback: true });
  const adapter = await navigator.gpu.requestAdapter();
  if (!adapter) throw Object.assign(new Error('no WebGPU adapter'), { fallback: true });

  const canvas = $<HTMLCanvasElement>('sea');
  const context = canvas.getContext('webgpu');
  if (!context) throw Object.assign(new Error('no WebGPU canvas context'), { fallback: true });

  $('status').textContent = 'Starting the GPU';
  let device;
  try {
    device = await createDevice({ prefer: ['webgpu'] });
  } catch (e) {
    throw Object.assign(new Error(`WebGPU device request failed: ${(e as Error).message}`), {
      fallback: true,
    });
  }
  const native = device.native as GPUDevice;
  const info = (
    native as unknown as {
      adapterInfo?: {
        vendor?: string;
        architecture?: string;
        description?: string;
        device?: string;
      };
    }
  ).adapterInfo;
  const adapterName = info
    ? [info.vendor, info.architecture, info.device || info.description].filter(Boolean).join(' ')
    : '';
  native.addEventListener('uncapturederror', (e) =>
    console.error(`WebGPU: ${(e as GPUUncapturedErrorEvent).error.message}`),
  );
  native.lost.then((l) =>
    console.error(
      `WebGPU device lost at ${performance.now().toFixed(0)}: ${l.reason} ${l.message}`,
    ),
  );
  const format = navigator.gpu.getPreferredCanvasFormat();
  context.configure({ device: native, format, alphaMode: 'opaque' });

  const size = () => {
    const box = canvas.getBoundingClientRect();
    const w = Math.max(64, Math.round(box.width * devicePixelRatio * scale));
    const h = Math.max(64, Math.round(box.height * devicePixelRatio * scale));
    return [w, h] as const;
  };
  let [W, H] = size();
  canvas.width = W;
  canvas.height = H;

  $('status').textContent = 'Loading the sea floor';
  const res = await fetch('terrain.txt');
  if (!res.ok) throw new Error(`terrain.txt: HTTP ${res.status}`);
  const terrain = new Uint16Array(
    Uint8Array.from(atob(await res.text()), (c) => c.charCodeAt(0)).buffer,
  );

  const ocean = await createOcean(device, context, format, W, H, terrain);
  let s: OceanSettings = { ...DEFAULTS };
  let sun: SunState = { sunElevation: 0.5, sunAzimuth: 2.9, exposure: 4, chlorophyll: 0.2 };
  let cam: CameraState = { ...PRESETS.A!.cam };
  let shore = true;
  let time = 0;
  let lightBusy = false;

  const apply = (key: string) => {
    const p = PRESETS[key]!;
    s = { ...s, wind: p.wind };
    sun = { ...sun, sunElevation: p.sunElevation, sunAzimuth: p.sunAzimuth };
    cam = { ...p.cam };
    shore = p.shore;
    ($('wind') as HTMLInputElement).value = String(p.wind);
    ($('sun') as HTMLInputElement).value = String(p.sunElevation);
    syncLabels();
    document
      .querySelectorAll<HTMLButtonElement>('[data-scene]')
      .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.scene === key)));
    void refresh(true);
  };

  let bakeTimer = 0;
  async function refresh(bake: boolean) {
    if (lightBusy) {
      pendingRefresh = pendingRefresh || bake;
      pendingLight = true;
      return;
    }
    lightBusy = true;
    try {
      if (bake) await ocean.bake(s);
      await ocean.setLight(sun);
    } finally {
      lightBusy = false;
    }
    if (pendingLight) {
      const again = pendingRefresh;
      pendingLight = false;
      pendingRefresh = false;
      void refresh(again);
    }
  }
  let pendingLight = false;
  let pendingRefresh = false;

  const syncLabels = () => {
    $('wind-out').textContent = `${s.wind.toFixed(0)} m/s`;
    $('sun-out').textContent = `${((sun.sunElevation * 180) / Math.PI).toFixed(0)}°`;
  };

  document
    .querySelectorAll<HTMLButtonElement>('[data-scene]')
    .forEach((b) => b.addEventListener('click', () => apply(b.dataset.scene!)));
  $<HTMLInputElement>('wind').addEventListener('input', (e) => {
    s = { ...s, wind: Number((e.target as HTMLInputElement).value) };
    syncLabels();
    clearTimeout(bakeTimer);
    bakeTimer = window.setTimeout(() => void refresh(true), 150);
  });
  let sunTimer = 0;
  $<HTMLInputElement>('sun').addEventListener('input', (e) => {
    sun = {
      ...sun,
      sunElevation: Math.round(Number((e.target as HTMLInputElement).value) * 50) / 50,
    };
    syncLabels();
    clearTimeout(sunTimer);
    sunTimer = window.setTimeout(() => void refresh(false), 80);
  });

  let paused = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const pauseButton = $<HTMLButtonElement>('pause');
  const syncPause = () => {
    pauseButton.textContent = paused ? 'Play' : 'Pause';
    pauseButton.setAttribute('aria-pressed', String(paused));
  };
  pauseButton.addEventListener('click', () => {
    paused = !paused;
    syncPause();
  });
  syncPause();

  let cycle = false;
  const cycleButton = $<HTMLButtonElement>('cycle');
  cycleButton.addEventListener('click', () => {
    cycle = !cycle;
    cycleButton.setAttribute('aria-pressed', String(cycle));
  });

  document.querySelectorAll<HTMLButtonElement>('[data-scale]').forEach((b) =>
    b.addEventListener('click', () => {
      scale = Number(b.dataset.scale);
      resizeNow();
    }),
  );
  const syncScale = () =>
    document
      .querySelectorAll<HTMLButtonElement>('[data-scale]')
      .forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.scale) === scale)));
  const resizeNow = () => {
    const [w, h] = size();
    if (w === W && h === H) return syncScale();
    W = w;
    H = h;
    canvas.width = W;
    canvas.height = H;
    context.configure({ device: native, format, alphaMode: 'opaque' });
    ocean.resize(W, H);
    syncScale();
    sizes.length = 0;
  };
  const sizes: number[] = [];
  new ResizeObserver(() => resizeNow()).observe(canvas);

  let dragging = false;
  let lastX = 0;
  let lastY = 0;
  canvas.addEventListener('pointerdown', (e) => {
    dragging = true;
    lastX = e.clientX;
    lastY = e.clientY;
    canvas.setPointerCapture(e.pointerId);
    $('stage').classList.add('has-moved');
  });
  const release = () => (dragging = false);
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  canvas.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    cam.azimuth -= (e.clientX - lastX) * 0.006;
    if (e.pointerType !== 'touch')
      cam.elevation = Math.max(-0.02, Math.min(0.9, cam.elevation + (e.clientY - lastY) * 0.004));
    lastX = e.clientX;
    lastY = e.clientY;
  });
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      cam.radius = Math.max(8, Math.min(60, cam.radius * (1 + e.deltaY * 0.001)));
    },
    { passive: false },
  );

  $('status').textContent = 'Warming up the shore';
  const warmSeconds = Number(params.get('warm') ?? 10);
  time = await ocean.warm(s, sun, warmSeconds, 0.25, (done, total) => {
    $('status').textContent = `Warming up the shore ${done} of ${total}`;
  });
  apply(PRESETS[params.get('scene') ?? ''] ? params.get('scene')! : 'A');
  if (params.has('more')) ($('more') as HTMLDetailsElement).open = true;
  await refresh(true);
  $('stage').classList.add('is-ready');
  $('status').textContent = '';

  let visible = true;
  new IntersectionObserver((entries) => {
    visible = entries.some((en) => en.isIntersecting);
  }).observe($('stage'));

  const gpuTimes: number[] = [];
  let lastRender = performance.now();
  let lastReadout = 0;
  let inFlight = false;
  let frames = 0;
  const median = (xs: number[]) => {
    const a = [...xs].sort((x, y) => x - y);
    return a[Math.floor(a.length / 2)] ?? 0;
  };
  (window as unknown as { __demo: unknown }).__demo = {
    get frames() {
      return frames;
    },
    get gpuTimes() {
      return gpuTimes;
    },
    size: () => [W, H],
  };

  const tick = (now: number) => {
    requestAnimationFrame(tick);
    if (document.hidden || !visible || inFlight || lightBusy) return;
    if (now - lastRender < FRAME_MS - 1) return;
    const dt = Math.min(0.05, (now - lastRender) / 1000);
    lastRender = now;
    if (cycle) {
      const phase = (now / 1000 / 40) % 1;
      const next = Math.round((-0.05 + 1.35 * Math.sin(Math.PI * phase)) * 50) / 50;
      if (next !== sun.sunElevation) {
        sun = { ...sun, sunElevation: next };
        ($('sun') as HTMLInputElement).value = String(next);
        syncLabels();
        void refresh(false);
        return;
      }
    }
    if (!paused) time += dt;
    inFlight = true;
    const t0 = performance.now();
    ocean
      .frame(cam, sun, s, time, paused ? 0 : dt, shore && !paused)
      .submit()
      .then(
        () => {
          gpuTimes.push(performance.now() - t0);
          if (gpuTimes.length > 90) gpuTimes.shift();
          frames++;
          inFlight = false;
        },
        (e) => {
          inFlight = false;
          console.error((e as Error).stack ?? String(e));
          fail(`The GPU stopped drawing: ${(e as Error).message}`);
        },
      );
    if (now - lastReadout > 500 && gpuTimes.length > 0) {
      lastReadout = now;
      $('readout').textContent =
        `GPU ${median(gpuTimes).toFixed(1)} ms · ${W}×${H} · ${adapterName || 'adapter name not exposed'}`;
    }
  };
  syncScale();
  requestAnimationFrame(tick);
}

start().catch((e: Error & { fallback?: boolean }) => {
  if (e.fallback) showFallback(e.message);
  else fail(`This page hit an error: ${e.message}`);
});
addEventListener('error', (e) => fail(`This page hit an error: ${e.message}`));
addEventListener('unhandledrejection', (e) =>
  fail(`This page hit an error: ${(e.reason as Error)?.message ?? e.reason}`),
);
