// ⚙️ הגדרות Firebase — זה הקובץ היחיד שצריך לערוך (אפשר ישירות באתר של GitHub).
// ההסבר המלא נמצא ב-README.md.
//
// 1) הדביקו כאן את האובייקט firebaseConfig מתוך Firebase Console → Project settings → Your apps.
// 2) הדביקו את ה-Key pair מתוך Project settings → Cloud Messaging → Web Push certificates.
self.LUZ_FIREBASE_CONFIG = {
  apiKey: "AIzaSyCaqiOMadsIdkNQ4tLuYrqaOquB7kLuE1E",
  authDomain: "reembir-5.firebaseapp.com",
  projectId: "reembir-5",
  storageBucket: "reembir-5.firebasestorage.app",
  messagingSenderId: "179608649554",
  appId: "1:179608649554:web:e4a337033b005c4d6d448b"
};
/* לדוגמה:
self.LUZ_FIREBASE_CONFIG = {
  apiKey: "AIza...",
  authDomain: "my-class.firebaseapp.com",
  projectId: "my-class",
  storageBucket: "my-class.appspot.com",
  messagingSenderId: "1234567890",
  appId: "1:1234567890:web:abcdef"
};
*/
// empty = Firebase's default Web Push key (fine for this site). A key from Cloud Messaging → Web Push certificates also works.
self.LUZ_VAPID_KEY = "";
