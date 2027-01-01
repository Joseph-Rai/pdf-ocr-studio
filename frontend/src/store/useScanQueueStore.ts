import { create } from 'zustand';
import i18n from '../i18n';
import { usePdfWorkflowStore, type WorkflowFile } from './usePdfWorkflowStore';
import {
  applyScanFilter,
  detectDocumentCorners,
  normalizeToA4,
  warpPerspective,
  type CornerDetectionResult,
  type DocCorners,
  type ScanFilterMode,
} from '../utils/docScan';
import { detectDocumentCornersSmart } from '../utils/docAligner';
import type { ModelProgress } from '../utils/modelLoader';
import { detectEdgeSkinMask } from '../utils/fingerMask';
import { inpaintWithLama } from '../utils/lamaInpaint';
import {
  dewarpWithUvdoc,
  getActiveUvdocProvider,
  isUvdocSessionReady,
  loadUvdocSession,
  UVDOC_MODEL_SIZE_BYTES,
  type UvdocProvider,
} from '../utils/uvdoc';

/**
 * 일괄 스캔 보정 큐 (순차 처리 · 동시 실행 수 1).
 *
 * - 라우트(`/upload` ↔ `/ocr` ↔ `/merge` ↔ `/complete` ↔ `/`)를 이동해도 작업이 이어지도록
 *   **모듈 레벨 단일 순차 루프**(한 번에 1장) + Zustand 스토어로 동작한다.
 * - 상태는 브라우저 메모리에만 둔다. `persist` 미들웨어 금지(localStorage · sessionStorage 저장 금지).
 * - 파이프라인: ① 원본(`originalFile ?? file`) → ② 기하 보정
 *   · `useUvdoc=true` + `usePerspective=true`: 원본 그대로 `UVDoc`(곡면 펴기 · 정규화 전) → 펴진 결과에서
 *     `DocAligner`(준비 시 AI, 아니면 0KB)로 4모서리 검출 → `warpPerspective` 4점 크롭(배경 제거 + A4 정규화).
 *     카메라 촬영본(`croppedSource`, 이미 사각 크롭)이어도 UVDoc 이 다시 휘어 놓으므로 같은 순서로 재크롭한다
 *     (`useUvdoc=false` + `croppedSource=true` 일 때만 재크롭 없이 `normalizeToA4` 만)
 *   · `useUvdoc=true` + `usePerspective=false`: `UVDoc`만(크롭 없이 A4 정규화)
 *   · `useUvdoc=false` + `usePerspective=true`: 4점 원근 보정(모델 · ORT 요청 0건 · 검출 실패 시 `normalizeToA4`)
 *   · `useUvdoc=false` + `usePerspective=false`: 크롭 없이 `normalizeToA4`만
 *   → ③ 손가락 자동 제거(removeFinger ON일 때 — 0KB 테두리 피부톤 마스크 감지, 마스크가 있는 장만 `LaMa` 패치 복원을
 *     지연 로딩 · 로드 실패 · 오프라인 · 추론 오류 시 0KB 종이색 복원으로 자동 폴백 · 마스크 0px인 장은 모델 요청 · 추론 없이 스킵)
 *     → ④ 그림자 제거 · 스캔 필터 → `usePdfWorkflowStore.replaceFile(id, 보정된 File)`
 *   (완료 즉시 중간 캔버스 메모리 해제).
 * - 개별 보정 모달(`ScanEnhanceModal`)과 같은 옵션 4종(기울기 보정 · 곡면 펴기 · 손가락 자동 제거 · 그림자 제거)과
 *   같은 필터(원본 · 컬러 · 그레이 · 흑백)를 같은 순서 · 같은 함수로 적용한다.
 * - 입력은 항상 **최초 컬러 원본**(`target.originalFile ?? target.file`)에서 시작한다 — 자동 그레이로 보정된 파일을 다시
 *   보정해도 컬러가 사라지지 않는다. 스캔 필터 `original`(원본)도 다른 필터와 같은 파이프라인을 탄다 —
 *   색감·명암 필터만 입히지 않고 선택한 기울기·곡면·손가락·그림자 보정은 그대로 적용한다
 *   (`applyScanFilter({ mode: 'original', removeShadow })` — 그림자 OFF 면 픽셀 그대로, ON 이면 조명 균일화만).
 *   모든 보정을 지우고 원본 파일로 되돌리려면 목록 선택 툴바의 `원본 되돌리기`(`restoreOriginalFiles`)를 쓴다.
 * - 기하 보정(4점 원근 · UVDoc) 결과는 표준 A4 비율(세로 210:297 · 가로 297:210)로 정규화된다.
 * - `useUvdoc === false`이면 UVDoc 세션을 준비하지 않으므로 모델 · ORT 요청이 0건이다.
 * - `removeFinger === false`이면 손가락 지우기 모델(`LaMa`) 요청이 0건이고, `removeFinger === true`여도 손가락 마스크가
 *   잡힌 장이 있을 때만 준비한다(0px인 장은 모델 요청 · 추론을 건너뛴다).
 * - 취소 시 진행 중인 모델 다운로드는 `AbortSignal` 로 즉시 중단하고, 남은 `pending` 항목은
 *   `canceled` 로 표시한다. 이미 시작한 한 장은 완료될 수 있다.
 */

