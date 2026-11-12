# CLAUDE.md — MED26

Guidance for Claude Code working in this repository. See `PROJECT_SPEC.md` for full requirements.

## Stack
- React 18, TypeScript (strict), Vite 5, Tailwind CSS 3, Supabase Free.
- Entry: `index.html` → `src/main.tsx` → `src/App.tsx`.

## Commands
- `npm install` — install dependencies.
- `npm run dev` — start the dev server.
- `npm run build` — type-check (`tsc -b`) and build. Must pass before committing.
- `npm run typecheck` — type-check only.

## Conventions
- Arabic-first UI: keep `lang="ar" dir="rtl"` on the root document; use logical Tailwind classes (`ms-`, `me-`, `ps-`, `pe-`, `start-`, `end-`) where direction matters.
- Use functional React components and hooks. No class components.
- Strict TypeScript: no `any` unless justified in a comment.
- Tailwind for styling; avoid adding CSS-in-JS or UI libraries unless requested.
- Keep dependencies minimal and free. Do not add paid services or APIs.
- Never commit secrets. Supabase keys belong in `.env.local` (git-ignored) and in the host's environment settings. Commit only `.env.example` with placeholder names.

## Scope discipline
- Implement only the phase the user requests (see `PROJECT_SPEC.md` → Phases).
- Do not request secrets or API keys until a phase needs them.
- Do not create pull requests unless explicitly asked.

## Git
- Develop on the assigned branch (`claude/eager-archimedes-gbx68b`). Push only to that branch unless told otherwise.
- Keep commits focused; write clear messages in the imperative mood.
