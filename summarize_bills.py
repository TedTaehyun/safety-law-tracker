"""법안별 '제안이유 및 주요내용' 수집 + 핵심 요약 (Claude Haiku 5.5)

collect_bills.py 다음에 실행한다. data/bills.json 의 각 법안에 대해
  1) 열린국회정보 BPMBILLSUMMARY API에서 '제안이유 및 주요내용' 원문을 받아오고
  2) Claude Haiku 5.5로 20자 이내 핵심 제목 + 제안이유·주요내용 요약을 만든다.
결과는 data/summaries.json 에 법안 ID별로 쌓아 두고, 이미 요약한 법안은 다시 부르지 않는다.

실행 방법
  ASSEMBLY_API_KEY=발급키 ANTHROPIC_API_KEY=발급키 python summarize_bills.py
  ANTHROPIC_API_KEY 가 없으면 원문만 모으고 요약은 건너뛴다 (다음 실행 때 채운다).
  인증키는 코드나 채팅에 쓰지 말고 GitHub Secrets·환경변수로만 넣는다.
"""
import hashlib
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
DATA = Path(__file__).parent / "data"
ENDPOINT = "BPMBILLSUMMARY"  # 법률안 제안이유 및 주요내용
URL = f"https://open.assembly.go.kr/portal/openapi/{ENDPOINT}"
MODEL = "claude-haiku-5-5"
HEADLINE_MAX = 20
PROMPT_V = 2  # 프롬프트를 고치면 올린다 (제목이 잘렸던 법안만 다시 요약)
MAX_AI_PER_RUN = int(os.environ.get("MAX_AI_PER_RUN", "400"))  # 한 번에 요약할 최대 건수 (비용 상한)

SYSTEM = """당신은 한국 산업안전보건·화학물질·소방·전기·가스 법령을 20년 넘게 다룬 기업 안전보건 담당 전문가다.
국회 법률안의 '제안이유 및 주요내용' 원문을 읽고, 기업 안전보건 실무자가 목록에서 한눈에 알아보도록 정리한다.

규칙
- headlines: 이 개정안이 무엇을 바꾸는지 보여 주는 명사형 제목 후보 3개. 각각 공백 포함 12~18자로 쓰고, 어떤 경우에도 20자를 넘기지 않는다.
  법률명·'일부개정'·'근거 마련' 같은 군더더기는 빼고 대상과 핵심 변경만 쓴다. 가장 좋은 후보를 맨 앞에 둔다.
  예) "배달시간에 출입제한 반영 의무화"(17자), "중대재해 처벌 상한 상향"(13자), "위험성평가 미실시 과태료 신설"(16자)
- reason: 왜 바꾸려는지(제안이유)를 1~2문장, 120자 이내로. 의안 문체처럼 '~함', '~임'으로 끝낸다.
- points: 무엇을 바꾸는지(주요내용)를 반드시 1~3개 항목, 항목당 70자 이내. 조문 표시가 있으면 끝에 괄호로 붙인다(예: "(안 제78조제2항 신설)").
- 원문에 없는 내용, 평가나 의견은 덧붙이지 않는다. 숫자·대상·의무 주체는 원문 그대로 쓴다."""

SCHEMA = {
    "type": "object",
    "properties": {
        "headlines": {"type": "array", "items": {"type": "string"}},
        "reason": {"type": "string"},
        "points": {"type": "array", "items": {"type": "string"}},
    },
    "required": ["headlines", "reason", "points"],
    "additionalProperties": False,
}


def fetch_text(bill_no, key):
    """의안번호로 '제안이유 및 주요내용' 원문을 받아온다. 아직 등록 전이면 ''."""
    params = {"Type": "json", "pIndex": 1, "pSize": 1, "BILL_NO": bill_no}
    if key:
        params["KEY"] = key
    req = urllib.request.Request(f"{URL}?{urllib.parse.urlencode(params)}", headers={
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) safety-law-tracker",
        "Accept": "application/json",
    })
    for i in range(3):
        try:
            with urllib.request.urlopen(req, timeout=15) as r:
                body = json.load(r).get(ENDPOINT)
            if not body or len(body) < 2:
                return ""
            rows = body[1].get("row", [])
            return (rows[0].get("SUMMARY") or "").strip() if rows else ""
        except urllib.error.HTTPError as e:
            msg = e.read().decode("utf-8", "replace")[:300]
            if key:
                msg = msg.replace(key, "***")
            print(f"  [{bill_no}] HTTP {e.code}: {msg}")
            if e.code < 500 or i == 2:
                return None
        except Exception as e:  # 일시 오류
            print(f"  [{bill_no}] 재시도 {i + 1}: {e}")
            if i == 2:
                return None
        time.sleep(3 * (i + 1))


def clean(raw):
    """원문 앞의 '제안이유 및 주요내용' 머리말을 떼고 공백을 정리한다."""
    t = raw.replace("\r", "")
    for head in ("제안이유 및 주요내용", "제안이유"):
        if t.startswith(head):
            t = t[len(head):]
            break
    return "\n".join(line.strip() for line in t.strip().split("\n") if line.strip())


