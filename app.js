/* =====================================================================
   Tiếng Trung Quảng Đông A–Z • Đối Chiếu Phổ Thông (Pure ES6 Vanilla JS)
   Zero heavy dependencies • Offline-First PWA • Dual-Engine Audio
   ===================================================================== */
(function () {
  "use strict";

  const DATA = window.CANTONESE_APP_DATA;
  const STORAGE_KEY = "qd_app_state_v1";
  const AUDIO_CACHE_NAME = "cantonese-az-audio-v1";

  if (!DATA) {
    document.body.innerHTML = "<p style='padding:24px;font-family:sans-serif'>Không tải được dữ liệu học tập (./data/curriculum.js). Vui lòng tải lại trang.</p>";
    return;
  }

  /* -------------------- Default State & Persistence -------------------- */
  const todayStr = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };

  function defaultState() {
    return {
      mode: "both",            // "hk" | "both" | "cn"
      speed: 0.9,              // 0.7 | 0.9 | 1.0
      fontScale: 1.0,          // 0.88 .. 1.24
      dark: false,
      showVnPhonetic: true,
      onlyUnmastered: false,
      moduleFilter: "all",
      audioEngine: "mp3",      // "mp3" | "speech"
      mastered: {},            // { [phraseId]: true }
      saved: {},               // { [phraseId]: true }
      srs: {},                 // { [phraseId]: { level, due } }
      activeDialogueId: DATA.dialogues[0] ? DATA.dialogues[0].id : "d1",
      hideDialogueVi: false,
      streak: 1,
      lastStudyDate: todayStr(),
    };
  }

  function loadState() {
    const base = defaultState();
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        Object.assign(base, parsed);
        base.mastered = parsed.mastered || {};
        base.saved = parsed.saved || {};
        base.srs = parsed.srs || {};
      }
    } catch (_) {}
    // Update streak
    const today = todayStr();
    if (base.lastStudyDate !== today) {
      const prev = new Date(base.lastStudyDate + "T00:00:00");
      const now = new Date(today + "T00:00:00");
      const diffDays = Math.round((now - prev) / 86400000);
      base.streak = diffDays === 1 ? (base.streak || 1) + 1 : 1;
      base.lastStudyDate = today;
    }
    return base;
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (_) {}
  }

  const state = loadState();
  saveState();

  /* -------------------- Utilities -------------------- */
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  function esc(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function normText(str) {
    return String(str || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/g, "d");
  }

  let toastTimer = null;
  function showToast(msg, ms = 2600) {
    const el = $("#toast");
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.hidden = true;
    }, ms);
  }

  const moduleMap = {};
  DATA.modules.forEach((m) => { moduleMap[m.id] = m; });

  const phraseMap = {};
  DATA.phrases.forEach((p) => { phraseMap[p.id] = p; });

  /* -------------------- Dual-Engine Audio Manager -------------------- */
  const AudioManager = {
    el: new Audio(),
    sequenceToken: 0,
    activeHighlightEl: null,
    voices: [],
    hasHkVoice: false,
    hasCnVoice: false,

    init() {
      this.el.preload = "none";
      this.refreshVoices();
      if ("speechSynthesis" in window && window.speechSynthesis) {
        try {
          window.speechSynthesis.onvoiceschanged = () => {
            this.refreshVoices();
            updateOfflineStatusUI();
          };
        } catch (_) {}
      }
    },

    refreshVoices() {
      if (!("speechSynthesis" in window) || !window.speechSynthesis) {
        this.voices = [];
        this.hasHkVoice = false;
        this.hasCnVoice = false;
        return;
      }
      try {
        this.voices = window.speechSynthesis.getVoices() || [];
      } catch (_) {
        this.voices = [];
      }
      this.hasHkVoice = this.voices.some((v) => /zh[-_]hk|yue|cantonese/i.test(`${v.lang} ${v.name}`));
      this.hasCnVoice = this.voices.some((v) => /zh[-_]cn|zh[-_]tw|mandarin|cmn/i.test(`${v.lang} ${v.name}`));
    },

    pickVoice(lang) {
      if (!this.voices.length) this.refreshVoices();
      if (lang === "hk") {
        return (
          this.voices.find((v) => /zh[-_]hk/i.test(v.lang)) ||
          this.voices.find((v) => /yue|cantonese/i.test(`${v.lang} ${v.name}`)) ||
          this.voices.find((v) => /zh[-_]tw/i.test(v.lang)) ||
          this.voices.find((v) => /^zh/i.test(v.lang)) ||
          null
        );
      }
      return (
        this.voices.find((v) => /zh[-_]cn/i.test(v.lang)) ||
        this.voices.find((v) => /^zh/i.test(v.lang)) ||
        null
      );
    },

    setHighlight(domEl) {
      if (this.activeHighlightEl) {
        this.activeHighlightEl.classList.remove("is-playing");
      }
      this.activeHighlightEl = domEl || null;
      if (this.activeHighlightEl) {
        this.activeHighlightEl.classList.add("is-playing");
      }
    },

    setStopVisible(visible) {
      const btn = $("#btnStopAudio");
      if (btn) btn.hidden = !visible;
    },

    stop() {
      this.sequenceToken += 1;
      try {
        this.el.pause();
        this.el.currentTime = 0;
      } catch (_) {}
      if ("speechSynthesis" in window && window.speechSynthesis) {
        try { window.speechSynthesis.cancel(); } catch (_) {}
      }
      this.setHighlight(null);
      this.setStopVisible(false);
    },

    speakSpeech(text, lang) {
      return new Promise((resolve) => {
        if (!("speechSynthesis" in window) || !window.speechSynthesis) {
          showToast("Thiết bị không hỗ trợ Web Speech API.");
          resolve(false);
          return;
        }
        try {
          window.speechSynthesis.cancel();
          const utter = new SpeechSynthesisUtterance(String(text || "").replace(/\s*\/\s*/g, "，"));
          const voice = this.pickVoice(lang);
          if (voice) utter.voice = voice;
          utter.lang = lang === "hk" ? "zh-HK" : "zh-CN";
          utter.rate = Math.max(0.6, Math.min(1.2, state.speed));
          utter.onend = () => resolve(true);
          utter.onerror = () => resolve(false);
          window.speechSynthesis.speak(utter);
        } catch (_) {
          resolve(false);
        }
      });
    },

    playMp3(file) {
      return new Promise((resolve) => {
        if (!file) { resolve(false); return; }
        const src = `./audio/${file}`;
        const audio = this.el;
        let settled = false;
        const finish = (ok) => {
          if (settled) return;
          settled = true;
          audio.onended = null;
          audio.onerror = null;
          resolve(ok);
        };
        try {
          audio.pause();
          audio.src = src;
          audio.playbackRate = state.speed;
          audio.onended = () => finish(true);
          audio.onerror = () => finish(false);
          const p = audio.play();
          if (p && typeof p.catch === "function") {
            p.catch(() => finish(false));
          }
        } catch (_) {
          finish(false);
        }
      });
    },

    async playItem(item, opts = {}) {
      // item: { file, text, lang: "hk"|"cn", el? }
      const token = opts.token != null ? opts.token : (++this.sequenceToken);
      if (opts.token == null) {
        try { this.el.pause(); } catch (_) {}
        if ("speechSynthesis" in window && window.speechSynthesis) {
          try { window.speechSynthesis.cancel(); } catch (_) {}
        }
      }
      if (token !== this.sequenceToken) return;
      if (item.el !== undefined) this.setHighlight(item.el);
      this.setStopVisible(true);

      let ok = false;
      if (state.audioEngine === "mp3" && item.file) {
        ok = await this.playMp3(item.file);
      }
      if (!ok && token === this.sequenceToken && item.text) {
        ok = await this.speakSpeech(item.text, item.lang);
      }
      if (opts.token == null && token === this.sequenceToken) {
        this.setHighlight(null);
        this.setStopVisible(false);
      }
      return ok;
    },

    async playSequence(items) {
      this.stop();
      const token = this.sequenceToken;
      this.setStopVisible(true);
      for (let i = 0; i < items.length; i++) {
        if (token !== this.sequenceToken) break;
        const item = items[i];
        await this.playItem(item, { token });
        if (token !== this.sequenceToken) break;
        if (i < items.length - 1) {
          await new Promise((r) => setTimeout(r, 340));
        }
      }
      if (token === this.sequenceToken) {
        this.setHighlight(null);
        this.setStopVisible(false);
      }
    },
  };

  /* -------------------- Theme / Font / Mode Controls -------------------- */
  function applyDisplaySettings() {
    document.documentElement.style.setProperty("--font-scale", String(state.fontScale));
    document.body.classList.toggle("theme-dark", Boolean(state.dark));
    const themeBtn = $("#btnThemeToggle");
    if (themeBtn) themeBtn.textContent = state.dark ? "☀️" : "🌙";

    $$(".mode-btn").forEach((btn) => {
      const active = btn.dataset.mode === state.mode;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-selected", active ? "true" : "false");
    });

    $$(".speed-btn").forEach((btn) => {
      btn.classList.toggle("active", Number(btn.dataset.speed) === Number(state.speed));
    });

    const engSel = $("#audioEngineSelect");
    if (engSel) engSel.value = state.audioEngine;

    const chkVn = $("#chkShowVnPhonetic");
    if (chkVn) chkVn.checked = Boolean(state.showVnPhonetic);

    const chkUn = $("#chkOnlyUnmastered");
    if (chkUn) chkUn.checked = Boolean(state.onlyUnmastered);
  }

  function setMode(newMode) {
    state.mode = newMode;
    saveState();
    applyDisplaySettings();
    renderPhraseList();
    renderDialogueStage();
    renderSavedList();
    if (fcDeck.length) {
      renderFlashcard();
    }
    if (!$("#partnerModal").hidden && activeModalPhrase) {
      fillPartnerModal(activeModalPhrase);
    }
  }

  /* -------------------- Tab Switching -------------------- */
  let currentTab = "roadmap";

  function switchTab(tabName) {
    currentTab = tabName;
    AudioManager.stop();
    $$(".nav-tab").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.tab === tabName);
    });
    $$(".tab-panel").forEach((panel) => {
      panel.classList.toggle("active", panel.id === `tab-${tabName}`);
    });
    if (tabName === "practice") {
      renderFlashcardDeckIfNeeded();
    } else if (tabName === "notebook") {
      renderSavedList();
      updateOfflineStatusUI();
    }
  }

  /* -------------------- Helper: Language Panes HTML -------------------- */
  function buildComparePanesHTML(item, opts = {}) {
    const showHk = state.mode === "hk" || state.mode === "both";
    const showCn = state.mode === "cn" || state.mode === "both";
    const single = !(showHk && showCn);
    const hidePhonetic = !state.showVnPhonetic || opts.hidePhonetic;
    let html = `<div class="lang-compare${single ? " single-pane" : ""}">`;
    if (showHk) {
      html += `
        <div class="lang-pane pane-hk">
          <div class="pane-label-row">
            <span class="pane-label">粵 Quảng Đông (HK / Quảng Châu)</span>
          </div>
          <div class="hanzi-text" lang="zh-HK">${esc(item.hk_hanzi)}</div>
          <p class="roman-text">${esc(item.hk_jyutping)}</p>
          ${item.hk_vn_phonetic ? `<p class="vn-phonetic${hidePhonetic ? " hidden-phonetic" : ""}">Đọc gần âm: ${esc(item.hk_vn_phonetic)}</p>` : ""}
        </div>`;
    }
    if (showCn) {
      html += `
        <div class="lang-pane pane-cn">
          <div class="pane-label-row">
            <span class="pane-label">普 Phổ Thông (Đối chiếu)</span>
          </div>
          <div class="hanzi-text" lang="zh-CN">${esc(item.cn_hanzi)}</div>
          <p class="roman-text">${esc(item.cn_pinyin)}</p>
          ${item.cn_vn_phonetic ? `<p class="vn-phonetic${hidePhonetic ? " hidden-phonetic" : ""}">Đọc gần âm: ${esc(item.cn_vn_phonetic)}</p>` : ""}
        </div>`;
    }
    html += `</div>`;
    return html;
  }

  /* -------------------- TAB 1: Roadmap & Phrases -------------------- */
  function updateStats() {
    const total = DATA.phrases.length;
    const masteredCount = DATA.phrases.filter((p) => state.mastered[p.id]).length;
    const savedCount = DATA.phrases.filter((p) => state.saved[p.id]).length;
    const pct = total ? Math.round((masteredCount / total) * 100) : 0;

    $("#statMastered").textContent = `${masteredCount}/${total}`;
    $("#statSaved").textContent = String(savedCount);
    $("#statStreak").textContent = String(state.streak || 1);
    $("#overallProgressBar").style.width = `${pct}%`;
    const titleSaved = $("#savedCountTitle");
    if (titleSaved) titleSaved.textContent = String(savedCount);
  }

  function renderModuleFilters() {
    const row = $("#moduleFilterRow");
    let html = `<button class="pill-btn${state.moduleFilter === "all" ? " active" : ""}" data-mod="all" type="button">📚 Tất cả (${DATA.phrases.length})</button>`;
    DATA.modules.forEach((m) => {
      const cnt = DATA.phrases.filter((p) => p.module_id === m.id).length;
      html += `<button class="pill-btn${state.moduleFilter === m.id ? " active" : ""}" data-mod="${esc(m.id)}" type="button">${esc(m.icon)} ${esc(m.id)}: ${esc(m.title)} (${cnt})</button>`;
    });
    row.innerHTML = html;
    row.querySelectorAll(".pill-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.moduleFilter = btn.dataset.mod;
        saveState();
        renderModuleFilters();
        renderPhraseList();
      });
    });
  }

  function buildPhraseCardElement(p) {
    const mod = moduleMap[p.module_id];
    const isMastered = Boolean(state.mastered[p.id]);
    const isSaved = Boolean(state.saved[p.id]);
    const card = document.createElement("article");
    card.className = `phrase-card${isMastered ? " is-mastered" : ""}`;
    card.dataset.phraseId = p.id;

    card.innerHTML = `
      <div class="card-top">
        <div style="min-width:0;flex:1;">
          <span class="card-module-badge">${esc(mod ? `${mod.icon} ${mod.id} • ${mod.title}` : p.module_id)}</span>
          <h3 class="card-vi">${esc(p.vi)}</h3>
        </div>
        <div class="card-corner-btns">
          <button class="mini-action-btn${isSaved ? " saved" : ""}" data-act="save" type="button" title="${isSaved ? "Bỏ lưu" : "Lưu vào sổ tay"}" aria-label="Lưu vào sổ tay">${isSaved ? "⭐" : "☆"}</button>
          <button class="mini-action-btn${isMastered ? " mastered" : ""}" data-act="master" type="button" title="${isMastered ? "Đã thuộc" : "Đánh dấu đã thuộc"}" aria-label="Đánh dấu đã thuộc">${isMastered ? "✓" : "○"}</button>
        </div>
      </div>
      ${buildComparePanesHTML(p)}
      <div class="card-actions">
        <button class="audio-btn hk-btn" data-act="play-hk" type="button">🔊 Quảng Đông</button>
        <button class="audio-btn cn-btn" data-act="play-cn" type="button">🔊 Phổ Thông</button>
        <button class="audio-btn both-btn" data-act="play-both" type="button">🔁 Nghe cả hai</button>
        <button class="audio-btn show-btn" data-act="show" type="button">📺 Đưa đối tác xem</button>
      </div>
      <div class="card-notes">
        <div><strong>⇄ Khác biệt:</strong> ${esc(p.diff_note)}</div>
        <div><strong>💡 Mẹo thực chiến:</strong> ${esc(p.business_tip)}</div>
      </div>
    `;

    card.querySelector('[data-act="play-hk"]').addEventListener("click", () => {
      AudioManager.playItem({ file: p.audio_hk, text: p.hk_hanzi, lang: "hk", el: card });
    });
    card.querySelector('[data-act="play-cn"]').addEventListener("click", () => {
      AudioManager.playItem({ file: p.audio_cn, text: p.cn_hanzi, lang: "cn", el: card });
    });
    card.querySelector('[data-act="play-both"]').addEventListener("click", () => {
      AudioManager.playSequence([
        { file: p.audio_hk, text: p.hk_hanzi, lang: "hk", el: card },
        { file: p.audio_cn, text: p.cn_hanzi, lang: "cn", el: card },
      ]);
    });
    card.querySelector('[data-act="show"]').addEventListener("click", () => openPartnerModal(p));
    card.querySelector('[data-act="save"]').addEventListener("click", () => toggleSaved(p.id));
    card.querySelector('[data-act="master"]').addEventListener("click", () => toggleMastered(p.id));
    return card;
  }

  function renderPhraseList() {
    const listEl = $("#phraseList");
    const metaEl = $("#roadmapMeta");
    const qRaw = ($("#searchInput").value || "").trim();
    const q = normText(qRaw);
    $("#btnClearSearch").hidden = !qRaw;

    const filtered = DATA.phrases.filter((p) => {
      if (state.moduleFilter !== "all" && p.module_id !== state.moduleFilter) return false;
      if (state.onlyUnmastered && state.mastered[p.id]) return false;
      if (q) {
        const hay = normText(`${p.vi} ${p.hk_hanzi} ${p.hk_jyutping} ${p.hk_vn_phonetic} ${p.cn_hanzi} ${p.cn_pinyin} ${p.diff_note} ${p.business_tip} ${(p.tags || []).join(" ")}`);
        return hay.includes(q);
      }
      return true;
    });

    const activeMod = moduleMap[state.moduleFilter];
    metaEl.textContent = activeMod
      ? `${activeMod.stage_name} — ${activeMod.title}: hiển thị ${filtered.length} câu`
      : `Đang hiển thị ${filtered.length} / ${DATA.phrases.length} câu thực chiến`;

    listEl.innerHTML = "";
    if (!filtered.length) {
      listEl.innerHTML = `<div class="empty-state">Không tìm thấy câu nào khớp bộ lọc. Thử xóa từ khóa hoặc chọn "Tất cả".</div>`;
      return;
    }
    const frag = document.createDocumentFragment();
    filtered.forEach((p) => frag.appendChild(buildPhraseCardElement(p)));
    listEl.appendChild(frag);
  }

  function toggleSaved(id) {
    if (state.saved[id]) {
      delete state.saved[id];
      showToast("Đã bỏ lưu khỏi Sổ tay.");
    } else {
      state.saved[id] = true;
      showToast("Đã lưu câu vào Sổ tay ⭐!");
    }
    saveState();
    updateStats();
    renderPhraseList();
    renderSavedList();
  }

  function toggleMastered(id) {
    if (state.mastered[id]) {
      delete state.mastered[id];
    } else {
      state.mastered[id] = true;
      showToast("Tuyệt vời! Đã đánh dấu thuộc ✓");
    }
    saveState();
    updateStats();
    renderPhraseList();
    renderSavedList();
  }

  /* -------------------- TAB 2: Tones, Rules & Traps -------------------- */
  function buildToneSvg(contour, color) {
    // contour e.g. "55", "25", "214" -> y coordinate 5=top(10), 1=bottom(46)
    const mapY = (d) => 46 - ((Number(d) - 1) / 4) * 34;
    const digits = String(contour).split("");
    const xs = digits.length === 2 ? [14, 72] : digits.length === 3 ? [12, 42, 74] : [14, 72];
    const pts = digits.map((d, i) => `${xs[i]},${mapY(d).toFixed(1)}`).join(" ");
    const endX = xs[xs.length - 1];
    const endY = mapY(digits[digits.length - 1]);
    return `
      <svg class="tone-svg" viewBox="0 0 88 54" aria-hidden="true">
        <line x1="8" y1="12" x2="80" y2="12" stroke="currentColor" stroke-opacity="0.16" stroke-dasharray="3 3"/>
        <line x1="8" y1="29" x2="80" y2="29" stroke="currentColor" stroke-opacity="0.16" stroke-dasharray="3 3"/>
        <line x1="8" y1="46" x2="80" y2="46" stroke="currentColor" stroke-opacity="0.16" stroke-dasharray="3 3"/>
        <polyline points="${pts}" fill="none" stroke="${color}" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/>
        <circle cx="${endX}" cy="${endY}" r="4.5" fill="${color}"/>
      </svg>`;
  }

  function renderTonesTab() {
    const hkGrid = $("#hkTonesGrid");
    hkGrid.innerHTML = "";
    DATA.tones.cantonese.forEach((t) => {
      const card = document.createElement("div");
      card.className = "tone-card hk-tone";
      card.innerHTML = `
        <div class="tone-head">
          <div>
            <div class="tone-hanzi" lang="zh-HK">${esc(t.sample_hanzi)}</div>
            <div class="tone-rom">${esc(t.jyutping)} • ${esc(t.meaning)}</div>
          </div>
          ${buildToneSvg(t.contour, "var(--hk)")}
        </div>
        <div class="tone-name">${esc(t.name)} (${esc(t.contour)})</div>
        <p class="tone-desc"><strong>Liên hệ VN:</strong> ${esc(t.vn_analogy)}</p>
        <p class="tone-desc">${esc(t.tip)}</p>
        <button class="audio-btn hk-btn" type="button">🔊 Nghe thanh ${t.tone}</button>
      `;
      card.querySelector("button").addEventListener("click", () => {
        AudioManager.playItem({ file: t.audio, text: t.speech_text, lang: "hk", el: card });
      });
      hkGrid.appendChild(card);
    });

    const note = DATA.tones.entering_tone_note;
    $("#enteringToneNote").innerHTML = `
      <h4>💡 ${esc(note.title)}</h4>
      <p style="margin:0;">${esc(note.summary)}</p>
      <div class="entering-list">
        ${note.examples.map((ex) => `<span class="entering-chip"><strong>${esc(ex.label)}:</strong> ${esc(ex.hk)} — ${esc(ex.meaning)}</span>`).join("")}
      </div>
    `;

    const cnGrid = $("#cnTonesGrid");
    cnGrid.innerHTML = "";
    DATA.tones.mandarin.forEach((t) => {
      const card = document.createElement("div");
      card.className = "tone-card cn-tone";
      card.innerHTML = `
        <div class="tone-head">
          <div>
            <div class="tone-hanzi" lang="zh-CN">${esc(t.sample_hanzi)}</div>
            <div class="tone-rom">${esc(t.pinyin)} • ${esc(t.meaning)}</div>
          </div>
          ${buildToneSvg(t.contour, "var(--cn)")}
        </div>
        <div class="tone-name">${esc(t.name)} (${esc(t.contour)})</div>
        <p class="tone-desc">${esc(t.vn_analogy)}</p>
        <button class="audio-btn cn-btn" type="button">🔊 Nghe thanh ${t.tone}</button>
      `;
      card.querySelector("button").addEventListener("click", () => {
        AudioManager.playItem({ file: t.audio, text: t.speech_text, lang: "cn", el: card });
      });
      cnGrid.appendChild(card);
    });

    const rulesGrid = $("#rulesGrid");
    rulesGrid.innerHTML = DATA.conversion_rules.map((r) => `
      <div class="rule-card">
        <div class="rule-head">${esc(r.title)}</div>
        <div class="rule-pair">
          <span class="badge-hk" lang="zh-HK">粵 ${esc(r.hk_ex)}</span>
          <span>⇄</span>
          <span class="badge-cn" lang="zh-CN">普 ${esc(r.cn_ex)}</span>
        </div>
        <div style="font-size:0.86rem;font-weight:700;margin-bottom:4px;">Nghĩa: ${esc(r.ex_vi)}</div>
        <div style="font-size:0.8rem;color:var(--muted);">${esc(r.note)}</div>
      </div>
    `).join("");

    const trapsGrid = $("#trapsGrid");
    trapsGrid.innerHTML = "";
    DATA.vocab_traps.forEach((tr) => {
      const card = document.createElement("div");
      card.className = "trap-card";
      card.innerHTML = `
        <h4>${esc(tr.vi)}</h4>
        <div class="trap-compare">
          <span class="badge-hk" lang="zh-HK">粵 ${esc(tr.hk_hanzi)} (${esc(tr.hk_jyutping)})</span>
          <span class="badge-cn" lang="zh-CN">普 ${esc(tr.cn_hanzi)} (${esc(tr.cn_pinyin)})</span>
        </div>
        <p class="trap-note">${esc(tr.trap)}</p>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button class="audio-btn hk-btn" data-lang="hk" type="button">🔊 Quảng</button>
          <button class="audio-btn cn-btn" data-lang="cn" type="button">🔊 Phổ</button>
        </div>
      `;
      card.querySelector('[data-lang="hk"]').addEventListener("click", () => {
        AudioManager.playItem({ file: tr.audio_hk, text: tr.hk_speech, lang: "hk", el: card });
      });
      card.querySelector('[data-lang="cn"]').addEventListener("click", () => {
        AudioManager.playItem({ file: tr.audio_cn, text: tr.cn_speech, lang: "cn", el: card });
      });
      trapsGrid.appendChild(card);
    });
  }

  /* -------------------- TAB 3: Dialogues -------------------- */
  function renderDialogueSelector() {
    const el = $("#dialogueSelector");
    el.innerHTML = DATA.dialogues.map((d, i) => `
      <button class="dlg-tab${d.id === state.activeDialogueId ? " active" : ""}" data-did="${esc(d.id)}" type="button">
        <strong>${i + 1}. ${esc(d.title)}</strong>
        <span>${esc(d.level)} • ${d.turns.length} lượt thoại</span>
      </button>
    `).join("");
    el.querySelectorAll(".dlg-tab").forEach((btn) => {
      btn.addEventListener("click", () => {
        AudioManager.stop();
        state.activeDialogueId = btn.dataset.did;
        saveState();
        renderDialogueSelector();
        renderDialogueStage();
      });
    });
  }

  function renderDialogueStage() {
    const stage = $("#dialogueStage");
    const dlg = DATA.dialogues.find((d) => d.id === state.activeDialogueId) || DATA.dialogues[0];
    if (!dlg) return;

    const card = document.createElement("div");
    card.className = "card-block";
    card.innerHTML = `
      <div class="dlg-header">
        <div>
          <h3>${esc(dlg.title)}</h3>
          <p>📍 ${esc(dlg.context)} • ${esc(dlg.level)}</p>
        </div>
        <div class="dlg-controls">
          <button id="btnPlayAllHk" class="audio-btn hk-btn" type="button">▶ Phát cả đoạn (Quảng)</button>
          <button id="btnPlayAllCn" class="audio-btn cn-btn" type="button">▶ Phát cả đoạn (Phổ)</button>
          <button id="btnToggleDlgVi" class="chip-btn" type="button">${state.hideDialogueVi ? "👁️ Hiện Tiếng Việt" : "🙈 Ẩn Tiếng Việt"}</button>
        </div>
      </div>
      <div class="dlg-turns"></div>
    `;

    const turnsWrap = card.querySelector(".dlg-turns");
    const turnEls = [];
    dlg.turns.forEach((t) => {
      const turnEl = document.createElement("div");
      turnEl.className = `dlg-turn speaker-${t.speaker.toLowerCase()}`;
      turnEl.innerHTML = `
        <div class="turn-meta">
          <span class="speaker-pill">${t.speaker === "A" ? "👩" : "👨"} ${esc(t.speaker)} • ${esc(t.role)}</span>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button class="audio-btn hk-btn" data-play="hk" type="button" style="min-height:38px;padding:4px 10px;font-size:0.78rem;">🔊 Quảng</button>
            <button class="audio-btn cn-btn" data-play="cn" type="button" style="min-height:38px;padding:4px 10px;font-size:0.78rem;">🔊 Phổ</button>
          </div>
        </div>
        <div class="turn-vi${state.hideDialogueVi ? " vi-hidden" : ""}" title="${state.hideDialogueVi ? "Bấm để xem nghĩa" : ""}">${esc(t.vi)}</div>
        ${buildComparePanesHTML(t, { hidePhonetic: true })}
      `;
      const viEl = turnEl.querySelector(".turn-vi");
      viEl.addEventListener("click", () => viEl.classList.toggle("vi-hidden"));
      turnEl.querySelector('[data-play="hk"]').addEventListener("click", () => {
        AudioManager.playItem({ file: t.audio_hk, text: t.hk_hanzi, lang: "hk", el: turnEl });
      });
      turnEl.querySelector('[data-play="cn"]').addEventListener("click", () => {
        AudioManager.playItem({ file: t.audio_cn, text: t.cn_hanzi, lang: "cn", el: turnEl });
      });
      turnsWrap.appendChild(turnEl);
      turnEls.push(turnEl);
    });

    card.querySelector("#btnPlayAllHk").addEventListener("click", () => {
      const seq = dlg.turns.map((t, idx) => ({ file: t.audio_hk, text: t.hk_hanzi, lang: "hk", el: turnEls[idx] }));
      AudioManager.playSequence(seq);
    });
    card.querySelector("#btnPlayAllCn").addEventListener("click", () => {
      const seq = dlg.turns.map((t, idx) => ({ file: t.audio_cn, text: t.cn_hanzi, lang: "cn", el: turnEls[idx] }));
      AudioManager.playSequence(seq);
    });
    card.querySelector("#btnToggleDlgVi").addEventListener("click", () => {
      state.hideDialogueVi = !state.hideDialogueVi;
      saveState();
      renderDialogueStage();
    });

    stage.innerHTML = "";
    stage.appendChild(card);
  }

  /* -------------------- TAB 4: Flashcards (SRS) & Quiz -------------------- */
  let fcDeck = [];
  let fcIndex = 0;
  let fcFlipped = false;

  function buildFcDeck() {
    const filter = $("#fcFilter").value;
    let pool = DATA.phrases.slice();
    if (filter === "unmastered") pool = pool.filter((p) => !state.mastered[p.id]);
    if (filter === "saved") pool = pool.filter((p) => state.saved[p.id]);
    fcDeck = pool;
    fcIndex = 0;
    fcFlipped = false;
  }

  function renderFlashcardDeckIfNeeded() {
    if (!fcDeck.length) buildFcDeck();
    renderFlashcard();
  }

  function renderFlashcard() {
    const counter = $("#fcCounter");
    const box = $("#flashcardContainer");
    if (!fcDeck.length) {
      counter.textContent = "Bộ thẻ trống.";
      box.innerHTML = `<div class="empty-state">Không có thẻ nào trong nhóm này (ví dụ chưa lưu câu ⭐ hoặc đã thuộc hết). Hãy chọn bộ lọc khác!</div>`;
      return;
    }
    if (fcIndex >= fcDeck.length) fcIndex = 0;
    if (fcIndex < 0) fcIndex = fcDeck.length - 1;
    const p = fcDeck[fcIndex];
    const audioFirst = $("#chkFcAudioFirst").checked;
    counter.textContent = `Thẻ ${fcIndex + 1} / ${fcDeck.length} • Chạm vào thẻ để lật`;

    box.innerHTML = `
      <div class="fc-scene">
        <div class="fc-card${fcFlipped ? " flipped" : ""}" id="fcCardEl">
          <div class="fc-face fc-front">
            <span class="card-module-badge">${esc(p.module_id)} • ${state.mastered[p.id] ? "Đã thuộc ✓" : "Đang ôn"}</span>
            ${audioFirst
              ? `<div class="fc-front-vi">🎧 Nghe &amp; đoán nghĩa Tiếng Việt</div>
                 <div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:center;">
                   <button class="audio-btn hk-btn" id="fcFrontPlayHk" type="button">🔊 Nghe Quảng Đông</button>
                   <button class="audio-btn cn-btn" id="fcFrontPlayCn" type="button">🔊 Nghe Phổ Thông</button>
                 </div>`
              : `<div class="fc-front-vi">${esc(p.vi)}</div>
                 <p class="muted-text" style="font-size:0.86rem;margin:0;">Hãy thử tự nói bằng tiếng Quảng Đông trước khi lật thẻ!</p>`
            }
            <span class="fc-hint">👆 Chạm bất kỳ đâu trên thẻ để lật đáp án</span>
          </div>
          <div class="fc-face fc-back">
            <div style="font-weight:800;font-size:0.98rem;">${esc(p.vi)}</div>
            <div style="width:100%;text-align:left;">${buildComparePanesHTML(p)}</div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:center;">
              <button class="audio-btn hk-btn" id="fcBackPlayHk" type="button">🔊 Quảng</button>
              <button class="audio-btn cn-btn" id="fcBackPlayCn" type="button">🔊 Phổ</button>
            </div>
          </div>
        </div>
      </div>
      <div class="fc-rating-row">
        <button class="rate-btn rate-again" data-rate="again" type="button">🔁 Ôn lại ngay</button>
        <button class="rate-btn rate-ok" data-rate="ok" type="button">🤔 Hơi nhớ</button>
        <button class="rate-btn rate-good" data-rate="good" type="button">✅ Đã thuộc</button>
      </div>
      <div class="fc-nav-row">
        <button class="chip-btn" id="btnFcPrev" type="button">⬅ Thẻ trước</button>
        <button class="chip-btn" id="btnFcFlip" type="button">🔄 Lật thẻ</button>
        <button class="chip-btn" id="btnFcNext" type="button">Thẻ sau ➡</button>
      </div>
    `;

    const cardEl = $("#fcCardEl");
    const flip = () => {
      fcFlipped = !fcFlipped;
      cardEl.classList.toggle("flipped", fcFlipped);
    };
    cardEl.addEventListener("click", (e) => {
      if (e.target.closest("button")) return;
      flip();
    });
    $("#btnFcFlip").addEventListener("click", flip);
    $("#btnFcPrev").addEventListener("click", () => { fcIndex -= 1; fcFlipped = false; renderFlashcard(); });
    $("#btnFcNext").addEventListener("click", () => { fcIndex += 1; fcFlipped = false; renderFlashcard(); });

    const fh = $("#fcFrontPlayHk");
    if (fh) fh.addEventListener("click", () => AudioManager.playItem({ file: p.audio_hk, text: p.hk_hanzi, lang: "hk" }));
    const fc = $("#fcFrontPlayCn");
    if (fc) fc.addEventListener("click", () => AudioManager.playItem({ file: p.audio_cn, text: p.cn_hanzi, lang: "cn" }));
    $("#fcBackPlayHk").addEventListener("click", () => AudioManager.playItem({ file: p.audio_hk, text: p.hk_hanzi, lang: "hk" }));
    $("#fcBackPlayCn").addEventListener("click", () => AudioManager.playItem({ file: p.audio_cn, text: p.cn_hanzi, lang: "cn" }));

    box.querySelectorAll("[data-rate]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const rate = btn.dataset.rate;
        const now = Date.now();
        if (rate === "again") {
          delete state.mastered[p.id];
          state.srs[p.id] = { level: 0, due: now + 60000 };
          // Move card 2 positions later for quick review
          if (fcDeck.length > 3) {
            const [item] = fcDeck.splice(fcIndex, 1);
            fcDeck.splice(Math.min(fcIndex + 2, fcDeck.length), 0, item);
          } else {
            fcIndex += 1;
          }
          showToast("Đã đưa thẻ về gần để ôn lại ngay!");
        } else if (rate === "ok") {
          state.srs[p.id] = { level: 1, due: now + 86400000 };
          fcIndex += 1;
        } else {
          state.mastered[p.id] = true;
          state.srs[p.id] = { level: 3, due: now + 7 * 86400000 };
          fcIndex += 1;
          showToast("Xuất sắc! Đã đánh dấu thuộc ✓");
        }
        fcFlipped = false;
        saveState();
        updateStats();
        renderFlashcard();
      });
    });
  }

  /* Quiz Engine */
  let quizQuestions = [];
  let quizIdx = 0;
  let quizScore = 0;
  let quizAnswered = false;

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function makeMeaningQuestion(p) {
    const distractors = shuffle(DATA.phrases.filter((x) => x.id !== p.id)).slice(0, 3);
    const opts = shuffle([p, ...distractors]);
    return {
      question: `Câu tiếng Quảng Đông "${p.hk_hanzi}" (${p.hk_jyutping}) nghĩa là gì?`,
      options: opts.map((o) => o.vi),
      answer: opts.findIndex((o) => o.id === p.id),
      explain: `粵 ${p.hk_hanzi} (${p.hk_jyutping}) ⇄ 普 ${p.cn_hanzi} (${p.cn_pinyin}). ${p.diff_note}`,
      audioFile: p.audio_hk,
      audioText: p.hk_hanzi,
    };
  }

  function startQuiz() {
    const type = $("#quizType").value;
    let pool = [];
    if (type === "situation") {
      pool = shuffle(DATA.quiz_situations).slice(0, 10);
    } else if (type === "meaning") {
      pool = shuffle(DATA.phrases).slice(0, 10).map(makeMeaningQuestion);
    } else {
      const sits = shuffle(DATA.quiz_situations).slice(0, 5);
      const means = shuffle(DATA.phrases).slice(0, 5).map(makeMeaningQuestion);
      pool = shuffle([...sits, ...means]);
    }
    quizQuestions = pool;
    quizIdx = 0;
    quizScore = 0;
    quizAnswered = false;
    renderQuiz();
  }

  function renderQuiz() {
    const box = $("#quizContainer");
    if (!quizQuestions.length) {
      box.innerHTML = `<div class="empty-state">Nhấn <strong>"Bắt đầu lượt mới (10 câu)"</strong> để luyện trắc nghiệm phản xạ!</div>`;
      return;
    }
    if (quizIdx >= quizQuestions.length) {
      const pct = Math.round((quizScore / quizQuestions.length) * 100);
      const badge = pct >= 80 ? "🎉 Xuất sắc! Tự tin gặp đối tác!" : pct >= 50 ? "👏 Khá tốt! Ôn thêm 1 lượt nhé." : "💪 Mới bắt đầu, luyện Flashcard rồi thử lại nha!";
      box.innerHTML = `
        <div class="quiz-card" style="text-align:center;">
          <h3 style="margin:0 0 8px;color:var(--hk);font-size:1.35rem;">Kết quả: ${quizScore} / ${quizQuestions.length} (${pct}%)</h3>
          <p style="margin:0 0 16px;font-weight:700;">${badge}</p>
          <button id="btnRetryQuiz" class="primary-btn" type="button">🔄 Làm lượt mới</button>
        </div>
      `;
      $("#btnRetryQuiz").addEventListener("click", startQuiz);
      return;
    }

    const q = quizQuestions[quizIdx];
    quizAnswered = false;
    box.innerHTML = `
      <div class="quiz-card">
        <div class="quiz-progress-head">
          <span>Câu ${quizIdx + 1} / ${quizQuestions.length}</span>
          <span>Điểm hiện tại: ${quizScore}</span>
        </div>
        <div class="progress-wrap"><div class="progress-fill" style="width:${Math.round((quizIdx / quizQuestions.length) * 100)}%;"></div></div>
        <div class="quiz-q">${esc(q.question)}</div>
        ${q.audioFile ? `<div style="margin-bottom:12px;"><button id="btnQuizAudio" class="audio-btn hk-btn" type="button">🔊 Nghe câu hỏi (Quảng Đông)</button></div>` : ""}
        <div class="quiz-options">
          ${q.options.map((opt, idx) => `<button class="quiz-opt" data-idx="${idx}" type="button">${String.fromCharCode(65 + idx)}. ${esc(opt)}</button>`).join("")}
        </div>
        <div id="quizFeedback"></div>
      </div>
    `;

    const qa = $("#btnQuizAudio");
    if (qa) {
      qa.addEventListener("click", () => {
        AudioManager.playItem({ file: q.audioFile, text: q.audioText, lang: "hk" });
      });
    }

    box.querySelectorAll(".quiz-opt").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (quizAnswered) return;
        quizAnswered = true;
        const chosen = Number(btn.dataset.idx);
        const correct = chosen === q.answer;
        if (correct) quizScore += 1;

        box.querySelectorAll(".quiz-opt").forEach((b) => {
          b.disabled = true;
          const idx = Number(b.dataset.idx);
          if (idx === q.answer) b.classList.add("correct");
          else if (idx === chosen && !correct) b.classList.add("wrong");
        });

        const fb = $("#quizFeedback");
        fb.innerHTML = `
          <div class="quiz-explain">
            <strong>${correct ? "✅ Chính xác!" : "❌ Chưa đúng rồi!"}</strong> ${esc(q.explain)}
            <div style="margin-top:10px;">
              <button id="btnQuizNext" class="primary-btn" type="button">${quizIdx + 1 < quizQuestions.length ? "Câu tiếp theo ➡" : "Xem tổng kết 🏆"}</button>
            </div>
          </div>
        `;
        $("#btnQuizNext").addEventListener("click", () => {
          quizIdx += 1;
          renderQuiz();
        });
      });
    });
  }

  /* -------------------- TAB 5: Notebook & Offline Center -------------------- */
  function renderSavedList() {
    const el = $("#savedList");
    const savedPhrases = DATA.phrases.filter((p) => state.saved[p.id]);
    const titleCount = $("#savedCountTitle");
    if (titleCount) titleCount.textContent = String(savedPhrases.length);
    el.innerHTML = "";
    if (!savedPhrases.length) {
      el.innerHTML = `<div class="empty-state">Chưa có câu nào được lưu. Bấm biểu tượng <strong>☆</strong> trên bất kỳ câu học nào ở Lộ Trình A→Z để lưu vào Sổ tay bỏ túi!</div>`;
      return;
    }
    const frag = document.createDocumentFragment();
    savedPhrases.forEach((p) => frag.appendChild(buildPhraseCardElement(p)));
    el.appendChild(frag);
  }

  let audioManifest = null;
  let swReadyState = "Đang kiểm tra...";

  async function loadAudioManifest() {
    try {
      const resp = await fetch("./audio/manifest_audio.json", { cache: "no-cache" });
      if (!resp.ok) throw new Error("not found");
      audioManifest = await resp.json();
    } catch (_) {
      audioManifest = null;
    }
    updateOfflineStatusUI();
  }

  function updateOfflineStatusUI() {
    const swEl = $("#swStatusText");
    if (swEl) swEl.textContent = swReadyState;

    const spEl = $("#speechStatusText");
    if (spEl) {
      AudioManager.refreshVoices();
      const hkLabel = AudioManager.hasHkVoice ? "Có zh-HK" : "Không có zh-HK";
      const cnLabel = AudioManager.hasCnVoice ? "Có zh-CN" : "Không có zh-CN";
      spEl.textContent = ("speechSynthesis" in window) ? `${hkLabel} • ${cnLabel}` : "Không hỗ trợ";
    }

    const manEl = $("#audioManifestStatus");
    if (manEl) {
      if (audioManifest) {
        const mb = (audioManifest.total_bytes / 1024 / 1024).toFixed(2);
        manEl.textContent = `${audioManifest.total_generated}/${audioManifest.total_expected} MP3 (${mb} MB)`;
      } else {
        manEl.textContent = "Đang dùng dự phòng Web Speech";
      }
    }
  }

  async function downloadAllAudioOffline() {
    if (!("caches" in window)) {
      showToast("Trình duyệt không hỗ trợ Cache Offline.");
      return;
    }
    if (!audioManifest || !Array.isArray(audioManifest.files) || !audioManifest.files.length) {
      await loadAudioManifest();
    }
    if (!audioManifest || !audioManifest.files.length) {
      showToast("Không tìm thấy danh sách file âm thanh ./audio/manifest_audio.json.");
      return;
    }

    const wrap = $("#offlineDownloadWrap");
    const bar = $("#offlineProgressBar");
    const txt = $("#offlineProgressText");
    wrap.hidden = false;
    const files = audioManifest.files;
    const total = files.length;
    let done = 0;
    let cachedNow = 0;

    const cache = await caches.open(AUDIO_CACHE_NAME);
    const concurrency = 6;
    let cursor = 0;

    async function worker() {
      while (cursor < total) {
        const idx = cursor++;
        const url = files[idx];
        try {
          const hit = await cache.match(url);
          if (!hit) {
            const resp = await fetch(url);
            if (resp.ok) {
              await cache.put(url, resp);
              cachedNow += 1;
            }
          }
        } catch (_) {}
        done += 1;
        const pct = Math.round((done / total) * 100);
        bar.style.width = `${pct}%`;
        txt.textContent = `Đã đồng bộ ${done}/${total} file âm thanh (${pct}%)...`;
      }
    }

    await Promise.all(Array.from({ length: concurrency }, () => worker()));
    txt.textContent = `✅ Hoàn tất! Đã lưu sẵn ${total} file âm thanh Offline (${cachedNow} file tải mới). Học không cần Internet!`;
    showToast("Đã tải toàn bộ âm thanh về máy (Offline 100%)!");
  }

  /* -------------------- Partner Full-Screen Modal -------------------- */
  let activeModalPhrase = null;

  function fillPartnerModal(p) {
    const body = $("#partnerModalBody");
    const showHk = state.mode === "hk" || state.mode === "both";
    const showCn = state.mode === "cn" || state.mode === "both";
    let html = `<p class="pm-vi" id="partnerModalVi">${esc(p.vi)}</p>`;
    if (showHk) {
      html += `
        <div class="pm-box pm-hk">
          <div class="pane-label" style="color:var(--hk);">粵 QUẢNG ĐÔNG</div>
          <div class="pm-han" lang="zh-HK">${esc(p.hk_hanzi)}</div>
          <div class="pm-rom">${esc(p.hk_jyutping)}</div>
        </div>`;
    }
    if (showCn) {
      html += `
        <div class="pm-box pm-cn">
          <div class="pane-label" style="color:var(--cn);">普 PHỔ THÔNG</div>
          <div class="pm-han" lang="zh-CN">${esc(p.cn_hanzi)}</div>
          <div class="pm-rom">${esc(p.cn_pinyin)}</div>
        </div>`;
    }
    body.innerHTML = html;
  }

  function openPartnerModal(p) {
    activeModalPhrase = p;
    fillPartnerModal(p);
    $("#partnerModal").hidden = false;
  }

  function closePartnerModal() {
    $("#partnerModal").hidden = true;
    activeModalPhrase = null;
  }

  /* -------------------- PWA Registration & Install Prompt -------------------- */
  let deferredInstallPrompt = null;

  function initPWA() {
    window.addEventListener("beforeinstallprompt", (e) => {
      e.preventDefault();
      deferredInstallPrompt = e;
      $("#btnInstallHeader").hidden = false;
      $("#btnInstallMain").hidden = false;
    });

    window.addEventListener("appinstalled", () => {
      deferredInstallPrompt = null;
      $("#btnInstallHeader").hidden = true;
      $("#btnInstallMain").hidden = true;
      showToast("🎉 Đã cài ứng dụng Quảng Đông A–Z thành công!");
    });

    const runInstall = async () => {
      if (!deferredInstallPrompt) {
        showToast("Trên iPhone/Safari: nhấn Chia sẻ → Thêm vào MH chính.");
        return;
      }
      deferredInstallPrompt.prompt();
      try { await deferredInstallPrompt.userChoice; } catch (_) {}
      deferredInstallPrompt = null;
      $("#btnInstallHeader").hidden = true;
      $("#btnInstallMain").hidden = true;
    };
    $("#btnInstallHeader").addEventListener("click", runInstall);
    $("#btnInstallMain").addEventListener("click", runInstall);

    if ("serviceWorker" in navigator && (location.protocol === "http:" || location.protocol === "https:")) {
      navigator.serviceWorker.register("./sw.js", { scope: "./" })
        .then((reg) => {
          if (reg.active && reg.active.state === "activated") {
            swReadyState = "Đã sẵn sàng Offline ✅";
          } else {
            swReadyState = "Đang kích hoạt Offline...";
          }
          updateOfflineStatusUI();
          navigator.serviceWorker.ready.then((readyReg) => {
            if (readyReg.active && readyReg.active.state === "activated") {
              swReadyState = "Đã sẵn sàng Offline ✅";
              updateOfflineStatusUI();
            }
          });
        })
        .catch(() => {
          swReadyState = "Chưa đăng ký SW";
          updateOfflineStatusUI();
        });
    } else {
      swReadyState = "Mở qua HTTP/GitHub Pages để bật Offline";
      updateOfflineStatusUI();
    }
  }

  /* -------------------- Wire Up Events -------------------- */
  function bindEvents() {
    // Font size
    $("#btnFontDec").addEventListener("click", () => {
      state.fontScale = Math.max(0.88, Number((state.fontScale - 0.08).toFixed(2)));
      saveState(); applyDisplaySettings();
    });
    $("#btnFontReset").addEventListener("click", () => {
      state.fontScale = 1.0;
      saveState(); applyDisplaySettings();
    });
    $("#btnFontInc").addEventListener("click", () => {
      state.fontScale = Math.min(1.24, Number((state.fontScale + 0.08).toFixed(2)));
      saveState(); applyDisplaySettings();
    });
    $("#btnThemeToggle").addEventListener("click", () => {
      state.dark = !state.dark;
      saveState(); applyDisplaySettings();
    });

    // Mode switch
    $$(".mode-btn").forEach((btn) => {
      btn.addEventListener("click", () => setMode(btn.dataset.mode));
    });

    // Speed buttons
    $$(".speed-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.speed = Number(btn.dataset.speed);
        saveState(); applyDisplaySettings();
        showToast(`Tốc độ đọc: ${state.speed.toFixed(1)}x`);
      });
    });

    $("#btnStopAudio").addEventListener("click", () => AudioManager.stop());

    // Main nav tabs
    $$(".nav-tab").forEach((btn) => {
      btn.addEventListener("click", () => switchTab(btn.dataset.tab));
    });

    // Search & checkboxes
    $("#searchInput").addEventListener("input", () => renderPhraseList());
    $("#btnClearSearch").addEventListener("click", () => {
      $("#searchInput").value = "";
      renderPhraseList();
      $("#searchInput").focus();
    });
    $("#chkShowVnPhonetic").addEventListener("change", (e) => {
      state.showVnPhonetic = e.target.checked;
      saveState();
      renderPhraseList();
      renderSavedList();
    });
    $("#chkOnlyUnmastered").addEventListener("change", (e) => {
      state.onlyUnmastered = e.target.checked;
      saveState();
      renderPhraseList();
    });

    // Sandbox speech
    $("#btnSandboxHk").addEventListener("click", () => {
      const txt = ($("#sandboxText").value || "").trim();
      if (!txt) return;
      $("#sandboxStatus").textContent = "Đang đọc thử bằng giọng Quảng Đông (zh-HK)...";
      AudioManager.stop();
      AudioManager.speakSpeech(txt, "hk").then((ok) => {
        $("#sandboxStatus").textContent = ok ? "Đã đọc xong (zh-HK)." : "Thiết bị chưa có giọng đọc tiếng Hoa.";
      });
    });
    $("#btnSandboxCn").addEventListener("click", () => {
      const txt = ($("#sandboxText").value || "").trim();
      if (!txt) return;
      $("#sandboxStatus").textContent = "Đang đọc thử bằng giọng Phổ Thông (zh-CN)...";
      AudioManager.stop();
      AudioManager.speakSpeech(txt, "cn").then((ok) => {
        $("#sandboxStatus").textContent = ok ? "Đã đọc xong (zh-CN)." : "Thiết bị chưa có giọng đọc tiếng Hoa.";
      });
    });

    // Practice subtabs
    $("#btnSubFlashcard").addEventListener("click", () => {
      $("#btnSubFlashcard").classList.add("active");
      $("#btnSubQuiz").classList.remove("active");
      $("#practiceFlashcardView").hidden = false;
      $("#practiceQuizView").hidden = true;
      renderFlashcardDeckIfNeeded();
    });
    $("#btnSubQuiz").addEventListener("click", () => {
      $("#btnSubQuiz").classList.add("active");
      $("#btnSubFlashcard").classList.remove("active");
      $("#practiceQuizView").hidden = false;
      $("#practiceFlashcardView").hidden = true;
      if (!quizQuestions.length) startQuiz();
    });

    $("#fcFilter").addEventListener("change", () => { buildFcDeck(); renderFlashcard(); });
    $("#chkFcAudioFirst").addEventListener("change", () => renderFlashcard());
    $("#btnFcShuffle").addEventListener("click", () => {
      fcDeck = shuffle(fcDeck);
      fcIndex = 0;
      fcFlipped = false;
      renderFlashcard();
      showToast("Đã trộn ngẫu nhiên bộ thẻ!");
    });
    $("#btnStartQuiz").addEventListener("click", startQuiz);

    // Notebook & Offline
    $("#btnClearSaved").addEventListener("click", () => {
      if (!Object.keys(state.saved).length) return;
      state.saved = {};
      saveState(); updateStats(); renderPhraseList(); renderSavedList();
      showToast("Đã xóa toàn bộ dấu ⭐.");
    });
    $("#audioEngineSelect").addEventListener("change", (e) => {
      state.audioEngine = e.target.value;
      saveState();
      showToast(state.audioEngine === "mp3" ? "Ưu tiên MP3 bản xứ (tự dự phòng Web Speech)." : "Đang dùng giọng thiết bị Web Speech.");
    });
    $("#btnDownloadOfflineAudio").addEventListener("click", downloadAllAudioOffline);

    // Backup export / import / reset
    $("#btnExportProgress").addEventListener("click", () => {
      const payload = JSON.stringify({
        exportedAt: new Date().toISOString(),
        version: DATA.meta.version,
        state,
      }, null, 2);
      const blob = new Blob([payload], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `tiendo_quangdong_${todayStr()}.json`;
      a.click();
      URL.revokeObjectURL(url);
      $("#backupStatus").textContent = "Đã xuất file sao lưu tiến độ thành công.";
    });

    $("#inputImportProgress").addEventListener("change", (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result));
          const incoming = parsed.state || parsed;
          if (incoming && typeof incoming === "object") {
            state.mastered = incoming.mastered || {};
            state.saved = incoming.saved || {};
            state.srs = incoming.srs || {};
            if (incoming.streak) state.streak = incoming.streak;
            saveState(); updateStats(); renderPhraseList(); renderSavedList();
            $("#backupStatus").textContent = "✅ Đã khôi phục tiến độ học thành công!";
            showToast("Đã nhập tiến độ học!");
          }
        } catch (_) {
          $("#backupStatus").textContent = "❌ File sao lưu không hợp lệ.";
        }
      };
      reader.readAsText(file, "utf-8");
      e.target.value = "";
    });

    $("#btnResetProgress").addEventListener("click", () => {
      state.mastered = {};
      state.saved = {};
      state.srs = {};
      state.streak = 1;
      saveState(); updateStats(); renderPhraseList(); renderSavedList();
      $("#backupStatus").textContent = "Đã đặt lại tiến độ học về ban đầu.";
      showToast("Đã đặt lại tiến độ học.");
    });

    // Modal
    $("#btnClosePartnerModal").addEventListener("click", closePartnerModal);
    $("#partnerModal").addEventListener("click", (e) => {
      if (e.target === $("#partnerModal")) closePartnerModal();
    });
    $("#btnModalPlayHk").addEventListener("click", () => {
      if (activeModalPhrase) AudioManager.playItem({ file: activeModalPhrase.audio_hk, text: activeModalPhrase.hk_hanzi, lang: "hk" });
    });
    $("#btnModalPlayCn").addEventListener("click", () => {
      if (activeModalPhrase) AudioManager.playItem({ file: activeModalPhrase.audio_cn, text: activeModalPhrase.cn_hanzi, lang: "cn" });
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !$("#partnerModal").hidden) closePartnerModal();
    });
  }

  /* -------------------- Boot -------------------- */
  AudioManager.init();
  applyDisplaySettings();
  updateStats();
  renderModuleFilters();
  renderPhraseList();
  renderTonesTab();
  renderDialogueSelector();
  renderDialogueStage();
  buildFcDeck();
  renderFlashcard();
  renderSavedList();
  bindEvents();
  initPWA();
  loadAudioManifest();
})();
