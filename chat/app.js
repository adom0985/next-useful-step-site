(function () {
  "use strict";

  // =========================================================================
  // PASSWORD HASH set by Muse at Adham request 2026-12-16
  // Muse: When Adham shares his private password with you separately,
  // compute its SHA-256 hex digest and replace the constant below:
  //   python -c "import hashlib; print(hashlib.sha256(b'NEW_PASSWORD').hexdigest())"
  // =========================================================================
  const PASSWORD_SHA256_HASH = "63853a17aff5a3c5a8084704ff56f222c673eab623ed7b9322c3ac2d83da7f70";

  // Private data repository settings (no token is ever stored here)
  const GITHUB_OWNER = "adom0985";
  const GITHUB_REPO = "agents-hub";
  const GITHUB_BRANCH = "main";
  const GITHUB_API_BASE = "https://api.github.com/repos/" + GITHUB_OWNER + "/" + GITHUB_REPO + "/contents/";

  const TOKEN_STORAGE_KEY = "agents_hub_github_token";
  const SESSION_UNLOCK_KEY = "agents_hub_unlocked_hash";
  const CHAT_AUTO_REFRESH_MS = 15000;

  // DOM Elements
  const authGate = document.getElementById("auth-gate");
  const appShell = document.getElementById("app-shell");
  const passwordForm = document.getElementById("password-form");
  const passwordInput = document.getElementById("password-input");
  const passwordError = document.getElementById("password-error");

  const syncStatusEl = document.getElementById("sync-status");
  const refreshBtn = document.getElementById("refresh-btn");
  const toggleTokenBtn = document.getElementById("toggle-token-btn");
  const lockBtn = document.getElementById("lock-btn");

  const tokenCard = document.getElementById("token-card");
  const tokenForm = document.getElementById("token-form");
  const tokenInput = document.getElementById("token-input");
  const clearTokenBtn = document.getElementById("clear-token-btn");
  const tokenError = document.getElementById("token-error");

  const chatThread = document.getElementById("chat-thread");
  const chatCount = document.getElementById("chat-count");
  const chatRefreshPill = document.getElementById("chat-refresh-pill");
  const chatForm = document.getElementById("chat-form");
  const chatInput = document.getElementById("chat-input");
  const chatSendBtn = document.getElementById("chat-send-btn");
  const chatSendStatus = document.getElementById("chat-send-status");

  const tasksGrid = document.getElementById("tasks-grid");
  const tasksUpdated = document.getElementById("tasks-updated");
  const statusGrid = document.getElementById("status-grid");
  const statusUpdated = document.getElementById("status-updated");

  let lastChatRaw = "";
  let chatTimerId = null;
  let isSending = false;

  /* ------------------------------------------------------------------------
     SHA-256 Hashing (Web Crypto API + Pure-JS fallback for non-HTTPS contexts)
     ------------------------------------------------------------------------ */
  function sha256Fallback(message) {
    const bytes = new TextEncoder().encode(message);
    const bitLen = bytes.length * 8;
    const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
    const padded = new Uint8Array(paddedLen);
    padded.set(bytes);
    padded[bytes.length] = 0x80;

    const view = new DataView(padded.buffer);
    view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
    view.setUint32(paddedLen - 4, bitLen >>> 0, false);

    const K = [
      0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
      0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
      0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
      0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
      0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
      0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
      0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
      0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
    ];
    let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
    let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;

    const w = new Uint32Array(64);
    for (let offset = 0; offset < paddedLen; offset += 64) {
      for (let i = 0; i < 16; i += 1) {
        w[i] = view.getUint32(offset + i * 4, false);
      }
      for (let i = 16; i < 64; i += 1) {
        const s0 = ((w[i - 15] >>> 7) | (w[i - 15] << 25)) ^ ((w[i - 15] >>> 18) | (w[i - 15] << 14)) ^ (w[i - 15] >>> 3);
        const s1 = ((w[i - 2] >>> 17) | (w[i - 2] << 15)) ^ ((w[i - 2] >>> 19) | (w[i - 2] << 13)) ^ (w[i - 2] >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
      }

      let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
      for (let i = 0; i < 64; i += 1) {
        const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
        const ch = (e & f) ^ (~e & g);
        const temp1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
        const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
        const maj = (a & b) ^ (a & c) ^ (b & c);
        const temp2 = (S0 + maj) >>> 0;

        h = g; g = f; f = e; e = (d + temp1) >>> 0;
        d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
      }

      h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
      h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
    }

    return [h0, h1, h2, h3, h4, h5, h6, h7]
      .map(function (n) {
        return n.toString(16).padStart(8, "0");
      })
      .join("");
  }

  async function sha256Hex(text) {
    if (window.crypto && window.crypto.subtle && typeof window.crypto.subtle.digest === "function") {
      try {
        const encoded = new TextEncoder().encode(text);
        const digest = await window.crypto.subtle.digest("SHA-256", encoded);
        return Array.from(new Uint8Array(digest))
          .map(function (b) {
            return b.toString(16).padStart(2, "0");
          })
          .join("");
      } catch (_err) {
        return sha256Fallback(text);
      }
    }
    return sha256Fallback(text);
  }

  /* ------------------------------------------------------------------------
     UTF-8 Safe Base64 Encode / Decode for GitHub Contents API
     ------------------------------------------------------------------------ */
  function decodeBase64Utf8(base64) {
    const clean = (base64 || "").replace(/\s+/g, "");
    const binary = window.atob(clean);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder("utf-8").decode(bytes);
  }

  function encodeBase64Utf8(text) {
    const bytes = new TextEncoder().encode(text);
    let binary = "";
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
    }
    return window.btoa(binary);
  }

  /* ------------------------------------------------------------------------
     Token Storage Helpers (localStorage only — never in repo)
     ------------------------------------------------------------------------ */
  function getStoredToken() {
    try {
      return (window.localStorage.getItem(TOKEN_STORAGE_KEY) || "").trim();
    } catch (_err) {
      return "";
    }
  }

  function saveStoredToken(token) {
    try {
      window.localStorage.setItem(TOKEN_STORAGE_KEY, token.trim());
    } catch (_err) {
      // Ignore storage quota issues
    }
  }

  function clearStoredToken() {
    try {
      window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    } catch (_err) {
      // Ignore
    }
  }

  function showTokenError(message) {
    if (!tokenError) return;
    tokenError.textContent = message;
    tokenError.hidden = false;
  }

  function hideTokenError() {
    if (!tokenError) return;
    tokenError.textContent = "";
    tokenError.hidden = true;
  }

  function setChatSendStatus(message, isError) {
    if (!chatSendStatus) return;
    chatSendStatus.textContent = message || "";
    chatSendStatus.classList.toggle("is-error", Boolean(isError));
  }

  function setSyncLabel(text) {
    if (syncStatusEl) {
      syncStatusEl.textContent = text;
    }
  }

  /* ------------------------------------------------------------------------
     GitHub Contents API Read / Write
     ------------------------------------------------------------------------ */
  async function fetchRepoFile(path, token) {
    const url = GITHUB_API_BASE + path + "?ref=" + encodeURIComponent(GITHUB_BRANCH) + "&t=" + Date.now();
    const res = await window.fetch(url, {
      method: "GET",
      cache: "no-store",
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: "Bearer " + token,
        "X-GitHub-Api-Version": "2022-11-28",
      },
    });

    if (!res.ok) {
      const err = new Error("GitHub API error " + res.status);
      err.status = res.status;
      throw err;
    }

    const payload = await res.json();
    return {
      sha: payload.sha,
      content: decodeBase64Utf8(payload.content),
    };
  }

  async function updateRepoFile(path, newContent, sha, commitMessage, token) {
    const url = GITHUB_API_BASE + path;
    const res = await window.fetch(url, {
      method: "PUT",
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
        "X-GitHub-Api-Version": "2022-11-28",
      },
      body: JSON.stringify({
        message: commitMessage,
        content: encodeBase64Utf8(newContent),
        sha: sha,
        branch: GITHUB_BRANCH,
      }),
    });

    if (!res.ok) {
      const err = new Error("GitHub API PUT error " + res.status);
      err.status = res.status;
      throw err;
    }

    return res.json();
  }

  function formatApiError(err) {
    if (err && err.status === 401) {
      return "رمز GitHub غير صالح أو منتهي الصلاحية. أدخل رمزاً صحيحاً ثم أعد المحاولة.";
    }
    if (err && err.status === 403) {
      return "الرمز لا يملك صلاحية كافية (تأكد من منح Contents: Read & Write لمستودع agents-hub فقط).";
    }
    if (err && err.status === 404) {
      return "تعذّر الوصول لمستودع agents-hub أو الملف المطلوب. تأكد من صلاحية الرمز لهذا المستودع.";
    }
    return "تعذّر الاتصال بـ GitHub حالياً. تحقق من الإنترنت ثم حاول مرة أخرى.";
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
    const lines = markdown.replace(/\r\n/g, "\n").split("\n");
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
    const lines = markdown.replace(/\r\n/g, "\n").split("\n");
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
     Sync All Board Files & 15-Second Auto-Refresh
     ------------------------------------------------------------------------ */
  function formatCurrentTimestamp() {
    const now = new Date();
    const pad = function (n) {
      return String(n).padStart(2, "0");
    };
    return (
      now.getFullYear() +
      "-" +
      pad(now.getMonth() + 1) +
      "-" +
      pad(now.getDate()) +
      " " +
      pad(now.getHours()) +
      ":" +
      pad(now.getMinutes())
    );
  }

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

  async function tryLocalPreview() {
    if (window.location.hostname !== "127.0.0.1" && window.location.hostname !== "localhost") {
      return false;
    }
    try {
      const [chatRes, tasksRes, statusRes] = await Promise.all([
        window.fetch("./board/chat.md", { cache: "no-store" }),
        window.fetch("./board/tasks.md", { cache: "no-store" }),
        window.fetch("./board/status.md", { cache: "no-store" }),
      ]);
      if (!chatRes.ok || !tasksRes.ok || !statusRes.ok) return false;

      const [chatMd, tasksMd, statusMd] = await Promise.all([
        chatRes.text(),
        tasksRes.text(),
        statusRes.text(),
      ]);
      renderChat(chatMd);
      renderTasks(tasksMd);
      renderStatus(statusMd);
      setSyncLabel("معاينة محلية (أدخل الرمز للإرسال)");
      return true;
    } catch (_err) {
      return false;
    }
  }

  async function loadAllData() {
    const token = getStoredToken();
    if (clearTokenBtn) {
      clearTokenBtn.hidden = !token;
    }

    if (!token) {
      if (tokenCard) tokenCard.hidden = false;
      const previewed = await tryLocalPreview();
      if (!previewed) {
        setSyncLabel("أدخل رمز GitHub للاتصال");
      }
      return;
    }

    hideTokenError();
    setSyncLabel("جارٍ التحديث...");

    try {
      const [chatFile, tasksFile, statusFile] = await Promise.all([
        fetchRepoFile("board/chat.md", token),
        fetchRepoFile("board/tasks.md", token),
        fetchRepoFile("board/status.md", token),
      ]);

      renderChat(chatFile.content);
      renderTasks(tasksFile.content);
      renderStatus(statusFile.content);
      if (tokenCard) tokenCard.hidden = true;
      updateRefreshClock();
    } catch (err) {
      setSyncLabel("خطأ في الاتصال");
      if (tokenCard) tokenCard.hidden = false;
      showTokenError(formatApiError(err));
    }
  }

  async function refreshChatOnly() {
    const token = getStoredToken();
    if (!token) {
      await tryLocalPreview();
      return;
    }

    try {
      const chatFile = await fetchRepoFile("board/chat.md", token);
      renderChat(chatFile.content);
      updateRefreshClock();
    } catch (_err) {
      // Keep last displayed messages on transient poll failure
    }
  }

  function startAutoRefresh() {
    stopAutoRefresh();
    chatTimerId = window.setInterval(refreshChatOnly, CHAT_AUTO_REFRESH_MS);
  }

  function stopAutoRefresh() {
    if (chatTimerId !== null) {
      window.clearInterval(chatTimerId);
      chatTimerId = null;
    }
  }

  /* ------------------------------------------------------------------------
     Send Chat Message to board/chat.md via GitHub API
     ------------------------------------------------------------------------ */
  async function appendMessageToGitHub(messageText, attempt) {
    const token = getStoredToken();
    const latest = await fetchRepoFile("board/chat.md", token);
    const trimmedExisting = latest.content.replace(/\s+$/, "");
    const line = "**[" + formatCurrentTimestamp() + "] Adham:** " + messageText;
    const updatedContent = trimmedExisting + "\n\n" + line + "\n";

    try {
      await updateRepoFile("board/chat.md", updatedContent, latest.sha, "chat: message from Adham", token);
      return updatedContent;
    } catch (err) {
      if (err && err.status === 409 && attempt < 2) {
        return appendMessageToGitHub(messageText, attempt + 1);
      }
      throw err;
    }
  }

  async function handleSendMessage(event) {
    event.preventDefault();
    if (isSending) return;

    const text = (chatInput ? chatInput.value : "").trim();
    if (!text) return;

    const token = getStoredToken();
    if (!token) {
      if (tokenCard) tokenCard.hidden = false;
      showTokenError("أدخل رمز GitHub واحفظه أولاً لإرسال الرسائل إلى المستودع الخاص.");
      if (tokenInput) tokenInput.focus();
      return;
    }

    isSending = true;
    if (chatSendBtn) chatSendBtn.disabled = true;
    setChatSendStatus("جارٍ إرسال الرسالة إلى GitHub...", false);

    try {
      const updatedMarkdown = await appendMessageToGitHub(text, 1);
      if (chatInput) chatInput.value = "";
      renderChat(updatedMarkdown);
      if (chatThread) chatThread.scrollTop = chatThread.scrollHeight;
      updateRefreshClock();
      setChatSendStatus("تم إرسال الرسالة وحفظها في board/chat.md ✓", false);
    } catch (err) {
      setChatSendStatus(formatApiError(err), true);
      if (err && (err.status === 401 || err.status === 403) && tokenCard) {
        tokenCard.hidden = false;
      }
    } finally {
      isSending = false;
      if (chatSendBtn) chatSendBtn.disabled = false;
    }
  }

  /* ------------------------------------------------------------------------
     Password Gate Logic
     ------------------------------------------------------------------------ */
  function unlockApp() {
    if (authGate) authGate.hidden = true;
    if (appShell) appShell.hidden = false;
    loadAllData();
    startAutoRefresh();
  }

  function lockApp() {
    stopAutoRefresh();
    try {
      window.sessionStorage.removeItem(SESSION_UNLOCK_KEY);
    } catch (_err) {
      // Ignore
    }
    if (appShell) appShell.hidden = true;
    if (authGate) authGate.hidden = false;
    if (passwordInput) {
      passwordInput.value = "";
      passwordInput.focus();
    }
  }

  if (passwordForm) {
    passwordForm.addEventListener("submit", async function (event) {
      event.preventDefault();
      const entered = passwordInput ? passwordInput.value : "";

      if (!entered) {
        passwordError.textContent = "يرجى إدخال كلمة المرور.";
        passwordError.hidden = false;
        if (passwordInput) passwordInput.focus();
        return;
      }

      const enteredHash = await sha256Hex(entered);
      if (enteredHash === PASSWORD_SHA256_HASH.toLowerCase()) {
        passwordError.hidden = true;
        passwordError.textContent = "";
        if (passwordInput) passwordInput.value = "";
        try {
          window.sessionStorage.setItem(SESSION_UNLOCK_KEY, enteredHash);
        } catch (_err) {
          // Ignore
        }
        unlockApp();
      } else {
        passwordError.textContent = "كلمة المرور غير صحيحة. حاول مرة أخرى.";
        passwordError.hidden = false;
        if (passwordInput) {
          passwordInput.value = "";
          passwordInput.focus();
        }
      }
    });
  }

  /* ------------------------------------------------------------------------
     Event Bindings
     ------------------------------------------------------------------------ */
  if (tokenForm) {
    tokenForm.addEventListener("submit", function (event) {
      event.preventDefault();
      const token = tokenInput ? tokenInput.value.trim() : "";
      if (!token) {
        showTokenError("يرجى لصق رمز GitHub المخصّص أولاً.");
        return;
      }
      saveStoredToken(token);
      if (tokenInput) tokenInput.value = "";
      hideTokenError();
      loadAllData();
    });
  }

  if (clearTokenBtn) {
    clearTokenBtn.addEventListener("click", function () {
      clearStoredToken();
      if (tokenInput) tokenInput.value = "";
      hideTokenError();
      setChatSendStatus("تم مسح الرمز من المتصفح.", false);
      loadAllData();
    });
  }

  if (toggleTokenBtn) {
    toggleTokenBtn.addEventListener("click", function () {
      if (!tokenCard) return;
      tokenCard.hidden = !tokenCard.hidden;
      if (!tokenCard.hidden && tokenInput) {
        tokenInput.focus();
      }
    });
  }

  if (refreshBtn) {
    refreshBtn.addEventListener("click", loadAllData);
  }

  if (lockBtn) {
    lockBtn.addEventListener("click", lockApp);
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

  /* ------------------------------------------------------------------------
     Initial Session Check (Gate Always Shown Unless Unlocked This Session)
     ------------------------------------------------------------------------ */
  let savedSession = "";
  try {
    savedSession = window.sessionStorage.getItem(SESSION_UNLOCK_KEY) || "";
  } catch (_err) {
    savedSession = "";
  }

  if (savedSession && savedSession === PASSWORD_SHA256_HASH.toLowerCase()) {
    unlockApp();
  } else if (passwordInput) {
    passwordInput.focus();
  }
})();
