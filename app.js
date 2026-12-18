/* ==========================================================================
   SETUP BLOCK — PASSCODE & FREE REAL-TIME FIREBASE SYNC
   ==========================================================================
   1. PASSCODE:
      Only a salted SHA-256 hash is stored here, never the passcode itself.
      To change the passcode, compute SHA-256 of "<SALT>:<new passcode>" (hex) and
      paste it below, e.g. in a browser console:
        crypto.subtle.digest("SHA-256", new TextEncoder().encode("SALT:newpass"))
          .then(b => console.log([...new Uint8Array(b)].map(x => x.toString(16).padStart(2,"0")).join("")))
      The app asks for the passcode on every fresh launch and after being away
      for more than LOCK_AFTER_AWAY_MS.
   ========================================================================== */
const PASSCODE_SALT = "osq-LJUlqNIkpIkeF2h2";
const PASSCODE_HASH = "fc8f5beb930083c4ca954d17a4eeab12ebd6bdff3c6cbdf351963c5fddb6065b";
const LOCK_AFTER_AWAY_MS = 5 * 60 * 1000; // re-lock after 5 minutes in the background
const SESSION_UNLOCKED_KEY = "osq_session_unlocked_v2";
const SESSION_HIDDEN_AT_KEY = "osq_hidden_at_v2";

/* ==========================================================================
   2. FIREBASE FIRESTORE SETUP (100% Free Spark Plan — No Storage Bucket Needed):
      How to enable live sync across iPhone, Android, and Laptop in ~3 minutes:
      Step 1: Go to https://console.firebase.google.com/ and click "Add project".
      Step 2: Open "Build" -> "Firestore Database" -> "Create database".
              Choose a region and start in test mode (or set rules for your app).
      Step 3: Click the Gear icon -> "Project settings" -> "Your apps" -> Web (</>).
      Step 4: Copy the `firebaseConfig` values from Firebase and paste them below.
      Step 5: Save & reload. Photos are automatically compressed to <= 800px JPEG
              Base64 strings in client code, so Firestore alone handles everything!

      NOTE: While `apiKey` and `projectId` are empty, the app automatically runs
      in Local Mode (using browser localStorage) so it works out of the box.
   ========================================================================== */
const firebaseConfig = {
  apiKey: "AIzaSyAf8VDprWJx-99gXXZiZ4ZUHpIPKQlp6tc",
  authDomain: "our-side-quests.firebaseapp.com",
  projectId: "our-side-quests",
  storageBucket: "our-side-quests.firebasestorage.app",
  messagingSenderId: "625390600983",
  appId: "1:625390600983:web:4f43a8ba75843caba76d52",
  measurementId: "G-PVM76H5SMN"
};

const FIRESTORE_COLLECTION = "sideQuests";

/* ==========================================================================
   STORAGE KEYS & APP STATE
   ========================================================================== */
const STORAGE_UNLOCKED_KEY = "osq_unlocked_v1";
const STORAGE_QUESTS_KEY = "osq_quests_v1";
const STORAGE_INIT_KEY = "osq_initialized_v1";

const state = {
  quests: [],
  activeTab: "upcoming", // "upcoming" | "diary" | "highlights"
  filter: "all",         // "all" | "K" | "D" | "retry"
  sort: "date",          // "date" | "rank"
  expandedNotes: new Set(),

  // Sync runtime
  useFirebase: false,
  db: null,
  unsubscribeFirestore: null,

  // Active Composer / Review state
  composerMode: "create", // "create" | "edit"
  composerQuestId: null,
  composerPerson: "K",
  composerSomeday: false,

  reviewMode: "complete", // "complete" | "edit"
  reviewQuestId: null,
  reviewRetry: true,
  reviewRank: 9,
  reviewPhotoData: "",
  completingQuestId: null
};

/* ==========================================================================
   DOM REFERENCES
   ========================================================================== */
const dom = {
  passcodeGate: document.getElementById("passcode-gate"),
  gateCard: document.getElementById("gate-card"),
  passcodeForm: document.getElementById("passcode-form"),
  passcodeInput: document.getElementById("passcode-input"),
  togglePasscodeBtn: document.getElementById("toggle-passcode-visibility"),
  passcodeError: document.getElementById("passcode-error"),

  appShell: document.getElementById("app-shell"),
  questCounter: document.getElementById("quest-counter"),
  syncIndicator: document.getElementById("sync-indicator"),
  syncDot: document.getElementById("sync-dot"),
  syncLabel: document.getElementById("sync-label"),
  feedContainer: document.getElementById("feed-container"),
  fabAdd: document.getElementById("fab-add"),

  tabButtons: () => document.querySelectorAll(".tab-btn"),
  filterButtons: () => document.querySelectorAll(".filter-btn"),
  sortButtons: () => document.querySelectorAll(".sort-btn"),

  // Composer
  composerBackdrop: document.getElementById("composer-backdrop"),
  composerSheet: document.getElementById("composer-sheet"),
  composerTitle: document.getElementById("composer-title"),
  composerClose: document.getElementById("composer-close"),
  composerForm: document.getElementById("composer-form"),
  personToggles: () => document.querySelectorAll(".person-toggle"),
  questTitleInput: document.getElementById("quest-title-input"),
  questDescriptionInput: document.getElementById("quest-description-input"),
  questDateInput: document.getElementById("quest-date-input"),
  somedayToggle: document.getElementById("someday-toggle"),
  questReelInput: document.getElementById("quest-reel-input"),
  composerError: document.getElementById("composer-error"),
  composerSubmit: document.getElementById("composer-submit"),

  // Review
  reviewBackdrop: document.getElementById("review-backdrop"),
  reviewSheet: document.getElementById("review-sheet"),
  reviewKicker: document.getElementById("review-kicker"),
  reviewHeading: document.getElementById("review-heading"),
  reviewQuestDescription: document.getElementById("review-quest-description"),
  reviewClose: document.getElementById("review-close"),
  reviewForm: document.getElementById("review-form"),
  retryToggles: () => document.querySelectorAll(".retry-toggle"),
  rankSelectedLabel: document.getElementById("rank-selected-label"),
  rankPillsGrid: document.getElementById("rank-pills-grid"),
  reviewNotesInput: document.getElementById("review-notes-input"),
  reviewPhotoInput: document.getElementById("review-photo-input"),
  reviewCameraInput: document.getElementById("review-camera-input"),
  photoPreviewBox: document.getElementById("photo-preview-box"),
  photoPreviewImg: document.getElementById("photo-preview-img"),
  removePhotoBtn: document.getElementById("remove-photo-btn"),
  photoUploadText: document.getElementById("photo-upload-text"),
  photoStatus: document.getElementById("photo-status"),
  reviewError: document.getElementById("review-error"),
  reopenQuestBtn: document.getElementById("reopen-quest-btn"),
  reviewSubmit: document.getElementById("review-submit"),

  // Mobile-Only Install Gate
  mobileInstallGate: document.getElementById("mobile-install-gate"),
  androidInstallBox: document.getElementById("android-install-box"),
  btnInstallMobileApp: document.getElementById("btn-install-mobile-app"),
  installStatusText: document.getElementById("install-status-text"),
  manualInstallSteps: document.getElementById("manual-install-steps"),
  manualInstallTitle: document.getElementById("manual-install-title"),
  manualInstallList: document.getElementById("manual-install-list"),
  installProtocolNote: document.getElementById("install-protocol-note"),

  // Lightbox
  lightbox: document.getElementById("lightbox"),
  lightboxTitle: document.getElementById("lightbox-title"),
  lightboxMeta: document.getElementById("lightbox-meta"),
  lightboxImg: document.getElementById("lightbox-img"),
  lightboxNotes: document.getElementById("lightbox-notes"),
  lightboxClose: document.getElementById("lightbox-close"),
  toast: document.getElementById("toast")
};

const MAX_PHOTO_BYTES = 15 * 1024 * 1024;
let toastTimer = null;

function showToast(message) {
  if (!dom.toast || !message) return;
  dom.toast.textContent = message;
  dom.toast.classList.add("show");
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    dom.toast.classList.remove("show");
    toastTimer = null;
  }, 3500);
}

let deferredInstallPrompt = null;

window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
  updateMobileInstallPromptUI();
});

