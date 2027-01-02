import type { LandingContent } from '../../types';

/** `/pdf-ocr/` — 무료 PDF OCR 변환 전용 랜딩 (한국어) */
export const pdfOcrLanding: LandingContent = {
  id: 'pdfOcr',
  metaTitle: '무료 PDF OCR 변환 – PDF 한글 OCR·검색 가능한 PDF 저장 | Oxstone PDF OCR',
  metaDescription:
    '스캔 PDF·이미지 속 글자를 인식해 검색·복사가 되는 PDF와 TXT로 저장하는 무료 PDF OCR. PDF 한글 OCR을 서버 전송 없이 브라우저에서 바로 처리하고, 잘못 읽은 글자는 이미지 위에서 직접 고칩니다.',
  badge: '무료 PDF OCR · 로그인 없이',
  h1: '무료 **PDF OCR** 변환, 서버 전송 없이 브라우저에서',
  intro:
    '스캔 PDF·이미지 속 글자를 인식해 검색 가능한 PDF와 TXT로 저장하는 무료 PDF OCR 도구입니다. PDF 한글 OCR과 이미지 → PDF 변환까지 서버 전송 없이 브라우저 안에서 바로 처리하고, 잘못 읽은 글자는 이미지 위 편집기에서 직접 고칩니다.',
  chips: ['서버 전송 없음', '이미지 위 오버레이 편집', '촬영 자동 보정'],
  ctaPrimary: '무료 PDF OCR 시작하기',
  ctaNote: '로그인·설치 없음 · 파일은 서버로 전송되지 않습니다',
  howToHeading: 'PDF OCR 변환, 3단계로 끝내기',
  howToIntro:
    '스캔 PDF나 이미지를 고르고, 인식 방식을 선택한 뒤 검색 가능한 PDF와 TXT로 저장합니다. 텍스트 인식은 선택 사항이라 PDF 병합만 해도 됩니다.',
  steps: [
    {
      title: 'PDF·이미지 첨부',
      text: '스캔 PDF나 PNG·JPG·WEBP 이미지를 고르거나, 카메라로 문서를 촬영해 바로 추가합니다.',
    },
    {
      title: '텍스트 인식',
      text: '무료 PDF OCR은 API 키 없이 브라우저에서 바로, 손글씨·복잡한 양식은 내 Google API 키로 인식합니다.',
    },
    {
      title: '검색 가능한 PDF·TXT 저장',
      text: '잘못 읽은 글자는 이미지 위에서 고치고, 결과는 검색·복사가 되는 PDF와 .txt로 내려받습니다.',
    },
  ],
  screenshotsHeading: '인식 결과는 이미지 위에서 바로 고칩니다',
  screenshots: [
    {
      src: '/guide/overlay/01-overlay-editor.webp',
      alt: '이미지 위 오버레이 편집기 — 원본 이미지 위에 줄마다 흰색 텍스트 박스가 올라간 화면',
      caption: '기본 400% 확대 — 줄마다 원래 위치에 맞춘 박스를 눌러 바로 고칩니다.',
    },
    {
      src: '/guide/overlay/02-select-controls.webp',
      alt: '선택한 박스의 글씨 크기·높이·삭제 조절 바가 나타난 편집기 화면',
      caption: '박스를 옮기고 크기와 글씨(50~300%)를 맞춥니다.',
    },
  ],
  factsHeading: '실측 수치로 보는 무료 PDF OCR',
  facts: [
    { label: '한영 혼용 5줄 문서 인식', value: '5/5줄 일치 · 918ms' },
    { label: '첫 실행 모델 다운로드(검출 4.8MB + 한국어 인식)', value: '약 17.4MB · 2,398ms' },
    { label: '2단 문서 자동 분리', value: '66줄 · 66박스' },
    { label: '무료 인식 언어', value: '40개 언어(한국어 포함)' },
  ],
  factsNote: '2027-01-02 자체 측정값이며, 기기와 네트워크에 따라 달라질 수 있습니다.',
  faqHeading: 'PDF OCR 자주 묻는 질문',
  faq: [
    {
      question: 'PDF OCR 변환은 정말 무료인가요?',
      answer:
        '네. 무료 PDF OCR은 API 키·로그인·워터마크 없이 개수와 용량 제한 없이 쓸 수 있습니다. 변환과 무료 인식은 전부 브라우저 안에서 처리되어 파일이 서버로 전송되지 않습니다. 손글씨·대량 문서에 쓰는 Google API 방식만 내 Google Cloud 계정으로 월 1,000페이지까지 무료이고, 이후에는 1,000페이지당 $1.50입니다.',
    },
    {
      question: 'PDF 한글 OCR도 되나요?',
      answer:
        '네. 무료 인식에서 한국어를 고르면 한글 인쇄체를 영어 글자와 함께 읽습니다. 인식 언어는 검색 가능한 콤보 하나에서 하나만 고르며, 한국어와 일본어처럼 여러 언어가 섞인 문서는 Google API 방식을 권합니다.',
    },
    {
      question: '어떤 파일을 넣을 수 있나요?',
      answer:
        '스캔 PDF와 PNG·JPG·WEBP 이미지를 지원하며, 카메라로 찍은 문서는 기울기·곡면·손가락·그림자를 자동으로 보정한 뒤 인식합니다. 파일 개수와 용량 제한은 없습니다.',
    },
    {
      question: '무료 PDF OCR은 얼마나 걸리나요?',
      answer:
        '한영 혼용 5줄 문서를 한영 인식 모델로 읽는 데 918ms가 걸렸고, 첫 실행에는 검출 4.8MB와 한국어 인식 모델을 합쳐 약 17.4MB를 내려받는 동안 2,398ms가 걸렸습니다. 무료 인식은 한 장씩 순서대로 처리하므로 페이지가 많은 문서는 장당 몇 초 이상 걸릴 수 있습니다.',
    },
    {
      question: '잘못 읽은 글자는 어떻게 고치나요?',
      answer:
        '인식이 끝나면 이미지 위 오버레이 편집기에서 틀린 줄의 박스를 눌러 글자를 고치고, 박스를 0.8초 꾹 눌러 옮기거나 크기와 글씨(50~300%)를 조절할 수 있습니다. 원문 보기를 누르고 있는 동안 원본 글자와 바로 대조할 수 있고, 수정한 내용은 검색 가능한 PDF와 .txt에 그대로 반영됩니다.',
    },
    {
      question: '손글씨나 복잡한 표도 인식되나요?',
      answer:
        '무료 인식은 인쇄체 위주라 손글씨와 표·도장이 섞인 복잡한 양식은 정확도가 떨어집니다. 이런 문서는 Google API 방식을 쓰면 인쇄체와 손글씨를 함께 인식하고 언어도 자동으로 감지합니다.',
    },
    {
      question: '2단으로 된 문서도 순서대로 읽나요?',
      answer:
        '네. 세로 빈칸을 기준으로 2단 문서를 자동으로 나눠 왼쪽 단을 위에서 아래로 읽은 뒤 오른쪽 단을 읽습니다. 2단 안내문 66줄을 66개 박스로 분리한 것을 자체 측정했습니다.',
    },
  ],
  relatedHeading: '함께 보면 좋은 가이드',
  finalCtaHeading: '지금 무료로 PDF OCR 해 보세요',
  finalCtaText: '파일은 브라우저에서만 처리되고 서버로 전송되지 않습니다. 로그인·설치 없이 바로 시작하세요.',
  finalCtaButton: '무료 PDF OCR 시작하기',
};

export default pdfOcrLanding;