def summarize(client, bill, text):
    """Claude Haiku 5.5로 요약한다. 실패·거절이면 None."""
    prompt = (f"법률안: {bill['name']} (의안번호 {bill['no']}, {bill['proposer'] or ''})\n\n"
              f"<원문>\n{text}\n</원문>")
    out, cands, fit, best = None, [], [], ""
    for attempt in range(3):
        resp = client.messages.create(
            model=MODEL,
            max_tokens=2000,
            system=SYSTEM,
            messages=[{"role": "user", "content": prompt}],
            output_config={"effort": "low", "format": {"type": "json_schema", "schema": SCHEMA}},
        )
        if resp.stop_reason == "refusal":
            cat = getattr(getattr(resp, "stop_details", None), "category", None)
            print(f"  [{bill['no']}] 모델이 요약을 거절함 ({cat})")
            return None
        if resp.stop_reason == "max_tokens":
            print(f"  [{bill['no']}] 출력 한도 초과, 재시도")
            continue
        out = json.loads(next(b.text for b in resp.content if b.type == "text"))
        cands = [h.strip().strip('"\'') for h in out.pop("headlines", []) if h.strip()]
        fit = [h for h in cands if len(h) <= HEADLINE_MAX]
        out["points"] = [p.strip() for p in out["points"] if p.strip()][:3]
        if fit and out["points"]:
            out["headline"] = fit[0]
            break
        best = min(cands, key=len) if cands else ""
        prompt += (f"\n\n(다시 작성: 이전 답은 제목 후보가 20자 이내인 것이 없었거나(가장 짧은 것 \"{best}\" {len(best)}자) "
                   "주요내용이 비어 있었다. 제목은 12~18자로, 주요내용은 1개 이상 쓴다.)")
    else:
        if out is None or not cands:
            return None
        out["headline"] = fit[0] if fit else best[:HEADLINE_MAX - 1] + "…"
    out["v"] = PROMPT_V
    return out


def main():
    bills = json.loads((DATA / "bills.json").read_text(encoding="utf-8"))["bills"]
    path = DATA / "summaries.json"
    cache = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
    key = os.environ.get("ASSEMBLY_API_KEY", "")

    # 실행 결과를 data/summary_status.json 에 남긴다 (Actions 로그를 열지 않아도 원인을 알 수 있게)
    status = {"at": datetime.now(KST).strftime("%Y-%m-%d %H:%M KST"), "model": MODEL}
    client = None
    ak = os.environ.get("ANTHROPIC_API_KEY", "").strip().strip('"\'').strip()
    for pre in ("ANTHROPIC_API_KEY=", "Bearer "):  # 붙여넣을 때 흔히 딸려 오는 앞부분 제거
        if ak.startswith(pre):
            ak = ak[len(pre):].strip()
    if ak:
        try:
            import anthropic
            client = anthropic.Anthropic(api_key=ak)
            status["ai"] = "키 있음"
        except Exception as e:
            status.update(ai="SDK 오류", last_error=f"{type(e).__name__}: {str(e)[:300]}")
            print("anthropic 패키지를 불러오지 못했습니다:", status["last_error"])
    else:
        status["ai"] = "키 없음 (ANTHROPIC_API_KEY 시크릿이 비어 있거나 이름이 다름)"
        print("ANTHROPIC_API_KEY 가 없어 원문만 수집하고 요약은 건너뜁니다.")

    fetched = summarized = failed = streak = 0
    for b in bills:
        c = cache.get(b["id"], {})
        # 1) 원문: 아직 없으면(등록 전 포함) 받아온다
        if not c.get("raw"):
            raw = fetch_text(b["no"], key)
            time.sleep(0.3)
            if raw is None:
                failed += 1
                continue
            if not raw:
                continue  # 국회에 아직 원문이 안 올라옴 → 다음 실행 때 다시
            c = {"no": b["no"], "raw": clean(raw)}
            cache[b["id"]] = c
            fetched += 1
        # 2) 요약: 원문이 바뀌었거나 아직 없으면 만든다
        digest = hashlib.sha1(c["raw"].encode()).hexdigest()[:12]
        redo = c.get("v", 1) < PROMPT_V and (c.get("headline", "").endswith("…") or not c.get("points"))
        if client is None or (c.get("headline") and c.get("hash") == digest and not redo):
            continue
        if summarized >= MAX_AI_PER_RUN:
            continue
        try:
            out = summarize(client, b, c["raw"])
            streak = 0
        except Exception as e:  # API 오류여도 나머지는 계속
            status["last_error"] = f"{type(e).__name__}: {str(e)[:300]}"
            print(f"  [{b['no']}] 요약 실패: {status['last_error']}")
            failed += 1
            streak += 1
            if streak >= 5:  # 키·잔액 문제처럼 계속 같은 오류면 더 부르지 않는다
                print("  연속 5건 실패로 요약을 멈춥니다.")
                client = None
            continue
        if out:
            c.update(out, hash=digest, model=MODEL, at=datetime.now(KST).strftime("%Y-%m-%d"))
            summarized += 1
            if summarized % 20 == 0:  # 중간 저장 (도중에 멈춰도 한 일은 남도록)
                path.write_text(json.dumps(cache, ensure_ascii=False, indent=1), encoding="utf-8")
                print(f"  … {summarized}건 요약")

    ids = {b["id"] for b in bills}
    cache = {k: v for k, v in cache.items() if k in ids}  # 목록에서 빠진 법안은 정리
    DATA.mkdir(exist_ok=True)
    path.write_text(json.dumps(cache, ensure_ascii=False, indent=1), encoding="utf-8")
    # 이력서 첫 화면 카드용: 제목만 담은 작은 파일
    (DATA / "headlines.json").write_text(json.dumps(
        {k: v["headline"] for k, v in cache.items() if v.get("headline")}, ensure_ascii=False), encoding="utf-8")
    have = sum(1 for v in cache.values() if v.get("headline"))
    status.update(summarized_new=summarized, failed=failed, raw_total=len(cache), summarized_total=have)
    (DATA / "summary_status.json").write_text(json.dumps(status, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"완료: 원문 신규 {fetched}건, 요약 신규 {summarized}건, 실패 {failed}건 "
          f"(전체 {len(bills)}건 중 원문 {len(cache)}건, 요약 {have}건)")


if __name__ == "__main__":
    sys.exit(main())