window.addEventListener("appinstalled", () => {
  deferredInstallPrompt = null;
  if (dom.installStatusText) {
    dom.installStatusText.textContent = "App downloaded! Open \"Side Quests\" from your Home Screen.";
  }
  if (dom.btnInstallMobileApp) {
    dom.btnInstallMobileApp.disabled = true;
    dom.btnInstallMobileApp.textContent = "Downloaded — Open from Home Screen";
  }
});

/* ==========================================================================
   INITIALIZATION
   ========================================================================== */
document.addEventListener("DOMContentLoaded", () => {
  registerServiceWorker();
  buildRankPills();
  bindEvents();
  setupMobileKeyboardViewport();
  refreshIcons();

  if (shouldRequireMobileInstallGate()) {
    showMobileInstallGate();
    return;
  }

  startPasscodeOrApp();
});

function startPasscodeOrApp() {
  if (dom.mobileInstallGate) {
    dom.mobileInstallGate.classList.add("hidden");
  }
  try { localStorage.removeItem(STORAGE_UNLOCKED_KEY); } catch {} // retire the old "stay unlocked forever" flag
  if (isSessionUnlocked()) {
    unlockApp();
  } else {
    dom.passcodeGate.classList.remove("hidden");
  }
}

function registerServiceWorker() {
  if ("serviceWorker" in navigator && window.location.protocol.startsWith("http")) {
    navigator.serviceWorker.register("./sw.js").catch((err) => {
      console.warn("Service worker registration skipped:", err);
    });
  }
}

function isMobilePhone() {
  // Phones only: laptops, desktops, touch-screen laptops and tablets never get the install gate.
  const ua = navigator.userAgent || "";
  const isIPhone = /iPhone|iPod/i.test(ua);
  const isAndroidPhone = /Android/i.test(ua) && /Mobile/i.test(ua);
  const uaDataMobile = navigator.userAgentData && navigator.userAgentData.mobile === true;
  return isIPhone || isAndroidPhone || Boolean(uaDataMobile);
}

function isStandaloneApp() {
  return Boolean(
    (typeof window.matchMedia === "function" &&
      (window.matchMedia("(display-mode: standalone)").matches ||
        window.matchMedia("(display-mode: fullscreen)").matches)) ||
    window.navigator.standalone === true
  );
}

function shouldRequireMobileInstallGate() {
  return isMobilePhone() && !isStandaloneApp();
}

function showMobileInstallGate() {
  dom.passcodeGate.classList.add("hidden");
  dom.appShell.classList.add("hidden");
  dom.mobileInstallGate.classList.remove("hidden");

  if (!window.location.protocol.startsWith("http")) {
    dom.installProtocolNote.classList.remove("hidden");
  }

  const ua = navigator.userAgent || "";
  const isIOS = /iPhone|iPod|iPad/i.test(ua);

  if (isIOS) {
    dom.manualInstallTitle.textContent = "Download on iPhone (Safari):";
    dom.manualInstallList.innerHTML = [
      'Open this link in <strong class="text-[#F5F1ED]">Safari</strong> if you are in another app.',
      'Tap the <strong class="text-[#F5F1ED]">Share</strong> button at the bottom bar.',
      'Tap <strong class="text-[#F5F1ED]">Add to Home Screen</strong>, then launch <strong class="text-[#F5F1ED]">Side Quests</strong> from your Home Screen.'
    ].map((step) => `<li>${step}</li>`).join("");
  } else {
    dom.manualInstallTitle.textContent = "Or install via Android browser menu:";
    dom.manualInstallList.innerHTML = [
      'Tap the browser <strong class="text-[#F5F1ED]">⋮ menu</strong> in the top corner.',
      'Tap <strong class="text-[#F5F1ED]">Install app</strong> (or <strong class="text-[#F5F1ED]">Add to Home screen</strong>).',
      'Launch <strong class="text-[#F5F1ED]">Side Quests</strong> from your app drawer.'
    ].map((step) => `<li>${step}</li>`).join("");
  }

  updateMobileInstallPromptUI();
  refreshIcons();
}

function updateMobileInstallPromptUI() {
  if (!dom.androidInstallBox) return;
  if (deferredInstallPrompt) {
    dom.androidInstallBox.classList.remove("hidden");
  } else {
    dom.androidInstallBox.classList.add("hidden");
  }
}

async function handleMobileInstallClick() {
  if (!deferredInstallPrompt) return;
  deferredInstallPrompt.prompt();
  const choice = await deferredInstallPrompt.userChoice;
  if (choice && choice.outcome === "accepted") {
    dom.installStatusText.textContent = "Installing Side Quests app...";
    deferredInstallPrompt = null;
  } else {
    dom.installStatusText.textContent = "Tap Download Mobile App anytime to install.";
  }
}

function refreshIcons() {
  if (window.lucide && typeof window.lucide.createIcons === "function") {
    window.lucide.createIcons();
  }
}

/* ==========================================================================
   1. PASSCODE GATE LOGIC
   ========================================================================== */
async function sha256Hex(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

function isSessionUnlocked() {
  try { return sessionStorage.getItem(SESSION_UNLOCKED_KEY) === "true"; } catch { return false; }
}

async function handlePasscodeSubmit(e) {
  e.preventDefault();
  const entered = dom.passcodeInput.value;

  let ok = false;
  try {
    ok = (await sha256Hex(`${PASSCODE_SALT}:${entered}`)) === PASSCODE_HASH;
  } catch (err) {
    console.error("Passcode check unavailable (needs https):", err);
    dom.passcodeError.textContent = "Cannot verify passcode here. Open the https:// site.";
    return;
  }

  if (ok) {
    dom.passcodeError.textContent = "";
    dom.passcodeInput.value = "";
    try { sessionStorage.setItem(SESSION_UNLOCKED_KEY, "true"); } catch {}
    unlockApp();
    showToast("Welcome back, K + D");
    return;
  }

  dom.passcodeError.textContent = "Wrong passcode — double-check capitals & symbols.";
  dom.gateCard.classList.remove("shake-error");
  // Force reflow so rapid retries re-trigger the horizontal shake
  void dom.gateCard.offsetWidth;
  dom.gateCard.classList.add("shake-error");
  dom.passcodeInput.select();
}

function lockApp() {
  try { sessionStorage.removeItem(SESSION_UNLOCKED_KEY); } catch {}
  dom.appShell.classList.add("hidden");
  dom.passcodeGate.classList.remove("hidden");
  dom.passcodeInput.value = "";
  dom.passcodeError.textContent = "";
}

// Lock again if the app was in the background for too long.
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") {
    try { sessionStorage.setItem(SESSION_HIDDEN_AT_KEY, String(Date.now())); } catch {}
    return;
  }
  let hiddenAt = 0;
  try { hiddenAt = Number(sessionStorage.getItem(SESSION_HIDDEN_AT_KEY)) || 0; } catch {}
  if (hiddenAt && Date.now() - hiddenAt > LOCK_AFTER_AWAY_MS && isSessionUnlocked()) {
    lockApp();
  }
});

function togglePasscodeVisibility() {
  const isPassword = dom.passcodeInput.type === "password";
  dom.passcodeInput.type = isPassword ? "text" : "password";
  dom.togglePasscodeBtn.setAttribute("aria-label", isPassword ? "Hide passcode" : "Show passcode");
  dom.togglePasscodeBtn.innerHTML = `<i data-lucide="${isPassword ? "eye-off" : "eye"}" class="w-4 h-4"></i>`;
  refreshIcons();
}

function unlockApp() {
  dom.passcodeGate.classList.add("hidden");
  dom.appShell.classList.remove("hidden");
  if (!state.dataStoreStarted) {
    state.dataStoreStarted = true;
    initDataStore();
  }
  renderAll();
}

/* ==========================================================================
   2. DATA LAYER (FIREBASE FIRESTORE REAL-TIME + LOCALSTORAGE FALLBACK)
   ========================================================================== */
function isFirebaseConfigured() {
  return Boolean(
    window.firebase &&
    typeof firebaseConfig.apiKey === "string" &&
    firebaseConfig.apiKey.trim().length > 0 &&
    typeof firebaseConfig.projectId === "string" &&
    firebaseConfig.projectId.trim().length > 0
  );
}

