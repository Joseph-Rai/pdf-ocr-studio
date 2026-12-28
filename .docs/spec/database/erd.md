# 데이터베이스 ERD — pdf-ocr-studio

서버 DB에 두는 테이블은 **계정 · Google 연동 · 프리셋 · 작업 메타 이력** 4개뿐이다.
**BYOK API 키, 업로드한 파일 원문, 변환 결과 파일, OCR 추출 텍스트는 서버 DB에 저장하지 않는다.** (파일은 사용자의 브라우저 또는 사용자 본인 Google Drive `drive.file`에만 존재한다.)

## 설계 원칙

- **PK**: 모든 테이블이 대리키(`*_ID`, `BIGINT AUTO_INCREMENT`)를 쓴다.
- **공통 감사 컬럼 6종**: 모든 테이블에 `INPUT_DT`, `INPUT_USER_ID`, `TIME_STAMP`, `LAST_USER_ID`, `DEL_YN`, `COMMENTS`를 포함한다 (`BaseEntity` 상속 → JPA Auditing).
- **Soft Delete 전용**: `DEL_YN`은 `'N'`(정상) / `'Y'`(삭제)만 사용하며 **물리 삭제(`DELETE`)를 하지 않는다.** 엔티티에는 `@SQLRestriction("DEL_YN = 'N'")` + `@SQLDelete(...)`를 붙인다.
- **이름 규칙**: 테이블 · 컬럼은 `UPPER_SNAKE_CASE`, PK는 `<단수 도메인>_ID`, FK는 참조 테이블의 PK 이름을 그대로 쓴다(`USER_ID`).
- **모든 테이블 공통 컬럼의 의미**는 아래 "공통 감사 컬럼 6종"과 같으므로, 각 테이블 명세 표에도 같은 행을 그대로 반복해 적는다.
- **무로그인 작업은 서버 DB에 남기지 않는다** — DAU 등 사용 지표는 GA4로만 집계한다(`PROCESSING_LOGS`는 로그인 사용자의 작업 이력 전용).

## 공통 감사 컬럼 6종 (모든 테이블 필수)

| 컬럼명 | 데이터형 | 키 | Null | 기본값 | Description |
| --- | --- | --- | --- | --- | --- |
| `INPUT_DT` | DATETIME | - | N | `CURRENT_TIMESTAMP` | 등록일시 — 행이 생성된 시각 (`@CreatedDate`) |
| `INPUT_USER_ID` | VARCHAR(100) | - | N | `'system'` | 등록자 ID — 생성 주체(회원 ID 또는 `system`), `@CreatedBy` |
| `TIME_STAMP` | DATETIME | - | N | `CURRENT_TIMESTAMP` | 수정일시 — 행이 마지막으로 변경된 시각 (`@LastModifiedDate`) |
| `LAST_USER_ID` | VARCHAR(100) | - | N | `'system'` | 수정자 ID — 변경 주체(회원 ID 또는 `system`), `@LastModifiedBy` |
| `DEL_YN` | CHAR(1) | - | N | `'N'` | 삭제 여부 — `'N'`: 정상, `'Y'`: 삭제(Soft Delete). **물리 삭제 없음** |
| `COMMENTS` | VARCHAR(500) | - | Y | `NULL` | 비고 — 운영 · 관리 목적 메모 |

> `DEL_YN`은 체크 제약(예: `CHECK (DEL_YN IN ('N','Y'))`)으로 두 값만 허용하는 것을 권장한다.

## ERD (Mermaid)

