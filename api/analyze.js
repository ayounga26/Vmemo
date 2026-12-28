const STORAGE_NOTES_KEY = "voicememo_web_saved_notes_v2";
const LEGACY_NOTES_KEY = "voicememo_web_saved_notes_v1";
const STORAGE_CATEGORIES_KEY = "voicememo_web_categories_v1";
const STORAGE_USED_KEY = "voicememo_web_has_used_v1";
const ANALYZE_ENDPOINT = "/api/analyze";

const DEFAULT_CATEGORIES = ["Idea"];

const BADGE_PALETTE = [
  { bg: "#e0f2fe", color: "#0369a1" },
  { bg: "#ede9fe", color: "#5b21b6" },
  { bg: "#ffedd5", color: "#c2410c" },
  { bg: "#dcfce7", color: "#15803d" },
  { bg: "#fce7f3", color: "#be185d" },
  { bg: "#fef3c7", color: "#b45309" }
];

function getCategoryPalette(label) {
  const str = String(label || "Idea");
  let hash = 0;
  for (let i = 0; i < str.length; i += 1) {
    hash = (hash * 31 + str.charCodeAt(i)) >>> 0;
  }
  return BADGE_PALETTE[hash % BADGE_PALETTE.length];
}

function applyBadgeStyle(el, label) {
  const palette = getCategoryPalette(label);
  el.style.background = palette.bg;
  el.style.color = palette.color;
  el.textContent = label;
}

function loadCategories() {
  try {
    const raw = localStorage.getItem(STORAGE_CATEGORIES_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed.map((c) => String(c).trim()).filter(Boolean);
    }
  } catch (e) {
    // Ignore storage errors
  }
  return [...DEFAULT_CATEGORIES];
}

let categories = loadCategories();

function saveCategories(nextList) {
  const cleaned = Array.from(
    new Set(nextList.map((c) => String(c).trim()).filter(Boolean))
  ).slice(0, 20);
  categories = cleaned.length > 0 ? cleaned : [...DEFAULT_CATEGORIES];
  try {
    localStorage.setItem(STORAGE_CATEGORIES_KEY, JSON.stringify(categories));
  } catch (e) {
    // Ignore storage errors
  }
  if (!categories.includes(activeFilter) && activeFilter !== "all") {
    activeFilter = "all";
  }
}

function getTodayKey() {
  const now = new Date();
  return `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;
}

function normalizeNote(item) {
  const fallbackCategory = item && item.type === "calendar" ? "Schedule" : "Idea";
  const category = String((item && item.category) || fallbackCategory).trim() || "Idea";
  return {
    id: item.id || `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    category,
    title: item.title || "Voice Memo",
    desc: item.desc || "",
    dateText: item.dateText || "",
    timeText: item.timeText || "",
    placeText: item.placeText || "",
    createdDateKey: item.createdDateKey || getTodayKey()
  };
}

function loadSavedNotes() {
  try {
    const raw = localStorage.getItem(STORAGE_NOTES_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.map(normalizeNote);
    }
    const legacyRaw = localStorage.getItem(LEGACY_NOTES_KEY);
    if (legacyRaw) {
      const legacyParsed = JSON.parse(legacyRaw);
      if (Array.isArray(legacyParsed)) {
        const migrated = legacyParsed.map(normalizeNote);
        localStorage.setItem(STORAGE_NOTES_KEY, JSON.stringify(migrated));
        return migrated;
      }
    }
  } catch (e) {
    // Ignore storage errors
  }
  return [];
}

function persistState() {
  try {
    localStorage.setItem(STORAGE_NOTES_KEY, JSON.stringify(savedNotes));
    if (hasUsedApp) {
      localStorage.setItem(STORAGE_USED_KEY, "true");
    } else {
      localStorage.removeItem(STORAGE_USED_KEY);
    }
  } catch (e) {
    // Ignore storage errors
  }
}

let savedNotes = loadSavedNotes();
let hasUsedApp = localStorage.getItem(STORAGE_USED_KEY) === "true" || savedNotes.length > 0;
let selectedNoteIds = new Set();
let exportFormat = "text";

