# MED26 — Project Specification

## Purpose
MED26 is an Arabic-first study platform organized as Subjects → Lessons → Question banks. Students study, take exams, review mistakes, and deep-dive into material. Owners and admins manage content dynamically on one permanent website URL.

## Tech stack
- React 18 + TypeScript
- Vite (build tool)
- Tailwind CSS
- Supabase Free tier (auth, database, storage)
- Hosting on a free static host (no paid services)

Constraints: no paid APIs, no additional subscriptions.

## Content hierarchy
1. Subjects (المواد)
2. Lessons (الدروس) belong to a subject
3. Question banks belong to a lesson; multiple banks per lesson are allowed

Question banks are imported as PDF or JSON.

## Functional requirements

### 1. Welcome page
- Full-screen Arabic (RTL) welcome page.
- Large translucent "MED26" text as the background.
- Entry points to sign in or continue as guest.

### 2. Authentication and access
- Google login via Supabase Auth.
- Guest access without an account (progress is kept locally until the guest signs in; this is a stated limitation).
- Roles: owner (one), admins (multiple), students.
- Owner can grant and revoke admin role.

### 3. Study content browsing
- Browse subjects → lessons → question banks.
- Dynamic content: changes made in the admin dashboard appear without a redeploy.

### 4. Study modes
- **Study** — interactive, immediate feedback per question.
- **Exam** — timed or untimed, feedback withheld until submission.
- **Review** — revisit answered and wrong questions.
- **Deep Dive** — explanations and related questions for a selected topic.

### 5. Student progress
- Save progress, scores, and bookmarks per user per bank.
- Progress is stored in Supabase for signed-in users.

### 6. Admin dashboard
- Upload PDF and JSON question banks.
- Edit, delete, and publish/unpublish banks, lessons, and subjects.
- Only published content is visible to students.
- Owner and admins have access; students do not.

### 7. Design
- Responsive: mobile, tablet, desktop.
- Premium look; Arabic typography; RTL layout.
- Dark-friendly, accessible contrast.

## Non-functional requirements
- Single permanent URL; content updates are dynamic (database-driven).
- Only free tiers of services are used.
- Secrets (Supabase keys, OAuth config) are never committed; they live in environment variables.
- Keep dependencies minimal.

## Out of scope (for now)
- Payments, subscriptions, native mobile apps.
- Real-time multiplayer features.

## Phases
1. **Initialization (done):** project structure, tooling, docs, build verified.
2. Welcome page and routing shell.
3. Supabase schema, auth (Google + guest), role model.
4. Content browsing (subjects, lessons, banks).
5. Study, Exam, Review, Deep Dive modes; progress, scores, bookmarks.
6. Admin dashboard: PDF/JSON upload, edit, delete, publish.
7. Responsive polish, testing, deployment.
