import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup as fbSignInWithPopup, signOut as fbSignOut, onAuthStateChanged as fbOnAuthStateChanged } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';

// Your web app's Firebase configuration
// Replace these placeholders with your actual Firebase config from the Firebase Console
const firebaseConfig = {
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
    storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
    appId: import.meta.env.VITE_FIREBASE_APP_ID
};

// Helper to check if Firebase is configured
export const isFirebaseConfigured = !!import.meta.env.VITE_FIREBASE_API_KEY;

// Initialize Firebase only if keys are present
let auth: any;
let db: any;
let googleProvider: any;
let onAuthStateChanged: any;
let signInWithPopup: any;
let signOut: any;

if (isFirebaseConfigured) {
    const app = initializeApp(firebaseConfig);
    auth = getAuth(app);
    db = getFirestore(app);
    googleProvider = new GoogleAuthProvider();
    onAuthStateChanged = fbOnAuthStateChanged;
    signInWithPopup = fbSignInWithPopup;
    signOut = fbSignOut;
} else {
    console.warn("Firebase configuration is missing. Cloud sync and login will be disabled.");
    // Export minimal mocks to prevent crashes in App.tsx
    auth = {};
    db = {};
    googleProvider = {};
    onAuthStateChanged = (authInstance: any, callback: any) => {
        // Immediately trigger with null user if no firebase
        callback(null);
        return () => { };
    };
    signInWithPopup = async () => {
        alert("Google Login is not configured. Please add your Firebase keys to .env.local");
    };
    signOut = async () => { };
}

export { auth, db, googleProvider, onAuthStateChanged, signInWithPopup, signOut };
