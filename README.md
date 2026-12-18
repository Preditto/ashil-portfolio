# Ashil — Astro personal website

A static Astro frontend with Supabase authentication, posts, and Storage retained from the supplied project.

## Run

```bash
npm install
npm run dev
```

Build static output with `npm run build`; deploy the generated `dist/` directory to a static host.

## Supabase

The existing browser-safe Supabase URL, publishable/anon key, admin UUID, bucket name, and browser-side post workflow are retained under `public/js/backend/`. The service-role key must never be added to the frontend. Keep RLS and Storage policies enabled. This migration does not change the database schema or policies.

## Astro structure

- `src/layouts/BaseLayout.astro` — shared document shell and navigation.
- `src/pages/` — Astro routes for Home, Projects, Blog, and Works.
- `src/styles/global.css` — shared responsive editorial design.
- `public/js/pages/home.js` — existing Supabase and editor behavior.
- `public/js/backend/` — existing Supabase browser configuration/client.

The home page keeps the existing post/editor DOM contract so the Supabase workflows continue to target the same controls.