function setSyncBadge(mode, text) {
  dom.syncLabel.textContent = text;
  if (mode === "live") {
    dom.syncDot.className = "h-1.5 w-1.5 rounded-full bg-[#2CE69B]";
    dom.syncIndicator.title = "Real-time Firebase Firestore sync active";
  } else if (mode === "error") {
    dom.syncDot.className = "h-1.5 w-1.5 rounded-full bg-[#E63946]";
    dom.syncIndicator.title = "Firestore connection error — check config & rules";
  } else {
    dom.syncDot.className = "h-1.5 w-1.5 rounded-full bg-[#9E958E]";
    dom.syncIndicator.title = "Local browser storage mode (paste Firebase keys in app.js for live sync)";
  }
}

function describeFirestoreError(err) {
  const code = (err && err.code) || "";
  if (code === "permission-denied") {
    return "Firestore rules are blocking access. In Firebase Console > Firestore > Rules, publish the rules from firestore.rules (test-mode rules expire after 30 days).";
  }
  if (code === "failed-precondition" || code === "not-found") {
    return "Firestore database not created yet. Firebase Console > Build > Firestore Database > Create database.";
  }
  if (code === "unavailable" || code === "deadline-exceeded") {
    return "Cannot reach Firestore (offline or blocked network).";
  }
  if (code === "resource-exhausted") {
    return "Firestore free-tier quota reached for today.";
  }
  return "Firestore error: " + (code || (err && err.message) || "unknown");
}

function initDataStore() {
  if (isFirebaseConfigured()) {
    try {
      if (!firebase.apps.length) {
        firebase.initializeApp(firebaseConfig);
      }
      state.db = firebase.firestore();
      // Phones on some networks/PWAs break WebChannel streaming; auto-fallback to long polling.
      try {
        state.db.settings({ experimentalAutoDetectLongPolling: true, merge: true });
      } catch (e) {
        console.warn("Firestore settings skipped:", e);
      }
      state.useFirebase = true;
      setSyncBadge("local", "Connecting...");

      state.unsubscribeFirestore = state.db
        .collection(FIRESTORE_COLLECTION)
        .onSnapshot(
          { includeMetadataChanges: true },
          (snapshot) => {
            const loaded = [];
            snapshot.forEach((doc) => {
              loaded.push({ id: doc.id, ...doc.data() });
            });
            state.quests = loaded;
            if (!snapshot.metadata.fromCache) {
              setSyncBadge("live", "Live Sync");
              if (!state.syncAnnounced) {
                state.syncAnnounced = true;
                showToast("Live sync connected");
              }
            }
            renderAll();
          },
          (err) => {
            console.error("Firestore onSnapshot error:", err);
            const msg = describeFirestoreError(err);
            setSyncBadge("error", "Sync Error");
            dom.syncIndicator.title = msg;
            showToast(msg);
          }
        );
      return;
    } catch (err) {
      console.error("Firebase init failed, falling back to localStorage:", err);
    }
  }

  // Fallback: localStorage mode (immediate out-of-the-box experience)
  state.useFirebase = false;
  setSyncBadge("local", "Local");
  loadLocalQuests();

  window.addEventListener("storage", (ev) => {
    if (ev.key === STORAGE_QUESTS_KEY) {
      loadLocalQuests();
      renderAll();
    }
  });
}

function loadLocalQuests() {
  if (!localStorage.getItem(STORAGE_INIT_KEY)) {
    const seeded = createStarterQuests();
    localStorage.setItem(STORAGE_QUESTS_KEY, JSON.stringify(seeded));
    localStorage.setItem(STORAGE_INIT_KEY, "true");
    state.quests = seeded;
    return;
  }

  try {
    const raw = localStorage.getItem(STORAGE_QUESTS_KEY);
    state.quests = raw ? JSON.parse(raw) : [];
  } catch {
    state.quests = [];
  }
}

function persistLocalQuests() {
  localStorage.setItem(STORAGE_QUESTS_KEY, JSON.stringify(state.quests));
}

async function saveQuest(quest) {
  const payload = { ...quest, updatedAt: Date.now() };

  if (state.useFirebase && state.db) {
    // Firestore applies the write locally at once and confirms with the server later.
    // Don't make the person wait on the network: close the form now, report the result when it arrives.
    state.db
      .collection(FIRESTORE_COLLECTION)
      .doc(payload.id)
      .set(payload)
      .then(() => {
        showToast("Saved & synced");
      })
      .catch((err) => {
        console.error("Firestore write failed:", err);
        const msg = describeFirestoreError(err);
        setSyncBadge("error", "Sync Error");
        dom.syncIndicator.title = msg;
        showToast("Not saved to cloud: " + msg);
      });
    return;
  }

  const idx = state.quests.findIndex((q) => q.id === payload.id);
  if (idx >= 0) {
    state.quests[idx] = payload;
  } else {
    state.quests.push(payload);
  }
  persistLocalQuests();
  renderAll();
}

/* ==========================================================================
   3. ZERO-COST CLIENT-SIDE PHOTO COMPRESSION (CANVAS + EXIF ORIENTATION)
   ========================================================================== */
async function compressImageFile(file) {
  const orientation = await readJpegExifOrientation(file);
  const browserHandlesExif = typeof CSS !== "undefined" &&
    typeof CSS.supports === "function" &&
    CSS.supports("image-orientation", "from-image");

  const img = await loadImageFromFile(file);
  const naturalW = img.naturalWidth || img.width;
  const naturalH = img.naturalHeight || img.height;

  // Only manually transform when browser does NOT auto-apply EXIF orientation
  const needsManualExif = !browserHandlesExif && orientation > 1;
  const swapDims = needsManualExif && orientation >= 5 && orientation <= 8;
  const orientedW = swapDims ? naturalH : naturalW;
  const orientedH = swapDims ? naturalW : naturalH;

  const MAX_WIDTH = 800;
  const MAX_HEIGHT = 1200;
  const scale = Math.min(1, MAX_WIDTH / orientedW, MAX_HEIGHT / orientedH);

  const targetW = Math.max(1, Math.round(orientedW * scale));
  const targetH = Math.max(1, Math.round(orientedH * scale));

  const canvas = document.createElement("canvas");
  canvas.width = targetW;
  canvas.height = targetH;

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Canvas 2D context unavailable");
  }

  ctx.fillStyle = "#141211";
  ctx.fillRect(0, 0, targetW, targetH);

  if (needsManualExif) {
    applyExifOrientationTransform(ctx, orientation, targetW, targetH);
    const drawW = swapDims ? targetH : targetW;
    const drawH = swapDims ? targetW : targetH;
    ctx.drawImage(img, 0, 0, drawW, drawH);
  } else {
    ctx.drawImage(img, 0, 0, targetW, targetH);
  }

  // Firestore documents are capped at 1 MiB, so keep the photo well under ~700 KB.
  let dataUrl = canvas.toDataURL("image/jpeg", 0.75);
  for (const q of [0.62, 0.5, 0.4]) {
    if (dataUrl.length <= 700000) break;
    dataUrl = canvas.toDataURL("image/jpeg", q);
  }

  const approxKb = Math.round((dataUrl.length * 0.75) / 1024);
  return { dataUrl, width: targetW, height: targetH, approxKb };
}

function loadImageFromFile(file) {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("Could not decode selected image."));
    };
    img.src = objectUrl;
  });
}

function applyExifOrientationTransform(ctx, orientation, width, height) {
  switch (orientation) {
    case 2:
      ctx.transform(-1, 0, 0, 1, width, 0);
      break;
    case 3:
      ctx.transform(-1, 0, 0, -1, width, height);
      break;
    case 4:
      ctx.transform(1, 0, 0, -1, 0, height);
      break;
    case 5:
      ctx.transform(0, 1, 1, 0, 0, 0);
      break;
    case 6:
      ctx.transform(0, 1, -1, 0, width, 0);
      break;
    case 7:
      ctx.transform(0, -1, -1, 0, width, height);
      break;
    case 8:
      ctx.transform(0, -1, 1, 0, 0, height);
      break;
    default:
      break;
  }
}