let isRecording = false;
let pendingSample = null;
let pendingDuration = "00:04";
let activeFilter = "all";
let seconds = 1;
let timerInterval = null;
let autoFlipTimer = null;

let mediaRecorder = null;
let audioChunks = [];
let recordedMimeType = "audio/webm";

const phoneFrame = document.getElementById("phoneFrame");
const captureStage = document.getElementById("captureStage");
const onboardingCopy = document.getElementById("onboardingCopy");
const recordingMeta = document.getElementById("recordingMeta");
const waveform = document.getElementById("waveform");
const mainRecBtn = document.getElementById("mainRecBtn");
const mainRecText = document.getElementById("mainRecText");
const recOutsideLabel = document.getElementById("recOutsideLabel");
const captureErrorBanner = document.getElementById("captureErrorBanner");
const cancelWrap = document.getElementById("cancelWrap");
const recTimer = document.getElementById("recTimer");

const analyzingState = document.getElementById("analyzingState");
const completeState = document.getElementById("completeState");
const flipCardInner = document.getElementById("flipCardInner");
const flipBackFace = document.getElementById("flipBackFace");
const flipPill = document.getElementById("flipPill");
const flipHeaderTitle = document.getElementById("flipHeaderTitle");

const backBadge = document.getElementById("backBadge");
const backActionHint = document.getElementById("backActionHint");
const backTitle = document.getElementById("backTitle");
const backDesc = document.getElementById("backDesc");
const backCalendarMeta = document.getElementById("backCalendarMeta");
const backCalDate = document.getElementById("backCalDate");
const backCalTime = document.getElementById("backCalTime");
const backCalPlace = document.getElementById("backCalPlace");
const backCategorySelect = document.getElementById("backCategorySelect");
const backCancelBtn = document.getElementById("backCancelBtn");
const backPrimaryBtn = document.getElementById("backPrimaryBtn");

const mainHeader = document.getElementById("mainHeader");
const tabsBar = document.getElementById("tabsBar");
const cardList = document.getElementById("cardList");
const bottomDock = document.getElementById("bottomDock");
const voiceSource = document.getElementById("voiceSource");

const exportBar = document.getElementById("exportBar");
const exportCountLabel = document.getElementById("exportCountLabel");
const clearSelectionBtn = document.getElementById("clearSelectionBtn");
const openExportModalBtn = document.getElementById("openExportModalBtn");

const keywordModal = document.getElementById("keywordModal");
const keywordAddForm = document.getElementById("keywordAddForm");
const keywordInput = document.getElementById("keywordInput");
const keywordChips = document.getElementById("keywordChips");

const exportModal = document.getElementById("exportModal");
const exportModalDesc = document.getElementById("exportModalDesc");
const exportFormatRow = document.getElementById("exportFormatRow");
const exportTextarea = document.getElementById("exportTextarea");
const closeExportModalBtn = document.getElementById("closeExportModalBtn");
const copyExportBtn = document.getElementById("copyExportBtn");

function escapeHtml(text) {
  return String(text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function showCaptureError(msg) {
  captureErrorBanner.textContent = msg;
  captureErrorBanner.classList.remove("hidden");
}

function clearCaptureError() {
  captureErrorBanner.textContent = "";
  captureErrorBanner.classList.add("hidden");
}

function formatTime(sec) {
  const m = String(Math.floor(sec / 60)).padStart(2, "0");
  const s = String(sec % 60).padStart(2, "0");
  return `${m}:${s}`;
}

function isAddedToday(item) {
  return item.createdDateKey === getTodayKey();
}

function hasScheduleInfo(item) {
  const hasDate = item.dateText && item.dateText !== "00/00/0000";
  const hasTime = item.timeText && item.timeText !== "00:00";
  const hasPlace = item.placeText && item.placeText !== "TBD";
  return Boolean(hasDate || hasTime || hasPlace);
}

function formatGoogleCalDate(dateObj) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, "0");
  const d = String(dateObj.getDate()).padStart(2, "0");
  const hh = String(dateObj.getHours()).padStart(2, "0");
  const mm = String(dateObj.getMinutes()).padStart(2, "0");
  return `${y}${m}${d}T${hh}${mm}00`;
}

