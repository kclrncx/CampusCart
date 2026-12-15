// CampusCart Firebase Web App configuration.
// This is client-side configuration; never place service-account private keys here.
window.CAMPUSCART_FIREBASE_CONFIG = {
  apiKey: "AIzaSyCvDhKjiV6CBfzKjp_L3i-tS6pgcxSIGlg",
  authDomain: "campuscart-21f9b.firebaseapp.com",
  projectId: "campuscart-21f9b",
  storageBucket: "campuscart-21f9b.firebasestorage.app",
  messagingSenderId: "760907395257",
  appId: "1:760907395257:web:07988c6d37afa04dc2eb68",
  measurementId: "G-F5EG0LKS5B"
};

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
    if (!firebase.apps.length) {
      firebase.initializeApp(cfg);
    }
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
    window.campusCartFirebaseError = error?.message || "Firebase initialization failed.";
  }
})();
