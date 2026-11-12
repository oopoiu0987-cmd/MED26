# MED26 design refinement

Refines PR #2 with midnight surfaces (#0C0A14 / #171322), violet actions
(#7864D8), lavender text accents (#B9ABEF), and a corresponding light palette.

- Arabic welcome hero with the exact requested headline and tagline, a transparent
  violet reference-logo asset in the header and a large softly lit backdrop,
  theme-specific opacity, and direct entry/catalog actions. The glass cross and
  generic MED26 text watermark have been removed completely.
- Shared medical icons, restrained hover/pressed states, persistent card links,
  accessible primary action contrast, and a repaired catalog skeleton surface.
- Quiet question surface with system English typography, automatic text direction,
  language-aware answer lettering, bookmark state, answer indicators, and structured
  explanations shared in appearance with exam results and Deep Dive.
- Preserves PR #2's question map, modal focus management, all routes and guards,
  and the existing authentication, PDF, import, scoring, and progress code.
- Dark is the first-visit theme; an explicitly saved light/dark preference wins.

## Verification

- `npm test`: all 13 existing tests pass.
- `npm run build`: TypeScript and production bundle pass.
- `git diff --check`: passes.
- No dependencies added. No database, RLS, authentication or data access changes.

## Logo asset limitation — exact geometry remains outstanding

`public/brand/med26-violet.png` is a transparent image-editor recolor based on the
inline reference. It retains the heart, ECG, helix, MED26 and university text, but
the editor reconstructed contours and typography. It is a provisional review
asset, **not a verified pixel-preserving edit of the original**. In particular,
the original proportions, heart contours and university typography must still
be checked and replaced from an accessible original raster/vector file before
this PR can satisfy the exact-geometry requirement. The inline attachment was
available to the image editor but was not mounted as an editable source file in
this workspace. No exact-geometry compliance is claimed.

## Browser verification of the logo revision

Local Chromium/Playwright verification passes at 320, 390, 768, 1024 and 1440px,
in both dark and light themes (10 viewport/theme combinations):

- Exact primary headline, loaded logo assets, no horizontal overflow or JS errors.
- Landing CTA to entry, guest continuation to catalog, theme toggle and persistence.
- Full-page captures inspected for mobile, tablet and desktop layout, lighting,
  foreground legibility and spacing. Tablet overlap found during review was fixed.
- Production build, typecheck, 13 existing tests, and diff whitespace check pass.

This environment has no Supabase runtime configuration or real catalog/question
content. None was fabricated. Google OAuth, authenticated admin operations, live
quiz content, persisted progress, PDF retrieval and server scoring were not
end-to-end tested. Authentication, database, learning logic, admin and routes
are unchanged by the logo revision.

No merge or production deployment was performed.