```mermaid
erDiagram
    USERS ||--o{ OAUTH_ACCOUNTS : "USER_ID (1:N)"
    USERS ||--o{ USER_PRESETS : "USER_ID (1:N)"
    USERS ||--o{ PROCESSING_LOGS : "USER_ID (1:N)"

    USERS {
        BIGINT USER_ID PK "회원 ID, AUTO_INCREMENT"
        VARCHAR(255) EMAIL UK "로그인 이메일, UNIQUE"
        VARCHAR(100) NICKNAME "표시 이름"
        VARCHAR(500) PROFILE_IMAGE_URL "프로필 이미지 URL"
        VARCHAR(30) ROLE "권한 USER/ADMIN, 기본 USER"
        VARCHAR(20) STATUS "상태 ACTIVE/DORMANT/WITHDRAWN, 기본 ACTIVE"
        DATETIME LAST_LOGIN_DT "마지막 로그인 일시"
        DATETIME INPUT_DT "공통: 등록일시"
        VARCHAR(100) INPUT_USER_ID "공통: 등록자 ID, 기본 system"
        DATETIME TIME_STAMP "공통: 수정일시"
        VARCHAR(100) LAST_USER_ID "공통: 수정자 ID, 기본 system"
        CHAR(1) DEL_YN "공통: 삭제 여부 N/Y, Soft Delete"
        VARCHAR(500) COMMENTS "공통: 비고"
    }

    OAUTH_ACCOUNTS {
        BIGINT OAUTH_ACCOUNT_ID PK "OAuth 연동 ID, AUTO_INCREMENT"
        BIGINT USER_ID FK "연동 소유 회원 ID, USERS.USER_ID"
        VARCHAR(20) PROVIDER UK "제공자, 현재 GOOGLE 고정"
        VARCHAR(255) PROVIDER_USER_ID UK "제공자 사용자 식별자, Google sub"
        VARCHAR(255) CONNECTED_EMAIL "연동된 Google 계정 이메일"
        CHAR(1) DRIVE_SYNC_ENABLED "Drive 동기화 사용 여부 Y/N, 기본 N"
        VARCHAR(1000) GRANTED_SCOPES "사용자가 허용한 OAuth 스코프 목록"
        DATETIME INPUT_DT "공통: 등록일시"
        VARCHAR(100) INPUT_USER_ID "공통: 등록자 ID, 기본 system"
        DATETIME TIME_STAMP "공통: 수정일시"
        VARCHAR(100) LAST_USER_ID "공통: 수정자 ID, 기본 system"
        CHAR(1) DEL_YN "공통: 삭제 여부 N/Y, Soft Delete"
        VARCHAR(500) COMMENTS "공통: 비고"
    }

    USER_PRESETS {
        BIGINT PRESET_ID PK "프리셋 ID, AUTO_INCREMENT"
        BIGINT USER_ID FK "프리셋 소유 회원 ID, USERS.USER_ID"
        VARCHAR(100) PRESET_NAME "프리셋 이름"
        VARCHAR(30) JOB_TYPE "대상 작업 유형, MERGE/SPLIT/ROTATE/PDF_TO_IMG/IMG_TO_PDF/OCR"
        VARCHAR(10) DEFAULT_IMAGE_FORMAT "기본 이미지 포맷 PNG/JPG/WEBP"
        VARCHAR(2000) DEFAULT_OCR_PROMPT "OCR 기본 프롬프트"
        CHAR(1) IS_DEFAULT "같은 JOB_TYPE 안 기본 프리셋 여부 Y/N, 기본 N"
        DATETIME INPUT_DT "공통: 등록일시"
        VARCHAR(100) INPUT_USER_ID "공통: 등록자 ID, 기본 system"
        DATETIME TIME_STAMP "공통: 수정일시"
        VARCHAR(100) LAST_USER_ID "공통: 수정자 ID, 기본 system"
        CHAR(1) DEL_YN "공통: 삭제 여부 N/Y, Soft Delete"
        VARCHAR(500) COMMENTS "공통: 비고"
    }

    PROCESSING_LOGS {
        BIGINT LOG_ID PK "작업 이력 ID, AUTO_INCREMENT"
        BIGINT USER_ID FK "실행 회원 ID, USERS.USER_ID"
        VARCHAR(30) JOB_TYPE "작업 유형, MERGE/SPLIT/ROTATE/PDF_TO_IMG/IMG_TO_PDF/OCR"
        VARCHAR(255) SOURCE_FILE_NAME "원본 파일 이름만 저장, 원문 미저장"
        INT PAGE_COUNT "처리한 페이지 수"
        BIGINT FILE_SIZE_BYTES "원본 파일 크기 byte"
        VARCHAR(255) DRIVE_FILE_ID "Drive 동기화 결과 파일 ID"
        CHAR(1) DRIVE_SYNCED_YN "Drive 동기화 완료 여부 Y/N, 기본 N"
        VARCHAR(20) STATUS "처리 상태 PROCESSING/SUCCESS/FAILED, 기본 PROCESSING"
        INT DURATION_MS "처리 소요 시간 ms"
        DATETIME INPUT_DT "공통: 등록일시"
        VARCHAR(100) INPUT_USER_ID "공통: 등록자 ID, 기본 system"
        DATETIME TIME_STAMP "공통: 수정일시"
        VARCHAR(100) LAST_USER_ID "공통: 수정자 ID, 기본 system"
        CHAR(1) DEL_YN "공통: 삭제 여부 N/Y, Soft Delete"
        VARCHAR(500) COMMENTS "공통: 비고"
    }
```