function parseEventDateTime(item) {
  const start = new Date();
  start.setDate(start.getDate() + 1);
  start.setHours(14, 0, 0, 0);

  if (item.dateText) {
    const parts = item.dateText.split("/").map((n) => parseInt(n, 10));
    if (parts.length === 3 && !parts.some(Number.isNaN)) {
      const [mm, dd, yyyy] = parts;
      start.setFullYear(yyyy, mm - 1, dd);
    }
  }

  if (item.timeText) {
    const tParts = item.timeText.split(":").map((n) => parseInt(n, 10));
    if (tParts.length >= 2 && !tParts.some(Number.isNaN)) {
      start.setHours(tParts[0], tParts[1], 0, 0);
    }
  }

  const end = new Date(start.getTime() + 60 * 60000);
  return { start, end };
}

function buildGoogleCalendarUrl(item) {
  const { start, end } = parseEventDateTime(item);
  const datesParam = `${formatGoogleCalDate(start)}/${formatGoogleCalDate(end)}`;
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: item.title,
    dates: datesParam,
    details: item.desc,
    location: item.placeText || ""
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

function syncExportBar() {
  const count = selectedNoteIds.size;
  if (count === 0) {
    exportBar.classList.add("hidden");
    return;
  }
  exportBar.classList.remove("hidden");
  exportCountLabel.textContent = `${count} selected`;
}

function hideAllViews() {
  clearTimeout(autoFlipTimer);
  phoneFrame.classList.remove("is-recording");
  captureStage.classList.add("hidden");
  analyzingState.classList.add("hidden");
  completeState.classList.add("hidden");
  mainHeader.classList.add("hidden");
  tabsBar.classList.add("hidden");
  cardList.classList.add("hidden");
  bottomDock.classList.add("hidden");
}

function showEmptyView(clearHistory = false) {
  clearInterval(timerInterval);
  if (clearHistory) {
    savedNotes = [];
    selectedNoteIds.clear();
    hasUsedApp = false;
    persistState();
  }
  isRecording = false;
  pendingSample = null;
  clearCaptureError();
  syncExportBar();

  hideAllViews();
  captureStage.classList.remove("hidden");
  onboardingCopy.classList.remove("hidden");
  recordingMeta.classList.add("hidden");
  waveform.classList.add("hidden");
  recOutsideLabel.classList.add("hidden");
  cancelWrap.classList.add("hidden");

  mainRecBtn.classList.remove("recording");
  mainRecText.textContent = "REC";
}

async function startMicrophoneRecording() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    throw new Error("Microphone API is not supported in this browser or context.");
  }

  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  audioChunks = [];

  const candidates = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"];
  recordedMimeType = candidates.find((type) => MediaRecorder.isTypeSupported(type)) || "";

  mediaRecorder = recordedMimeType
    ? new MediaRecorder(stream, { mimeType: recordedMimeType })
    : new MediaRecorder(stream);

  mediaRecorder.ondataavailable = (event) => {
    if (event.data && event.data.size > 0) {
      audioChunks.push(event.data);
    }
  };

  mediaRecorder.start();
}

function stopMicrophoneRecording() {
  return new Promise((resolve, reject) => {
    if (!mediaRecorder) {
      reject(new Error("No active MediaRecorder session."));
      return;
    }

    mediaRecorder.onstop = () => {
      const mime = mediaRecorder.mimeType || recordedMimeType || "audio/webm";
      const blob = new Blob(audioChunks, { type: mime });
      mediaRecorder.stream.getTracks().forEach((track) => track.stop());
      mediaRecorder = null;
      resolve({
        blob,
        cleanMimeType: mime.split(";")[0] || "audio/webm"
      });
    };

    mediaRecorder.stop();
  });
}

