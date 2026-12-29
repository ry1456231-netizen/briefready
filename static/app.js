/* BriefReady — Modern Chat Composer & Artifact Review Logic */

(() => {
  "use strict";

  const TBC = "To be confirmed";
  const MAX_CHARS = 8000;

  const state = {
    filter: "All",
    activeTab: "review",
    activeItemId: null,
    lastText: "",
    mode: "auto",
    data: null,
  };

  const $ = (id) => document.getElementById(id);
  const esc = (s) =>
    String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");

  const els = {
    composerView: $("composerView"),
    composerShell: $("composerShell"),
    workspaceView: $("workspaceView"),
    resetBtn: $("resetBtn"),
    requestInput: $("requestInput"),
    modeSelect: $("modeSelect"),
    modeDot: $("modeDot"),
    charCount: $("charCount"),
    composerError: $("composerError"),
    composerErrorText: $("composerErrorText"),
    fallbackDemoBtn: $("fallbackDemoBtn"),
    analyzeBtn: $("analyzeBtn"),
    analyzeSpinner: document.querySelector("#analyzeBtn .send-spinner"),
    analyzeArrow: document.querySelector("#analyzeBtn .send-arrow"),
    followupShell: $("followupShell"),
    followupInput: $("followupInput"),
    followupBtn: $("followupBtn"),
    followupSpinner: document.querySelector("#followupBtn .send-spinner"),
    followupArrow: document.querySelector("#followupBtn .send-arrow"),
    countAll: $("countAll"),
    countConfirmed: $("countConfirmed"),
    countUnclear: $("countUnclear"),
    countMissing: $("countMissing"),
    verifyLine: $("verifyLine"),
    verifyText: $("verifyText"),
    assistantSummary: $("assistantSummary"),
    replyModelTag: $("replyModelTag"),
    guardrailNotice: $("guardrailNotice"),
    sourceDisplay: $("sourceDisplay"),
    editSourceBtn: $("editSourceBtn"),
    sourceEditWrap: $("sourceEditWrap"),
    sourceEditInput: $("sourceEditInput"),
    cancelSourceEditBtn: $("cancelSourceEditBtn"),
    reanalyzeBtn: $("reanalyzeBtn"),
    tabMetaTbc: $("tabMetaTbc"),
    tabMetaQuestions: $("tabMetaQuestions"),
    itemsList: $("itemsList"),
    briefSheet: $("briefSheet"),
    checklistItems: $("checklistItems"),
    checklistCount: $("checklistCount"),
    addChecklistForm: $("addChecklistForm"),
    newChecklistInput: $("newChecklistInput"),
    questionsList: $("questionsList"),
    addQuestionForm: $("addQuestionForm"),
    newQuestionInput: $("newQuestionInput"),
    questionsPreview: $("questionsPreview"),
    toast: $("toast"),
  };

  let toastTimer = null;

  function toast(msg) {
    els.toast.textContent = msg;
    els.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      els.toast.hidden = true;
    }, 2200);
  }

  function autoResize(el, minHeight = 0) {
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.max(minHeight, el.scrollHeight)}px`;
  }

  function syncComposerControls() {
    const len = els.requestInput.value.length;
    const hasText = els.requestInput.value.trim().length > 0;
    els.analyzeBtn.disabled = !hasText;
    els.charCount.hidden = len < 20;
    els.charCount.textContent = `${len.toLocaleString()} / ${MAX_CHARS.toLocaleString()}`;
    autoResize(els.requestInput, 82);
  }

  function syncFollowupControls() {
    const hasText = els.followupInput.value.trim().length > 0;
    els.followupBtn.disabled = !hasText;
    autoResize(els.followupInput, 28);
  }

  function setBusy(isBusy) {
    els.composerShell.classList.toggle("is-busy", isBusy);
    els.followupShell.classList.toggle("is-busy", isBusy);
    els.analyzeBtn.disabled = isBusy || !els.requestInput.value.trim();
    els.followupBtn.disabled = isBusy || !els.followupInput.value.trim();
    els.reanalyzeBtn.disabled = isBusy;
    els.reanalyzeBtn.textContent = isBusy ? "Reviewing…" : "Re-review";

    els.analyzeSpinner.hidden = !isBusy;
    els.analyzeArrow.style.display = isBusy ? "none" : "";
    els.followupSpinner.hidden = !isBusy;
    els.followupArrow.style.display = isBusy ? "none" : "";
  }

  function showError(msg, canDemo = false) {
    els.composerErrorText.textContent = msg;
    els.fallbackDemoBtn.hidden = !canDemo;
    els.composerError.hidden = false;
  }

  function clearError() {
    els.composerError.hidden = true;
    els.fallbackDemoBtn.hidden = true;
  }

  function showView(name) {
    els.composerView.hidden = name !== "composer";
    els.workspaceView.hidden = name !== "workspace";
    els.resetBtn.hidden = name !== "workspace";
  }

  function switchTab(tab) {
    state.activeTab = tab;
    document.querySelectorAll(".tab").forEach((btn) => {
      const active = btn.dataset.tab === tab;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-selected", String(active));
    });
    document.querySelectorAll(".tab-content").forEach((panel) => {
      panel.hidden = panel.id !== `panel-${tab}`;
    });
    if (tab === "brief") els.briefSheet.querySelectorAll("textarea").forEach((t) => autoResize(t));
    if (tab === "questions") {
      els.questionsList.querySelectorAll("textarea").forEach((t) => autoResize(t));
      renderQuestionsPreview();
    }
  }

  // -------------------------------------------------------------------------
  // API Call
  // -------------------------------------------------------------------------
  async function analyze(rawText, overrideMode = null) {
    const text = rawText.trim();
    const mode = overrideMode || els.modeSelect.value || state.mode || "auto";
    clearError();

    if (!text) {
      showError("Paste a client message first.");
      els.requestInput.focus();
      return;
    }
    if (text.length > MAX_CHARS) {
      showError(`Keep the message under ${MAX_CHARS.toLocaleString()} characters.`);
      return;
    }

    state.lastText = text;
    state.mode = mode;
    setBusy(true);

    try {
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, mode }),
      });
      const payload = await res.json().catch(() => ({}));

      if (!res.ok) {
        if (els.workspaceView.hidden) {
          showError(payload.error || "Could not review the message.", Boolean(payload.can_fallback_demo));
        } else {
          toast(payload.error || "Could not review message.");
        }
        return;
      }

      state.data = payload;
      state.filter = "All";
      state.activeItemId = null;
      els.sourceEditWrap.hidden = true;
      els.sourceDisplay.hidden = false;
      els.followupInput.value = "";
      syncFollowupControls();

      renderAll();
      switchTab("review");
      showView("workspace");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (_err) {
      showError("Could not reach the local server. Make sure app.py is running.");
    } finally {
      setBusy(false);
    }
  }

  // -------------------------------------------------------------------------
  // Rendering
  // -------------------------------------------------------------------------
  function buildAssistantSummary() {
    const { confirmed, unclear, missing } = state.data.counts;
    const v = state.data.verification || { verified_quotes: 0, total_quoted: 0, downgraded_count: 0 };
    const parts = [];
    if (confirmed) parts.push(`${confirmed} confirmed`);
    if (unclear) parts.push(`${unclear} unclear`);
    if (missing) parts.push(`${missing} missing`);
    const listText = parts.length ? parts.join(", ") : "no items extracted";
    const verifyText =
      v.total_quoted > 0
        ? ` Verified ${v.verified_quotes}/${v.total_quoted} quotes verbatim against your message.`
        : "";
    return `I reviewed the request and found ${listText}.${verifyText} Click any quote chip on the right to trace it in the original text.`;
  }

  function updateCounts() {
    const items = state.data.items;
    const confirmed = items.filter((i) => i.status === "Confirmed").length;
    const unclear = items.filter((i) => i.status === "Unclear").length;
    const missing = items.filter((i) => i.status === "Missing").length;
    state.data.counts = { confirmed, unclear, missing };

    els.countAll.textContent = items.length;
    els.countConfirmed.textContent = confirmed;
    els.countUnclear.textContent = unclear;
    els.countMissing.textContent = missing;

    document.querySelectorAll(".count-btn").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.filter === state.filter);
    });

    const tbc = state.data.draft_brief.filter((f) =>
      f.value.toLowerCase().includes(TBC.toLowerCase())
    ).length;
    els.tabMetaTbc.textContent = `${tbc} TBC`;

    const qCount = state.data.questions.filter((q) => q.include).length;
    els.tabMetaQuestions.textContent = qCount;
    els.assistantSummary.textContent = buildAssistantSummary();
  }

  function renderAll() {
    updateCounts();

    const v = state.data.verification || { verified_quotes: 0, total_quoted: 0, downgraded_count: 0 };
    els.replyModelTag.textContent = state.data.mode === "ai" ? state.data.model : "Demo mode";

    if (v.downgraded_count > 0) {
      els.verifyLine.classList.add("has-warning");
      els.verifyText.textContent = `${v.verified_quotes}/${v.total_quoted} verified · ${v.downgraded_count} downgraded`;
      els.guardrailNotice.hidden = false;
      els.guardrailNotice.textContent = `${v.downgraded_count} item(s) could not be matched verbatim and were flagged or moved to Missing.`;
    } else {
      els.verifyLine.classList.remove("has-warning");
      els.verifyText.textContent = `${v.verified_quotes}/${v.total_quoted} quotes verified`;
      els.guardrailNotice.hidden = true;
    }

    renderSource();
    renderItems();
    renderBrief();
    renderChecklist();
    renderQuestions();
    renderQuestionsPreview();
  }

  function renderSource() {
    const text = state.data.original_text || "";
    const highlights = (state.data.highlights || []).slice().sort((a, b) => a.start - b.start);

    if (!highlights.length) {
      els.sourceDisplay.textContent = text;
      return;
    }

    let html = "";
    let cursor = 0;
    for (const hl of highlights) {
      if (hl.start < cursor || hl.end > text.length) continue;
      if (hl.start > cursor) html += esc(text.slice(cursor, hl.start));
      const item = state.data.items.find((i) => i.id === hl.id);
      const status = item ? item.status : hl.status;
      if (status === "Confirmed" || status === "Unclear") {
        const cls = status === "Confirmed" ? "hl-confirmed" : "hl-unclear";
        const active = state.activeItemId === hl.id ? " is-active" : "";
        html += `<mark class="quote-hl ${cls}${active}" data-item-id="${esc(hl.id)}">${esc(text.slice(hl.start, hl.end))}</mark>`;
      } else {
        html += esc(text.slice(hl.start, hl.end));
      }
      cursor = hl.end;
    }
    if (cursor < text.length) html += esc(text.slice(cursor));

    els.sourceDisplay.innerHTML = html;

    els.sourceDisplay.querySelectorAll("mark.quote-hl").forEach((m) => {
      m.addEventListener("click", () => {
        const id = m.dataset.itemId;
        state.filter = "All";
        switchTab("review");
        updateCounts();
        renderItems();
        setActiveTrace(id, false);
        const card = els.itemsList.querySelector(`[data-item-id="${CSS.escape(id)}"]`);
        if (card) card.scrollIntoView({ behavior: "smooth", block: "nearest" });
      });
    });
  }

  function setActiveTrace(id, scrollSource) {
    state.activeItemId = id;
    els.sourceDisplay.querySelectorAll("mark.quote-hl").forEach((m) => {
      const match = Boolean(id) && m.dataset.itemId === id;
      m.classList.remove("is-active");
      if (match) {
        // Retrigger smooth pulse animation on click
        void m.offsetWidth;
        m.classList.add("is-active");
        if (scrollSource) m.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
    });
    els.itemsList.querySelectorAll(".item-card").forEach((c) => {
      c.classList.toggle("is-highlighted", Boolean(id) && c.dataset.itemId === id);
    });
  }

  function renderItems() {
    const filtered = state.data.items.filter(
      (i) => state.filter === "All" || i.status === state.filter
    );

    if (!filtered.length) {
      els.itemsList.innerHTML = `<div class="empty-state">No ${esc(state.filter.toLowerCase())} items.</div>`;
      return;
    }

    els.itemsList.innerHTML = filtered
      .map((item) => {
        const cite = item.quote
          ? `<button type="button" class="cite-btn is-${esc(item.status)} ${item.quote_verified ? "" : "is-unverified"}" data-cite-id="${esc(item.id)}" title="${item.quote_verified ? "Click to highlight in original message" : "Source quote could not be matched verbatim"}">
               <span class="cite-text">“${esc(item.quote)}”</span>
               <span class="cite-arrow" aria-hidden="true">${item.quote_verified ? "↗" : "?"}</span>
             </button>`
          : "";
        const ask =
          item.question && item.status !== "Confirmed"
            ? `<p class="item-ask"><strong>Ask:</strong>${esc(item.question)}</p>`
            : "";
        const warn = item.guardrail_note
          ? `<p class="item-warn">${esc(item.guardrail_note)}</p>`
          : "";

        return `
          <article class="item-card" data-item-id="${esc(item.id)}">
            <div class="item-header">
              <div class="item-header-left">
                <select class="status-select is-${esc(item.status)}" data-status-for="${esc(item.id)}" aria-label="Status">
                  <option value="Confirmed" ${item.status === "Confirmed" ? "selected" : ""}>Confirmed</option>
                  <option value="Unclear" ${item.status === "Unclear" ? "selected" : ""}>Unclear</option>
                  <option value="Missing" ${item.status === "Missing" ? "selected" : ""}>Missing</option>
                </select>
                <span class="item-category">${esc(item.category)}</span>
              </div>
            </div>
            <h3 class="item-title">${esc(item.title)}</h3>
            ${item.detail ? `<p class="item-detail">${esc(item.detail)}</p>` : ""}
            ${cite}
            ${ask}
            ${warn}
          </article>
        `;
      })
      .join("");

    els.itemsList.querySelectorAll(".item-card").forEach((card) => {
      const id = card.dataset.itemId;
      card.addEventListener("mouseenter", () => setActiveTrace(id, false));
      card.addEventListener("mouseleave", () => setActiveTrace(null, false));
    });

    els.itemsList.querySelectorAll(".cite-btn").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const id = btn.dataset.citeId;
        els.sourceEditWrap.hidden = true;
        els.sourceDisplay.hidden = false;
        setActiveTrace(id, true);
        if (window.innerWidth <= 940) {
          els.sourceDisplay.scrollIntoView({ behavior: "smooth", block: "center" });
        }
      });
    });

    els.itemsList.querySelectorAll(".status-select").forEach((sel) => {
      sel.addEventListener("change", () => {
        const item = state.data.items.find((i) => i.id === sel.dataset.statusFor);
        if (!item) return;
        item.status = sel.value;
        updateCounts();
        renderSource();
        renderItems();
        toast(`Updated to ${sel.value}`);
      });
    });
  }

  function renderBrief() {
    els.briefSheet.innerHTML = state.data.draft_brief
      .map((field, idx) => {
        const isTbc = field.value.toLowerCase().includes(TBC.toLowerCase());
        return `
          <div class="brief-row${isTbc ? " is-tbc" : ""}">
            <label class="brief-label" for="brief-${esc(field.key)}">${esc(field.label)}</label>
            <textarea id="brief-${esc(field.key)}" class="brief-input" rows="1" data-brief-idx="${idx}">${esc(field.value)}</textarea>
          </div>
        `;
      })
      .join("");

    els.briefSheet.querySelectorAll("textarea").forEach((ta) => {
      autoResize(ta);
      ta.addEventListener("input", () => {
        const idx = Number(ta.dataset.briefIdx);
        state.data.draft_brief[idx].value = ta.value;
        const isTbc = !ta.value.trim() || ta.value.toLowerCase().includes(TBC.toLowerCase());
        ta.closest(".brief-row").classList.toggle("is-tbc", isTbc);
        autoResize(ta);
        updateCounts();
      });
      ta.addEventListener("blur", () => {
        const idx = Number(ta.dataset.briefIdx);
        if (!ta.value.trim()) {
          ta.value = TBC;
          state.data.draft_brief[idx].value = TBC;
          ta.closest(".brief-row").classList.add("is-tbc");
          autoResize(ta);
          updateCounts();
        }
      });
    });
  }

  function renderChecklist() {
    const rows = state.data.checklist;
    const done = rows.filter((r) => r.done).length;
    els.checklistCount.textContent = `${done}/${rows.length} done`;

    if (!rows.length) {
      els.checklistItems.innerHTML = `<div class="empty-state">No deliverables yet. Add one below.</div>`;
      return;
    }

    els.checklistItems.innerHTML = rows
      .map(
        (row, idx) => `
          <div class="chk-row${row.done ? " is-done" : ""}">
            <input type="checkbox" ${row.done ? "checked" : ""} data-chk-toggle="${idx}" aria-label="Check item" />
            <input type="text" class="chk-input" value="${esc(row.text)}" data-chk-edit="${idx}" />
            <button type="button" class="remove-btn" data-chk-del="${idx}" title="Remove" aria-label="Remove">×</button>
          </div>
        `
      )
      .join("");

    els.checklistItems.querySelectorAll("[data-chk-toggle]").forEach((cb) => {
      cb.addEventListener("change", () => {
        state.data.checklist[Number(cb.dataset.chkToggle)].done = cb.checked;
        renderChecklist();
      });
    });

    els.checklistItems.querySelectorAll("[data-chk-edit]").forEach((inp) => {
      inp.addEventListener("input", () => {
        state.data.checklist[Number(inp.dataset.chkEdit)].text = inp.value;
      });
    });

    els.checklistItems.querySelectorAll("[data-chk-del]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.data.checklist.splice(Number(btn.dataset.chkDel), 1);
        renderChecklist();
      });
    });
  }

  function renderQuestions() {
    const qs = state.data.questions;
    if (!qs.length) {
      els.questionsList.innerHTML = `<div class="empty-state">No clarifying questions needed.</div>`;
      return;
    }

    els.questionsList.innerHTML = qs
      .map(
        (q, idx) => `
          <div class="q-row${q.include ? "" : " is-excluded"}">
            <input type="checkbox" ${q.include ? "checked" : ""} data-q-toggle="${idx}" aria-label="Include question" />
            <div class="q-body">
              <textarea class="q-input" rows="1" data-q-edit="${idx}">${esc(q.question)}</textarea>
              <div class="q-meta">${esc(q.priority)} priority · ${esc(q.source)}</div>
            </div>
            <button type="button" class="remove-btn" data-q-del="${idx}" title="Remove" aria-label="Remove">×</button>
          </div>
        `
      )
      .join("");

    els.questionsList.querySelectorAll("textarea").forEach((ta) => {
      autoResize(ta);
      ta.addEventListener("input", () => {
        state.data.questions[Number(ta.dataset.qEdit)].question = ta.value;
        autoResize(ta);
        renderQuestionsPreview();
      });
    });

    els.questionsList.querySelectorAll("[data-q-toggle]").forEach((cb) => {
      cb.addEventListener("change", () => {
        const idx = Number(cb.dataset.qToggle);
        state.data.questions[idx].include = cb.checked;
        cb.closest(".q-row").classList.toggle("is-excluded", !cb.checked);
        updateCounts();
        renderQuestionsPreview();
      });
    });

    els.questionsList.querySelectorAll("[data-q-del]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.data.questions.splice(Number(btn.dataset.qDel), 1);
        updateCounts();
        renderQuestions();
        renderQuestionsPreview();
      });
    });
  }

  // -------------------------------------------------------------------------
  // Copy Helpers
  // -------------------------------------------------------------------------
  function formatBrief() {
    const lines = ["PROJECT BRIEF (DRAFT)", ""];
    for (const f of state.data.draft_brief) {
      lines.push(`${f.label}: ${f.value.trim() || TBC}`);
    }
    return lines.join("\n");
  }

  function formatChecklist() {
    const lines = ["DELIVERABLES CHECKLIST", ""];
    for (const r of state.data.checklist) {
      lines.push(`${r.done ? "[x]" : "[ ]"} ${r.text}`);
    }
    return lines.join("\n");
  }

  function formatQuestions() {
    const list = state.data.questions.filter((q) => q.include && q.question.trim());
    if (!list.length) return "No open questions selected.";
    const lines = [
      "Hi! Thanks for sending this over. Before we start, could you confirm a few quick details?",
      "",
    ];
    list.forEach((q, i) => lines.push(`${i + 1}. ${q.question.trim()}`));
    lines.push("", "Once confirmed, I’ll finalize the brief and timeline.");
    return lines.join("\n");
  }

  function renderQuestionsPreview() {
    if (!state.data) return;
    els.questionsPreview.textContent = formatQuestions();
  }

  async function copy(kind, btn) {
    if (!state.data) return;
    const text =
      kind === "brief" ? formatBrief() : kind === "checklist" ? formatChecklist() : formatQuestions();
    const label =
      kind === "brief" ? "Brief copied" : kind === "checklist" ? "Checklist copied" : "Questions copied";

    try {
      await navigator.clipboard.writeText(text);
    } catch (_err) {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }

    toast(label);
    if (btn && btn.classList.contains("btn")) {
      btn.classList.add("is-copied");
      setTimeout(() => btn.classList.remove("is-copied"), 1100);
    }
  }

  // -------------------------------------------------------------------------
  // Events
  // -------------------------------------------------------------------------
  els.modeSelect.addEventListener("change", () => {
    const isDemo = els.modeSelect.value === "demo";
    els.modeDot.classList.toggle("is-live", !isDemo);
    els.modeDot.classList.toggle("is-demo", isDemo);
  });

  document.querySelectorAll(".starter-chip").forEach((btn) => {
    btn.addEventListener("click", () => {
      els.requestInput.value = btn.dataset.sampleText || "";
      clearError();
      document.querySelectorAll(".starter-chip").forEach((b) => b.classList.toggle("is-selected", b === btn));
      syncComposerControls();
      els.requestInput.focus();
    });
  });

  els.requestInput.addEventListener("input", () => {
    clearError();
    document.querySelectorAll(".starter-chip").forEach((b) => b.classList.remove("is-selected"));
    syncComposerControls();
  });

  els.requestInput.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      if (els.requestInput.value.trim()) analyze(els.requestInput.value);
    }
  });

  els.analyzeBtn.addEventListener("click", () => analyze(els.requestInput.value));
  els.fallbackDemoBtn.addEventListener("click", () => analyze(state.lastText || els.requestInput.value, "demo"));

  els.followupInput.addEventListener("input", syncFollowupControls);
  els.followupInput.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      if (els.followupInput.value.trim()) analyze(els.followupInput.value);
    }
  });
  els.followupBtn.addEventListener("click", () => analyze(els.followupInput.value));

  els.resetBtn.addEventListener("click", () => {
    showView("composer");
    syncComposerControls();
    els.requestInput.focus();
  });

  document.querySelectorAll(".count-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.filter = btn.dataset.filter;
      switchTab("review");
      updateCounts();
      renderItems();
    });
  });

  document.querySelectorAll(".tab").forEach((btn) => {
    btn.addEventListener("click", () => switchTab(btn.dataset.tab));
  });

  document.querySelectorAll("[data-jump-tab]").forEach((btn) => {
    btn.addEventListener("click", () => switchTab(btn.dataset.jumpTab));
  });

  els.editSourceBtn.addEventListener("click", () => {
    els.sourceEditInput.value = state.data.original_text;
    els.sourceDisplay.hidden = true;
    els.sourceEditWrap.hidden = false;
    els.sourceEditInput.focus();
  });

  els.cancelSourceEditBtn.addEventListener("click", () => {
    els.sourceEditWrap.hidden = true;
    els.sourceDisplay.hidden = false;
  });

  els.reanalyzeBtn.addEventListener("click", () => analyze(els.sourceEditInput.value));

  els.addChecklistForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const text = els.newChecklistInput.value.trim();
    if (!text) return;
    state.data.checklist.push({ id: `chk-${Date.now()}`, text, status: "Confirmed", done: false });
    els.newChecklistInput.value = "";
    renderChecklist();
  });

  els.addQuestionForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const text = els.newQuestionInput.value.trim();
    if (!text) return;
    state.data.questions.push({
      id: `q-${Date.now()}`,
      priority: "Medium",
      source: "Added",
      question: text,
      why: "",
      include: true,
    });
    els.newQuestionInput.value = "";
    updateCounts();
    renderQuestions();
    renderQuestionsPreview();
  });

  document.querySelectorAll("[data-copy]").forEach((btn) => {
    btn.addEventListener("click", () => copy(btn.dataset.copy, btn));
  });

  syncComposerControls();
  syncFollowupControls();
})();
