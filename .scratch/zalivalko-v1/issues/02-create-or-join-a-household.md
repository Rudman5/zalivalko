# 02: Create or join a Household

**What to build:** A signed-in person with no Household can create one (giving it a name) or join one by typing its invite code. Members see the Household's name, its invite code in Settings, and the list of Members. A Member belongs to exactly one Household and can only ever see that Household's data.

**Blocked by:** 01 (Sign in with email code)

**Status:** ready-for-agent

- [ ] Creating a Household makes the creator its first Member and generates a short, human-readable invite code
- [ ] Typing a valid invite code joins that Household; an invalid code shows a clear error
- [ ] A Member who already belongs to a Household cannot create or join another
- [ ] Settings shows the invite code and the Member list
- [ ] Backend integration tests prove a Member cannot read or write another Household's data
- [ ] Responsive on phone and tablet