export type ScanQueueItemStatus = 'pending' | 'processing' | 'done' | 'error' | 'canceled';

export interface ScanQueueItem {
  id: string;
  name: string;
  status: ScanQueueItemStatus;
  elapsedMs?: number;
  errorMessage?: string;
  /** removeFinger ON일 때 감지된 손가락 마스크 픽셀 수 (팽창 포함 · 0이면 정상 스킵) */
  fingerMaskPixels?: number;
  /** 이 항목을 큐에 넣을 때의 보정 옵션 스냅샷 (카메라 자동 보정 vs 별도 보정이 섞여도 서로 영향 없음) */
  options?: ScanQueueOptions;
}

export interface ScanQueueOptions {
  /** 기울기 보정 — 문서 모서리를 찾아 배경을 잘라 낸다(기본 true · 개별 보정 모달과 동일) */
  usePerspective: boolean;
  useUvdoc: boolean;
  removeFinger: boolean;
  filter: ScanFilterMode;
  removeShadow: boolean;
}

export interface ScanQueueState {
  isRunning: boolean;
  isCanceled: boolean;
  provider: UvdocProvider | null;
  modelProgress: ModelProgress | null;
  itemsById: Record<string, ScanQueueItem>;
  orderedIds: string[];
  completedCount: number;
  failedCount: number;
  currentId: string | null;
  /** 현재(마지막) 큐 실행에 쓰는 옵션 */
  options: ScanQueueOptions;
  /**
   * 카메라 스캔 직후 자동 적용되는 기본 보정 설정 (`⚙ 스캔 설정` 모달에서 수정).
   * 파일 첨부(`addFiles`)에는 적용하지 않고, `보정하기` 모달의 초기 체크값으로도 쓰인다.
   * 브라우저 메모리 전용 — `persist` 미들웨어 금지.
   */
  defaultOptions: ScanQueueOptions;
  /** 실측 최대 동시 처리 수 (순차 루프 검증용 — 항상 1) */
  peakConcurrency: number;
  enqueueBatch: (files: WorkflowFile[], options?: Partial<ScanQueueOptions>) => void;
  cancelBatch: () => void;
  /** 실패한 항목만 같은 옵션으로 다시 큐에 넣는다 (실패 배너의 `실패한 N장 다시 시도`) */
  retryFailed: () => void;
  dismissBar: () => void;
  setDefaultOptions: (partial: Partial<ScanQueueOptions>) => void;
  /** 끝난(완료 · 실패 · 취소) 항목의 배지를 지운다 — 원본 되돌리기로 보정이 풀린 타일의 상태 배지 정리용 */
  clearItems: (ids: string[]) => void;
}

export const SCAN_QUEUE_CONCURRENCY = 1;

