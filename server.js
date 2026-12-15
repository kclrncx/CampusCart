const express = require("express");
const path = require("path");

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = "0.0.0.0";

const BLOCKED_PATHS = new Set([
  "/server.js",
  "/package.json",
  "/package-lock.json",
  "/metadata.json",
  "/src/firestore.rules",
  "/src/storage.rules",
]);

app.use((req, res, next) => {
  if (req.path.startsWith("/.") || BLOCKED_PATHS.has(req.path)) {
    return res.status(404).end();
  }
  next();
});

app.get("/src/firebase-config.js", (_req, res) => {
  const config = {
    apiKey: process.env.FIREBASE_API_KEY || "AIzaSyCvDhKjiV6CBfzKjp_L3i-tS6pgcxSIGlg",
    authDomain: process.env.FIREBASE_AUTH_DOMAIN || "campuscart-21f9b.firebaseapp.com",
    projectId: process.env.FIREBASE_PROJECT_ID || "campuscart-21f9b",
    storageBucket: process.env.FIREBASE_STORAGE_BUCKET || "campuscart-21f9b.firebasestorage.app",
    messagingSenderId: process.env.FIREBASE_MESSAGING_SENDER_ID || "760907395257",
    appId: process.env.FIREBASE_APP_ID || "1:760907395257:web:07988c6d37afa04dc2eb68",
    measurementId: process.env.FIREBASE_MEASUREMENT_ID || "G-F5EG0LKS5B",
  };

  res.type("application/javascript");
  res.send(`window.CAMPUSCART_FIREBASE_CONFIG = ${JSON.stringify(config, null, 2)};
(function initCampusCartFirebase() {
  const cfg = window.CAMPUSCART_FIREBASE_CONFIG;
  const hasConfig = Boolean(cfg && cfg.apiKey && cfg.projectId && cfg.appId);
  const sdkLoaded = typeof firebase !== "undefined";
  if (!hasConfig || !sdkLoaded) {
    window.campusCartFirebaseReady = false;
    window.campusCartFirebaseError = !sdkLoaded
      ? "Firebase SDK could not be loaded. Check your internet connection."
      : "Firebase configuration is incomplete.";
    return;
  }
  try {
    if (!firebase.apps.length) firebase.initializeApp(cfg);
    window.ccAuth = typeof firebase.auth === "function" ? firebase.auth() : null;
    window.ccDb = typeof firebase.firestore === "function" ? firebase.firestore() : null;
    if (window.ccDb && typeof window.ccDb.settings === "function") {
      try {
        window.ccDb.settings({
          experimentalForceLongPolling: true,
          experimentalAutoDetectLongPolling: false
        });
      } catch (settingsError) {
        console.warn("Firestore settings skipped:", settingsError);
      }
    }
    window.ccStorage = typeof firebase.storage === "function" ? firebase.storage() : null;
    window.campusCartFirebaseReady = Boolean(window.ccAuth && window.ccDb);
    window.campusCartFirebaseError = null;
  } catch (error) {
    console.error("Firebase initialization failed:", error);
    window.campusCartFirebaseReady = false;
    window.campusCartFirebaseError = error && error.message ? error.message : "Firebase initialization failed.";
  }
})();
`);
});

app.use(express.static(__dirname, { dotfiles: "ignore" }));

app.get("/", (_req, res) => {
  res.sendFile(path.join(__dirname, "index.html"));
});

app.listen(PORT, HOST, () => {
  console.log(`CampusCart server running at http://${HOST}:${PORT}`);
});
