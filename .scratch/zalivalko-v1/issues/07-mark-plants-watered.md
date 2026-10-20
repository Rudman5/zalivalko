# 07: Mark Plants watered

**What to build:** The main screen gets a "Needs water" section at the top listing overdue and due-today Plants, above the Rooms. A Member can tap **Watered** there or on the Plant page at any time, even before it's due. Each Watering records who and when. The Plant page shows the last Watering ("Watered by Ana, 2 days ago") and recent history, and the latest Watering can be undone, which moves the Due date back.

**Blocked by:** 05 (Add and edit Plants)

**Status:** ready-for-agent

- [ ] "Needs water" lists overdue and due-today Plants with their Room and overdue days
- [ ] Watered from "Needs water" or the Plant page records a Watering for the current Member and updates the Due date
- [ ] Plant page shows the last Watering and recent history with Member names
- [ ] Undo removes only the latest Watering and the Due date returns to its previous value (backend integration test)
- [ ] Responsive on phone and tablet