export const DEFAULT_SCAN_QUEUE_OPTIONS: ScanQueueOptions = {
  // 기울기 보정은 개별 보정 모달과 같이 기본 ON — 문서 모서리를 찾아 배경을 잘라 낸다.
  usePerspective: true,
  // 곡면 펴기는 기본 OFF — 이미 반듯한 이미지(스크린샷 · 평면 스캔)가 찌그러지지 않도록
  // 사용자가 스캔 설정 · 보정하기 모달에서 직접 켤 때만 적용한다.
  useUvdoc: false,
  // 손가락 자동 제거는 기본 ON(2026-12-31) — 가장자리에 잡힌 손가락은 자동 마스크 감지 후 복원하고,
  // 손가락 마스크가 0px 인 장은 모델 요청 · 추론 없이 그대로 둔다.
  removeFinger: true,
  // 기본 · 추천 필터는 컬러 — 원본 색감(도장 · 빨간 글씨 · 사진)을 살린다.
  filter: 'color',
  removeShadow: true,
};

const MAX_WORK_SIDE = 2400;

/** 곡면 펴기 결과에서 모서리를 찾지 못했을 때 — 잘라 내지 않고 펴진 프레임 전체를 A4 로 (모달과 동일) */
const FULL_FRAME_CORNERS: DocCorners = {
  tl: { x: 0, y: 0 },
  tr: { x: 1, y: 0 },
  br: { x: 1, y: 1 },
  bl: { x: 0, y: 1 },
};

/**
 * 4모서리 검출 — `detectDocumentCornersSmart`(DocAligner 준비 시 AI, 아니면 0KB) 후
 * AI 가 문서를 찾지 못하면 0KB `detectDocumentCorners` 로 한 번 더 폴백한다(모달과 같은 순서).
 */
async function detectCornersForScan(canvas: HTMLCanvasElement): Promise<CornerDetectionResult | null> {
  try {
    const smart = await detectDocumentCornersSmart(canvas);
    if (smart) return smart;
  } catch {
    // 추론 오류 — 아래 0KB 폴백으로 다시 시도한다.
  }
  try {
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const imageData = ctx?.getImageData(0, 0, canvas.width, canvas.height);
    return imageData ? detectDocumentCorners(imageData) : null;
  } catch {
    return null;
  }
}

function createInitialScanQueueState(): Pick<
  ScanQueueState,
  | 'isRunning'
  | 'isCanceled'
  | 'provider'
  | 'modelProgress'
  | 'itemsById'
  | 'orderedIds'
  | 'completedCount'
  | 'failedCount'
  | 'currentId'
  | 'options'
  | 'defaultOptions'
  | 'peakConcurrency'
> {
  return {
    isRunning: false,
    isCanceled: false,
    provider: null,
    modelProgress: null,
    itemsById: {},
    orderedIds: [],
    completedCount: 0,
    failedCount: 0,
    currentId: null,
    options: { ...DEFAULT_SCAN_QUEUE_OPTIONS },
    defaultOptions: { ...DEFAULT_SCAN_QUEUE_OPTIONS },
    peakConcurrency: 0,
  };
}

/** 모듈 레벨 단일 순차 루프 상태 (스토어 밖 — 라우트 이동 · 재렌더링과 무관하게 유지) */
let loopActive = false;
let cancelRequested = false;
let abortController: AbortController | null = null;
let inFlightCount = 0;

function isAbortError(error: unknown): boolean {
  return (error as { name?: string } | null)?.name === 'AbortError';
}

function releaseCanvas(canvas: HTMLCanvasElement | null): void {
  if (!canvas) return;
  // 캔버스 백킹 스토어를 즉시 비워 메모리를 해제한다.
  canvas.width = 0;
  canvas.height = 0;
}

function fileToCanvas(file: File, maxSide: number): Promise<HTMLCanvasElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      URL.revokeObjectURL(url);
    };
    const image = new Image();
    image.onload = () => {
      try {
        const naturalW = image.naturalWidth;
        const naturalH = image.naturalHeight;
        if (!naturalW || !naturalH) throw new Error(i18n.t('scan.enhance.loadSize'));
        const scale = Math.min(1, maxSide / Math.max(naturalW, naturalH));
        const width = Math.max(1, Math.round(naturalW * scale));
        const height = Math.max(1, Math.round(naturalH * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) throw new Error(i18n.t('scan.enhance.noCanvas'));
        ctx.drawImage(image, 0, 0, width, height);
        release();
        resolve(canvas);
      } catch (error) {
        release();
        reject(error);
      }
    };
    image.onerror = () => {
      release();
      reject(new Error(i18n.t('scan.enhance.loadFailed')));
    };
    image.src = url;
  });
}

function canvasToJpegBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error(i18n.t('scan.enhance.saveFailed')));
      },
      'image/jpeg',
      0.92,
    );
  });
}

/**
 * 이미지 1장 보정 파이프라인.
 * ① 원본 → ② 기하 보정(UVDoc → 4모서리 크롭 또는 4점 원근) → ③ 손가락 자동 제거(선택) → ④ 그림자 제거 · 스캔 필터
 * → 1층 baseFile(필터 · 그림자 전 컬러본) + file(최종본) + lastScanOptions 스냅샷을 replaceFile 로 함께 저장한다.
 * 반환값은 실제 사용된 UVDoc 백엔드(사용하지 않았으면 null)와
 * 손가락 마스크 픽셀 수(removeFinger OFF 또는 미감지면 null).
 */
async function processScanQueueItem(
  itemId: string,
  options: ScanQueueOptions,
  signal?: AbortSignal,
): Promise<{ provider: UvdocProvider | null; fingerMaskPixels: number | null }> {
  const workflow = usePdfWorkflowStore.getState();
  const target = workflow.files.find((file) => file.id === itemId);
  if (!target) throw new Error(i18n.t('scanq.fileGone'));
  if (target.kind !== 'image') throw new Error(i18n.t('scanq.onlyImages'));

  // 입력은 항상 최초 컬러 원본 — 보정본(file)이 아니라 originalFile 에서 다시 시작한다.
  const sourceFile = target.originalFile ?? target.file;

  let sourceCanvas: HTMLCanvasElement | null = null;
  let geomCanvas: HTMLCanvasElement | null = null;
  let cleanedCanvas: HTMLCanvasElement | null = null;
  let filteredCanvas: HTMLCanvasElement | null = null;
  let dewarpedCanvas: HTMLCanvasElement | null = null;
  try {
    // ① 원본
    sourceCanvas = await fileToCanvas(sourceFile, MAX_WORK_SIDE);

    // ② 기하 보정 — 개별 보정 모달과 같은 4가지 조합으로 맞춘다
    //   · 곡면+기울기  : UVDoc(정규화 전) → 펴진 결과에서 4모서리 검출 → warpPerspective 4점 크롭(A4 정규화)
    //   · 곡면만       : UVDoc(normalizeA4:true) 만
    //   · 기울기만     : 원본에서 4모서리 검출 → warpPerspective(검출 실패 시 normalizeToA4)
    //   · 둘 다 OFF    : 크롭 없이 normalizeToA4 만
    //   (모든 결과 캔버스는 표준 A4 비율로 정규화된다)
    // 카메라 촬영 순간 이미 사각 크롭된 스캔본(`croppedSource`)은 다시 자르지 않는다 — 테두리 그대로 A4 만 맞춘다.
    // 단, 곡면 펴기(`useUvdoc`)를 켜면 UVDoc 이 이미지를 다시 휘어 놓으므로 펴진 결과에서 4모서리 검출 · 크롭을
    // 다시 해야 한다(개별 보정 모달과 같은 순서 · 같은 결과). `useUvdoc=false` 이면 기존대로 재크롭하지 않는다.
    const alreadyCropped = target.croppedSource === true;
    const cropWanted = options.usePerspective && (!alreadyCropped || options.useUvdoc);
    let provider: UvdocProvider | null = null;
    if (options.useUvdoc) {
      const session = await loadUvdocSession({});
      if (!cropWanted) {
        // 곡면 펴기만 — 크롭 없이 UVDoc 결과를 A4 로 정규화해 그대로 쓴다.
        const result = await dewarpWithUvdoc(sourceCanvas, session, { normalizeA4: true });
        provider = result.provider;
        geomCanvas = result.canvas;
      } else {
        // 정규화 전 펴진 캔버스로 받아 뒤이은 4점 크롭이 A4 정규화까지 한 번에 한다(이중 A4 정규화 · 이중 리샘플 방지).
        const result = await dewarpWithUvdoc(sourceCanvas, session, { normalizeA4: false });
        provider = result.provider;
        dewarpedCanvas = result.canvas;
        const dewarpedDetection = await detectCornersForScan(dewarpedCanvas);
        // 모달과 동일 — 검출 실패 시 전체 프레임을 4점 크롭으로 A4 정규화한다.
        geomCanvas = dewarpedDetection
          ? warpPerspective(dewarpedCanvas, dewarpedDetection.corners, MAX_WORK_SIDE)
          : warpPerspective(dewarpedCanvas, FULL_FRAME_CORNERS, MAX_WORK_SIDE);
      }
    } else if (cropWanted) {
      // 카메라에서 정밀 테두리 인식을 이미 준비한 경우에만 재사용한다(새 다운로드 · 30MB UVDoc 요청은 없다).
      const detection = await detectCornersForScan(sourceCanvas);
      geomCanvas = detection
        ? warpPerspective(sourceCanvas, detection.corners, MAX_WORK_SIDE)
        : normalizeToA4(sourceCanvas);
    } else {
      // 기울기 보정 OFF 또는 이미 사각 스캔된 기본본 — 크롭 없이 A4 비율로만 맞춘다.
      geomCanvas = normalizeToA4(sourceCanvas);
    }

    // ③ 손가락 자동 제거 (기하 보정본 기준) — 감지 픽셀 0이면 정상 스킵(모델 요청·추론 0건)
    let fingerMaskPixels: number | null = null;
    let inpainted = false;
    if (options.removeFinger) {
      const geomCtx = geomCanvas.getContext('2d', { willReadFrequently: true });
      const geomImage = geomCtx?.getImageData(0, 0, geomCanvas.width, geomCanvas.height);
      const maskResult = geomImage ? detectEdgeSkinMask(geomImage, { borderRatio: 0.14 }) : null;
      fingerMaskPixels = maskResult ? maskResult.pixelCount : 0;
      if (maskResult && maskResult.pixelCount > 0) {
        try {
          const result = await inpaintWithLama(
            geomCanvas,
            maskResult.mask,
            (progress) => {
              if (progress.phase === 'running') {
                // 실제 추론 단계 — '스캔 보정 중 (i / total · %)’ 진행 바로 넘긴다.
                useScanQueueStore.setState({ modelProgress: null });
              } else if (progress.phase !== 'ready') {
                useScanQueueStore.setState({ modelProgress: { ...progress, model: 'lama' } });
              }
            },
            signal,
          );
          if (signal?.aborted) throw new DOMException(i18n.t('scanq.canceledShort'), 'AbortError');
          cleanedCanvas = result.canvas;
          inpainted = true;
          // 인페인팅 결과로 교체한 뒤 기존 기하 보정 캔버스는 즉시 메모리 해제
          releaseCanvas(geomCanvas);
          geomCanvas = cleanedCanvas;
          cleanedCanvas = null;
          console.info('[scan-queue] 손가락 자동 제거 적용', {
            file: sourceFile.name,
            maskPixels: fingerMaskPixels,
            usedHighQuality: result.usedLama,
            provider: result.provider,
            patch: result.patch,
            loadMs: Math.round(result.loadMs),
            inferenceMs: Math.round(result.inferenceMs),
            elapsedMs: Math.round(result.elapsedMs),
            fallbackReason: result.fallbackReason,
          });
        } finally {
          useScanQueueStore.setState({ modelProgress: null });
        }
      } else {
        // 조용한 스킵 방지 — 왜 아무것도 지우지 않았는지 로그를 남긴다(오류 아님 · 진단용 info).
        console.info('[scan-queue] 손가락 자동 제거: 테두리에서 손가락을 찾지 못해 그대로 둡니다.', {
          file: sourceFile.name,
          maskPixels: fingerMaskPixels,
          components: maskResult?.components ?? 0,
          size: [geomCanvas.width, geomCanvas.height],
        });
      }
    }

    // ④ 그림자 제거 · 스캔 필터 — 그 전에 **1층 baseFile**(기울기 · 곡면 · 손가락 지우기까지 끝난
    //    필터 · 그림자 전 컬러본)을 JPEG 로 저장해 둔다. 보정 모달을 다시 열면 이 파일 + lastScanOptions 로
    //    즉시 열려 재추론(LaMa · UVDoc · DocAligner) 0회 · 필터만 바꿀 때도 이 캔버스에 필터만 다시 입힌다.
    const baseName = sourceFile.name.replace(/\.[^.]+$/, '') || 'scan';
    const baseBlob = await canvasToJpegBlob(geomCanvas);
    const baseFile = new File([baseBlob], `${baseName}_${i18n.t('scan.enhance.baseSuffix')}.jpg`, {
      type: 'image/jpeg',
    });
    filteredCanvas = applyScanFilter(geomCanvas, {
      mode: options.filter,
      removeShadow: options.removeShadow,
    });
    const blob = await canvasToJpegBlob(filteredCanvas);
    const enhanced = new File([blob], `${baseName}_${i18n.t('scan.enhance.enhancedSuffix')}.jpg`, {
      type: 'image/jpeg',
    });
    const replaced = await usePdfWorkflowStore.getState().replaceFile(itemId, enhanced, {
      baseFile,
      lastScanOptions: {
        usePerspective: options.usePerspective,
        useUvdoc: options.useUvdoc,
        removeShadow: options.removeShadow,
        filter: options.filter,
        inpainted,
      },
    });
    if (!replaced) throw new Error(i18n.t('scanq.fileGone'));
    return { provider, fingerMaskPixels };
  } finally {
    // 완료 즉시 중간 캔버스 메모리 해제
    releaseCanvas(sourceCanvas);
    releaseCanvas(geomCanvas);
    releaseCanvas(cleanedCanvas);
    releaseCanvas(filteredCanvas);
    releaseCanvas(dewarpedCanvas);
  }
}

