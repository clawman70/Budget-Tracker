# Firebase Setup Guide

Follow these steps to enable Google Login and Cloud Synchronization for your Budget Tracker.

## 1. Create a Firebase Project
1. Go to the [Firebase Console](https://console.firebase.google.com/).
2. Click **Add project** (or **Create a project**).
3. Enter a name (e.g., "WealthTrack Budget").
4. (Optional) Enable Google Analytics and click **Create project**.

## 2. Enable Google Authentication
1. In the left sidebar, click **Build** -> **Authentication**.
2. Click **Get started**.
3. Under **Sign-in method**, select **Google**.
4. Click **Enable**.
5. Set your **Project support email** and click **Save**.

## 3. Enable Firestore Database
1. In the left sidebar, click **Build** -> **Firestore Database**.
2. Click **Create database**.
3. Select a location near you and click **Next**.
4. Start in **Production mode** (or **Test mode** if you want to skip security rules for now).
5. Click **Create**.

## 4. Register your Web App
1. Go to **Project settings** (the gear icon ⚙️ next to Project Overview).
2. Scroll down to **Your apps** and click the `</>` (Web) icon.
3. Enter an app nickname (e.g., "Budget Tracker Web").
4. Click **Register app**.
5. You will see a `firebaseConfig` object. Keep this open!

## 5. Local Setup (.env.local)
1. Open your project in VS Code.
2. Create a file named `.env.local` in the root (if you haven't already).
3. Copy the values from the `firebaseConfig` object in the console into these variables:

```bash
VITE_FIREBASE_API_KEY=your_api_key
VITE_FIREBASE_AUTH_DOMAIN=your_auth_domain
VITE_FIREBASE_PROJECT_ID=your_project_id
VITE_FIREBASE_STORAGE_BUCKET=your_storage_bucket
VITE_FIREBASE_MESSAGING_SENDER_ID=your_messaging_sender_id
VITE_FIREBASE_APP_ID=your_app_id
```

## 6. How it works on Vercel
To make Google Login work on your live Vercel site:

1. Go to your **Vercel Dashboard** and select your project.
2. Click **Settings** -> **Environment Variables**.
3. Add each of the 6 variables above (e.g., Key: `VITE_FIREBASE_API_KEY`, Value: `your_actual_key`).
4. **IMPORTANT**: In the Firebase Console, go to **Authentication** -> **Settings** -> **Authorized domains**.
5. Add your Vercel deployment URL (e.g., `budget-tracker-xyz.vercel.app`) to the list. If you don't do this, Google will block the login request from your live site.
6. Trigger a new deployment on Vercel to pick up the changes.

---
Your Budget Tracker is now cloud-enabled! 🚀