function abortMicrophoneRecording() {
  if (mediaRecorder) {
    try {
      mediaRecorder.stream.getTracks().forEach((track) => track.stop());
      if (mediaRecorder.state !== "inactive") {
        mediaRecorder.stop();
      }
    } catch (e) {
      // Ignore stop errors on cancel
    }
    mediaRecorder = null;
  }
  audioChunks = [];
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = String(reader.result || "");
      const base64 = result.split(",")[1];
      if (!base64) {
        reject(new Error("Failed to encode recorded audio."));
        return;
      }
      resolve(base64);
    };
    reader.onerror = () => reject(new Error("Failed to read recorded audio blob."));
    reader.readAsDataURL(blob);
  });
}

async function analyzeViaProxy(blob, mimeType) {
  const audioBase64 = await blobToBase64(blob);
  const nowIso = new Date().toISOString();
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

  const res = await fetch(ANALYZE_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      audioBase64,
      mimeType,
      nowIso,
      tz,
      categories
    })
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Proxy error (${res.status})`);
  }

  const category = String(data.category || categories[0] || "Idea").trim();
  return {
    category,
    title: data.title || "Voice Memo",
    desc: data.desc || "",
    dateText: data.dateText || "",
    timeText: data.timeText || "",
    placeText: data.placeText || ""
  };
}

async function enterRecordingMode() {
  clearCaptureError();
  try {
    await startMicrophoneRecording();
  } catch (err) {
    showCaptureError(err.message || "Could not access microphone.");
    return;
  }

  isRecording = true;
  seconds = 1;
  recTimer.textContent = formatTime(seconds);

  hideAllViews();
  phoneFrame.classList.add("is-recording");
  captureStage.classList.remove("hidden");
  onboardingCopy.classList.add("hidden");
  recordingMeta.classList.remove("hidden");
  waveform.classList.remove("hidden");
  recOutsideLabel.classList.remove("hidden");
  cancelWrap.classList.remove("hidden");

  mainRecBtn.classList.add("recording");
  mainRecText.textContent = "";

  clearInterval(timerInterval);
  timerInterval = setInterval(() => {
    seconds += 1;
    recTimer.textContent = formatTime(seconds);
  }, 1000);
}

function populateCategorySelect(selectEl, selectedCategory) {
  const options = categories.includes(selectedCategory)
    ? categories
    : [selectedCategory, ...categories];
  selectEl.innerHTML = options
    .map((cat) => `<option value="${escapeHtml(cat)}"${cat === selectedCategory ? " selected" : ""}>${escapeHtml(cat)}</option>`)
    .join("");
}

function renderSingleBackCard(sample) {
  applyBadgeStyle(backBadge, sample.category);
  backTitle.textContent = sample.title;
  backDesc.textContent = sample.desc;
  populateCategorySelect(backCategorySelect, sample.category);

  if (hasScheduleInfo(sample)) {
    backActionHint.textContent = "✨ Schedule Detected";
    backCalendarMeta.classList.remove("hidden");
    backCalDate.textContent = `Date - ${sample.dateText || "00/00/0000"}`;
    backCalTime.textContent = `Time - ${sample.timeText || "00:00"}`;
    backCalPlace.textContent = `Location - ${sample.placeText || "TBD"}`;
    backPrimaryBtn.textContent = "Save & Add Event";
    backPrimaryBtn.classList.add("has-schedule");
  } else {
    backActionHint.textContent = "✨ Tagged";
    backCalendarMeta.classList.add("hidden");
    backPrimaryBtn.textContent = "Save Note";
    backPrimaryBtn.classList.remove("has-schedule");
  }
}

function resetFlipCardState(sample) {
  flipCardInner.classList.remove("is-flipped", "tada-pop");
  flipBackFace.classList.add("hidden-face");
  flipPill.textContent = "AI Analysis Complete";
  flipHeaderTitle.textContent = "Analysis Card";
  renderSingleBackCard(sample);
}

function flipToSavedContent() {
  clearTimeout(autoFlipTimer);
  flipCardInner.classList.add("is-flipped");
  flipBackFace.classList.remove("hidden-face");
  flipPill.textContent = pendingSample ? pendingSample.category : "Tagged";
  flipHeaderTitle.textContent = "Review Extracted Note";

  setTimeout(() => {
    flipCardInner.classList.remove("tada-pop");
    void flipCardInner.offsetWidth;
    flipCardInner.classList.add("tada-pop");
  }, 360);
}

async function completeRecordingToAnalyze() {
  clearInterval(timerInterval);
  isRecording = false;
  pendingDuration = formatTime(seconds);

  let recorded;
  try {
    recorded = await stopMicrophoneRecording();
  } catch (err) {
    if (hasUsedApp || savedNotes.length > 0) {
      showResultView();
    } else {
      showEmptyView(false);
    }
    showCaptureError(err.message || "Recording failed.");
    return;
  }

  hideAllViews();
  analyzingState.classList.remove("hidden");

  try {
    const extracted = await analyzeViaProxy(recorded.blob, recorded.cleanMimeType);
    pendingSample = extracted;

    document.getElementById("completeDuration").innerHTML =
      `Duration ${pendingDuration}<br />Tagged as ${escapeHtml(pendingSample.category)}`;

    hideAllViews();
    resetFlipCardState(pendingSample);
    completeState.classList.remove("hidden");

    autoFlipTimer = setTimeout(() => {
      flipToSavedContent();
    }, 400);
  } catch (err) {
    if (hasUsedApp || savedNotes.length > 0) {
      showResultView();
    } else {
      showEmptyView(false);
    }
    showCaptureError(err.message || "Failed to analyze voice memo.");
  }
}

function cancelRecording() {
  clearInterval(timerInterval);
  isRecording = false;
  abortMicrophoneRecording();
  if (hasUsedApp || savedNotes.length > 0) {
    showResultView();
  } else {
    showEmptyView(false);
  }
}

function renderTabs() {
  const tabValues = ["all", ...categories];
  tabsBar.innerHTML = tabValues
    .map((val) => {
      const count = val === "all"
        ? savedNotes.length
        : savedNotes.filter((n) => n.category === val).length;
      const label = val === "all" ? `All (${count})` : `${escapeHtml(val)} (${count})`;
      const activeClass = activeFilter === val ? "active" : "";
      return `<button type="button" class="tab-btn ${activeClass}" data-filter="${escapeHtml(val)}">${label}</button>`;
    })
    .join("");

  tabsBar.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      activeFilter = btn.dataset.filter;
      renderTabs();
      renderSavedList(activeFilter);
    });
  });
}

function deleteNoteById(noteId) {
  savedNotes = savedNotes.filter((n) => n.id !== noteId);
  selectedNoteIds.delete(noteId);
  persistState();
  syncExportBar();
  voiceSource.textContent = `Saved Notes (${savedNotes.length}) · ${pendingDuration}`;
  renderTabs();
  renderSavedList(activeFilter);
}

function updateNoteCategory(noteId, nextCategory) {
  savedNotes = savedNotes.map((n) => (n.id === noteId ? { ...n, category: nextCategory } : n));
  persistState();
  renderTabs();
  renderSavedList(activeFilter);
}

function attachSwipeAndTapDelete(wrapperEl, cardEl, noteId) {
  let startX = 0;
  let currentX = 0;
  let isPointerDown = false;
  let moved = false;

  const onPointerDown = (e) => {
    if (e.target.closest("input, select, a, button")) return;
    if (e.button !== undefined && e.button !== 0) return;
    isPointerDown = true;
    moved = false;
    startX = e.clientX;
    currentX = 0;
    wrapperEl.classList.add("is-dragging");
    cardEl.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e) => {
    if (!isPointerDown) return;
    const deltaX = e.clientX - startX;
    if (Math.abs(deltaX) > 6) moved = true;
    const baseOffset = wrapperEl.classList.contains("revealed") ? -84 : 0;
    currentX = Math.max(-120, Math.min(0, baseOffset + deltaX));
    cardEl.style.transform = `translateX(${currentX}px)`;
  };

  const onPointerUp = (e) => {
    if (!isPointerDown) return;
    isPointerDown = false;
    wrapperEl.classList.remove("is-dragging");
    if (cardEl.hasPointerCapture(e.pointerId)) {
      cardEl.releasePointerCapture(e.pointerId);
    }

    if (!moved) {
      if (wrapperEl.classList.contains("revealed")) {
        cardEl.style.transform = "translateX(-100%)";
        setTimeout(() => deleteNoteById(noteId), 160);
      } else {
        document.querySelectorAll(".swipe-item.revealed").forEach((other) => {
          if (other !== wrapperEl) {
            other.classList.remove("revealed");
            const otherCard = other.querySelector(".card");
            if (otherCard) otherCard.style.transform = "";
          }
        });
        wrapperEl.classList.add("revealed");
        cardEl.style.transform = "translateX(-84px)";
      }
      return;
    }

    if (currentX <= -95) {
      cardEl.style.transform = "translateX(-100%)";
      setTimeout(() => deleteNoteById(noteId), 160);
    } else if (currentX <= -36) {
      wrapperEl.classList.add("revealed");
      cardEl.style.transform = "translateX(-84px)";
    } else {
      wrapperEl.classList.remove("revealed");
      cardEl.style.transform = "translateX(0px)";
    }
  };

  cardEl.addEventListener("pointerdown", onPointerDown);
  cardEl.addEventListener("pointermove", onPointerMove);
  cardEl.addEventListener("pointerup", onPointerUp);
  cardEl.addEventListener("pointercancel", onPointerUp);
}

function renderSavedList(filter = activeFilter) {
  activeFilter = filter;
  cardList.innerHTML = "";
  const filtered = savedNotes.filter((item) => activeFilter === "all" || item.category === activeFilter);

  if (filtered.length === 0) {
    const emptyBox = document.createElement("div");
    emptyBox.className = "empty-list-box";
    emptyBox.innerHTML = "No notes to show.<br />Tap REC below to record a new memo.";
    cardList.appendChild(emptyBox);
    return;
  }

  filtered.forEach((item) => {
    const statusBadgeHtml = isAddedToday(item)
      ? `<span class="new-badge">New</span>`
      : `<span class="saved-label">Saved</span>`;

    const palette = getCategoryPalette(item.category);
    const isChecked = selectedNoteIds.has(item.id);
    const scheduleHtml = hasScheduleInfo(item)
      ? `
        <div class="calendar-details">
          <div>Date - ${escapeHtml(item.dateText || "00/00/0000")}</div>
          <div>Time - ${escapeHtml(item.timeText || "00:00")}</div>
          <div>Location - ${escapeHtml(item.placeText || "TBD")}</div>
        </div>
      `
      : "";

    const gcalBtnHtml = hasScheduleInfo(item)
      ? `<a class="gcal-link-btn" href="${escapeHtml(buildGoogleCalendarUrl(item))}" target="_blank" rel="noopener noreferrer">+ GCal</a>`
      : "";

    const selectOptions = (categories.includes(item.category) ? categories : [item.category, ...categories])
      .map((cat) => `<option value="${escapeHtml(cat)}"${cat === item.category ? " selected" : ""}>${escapeHtml(cat)}</option>`)
      .join("");

    const swipeItem = document.createElement("div");
    swipeItem.className = "swipe-item";

    const deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.className = "swipe-delete-bg";
    deleteBtn.textContent = "Delete";
    deleteBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      deleteNoteById(item.id);
    });

    const cardEl = document.createElement("div");
    cardEl.className = "card";
    cardEl.innerHTML = `
      <div class="card-top">
        <div class="card-select-wrap">
          <input type="checkbox" class="card-checkbox" aria-label="Select ${escapeHtml(item.title)}"${isChecked ? " checked" : ""} />
          <span class="badge" style="background:${palette.bg};color:${palette.color};">${escapeHtml(item.category)}</span>
        </div>
        ${statusBadgeHtml}
      </div>
      <h2 class="card-title">${escapeHtml(item.title)}</h2>
      <p class="card-desc">${escapeHtml(item.desc)}</p>
      ${scheduleHtml}
      <div class="card-actions-row">
        <select class="card-cat-select" aria-label="Change keyword">${selectOptions}</select>
        ${gcalBtnHtml}
      </div>
    `;

    const checkboxEl = cardEl.querySelector(".card-checkbox");
    checkboxEl.addEventListener("change", (e) => {
      e.stopPropagation();
      if (checkboxEl.checked) {
        selectedNoteIds.add(item.id);
      } else {
        selectedNoteIds.delete(item.id);
      }
      syncExportBar();
    });

    const selectEl = cardEl.querySelector(".card-cat-select");
    selectEl.addEventListener("change", (e) => {
      e.stopPropagation();
      updateNoteCategory(item.id, e.target.value);
    });

    swipeItem.appendChild(deleteBtn);
    swipeItem.appendChild(cardEl);
    cardList.appendChild(swipeItem);

    attachSwipeAndTapDelete(swipeItem, cardEl, item.id);
  });
}

function showResultView() {
  hideAllViews();
  if (!categories.includes(activeFilter) && activeFilter !== "all") {
    activeFilter = "all";
  }
  voiceSource.textContent = `Saved Notes (${savedNotes.length}) · ${pendingDuration}`;
  syncExportBar();
  renderTabs();
  renderSavedList(activeFilter);

  mainHeader.classList.remove("hidden");
  tabsBar.classList.remove("hidden");
  cardList.classList.remove("hidden");
  bottomDock.classList.remove("hidden");
}

function formatNoteBlock(item, format) {
  const scheduleLine = hasScheduleInfo(item)
    ? ` (${[item.dateText, item.timeText, item.placeText].filter(Boolean).join(" · ")})`
    : "";

  if (format === "markdown") {
    return [
      `## ${item.title} \`${item.category}\``,
      scheduleLine ? `- Schedule:${scheduleLine}` : "",
      item.desc
    ].filter(Boolean).join("\n");
  }

  return `[${item.category}] ${item.title}${scheduleLine}\n${item.desc}`.trim();
}