function failPendingItems(message: string): void {
  useScanQueueStore.setState((state) => {
    const items = { ...state.itemsById };
    let failed = 0;
    for (const id of state.orderedIds) {
      if (items[id]?.status === 'pending') {
        items[id] = { ...items[id], status: 'error', errorMessage: message };
        failed += 1;
      }
    }
    return { itemsById: items, failedCount: state.failedCount + failed };
  });
}

function finalizeLoop(): void {
  const wasCanceled = cancelRequested;
  cancelRequested = false;
  abortController = null;
  inFlightCount = 0;
  useScanQueueStore.setState((state) => {
    const items = { ...state.itemsById };
    if (wasCanceled) {
      for (const id of state.orderedIds) {
        if (items[id]?.status === 'pending') {
          items[id] = { ...items[id], status: 'canceled' };
        }
      }
    }
    return {
      isRunning: false,
      isCanceled: wasCanceled,
      currentId: null,
      modelProgress: null,
      itemsById: items,
      provider: state.options.useUvdoc
        ? (getActiveUvdocProvider() ?? state.provider)
        : null,
    };
  });
}

async function runLoop(): Promise<void> {
  const store = useScanQueueStore;
  for (;;) {
    const state = store.getState();
    if (cancelRequested) break;

    const nextId = state.orderedIds.find((id) => state.itemsById[id]?.status === 'pending');
    if (!nextId) break;
    // 항목마다 큐에 넣을 때의 옵션 스냅샷을 쓴다(없으면 스토어의 현재 옵션).
    const nextOptions = state.itemsById[nextId]?.options ?? state.options;

    // 1) UVDoc 모델 준비(첫 1회 다운로드) — 진행률 + 취소
    if (nextOptions.useUvdoc && !isUvdocSessionReady()) {
      const controller = new AbortController();
      abortController = controller;
      store.setState({
        modelProgress: {
          percent: 0,
          loadedBytes: 0,
          totalBytes: UVDOC_MODEL_SIZE_BYTES,
          phase: 'checking',
          model: 'uvdoc',
        },
      });
      try {
        await loadUvdocSession({
          signal: controller.signal,
          onProgress: (progress) => {
            if (abortController === controller) {
              store.setState({ modelProgress: { ...progress, model: 'uvdoc' } });
            }
          },
        });
      } catch (error) {
        if (abortController === controller) abortController = null;
        store.setState({ modelProgress: null });
        if (cancelRequested || isAbortError(error)) break;
        failPendingItems(i18n.t('scanq.uvdocPrepareFailed'));
        break;
      }
      if (abortController === controller) abortController = null;
      store.setState({ modelProgress: null, provider: getActiveUvdocProvider() });
      if (cancelRequested) break;
    }

    const currentState = store.getState();
    const item = currentState.itemsById[nextId];
    if (!item || item.status !== 'pending') continue;
    const itemOptions = item.options ?? currentState.options;
    // 항목 처리 중 취소(고화질 복원 모델 다운로드 등)를 즉시 중단할 컨트롤러
    const itemController = new AbortController();
    abortController = itemController;

    // 동시 실행 수는 항상 1 — 한 장이 끝나야 다음 장을 시작한다.
    inFlightCount += 1;
    store.setState((s) => ({
      currentId: nextId,
      peakConcurrency: Math.max(s.peakConcurrency, inFlightCount),
      provider: itemOptions.useUvdoc ? (getActiveUvdocProvider() ?? s.provider) : null,
      itemsById: {
        ...s.itemsById,
        [nextId]: {
          ...(s.itemsById[nextId] ?? item),
          status: 'processing',
          errorMessage: undefined,
        },
      },
    }));

    const startedAt = performance.now();
    try {
      const result = await processScanQueueItem(nextId, itemOptions, itemController.signal);
      if (abortController === itemController) abortController = null;
      const elapsedMs = Math.round(performance.now() - startedAt);
      inFlightCount = Math.max(0, inFlightCount - 1);
      store.setState((s) => {
        const existing = s.itemsById[nextId] ?? item;
        return {
          itemsById: {
            ...s.itemsById,
            [nextId]: {
              ...existing,
              status: 'done',
              elapsedMs,
              fingerMaskPixels: result.fingerMaskPixels ?? existing.fingerMaskPixels,
            },
          },
          completedCount: s.completedCount + 1,
          provider: itemOptions.useUvdoc
            ? (result.provider ?? getActiveUvdocProvider() ?? s.provider)
            : null,
          currentId: s.currentId === nextId ? null : s.currentId,
        };
      });
    } catch (error) {
      if (abortController === itemController) abortController = null;
      store.setState({ modelProgress: null });
      inFlightCount = Math.max(0, inFlightCount - 1);
      if (cancelRequested && isAbortError(error)) {
        // 취소로 중단된 항목 — 오류가 아니라 '취소됨'으로 남기고 루프를 빠져나간다.
        store.setState((s) => {
          const existing = s.itemsById[nextId] ?? item;
          return {
            itemsById: {
              ...s.itemsById,
              [nextId]: { ...existing, status: 'canceled' },
            },
            currentId: s.currentId === nextId ? null : s.currentId,
          };
        });
        break;
      }
      const message =
        error instanceof Error && error.message ? error.message : i18n.t('scanq.enhanceFailed');
      store.setState((s) => {
        const existing = s.itemsById[nextId] ?? item;
        return {
          itemsById: {
            ...s.itemsById,
            [nextId]: { ...existing, status: 'error', errorMessage: message },
          },
          failedCount: s.failedCount + 1,
          currentId: s.currentId === nextId ? null : s.currentId,
        };
      });
    } finally {
      if (abortController === itemController) abortController = null;
    }
  }
  finalizeLoop();
}