async function readJpegExifOrientation(file) {
  try {
    const slice = file.slice(0, 131072); // EXIF header sits within first 128KB
    const buffer = await slice.arrayBuffer();
    const view = new DataView(buffer);
    if (view.byteLength < 4 || view.getUint16(0, false) !== 0xffd8) {
      return 1;
    }

    let offset = 2;
    const length = view.byteLength;
    while (offset + 4 <= length) {
      const marker = view.getUint16(offset, false);
      offset += 2;
      if (marker === 0xffe1) {
        // APP1
        if (offset + 8 > length) return 1;
        if (view.getUint32(offset + 2, false) !== 0x45786966) return 1; // "Exif"
        const tiffStart = offset + 8;
        const littleEndian = view.getUint16(tiffStart, false) === 0x4949;
        const ifdOffset = view.getUint32(tiffStart + 4, littleEndian);
        const dirStart = tiffStart + ifdOffset;
        if (dirStart + 2 > length) return 1;
        const entries = view.getUint16(dirStart, littleEndian);
        for (let i = 0; i < entries; i++) {
          const entryOffset = dirStart + 2 + i * 12;
          if (entryOffset + 12 > length) break;
          if (view.getUint16(entryOffset, littleEndian) === 0x0112) {
            return view.getUint16(entryOffset + 8, littleEndian);
          }
        }
        return 1;
      } else if ((marker & 0xff00) !== 0xff00) {
        break;
      } else {
        if (offset + 2 > length) break;
        offset += view.getUint16(offset, false);
      }
    }
  } catch {
    return 1;
  }
  return 1;
}

/* ==========================================================================
   4. FILTERING, SORTING & RENDERING
   ========================================================================== */
function renderAll() {
  renderCounter();
  renderNavigationControls();
  renderFeed();
  refreshIcons();
}

function renderCounter() {
  const upcomingCount = state.quests.filter((q) => q.status === "upcoming").length;
  const doneCount = state.quests.filter((q) => q.status === "completed").length;
  dom.questCounter.textContent = `${upcomingCount} Upcoming · ${doneCount} Done`;
}

function renderNavigationControls() {
  // Tabs: solid active fill, high-contrast text
  dom.tabButtons().forEach((btn) => {
    const active = btn.dataset.tab === state.activeTab;
    btn.className = active
      ? "tab-btn touch-target rounded-lg px-2 py-2 text-xs sm:text-sm font-bold whitespace-nowrap transition-colors bg-[#F5F1ED] text-[#141211]"
      : "tab-btn touch-target rounded-lg px-2 py-2 text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors bg-transparent text-[#9E958E] hover:text-[#F5F1ED]";
  });

  // Filters: solid fills (K=Crimson, D=Electric Mint, All/Retry=Cream)
  dom.filterButtons().forEach((btn) => {
    const f = btn.dataset.filter;
    const active = f === state.filter;
    const base = "filter-btn touch-target-compact rounded-full px-3.5 text-xs whitespace-nowrap transition-colors";

    if (active && f === "K") {
      btn.className = `${base} font-bold bg-[#E63946] text-[#F5F1ED]`;
    } else if (active && f === "D") {
      btn.className = `${base} font-bold bg-[#2CE69B] text-[#141211]`;
    } else if (active) {
      btn.className = `${base} font-bold bg-[#F5F1ED] text-[#141211]`;
    } else {
      btn.className = `${base} font-semibold bg-[#1D1A18] text-[#9E958E] border border-[#2E2926] hover:text-[#F5F1ED]`;
    }
  });

  // Sort pills: solid fill when active
  dom.sortButtons().forEach((btn) => {
    const active = btn.dataset.sort === state.sort;
    btn.className = active
      ? "sort-btn touch-target-compact rounded-full px-3 text-[11px] font-bold whitespace-nowrap transition-colors bg-[#F5F1ED] text-[#141211]"
      : "sort-btn touch-target-compact rounded-full px-3 text-[11px] font-semibold whitespace-nowrap transition-colors bg-transparent text-[#9E958E] hover:text-[#F5F1ED]";
  });
}

function getFilteredQuestsForTab() {
  let list = [];

  if (state.activeTab === "upcoming") {
    list = state.quests.filter((q) => q.status === "upcoming");
  } else if (state.activeTab === "diary") {
    list = state.quests.filter((q) => q.status === "completed");
  } else {
    // Highlights ★: auto-filter ranked 8–10 OR Worth a Retry, AND has uploaded photo
    list = state.quests.filter(
      (q) =>
        q.status === "completed" &&
        Boolean(q.photoData) &&
        ((Number(q.rank) || 0) >= 8 || q.worthRetry === true)
    );
  }

  // Apply user filter
  if (state.filter === "K" || state.filter === "D") {
    list = list.filter((q) => q.suggestedBy === state.filter);
  } else if (state.filter === "retry") {
    list = list.filter((q) => q.status === "completed" && q.worthRetry === true);
  }

  // Apply sort
  list = [...list];
  if (state.activeTab === "upcoming") {
    list.sort((a, b) => {
      if (a.scheduledAt && b.scheduledAt) {
        return new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime();
      }
      if (a.scheduledAt && !b.scheduledAt) return -1;
      if (!a.scheduledAt && b.scheduledAt) return 1;
      return (b.createdAt || 0) - (a.createdAt || 0);
    });
  } else if (state.sort === "rank") {
    list.sort((a, b) => {
      const rankDiff = (Number(b.rank) || 0) - (Number(a.rank) || 0);
      if (rankDiff !== 0) return rankDiff;
      return getCompletedTimestamp(b) - getCompletedTimestamp(a);
    });
  } else {
    list.sort((a, b) => getCompletedTimestamp(b) - getCompletedTimestamp(a));
  }

  return list;
}

function getCompletedTimestamp(quest) {
  if (quest.completedAt) {
    const ms = new Date(quest.completedAt).getTime();
    if (!Number.isNaN(ms)) return ms;
  }
  return quest.updatedAt || quest.createdAt || 0;
}

function renderFeed() {
  const items = getFilteredQuestsForTab();

  if (items.length === 0) {
    dom.feedContainer.innerHTML = renderEmptyState();
    return;
  }

  if (state.activeTab === "upcoming") {
    dom.feedContainer.innerHTML = items.map(renderUpcomingCard).join("");
  } else if (state.activeTab === "diary") {
    dom.feedContainer.innerHTML = items.map(renderDiaryCard).join("");
  } else {
    dom.feedContainer.innerHTML = `<div class="space-y-5">${items.map(renderPolaroidCard).join("")}</div>`;
  }
}

function renderEmptyState() {
  let heading = "No quests here yet";
  let copy = "Tap + to drop a new side quest for K & D.";

  if (state.activeTab === "upcoming" && state.filter === "retry") {
    heading = "Worth a Retry applies to Memories";
    copy = "Upcoming quests haven't been rated yet. Switch to Memory Diary or tap All.";
  } else if (state.activeTab === "diary") {
    heading = "No memories logged yet";
    copy = state.filter === "all"
      ? "Check off a quest in Upcoming to rate it and log your first memory."
      : "No completed quests match this filter.";
  } else if (state.activeTab === "highlights") {
    heading = "No Polaroid highlights yet";
    copy = "Memories ranked 8–10 or marked Worth a Retry with a photo appear here automatically.";
  } else if (state.filter !== "all") {
    heading = `Nothing for ${state.filter} right now`;
    copy = "Try switching back to All or add a new quest with +.";
  }

  return `
    <div class="rounded-2xl bg-[#1D1A18] border border-[#2E2926] px-6 py-10 text-center">
      <p class="text-sm font-bold text-[#F5F1ED] mb-1.5">${escapeHtml(heading)}</p>
      <p class="text-xs text-[#9E958E] leading-relaxed max-w-[300px] mx-auto">${escapeHtml(copy)}</p>
    </div>
  `;
}

function renderPersonBadge(person) {
  if (person === "D") {
    return `<span class="inline-flex items-center justify-center rounded-full bg-[#2CE69B] px-2 py-0.5 text-[11px] font-extrabold text-[#141211] leading-none">D</span>`;
  }
  return `<span class="inline-flex items-center justify-center rounded-full bg-[#E63946] px-2 py-0.5 text-[11px] font-extrabold text-[#F5F1ED] leading-none">K</span>`;
}

