// 그림 인코딩(2026-11-29): 캔버스를 AVIF로 바꾸고, AVIF를 못 쓰면 WebP로 바꾼다.
// Chromium은 AVIF를 보여 주지만 캔버스로 쓰지는 못하므로 jSquash(libavif) 인코더를 모듈 워커에서 돌린다.
// 같은 결과는 HTML에 한 번만 넣는다(document.mjs). 방식은 Created Gallery(MIT, heart11111)의 내보내기를 따랐다.

export const AVIF_QUALITY = 50;
export const AVIF_SPEED = 6;
export const WEBP_QUALITY = 0.86;

/** AVIF 워커 묶음. 하나라도 실패하면 이후 요청은 바로 실패하고 부른 쪽이 WebP로 넘어간다. */
export function createAvifPool(size = defaultWorkerCount()) {
  const workers = [];
  const pending = new Map();
  let nextId = 0;
  let turn = 0;
  let broken = null;
  const fail = (error) => {
    broken = broken ?? error;
    for (const { reject } of pending.values()) reject(broken);
    pending.clear();
  };
  const pick = () => {
    if (workers.length < size) {
      const worker = new Worker(
        new URL('./avif-worker.mjs', import.meta.url),
        { type: 'module' },
      );
      worker.onmessage = ({ data }) => {
        const job = pending.get(data.id);
        if (!job) return;
        pending.delete(data.id);
        if (data.error) job.reject(new Error(data.error));
        else job.resolve(new Blob([data.avif], { type: 'image/avif' }));
      };
      worker.onerror = (event) => {
        event.preventDefault?.();
        fail(new Error(event.message || 'AVIF 워커 실패'));
      };
      workers.push(worker);
      return worker;
    }
    turn = (turn + 1) % workers.length;
    return workers[turn];
  };
  return {
    encode(
      imageData,
      quality = AVIF_QUALITY,
      speed = AVIF_SPEED,
    ) {
      if (broken) return Promise.reject(broken);
      const id = nextId;
      nextId += 1;
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject });
        const pixels = imageData.data.buffer;
        pick().postMessage(
          { id, pixels, width: imageData.width, height: imageData.height, quality, speed },
          [pixels],
        );
      });
    },
    close() {
      for (const worker of workers) worker.terminate();
      workers.length = 0;
    },
  };
}

function defaultWorkerCount() {
  const cores = Number(globalThis.navigator?.hardwareConcurrency) || 4;
  return Math.max(1, Math.min(4, cores - 1));
}

/** 이 환경에서 AVIF 워커를 쓸 수 있으면 묶음을, 아니면 null. */
export function openAvifPool() {
  if (typeof globalThis.Worker !== 'function') return null;
  try {
    return createAvifPool();
  } catch {
    return null;
  }
}

function canvasToBlob(
  canvas,
  type,
  quality,
) {
  return new Promise((resolve) => canvas.toBlob(
    resolve,
    type,
    quality,
  ));
}

/**
 * 캔버스를 그림 Blob으로. avif 묶음이 있으면 AVIF, 실패하거나 없으면 WebP.
 * 결과: { blob, format } 또는 null.
 */
export async function encodeCanvas(
  canvas,
  { avif = null, webpQuality = WEBP_QUALITY } = {},
) {
  if (avif) {
    try {
      const context = canvas.getContext('2d');
      const pixels = context.getImageData(
        0,
        0,
        canvas.width,
        canvas.height,
      );
      return { blob: await avif.encode(pixels), format: 'avif' };
    } catch (error) {
      console.warn('nihil-compendium-module | AVIF 인코딩 실패, WebP로 넣습니다.', error);
    }
  }
  const webp = await canvasToBlob(
    canvas,
    'image/webp',
    webpQuality,
  );
  if (!webp) return null;
  return { blob: webp, format: 'webp' };
}
