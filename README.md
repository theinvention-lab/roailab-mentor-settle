# 멘토 모집·집행 가이드 (로그인 버전)

Claude 아티팩트 「멘토 모집·집행 가이드」를 그대로 옮긴 웹서비스입니다. 화면과 기능은 같고, @roailab.com 계정으로 로그인해야 열립니다.

- 로그인: Supabase Auth (이메일+비밀번호, @roailab.com만 허용)
- 멘토풀·멘토링 횟수 시트: 서버가 구글 시트(링크 공유)를 읽음
- 예산·제출 서류: 서버가 노션 API로 읽음 (`NOTION_TOKEN`)
- 화면 원본: `src/guide/guide.html` (수정 후 `npm run embed`)

## Vercel 환경변수
| 이름 | 값 |
|---|---|
| NEXT_PUBLIC_SUPABASE_URL | Supabase 프로젝트 URL |
| NEXT_PUBLIC_SUPABASE_ANON_KEY | Supabase publishable(anon) key |
| NEXT_PUBLIC_ALLOWED_EMAIL_DOMAINS | roailab.com |
| NOTION_CLIENT_ID | 노션 OAuth 연결의 클라이언트 ID |
| NOTION_CLIENT_SECRET | 노션 OAuth 연결의 클라이언트 시크릿 (NEXT_PUBLIC_ 금지) |
| GOOGLE_SERVICE_ACCOUNT_JSON | Drive 아카이브용 서비스 계정 키(JSON 원문 또는 base64). NEXT_PUBLIC_ 금지 |
| ARCHIVE_ROOT_FOLDER_ID | 아카이브가 시작되는 Drive 루트 폴더 ID (폴더 URL의 `/folders/` 뒤 값) |
| NOTION_TOKEN | (선택) 제출 폼이 Notion 제출 DB에 행을 만들 때 쓰는 내부 통합 키. 없으면 입력값을 Drive 인별 폴더의 `제출정보` 파일로 저장 (NEXT_PUBLIC_ 금지) |
| FORM_LINK_SECRET | (선택) 폼 링크 서명 키. 없으면 서비스 계정 키에서 파생. 바꾸면 이미 보낸 링크가 모두 무효가 됩니다 |

환경변수를 바꾼 뒤에는 Redeploy 해야 반영됩니다.

## 노션 연결
1. https://www.notion.so/profile/integrations 에서 내부 통합 생성 → 키 복사
2. 아래 DB 3개 페이지 각각 ⋯ → 연결(Connections) → 만든 통합 추가: 멘토 서류 제출, NEST 정산 리스트, 강남구청 정산 리스트

## 구글 시트
멘토풀 시트와 멘토링 횟수 시트가 「링크가 있는 모든 사용자 (보기)」로 공유돼 있어야 서버가 읽습니다. 멘토풀 시트는 현재 「편집자」로 열려 있으니 「뷰어」로 바꾸는 것을 권장합니다.

## 로그인 도메인 제한
`supabase/schema.sql`을 Supabase SQL Editor(대상: Database)에서 한 번 실행하면 가입도 서버에서 @roailab.com으로 제한됩니다.

## Drive 아카이브 (서류 폼 → 구글 드라이브)
서류 폼 화면에서 폴더를 눌러 고르고 폼 링크를 만들면, 제출된 서류가 그 Drive 폴더 아래 인별 폴더로 저장됩니다. 없는 폴더는 자동으로 만듭니다.

1. Google Cloud 콘솔에서 프로젝트를 고르고 **Google Drive API**를 사용 설정합니다.
2. 서비스 계정을 만들고 JSON 키를 발급해 `GOOGLE_SERVICE_ACCOUNT_JSON`에 넣습니다.
3. 아카이브 루트 폴더를 서비스 계정 이메일(`...@...iam.gserviceaccount.com`)에 공유합니다. **공유 드라이브의 폴더에 「콘텐츠 관리자」로 추가**하는 것을 권장합니다. 일반 내 드라이브 폴더는 서비스 계정 저장 용량 제한에 걸릴 수 있습니다.
4. 루트 폴더 ID를 `ARCHIVE_ROOT_FOLDER_ID`에 넣고 Redeploy 합니다.

사용: 서류 폼 화면의 「Drive 아카이브 경로」에 라벨별 기본 경로를 적어 두면(예: `(신용보증기금)NEST 스케일업/04. 프로그램 집행 증빙 서류 목록/1. 프로그램 운영/4. 전문가 섭외비`), 정합성 확인 화면의 「Drive로 아카이빙」에서 그 경로가 미리 채워집니다. 저장 위치는 `루트 / 경로 / 제출자 성명 /` 이고 파일명은 `서류종류_원본파일명` 입니다. 같은 이름이 이미 있으면 건너뛰어 중복 업로드가 생기지 않습니다. 주민등록번호 등 입력값은 옮기지 않고 첨부 파일만 옮깁니다.

## 제출 폼 (멘토용 공개 폼 → Drive 직행)
서류 폼 화면에서 받을 서류를 체크하고 저장할 Drive 폴더를 눌러서 고른 뒤 「폼 링크 만들기」를 누르면 `/f/<8자리 코드>` 링크가 만들어집니다. 라벨·서류 목록·폴더 경로는 Drive 루트의 `_폼링크/<코드>.json` 에 저장되고(폴더 선택 화면에는 보이지 않음), 링크에는 코드만 들어갑니다. 멘토는 로그인 없이 열 수 있고 내용을 바꿀 수 없습니다. 예전에 만든 긴 링크도 계속 동작합니다.

- 멘토가 이름·주민등록번호·계좌와 서류를 제출하면 파일은 `루트 / 선택한 경로 / 제출자 성명 /` 에 저장됩니다. 파일은 3MB 조각으로 서버를 거쳐 Drive 이어올리기로 올라가며, 한 파일 20MB까지입니다.
- `NOTION_TOKEN`이 없으면 입력값(이름·주민번호·계좌·사업)이 같은 폴더의 `제출정보_YYMMDD-HHMM.txt` 로 저장됩니다. 정합성 확인 화면은 없어졌으므로 제출 내용은 Drive 폴더에서 확인합니다.
- `NOTION_TOKEN`을 넣고 Notion 내부 통합을 제출 DB(멘토 서류 제출)에 연결하면, 입력값은 Notion 제출 DB에 「제출됨」 상태로 기록되고 첨부는 Drive 파일 링크로 들어갑니다.
- 같은 이름의 파일이 이미 폴더에 있으면 `_재제출YYMMDD-HHMM` 이 붙어 덮어쓰지 않습니다.
- 링크를 없애려면 Drive의 `_폼링크` 폴더에서 해당 코드의 json 파일을 삭제하세요. 예전 긴 링크를 한꺼번에 막으려면 `FORM_LINK_SECRET` 을 바꾸세요(접수 중인 제출도 함께 무효가 됩니다).