function renderUpcomingCard(quest) {
  const ringColor = quest.suggestedBy === "D" ? "text-[#2CE69B]" : "text-[#E63946]";
  const checkIconColor = quest.suggestedBy === "D" ? "text-[#141211]" : "text-[#F5F1ED]";
  const isCompleting = state.completingQuestId === quest.id;
  const dateLabel = quest.scheduledAt ? formatScheduledDate(quest.scheduledAt) : "Someday";
  const safeReel = sanitizeHttpUrl(quest.reelUrl);
  const desc = (quest.description || "").trim();
  const isExpanded = state.expandedNotes.has(quest.id);

  return `
    <article class="rounded-2xl bg-[#1D1A18] border border-[#2E2926] px-3 py-3 flex items-start gap-2">
      <button
        type="button"
        data-action="complete-quest"
        data-id="${escapeHtml(quest.id)}"
        aria-label="Mark ${escapeHtml(quest.title)} complete"
        class="reminder-ring-btn ${ringColor} ${isCompleting ? "is-completing" : ""} -ml-1"
      >
        <span class="reminder-ring">
          <svg class="w-3.5 h-3.5 ${checkIconColor}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="20 6 9 17 4 12"></polyline>
          </svg>
        </span>
      </button>

      <div class="min-w-0 flex-1 pt-1.5">
        <div class="flex items-center gap-2 flex-wrap">
          <h3 class="text-[15px] font-semibold text-[#F5F1ED] leading-snug break-words">${escapeHtml(quest.title)}</h3>
          ${renderPersonBadge(quest.suggestedBy)}
        </div>

        ${desc ? `
          <button
            type="button"
            data-action="toggle-notes"
            data-id="${escapeHtml(quest.id)}"
            class="mt-1 w-full text-left text-xs text-[#9E958E] leading-relaxed ${isExpanded ? "" : "diary-notes-clamped"}"
          >
            ${escapeHtml(desc)}
          </button>
        ` : ""}

        <div class="mt-1.5 flex items-center flex-wrap gap-2">
          <span class="font-mono text-xs text-[#9E958E]">${escapeHtml(dateLabel)}</span>
          ${safeReel ? `
            <a
              href="${escapeHtml(safeReel)}"
              target="_blank"
              rel="noopener noreferrer"
              class="inline-flex items-center gap-1 rounded-full bg-[#24201E] border border-[#2E2926] px-2.5 py-1 text-[11px] font-semibold text-[#F5F1ED] hover:border-[#9E958E] transition-colors whitespace-nowrap"
            >
              <span>Watch Reel</span>
              <span aria-hidden="true">↗</span>
            </a>
          ` : ""}
        </div>
      </div>

      <button
        type="button"
        data-action="edit-upcoming"
        data-id="${escapeHtml(quest.id)}"
        aria-label="Edit ${escapeHtml(quest.title)}"
        class="touch-target shrink-0 flex items-center justify-center rounded-xl text-[#9E958E] hover:text-[#F5F1ED] transition-colors"
      >
        <i data-lucide="pencil" class="w-4 h-4"></i>
      </button>
    </article>
  `;
}

function renderDiaryCard(quest) {
  const completedLabel = formatShortDate(quest.completedAt || quest.updatedAt);
  const rank = Number(quest.rank) || 0;
  const isExpanded = state.expandedNotes.has(quest.id);
  const desc = (quest.description || "").trim();
  const hasNotes = Boolean(quest.notes && quest.notes.trim().length > 0);
  const safeReel = sanitizeHttpUrl(quest.reelUrl);

  const retryBadge = quest.worthRetry
    ? `<span class="inline-flex items-center rounded-md bg-[#2CE69B] px-2 py-0.5 text-[11px] font-bold text-[#141211] whitespace-nowrap">Worth a Retry</span>`
    : `<span class="inline-flex items-center rounded-md bg-[#24201E] px-2 py-0.5 text-[11px] font-semibold text-[#9E958E] whitespace-nowrap">One &amp; Done</span>`;

  return `
    <article class="rounded-2xl bg-[#1D1A18] border border-[#2E2926] p-3.5 flex items-start gap-3.5">
      ${quest.photoData ? `
        <button
          type="button"
          data-action="open-lightbox"
          data-id="${escapeHtml(quest.id)}"
          aria-label="View full memory photo for ${escapeHtml(quest.title)}"
          class="shrink-0 w-24 h-24 sm:w-28 sm:h-28 rounded-xl overflow-hidden border border-[#2E2926] bg-[#141211]"
        >
          <img src="${quest.photoData}" alt="${escapeHtml(quest.title)}" class="w-full h-full object-cover" loading="lazy" />
        </button>
      ` : ""}

      <div class="min-w-0 flex-1">
        <div class="flex items-start justify-between gap-2">
          <div class="min-w-0">
            <div class="flex items-center gap-2 flex-wrap">
              <h3 class="text-[15px] font-bold text-[#F5F1ED] leading-snug break-words">${escapeHtml(quest.title)}</h3>
              ${renderPersonBadge(quest.suggestedBy)}
            </div>
            <p class="font-mono text-[11px] text-[#9E958E] mt-0.5">${escapeHtml(completedLabel)}</p>
            ${desc ? `<p class="mt-1 text-xs text-[#9E958E] leading-relaxed">${escapeHtml(desc)}</p>` : ""}
          </div>

          <button
            type="button"
            data-action="edit-diary"
            data-id="${escapeHtml(quest.id)}"
            aria-label="Edit memory for ${escapeHtml(quest.title)}"
            class="touch-target shrink-0 -mt-2 -mr-2 flex items-center justify-center rounded-xl text-[#9E958E] hover:text-[#F5F1ED] transition-colors"
          >
            <i data-lucide="sliders-horizontal" class="w-4 h-4"></i>
          </button>
        </div>

        <div class="mt-2 flex items-center flex-wrap gap-1.5">
          <span class="inline-flex items-center rounded-md bg-[#F5F1ED] px-2 py-0.5 font-mono text-xs font-bold text-[#141211] whitespace-nowrap">
            ${rank}/10
          </span>
          ${retryBadge}
          ${safeReel ? `
            <a
              href="${escapeHtml(safeReel)}"
              target="_blank"
              rel="noopener noreferrer"
              class="inline-flex items-center gap-1 rounded-md bg-[#24201E] px-2 py-0.5 text-[11px] font-semibold text-[#9E958E] hover:text-[#F5F1ED] transition-colors whitespace-nowrap"
            >
              Reel ↗
            </a>
          ` : ""}
        </div>

        ${hasNotes ? `
          <button
            type="button"
            data-action="toggle-notes"
            data-id="${escapeHtml(quest.id)}"
            class="mt-2.5 w-full text-left text-xs sm:text-[13px] text-[#F5F1ED]/90 leading-relaxed ${isExpanded ? "" : "diary-notes-clamped"}"
          >
            ${escapeHtml(quest.notes)}
          </button>
        ` : `
          <p class="mt-2.5 text-xs text-[#9E958E]/70 italic">No notes added yet.</p>
        `}
      </div>
    </article>
  `;
}

function renderPolaroidCard(quest) {
  const completedLabel = formatShortDate(quest.completedAt || quest.updatedAt);
  const rank = Number(quest.rank) || 0;
  const noteText = (quest.notes || "").trim();

  return `
    <article class="polaroid-frame">
      <button
        type="button"
        data-action="open-lightbox"
        data-id="${escapeHtml(quest.id)}"
        aria-label="Open Polaroid photo for ${escapeHtml(quest.title)}"
        class="polaroid-photo-well block w-full aspect-[4/3] rounded-[2px]"
      >
        <img src="${quest.photoData}" alt="${escapeHtml(quest.title)}" class="w-full h-full object-cover" loading="lazy" />
      </button>

      <div class="pt-4 px-1">
        <div class="flex items-start justify-between gap-2">
          <div class="min-w-0">
            <div class="flex items-center gap-2 flex-wrap">
              <h3 class="text-base font-extrabold text-[#141211] leading-tight">${escapeHtml(quest.title)}</h3>
              ${renderPersonBadge(quest.suggestedBy)}
            </div>
            <p class="font-mono text-[11px] text-[#635A53] mt-1">${escapeHtml(completedLabel)}</p>
          </div>

          <div class="flex items-center gap-1.5 shrink-0">
            <span class="inline-flex items-center rounded-md bg-[#141211] px-2 py-0.5 font-mono text-xs font-bold text-[#F5F1ED]">
              ${rank}/10
            </span>
          </div>
        </div>

        ${noteText ? `
          <p class="mt-2.5 text-xs sm:text-[13px] text-[#2D2825] leading-relaxed">${escapeHtml(noteText)}</p>
        ` : ""}
      </div>
    </article>
  `;
}