function buildMergedArticle(format = exportFormat) {
  const chosen = savedNotes.filter((n) => selectedNoteIds.has(n.id));
  if (chosen.length === 0) return "";

  if (format === "grouped") {
    const groups = new Map();
    chosen.forEach((item) => {
      const key = item.category || "Idea";
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(item);
    });

    return Array.from(groups.entries())
      .map(([cat, items]) => {
        const body = items.map((it) => `- ${it.title}: ${it.desc}`).join("\n");
        return `# ${cat}\n${body}`;
      })
      .join("\n\n");
  }

  const sep = format === "markdown" ? "\n\n---\n\n" : "\n\n";
  return chosen.map((item) => formatNoteBlock(item, format)).join(sep);
}

function openExportModal() {
  if (selectedNoteIds.size === 0) return;
  exportFormat = "text";
  exportFormatRow.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.format === exportFormat);
  });
  exportModalDesc.textContent = `${selectedNoteIds.size} selected notes merged into one text.`;
  exportTextarea.value = buildMergedArticle(exportFormat);
  copyExportBtn.textContent = "Copy Text";
  exportModal.classList.remove("hidden");
}

function closeExportModal() {
  exportModal.classList.add("hidden");
}

async function copyMergedText() {
  const text = exportTextarea.value;
  if (!text) return;

  try {
    await navigator.clipboard.writeText(text);
  } catch (e) {
    exportTextarea.focus();
    exportTextarea.select();
    document.execCommand("copy");
  }

  copyExportBtn.textContent = "Copied!";
  setTimeout(() => {
    copyExportBtn.textContent = "Copy Text";
  }, 1400);
}

