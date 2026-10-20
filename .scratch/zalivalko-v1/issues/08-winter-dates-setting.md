# 08: Winter dates setting

**What to build:** In Settings, any Member can change the Household's Winter start and end dates (default 1 November to 28 February). Waterings made during Winter use the winter Watering interval; others use the summer one. Due dates already fixed by earlier Waterings do not change.

**Blocked by:** 07 (Mark Plants watered)

**Status:** ready-for-agent

- [ ] Settings shows and edits Winter start and end (month and day)
- [ ] New Waterings use the interval in force on their day under the updated Winter dates
- [ ] Unit tests cover custom Winter ranges, including ones that wrap past New Year
- [ ] Responsive on phone and tablet

**Implementation note (ticket 08):** Due dates are recomputed from the Household's *current* Winter dates. Editing the Winter dates so that a Plant's last Watering falls in the other season changes that Plant's Due date. Freezing it would need the season stored per Watering; accepted as a rare edge case (a Plant's Due date also moves when its Watering intervals are edited).
