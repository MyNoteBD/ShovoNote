# Snote Next.js migration

This branch migrates the existing Snote React application to the Next.js App Router while preserving the current client-side application, Supabase project, database schema, authentication flow, and UI stylesheet.

## Preservation approach

- `app/page.tsx` mounts the existing `AuthGate` client component.
- Existing attendance, leave, overtime, employee, profile, backup, and access screens remain in `src/App.tsx`.
- Existing CSS remains in `src/style.css` and is imported by the root layout.
- Existing Supabase Vercel environment variable names are retained via `next.config.ts` so no key rotation or database migration is required for this framework change.
- No Supabase schema/data changes are part of this migration.

## Commands

- `npm run dev`
- `npm run build`
- `npm run start`

This branch must pass a Vercel Preview build and authenticated workflow checks before it is merged into the production branch.