### 관계 요약

| 부모 | 자식 | 키 | 카디널리티 | 설명 |
| --- | --- | --- | --- | --- |
| `USERS` | `OAUTH_ACCOUNTS` | `USER_ID` | 1 : N | 한 회원이 여러 OAuth 제공자를 연동할 수 있다(현재 `GOOGLE` 하나). |
| `USERS` | `USER_PRESETS` | `USER_ID` | 1 : N | 회원별 변환 · OCR 프리셋 여러 개. |
| `USERS` | `PROCESSING_LOGS` | `USER_ID` | 1 : N | 회원별 작업 메타 이력 여러 건. |

- UK 표기: `OAUTH_ACCOUNTS`의 `PROVIDER`와 `PROVIDER_USER_ID`는 **복합 UNIQUE `UK_OAUTH_PROVIDER_USER (PROVIDER, PROVIDER_USER_ID)`** 를 이룬다. (한 제공자의 같은 계정이 여러 `USERS`에 중복 연결되지 않도록)
- FK 컬럼에는 별도 인덱스를 둔다(MySQL은 FK 인덱스를 자동 생성하지만, 명시적 이름을 붙여 관리한다).

---

## 테이블별 상세 명세

### 1. `USERS` — 회원

Google OAuth로 로그인한 서비스 회원. 무로그인 사용자는 이 테이블에 없다.

| 컬럼명 | 데이터형 | 키 | Null | 기본값 | Description |
| --- | --- | --- | --- | --- | --- |
| `USER_ID` | BIGINT | **PK** | N | `AUTO_INCREMENT` | 회원 ID (대리키) |
| `EMAIL` | VARCHAR(255) | **UK** | N | - | 로그인 · 연락 이메일 (Google 계정 이메일). `UK_USERS_EMAIL` |
| `NICKNAME` | VARCHAR(100) | - | Y | `NULL` | 화면 표시 이름 (Google 프로필 이름으로 초기화) |
| `PROFILE_IMAGE_URL` | VARCHAR(500) | - | Y | `NULL` | 프로필 이미지 URL (Google 프로필 사진) |
| `ROLE` | VARCHAR(30) | - | N | `'USER'` | 권한 — `USER`, `ADMIN` |
| `STATUS` | VARCHAR(20) | - | N | `'ACTIVE'` | 계정 상태 — `ACTIVE`(정상), `DORMANT`(휴면), `WITHDRAWN`(탈퇴) |
| `LAST_LOGIN_DT` | DATETIME | - | Y | `NULL` | 마지막 로그인 일시 (로그인 성공 시 갱신) |
| `INPUT_DT` | DATETIME | - | N | `CURRENT_TIMESTAMP` | (공통) 등록일시 |
| `INPUT_USER_ID` | VARCHAR(100) | - | N | `'system'` | (공통) 등록자 ID — 최초 가입 시 `'system'` |
| `TIME_STAMP` | DATETIME | - | N | `CURRENT_TIMESTAMP` | (공통) 수정일시 |
| `LAST_USER_ID` | VARCHAR(100) | - | N | `'system'` | (공통) 수정자 ID |
| `DEL_YN` | CHAR(1) | - | N | `'N'` | (공통) 삭제 여부 — `'N'` 정상 / `'Y'` 삭제 (Soft Delete, 물리 삭제 없음) |
| `COMMENTS` | VARCHAR(500) | - | Y | `NULL` | (공통) 비고 |

