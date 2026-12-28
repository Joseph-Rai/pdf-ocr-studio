# 요구사항 명세서 (Sample)

본 문서는 프로젝트의 신규 기능 개발이나 변경 사항에 대한 요구사항을 상세히 기록하는 샘플 문서입니다. Agent는 새로운 요구사항을 작성할 때 이 형식을 준수해야 합니다.

---

## 1. 기능 개요
- **기능명**: 사용자 로그 조회 서비스
- **목적**: 시스템에서 발생하는 에러 로그(`T_LOGS_V1`)를 관리자가 웹 인터페이스를 통해 조회하고 상세 내용을 확인할 수 있도록 함.
- **담당자**: Junie (Agent)

## 2. 요구사항 상세 (Functional Requirements)

### [REQ-001] 로그 목록 조회
- **설명**: 시스템에 기록된 로그 목록을 최신순으로 조회한다.
- **상세 동작**:
    - 기본적으로 최근 50개의 로그를 노출함.
    - 에러 레벨(ERROR, WARN, INFO)에 따른 필터링이 가능해야 함.
    - 발생 날짜 기간 검색이 가능해야 함.

### [REQ-002] 로그 상세 정보 확인
- **설명**: 특정 로그의 상세 스택 트레이스와 요청 파라미터를 확인한다.
- **상세 동작**:
    - 목록에서 항목 클릭 시 모달 또는 별도 페이지로 상세 내용 표시.
    - `WmcLogger`에 의해 저장된 `STACK_TRACE`와 `REQUEST_DATA`를 포맷팅하여 출력.

---

## 3. 기술 상세 (Technical Specification)

### 3.1. API 스펙
- **Endpoint**: `GET /api/v1/logs`
- **Request Parameters**:
    - `level` (Optional): 로그 레벨 (String)
    - `startDate` (Optional): 시작일 (YYYY-MM-DD)
    - `endDate` (Optional): 종료일 (YYYY-MM-DD)
- **Response Body**:
```json
{
  "success": true,
  "data": [
    {
      "logId": 12345,
      "level": "ERROR",
      "className": "org.wmc.controller.api.UserController",
      "methodName": "getUser",
      "message": "User not found",
      "createdAt": "2026-08-24 14:30:00"
    }
  ]
}
```

### 3.2. 데이터베이스 (Database)
- **대상 테이블**: `T_LOGS_V1`
- **주요 컬럼**:
    - `LOG_ID` (PK, BigInt): 로그 식별자
    - `LEVEL` (Varchar): 로그 레벨
    - `CLASS_NAME` (Varchar): 발생 클래스
    - `MESSAGE` (Text): 로그 메시지
    - `STACK_TRACE` (LongText): 예외 스택 트레이스
    - `CREATED_AT` (DateTime): 생성일

---

## 4. 테스트 케이스 (Test Cases)

| ID | 테스트 시나리오 | 기대 결과 | 확인 여부 |
|:---|:---|:---|:---:|
| TC-001 | 로그 목록 조회 API 호출 | 최신 로그 50개가 JSON 형태로 반환됨 | [ ] |
| TC-002 | 특정 레벨(ERROR) 필터링 조회 | ERROR 레벨의 로그만 필터링되어 반환됨 | [ ] |
| TC-003 | 존재하지 않는 ID로 상세 조회 | 404 Not Found 응답 및 에러 메시지 반환 | [ ] |

---

## 5. 구현 체크리스트 (Implementation Checklist)

- [ ] `LogController` 내 목록 조회 API 구현 완료
- [ ] `LogRepository` (JPA) 쿼리 메서드 작성 완료
- [ ] 프론트엔드 로그 목록 UI 컴포넌트 개발 완료
- [ ] 에러 상세 보기 모달 연결 및 데이터 바인딩 완료
- [ ] Swagger API 문서 최신화 확인
- [ ] AOP 로그 수집 기능과의 정합성 테스트 완료
