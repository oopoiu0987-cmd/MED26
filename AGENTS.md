# AGENTS.md — MED26

Instructions for any AI coding agent working in this repository.

## Project summary
MED26 is an Arabic, RTL-first study platform: Subjects → Lessons → Question banks, with Study, Exam, Review, and Deep Dive modes, Google and guest access, saved progress, and an admin dashboard for PDF/JSON question banks. Full requirements: `PROJECT_SPEC.md`.

## Tech stack
React 18 · TypeScript · Vite · Tailwind CSS · Supabase Free

## Setup and verification
1. `npm install`
2. `npm run build` must succeed before any commit.
3. Do not add paid services, paid APIs, or subscriptions.

## Rules
- Follow `CLAUDE.md` for conventions.
- Work only on the phase requested; see the Phases section of `PROJECT_SPEC.md`.
- Never commit secrets or API keys. Use environment variables; commit only `.env.example`.
- Do not request secrets until a task actually needs them.
- Keep dependencies minimal; justify any new one.
- Keep the UI responsive (mobile, tablet, desktop) and RTL-correct.
- Do not create pull requests unless the user asks.
- Push only to the assigned branch.
