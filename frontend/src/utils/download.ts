/** 브라우저에서 Blob 을 파일로 저장한다. 서버를 거치지 않는다. */
export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.rel = 'noopener';
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  // 다운로드가 시작될 시간을 잠시 준 뒤 정리한다.
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/** Uint8Array 를 독립적인 ArrayBuffer 로 복사한다. (BlobPart 타입 호환용) */
export function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return buffer;
}
