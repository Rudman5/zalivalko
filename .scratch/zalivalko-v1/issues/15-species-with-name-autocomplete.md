# 15: Species with name autocomplete

**What to build:** A Plant gets an optional Species. When setting it, the Member types and gets autocomplete suggestions (scientific and English common names) from a cached copy of Pl@ntNet's species list, kept in the database and refreshed periodically by a server function. The Pl@ntNet API key stays on the server.

**Blocked by:** 05 (Add and edit Plants)

**Status:** ready-for-agent

- [ ] Plants can have a Species (scientific name plus common name) or none
- [ ] A server function loads Pl@ntNet's species list into the database; it can be re-run to refresh
- [ ] Typing in the Species field shows matching suggestions by scientific or common name
- [ ] Pl@ntNet is faked in automated tests
- [ ] The "Powered by Pl@ntNet" credit appears where its data is shown
- [ ] Responsive on phone and tablet