- 제약 · 인덱스: `PK_USERS (USER_ID)`, `UK_USERS_EMAIL (EMAIL)`

### 2. `OAUTH_ACCOUNTS` — Google OAuth 연동 계정

회원과 외부 OAuth 계정(현재 Google)의 연동 정보 · Drive 동기화 설정 · 허용 스코프.

| 컬럼명 | 데이터형 | 키 | Null | 기본값 | Description |
| --- | --- | --- | --- | --- | --- |
| `OAUTH_ACCOUNT_ID` | BIGINT | **PK** | N | `AUTO_INCREMENT` | OAuth 연동 ID (대리키) |
| `USER_ID` | BIGINT | **FK** → `USERS.USER_ID` | N | - | 연동 소유 회원 ID |
| `PROVIDER` | VARCHAR(20) | **UK**(복합) | N | `'GOOGLE'` | OAuth 제공자 — 현재 `GOOGLE`만 허용 |
| `PROVIDER_USER_ID` | VARCHAR(255) | **UK**(복합) | N | - | 제공자의 사용자 식별자 — Google `sub` (불변) |
| `CONNECTED_EMAIL` | VARCHAR(255) | - | Y | `NULL` | 연동된 Google 계정 이메일 (표시용) |
| `DRIVE_SYNC_ENABLED` | CHAR(1) | - | N | `'N'` | Google Drive 기기 간 동기화 사용 여부 — `Y` / `N` |
| `GRANTED_SCOPES` | VARCHAR(1000) | - | Y | `NULL` | 사용자가 허용한 OAuth 스코프 목록(공백 구분). 예: `openid email profile https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/drive.appdata` |
| `INPUT_DT` | DATETIME | - | N | `CURRENT_TIMESTAMP` | (공통) 등록일시 |
| `INPUT_USER_ID` | VARCHAR(100) | - | N | `'system'` | (공통) 등록자 ID |
| `TIME_STAMP` | DATETIME | - | N | `CURRENT_TIMESTAMP` | (공통) 수정일시 |
| `LAST_USER_ID` | VARCHAR(100) | - | N | `'system'` | (공통) 수정자 ID |
| `DEL_YN` | CHAR(1) | - | N | `'N'` | (공통) 삭제 여부 — `'N'` 정상 / `'Y'` 삭제 (Soft Delete, 물리 삭제 없음) |
| `COMMENTS` | VARCHAR(500) | - | Y | `NULL` | (공통) 비고 |

- 제약 · 인덱스: `PK_OAUTH_ACCOUNTS (OAUTH_ACCOUNT_ID)`, `UK_OAUTH_PROVIDER_USER (PROVIDER, PROVIDER_USER_ID)`, `IDX_OAUTH_ACCOUNTS_USER (USER_ID)`
- `GRANTED_SCOPES`에는 외부 토큰(access/refresh token)을 저장하지 않는다 — 토큰은 서버 세션 또는 서버가 관리하는 안전한 저장소에 둔다.

### 3. `USER_PRESETS` — 변환 · OCR 프리셋

로그인 사용자가 저장해 두고 기기 간에 동기화하는 변환 · OCR 설정(예: "스캔본 → OCR 요약", "A4 PDF → PNG 300dpi").

