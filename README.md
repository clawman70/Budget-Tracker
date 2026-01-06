<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://github.com/user-attachments/assets/0aa67016-6eaf-458a-adb2-6e31a0763ed6" />
</div>

# Run and deploy your AI Studio app

This contains everything you need to run your app locally.

View your app in AI Studio: https://ai.studio/apps/drive/12ALGn4B0Vuz45CRPDEH30IjAKLlj4p3z

## Run Locally

**Prerequisites:**  Node.js


1. Install dependencies:
   `npm install`
2. Set the `GEMINI_API_KEY` in [.env.local](.env.local) to your Gemini API key
3. Run the app:
   `npm run dev`

## Setting up Google Login & Cloud Sync

To enable Google Login and Cloud Synchronization:

[**Read the Step-by-Step Setup Guide here**](./FIREBASE_SETUP.md)

Once set up, your data will automatically sync to the cloud whenever you are logged in!
