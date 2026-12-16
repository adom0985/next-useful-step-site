(function () {
  "use strict";

  const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const header = document.querySelector(".site-header");
  const progressBar = document.querySelector(".scroll-progress");
  const navToggle = document.querySelector(".nav-toggle");
  const primaryNav = document.getElementById("primary-nav");
  const navLinks = Array.from(document.querySelectorAll(".nav-link"));
  const sections = navLinks
    .map((link) => document.querySelector(link.getAttribute("href")))
    .filter(Boolean);

  /* ------------------------------------------------------------------------
     Mobile Navigation Toggle
     ------------------------------------------------------------------------ */
  function setNavOpen(isOpen) {
    if (!navToggle || !primaryNav) return;
    navToggle.setAttribute("aria-expanded", String(isOpen));
    primaryNav.classList.toggle("is-open", isOpen);
  }

  if (navToggle && primaryNav) {
    navToggle.addEventListener("click", function () {
      const expanded = navToggle.getAttribute("aria-expanded") === "true";
      setNavOpen(!expanded);
    });

    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape") {
        setNavOpen(false);
      }
    });

    document.addEventListener("click", function (event) {
      if (
        primaryNav.classList.contains("is-open") &&
        !primaryNav.contains(event.target) &&
        !navToggle.contains(event.target)
      ) {
        setNavOpen(false);
      }
    });
  }

  /* ------------------------------------------------------------------------
     Smooth Scroll with Sticky Header Offset
     ------------------------------------------------------------------------ */
  const anchorLinks = document.querySelectorAll('a[href^="#"]');
  anchorLinks.forEach(function (anchor) {
    anchor.addEventListener("click", function (event) {
      const targetId = anchor.getAttribute("href");
      if (!targetId || targetId === "#") return;

      const target = document.querySelector(targetId);
      if (!target) return;

      event.preventDefault();
      setNavOpen(false);

      const headerOffset = header ? header.offsetHeight + 12 : 0;
      const targetTop =
        targetId === "#top"
          ? 0
          : target.getBoundingClientRect().top + window.scrollY - headerOffset;

      window.scrollTo({
        top: Math.max(0, targetTop),
        behavior: prefersReducedMotion ? "auto" : "smooth",
      });
    });
  });

  /* ------------------------------------------------------------------------
     Header State, Scroll Progress & Active Section Highlight
     ------------------------------------------------------------------------ */
  function updateScrollUI() {
    const scrollTop = window.scrollY;
    const docHeight = document.documentElement.scrollHeight - window.innerHeight;
    const progress = docHeight > 0 ? Math.min(1, Math.max(0, scrollTop / docHeight)) : 0;

    if (progressBar) {
      progressBar.style.transform = "scaleX(" + progress + ")";
    }

    if (header) {
      header.classList.toggle("is-scrolled", scrollTop > 16);
    }

    const probeY = scrollTop + (header ? header.offsetHeight + 90 : 140);
    let currentId = "";
    sections.forEach(function (section) {
      if (section.offsetTop <= probeY) {
        currentId = "#" + section.id;
      }
    });

    navLinks.forEach(function (link) {
      link.classList.toggle("is-active", link.getAttribute("href") === currentId);
    });
  }

  let scrollTicking = false;
  window.addEventListener(
    "scroll",
    function () {
      if (scrollTicking) return;
      scrollTicking = true;
      window.requestAnimationFrame(function () {
        updateScrollUI();
        scrollTicking = false;
      });
    },
    { passive: true }
  );
  updateScrollUI();

  /* ------------------------------------------------------------------------
     Subtle Scroll Reveal Animations
     ------------------------------------------------------------------------ */
  const revealItems = Array.from(document.querySelectorAll(".reveal"));
  if (!prefersReducedMotion && "IntersectionObserver" in window && revealItems.length > 0) {
    document.documentElement.classList.add("js-reveal");

    const revealObserver = new IntersectionObserver(
      function (entries, observer) {
        entries.forEach(function (entry) {
          if (!entry.isIntersecting) return;
          entry.target.classList.add("is-visible");
          observer.unobserve(entry.target);
        });
      },
      {
        threshold: 0.12,
        rootMargin: "0px 0px -36px 0px",
      }
    );

    revealItems.forEach(function (item, idx) {
      item.style.transitionDelay = Math.min((idx % 3) * 80, 160) + "ms";
      revealObserver.observe(item);
    });
  } else {
    revealItems.forEach(function (item) {
      item.classList.add("is-visible");
    });
  }

  /* ------------------------------------------------------------------------
     Daily Reminder (Date-Based Automatic Daily Rotation from reminders.json)
     ------------------------------------------------------------------------ */
  const fallbackReminders = [
    "You do not have to see the whole path ahead—just have the courage to take your next useful step today.",
    "A setback is never the end of your story; it is the exact moment your comeback can begin.",
    "One honest conversation with one person can open a door that hesitation kept closed.",
    "Hope gives you direction, and small daily action turns that hope into real progress.",
  ];

  let reminders = fallbackReminders.slice();
  const quoteTextEl = document.getElementById("quote-text");
  const nextQuoteBtn = document.getElementById("next-quote-btn");
  let quoteIndex = 0;

  function getActiveCalendarDayNumber() {
    const params = new URLSearchParams(window.location.search);
    const override = params.get("date");
    if (override && /^\d{4}-\d{2}-\d{2}$/.test(override)) {
      const parts = override.split("-").map(Number);
      const ms = Date.UTC(parts[0], parts[1] - 1, parts[2]);
      if (!Number.isNaN(ms)) {
        return Math.floor(ms / 86400000);
      }
    }

    const now = new Date();
    const localDayUtcMs = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
    return Math.floor(localDayUtcMs / 86400000);
  }

  function showReminderAt(index, animate) {
    if (!quoteTextEl || reminders.length === 0) return;
    quoteIndex = ((index % reminders.length) + reminders.length) % reminders.length;
    const nextReminder = reminders[quoteIndex];

    if (!animate || prefersReducedMotion) {
      quoteTextEl.textContent = nextReminder;
      return;
    }

    quoteTextEl.classList.add("is-switching");
    window.setTimeout(function () {
      quoteTextEl.textContent = nextReminder;
      quoteTextEl.classList.remove("is-switching");
    }, 210);
  }

  async function initDailyReminder() {
    const dayNum = getActiveCalendarDayNumber();
    showReminderAt(dayNum, false);

    if (typeof window.fetch !== "function" || window.location.protocol === "file:") {
      return;
    }

    try {
      const response = await window.fetch("reminders.json", { cache: "no-store" });
      if (!response.ok) return;

      const data = await response.json();
      const loaded = Array.isArray(data) ? data : data && Array.isArray(data.reminders) ? data.reminders : [];
      const valid = loaded.filter(function (item) {
        return typeof item === "string" && item.trim().length > 0;
      });

      if (valid.length > 0) {
        reminders = valid;
        showReminderAt(dayNum, false);
      }
    } catch (_err) {
      // Keep fallback reminders cleanly
    }
  }

  if (quoteTextEl && nextQuoteBtn) {
    nextQuoteBtn.addEventListener("click", function () {
      showReminderAt(quoteIndex + 1, true);
    });
    initDailyReminder();
  }

  /* ------------------------------------------------------------------------
     Dynamic Featured Shorts Loader (from videos.json, with static fallback)
     ------------------------------------------------------------------------ */
  const shortsGrid = document.getElementById("shorts-grid");
  const MAX_RENDERED_VIDEOS = 6;

  function formatPublishedDate(isoString) {
    if (!isoString) return "";
    const parsed = new Date(isoString);
    if (Number.isNaN(parsed.getTime())) return "";
    return parsed.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  }

  function createPlayBadge() {
    const badge = document.createElement("span");
    badge.className = "play-badge";

    const svgNS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(svgNS, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("width", "22");
    svg.setAttribute("height", "22");
    svg.setAttribute("fill", "currentColor");

    const path = document.createElementNS(svgNS, "path");
    path.setAttribute("d", "M8 5.14v14l11-7-11-7Z");
    svg.appendChild(path);
    badge.appendChild(svg);
    return badge;
  }

  function buildVideoCard(video, index) {
    const card = document.createElement("a");
    card.className = "short-card reveal is-visible";
    card.href = video.url || "https://www.youtube.com/@nextusefulstep";
    card.target = "_blank";
    card.rel = "noopener noreferrer";
    card.setAttribute("aria-label", (video.title || "Video") + " — Watch on YouTube");

    const thumb = document.createElement("div");
    thumb.className = "short-thumb short-thumb-video";
    thumb.setAttribute("aria-hidden", "true");

    const pill = document.createElement("span");
    pill.className = "short-pill";
    pill.textContent = video.isShort ? "SHORTS" : "VIDEO";
    thumb.appendChild(pill);

    if (video.thumbnail) {
      const img = document.createElement("img");
      img.className = "short-thumb-img";
      img.src = video.thumbnail;
      img.alt = "";
      img.loading = "lazy";
      img.decoding = "async";
      img.addEventListener("error", function () {
        img.remove();
      });
      thumb.appendChild(img);
    }

    thumb.appendChild(createPlayBadge());
    card.appendChild(thumb);

    const body = document.createElement("div");
    body.className = "short-body";

    const tag = document.createElement("span");
    tag.className = "short-tag " + (index % 2 === 0 ? "text-orange" : "text-mint");
    const dateLabel = formatPublishedDate(video.published);
    tag.textContent = dateLabel || (video.isShort ? "YouTube Short" : "YouTube Video");
    body.appendChild(tag);

    const title = document.createElement("h3");
    title.className = "short-title";
    title.textContent = video.title || "Untitled Short";
    body.appendChild(title);

    const desc = document.createElement("p");
    desc.className = "short-desc";
    desc.textContent = video.description || "Watch this story on NEXT USEFUL STEP.";
    body.appendChild(desc);

    const cta = document.createElement("span");
    cta.className = "short-cta";
    cta.textContent = "Watch on YouTube \u2192";
    body.appendChild(cta);

    card.appendChild(body);
    return card;
  }

  async function hydrateFeaturedShorts() {
    if (!shortsGrid || typeof window.fetch !== "function") return;
    if (window.location.protocol === "file:") return;

    try {
      const response = await window.fetch("videos.json", { cache: "no-store" });
      if (!response.ok) return;

      const data = await response.json();
      if (!data || !Array.isArray(data.videos) || data.videos.length === 0) return;

      const latest = data.videos
        .filter(function (v) {
          return v && typeof v.url === "string" && typeof v.title === "string";
        })
        .slice(0, MAX_RENDERED_VIDEOS);

      if (latest.length === 0) return;

      const fragment = document.createDocumentFragment();
      latest.forEach(function (video, idx) {
        fragment.appendChild(buildVideoCard(video, idx));
      });

      shortsGrid.replaceChildren(fragment);
    } catch (_err) {
      // Fall back gracefully to the static cards in index.html
    }
  }

  hydrateFeaturedShorts();

  /* ------------------------------------------------------------------------
     Footer Current Year
     ------------------------------------------------------------------------ */
  const yearEl = document.getElementById("current-year");
  if (yearEl) {
    yearEl.textContent = String(new Date().getFullYear());
  }
})();
