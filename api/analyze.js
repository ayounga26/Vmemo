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
  bottomDock.class
