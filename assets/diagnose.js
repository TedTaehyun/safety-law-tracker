/* 법정의무 진단기: data/rules.json을 읽어 업종·인원·작업 조건에 맞는 의무를 보여준다.
   - 공개 화면에는 '검증 상태'가 'Ted 감수 완료'(published)인 규칙만 보인다.
   - 내 PC(localhost·파일로 열기)에서는 감수 전 규칙까지 미리보기로 보인다. */
(() => {
  const $ = id => document.getElementById(id);
  const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const IND5 = ["제조업", "임업", "하수", "폐기물", "환경정화"];   // 안전보건관리담당자 선임 대상 5개 업종
  const SOON = 5;   // 이 인원 안쪽으로 다가오면 '곧 대상'으로 알려 준다
  const ORDER = ["체계", "중처법", "위험성평가", "교육", "보건", "시설", "게시", "기계", "사고"];
  const local = location.protocol === "file:" || ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);

  let rules = [];

  function ctx() {
    const flags = {};
    document.querySelectorAll("#dg-form input[type=checkbox]").forEach(c => flags[c.value] = c.checked);
    flags["업종5"] = IND5.includes($("dg-ind").value);
    const site = Math.max(0, Math.floor(+$("dg-n").value || 0));
    const cv = $("dg-c").value.trim();
    const company = cv === "" ? site : Math.max(0, Math.floor(+cv || 0));
    return { site, company, flags };
  }

  // 규칙의 '인원 기준'에 맞는 인원: 중처법은 회사 전체, 산안법은 이 사업장
  const headcount = (r, c) => r.basis_unit === "company" ? c.company : c.site;
  const condOk = (cond, f) => !cond || !!f[cond];
  const under = (r, n) => r.max == null || n < r.max;

  function applies(r, c) {
    const n = headcount(r, c);
    if (!under(r, n)) return false;
    if (n >= (r.min ?? 0) && condOk(r.condition, c.flags)) return true;
    return !!(r.alt && n >= r.alt.min && c.flags[r.alt.condition] && condOk(r.condition, c.flags));
  }

  function soon(r, c) {
    const n = headcount(r, c);
    return !applies(r, c) && condOk(r.condition, c.flags) && r.min != null && r.min > n && r.min - n <= SOON;
  }

  const card = (r, upcoming) => {
    const badge = r.published ? "" : `<span class="st ${/미확인|원문/.test(r.status) ? "no" : ""}">${esc(r.status)}</span>`;
    const unit = `<span class="u">${r.basis_unit === "company" ? "회사 전체 인원 기준" : "사업장 인원 기준"}</span>`;
    return `<article class="ob"><h3>${esc(r.title)}${badge}</h3>`
      + (upcoming ? `<span class="cy">${r.min}인부터 적용</span>` : r.cycle ? `<span class="cy">${esc(r.cycle)}</span>` : "") + unit
      + `<dl>`
      + (r.scope ? `<dt>적용 조건</dt><dd>${esc(r.scope)}</dd>` : "")
      + (r.basis ? `<dt>근거</dt><dd>${esc(r.basis)}</dd>` : "")
      + (r.penalty ? `<dt>위반 시</dt><dd>${esc(r.penalty)}</dd>` : "")
      + (r.note ? `<dt>참고</dt><dd>${esc(r.note)}</dd>` : "")
      + (r.source && r.source.startsWith("https://") ? `<dt>출처</dt><dd><a href="${esc(r.source)}" target="_blank" rel="noopener">출처 보기 ↗</a></dd>` : "")
      + `</dl></article>`;
  };

  function draw() {
    const c = ctx();
    const bad = c.site < 1 || c.company < c.site;
    $("dg-n").setAttribute("aria-invalid", c.site < 1);
    $("dg-c").setAttribute("aria-invalid", c.company < c.site);
    $("dg-cw").hidden = !(c.site >= 1 && c.company < c.site);
    $("dg-cw").textContent = "회사 전체 인원은 이 사업장 인원보다 적을 수 없습니다.";
    if (bad) { $("dg-sum").textContent = c.site < 1 ? "이 사업장 상시근로자 수를 1 이상으로 입력하세요." : "회사 전체 인원을 확인하세요."; $("dg-out").innerHTML = ""; return; }
    const hit = rules.filter(r => applies(r, c));
    const next = rules.filter(r => soon(r, c));
    const groups = ORDER.concat([...new Set(hit.map(r => r.category))].filter(k => !ORDER.includes(k)))
      .map(k => [k, hit.filter(r => r.category === k)]).filter(([, l]) => l.length);
    $("dg-sum").innerHTML = `<b>${hit.length}</b>개 의무가 해당합니다`
      + (c.site >= 50 ? " · 이 진단기는 50인 미만 사업장 기준입니다. 50인 이상은 안전관리자·보건관리자 선임 등 의무가 더 있습니다." : "");
    $("dg-out").innerHTML = (groups.length ? groups.map(([k, l]) => `<h2>${esc(k)}</h2>` + l.map(r => card(r)).join("")).join("")
      : `<p class="empty">입력한 조건에 해당하는 공개 항목이 없습니다.</p>`)
      + (next.length ? `<div class="soon"><h2>인원이 늘면 추가되는 의무</h2>${next.map(r => card(r, true)).join("")}</div>` : "");
  }

  fetch("data/rules.json", { cache: "no-cache" })
    .then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(data => {
      rules = (data.rules || []).filter(r => r.published || local);
      $("dg-upd").textContent = data.updated || "–";
      if (!rules.length) { $("dg-wait").hidden = false; return; }
      if (local) {
        const pre = rules.filter(r => !r.published).length;
        $("dg-pv").hidden = false;
        $("dg-pv").textContent = `미리보기 (내 PC에서만 보임): 감수 전 항목 ${pre}개가 검증 상태 표시와 함께 섞여 있습니다. 공개 사이트에는 'Ted 감수 완료' 항목만 나옵니다.`;
      }
      $("dg-main").hidden = false;
      $("dg-form").addEventListener("input", draw);
      $("dg-form").addEventListener("submit", e => e.preventDefault());
      draw();
    })
    .catch(() => { $("dg-wait").hidden = false; $("dg-wait").textContent = "진단 데이터를 불러오지 못했습니다. 잠시 후 다시 시도하세요."; });
})();
