# 안전보건 법령 트래커

국회에 발의된 안전보건 관련 법률안을 매일 1회 수집해 진행 단계를 보여주는 페이지.

## 구성
- `collect_bills.py` : 열린국회정보 Open API로 법안 수집 → `data/bills.json`, `data/changes.json` 갱신
- `summarize_bills.py` : 법안별 '제안이유 및 주요내용' 원문 수집 + Claude Haiku 5.5로 20자 핵심 제목·요약 생성 → `data/summaries.json`, `data/headlines.json` (이미 요약한 법안은 다시 부르지 않음)
- `.github/workflows/daily.yml` : 매일 07:00(한국시간) 자동 실행
- `index.html` : 이력서 (첫 화면의 규제 요약 카드는 `data/bills.json`·`data/headlines.json` 사용)
- `tracker.html` : 안전보건규제 트래킹 전체 목록 (`data/bills.json`·`data/summaries.json` 사용)

## 처음 설정 (한 번만)
1. GitHub에서 새 저장소를 만들고 이 폴더 내용을 올린다.
2. 저장소 Settings → Secrets and variables → Actions → New repository secret
   - Name: `ASSEMBLY_API_KEY` / Secret: 열린국회정보 인증키
   - Name: `ANTHROPIC_API_KEY` / Secret: Claude Console(console.anthropic.com)에서 만든 API 키 (AI 요약용, 없으면 원문만 표시)
3. Actions 탭 → "매일 안전보건 법령 수집" → Run workflow 로 한 번 수동 실행해 동작 확인
4. (화면 공개 시) Settings → Pages → Branch: main / root 선택

## 집 PC에서 직접 돌릴 때
```
set ASSEMBLY_API_KEY=발급키        (Windows)
python collect_bills.py
```
Windows 작업 스케줄러에 매일 1회 이 명령을 등록하면 된다.

## 수집 대상 바꾸기
`collect_bills.py`의 `KEYWORDS` 목록에 법률명 일부를 추가·삭제한다.

## 주의
- 인증키는 코드나 채팅에 직접 쓰지 말고 Secrets·환경변수로만 넣는다.
- 원문과 법적 효력은 국회 의안정보시스템 기준. 'AI 요약'은 참고용이며 판단은 원문으로 한다.