function syncBodyScrollLock() {
  const anyOverlayOpen =
    !dom.composerBackdrop.classList.contains("hidden") ||
    !dom.reviewBackdrop.classList.contains("hidden") ||
    !dom.lightbox.classList.contains("hidden");
  document.body.classList.toggle("sheet-open", anyOverlayOpen);
}

/* ==========================================================================
   5. COMPOSER SHEET (ADD / EDIT UPCOMING QUEST)
   ========================================================================== */
function openComposer(mode, questId = null) {
  state.composerMode = mode;
  state.composerQuestId = questId;
  dom.composerError.textContent = "";

  if (mode === "edit" && questId) {
    const q = state.quests.find((item) => item.id === questId);
    if (!q) return;

    dom.composerTitle.textContent = "Edit Side Quest";
    dom.composerSubmit.textContent = "Save Changes";

    state.composerPerson = q.suggestedBy === "D" ? "D" : "K";
    dom.questTitleInput.value = q.title || "";
    dom.questDescriptionInput.value = q.description || "";
    state.composerSomeday = !q.scheduledAt;
    dom.questDateInput.value = q.scheduledAt || "";
    dom.questReelInput.value = q.reelUrl || "";
  } else {
    dom.composerTitle.textContent = "New Side Quest";
    dom.composerSubmit.textContent = "Add Quest";

    state.composerPerson = "K";
    dom.questTitleInput.value = "";
    dom.questDescriptionInput.value = "";
    state.composerSomeday = false;
    dom.questDateInput.value = "";
    dom.questReelInput.value = "";
  }

  syncComposerControls();
  dom.composerBackdrop.classList.remove("hidden");
  dom.composerBackdrop.setAttribute("aria-hidden", "false");
  syncBodyScrollLock();
  setTimeout(() => dom.questTitleInput.focus(), 60);
}

function closeComposer() {
  dom.composerBackdrop.classList.add("hidden");
  dom.composerBackdrop.setAttribute("aria-hidden", "true");
  syncBodyScrollLock();
}

function syncComposerControls() {
  dom.personToggles().forEach((btn) => {
    const person = btn.dataset.person;
    const active = person === state.composerPerson;
    const base = "person-toggle touch-target rounded-xl px-4 py-2.5 text-sm font-bold whitespace-nowrap transition-colors";
    if (active && person === "K") {
      btn.className = `${base} bg-[#E63946] text-[#F5F1ED]`;
    } else if (active && person === "D") {
      btn.className = `${base} bg-[#2CE69B] text-[#141211]`;
    } else {
      btn.className = `${base} bg-[#141211] text-[#9E958E] border border-[#2E2926] hover:text-[#F5F1ED]`;
    }
  });

  if (state.composerSomeday) {
    dom.somedayToggle.className = "touch-target-compact rounded-full px-3 text-xs font-bold whitespace-nowrap transition-colors bg-[#F5F1ED] text-[#141211]";
    dom.questDateInput.value = "";
    dom.questDateInput.disabled = true;
  } else {
    dom.somedayToggle.className = "touch-target-compact rounded-full px-3 text-xs font-semibold whitespace-nowrap transition-colors bg-[#141211] text-[#9E958E] border border-[#2E2926] hover:text-[#F5F1ED]";
    dom.questDateInput.disabled = false;
  }
}

async function handleComposerSubmit(e) {
  e.preventDefault();
  const title = dom.questTitleInput.value.trim();
  if (!title) {
    dom.composerError.textContent = "Give your side quest a title first.";
    dom.questTitleInput.focus();
    return;
  }

  const rawReel = dom.questReelInput.value.trim();
  if (rawReel && !sanitizeHttpUrl(rawReel)) {
    dom.composerError.textContent = "Reel link should start with https:// or http://";
    dom.questReelInput.focus();
    return;
  }

  const scheduledAt = state.composerSomeday ? null : (dom.questDateInput.value || null);
  const description = dom.questDescriptionInput.value.trim();
  const existing = state.composerMode === "edit"
    ? state.quests.find((q) => q.id === state.composerQuestId)
    : null;

  const quest = {
    id: existing ? existing.id : generateId(),
    title,
    description,
    suggestedBy: state.composerPerson,
    scheduledAt,
    reelUrl: rawReel,
    status: existing ? existing.status : "upcoming",
    completedAt: existing ? existing.completedAt : null,
    worthRetry: existing ? existing.worthRetry : false,
    rank: existing ? existing.rank : null,
    notes: existing ? existing.notes : "",
    photoData: existing ? existing.photoData : "",
    createdAt: existing ? existing.createdAt : Date.now(),
    updatedAt: Date.now()
  };

  dom.composerSubmit.disabled = true;
  try {
    await saveQuest(quest);
    closeComposer();
    if (!state.useFirebase) showToast(existing ? "Quest updated" : "Quest saved");
  } catch (err) {
    console.error("Failed to save quest:", err);
    dom.composerError.textContent = state.useFirebase ? describeFirestoreError(err) : "Could not save quest.";
    showToast("Could not save quest");
  } finally {
    dom.composerSubmit.disabled = false;
  }
}

/* ==========================================================================
   6. POST-COMPLETION REVIEW SHEET (COMPLETE OR EDIT MEMORY)
   ========================================================================== */
function buildRankPills() {
  const buttons = [];
  for (let i = 1; i <= 10; i++) {
    buttons.push(`
      <button
        type="button"
        data-rank="${i}"
        class="rank-pill touch-target rounded-xl font-mono text-sm font-bold transition-colors"
      >
        ${i}
      </button>
    `);
  }
  dom.rankPillsGrid.innerHTML = buttons.join("");
}

function triggerCompleteAnimationThenReview(questId) {
  state.completingQuestId = questId;
  renderFeed();
  refreshIcons();

  setTimeout(() => {
    state.completingQuestId = null;
    openReviewSheet("complete", questId);
  }, 280);
}

function openReviewSheet(mode, questId) {
  const q = state.quests.find((item) => item.id === questId);
  if (!q) return;

  state.reviewMode = mode;
  state.reviewQuestId = questId;
  dom.reviewError.textContent = "";
  dom.photoStatus.textContent = "";
  dom.reviewPhotoInput.value = "";
  dom.reviewCameraInput.value = "";

  dom.reviewHeading.textContent = q.title;
  const desc = (q.description || "").trim();
  if (desc) {
    dom.reviewQuestDescription.textContent = desc;
    dom.reviewQuestDescription.classList.remove("hidden");
  } else {
    dom.reviewQuestDescription.textContent = "";
    dom.reviewQuestDescription.classList.add("hidden");
  }
  if (mode === "edit") {
    dom.reviewKicker.textContent = "Edit Memory";
    dom.reviewSubmit.textContent = "Update Memory";
    dom.reopenQuestBtn.classList.remove("hidden");
    state.reviewRetry = Boolean(q.worthRetry);
    state.reviewRank = Number(q.rank) >= 1 && Number(q.rank) <= 10 ? Number(q.rank) : 8;
    dom.reviewNotesInput.value = q.notes || "";
    state.reviewPhotoData = q.photoData || "";
  } else {
    dom.reviewKicker.textContent = "Quest Completed";
    dom.reviewSubmit.textContent = "Save to Diary";
    dom.reopenQuestBtn.classList.add("hidden");
    state.reviewRetry = true;
    state.reviewRank = 9;
    dom.reviewNotesInput.value = q.notes || "";
    state.reviewPhotoData = q.photoData || "";
  }

  syncReviewControls();
  syncPhotoPreview();
  dom.reviewBackdrop.classList.remove("hidden");
  dom.reviewBackdrop.setAttribute("aria-hidden", "false");
  syncBodyScrollLock();
}