| 컬럼명 | 데이터형 | 키 | Null | 기본값 | Description |
| --- | --- | --- | --- | --- | --- |
| `PRESET_ID` | BIGINT | **PK** | N | `AUTO_INCREMENT` | 프리셋 ID (대리키) |
| `USER_ID` | BIGINT | **FK** → `USERS.USER_ID` | N | - | 프리셋 소유 회원 ID |
| `PRESET_NAME` | VARCHAR(100) | - | N | - | 프리셋 이름 |
| `JOB_TYPE` | VARCHAR(30) | - | N | - | 대상 작업 유형 — `MERGE`, `SPLIT`, `ROTATE`, `PDF_TO_IMG`, `IMG_TO_PDF`, `OCR` |
| `DEFAULT_IMAGE_FORMAT` | VARCHAR(10) | - | Y | `NULL` | 기본 이미지 내보내기 포맷 — `PNG`, `JPG`, `WEBP` |
| `DEFAULT_OCR_PROMPT` | VARCHAR(2000) | - | Y | `NULL` | OCR 기본 프롬프트 (AI 모델 지시문). API 키는 저장하지 않음 |
| `IS_DEFAULT` | CHAR(1) | - | N | `'N'` | 같은 `JOB_TYPE` 안에서 기본 프리셋 여부 — `Y` / `N` |
| `INPUT_DT` | DATETIME | - | N | `CURRENT_TIMESTAMP` | (공통) 등록일시 |
| `INPUT_USER_ID` | VARCHAR(100) | - | N | `'system'` | (공통) 등록자 ID |
| `TIME_STAMP` | DATETIME | - | N | `CURRENT_TIMESTAMP` | (공통) 수정일시 |
| `LAST_USER_ID` | VARCHAR(100) | - | N | `'system'` | (공통) 수정자 ID |
| `DEL_YN` | CHAR(1) | - | N | `'N'` | (공통) 삭제 여부 — `'N'` 정상 / `'Y'` 삭제 (Soft Delete, 물리 삭제 없음) |
| `COMMENTS` | VARCHAR(500) | - | Y | `NULL` | (공통) 비고 |

- 제약 · 인덱스: `PK_USER_PRESETS (PRESET_ID)`, `IDX_USER_PRESETS_USER_JOB (USER_ID, JOB_TYPE)`
- 같은 회원 · 같은 `JOB_TYPE`에 `IS_DEFAULT = 'Y'`는 하나만 두도록 서비스 계층에서 기존 기본값을 `'N'`으로 내린다.

### 4. `PROCESSING_LOGS` — 작업 메타 이력

로그인 사용자가 실행한 변환 · OCR 작업의 **메타데이터만** 남기는 이력. **파일 원문 · 추출 텍스트 · API 키는 저장하지 않는다.**

| 컬럼명 | 데이터형 | 키 | Null | 기본값 | Description |
| --- | --- | --- | --- | --- | --- |
| `LOG_ID` | BIGINT | **PK** | N | `AUTO_INCREMENT` | 작업 이력 ID (대리키) |
| `USER_ID` | BIGINT | **FK** → `USERS.USER_ID` | N | - | 작업을 실행한 회원 ID (무로그인 작업은 서버에 기록하지 않음 — GA4로만 집계) |
| `JOB_TYPE` | VARCHAR(30) | - | N | - | 작업 유형 — `MERGE`, `SPLIT`, `ROTATE`, `PDF_TO_IMG`, `IMG_TO_PDF`, `OCR` |
| `SOURCE_FILE_NAME` | VARCHAR(255) | - | Y | `NULL` | 원본 파일 **이름만** 저장(경로 · 내용 · 원문 미저장) |
| `PAGE_COUNT` | INT | - | Y | `NULL` | 처리한 페이지(또는 이미지) 수 |
| `FILE_SIZE_BYTES` | BIGINT | - | Y | `NULL` | 원본 파일 크기(byte) |
| `DRIVE_FILE_ID` | VARCHAR(255) | - | Y | `NULL` | Google Drive에 동기화된 결과 파일 ID (`drive.file` 스코프) |
| `DRIVE_SYNCED_YN` | CHAR(1) | - | N | `'N'` | Drive 동기화 완료 여부 — `Y` / `N` |
| `STATUS` | VARCHAR(20) | - | N | `'PROCESSING'` | 처리 상태 — `PROCESSING`, `SUCCESS`, `FAILED` |
| `DURATION_MS` | INT | - | Y | `NULL` | 처리 소요 시간(밀리초) |
| `INPUT_DT` | DATETIME | - | N | `CURRENT_TIMESTAMP` | (공통) 등록일시 — 작업 실행 시각으로도 사용 |
| `INPUT_USER_ID` | VARCHAR(100) | - | N | `'system'` | (공통) 등록자 ID |
| `TIME_STAMP` | DATETIME | - | N | `CURRENT_TIMESTAMP` | (공통) 수정일시 |
| `LAST_USER_ID` | VARCHAR(100) | - | N | `'system'` | (공통) 수정자 ID |
| `DEL_YN` | CHAR(1) | - | N | `'N'` | (공통) 삭제 여부 — `'N'` 정상 / `'Y'` 삭제 (Soft Delete, 물리 삭제 없음) |
| `COMMENTS` | VARCHAR(500) | - | Y | `NULL` | (공통) 비고 |