function renderKeywordModalChips() {
  keywordChips.innerHTML = categories
    .map((cat) => {
      const palette = getCategoryPalette(cat);
      return `
        <span class="keyword-chip" style="background:${palette.bg};color:${palette.color};">
          <span>${escapeHtml(cat)}</span>
          <button type="button" class="keyword-remove-btn" data-cat="${escapeHtml(cat)}" aria-label="Remove ${escapeHtml(cat)}">×</button>
        </span>
      `;
    })
    .join("");

  keywordChips.querySelectorAll(".keyword-remove-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = btn.dataset.cat;
      saveCategories(categories.filter((c) => c !== target));
      renderKeywordModalChips();
      if (!mainHeader.classList.contains("hidden")) {
        renderTabs();
        renderSavedList(activeFilter);
      }
    });
  });
}

function openKeywordModal() {
  renderKeywordModalChips();
  keywordModal.classList.remove("hidden");
  keywordInput.focus();
}

function closeKeywordModal() {
  keywordModal.classList.add("hidden");
  keywordInput.value = "";
}

backCategorySelect.addEventListener("change", () => {
  if (!pendingSample) return;
  pendingSample.category = backCategorySelect.value;
  applyBadgeStyle(backBadge, pendingSample.category);
});

document.getElementById("flipFrontCard").addEventListener("click", flipToSavedContent);

