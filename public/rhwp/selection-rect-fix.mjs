// Restrict compensation to a reproducible shape: a same-paragraph selection
// beginning at offset zero, where the engine returns a rect left of the caret.
export function clampLeadingSelection(rects, caret, startPara, startOffset, endPara, endOffset) {
  if (startOffset !== 0 || startPara !== endPara || endOffset <= startOffset || !Array.isArray(rects) || !caret) return rects;
  if (!Number.isFinite(caret.x) || !Number.isFinite(caret.y) || !Number.isFinite(caret.height)) return rects;
  const midY = caret.y + caret.height / 2;
  const index = rects.findIndex(r => r && r.pageIndex === caret.pageIndex && Number.isFinite(r.x) && Number.isFinite(r.y) && Number.isFinite(r.width) && Number.isFinite(r.height) && r.width > 0 && midY >= r.y - 2 && midY <= r.y + r.height + 2 && caret.x > r.x + .5 && caret.x < r.x + r.width - .01);
  if (index < 0) return rects;
  const rect = rects[index];
  const copy = rects.slice();
  copy[index] = {...rect, x: caret.x, width: rect.x + rect.width - caret.x};
  return copy;
}
