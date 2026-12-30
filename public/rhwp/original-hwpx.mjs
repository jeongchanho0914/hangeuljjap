import {getStyleRisk} from './style-risk-state.mjs';

// This holds only the bytes originally opened for a known hidden-comment risk.
// It never represents an edited or recovered document and is never persisted.
let original = null;
const MAX_BYTES = 128 * 1024 * 1024;

export function clearOriginalHwpx() {
  if (original) original.bytes.fill(0);
  original = null;
}

export function captureOriginalHwpx(wasm, bytes, name, {recovered = false, untrusted = false} = {}) {
  clearOriginalHwpx();
  const risk = getStyleRisk(wasm);
  if (recovered || untrusted || risk.risk !== 'present' || !risk.reasons?.includes('hiddenComment') ||
      !Number.isSafeInteger(wasm?.documentGeneration) || !(bytes instanceof Uint8Array) ||
      bytes.byteLength === 0 || bytes.byteLength > MAX_BYTES) return false;
  let format;
  try { format = wasm.getSourceFormat(); } catch { return false; }
  if (format !== 'hwpx') return false;
  try {
    original = {wasm, generation: wasm.documentGeneration, bytes: new Uint8Array(bytes), name: String(name || '문서.hwpx')};
    return true;
  } catch { clearOriginalHwpx(); return false; }
}

export function discardStaleOriginalHwpx(wasm) {
  if (original && original.wasm === wasm && original.generation !== wasm?.documentGeneration) clearOriginalHwpx();
}

export function originalHwpxAvailable(wasm) {
  discardStaleOriginalHwpx(wasm);
  return !!original && original.wasm === wasm && original.generation === wasm?.documentGeneration;
}

export function syncOriginalHwpxMenu(wasm, documentLike = globalThis.document) {
  const item = documentLike?.querySelector?.('[data-cmd="file:download-opened-original"]');
  if (item) item.style.display = originalHwpxAvailable(wasm) ? '' : 'none';
}

function safeBase(name) {
  const file = name.split(/[\\/]/).pop().replace(/\.hwpx$/i, '').replace(/[\x00-\x1f\x7f<>:"|?*]/g, '_').replace(/[.\s]+$/g, '');
  return Array.from(file || '문서').slice(0, 80).join('') || '문서';
}

/** Called only by the explicit menu command; never marks the edited doc saved. */
export function downloadOpenedOriginalHwpx(wasm, {windowLike = globalThis.window, documentLike = globalThis.document, urlApi = globalThis.URL, cryptoLike = globalThis.crypto, BlobType = globalThis.Blob, schedule = globalThis.setTimeout, translate = null} = {}) {
  const message = (key, fallback) => typeof translate === 'function' ? translate(`command.file.downloadOriginal.${key}`) : fallback;
  if (!originalHwpxAvailable(wasm)) throw Error(message('unavailable', '열었을 때의 원본을 더 이상 사용할 수 없습니다.'));
  const snapshot = original;
  if (!windowLike.confirm(message('confirm', '이 파일은 문서를 열었을 때의 원본입니다. 현재 편집 내용은 들어 있지 않습니다.\n\n원본이 덮어쓰이지 않도록 다른 이름과 위치로 내려받아 주세요. 계속할까요?'))) return false;
  if (!originalHwpxAvailable(wasm) || original !== snapshot) throw Error(message('changed', '문서가 바뀌어 원본 내려받기를 취소했습니다.'));
  if (!cryptoLike?.getRandomValues) throw Error(message('random', '안전한 사본 이름을 만들 수 없습니다.'));
  const random = new Uint8Array(8); cryptoLike.getRandomValues(random);
  const suffix = Array.from(random, x => x.toString(16).padStart(2, '0')).join('');
  const blob = new BlobType([snapshot.bytes], {type: 'application/zip'});
  const href = urlApi.createObjectURL(blob);
  try {
    const link = documentLike.createElement('a');
    link.href = href;
    const label = safeBase(message('filenameSuffix', '열었을때-원본-편집내용없음'));
    link.download = `${safeBase(snapshot.name)}-${label}-${suffix}.hwpx`;
    if (!originalHwpxAvailable(wasm) || original !== snapshot) throw Error(message('changed', '문서가 바뀌어 원본 내려받기를 취소했습니다.'));
    link.click();
  } finally {
    try { schedule(() => urlApi.revokeObjectURL(href), 1000); }
    catch { urlApi.revokeObjectURL(href); }
  }
  return true;
}
