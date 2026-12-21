"""법정의무 규칙표(Claude Sheet에서 내려받은 CSV) → data/rules.json 변환기

사용법
  python tools/sheet_to_rules.py 내려받은_규칙표.csv

- 시트 첫 줄(머리글) 이름으로 열을 찾으므로 열 순서가 바뀌어도 된다.
- 모든 행을 rules.json에 담고, 화면(diagnose.html)에는 '검증 상태'가
  'Ted 감수 완료'인 행만 보인다. 감수 전 행은 공개되지 않는다.
- 끝나면 결과 요약(상태별 건수)과 형식 오류를 출력한다. 오류가 있으면 저장하지 않는다.
"""
import csv
import json
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

KST = timezone(timedelta(hours=9))
OUT = Path(__file__).resolve().parent.parent / "data" / "rules.json"
PUBLISHED = "Ted 감수 완료"
STATUSES = {"정부자료 확인", "2차자료 확인", "원문 대조 필요", "미확인", PUBLISHED}
CONDITIONS = {"업종5", "유해인자", "화학물질", "근골격계", "위험기계", "위험작업", "취약직종"}

COLS = {  # 시트 머리글 → rules.json 키
    "분류": "category",
    "의무 항목": "title",
    "인원 하한(이상)": "min",
    "인원 상한(미만)": "max",
    "적용 업종·조건": "scope",
    "주기·기한": "cycle",
    "근거": "basis",
    "위반 시 제재": "penalty",
    "검증 상태": "status",
    "출처": "source",
    "비고·최근 개정": "note",
    "진단 조건": "condition",
    "대체 적용(인원|조건)": "alt",
    "인원 기준": "basis_unit",
}
UNITS = {"사업장": "site", "기업": "company"}


def num(v, field, line, errors):
    if v == "":
        return None
    try:
        return int(float(v))
    except ValueError:
        errors.append(f"{line}행 '{field}': 숫자가 아님 ({v})")
        return None


def main(path):
    errors, rules = [], []
    with open(path, encoding="utf-8-sig", newline="") as f:
        reader = csv.DictReader(f)
        missing = [h for h in COLS if h not in (reader.fieldnames or [])]
        if missing:
            sys.exit("머리글이 없습니다: " + ", ".join(missing))
        for i, row in enumerate(reader, start=2):
            r = {COLS[h]: (row.get(h) or "").strip() for h in COLS}
            if not r["title"]:
                continue
            r["min"] = num(r["min"], "인원 하한", i, errors)
            r["max"] = num(r["max"], "인원 상한", i, errors)
            if r["status"] not in STATUSES:
                errors.append(f"{i}행 '검증 상태' 값이 목록에 없음: {r['status']}")
            if r["condition"] and r["condition"] not in CONDITIONS:
                errors.append(f"{i}행 '진단 조건' 키를 모름: {r['condition']}")
            if r["alt"]:
                n, _, c = r["alt"].partition("|")
                if not n.strip().isdigit() or c.strip() not in CONDITIONS:
                    errors.append(f"{i}행 '대체 적용' 형식은 '인원|조건' (예: 10|취약직종): {r['alt']}")
                else:
                    r["alt"] = {"min": int(n), "condition": c.strip()}
            r["alt"] = r["alt"] or None
            if r["basis_unit"] not in UNITS:
                errors.append(f"{i}행 '인원 기준'은 '사업장' 또는 '기업': {r['basis_unit']}")
            else:
                r["basis_unit"] = UNITS[r["basis_unit"]]
            if r["source"] and not r["source"].startswith("https://"):
                errors.append(f"{i}행 '출처'는 https:// 주소여야 함")
            r["published"] = r["status"] == PUBLISHED
            r["id"] = f"r{len(rules) + 1:02d}"
            rules.append({k: (v if v != "" else None) for k, v in r.items()})

    if errors:
        print("저장하지 않았습니다. 고칠 곳:")
        print("\n".join(" - " + e for e in errors))
        sys.exit(1)

    data = {
        "updated": datetime.now(KST).strftime("%Y-%m-%d"),
        "scope": "제조업 등 50인 미만 사업장 (v0)",
        "rules": rules,
    }
    OUT.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    counts = {}
    for r in rules:
        counts[r["status"]] = counts.get(r["status"], 0) + 1
    print(f"{OUT.relative_to(OUT.parent.parent)} 저장: 총 {len(rules)}건")
    for s, n in sorted(counts.items(), key=lambda x: -x[1]):
        print(f"  {s}: {n}")
    print(f"  → 화면 공개: {sum(r['published'] for r in rules)}건 ('{PUBLISHED}'만)")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(sys.argv[1])
