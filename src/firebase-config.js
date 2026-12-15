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

const cfg = window.CAMPUSCART_FIREBASE_CONFIG;
window.campusCartFirebaseReady = Boolean(cfg && cfg.apiKey && cfg.projectId);
if (window.campusCartFirebaseReady) {
  if (!firebase.apps.length) firebase.initializeApp(cfg);
  window.ccAuth = firebase.auth();
  window.ccDb = firebase.firestore();
  window.ccStorage = firebase.storage();
}
