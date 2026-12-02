# Supabase is the whole backend; Netlify is not used

Supabase provides sign-in (email one-time code), the database, photo storage, the scheduled job that sends Reminders, and the server-side functions that call Pl@ntNet and Perenual so their API keys never ship in the app. Netlify was the expected host, but it offers no sign-in, push or file storage, and nothing in v1 needs web hosting: Household invites use a typed code rather than a link. Netlify later became the host for the static website only (ADR 0003).
