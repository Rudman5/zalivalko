# 07: Mark Plants watered

**What to build:** Every Agenda row gets a round **Watered** button, and the Plant page gets a Watered button; a Member can water any Plant at any time, even before it's due. A Plant watered today moves to a **Watered today** group (shown under Today) with a solid button; tapping it again means **Not watered** and undoes that Watering. A 5-second "<Name> watered · Undo" toast also offers undo.

The main-screen design was settled by a prototype: Agenda layout (variant C) on branch `prototype/main-screen`, file `prototypes/main-screen-prototype.html`. Each Watering records who and when. The Plant page shows the last Watering ("Watered by Ana, 2 days ago") and recent history, and the latest Watering can be undone, which moves the Due date back.

**Blocked by:** 05 (Add and edit Plants)

**Status:** ready-for-agent

- [ ] Overdue and Today groups show overdue days; the round button on any Agenda row, or the Plant page button, a Watering for the current Member and updates the Due date
- [ ] Plant page shows the last Watering and recent history with Member names
- [ ] Watered Plants appear in "Watered today" with a solid button; tapping it (Not watered), the toast's Undo, or undo on the Plant page (any time) removes the latest Watering
- [ ] Undo removes only the latest Watering and the Due date returns to its previous value (backend integration test)
- [ ] Responsive on phone and tablet