function closeReviewSheet() {
  state.completingQuestId = null;
  dom.reviewBackdrop.classList.add("hidden");
  dom.reviewBackdrop.setAttribute("aria-hidden", "true");
  syncBodyScrollLock();
  renderFeed();
  refreshIcons();
}

function syncReviewControls() {
  dom.retryToggles().forEach((btn) => {
    const val = btn.dataset.retry === "true";
    const active = val === state.reviewRetry;
    const base = "retry-toggle touch-target rounded-xl px-3 py-2.5 text-sm font-bold whitespace-nowrap transition-colors";
    if (active && val === true) {
      btn.className = `${base} bg-[#2CE69B] text-[#141211]`;
    } else if (active && val === false) {
      btn.className = `${base} bg-[#F5F1ED] text-[#141211]`;
    } else {
      btn.className = `${base} bg-[#141211] text-[#9E958E] border border-[#2E2926] hover:text-[#F5F1ED]`;
    }
  });

  dom.rankSelectedLabel.textContent = `${state.reviewRank}/10`;
  dom.rankPillsGrid.querySelectorAll(".rank-pill").forEach((pill) => {
    const n = Number(pill.dataset.rank);
    const active = n === state.reviewRank;
    pill.className = active
      ? "rank-pill touch-target rounded-xl font-mono text-sm font-bold transition-colors bg-[#F5F1ED] text-[#141211]"
      : "rank-pill touch-target rounded-xl font-mono text-sm font-semibold transition-colors bg-[#141211] text-[#9E958E] border border-[#2E2926] hover:text-[#F5F1ED]";
  });
}

function syncPhotoPreview() {
  if (state.reviewPhotoData) {
    dom.photoPreviewImg.src = state.reviewPhotoData;
    dom.photoPreviewBox.classList.remove("hidden");
    dom.photoUploadText.textContent = "Replace Photo";
  } else {
    dom.photoPreviewImg.src = "";
    dom.photoPreviewBox.classList.add("hidden");
    dom.photoUploadText.textContent = "Choose Photo";
  }
}

async function handlePhotoSelected(e) {
  const file = e.target.files && e.target.files[0];
  if (!file) return;

  if (file.size > MAX_PHOTO_BYTES) {
    e.target.value = "";
    dom.photoStatus.textContent = "";
    dom.reviewError.textContent = "Choose a photo under 15 MB.";
    showToast("Choose a photo under 15 MB");
    return;
  }

  dom.reviewError.textContent = "";
  dom.photoStatus.textContent = "Compressing photo...";
  dom.reviewSubmit.disabled = true;

  try {
    const result = await compressImageFile(file);
    state.reviewPhotoData = result.dataUrl;
    syncPhotoPreview();
    dom.photoStatus.textContent = `Ready · ${result.width}×${result.height}px (${result.approxKb} KB)`;
  } catch (err) {
    console.error("Image compression error:", err);
    dom.photoStatus.textContent = "";
    dom.reviewError.textContent = "Could not process that image. Please try another photo.";
    showToast("Could not process that photo");
  } finally {
    dom.reviewSubmit.disabled = false;
  }
}

async function handleReviewSubmit(e) {
  e.preventDefault();
  const existing = state.quests.find((q) => q.id === state.reviewQuestId);
  if (!existing) return;

  const updated = {
    ...existing,
    status: "completed",
    completedAt: existing.completedAt || new Date().toISOString(),
    worthRetry: Boolean(state.reviewRetry),
    rank: state.reviewRank,
    notes: dom.reviewNotesInput.value.trim(),
    photoData: state.reviewPhotoData || "",
    updatedAt: Date.now()
  };

  dom.reviewSubmit.disabled = true;
  try {
    await saveQuest(updated);
    const wasNewlyCompleted = state.reviewMode === "complete";
    closeReviewSheet();
    if (wasNewlyCompleted) {
      state.activeTab = "diary";
      renderAll();
    }
    if (!state.useFirebase) showToast(wasNewlyCompleted ? "Memory added to diary" : "Memory updated");
  } catch (err) {
    console.error("Failed to save review:", err);
    dom.reviewError.textContent = state.useFirebase ? describeFirestoreError(err) : "Could not save memory.";
    showToast("Could not save memory");
  } finally {
    dom.reviewSubmit.disabled = false;
  }
}

async function handleReopenQuest() {
  const existing = state.quests.find((q) => q.id === state.reviewQuestId);
  if (!existing) return;

  dom.reopenQuestBtn.disabled = true;
  try {
    await saveQuest({
      ...existing,
      status: "upcoming",
      completedAt: null,
      updatedAt: Date.now()
    });
    closeReviewSheet();
    state.activeTab = "upcoming";
    renderAll();
    showToast("Moved back to Upcoming");
  } catch (err) {
    console.error("Failed to move quest back:", err);
    dom.reviewError.textContent = state.useFirebase ? describeFirestoreError(err) : "Could not move quest back.";
    showToast("Could not move quest back");
  } finally {
    dom.reopenQuestBtn.disabled = false;
  }
}

/* ==========================================================================
   7. LIGHTBOX
   ========================================================================== */
function openLightbox(questId) {
  const q = state.quests.find((item) => item.id === questId);
  if (!q || !q.photoData) return;

  dom.lightboxTitle.textContent = q.title;
  dom.lightboxMeta.textContent = `${q.suggestedBy} · ${q.rank}/10 · ${formatShortDate(q.completedAt || q.updatedAt)}`;
  dom.lightboxImg.src = q.photoData;

  const notesText = (q.notes || "").trim();
  if (notesText) {
    dom.lightboxNotes.textContent = notesText;
    dom.lightboxNotes.classList.remove("hidden");
  } else {
    dom.lightboxNotes.textContent = "";
    dom.lightboxNotes.classList.add("hidden");
  }

  dom.lightbox.classList.remove("hidden");
  dom.lightbox.classList.add("flex");
  syncBodyScrollLock();
}

function closeLightbox() {
  dom.lightbox.classList.add("hidden");
  dom.lightbox.classList.remove("flex");
  syncBodyScrollLock();
  dom.lightboxImg.src = "";
  dom.lightboxNotes.textContent = "";
  dom.lightboxNotes.classList.add("hidden");
}

/* ==========================================================================
   8. EVENT WIRING & MOBILE KEYBOARD VIEWPORT POLISH
   ========================================================================== */
