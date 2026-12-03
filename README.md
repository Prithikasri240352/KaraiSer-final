<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://ai.google.dev/static/site-assets/images/share-ais-513315318.png" />
</div>

# Run and deploy your AI Studio app

This contains everything you need to run your app locally.

View your app in AI Studio: https://ai.studio/apps/cde7f871-30bc-42a4-80e7-822f567dfc0a

## Run Locally

**Prerequisites:**  Node.js


1. Install dependencies:
   `npm install`
2. Set the `GEMINI_API_KEY` in [.env.local](.env.local) to your Gemini API key
3. Run the app:
   `npm run dev`

## Offline relief engine

The Python offline-first domain modules and three-device simulation are in
[`offline_relief/`](./offline_relief/README.md). Install their requirements and
run `python -m pytest offline_relief\tests -v` from the repository root.

## Live Demo
[Visit KaraiSer](https://karaiser.netlify.app)