backPrimaryBtn.addEventListener("click", () => {
  if (!pendingSample) return;
  pendingSample.category = backCategorySelect.value || pendingSample.category;

  if (hasScheduleInfo(pendingSample)) {
    const gcalUrl = buildGoogleCalendarUrl(pendingSample);
    window.open(gcalUrl, "_blank", "noopener,noreferrer");
  }

  savedNotes.unshift({
    ...pendingSample,
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    createdDateKey: getTodayKey()
  });
  hasUsedApp = true;
  persistState();
  pendingSample = null;
  showResultView();
});

backCancelBtn.addEventListener("click", () => {
  pendingSample = null;
  hasUsedApp = true;
  persistState();
  showResultView();
});

document.getElementById("goToNotesBtn").addEventListener("click", () => {
  pendingSample = null;
  hasUsedApp = true;
  persistState();
  showResultView();
});

mainRecBtn.addEventListener("click", () => {
  if (!isRecording) {
    enterRecordingMode();
  } else {
    completeRecordingToAnalyze();
  }
});

document.getElementById("dockRecBtn").addEventListener("click", enterRecordingMode);
document.getElementById("cancelRecBtn").addEventListener("click", cancelRecording);
document.getElementById("resetBtn").addEventListener("click", () => showEmptyView(true));

