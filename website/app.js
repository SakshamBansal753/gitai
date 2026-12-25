/* ==========================================================================
   GitAI — Interactive Marketing & Documentation Controller
   Zero dependencies, progressive enhancement, respects prefers-reduced-motion
   ========================================================================== */

(function () {
  "use strict";

  const DATA = window.GITAI_DATA;
  const reducedMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ------------------------------------------------------------------------
     Helpers: Toast & Clipboard Copy
     ------------------------------------------------------------------------ */
  let toastTimer = null;
  function showToast(message) {
    let el = document.getElementById("gitai-toast");
    if (!el) {
      el = document.createElement("div");
      el.id = "gitai-toast";
      el.className = "toast";
      el.setAttribute("role", "status");
      el.setAttribute("aria-live", "polite");
      document.body.appendChild(el);
    }
    el.textContent = message;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 2000);
  }

  async function copyText(text, triggerEl, label = "Copied") {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
      }
      showToast(`✓ ${label} to clipboard`);
      if (triggerEl) {
        const orig = triggerEl.dataset.origText || triggerEl.textContent;
        triggerEl.dataset.origText = orig;
        triggerEl.classList.add("copied");
        triggerEl.textContent = "Copied ✓";
        setTimeout(() => {
          triggerEl.classList.remove("copied");
          triggerEl.textContent = orig;
        }, 1600);
      }
    } catch {
      showToast("Could not copy automatically — select & press Ctrl+C");
    }
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  /* ------------------------------------------------------------------------
     Global: Scroll Progress Bar, Sticky Nav & Mobile Drawer
     ------------------------------------------------------------------------ */
  function initChrome() {
    const bar = document.getElementById("scroll-progress");
    const nav = document.getElementById("site-nav");
    const menuBtn = document.getElementById("mobile-menu-btn");
    const drawer = document.getElementById("mobile-drawer");

    function onScroll() {
      const scrollTop = window.scrollY || document.documentElement.scrollTop;
      const docHeight = document.documentElement.scrollHeight - window.innerHeight;
      if (bar) {
        const pct = docHeight > 0 ? Math.min(100, (scrollTop / docHeight) * 100) : 0;
        bar.style.width = `${pct}%`;
      }
      if (nav) {
        nav.classList.toggle("scrolled", scrollTop > 18);
      }
    }

    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();

    if (menuBtn && drawer) {
      menuBtn.addEventListener("click", () => {
        const open = drawer.classList.toggle("open");
        menuBtn.setAttribute("aria-expanded", String(open));
      });
      drawer.querySelectorAll("a").forEach((link) => {
        link.addEventListener("click", () => {
          drawer.classList.remove("open");
          menuBtn.setAttribute("aria-expanded", "false");
        });
      });
    }

    // Bind declarative copy buttons
    document.querySelectorAll("[data-copy]").forEach((btn) => {
      btn.addEventListener("click", () => {
        copyText(btn.getAttribute("data-copy"), btn, btn.getAttribute("data-copy-label") || "Copied");
      });
    });
  }

  /* ------------------------------------------------------------------------
     Scroll Reveal & Animated Counters
     ------------------------------------------------------------------------ */
  function initReveals() {
    const els = document.querySelectorAll(".reveal");
    if (!els.length) return;
    if (reducedMotion || !("IntersectionObserver" in window)) {
      els.forEach((el) => el.classList.add("in-view"));
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("in-view");
            io.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.14, rootMargin: "0px 0px -40px 0px" }
    );
    els.forEach((el) => io.observe(el));
  }

  function initCounters() {
    const nums = document.querySelectorAll("[data-count-to]");
    if (!nums.length) return;

    function animate(el) {
      const target = Number(el.getAttribute("data-count-to"));
      const suffix = el.getAttribute("data-count-suffix") || "";
      const setCounter = (val) => {
        el.textContent = String(val);
        if (suffix) {
          const span = document.createElement("span");
          span.className = "unit";
          span.textContent = suffix;
          el.appendChild(span);
        }
      };
      if (reducedMotion || target === 0) {
        setCounter(target);
        return;
      }
      const duration = 900;
      const start = performance.now();
      function tick(now) {
        const t = Math.min(1, (now - start) / duration);
        const eased = 1 - Math.pow(1 - t, 3);
        setCounter(Math.round(eased * target));
        if (t < 1) requestAnimationFrame(tick);
      }
      requestAnimationFrame(tick);
    }

    if (!("IntersectionObserver" in window)) {
      nums.forEach(animate);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            animate(entry.target);
            io.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.4 }
    );
    nums.forEach((el) => io.observe(el));
  }

  /* ------------------------------------------------------------------------
     Hero Interactive Terminal & Pipeline Simulator
     ------------------------------------------------------------------------ */
  function initSimulator() {
    const chipsWrap = document.getElementById("sim-chips");
    const promptEl = document.getElementById("sim-prompt-text");
    const jsonEl = document.getElementById("sim-json");
    const outEl = document.getElementById("sim-output-text");
    const metaEl = document.getElementById("sim-output-meta");
    const stages = Array.from(document.querySelectorAll(".sim-stage"));
    if (!chipsWrap || !promptEl || !jsonEl || !outEl) return;

    let runToken = 0;

    function highlightJson(obj) {
      const raw = JSON.stringify(obj, null, 2);
      return escapeHtml(raw)
        .replace(/(&quot;[^&]+&quot;)(\s*:)/g, '<span class="tok-kw">$1</span>$2')
        .replace(/:\s*(&quot;[^&]*&quot;)/g, ': <span class="tok-str">$1</span>')
        .replace(/:\s*(true|false|null|\d+)/g, ': <span class="tok-num">$1</span>');
    }

    function playScenario(idx) {
      const scenario = DATA.simulatorScenarios[idx];
      if (!scenario) return;
      const myToken = ++runToken;

      chipsWrap.querySelectorAll(".sim-chip").forEach((c, i) => {
        c.classList.toggle("active", i === idx);
      });

      stages.forEach((s) => s.classList.remove("running", "done"));
      jsonEl.style.opacity = "0.25";
      outEl.parentElement.style.opacity = "0.25";
      promptEl.textContent = "";
      outEl.textContent = "Routing query through GitAI pipeline...";
      if (metaEl) metaEl.textContent = "Pending";

      const fullPrompt = scenario.prompt;

      if (reducedMotion) {
        promptEl.textContent = fullPrompt;
        stages.forEach((s) => s.classList.add("done"));
        jsonEl.innerHTML = highlightJson(scenario.decision);
        jsonEl.style.opacity = "1";
        outEl.textContent = scenario.output;
        if (metaEl) metaEl.textContent = scenario.latency;
        outEl.parentElement.style.opacity = "1";
        return;
      }

      // 1. Type prompt
      let charIdx = 0;
      const typeStep = () => {
        if (myToken !== runToken) return;
        charIdx += 2;
        promptEl.textContent = fullPrompt.slice(0, charIdx);
        if (charIdx < fullPrompt.length) {
          setTimeout(typeStep, 18);
        } else {
          promptEl.textContent = fullPrompt;
          runStages(0);
        }
      };

      // 2. Step through 4 pipeline stages
      const runStages = (sIdx) => {
        if (myToken !== runToken) return;
        if (sIdx > 0) {
          stages[sIdx - 1].classList.remove("running");
          stages[sIdx - 1].classList.add("done");
        }
        if (sIdx === 2) {
          jsonEl.innerHTML = highlightJson(scenario.decision);
          jsonEl.style.opacity = "1";
        }
        if (sIdx < stages.length) {
          stages[sIdx].classList.add("running");
          setTimeout(() => runStages(sIdx + 1), 280);
        } else {
          outEl.textContent = scenario.output;
          if (metaEl) metaEl.textContent = scenario.latency;
          outEl.parentElement.style.opacity = "1";
        }
      };

      typeStep();
    }

    chipsWrap.innerHTML = DATA.simulatorScenarios
      .map(
        (s, i) =>
          `<button type="button" class="sim-chip${i === 0 ? " active" : ""}" data-sim-idx="${i}">${escapeHtml(s.label)}</button>`
      )
      .join("");

    chipsWrap.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-sim-idx]");
      if (btn) playScenario(Number(btn.dataset.simIdx));
    });

    playScenario(0);
  }

  /* ------------------------------------------------------------------------
     Interactive Architecture / Request Lifecycle Explorer
     ------------------------------------------------------------------------ */
  function initArchitectureExplorer() {
    const listEl = document.getElementById("arch-steps");
    const metaTag = document.getElementById("arch-detail-tag");
    const metaFile = document.getElementById("arch-detail-file");
    const titleEl = document.getElementById("arch-detail-title");
    const descEl = document.getElementById("arch-detail-desc");
    const bulletsEl = document.getElementById("arch-detail-bullets");
    const svgNodes = document.querySelectorAll("[data-arch-node]");
    if (!listEl || !titleEl) return;

    function selectStep(idx) {
      const step = DATA.lifecycleSteps[idx];
      if (!step) return;

      listEl.querySelectorAll(".arch-step").forEach((b, i) => {
        b.classList.toggle("active", i === idx);
        b.setAttribute("aria-selected", String(i === idx));
      });

      if (metaTag) metaTag.textContent = `Stage ${step.num} · ${step.tag}`;
      if (metaFile) metaFile.textContent = step.file;
      titleEl.textContent = step.title;
      descEl.textContent = step.desc;
      bulletsEl.innerHTML = step.bullets.map((b) => `<li>${escapeHtml(b)}</li>`).join("");

      svgNodes.forEach((node) => {
        const id = node.getAttribute("data-arch-node");
        const active = step.activeNodes.includes(id);
        const rect = node.querySelector("rect");
        const text = node.querySelector("text");
        if (rect) {
          rect.setAttribute("fill", active ? "#D94126" : "#23201D");
          rect.setAttribute("stroke", active ? "#F4F0E8" : "#443D36");
        }
        if (text) {
          text.setAttribute("fill", active ? "#FCFBF8" : "#C9C0B4");
        }
      });
    }

    listEl.innerHTML = DATA.lifecycleSteps
      .map(
        (s, i) => `
        <button type="button" class="arch-step${i === 0 ? " active" : ""}" role="tab" aria-selected="${i === 0}" data-arch-idx="${i}">
          <span class="arch-step-num">${s.num}</span>
          <span>
            <span class="arch-step-title" style="display:block">${escapeHtml(s.title)}</span>
            <span class="arch-step-file" style="display:block">${escapeHtml(s.file)}</span>
          </span>
          <span class="arch-step-arrow" aria-hidden="true">→</span>
        </button>`
      )
      .join("");

    listEl.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-arch-idx]");
      if (btn) selectStep(Number(btn.dataset.archIdx));
    });

    selectStep(0);
  }

  /* ------------------------------------------------------------------------
     Tool Explorer Catalog (Landing Grid)
     ------------------------------------------------------------------------ */
  function initToolExplorer() {
    const grid = document.getElementById("tools-grid");
    const searchInput = document.getElementById("tool-search");
    const tabs = document.querySelectorAll("[data-server-filter]");
    if (!grid) return;

    let filter = "all";
    let query = "";

    function render() {
      const q = query.trim().toLowerCase();
      const filtered = DATA.tools.filter((t) => {
        if (filter !== "all" && t.server !== filter) return false;
        if (!q) return true;
        return (
          t.name.toLowerCase().includes(q) ||
          t.description.toLowerCase().includes(q) ||
          t.server.toLowerCase().includes(q) ||
          t.example.toLowerCase().includes(q) ||
          t.params.some((p) => p.name.toLowerCase().includes(q))
        );
      });

      if (!filtered.length) {
        grid.innerHTML = `<div style="grid-column:1/-1;padding:36px;text-align:center;border:1px dashed var(--rule);border-radius:var(--radius-sm);color:var(--ink-muted);font-family:var(--font-mono);font-size:13px;">No tools matched "${escapeHtml(query)}". Try "repo", "branch", or "issue".</div>`;
        return;
      }

      grid.innerHTML = filtered
        .map((t) => {
          const badgeClass = t.server === "github_server" ? "tag-vermilion" : "tag-ochre";
          const paramBadges = t.params
            .map((p) => `<span class="tag">${escapeHtml(p.name)}${p.required ? "*" : ""}</span>`)
            .join("");
          const guardHtml = t.guard ? `<span class="tool-guard-note">⚠ ${escapeHtml(t.guard)}</span>` : "";
          const copyCmd = `gitai "${t.example}"`;
          return `
            <article class="tool-card">
              <div class="tool-card-top">
                <span class="tool-name">${escapeHtml(t.name)}()</span>
                <span class="tag ${badgeClass}">${escapeHtml(t.server)}</span>
              </div>
              <p class="tool-desc">${escapeHtml(t.description)}</p>
              ${guardHtml}
              <div class="tool-params">${paramBadges}</div>
              <div class="tool-example">
                <code title="${escapeHtml(copyCmd)}">"${escapeHtml(t.example)}"</code>
                <button type="button" class="mini-copy" data-copy-cmd="${escapeHtml(copyCmd)}">Copy</button>
              </div>
            </article>`;
        })
        .join("");

      grid.querySelectorAll("[data-copy-cmd]").forEach((btn) => {
        btn.addEventListener("click", () => copyText(btn.dataset.copyCmd, btn, "Command copied"));
      });
    }

    tabs.forEach((tab) => {
      tab.addEventListener("click", () => {
        tabs.forEach((t) => t.classList.remove("active"));
        tab.classList.add("active");
        filter = tab.getAttribute("data-server-filter");
        render();
      });
    });

    if (searchInput) {
      searchInput.addEventListener("input", () => {
        query = searchInput.value;
        render();
      });
    }

    render();
  }

  /* ------------------------------------------------------------------------
     Security Comparison Toggle
     ------------------------------------------------------------------------ */
  function initSecurityCompare() {
    const list = document.getElementById("compare-list");
    const btns = document.querySelectorAll("[data-compare]");
    if (!list || !btns.length) return;

    function render(mode) {
      const items = DATA.securityCompare[mode] || [];
      list.innerHTML = items
        .map(
          (item) => `
          <div class="compare-row">
            <span class="compare-icon${item.warn ? " warn" : ""}">${item.icon}</span>
            <div>
              <strong>${escapeHtml(item.title)}</strong>
              <span>${escapeHtml(item.desc)}</span>
            </div>
          </div>`
        )
        .join("");
    }

    btns.forEach((btn) => {
      btn.addEventListener("click", () => {
        btns.forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        render(btn.getAttribute("data-compare"));
      });
    });

    render("gitai");
  }

  /* ------------------------------------------------------------------------
     5-Model Groq Failover Visualizer
     ------------------------------------------------------------------------ */
  function initFailover() {
    const chainEl = document.getElementById("failover-chain");
    const logEl = document.getElementById("failover-log");
    const simBtn = document.getElementById("simulate-failover-btn");
    if (!chainEl || !logEl) return;

    let timerIds = [];

    function clearTimers() {
      timerIds.forEach((id) => clearTimeout(id));
      timerIds = [];
    }

    function renderNodes(states) {
      chainEl.innerHTML = DATA.failoverModels
        .map((m, i) => {
          const st = states[i] || { cls: "", status: m.role };
          return `
            <div class="model-node ${st.cls}">
              <div class="model-rank">${escapeHtml(m.rank)}</div>
              <div class="model-id">${escapeHtml(m.id)}</div>
              <div class="model-status">${escapeHtml(st.status)}</div>
            </div>`;
        })
        .join("");
    }

    renderNodes([{ cls: "state-active", status: "● Ready (Primary)" }]);

    if (simBtn) {
      simBtn.addEventListener("click", () => {
        clearTimers();
        simBtn.disabled = true;
        simBtn.textContent = "Simulating...";

        const states = [];
        logEl.textContent = "Sending routing prompt to openai/gpt-oss-120b...";
        states[0] = { cls: "state-active", status: "Invoking..." };
        renderNodes(states);

        timerIds.push(
          setTimeout(() => {
            states[0] = { cls: "state-error", status: "✕ 404 model_not_found" };
            states[1] = { cls: "state-active", status: "Retrying fallback..." };
            logEl.textContent = "Caught 404 on openai/gpt-oss-120b → Failing over automatically to openai/gpt-oss-20b...";
            renderNodes(states);
          }, 700)
        );

        timerIds.push(
          setTimeout(() => {
            states[1] = { cls: "state-error", status: "✕ 400 decommissioned" };
            states[2] = { cls: "state-active", status: "Retrying fallback..." };
            logEl.textContent = "Caught decommissioned error → Switching to qwen/qwen3.8-27b...";
            renderNodes(states);
          }, 1500)
        );

        timerIds.push(
          setTimeout(() => {
            states[2] = { cls: "state-active", status: "✓ 200 OK · JSON Validated" };
            logEl.textContent = "✓ Response succeeded on qwen/qwen3.8-27b. Session promoted to healthy model with zero user disruption.";
            renderNodes(states);
            simBtn.disabled = false;
            simBtn.textContent = "Replay 404 Failover";
          }, 2350)
        );
      });
    }
  }

  /* ------------------------------------------------------------------------
     Tabbed SDK & CLI Code Switcher
     ------------------------------------------------------------------------ */
  function initCodeSwitcher() {
    const tabGroup = document.getElementById("code-tab-group");
    const pre = document.getElementById("code-switcher-pre");
    const copyBtn = document.getElementById("code-switcher-copy");
    if (!tabGroup || !pre) return;

    const keys = Object.keys(DATA.codeTabs);
    let currentKey = keys[0];

    function render(key) {
      currentKey = key;
      const item = DATA.codeTabs[key];
      if (!item) return;
      tabGroup.querySelectorAll(".code-tab").forEach((b) => {
        b.classList.toggle("active", b.dataset.codeKey === key);
      });
      pre.innerHTML = `<code>${item.code}</code>`;
    }

    tabGroup.innerHTML = keys
      .map(
        (k, i) =>
          `<button type="button" class="code-tab${i === 0 ? " active" : ""}" data-code-key="${k}">${escapeHtml(DATA.codeTabs[k].label)}</button>`
      )
      .join("");

    tabGroup.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-code-key]");
      if (btn) render(btn.dataset.codeKey);
    });

    if (copyBtn) {
      copyBtn.addEventListener("click", () => {
        copyText(pre.innerText, copyBtn, "Snippet copied");
      });
    }

    render(currentKey);
  }

  /* ------------------------------------------------------------------------
     Documentation Hub Rendering (docs.html)
     ------------------------------------------------------------------------ */
  function initDocsHub() {
    const docsToolList = document.getElementById("docs-tool-list");
    const docsEnvBody = document.getElementById("docs-env-body");
    const docsCliBody = document.getElementById("docs-cli-body");
    const faqList = document.getElementById("docs-faq-list");
    const sidebarSearch = document.getElementById("docs-search-input");
    const sidebarLinks = document.querySelectorAll(".docs-nav-link");
    const sidebar = document.getElementById("docs-sidebar");
    const mobileToggle = document.getElementById("docs-mobile-toggle");

    // 1. Render complete 12-tool API reference
    if (docsToolList) {
      docsToolList.innerHTML = DATA.tools
        .map((t) => {
          const badgeCls = t.server === "github_server" ? "tag-vermilion" : "tag-ochre";
          const rows = t.params
            .map(
              (p) => `
              <tr>
                <td><code>${escapeHtml(p.name)}</code></td>
                <td><code>${escapeHtml(p.type)}</code></td>
                <td>${p.required ? '<span class="tag tag-vermilion">required</span>' : '<span class="tag">optional</span>'}</td>
                <td><code>${escapeHtml(p.default || "—")}</code></td>
              </tr>`
            )
            .join("");

          return `
            <article class="doc-tool-entry" id="tool-${escapeHtml(t.name)}">
              <div class="doc-tool-entry-head">
                <code>${escapeHtml(t.name)}()</code>
                <span class="tag ${badgeCls}">${escapeHtml(t.server)}</span>
              </div>
              <p style="margin:0 0 10px;">${escapeHtml(t.description)}</p>
              ${t.guard ? `<div class="callout" style="margin:10px 0;"><strong>Guardrail</strong>${escapeHtml(t.guard)} — ${escapeHtml(t.notes)}</div>` : `<p style="font-size:0.86rem;color:var(--ink-muted);margin:0 0 12px;">${escapeHtml(t.notes)}</p>`}
              <div class="doc-table-wrap" style="margin:10px 0 12px;">
                <table class="doc-table">
                  <thead>
                    <tr><th>Parameter</th><th>Type</th><th>Required</th><th>Default</th></tr>
                  </thead>
                  <tbody>${rows}</tbody>
                </table>
              </div>
              <div class="tool-example">
                <code>gitai "${escapeHtml(t.example)}"</code>
                <button type="button" class="mini-copy" data-copy-doc='gitai "${escapeHtml(t.example)}"'>Copy</button>
              </div>
            </article>`;
        })
        .join("");

      docsToolList.querySelectorAll("[data-copy-doc]").forEach((b) => {
        b.addEventListener("click", () => copyText(b.getAttribute("data-copy-doc"), b, "Command copied"));
      });
    }

    // 2. Render environment variables table
    if (docsEnvBody) {
      docsEnvBody.innerHTML = DATA.envVars
        .map(
          (v) => `
          <tr>
            <td><code>${escapeHtml(v.name)}</code></td>
            <td><span class="tag">${escapeHtml(v.scope)}</span></td>
            <td><code>${escapeHtml(v.defaultVal)}</code></td>
            <td>${escapeHtml(v.desc)}</td>
          </tr>`
        )
        .join("");
    }

    // 3. Render CLI flags table
    if (docsCliBody) {
      docsCliBody.innerHTML = DATA.cliFlags
        .map(
          (c) => `
          <tr>
            <td><code>${escapeHtml(c.flag)}</code></td>
            <td>${escapeHtml(c.desc)}</td>
          </tr>`
        )
        .join("");
    }

    // 4. Render FAQ accordion
    if (faqList) {
      faqList.innerHTML = DATA.faqs
        .map(
          (f, i) => `
          <div class="faq-item${i === 0 ? " open" : ""}">
            <button type="button" class="faq-q" aria-expanded="${i === 0}">
              <span>${escapeHtml(f.q)}</span>
              <span class="faq-plus" aria-hidden="true">+</span>
            </button>
            <div class="faq-a" style="${i === 0 ? "max-height:240px;" : ""}">
              <div class="faq-a-inner">${escapeHtml(f.a)}</div>
            </div>
          </div>`
        )
        .join("");

      faqList.querySelectorAll(".faq-q").forEach((btn) => {
        btn.addEventListener("click", () => {
          const item = btn.closest(".faq-item");
          const body = item.querySelector(".faq-a");
          const isOpen = item.classList.toggle("open");
          btn.setAttribute("aria-expanded", String(isOpen));
          body.style.maxHeight = isOpen ? `${body.scrollHeight}px` : "0px";
        });
      });
    }

    // 5. Docs sidebar filter search
    if (sidebarSearch && sidebarLinks.length) {
      sidebarSearch.addEventListener("input", () => {
        const q = sidebarSearch.value.trim().toLowerCase();
        sidebarLinks.forEach((link) => {
          const match = !q || link.textContent.toLowerCase().includes(q);
          link.style.display = match ? "block" : "none";
        });
        // Also filter tool entries inside docs if user searches a tool name
        if (docsToolList) {
          docsToolList.querySelectorAll(".doc-tool-entry").forEach((entry) => {
            const match = !q || entry.textContent.toLowerCase().includes(q);
            entry.style.display = match ? "block" : "none";
          });
        }
      });
    }

    // 6. Scroll-spy active link in Docs sidebar
    const docSections = document.querySelectorAll(".docs-section[id]");
    if (docSections.length && sidebarLinks.length && "IntersectionObserver" in window) {
      const spy = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              const id = entry.target.id;
              sidebarLinks.forEach((l) => {
                l.classList.toggle("active", l.getAttribute("href") === `#${id}`);
              });
            }
          });
        },
        { rootMargin: "-20% 0px -65% 0px" }
      );
      docSections.forEach((sec) => spy.observe(sec));
    }

    // 7. Mobile docs drawer toggle
    if (mobileToggle && sidebar) {
      mobileToggle.addEventListener("click", () => {
        const open = sidebar.classList.toggle("open");
        mobileToggle.setAttribute("aria-expanded", String(open));
      });
      sidebarLinks.forEach((l) => {
        l.addEventListener("click", () => {
          sidebar.classList.remove("open");
          mobileToggle.setAttribute("aria-expanded", "false");
        });
      });
    }

    // 8. Code block copy buttons inside docs
    document.querySelectorAll(".doc-code-wrap .copy-icon-btn").forEach((btn) => {
      if (btn.hasAttribute("data-copy")) return;
      btn.addEventListener("click", () => {
        const pre = btn.closest(".doc-code-wrap").querySelector("pre");
        if (pre) copyText(pre.innerText, btn, "Code copied");
      });
    });
  }

  /* ------------------------------------------------------------------------
     GSAP 3.12 + ScrollTrigger Motion Choreography
     Progressive enhancement: falls back cleanly to CSS if GSAP is absent
     ------------------------------------------------------------------------ */
  function initGsapAnimations() {
    if (!window.gsap || reducedMotion) return;
    const gsap = window.gsap;
    const hasST = Boolean(window.ScrollTrigger);
    if (hasST) gsap.registerPlugin(window.ScrollTrigger);

    document.documentElement.classList.add("gsap-ready");

    // 1. Editorial Hero Timeline Entrance
    const heroItems = document.querySelectorAll(".hero-reveal");
    if (heroItems.length) {
      gsap.fromTo(
        heroItems,
        { y: 28, opacity: 0 },
        {
          y: 0,
          opacity: 1,
          duration: 0.78,
          ease: "power3.out",
          stagger: 0.085,
          clearProps: "transform",
        }
      );
    }

    if (!hasST) return;

    // 2. Hero Grid Subtle Scroll Parallax
    const heroEl = document.querySelector(".hero");
    if (heroEl) {
      gsap.to(heroEl, {
        backgroundPositionY: "84px",
        ease: "none",
        scrollTrigger: {
          trigger: heroEl,
          start: "top top",
          end: "bottom top",
          scrub: true,
        },
      });
    }

    // 3. Scroll-linked 3D Camera Tilt & Spin
    const stage3d = document.getElementById("model-3d");
    if (stage3d && window.GITAI_3D) {
      window.ScrollTrigger.create({
        trigger: stage3d,
        start: "top bottom",
        end: "bottom top",
        scrub: true,
        onUpdate: (self) => window.GITAI_3D.setScrollProgress(self.progress),
      });
    }

    // 4. Staggered Section Reveals
    const staggerGroups = [
      { sel: ".metric-cell", y: 22, stagger: 0.07 },
      { sel: ".pillar-card", y: 28, stagger: 0.1 },
      { sel: ".arch-step", x: -18, y: 0, stagger: 0.055 },
      { sel: ".tool-card", y: 24, stagger: 0.045 },
      { sel: ".sec-card", y: 24, stagger: 0.08 },
      { sel: ".model-node", y: 20, stagger: 0.07 },
      { sel: ".docs-section", y: 20, stagger: 0.06 },
    ];

    staggerGroups.forEach(({ sel, x = 0, y = 24, stagger = 0.07 }) => {
      const nodes = document.querySelectorAll(sel);
      if (!nodes.length) return;
      if (sel === ".docs-section") {
        nodes.forEach((node) => {
          gsap.fromTo(
            node,
            { y, opacity: 0 },
            {
              y: 0,
              opacity: 1,
              duration: 0.58,
              ease: "power2.out",
              clearProps: "transform",
              scrollTrigger: { trigger: node, start: "top 90%", once: true },
            }
          );
        });
        return;
      }

      const parent = nodes[0].parentElement;
      gsap.fromTo(
        nodes,
        { x, y, opacity: 0 },
        {
          x: 0,
          y: 0,
          opacity: 1,
          duration: 0.65,
          ease: "power3.out",
          stagger,
          clearProps: "transform",
          scrollTrigger: {
            trigger: parent,
            start: "top 86%",
            once: true,
          },
        }
      );
    });

    // 5. Standalone Editorial Frame Reveals
    [".stage3d-copy", ".stage3d-frame", ".arch-detail-panel", ".compare-box", ".failover-band", ".code-window", ".cta-inner"].forEach(
      (sel) => {
        const el = document.querySelector(sel);
        if (!el) return;
        gsap.fromTo(
          el,
          { y: 26, opacity: 0 },
          {
            y: 0,
            opacity: 1,
            duration: 0.72,
            ease: "power3.out",
            clearProps: "transform",
            scrollTrigger: { trigger: el, start: "top 88%", once: true },
          }
        );
      }
    );

    // 6. Tactile Micro-Interactions on Switches
    document.querySelectorAll("[data-3d-mode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const frame = document.querySelector(".stage3d-frame");
        if (frame) {
          gsap.fromTo(frame, { scale: 0.985 }, { scale: 1, duration: 0.38, ease: "back.out(1.8)", clearProps: "transform" });
        }
        if (window.GITAI_3D) window.GITAI_3D.pulse();
      });
    });

    document.querySelectorAll(".code-tab").forEach((btn) => {
      btn.addEventListener("click", () => {
        const pre = document.getElementById("code-switcher-pre");
        if (pre) {
          gsap.fromTo(pre, { opacity: 0.35, y: 8 }, { opacity: 1, y: 0, duration: 0.32, ease: "power2.out", clearProps: "transform" });
        }
      });
    });

    document.querySelectorAll(".arch-step").forEach((btn) => {
      btn.addEventListener("click", () => {
        const title = document.getElementById("arch-detail-title");
        if (title) {
          gsap.fromTo(title, { opacity: 0.2, y: 10 }, { opacity: 1, y: 0, duration: 0.34, ease: "power2.out", clearProps: "transform" });
        }
      });
    });

    document.querySelectorAll(".compare-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const rows = document.querySelectorAll(".compare-row");
        if (rows.length) {
          gsap.fromTo(rows, { x: -12, opacity: 0.2 }, { x: 0, opacity: 1, duration: 0.32, stagger: 0.05, ease: "power2.out", clearProps: "transform" });
        }
      });
    });
  }

  /* ------------------------------------------------------------------------
     Boot
     ------------------------------------------------------------------------ */
  document.addEventListener("DOMContentLoaded", () => {
    initChrome();
    initReveals();
    initCounters();
    initSimulator();
    initArchitectureExplorer();
    initToolExplorer();
    initSecurityCompare();
    initFailover();
    initCodeSwitcher();
    initDocsHub();
    initGsapAnimations();
  });
})();
