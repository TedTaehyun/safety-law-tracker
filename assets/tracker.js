/* 안전보건규제 트래킹: data/bills.json을 읽어
   - 이력서(index.html)의 요약 카드(#lt)와
   - 트래킹 페이지(tracker.html)의 전체 목록(#tracker)을 그린다. */
(() => {
  const STAGES = ["발의", "위원회 회부", "위원회 상정", "위원회 의결", "법사위 체계·자구 심사", "본회의"];
  const SHORT = { "법사위 체계·자구 심사": "체계·자구 심사" };
  const STAGE_EN = { "발의": "Proposed", "위원회 회부": "Referred", "위원회 상정": "In committee", "위원회 의결": "Committee passed", "법사위 체계·자구 심사": "Legal review", "본회의": "Plenary" };
  const SC = ["#9fc3c5", "#6aa4a8", "#0b5d63", "#2f7f6d", "#6f8f3c", "#b4410f"];
  const LAWS = [["중대재해", "중대재해처벌법"], ["산업안전보건법", "산업안전보건법"], ["화학물질", "화학물질 관련"], ["위험물안전관리법", "위험물안전관리법"], ["소방시설", "소방 관련"], ["화재의 예방", "소방 관련"], ["전기안전관리법", "전기안전관리법"], ["고압가스", "고압가스 관련"]];
  const LAW_EN = { "중대재해처벌법": "Serious Accidents Act", "산업안전보건법": "OSH Act", "화학물질 관련": "Chemicals", "위험물안전관리법": "Hazardous Materials Act", "소방 관련": "Fire safety", "전기안전관리법": "Electrical Safety Act", "고압가스 관련": "High-pressure gas", "기타": "Other" };
  const ROWS = 3;       // 요약 카드에서 접힌 상태로 보이는 법규 수
  const POP_MAX = 5;    // 마우스 오버 시 보여줄 법안 수

  const lawOf = b => { for (const [k, n] of LAWS) if ((b.name || "").includes(k)) return n; return "기타"; };
  const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const $ = id => document.getElementById(id);
  const fmt = d => d ? d.slice(2).replaceAll("-", ".") : "";
  const day = v => { const [y, m, d] = v.split("-").map(Number); return new Date(y, m - 1, d); };
  const st = b => b.status || "진행 중", open = b => st(b) === "진행 중", passed = b => /가결/.test(st(b));
  const latest = b => Object.values(b.dates || {}).filter(Boolean).sort().at(-1) || "";
  const bi = (en, ko) => `<span class="en">${esc(en)}</span><span class="ko">${esc(ko)}</span>`;
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const fx = (on, ms) => on ? ` fx" style="--i:${ms}ms` : "";
  /* 지금 보이는 값에서 새 값까지 숫자가 올라가게 */
  const tween = (el, to, dur = 1100, wait = 0) => {
    const from = +(el.dataset.v || 0); el.dataset.v = to; cancelAnimationFrame(el._raf); clearTimeout(el._t);
    if (calm || from === to) { el.textContent = to; return; }
    el._t = setTimeout(() => {
      const t0 = performance.now();
      const step = now => { const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3); el.textContent = Math.round(from + (to - from) * e); if (k < 1) el._raf = requestAnimationFrame(step); };
      el._raf = requestAnimationFrame(step);
    }, wait);
  };

  const card = $("lt"), page = $("tracker");
  let data = null, changes = [], hot = () => false, groups = [], sums = {};
  const head = b => sums[b.id]?.headline || "";
  let law = "전체", stage = "전체", q = "", closed = false, limit = 30, expanded = false;
  const TAGS = ["전 업종 공통", "제조생산", "건설", "물류", "실험실", "리테일", "소방", "유틸리티", "화학물질"];
  const TAG_EN = { "전 업종 공통": "All sectors", "제조생산": "Manufacturing", "건설": "Construction", "물류": "Logistics", "실험실": "Labs", "리테일": "Retail", "소방": "Fire", "유틸리티": "Utilities", "화학물질": "Chemicals" };
  const tagSel = new Set();   // 고른 분야 (여러 개면 하나라도 해당하는 법안)
  const tagsOf = b => sums[b.id]?.tags || [];

  /* ---------- 이력서 요약 카드 ---------- */
  let pop = null;
  if (card) {
    $("lt-bar").innerHTML = STAGES.map((x, i) => `<i style="width:0;background:${SC[i]}"></i>`).join("");
    pop = document.createElement("div");
    pop.className = "lt-pop"; pop.id = "lt-pop"; pop.setAttribute("role", "tooltip"); pop.hidden = true;
    card.appendChild(pop);
  }

  function drawRows(animFrom) {
    $("lt-tbody").innerHTML = groups.length ? groups.map((r, i) => {
      const s = STAGES[r.s] || "", rec = r.d && (day(data.updated.slice(0, 10)) - day(r.d)) / 864e5 <= 7;
      const cls = `${i >= ROWS ? "x" : ""} ${rec ? "rec" : ""}`.trim();
      const anim = animFrom !== null && i >= animFrom;
      return `<tr class="${cls}${fx(anim && !calm, (animFrom ? 0 : 380 + (card._wait || 0)) + (i - (animFrom || 0)) * 60)}" data-i="${i}">`
        + `<th scope="row"><button class="lt-law" type="button" aria-describedby="lt-pop">${bi(LAW_EN[r.n] || r.n, r.n)}</button></th>`
        + `<td class="n">${r.c}</td><td>${bi(STAGE_EN[s] || s, SHORT[s] || s)}</td><td class="d">${fmt(r.d)}</td></tr>`;
    }).join("") : `<tr><td colspan="4" class="empty">${bi("No pending bills", "진행 중인 법안이 없습니다")}</td></tr>`;
    card.querySelector(".lt-tb").classList.toggle("open", expanded);
    const more = $("lt-rows"), extra = Math.max(0, groups.length - ROWS);
    more.hidden = !extra;
    more.setAttribute("aria-expanded", expanded);
    more.innerHTML = expanded ? bi("Show less ▴", "접기 ▴") : bi(`Show all ${groups.length} ▾`, `펼쳐 보기 (+${extra}) ▾`);
  }

  function summary() {
    const bills = data.bills;
    const op = bills.filter(open);
    const wait = card._wait = Math.max(0, 800 - performance.now());   // 카드가 떠오른 뒤 시작
    $("lt-up").textContent = data.updated + (data.sample ? " · 예시" : "");
    tween($("lt-open"), op.length, 1200, wait);
    tween($("lt-hot"), bills.filter(hot).length, 1200, wait + 80);
    tween($("lt-pass"), bills.filter(passed).length, 1200, wait + 160);
    const per = STAGES.map(x => op.filter(b => b.stage === x).length), tot = Math.max(1, op.length);
    const segs = $("lt-bar").children;
    setTimeout(() => per.forEach((n, i) => segs[i].style.width = n / tot * 100 + "%"), wait);
    $("lt-leg").innerHTML = per.map((n, i) => n ? `<span class="${fx(!calm, wait + 300 + i * 60)}"><i style="background:${SC[i]}"></i>${esc(SHORT[STAGES[i]] || STAGES[i])} ${n}</span>` : "").join("");
    /* 법규별 진행 중 법안: 최근 진행일이 가까운 순 */
    const g = {};
    op.forEach(b => {
      const n = lawOf(b), r = g[n] || (g[n] = { n, c: 0, s: -1, d: "", bills: [] });
      r.c++; r.s = Math.max(r.s, STAGES.indexOf(b.stage)); r.bills.push(b);
      const l = latest(b); if (l > r.d) r.d = l;
    });
    groups = Object.values(g).sort((a, b) => b.d.localeCompare(a.d) || b.c - a.c);
    groups.forEach(r => r.bills.sort((a, b) => latest(b).localeCompare(latest(a))));
    drawRows(0);
  }

  /* 법규에 마우스를 올리면 최근 진행 법안 5건 */
  let popRow = null, popAt = 0;
  function showPop(tr) {
    const r = groups[+tr.dataset.i]; if (!r) return;
    popRow = tr; popAt = performance.now();
    const top = r.bills.slice(0, POP_MAX);
    pop.innerHTML = `<p class="pt"><b>${bi(LAW_EN[r.n] || r.n, r.n)}</b><span>${bi(`latest ${top.length} of ${r.c}`, `최근 진행 ${top.length}건 / 전체 ${r.c}건`)}</span></p>`
      + `<ol>${top.map(b => `<li><b>${esc(head(b) || b.name)}</b><span class="m">${esc(b.proposer)} · 제${esc(b.no)}호</span><span class="s">${esc(SHORT[b.stage] || b.stage)} <time>${fmt(latest(b))}</time></span></li>`).join("")}</ol>`;
    pop.hidden = false; card.closest("section")?.classList.add("popping");
    const cr = card.getBoundingClientRect(), rr = tr.getBoundingClientRect(), h = pop.offsetHeight;
    const below = rr.bottom + h + 8 <= innerHeight || rr.top - h - 8 < 72;   // 72: 상단 고정 메뉴 높이만큼 여유
    pop.style.top = (below ? rr.bottom - cr.top + 6 : rr.top - cr.top - h - 6) + "px";
    pop.classList.toggle("up", !below);
    requestAnimationFrame(() => pop.classList.add("on"));
  }
  function hidePop() { if (!pop || pop.hidden) return; pop.classList.remove("on"); pop.hidden = true; popRow = null; card.closest("section")?.classList.remove("popping"); }

  if (card) {
    const tb = card.querySelector(".lt-tb");
    tb.addEventListener("mouseover", e => { const tr = e.target.closest("tbody tr[data-i]"); if (tr && tr !== popRow) showPop(tr); });
    let touchAt = 0;   // 터치 기기: 탭으로 열고, 다시 탭하거나 바깥을 탭하면 닫는다
    tb.addEventListener("touchstart", () => touchAt = performance.now(), { passive: true });
    tb.addEventListener("mouseleave", () => { if (performance.now() - touchAt > 1000) hidePop(); });
    document.addEventListener("click", e => { if (popRow && !e.target.closest(".lt-tb")) hidePop(); });
    tb.addEventListener("focusout", () => { if (performance.now() - touchAt > 1000) hidePop(); });
    tb.addEventListener("focusin", e => { const tr = e.target.closest("tbody tr[data-i]"); if (tr) showPop(tr); });
    tb.addEventListener("click", e => { const tr = e.target.closest("tbody tr[data-i]"); if (!tr) return; if (tr === popRow && performance.now() - popAt > 400) hidePop(); else if (tr !== popRow) showPop(tr); });
    document.addEventListener("keydown", e => { if (e.key === "Escape") hidePop(); });
    addEventListener("scroll", () => popRow && hidePop(), { passive: true });
    $("lt-rows").addEventListener("click", () => { hidePop(); expanded = !expanded; drawRows(expanded ? ROWS : null); });
  }

  /* ---------- 트래킹 페이지 ---------- */
  if (page) $("lt-funnel").innerHTML = STAGES.map(x => `<div><b>0</b><i class="z" style="height:3px"></i><span>${esc(SHORT[x] || x)}</span></div>`).join("");

  /* 제안이유 및 주요내용: AI 요약 + 원문(접기) */
  const paras = t => t.split("\n").map(x => `<p>${esc(x)}</p>`).join("");
  function why(b) {
    const s = sums[b.id]; if (!s || !s.raw) return "";
    const raw = `<details class="raw"><summary>${s.reason ? "원문 보기" : "제안이유 및 주요내용 원문"}</summary>${paras(s.raw)}</details>`;
    if (!s.reason) return `<div class="why plain">${raw}</div>`;
    return `<div class="why"><p class="wt">제안이유 및 주요내용 <span>AI 요약</span></p>
        <p class="r"><b>제안이유</b>${esc(s.reason)}</p>
        ${s.points?.length ? `<div class="r"><b>주요내용</b><ul>${s.points.map(x => `<li>${esc(x)}</li>`).join("")}</ul></div>` : ""}${raw}</div>`;
  }

  function render(o = {}) {
    const bills = data.bills, anim = o.anim && !calm, from = o.from || 0;
    $("lt-upd").innerHTML = esc(data.updated) + (data.sample ? '<span class="smp">예시 데이터</span>' : "");
    const per = STAGES.map(x => bills.filter(b => open(b) && b.stage === x).length), mx = Math.max(1, ...per);
    [...$("lt-funnel").children].forEach((d, i) => { const bar = d.children[1]; tween(d.firstElementChild, per[i], 900, o.first ? 350 : 0); bar.className = per[i] ? "" : "z"; setTimeout(() => bar.style.height = Math.round(per[i] / mx * 56) + 3 + "px", o.first ? 350 : 0); });
    const present = new Set(bills.map(lawOf));
    $("lt-laws").innerHTML = ["전체", ...new Set(LAWS.map(x => x[1]))].map(n => `<button class="chip" type="button" data-law="${esc(n)}" aria-pressed="${n === law}" ${n !== "전체" && !present.has(n) ? "disabled" : ""}>${esc(n)}</button>`).join("");
    $("lt-stg").innerHTML = ["전체", ...STAGES].map(x => `<button class="chip" type="button" data-stage="${esc(x)}" aria-pressed="${x === stage}">${esc(SHORT[x] || x)}</button>`).join("");
    /* 분야 해시태그: 처리 끝난 법안 포함 여부에 맞춰 건수 표시 */
    const base = bills.filter(b => closed || open(b)), anyTag = base.some(b => tagsOf(b).length);
    $("lt-tagrow").hidden = !anyTag;
    if (anyTag) $("lt-tags").innerHTML = `<button class="chip all" type="button" data-tag-all aria-pressed="${!tagSel.size}">${bi("All", "전체")}</button>`
      + TAGS.map(t => { const n = base.filter(b => tagsOf(b).includes(t)).length; return n ? `<button class="chip" type="button" data-tag="${esc(t)}" aria-pressed="${tagSel.has(t)}">${bi("#" + TAG_EN[t], "#" + t)}<i>${n}</i></button>` : ""; }).join("");
    const qq = q.trim();
    const list = bills.filter(b => (closed || open(b)) && (law === "전체" || lawOf(b) === law) && (stage === "전체" || b.stage === stage) && (!tagSel.size || tagsOf(b).some(t => tagSel.has(t))) && (!qq || [b.name, b.no, b.proposer, head(b), ...tagsOf(b), sums[b.id]?.reason, ...(sums[b.id]?.points || []), sums[b.id]?.raw].join(" ").includes(qq)))
      .sort((a, b) => latest(b).localeCompare(latest(a)));
    $("lt-count").innerHTML = `${list.length}건 · 최근 진행 순 <label class="tog"><input type="checkbox" id="lt-closed" ${closed ? "checked" : ""}> 처리 끝난 법안 포함</label>`;
    $("lt-list").innerHTML = list.length ? list.slice(0, limit).map((b, idx) => {
      const at = STAGES.indexOf(b.stage), k = idx - from;
      return `<article class="bill${fx(anim && k >= 0 && k < 8, (o.first ? 450 : 0) + k * 45)}"><h3>${esc(head(b) || b.name)}${hot(b) ? '<span class="new">최근 진행</span>' : ""}${open(b) ? "" : `<span class="res ${passed(b) ? "ok" : ""}">${esc(st(b))}</span>`}</h3>
        <p class="sub">${head(b) ? `<span class="law">${esc(b.name)}</span> · ` : ""}제${esc(b.no)}호 · ${esc(b.proposer)} · ${esc(b.committee || "소관위 미정")}</p>
        ${tagsOf(b).length ? `<p class="tg">${tagsOf(b).map(t => `<button type="button" data-tag="${esc(t)}" class="${tagSel.has(t) ? "on" : ""}" title="이 분야만 보기">${bi("#" + TAG_EN[t], "#" + t)}</button>`).join("")}</p>` : ""}
        ${why(b)}
        <ol class="steps">${STAGES.map((x, i) => `<li class="${i <= at ? "on" : ""} ${i === at ? "now" : ""}"><b>${esc(SHORT[x] || x)}</b>${fmt(b.dates[x])}</li>`).join("")}</ol>
        ${b.link ? `<a href="${esc(b.link)}" target="_blank" rel="noopener">국회 의안 정보 ↗</a>` : ""}</article>`;
    }).join("")
      + (list.length > limit ? `<button class="more" id="lt-more" type="button">${Math.min(30, list.length - limit)}건 더 보기 (남은 ${list.length - limit}건)</button>` : "")
      : `<p class="empty${fx(anim, 0)}">조건에 맞는 법안이 없습니다.</p>`;
  }

  if (page) {
    document.addEventListener("click", e => {
      const l = e.target.closest("#tracker [data-law]"), g = e.target.closest("#tracker [data-stage]");
      if (l && !l.disabled) { law = l.dataset.law; limit = 30; render({ anim: true }); }
      if (g) { stage = g.dataset.stage; limit = 30; render({ anim: true }); }
      const tg = e.target.closest("#tracker [data-tag]"), ta = e.target.closest("#tracker [data-tag-all]");
      if (tg) { const t = tg.dataset.tag, fromCard = !!tg.closest(".tg"); if (fromCard) { tagSel.clear(); tagSel.add(t); } else if (tagSel.has(t)) tagSel.delete(t); else tagSel.add(t); limit = 30; render({ anim: true }); if (fromCard) $("lt-tagrow").scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "center" }); }
      if (ta) { tagSel.clear(); limit = 30; render({ anim: true }); }
      if (e.target.id === "lt-more") { limit += 30; render({ anim: true, from: limit - 30 }); }
    });
    document.addEventListener("change", e => { if (e.target.id === "lt-closed") { closed = e.target.checked; limit = 30; render({ anim: true }); } });
    $("lt-q").addEventListener("input", e => { q = e.target.value; limit = 30; render(); });
  }

  /* ---------- 데이터 ---------- */
  function load() {
    const ref = day(data.updated.slice(0, 10));
    hot = b => { const l = latest(b); return !!l && (ref - day(l)) / 864e5 <= 45; };
    if (card) (window.afterIntro || (f => f()))(summary);
    if (page) {
      render({ anim: true, first: true });
      $("lt-chg").innerHTML = changes.length ? changes.slice(0, 12).map((c, i) => `<li class="${fx(!calm, 500 + i * 40)}"><time>${esc(c.date)}</time><span class="t">${esc(c.type)}</span><b>${esc(c.name)}</b><br>${c.from ? esc(c.from) + " → " : ""}${esc(c.stage)}</li>`).join("")
        : '<li class="empty">아직 기록된 변경이 없습니다. 매일 수집이 이어지면 여기에 쌓입니다.</li>';
    }
  }
  /* 실제 데이터를 먼저 읽고, 예시(이력서에 내장)는 읽지 못할 때만 쓴다 */
  let seed = null; try { seed = JSON.parse($("lt-seed").textContent); } catch (e) { }
  (async () => {
    const slow = setTimeout(() => { if (!data && seed) { data = seed; load(); } }, 3000);
    const get = u => fetch(u, { cache: "no-store" }).then(r => r.ok ? r.json() : null).catch(() => null);
    /* 핵심 제목·요약: 트래킹 페이지는 전체(summaries), 이력서 카드는 제목만(headlines) */
    const [fresh, chg, sm] = await Promise.all([get("data/bills.json"), page ? get("data/changes.json") : null, get(page ? "data/summaries.json" : "data/headlines.json")]);
    if (chg) changes = chg;
    if (sm) sums = page ? sm : Object.fromEntries(Object.entries(sm).map(([k, v]) => [k, { headline: v }]));
    clearTimeout(slow);
    if (fresh && fresh.bills) data = fresh; else if (!data) data = seed;
    if (data) load();
    else if (page) $("lt-list").innerHTML = '<p class="empty">데이터를 불러오지 못했습니다. 잠시 후 새로고침해 주세요.</p>';
  })();
})();
