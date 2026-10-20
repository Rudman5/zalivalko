# 18: Check the Species on a new photo

**What to build:** When a Member replaces the photo of a Plant that already has a Species, the app runs Identification on it. If the top candidate is a different Species with at least 50% confidence, it shows "This looks like X (84%). Saved as Y." with **Change Species** and **Keep**. Changing the Species offers the new Species' Care suggestion rather than silently overwriting the Watering intervals.

**Blocked by:** 16 (Identify a new Plant from its photo), 17 (Care suggestions)

**Status:** ready-for-agent

- [ ] Replacing a photo on a Plant with a Species triggers Identification
- [ ] The Watering rules module's Species check decides whether to prompt; unit tests cover same Species, different below 50%, and different at or above 50%
- [ ] Change Species updates it and offers the Care suggestion; Keep leaves everything as is
- [ ] No internet skips the check without blocking the photo change
- [ ] Responsive on phone and tablet
