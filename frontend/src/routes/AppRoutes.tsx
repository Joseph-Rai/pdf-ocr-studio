import { Navigate, Route, Routes } from 'react-router-dom';
import CompleteStep from '../components/workflow/CompleteStep';
import MergeStep from '../components/workflow/MergeStep';
import ModeStep from '../components/workflow/ModeStep';
import OcrStep from '../components/workflow/OcrStep';
import UploadStep from '../components/workflow/UploadStep';
import AuthLayout from '../layouts/AuthLayout';
import ApiKeyGuidePage from '../pages/ApiKeyGuidePage';
import LoginPage from '../pages/LoginPage';
import SamplePage from '../pages/SamplePage';
import WorkflowLayout from './WorkflowLayout';

export default function AppRoutes() {
  return (
    <Routes>
      {/* 무로그인 PDF 변환 워크플로 — Image → PDF 5단계 · PDF → Image 3단계(파일 첨부 화면에서 바로 변환) */}
      <Route element={<WorkflowLayout />}>
        <Route path="/" element={<ModeStep />} />
        <Route path="/upload" element={<UploadStep />} />
        <Route path="/ocr" element={<OcrStep />} />
        <Route path="/merge" element={<MergeStep />} />
        <Route path="/complete" element={<CompleteStep />} />
      </Route>

      {/* Cloud Vision API 키 발급 가이드 — /ocr 키 입력란에서 새 탭으로 연다(첨부 이미지 보존) */}
      <Route path="/guide/api-key" element={<ApiKeyGuidePage />} />

      {/* 스타터에서 이어받은 로그인 · 샘플(CRUD) 화면 */}
      <Route path="/login" element={<LoginPage />} />
      <Route element={<AuthLayout />}>
        <Route path="/samples" element={<SamplePage />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
