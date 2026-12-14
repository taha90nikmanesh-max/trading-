# AI Trading Room

A Persian, Google-Meet-inspired group discussion room prototype.

## Current prototype
- Responsive meeting-style participant layout.
- User chat transcript.
- Browser speech-to-text (where supported) and text-to-speech.
- Requested participant display names:
  - ChatGPT persona: هوشنگ تحلیل
  - Grok persona: علی قاضی
  - DeepSeek persona: ریا نام بازی
  - Gemini persona: نخود هر آش
  - Claude persona: من همیشه مخالف

## Important status
This is a front-end prototype only. The AI participants are display personas, not connected model sessions. No API keys are included, no live market data is fetched, and no real trades or broker actions are supported. Any future market-related features should remain educational and simulated.

## Run
Open `index.html` in a modern browser. Microphone speech recognition depends on browser support and may require HTTPS or localhost.

## Next engineering steps
1. Add a secure backend for model-provider API calls; never expose keys in browser code or commit them to GitHub.
2. Add explicit user consent before microphone capture.
3. Add real-time group turn-taking and interruption controls.
4. Add a simulated discussion mode with source timestamps and disagreement summaries.
