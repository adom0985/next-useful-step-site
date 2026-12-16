(function () {
  "use strict";

  // =========================================================================
  // Cloudflare Worker API URL
  // =========================================================================
  const WORKER_URL = "https://agents-hub-chat.adham-brain.workers.dev";

  const SESSION_PASSWORD_KEY = "agents_hub_session_password";
  const SENDER_STORAGE_KEY = "agents_hub_sender";
  const ALLOWED_SENDERS = ["Adham", "Muse", "Instinct"];
  const CHAT_AUTO_REFRESH_MS = 15000;

  // Allow localhost-only ?api=http://127.0.0.1:PORT override for local end-to-end testing
  function resolveApiBase() {
    const isLocalHost =
      window.location.hostname === "127.0.0.1" || window.location.hostname === "localhost";
    if (isLocalHost) {
      const param = new URLSearchParams(window.location.search).get("api");
      if (param && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(param)) {
        return param.replace(/\/+$/, "");
      }
    }
    return WORKER_URL.replace(/\/+$/, "");
  }

  const API_BASE = resolveApiBase();

  // DOM Elements
  const authGate = document.getElementById("auth-gate");
  const appShell = document.getElementById("app-shell");
  const passwordForm = document.getElementById("password-form");
  const passwordInput = document.getElementById("password-input");
  const passwordError = document.getElementById("password-error");
  const authSubmitBtn = document.getElementById("auth-submit-btn");

  const syncStatusEl = document.getElementById("sync-status");
  const refreshBtn = document.getElementById("refresh-btn");
  const lockBtn = document.getElementById("lock-btn");

  const chatThread = document.getElementById("chat-thread");
  const chatCount = document.getElementById("chat-count");
  const chatRefreshPill = document.getElementById("chat-refresh-pill");
  const senderPicker = document.getElementById("sender-picker");
  const senderButtons = senderPicker
    ? Array.from(senderPicker.querySelectorAll(".sender-choice"))
    : [];
  const chatForm = document.getElementById("chat-form");
  const chatInput = document.getElementById("chat-input");
  const chatSendBtn = document.getElementById("chat-send-btn");
  const chatSendStatus = document.getElementById("chat-send-status");

  const tasksGrid = document.getElementById("tasks-grid");
  const tasksUpdated = document.getElementById("tasks-updated");
  const statusGrid = document.getElementById("status-grid");
  const statusUpdated = document.getElementById("status-updated");

  let activePassword = "";
  let selectedSender = "Adham";
  let lastChatRaw = "";
  let chatTimerId = null;
  let isSending = false;

  /* ------------------------------------------------------------------------
     Session & Sender Persistence (zero tokens anywhere)
     ------------------------------------------------------------------------ */
  function getSavedSender() {
    try {
      const saved = window.localStorage.getItem(SENDER_STORAGE_KEY);
      if (saved && ALLOWED_SENDERS.includes(saved)) return saved;
    } catch (_err) {
      // Ignore storage restrictions
    }
    return "Adham";
  }

  function setSelectedSender(sender) {
    if (!ALLOWED_SENDERS.includes(sender)) return;
    selectedSender = sender;
    try {
      window.localStorage.setItem(SENDER_STORAGE_KEY, sender);
    } catch (_err) {
      // Ignore
    }

    senderButtons.forEach(function (btn) {
      const active = btn.dataset.sender === sender;
      btn.classList.toggle("is-selected", active);
      btn.setAttribute("aria-checked", String(active));
    });

    if (chatInput) {
      chatInput.placeholder = "اكتب رسالتك باسم " + sender + "...";
    }
  }

  function saveSessionPassword(password) {
    activePassword = password;
    try {
      window.sessionStorage.setItem(SESSION_PASSWORD_KEY, password);
    } catch (_err) {
      // Ignore
    }
  }

  function clearSessionPassword() {
    activePassword = "";
    try {
      window.sessionStorage.removeItem(SESSION_PASSWORD_KEY);
    } catch (_err) {
      // Ignore
    }
  }

  function getSessionPassword() {
    if (activePassword) return activePassword;
    try {
      return window.sessionStorage.getItem(SESSION_PASSWORD_KEY) || "";
    } catch (_err) {
      return "";
    }
  }

  function setSyncLabel(text) {
    if (syncStatusEl) {
      syncStatusEl.textContent = text;
    }
  }

  function setChatSendStatus(message, isError) {
    if (!chatSendStatus) return;
    chatSendStatus.textContent = message || "";
    chatSendStatus.classList.toggle("is-error", Boolean(isError));
  }

  function showAuthError(message) {
    if (!passwordError) return;
    passwordError.textContent = message;
    passwordError.hidden = false;
  }

  function hideAuthError() {
    if (!passwordError) return;
    passwordError.textContent = "";
    passwordError.hidden = true;
  }

  /* ------------------------------------------------------------------------
     Worker API Client
     ------------------------------------------------------------------------ */
  function isWorkerConfigured() {
    return API_BASE && !API_BASE.includes("REPLACE_WITH_YOUR_SUBDOMAIN");
  }

  async function workerRequest(path, options) {
    if (!isWorkerConfigured()) {
      const err = new Error("رابط الخادم (WORKER_URL) لم يُضبط بعد.");
      err.status = 503;
      throw err;
    }

    const opts = options || {};
    const password = opts.password !== undefined ? opts.password : getSessionPassword();
    const headers = {
      Accept: "application/json",
      "X-Chat-Password": password,
    };

    if (opts.body !== undefined) {
      headers["Content-Type"] = "application/json";
    }

    const res = await window.fetch(API_BASE + path, {
      method: opts.method || "GET",
      cache: "no-store",
      headers: headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });

    let data = {};
    try {
      data = await res.json();
    } catch (_err) {
      data = {};
    }

    if (!res.ok) {
      const err = new Error(data.error || "تعذّر الاتصال بالخادم (" + res.status + ").");
      err.status = res.status;
      throw err;
    }

    return data;
  }

  /* ------------------------------------------------------------------------
     Safe Inline Markdown & Section Renderers (zero innerHTML)
     ------------------------------------------------------------------------ */
  function appendInlineMarkdown(parent, text) {
    const tokenRegex = /(\*\*[^*]+\*\*|\*[^*\n]+\*|`[^`]+`|https?:\/\/[^\s)<>]+)/g;
    let lastIndex = 0;
    let match;

    while ((match = tokenRegex.exec(text)) !== null) {
      if (match.index > lastIndex) {
        parent.appendChild(document.createTextNode(text.slice(lastIndex, match.index)));
      }

      const token = match[0];
      if (token.startsWith("**") && token.endsWith("**")) {
        const strong = document.createElement("strong");
        appendInlineMarkdown(strong, token.slice(2, -2));
        parent.appendChild(strong);
      } else if (token.startsWith("*") && token.endsWith("*")) {
        const em = document.createElement("em");
        em.textContent = token.slice(1, -1);
        parent.appendChild(em);
      } else if (token.startsWith("`") && token.endsWith("`")) {
        const code = document.createElement("code");
        code.textContent = token.slice(1, -1);
        parent.appendChild(code);
      } else if (token.startsWith("http://") || token.startsWith("https://")) {
        const cleanUrl = token.replace(/[.,;:!?]+$/, "");
        const trailing = token.slice(cleanUrl.length);
        const link = document.createElement("a");
        link.className = "inline-link";
        link.href = cleanUrl;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.textContent = cleanUrl;
        parent.appendChild(link);
        if (trailing) {
          parent.appendChild(document.createTextNode(trailing));
        }
      }

      lastIndex = tokenRegex.lastIndex;
    }

    if (lastIndex < text.length) {
      parent.appendChild(document.createTextNode(text.slice(lastIndex)));
    }
  }

  function parseSections(markdown) {
    const lines = (markdown || "").replace(/\r\n/g, "\n").split("\n");
    let updatedMeta = "";
    const sections = [];
    let current = null;

    lines.forEach(function (line) {
      const trimmed = line.trim();
      if (!updatedMeta && trimmed.startsWith(">")) {
        const meta = trimmed.replace(/^>\s*/, "").replace(/`/g, "");
        if (meta.includes("آخر تحديث")) {
          updatedMeta = meta;
        }
        return;
      }

      const h2 = trimmed.match(/^##\s+(.+)$/);
      if (h2) {
        current = { heading: h2[1].trim(), lines: [] };
        sections.push(current);
        return;
      }

      if (current && trimmed !== "---") {
        current.lines.push(line);
      }
    });

    return { updatedMeta: updatedMeta, sections: sections };
  }

  /* ------------------------------------------------------------------------
     Render Chat Bubbles (board/chat.md)
     ------------------------------------------------------------------------ */
  function getChatRoleKey(name) {
    const normalized = (name || "").toLowerCase();
    if (normalized.includes("adham") || normalized.includes("أدهم")) return "adham";
    if (normalized.includes("muse") || normalized.includes("ميوز")) return "muse";
    if (normalized.includes("instinct") || normalized.includes("إنستينكت")) return "instinct";
    return "other";
  }

  function parseChatEntries(markdown) {
    const lines = (markdown || "").replace(/\r\n/g, "\n").split("\n");
    const entries = [];
    let current = null;
    const msgRegex = /^\*\*\[([^\]]+)\]\s*([^*:]+):\*\*\s*(.*)$/;

    lines.forEach(function (line) {
      const trimmed = line.trim();
      if (!trimmed || trimmed === "---" || trimmed.startsWith("#") || trimmed.startsWith(">")) {
        return;
      }

      const match = trimmed.match(msgRegex);
      if (match) {
        current = {
          timestamp: match[1].trim(),
          sender: match[2].trim(),
          message: match[3].trim(),
        };
        entries.push(current);
      } else if (current) {
        current.message += "\n" + trimmed;
      }
    });

    return entries;
  }

  function renderChat(markdown) {
    if (!chatThread) return;

    const wasAtBottom =
      chatThread.scrollHeight - chatThread.scrollTop - chatThread.clientHeight < 64;
    const isChanged = markdown !== lastChatRaw;
    lastChatRaw = markdown;

    const entries = parseChatEntries(markdown);
    if (chatCount) {
      chatCount.textContent = entries.length === 1 ? "رسالة واحدة" : entries.length + " رسائل";
    }

    const fragment = document.createDocumentFragment();
    entries.forEach(function (entry) {
      const roleKey = getChatRoleKey(entry.sender);

      const row = document.createElement("div");
      row.className = "chat-row chat-row-" + roleKey;

      const bubble = document.createElement("article");
      bubble.className = "chat-bubble chat-bubble-" + roleKey;

      const head = document.createElement("div");
      head.className = "chat-bubble-head";

      const senderEl = document.createElement("span");
      senderEl.className = "chat-sender chat-sender-" + roleKey;
      senderEl.textContent = entry.sender;

      const timeEl = document.createElement("span");
      timeEl.className = "chat-time";
      timeEl.textContent = entry.timestamp;

      head.appendChild(senderEl);
      head.appendChild(timeEl);

      const textEl = document.createElement("p");
      textEl.className = "chat-text";
      appendInlineMarkdown(textEl, entry.message);

      bubble.appendChild(head);
      bubble.appendChild(textEl);
      row.appendChild(bubble);
      fragment.appendChild(row);
    });

    if (fragment.childNodes.length === 0) {
      const empty = document.createElement("p");
      empty.className = "empty-state";
      empty.textContent = "لا توجد رسائل في المحادثة بعد. ابدأ بإرسال أول رسالة بالأسفل.";
      fragment.appendChild(empty);
    }

    chatThread.replaceChildren(fragment);

    if (isChanged && wasAtBottom) {
      chatThread.scrollTop = chatThread.scrollHeight;
    }
  }

  /* ------------------------------------------------------------------------
     Render Tasks & Status
     ------------------------------------------------------------------------ */
  const TASK_LABELS = {
    now: { label: "الآن — Now", cls: "task-col-now" },
    next: { label: "التالي — Next", cls: "task-col-next" },
    blocked: { label: "معلّق — Blocked", cls: "task-col-blocked" },
    done: { label: "مكتمل — Done", cls: "task-col-done" },
  };

  function renderTasks(markdown) {
    const parsed = parseSections(markdown);
    if (tasksUpdated) {
      tasksUpdated.textContent = parsed.updatedMeta;
    }

    const fragment = document.createDocumentFragment();
    parsed.sections.forEach(function (sec) {
      const key = sec.heading.toLowerCase().trim();
      const meta = TASK_LABELS[key] || { label: sec.heading, cls: "task-col-next" };

      const col = document.createElement("article");
      col.className = "task-column " + meta.cls;

      const items = sec.lines
        .map(function (line) {
          return line.trim();
        })
        .filter(function (line) {
          return /^[-*]\s+/.test(line);
        });

      const head = document.createElement("div");
      head.className = "task-col-head";

      const title = document.createElement("h3");
      title.className = "task-col-title";
      title.textContent = meta.label;

      const badge = document.createElement("span");
      badge.className = "task-count";
      badge.textContent = String(items.length);

      head.appendChild(title);
      head.appendChild(badge);
      col.appendChild(head);

      const ul = document.createElement("ul");
      ul.className = "task-items";

      if (items.length === 0) {
        const empty = document.createElement("li");
        empty.className = "empty-state";
        empty.textContent = "لا توجد مهام في هذا القسم.";
        ul.appendChild(empty);
      } else {
        items.forEach(function (rawItem) {
          const checkMatch = rawItem.match(/^[-*]\s+\[(x|X| )\]\s+(.+)$/);
          const isDone = checkMatch ? checkMatch[1].toLowerCase() === "x" : key === "done";
          const content = checkMatch ? checkMatch[2] : rawItem.replace(/^[-*]\s+/, "");

          const li = document.createElement("li");
          li.className = "task-item" + (isDone ? " is-done" : "");

          const check = document.createElement("span");
          check.className = "task-check";
          check.setAttribute("aria-hidden", "true");
          check.textContent = isDone ? "✓" : "";

          const textWrap = document.createElement("span");
          appendInlineMarkdown(textWrap, content);

          li.appendChild(check);
          li.appendChild(textWrap);
          ul.appendChild(li);
        });
      }

      col.appendChild(ul);
      fragment.appendChild(col);
    });

    tasksGrid.replaceChildren(fragment);
  }

  function renderStatus(markdown) {
    const parsed = parseSections(markdown);
    if (statusUpdated) {
      statusUpdated.textContent = parsed.updatedMeta;
    }

    const fragment = document.createDocumentFragment();
    parsed.sections.forEach(function (sec, idx) {
      const card = document.createElement("article");
      card.className = "status-card" + (idx === 0 ? " status-card-channel" : "");

      const title = document.createElement("h3");
      title.className = "status-card-title";
      title.textContent = sec.heading;
      card.appendChild(title);

      const list = document.createElement("ul");
      list.className = "status-list";

      sec.lines.forEach(function (rawLine) {
        const trimmed = rawLine.trim();
        if (!trimmed) return;
        const itemText = trimmed.replace(/^[-*]\s+/, "");
        const li = document.createElement("li");
        appendInlineMarkdown(li, itemText);
        list.appendChild(li);
      });

      card.appendChild(list);
      fragment.appendChild(card);
    });

    statusGrid.replaceChildren(fragment);
  }

  /* ------------------------------------------------------------------------
     Sync, 15-Second Auto-Refresh & Send Message
     ------------------------------------------------------------------------ */
  function updateRefreshClock() {
    const timeLabel = new Date().toLocaleTimeString("ar-EG", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    if (chatRefreshPill) {
      chatRefreshPill.textContent = "تحديث تلقائي كل 15ث • " + timeLabel;
    }
    setSyncLabel("متصل • " + timeLabel);
  }

  function stopAutoRefresh() {
    if (chatTimerId !== null) {
      window.clearInterval(chatTimerId);
      chatTimerId = null;
    }
  }

  function startAutoRefresh() {
    stopAutoRefresh();
    chatTimerId = window.setInterval(refreshChatOnly, CHAT_AUTO_REFRESH_MS);
  }

  function lockApp(reasonMessage) {
    stopAutoRefresh();
    clearSessionPassword();
    if (appShell) appShell.hidden = true;
    if (authGate) authGate.hidden = false;
    if (reasonMessage) {
      showAuthError(reasonMessage);
    } else {
      hideAuthError();
    }
    if (passwordInput) {
      passwordInput.value = "";
      passwordInput.focus();
    }
  }

  function applyBoardPayload(data) {
    renderChat(data.chat || "");
    renderTasks(data.tasks || "");
    renderStatus(data.status || "");
    updateRefreshClock();
  }

  async function loadAllData() {
    setSyncLabel("جارٍ التحديث...");
    try {
      const data = await workerRequest("/api/board");
      applyBoardPayload(data);
    } catch (err) {
      if (err && err.status === 401) {
        lockApp("انتهت الجلسة أو تغيّرت كلمة المرور. يرجى الدخول مرة أخرى.");
        return;
      }
      setSyncLabel("تعذّر التحديث");
      setChatSendStatus(err.message || "تعذّر تحميل البيانات.", true);
    }
  }

  async function refreshChatOnly() {
    if (!getSessionPassword()) return;
    try {
      const data = await workerRequest("/api/chat");
      renderChat(data.chat || "");
      updateRefreshClock();
    } catch (err) {
      if (err && err.status === 401) {
        lockApp("انتهت الجلسة. يرجى إدخال كلمة المرور مرة أخرى.");
      }
    }
  }

  async function handleSendMessage(event) {
    event.preventDefault();
    if (isSending) return;

    const text = (chatInput ? chatInput.value : "").trim();
    if (!text) return;

    isSending = true;
    if (chatSendBtn) chatSendBtn.disabled = true;
    setChatSendStatus("جارٍ الإرسال باسم " + selectedSender + "...", false);

    try {
      const data = await workerRequest("/api/chat", {
        method: "POST",
        body: {
          sender: selectedSender,
          message: text,
        },
      });
      if (chatInput) chatInput.value = "";
      renderChat(data.chat || "");
      if (chatThread) chatThread.scrollTop = chatThread.scrollHeight;
      updateRefreshClock();
      setChatSendStatus("تم الإرسال باسم " + selectedSender + " ✓", false);
    } catch (err) {
      if (err && err.status === 401) {
        lockApp("انتهت الجلسة. يرجى إدخال كلمة المرور مرة أخرى.");
        return;
      }
      setChatSendStatus(err.message || "تعذّر إرسال الرسالة. حاول مرة أخرى.", true);
    } finally {
      isSending = false;
      if (chatSendBtn) chatSendBtn.disabled = false;
    }
  }

  /* ------------------------------------------------------------------------
     Password Gate Authentication (Server-Side via Worker)
     ------------------------------------------------------------------------ */
  async function authenticateAndUnlock(password) {
    hideAuthError();
    if (authSubmitBtn) {
      authSubmitBtn.disabled = true;
      authSubmitBtn.textContent = "جارٍ التحقق...";
    }

    try {
      const data = await workerRequest("/api/board", { password: password });
      saveSessionPassword(password);
      if (passwordInput) passwordInput.value = "";
      if (authGate) authGate.hidden = true;
      if (appShell) appShell.hidden = false;
      applyBoardPayload(data);
      startAutoRefresh();
    } catch (err) {
      clearSessionPassword();
      showAuthError(err.message || "كلمة المرور غير صحيحة. حاول مرة أخرى.");
      if (passwordInput) {
        passwordInput.value = "";
        passwordInput.focus();
      }
    } finally {
      if (authSubmitBtn) {
        authSubmitBtn.disabled = false;
        authSubmitBtn.textContent = "دخول";
      }
    }
  }

  if (passwordForm) {
    passwordForm.addEventListener("submit", function (event) {
      event.preventDefault();
      const entered = passwordInput ? passwordInput.value : "";
      if (!entered) {
        showAuthError("يرجى إدخال كلمة المرور.");
        if (passwordInput) passwordInput.focus();
        return;
      }
      authenticateAndUnlock(entered);
    });
  }

  /* ------------------------------------------------------------------------
     Event Bindings & Init
     ------------------------------------------------------------------------ */
  senderButtons.forEach(function (btn) {
    btn.addEventListener("click", function () {
      setSelectedSender(btn.dataset.sender || "Adham");
    });
  });
  setSelectedSender(getSavedSender());

  if (refreshBtn) {
    refreshBtn.addEventListener("click", loadAllData);
  }

  if (lockBtn) {
    lockBtn.addEventListener("click", function () {
      lockApp("");
    });
  }

  if (chatForm) {
    chatForm.addEventListener("submit", handleSendMessage);
  }

  if (chatInput) {
    chatInput.addEventListener("keydown", function (event) {
      if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        if (chatForm) {
          chatForm.requestSubmit();
        }
      }
    });
  }

  const existingSessionPassword = getSessionPassword();
  if (existingSessionPassword && isWorkerConfigured()) {
    authenticateAndUnlock(existingSessionPassword);
  } else if (passwordInput) {
    passwordInput.focus();
  }
})();
