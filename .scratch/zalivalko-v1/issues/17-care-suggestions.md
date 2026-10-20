# 17: Care suggestions

**What to build:** When a Member sets a Plant's Species, the app offers a Care suggestion: a description from Wikipedia and a summer Watering interval from Perenual's watering benchmark (midpoint, rounded, e.g. "5-7" → 6), with winter = summer × 2. The Member can accept, edit or ignore it. Suggestions are cached per Species on the server. When nothing is found, the app says so and the Member fills in details.

**Blocked by:** 15 (Species with name autocomplete)

**Status:** ready-for-agent

- [ ] A server function looks up Perenual (search by scientific name, then details) and Wikipedia's page summary, and caches the result per Species
- [ ] The Watering rules module's Care suggestion turns the benchmark into summer and winter intervals; unit tests cover ranges, single values and missing data
- [ ] The suggestion pre-fills editable fields and never overwrites existing values without the Member accepting
- [ ] "No suggestion available" is handled gracefully
- [ ] Perenual and Wikipedia are faked in automated tests; the Wikipedia credit is shown with its description
- [ ] Responsive on phone and tablet