function bindEvents() {
  if (dom.btnInstallMobileApp) {
    dom.btnInstallMobileApp.addEventListener("click", handleMobileInstallClick);
  }
  if (typeof window.matchMedia === "function") {
    const standaloneMq = window.matchMedia("(display-mode: standalone)");
    if (typeof standaloneMq.addEventListener === "function") {
      standaloneMq.addEventListener("change", (ev) => {
        if (ev.matches) {
          startPasscodeOrApp();
        }
      });
    }
  }

  dom.passcodeForm.addEventListener("submit", handlePasscodeSubmit);
  dom.togglePasscodeBtn.addEventListener("click", togglePasscodeVisibility);

  // Tabs
  dom.tabButtons().forEach((btn) => {
    btn.addEventListener("click", () => {
      state.activeTab = btn.dataset.tab;
      renderAll();
    });
  });

  // Filters
  dom.filterButtons().forEach((btn) => {
    btn.addEventListener("click", () => {
      state.filter = btn.dataset.filter;
      renderAll();
    });
  });

  // Sort
  dom.sortButtons().forEach((btn) => {
    btn.addEventListener("click", () => {
      state.sort = btn.dataset.sort;
      renderAll();
    });
  });

  // Feed event delegation
  dom.feedContainer.addEventListener("click", (e) => {
    const target = e.target.closest("[data-action]");
    if (!target) return;

    const action = target.dataset.action;
    const id = target.dataset.id;

    if (action === "complete-quest") {
      triggerCompleteAnimationThenReview(id);
    } else if (action === "edit-upcoming") {
      openComposer("edit", id);
    } else if (action === "edit-diary") {
      openReviewSheet("edit", id);
    } else if (action === "open-lightbox") {
      openLightbox(id);
    } else if (action === "toggle-notes") {
      if (state.expandedNotes.has(id)) {
        state.expandedNotes.delete(id);
      } else {
        state.expandedNotes.add(id);
      }
      renderFeed();
    }
  });

  // FAB & Composer
  dom.fabAdd.addEventListener("click", () => openComposer("create"));
  dom.composerClose.addEventListener("click", closeComposer);
  dom.composerBackdrop.addEventListener("click", (e) => {
    if (e.target === dom.composerBackdrop) closeComposer();
  });
  dom.personToggles().forEach((btn) => {
    btn.addEventListener("click", () => {
      state.composerPerson = btn.dataset.person;
      syncComposerControls();
    });
  });
  dom.somedayToggle.addEventListener("click", () => {
    state.composerSomeday = !state.composerSomeday;
    syncComposerControls();
  });
  dom.composerForm.addEventListener("submit", handleComposerSubmit);

  // Review Sheet
  dom.reviewClose.addEventListener("click", closeReviewSheet);
  dom.reviewBackdrop.addEventListener("click", (e) => {
    if (e.target === dom.reviewBackdrop) closeReviewSheet();
  });
  dom.retryToggles().forEach((btn) => {
    btn.addEventListener("click", () => {
      state.reviewRetry = btn.dataset.retry === "true";
      syncReviewControls();
    });
  });
  dom.rankPillsGrid.addEventListener("click", (e) => {
    const pill = e.target.closest(".rank-pill");
    if (!pill) return;
    state.reviewRank = Number(pill.dataset.rank);
    syncReviewControls();
  });
  dom.reviewPhotoInput.addEventListener("change", handlePhotoSelected);
  dom.reviewCameraInput.addEventListener("change", handlePhotoSelected);
  dom.removePhotoBtn.addEventListener("click", () => {
    state.reviewPhotoData = "";
    dom.reviewPhotoInput.value = "";
  dom.reviewCameraInput.value = "";
    dom.photoStatus.textContent = "";
    syncPhotoPreview();
  });
  dom.reviewForm.addEventListener("submit", handleReviewSubmit);
  dom.reopenQuestBtn.addEventListener("click", handleReopenQuest);

  // Lightbox
  dom.lightboxClose.addEventListener("click", closeLightbox);
  dom.lightbox.addEventListener("click", (e) => {
    if (e.target === dom.lightbox) closeLightbox();
  });

  // Global keyboard shortcuts (Esc to close, Cmd/Ctrl+Enter inside textarea)
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (!dom.lightbox.classList.contains("hidden")) {
        closeLightbox();
      } else if (!dom.reviewBackdrop.classList.contains("hidden")) {
        closeReviewSheet();
      } else if (!dom.composerBackdrop.classList.contains("hidden")) {
        closeComposer();
      }
    } else if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
      if (!dom.reviewBackdrop.classList.contains("hidden")) {
        dom.reviewForm.requestSubmit();
      } else if (!dom.composerBackdrop.classList.contains("hidden")) {
        dom.composerForm.requestSubmit();
      }
    }
  });
}

function setupMobileKeyboardViewport() {
  if (!window.visualViewport) return;
  const adjustSheetHeights = () => {
    const vh = window.visualViewport.height;
    const isMobile = window.innerWidth < 640;
    const maxH = isMobile ? `${Math.round(vh * 0.92)}px` : "";
    dom.composerSheet.style.maxHeight = maxH;
    dom.reviewSheet.style.maxHeight = maxH;
  };
  window.visualViewport.addEventListener("resize", adjustSheetHeights);
}

/* ==========================================================================
   9. UTILITIES & STARTER LOCAL DATA
   ========================================================================== */
function generateId() {
  if (window.crypto && typeof window.crypto.randomUUID === "function") {
    return window.crypto.randomUUID();
  }
  return `q_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

function sanitizeHttpUrl(raw) {
  if (!raw || typeof raw !== "string") return "";
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.href;
    }
  } catch {
    return "";
  }
  return "";
}

function formatScheduledDate(value) {
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) return "Someday";
  const datePart = dt.toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric"
  });
  const timePart = dt.toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit"
  });
  return `${datePart} · ${timePart}`;
}

function formatShortDate(value) {
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) return "";
  return dt.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric"
  });
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function makeStarterPhotoDataUrl(title, subtitle, accentHex) {
  // Generates a crisp warm-film placeholder JPEG on first local launch so
  // Memory Diary & Highlights ★ Polaroids render immediately out of the box.
  try {
    const c = document.createElement("canvas");
    c.width = 800;
    c.height = 600;
    const ctx = c.getContext("2d");
    if (!ctx) return "";

    ctx.fillStyle = "#1D1A18";
    ctx.fillRect(0, 0, 800, 600);

    // Subtle film-strip framing lines
    ctx.strokeStyle = "#2E2926";
    ctx.lineWidth = 3;
    ctx.strokeRect(28, 28, 744, 544);

    // Identity accent mark
    ctx.fillStyle = accentHex;
    ctx.beginPath();
    ctx.arc(400, 240, 46, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#F5F1ED";
    ctx.font = "bold 32px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(title, 400, 345);

    ctx.fillStyle = "#9E958E";
    ctx.font = "20px monospace";
    ctx.fillText(subtitle, 400, 390);

    return c.toDataURL("image/jpeg", 0.8);
  } catch {
    return "";
  }
}

function createStarterQuests() {
  const now = Date.now();
  return [
    {
      id: "starter-1",
      title: "Midnight Hand-Pulled Ramen Run",
      suggestedBy: "K",
      scheduledAt: "2026-12-26T22:30",
      reelUrl: "https://www.instagram.com/",
      status: "upcoming",
      completedAt: null,
      worthRetry: false,
      rank: null,
      notes: "",
      photoData: "",
      createdAt: now - 300000,
      updatedAt: now - 300000
    },
    {
      id: "starter-2",
      title: "Wheel-Throwing Pottery Night",
      suggestedBy: "D",
      scheduledAt: "2027-01-03T18:00",
      reelUrl: "https://www.tiktok.com/",
      status: "upcoming",
      completedAt: null,
      worthRetry: false,
      rank: null,
      notes: "",
      photoData: "",
      createdAt: now - 250000,
      updatedAt: now - 250000
    },
    {
      id: "starter-3",
      title: "Sunrise Ferry + Thermos Espresso",
      description: "Catch the early boat across the bay with a thermos of oat cortados and warm croissants.",
      suggestedBy: "K",
      scheduledAt: null,
      reelUrl: "",
      status: "upcoming",
      completedAt: null,
      worthRetry: false,
      rank: null,
      notes: "",
      photoData: "",
      createdAt: now - 200000,
      updatedAt: now - 200000
    },
    {
      id: "starter-4",
      title: "Rooftop 35mm Film Screening",
      suggestedBy: "D",
      scheduledAt: "2026-12-12T20:00",
      reelUrl: "",
      status: "completed",
      completedAt: "2026-12-12T23:15:00.000Z",
      worthRetry: true,
      rank: 10,
      notes: "Brought two wool blankets and spiced cider. Projection flickered once during the third act which somehow made the whole rooftop cheer.",
      photoData: makeStarterPhotoDataUrl("Rooftop 35mm Night", "DEC 2026 · 10/10", "#2CE69B"),
      createdAt: now - 800000,
      updatedAt: now - 700000
    },
    {
      id: "starter-5",
      title: "Hidden Vinyl Listening Bar",
      suggestedBy: "K",
      scheduledAt: "2026-12-05T21:30",
      reelUrl: "https://www.instagram.com/",
      status: "completed",
      completedAt: "2026-12-06T00:10:00.000Z",
      worthRetry: true,
      rank: 9,
      notes: "Sat right next to the horn speakers. Ordered yuzu highballs and stayed until they flipped the last Bill Evans record.",
      photoData: makeStarterPhotoDataUrl("Vinyl Listening Bar", "DEC 2026 · 9/10", "#E63946"),
      createdAt: now - 1200000,
      updatedAt: now - 1100000
    },
    {
      id: "starter-6",
      title: "2AM Convenience Store Taste Test",
      suggestedBy: "K",
      scheduledAt: "2026-11-28T02:00",
      reelUrl: "",
      status: "completed",
      completedAt: "2026-11-28T02:45:00.000Z",
      worthRetry: false,
      rank: 6,
      notes: "Funny chaos at 2 AM, though the spicy melon soda was a crime. Glad we crossed it off once.",
      photoData: "",
      createdAt: now - 1800000,
      updatedAt: now - 1700000
    }
  ];
}
