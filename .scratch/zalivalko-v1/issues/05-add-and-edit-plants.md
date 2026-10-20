# 05: Add and edit Plants

**What to build:** Members can add a Plant to a Room with a Name, description, summer and winter Watering interval (in days) and "Last watered?" (default today), which records the Plant's first Watering. Plants can be edited, moved to another Room and deleted after confirmation. On the main screen each Room lists its Plants with "due in N days", "due today" or "overdue by N days", computed by the Watering rules module using the default Winter dates (1 November to 28 February).

**Blocked by:** 04 (Rooms)

**Status:** ready-for-agent

- [ ] Add, edit, move and delete Plants (delete asks for confirmation)
- [ ] "Last watered?" creates the first Watering, credited to the Member adding the Plant
- [ ] The Watering rules module computes the Due date as last Watering + the Watering interval in force on the day of that Watering, and the due status for a given date
- [ ] Unit tests cover the Due date on both sides of the Winter boundary (e.g. watered 30 October, summer 7 / winter 14 → due 6 November), Winter ranges that wrap past New Year, and overdue counting
- [ ] Rooms on the main screen list their Plants with due status
- [ ] Responsive on phone and tablet
