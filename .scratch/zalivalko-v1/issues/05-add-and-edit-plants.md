# 05: Add and edit Plants

**What to build:** Members can add a Plant to a Room with a Name, description, summer and winter Watering interval (in days) and "Last watered?" (default today), which records the Plant's first Watering. Plants can be edited, moved to another Room and deleted after confirmation. The main screen becomes the **Agenda**: Plants grouped by when they're due (Overdue, Today, Tomorrow, This week, Later), each row showing photo placeholder, Name, Room and "in N days", with Room filter chips (All plus each Room) at the top. On tablet widths the groups sit in three columns (Overdue + Today | Tomorrow + This week | Later). Due status is computed by the Watering rules module using the default Winter dates (1 November to 28 February).

The main-screen design was settled by a prototype: Agenda layout (variant C) on branch `prototype/main-screen`, file `prototypes/main-screen-prototype.html`.

**Blocked by:** 04 (Rooms)

**Status:** ready-for-agent

- [ ] Add, edit, move and delete Plants (delete asks for confirmation)
- [ ] "Last watered?" creates the first Watering, credited to the Member adding the Plant
- [ ] The Watering rules module computes the Due date as last Watering + the Watering interval in force on the day of that Watering, and the due status for a given date
- [ ] Unit tests cover the Due date on both sides of the Winter boundary (e.g. watered 30 October, summer 7 / winter 14 → due 6 November), Winter ranges that wrap past New Year, and overdue counting
- [ ] The main screen shows the Agenda groups with Room filter chips, as in the prototype
- [ ] Tapping a Plant opens its Plant page
- [ ] Responsive on phone and tablet
