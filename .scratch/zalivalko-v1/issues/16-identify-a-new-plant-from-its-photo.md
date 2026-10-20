# 16: Identify a new Plant from its photo

**What to build:** After taking a photo of a new Plant, the app sends it to a server function that calls Pl@ntNet. The Member sees the top 3 candidate Species with confidence and reference pictures, and picks one or chooses "None of these". Without internet, a clear message appears and the Plant can still be saved without a Species.

**Blocked by:** 06 (Plant photos), 15 (Species with name autocomplete)

**Status:** ready-for-agent

- [ ] A photo of a new Plant triggers Identification through the server function
- [ ] Top 3 candidates show scientific name, common name, confidence and a reference picture
- [ ] Picking one sets the Plant's Species; "None of these" leaves it empty
- [ ] No internet or a Pl@ntNet error shows a clear message and saving still works
- [ ] Pl@ntNet is faked in automated tests; the "Powered by Pl@ntNet" credit is shown
- [ ] Responsive on phone and tablet
