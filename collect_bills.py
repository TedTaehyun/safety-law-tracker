"""안전보건 관련 국회 발의 법률안 수집기 (열린국회정보 Open API)

매일 1회 실행해서 data/bills.json(현재 목록)과 data/changes.json(변경 이력)을 갱신한다.

실행 방법
  실제 수집 : ASSEMBLY_API_KEY=발급키 python collect_bills.py
  시험 실행 : python collect_bills.py --sample 저장해둔_응답.json
"""
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

KST = timezone(timedelta(hours=9))
ENDPOINT = "nzmimeepazxkubdpn"  # 국회의원 발의법률안
URL = f"https://open.assembly.go.kr/portal/openapi/{ENDPOINT}"
AGE = 22  # 국회 대수

# 법률안명에 이 단어가 들어간 법안을 모은다 (부분 일치). 필요하면 추가·삭제.
KEYWORDS = [
    "중대재해",
    "산업안전보건법",
    "화학물질관리법",
    "화학물질의 등록",
    "위험물안전관리법",
    "소방시설",
    "화재의 예방",
    "전기안전관리법",
    "고압가스",
]

DATA = Path(__file__).parent / "data"
STAGES = ["발의", "위원회 회부", "위원회 상정", "위원회 의결", "법사위 체계·자구 심사", "본회의"]


def fetch(keyword, key, page=1, size=100, retries=5):
    q = urllib.parse.urlencode({
        "KEY": key, "Type": "json", "pIndex": page, "pSize": size,
        "AGE": AGE, "BILL_NAME": keyword,
    })
    req = urllib.request.Request(f"{URL}?{q}", headers={
        # 기본 "Python-urllib" 표시는 일부 공공기관 방화벽이 거부하므로 브라우저처럼 보낸다
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) safety-law-tracker",
        "Accept": "application/json",
    })
    for i in range(retries):
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            # 서버가 돌려준 오류 내용을 로그에 남긴다 (인증키는 가린다)
            body = e.read().decode("utf-8", "replace")[:800].replace(key, "***")
            print(f"  [{keyword}] HTTP {e.code} {e.reason}\n  서버 응답: {body or '(본문 없음)'}")
            if e.code < 500 or i == retries - 1:  # 4xx는 재시도해도 같으므로 바로 중단
                raise
            time.sleep(5 * (i + 1))
        except Exception as e:  # 일시 오류는 잠시 후 재시도
            if i == retries - 1:
                raise
            wait = 10 * (i + 1)  # 국회 서버가 잠시 응답하지 않을 때가 있어 10·20·30·40초 간격으로 다시 시도
            print(f"  [{keyword}] 재시도 {i + 1}/{retries - 1} ({wait}초 후): {e}")
            time.sleep(wait)


def rows_of(resp):
    """응답에서 (전체 건수, 행 목록)을 꺼낸다. 데이터가 없으면 (0, [])."""
    body = resp.get(ENDPOINT)
    if not body:
        return 0, []
    head = body[0].get("head", [])
    code = head[1]["RESULT"]["CODE"] if len(head) > 1 else ""
    if code and code != "INFO-000":
        raise RuntimeError(f"API 오류: {head[1]['RESULT']}")
    total = head[0].get("list_total_count", 0) if head else 0
    rows = body[1].get("row", []) if len(body) > 1 else []
    return total, rows


def stage_of(b):
    """날짜 필드로 현재 진행 단계를 판정한다."""
    if b.get("PROC_DT"):
        return "본회의"
    if b.get("LAW_SUBMIT_DT") or b.get("LAW_PRESENT_DT") or b.get("LAW_PROC_DT"):
        return "법사위 체계·자구 심사"
    if b.get("CMT_PROC_DT"):
        return "위원회 의결"
    if b.get("CMT_PRESENT_DT"):
        return "위원회 상정"
    if b.get("COMMITTEE_DT"):
        return "위원회 회부"
    return "발의"


def status_of(b):
    """본회의 처리 결과. 없으면 '진행 중' (예: 원안가결, 수정가결, 대안반영폐기, 철회, 임기만료폐기)."""
    return (b.get("PROC_RESULT") or "").strip() or "진행 중"


