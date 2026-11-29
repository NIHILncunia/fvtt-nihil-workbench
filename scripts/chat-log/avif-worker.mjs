// AVIF 인코딩 워커(2026-11-29): 채팅 로그 내보내기의 그림을 Foundry 탭을 멈추지 않고 AVIF로 바꾼다.
// 받는 메시지: { id, pixels: ArrayBuffer(RGBA), width, height, quality, speed }
// 보내는 메시지: { id, avif: ArrayBuffer } 또는 { id, error }
// 방식은 Created Gallery(MIT, heart11111)의 avif-worker.js를 따랐다.
import createEncoder from '../vendor/jsquash-avif/avif_enc.js';

// 인코더의 embind value_object가 요구하는 필드 전부(jSquash 2.1.1 meta.js 기본값).
const DEFAULTS = {
  quality: 50,
  qualityAlpha: -1,
  denoiseLevel: 0,
  tileColsLog2: 0,
  tileRowsLog2: 0,
  speed: 6,
  subsample: 1,
  chromaDeltaQ: false,
  sharpness: 0,
  tune: 0,
  enableSharpYUV: false,
  bitDepth: 8,
  lossless: false,
};

let encoder;
self.onmessage = async ({ data }) => {
  const { id, pixels, width, height, quality, speed } = data;
  try {
    encoder ||= createEncoder({ noInitialRun: true });
    const module = await encoder;
    const options = {
      ...DEFAULTS,
      quality: Number(quality ?? DEFAULTS.quality),
      speed: Number(speed ?? DEFAULTS.speed),
    };
    const output = module.encode(
      new Uint8Array(pixels),
      width,
      height,
      options,
    );
    if (!output) throw new Error('AVIF 인코딩 실패');
    const avif = output.slice().buffer;
    self.postMessage(
      { id, avif },
      [avif],
    );
  } catch (error) {
    self.postMessage({ id, error: String(error?.message ?? error) });
  }
};