function startLoop(): void {
  if (loopActive) return;
  loopActive = true;
  void runLoop()
    .catch((error: unknown) => {
      console.warn('[scan-queue] 일괄 스캔 보정 루프 오류', error);
      finalizeLoop();
    })
    .finally(() => {
      loopActive = false;
      const state = useScanQueueStore.getState();
      if (
        state.isRunning &&
        !cancelRequested &&
        state.orderedIds.some((id) => state.itemsById[id]?.status === 'pending')
      ) {
        startLoop();
      }
    });
}

export const useScanQueueStore = create<ScanQueueState>()((set, get) => ({
  ...createInitialScanQueueState(),

  enqueueBatch: (files, options) => {
    const targets = files.filter((file) => file.kind === 'image');
    if (targets.length === 0) return;
    cancelRequested = false;
    set((state) => {
      const effectiveOptions: ScanQueueOptions = { ...state.options, ...options };
      const nextItems = { ...state.itemsById };
      const nextOrder = [...state.orderedIds];
      for (const file of targets) {
        if (!nextOrder.includes(file.id)) nextOrder.push(file.id);
        nextItems[file.id] = {
          id: file.id,
          name: file.file.name,
          status: 'pending',
          options: { ...effectiveOptions },
        };
      }
      let completedCount = 0;
      let failedCount = 0;
      for (const id of nextOrder) {
        const status = nextItems[id]?.status;
        if (status === 'done') completedCount += 1;
        else if (status === 'error') failedCount += 1;
      }
      return {
        itemsById: nextItems,
        orderedIds: nextOrder,
        isRunning: true,
        isCanceled: false,
        completedCount,
        failedCount,
        options: effectiveOptions,
        provider: effectiveOptions.useUvdoc ? state.provider : null,
      };
    });
    startLoop();
  },

  cancelBatch: () => {
    const state = get();
    if (!state.isRunning) return;
    cancelRequested = true;
    const controller = abortController;
    abortController = null;
    // 진행 중인 모델 다운로드가 있으면 즉시 중단한다.
    controller?.abort();
    set((s) => {
      const items = { ...s.itemsById };
      for (const id of s.orderedIds) {
        if (items[id]?.status === 'pending') {
          items[id] = { ...items[id], status: 'canceled' };
        }
      }
      return { itemsById: items, isCanceled: true };
    });
  },

  retryFailed: () => {
    const state = get();
    if (state.isRunning) return;
    const failedIds = state.orderedIds.filter((id) => state.itemsById[id]?.status === 'error');
    if (failedIds.length === 0) return;
    cancelRequested = false;
    set((s) => {
      const itemsById = { ...s.itemsById };
      for (const id of failedIds) {
        const item = itemsById[id];
        if (!item) continue;
        itemsById[id] = { ...item, status: 'pending', errorMessage: undefined };
      }
      let completedCount = 0;
      let failedCount = 0;
      for (const id of s.orderedIds) {
        const status = itemsById[id]?.status;
        if (status === 'done') completedCount += 1;
        else if (status === 'error') failedCount += 1;
      }
      return { itemsById, completedCount, failedCount, isRunning: true, isCanceled: false };
    });
    // 이전 루프의 finally 가 loopActive 를 내린 뒤에 시작한다.
    window.setTimeout(() => startLoop(), 0);
  },

  dismissBar: () => {
    if (get().isRunning) return;
    cancelRequested = false;
    // 기본 스캔 설정(defaultOptions)은 진행 바를 닫아도 유지한다.
    set((state) => ({ ...createInitialScanQueueState(), defaultOptions: state.defaultOptions }));
  },

  setDefaultOptions: (partial) => {
    set((state) => ({ defaultOptions: { ...state.defaultOptions, ...partial } }));
  },

  clearItems: (ids) => {
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    set((state) => {
      // 아직 대기·처리 중인 항목은 큐가 다루므로 건드리지 않고, 끝난 항목만 지운다.
      const removed = new Set<string>();
      for (const id of idSet) {
        const item = state.itemsById[id];
        if (!item) continue;
        if (item.status === 'pending' || item.status === 'processing') continue;
        removed.add(id);
      }
      if (removed.size === 0) return state;
      const itemsById: Record<string, ScanQueueItem> = {};
      const orderedIds: string[] = [];
      let completedCount = 0;
      let failedCount = 0;
      for (const id of state.orderedIds) {
        if (removed.has(id)) continue;
        const item = state.itemsById[id];
        if (!item) continue;
        orderedIds.push(id);
        itemsById[id] = item;
        if (item.status === 'done') completedCount += 1;
        else if (item.status === 'error') failedCount += 1;
      }
      for (const id of Object.keys(state.itemsById)) {
        if (removed.has(id) || itemsById[id]) continue;
        itemsById[id] = state.itemsById[id];
      }
      return { itemsById, orderedIds, completedCount, failedCount };
    });
  },
}));