def normalize(b, keyword):
    name = b.get("BILL_NAME") or ""
    keyword = next((k for k in KEYWORDS if k in name), keyword)
    return {
        "id": b["BILL_ID"],
        "no": b.get("BILL_NO"),
        "name": b.get("BILL_NAME"),
        "keyword": keyword,
        "proposer": b.get("PROPOSER"),
        "committee": b.get("COMMITTEE"),
        "dates": {
            "발의": b.get("PROPOSE_DT"),
            "위원회 회부": b.get("COMMITTEE_DT"),
            "위원회 상정": b.get("CMT_PRESENT_DT"),
            "위원회 의결": b.get("CMT_PROC_DT"),
            "법사위 체계·자구 심사": b.get("LAW_PROC_DT") or b.get("LAW_PRESENT_DT") or b.get("LAW_SUBMIT_DT"),
            "본회의": b.get("PROC_DT"),
        },
        "status": status_of(b),
        "stage": stage_of(b),
        "link": b.get("DETAIL_LINK"),
    }


def collect(key, old):
    """키워드별로 수집한다. 한 키워드가 끝내 실패하면 그 키워드는 어제 데이터를 그대로 둔다."""
    bills, failed = {}, []
    for kw in KEYWORDS:
        page, got = 1, {}
        try:
            while True:
                # 앞 키워드가 끝내 실패했으면 서버 장애로 보고 짧게만 시도한다 (실행이 수십 분 늘어나는 것 방지)
                total, rows = rows_of(fetch(kw, key, page, retries=2 if failed else 5))
                for b in rows:
                    got.setdefault(b["BILL_ID"], normalize(b, kw))
                print(f"  {kw}: {total}건 (페이지 {page})")
                if page * 100 >= total or not rows:
                    break
                page += 1
                time.sleep(1)
        except Exception as e:
            print(f"  [{kw}] 수집 실패 → 어제 데이터 유지: {type(e).__name__}: {str(e)[:200].replace(key, '***')}")
            failed.append(kw)
            got = {b["id"]: b for b in old if b.get("keyword") == kw}
        for k, v in got.items():
            bills.setdefault(k, v)
        time.sleep(1)
    if len(failed) == len(KEYWORDS):
        sys.exit("모든 키워드 수집 실패: 국회 서버 접속 불가. 기존 데이터를 그대로 둡니다.")
    return list(bills.values()), failed


def diff(old, new, today):
    """어제 목록과 비교해 신규 발의·단계 변경을 기록한다."""
    prev = {b["id"]: b for b in old}
    out = []
    for b in new:
        p = prev.get(b["id"])
        if not p:
            out.append({"date": today, "type": "신규", "id": b["id"], "name": b["name"], "stage": b["stage"]})
        elif p["stage"] != b["stage"]:
            out.append({"date": today, "type": "단계 변경", "id": b["id"], "name": b["name"],
                        "from": p["stage"], "stage": b["stage"]})
        elif "status" in p and p["status"] != b["status"]:
            out.append({"date": today, "type": "처리 결과", "id": b["id"], "name": b["name"],
                        "from": p["status"], "stage": b["status"]})
    return out


def main():
    now = datetime.now(KST)
    today = now.strftime("%Y-%m-%d")
    if "--sample" in sys.argv:
        path = sys.argv[sys.argv.index("--sample") + 1]
        _, rows = rows_of(json.loads(Path(path).read_text(encoding="utf-8")))
        bills = [normalize(b, "시험") for b in rows]
    else:
        key = os.environ.get("ASSEMBLY_API_KEY")
        if not key:
            sys.exit("ASSEMBLY_API_KEY 환경변수가 없습니다.")
        prev = DATA / "bills.json"
        old_bills = json.loads(prev.read_text(encoding="utf-8"))["bills"] if prev.exists() else []
        bills, failed_kw = collect(key, old_bills)
        if failed_kw:
            print(f"  일부 실패(어제 데이터 유지): {', '.join(failed_kw)}")

    bills.sort(key=lambda b: max(d for d in b["dates"].values() if d), reverse=True)

    DATA.mkdir(exist_ok=True)
    bills_path, changes_path = DATA / "bills.json", DATA / "changes.json"
    old = json.loads(bills_path.read_text(encoding="utf-8"))["bills"] if bills_path.exists() else []
    changes = json.loads(changes_path.read_text(encoding="utf-8")) if changes_path.exists() else []
    new_changes = diff(old, bills, today) if old else []
    changes = (new_changes + changes)[:500]

    bills_path.write_text(json.dumps({
        "updated": now.strftime("%Y-%m-%d %H:%M KST"),
        "source": "열린국회정보 Open API (국회의원 발의법률안)",
        "keywords": KEYWORDS,
        "bills": bills,
    }, ensure_ascii=False, indent=1), encoding="utf-8")
    changes_path.write_text(json.dumps(changes, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"완료: 법안 {len(bills)}건, 오늘 변경 {len(new_changes)}건")


if __name__ == "__main__":
    main()