clearSelectionBtn.addEventListener("click", () => {
  selectedNoteIds.clear();
  syncExportBar();
  renderSavedList(activeFilter);
});

openExportModalBtn.addEventListener("click", openExportModal);
closeExportModalBtn.addEventListener("click", closeExportModal);
copyExportBtn.addEventListener("click", copyMergedText);

exportFormatRow.querySelectorAll(".tab-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    exportFormat = btn.dataset.format;
    exportFormatRow.querySelectorAll(".tab-btn").forEach((b) => {
      b.classList.toggle("active", b === btn);
    });
    exportTextarea.value = buildMergedArticle(exportFormat);
  });
});

exportModal.addEventListener("click", (e) => {
  if (e.target === exportModal) closeExportModal();
});

document.getElementById("openKeywordsBtn").addEventListener("click", openKeywordModal);
document.getElementById("closeKeywordModalBtn").addEventListener("click", closeKeywordModal);

keywordModal.addEventListener("click", (e) => {
  if (e.target === keywordModal) closeKeywordModal();
});

keywordAddForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const value = keywordInput.value.trim();
  if (!value) return;
  saveCategories([...categories, value]);
  keywordInput.value = "";
  renderKeywordModalChips();
  if (!mainHeader.classList.contains("hidden")) {
    renderTabs();
    renderSavedList(activeFilter);
  }
});

if (hasUsedApp || savedNotes.length > 0) {
  showResultView();
} else {
  showEmptyView(false);
}