- 제약 · 인덱스: `PK_PROCESSING_LOGS (LOG_ID)`, `IDX_PROCESSING_LOGS_USER_INPUT (USER_ID, INPUT_DT)`(이력 최신순 조회), `IDX_PROCESSING_LOGS_DRIVE_FILE (DRIVE_FILE_ID)`(Drive 파일 기준 역조회)

---

## Soft Delete와 UNIQUE 제약

물리 삭제를 하지 않으므로 **UK가 걸린 행은 삭제(`DEL_YN = 'Y'`) 후에도 남는다.** 그대로 INSERT하면 UK 충돌이 난다.

- 대상: `USERS.EMAIL`(UK), `OAUTH_ACCOUNTS.(PROVIDER, PROVIDER_USER_ID)`(복합 UK)
- 규칙:
  1. 탈퇴 회원이 같은 Google 계정으로 다시 로그인하거나, 연동 해제 후 다시 Google 연동을 하는 경우 **새 행을 INSERT하지 않는다.**
  2. `@SQLRestriction`은 native query에 적용되지 않으므로, native query로 삭제 행까지 조회해 **기존 행을 복원**한다 (`DEL_YN = 'N'`, `TIME_STAMP`, `LAST_USER_ID`, 바뀐 값(예: `NICKNAME`, `CONNECTED_EMAIL`, `GRANTED_SCOPES`) 갱신).
  3. 복원 후에도 `INPUT_DT` / `INPUT_USER_ID`는 원래 값(최초 등록 정보)을 유지한다.
- 같은 원칙을 `USER_PRESETS`(이름 중복을 DB에서 막지 않음 — 서비스 규칙에서만 중복 검사), `PROCESSING_LOGS`(UK 없음)에도 적용한다.
- 관리 화면처럼 삭제 행까지 조회해야 할 때도 native query 또는 `DEL_YN` 조건 없는 별도 쿼리를 사용한다.

---

## 참고(선택): Spring Session JDBC 도입 시 테이블

서버 세션을 메모리(HttpSession)에서 DB로 옮겨 멀티 인스턴스 · 재시작 후 세션 유지를 하게 되면 **Spring Session JDBC**가 관리하는 아래 두 테이블이 추가된다. 이 두 테이블의 스키마는 Spring Session이 정하며(스키마 스크립트 `spring-session-jdbc`), 위 "공통 감사 컬럼 6종"은 적용하지 않는다.

| 테이블 | 주요 컬럼 | 설명 |
| --- | --- | --- |
| `SPRING_SESSION` | `PRIMARY_ID` CHAR(36) PK, `SESSION_ID` CHAR(36) UK, `CREATION_TIME` BIGINT, `LAST_ACCESS_TIME` BIGINT, `MAX_INACTIVE_INTERVAL` INT, `EXPIRY_TIME` BIGINT, `PRINCIPAL_NAME` VARCHAR(100) | 세션 1건당 1행. 만료 시각(`EXPIRY_TIME`) 기준으로 정리된다. |
| `SPRING_SESSION_ATTRIBUTES` | `SESSION_PRIMARY_ID` CHAR(36) PK·FK → `SPRING_SESSION.PRIMARY_ID`(ON DELETE CASCADE), `ATTRIBUTE_NAME` VARCHAR(200) PK, `ATTRIBUTE_BYTES` BLOB | 세션에 담긴 속성(직렬화된 값) 1건당 1행. |

- 인덱스: `SPRING_SESSION_IX1 (SESSION_ID)` UNIQUE, `SPRING_SESSION_IX2 (EXPIRY_TIME)`, `SPRING_SESSION_IX3 (PRINCIPAL_NAME)`
- 세션 속성에는 Google 액세스 토큰처럼 민감한 값이 들어갈 수 있으므로, DB 세션 저장소를 쓸 때는 저장소 접근 권한 · 암호화 · 보존 기간을 함께 검토한다. (운영 전에는 Spring Session 도입 여부를 결정한다 — `.docs/architecture.md` 로드맵 참고)
