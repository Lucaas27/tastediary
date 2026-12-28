# Notifications start on

## Decision

- Every kind of notification counts as on for whoever never chose. Whoever chose keeps exactly that, also when all are off. If what the phone kept is damaged, all are off, because it may have held a no. Lucas chose this.
- The iPhone asks for permission only once ever, so the app waits for a reason. It asks right after someone shares for the first time: they said yes to a table or a list, invited someone, or asked someone.
- It also asks when someone opens "Your table" with somebody at it, or a list with other people in it. That reaches people who shared before they had this version. An accepted list invitation leads to that same page.
- It never asks at the first start or at sign-in, nor over a sheet of ours or the iPhone's own share sheet. `whenNoSheet` in `app/src/ui/sheet.tsx` waits until they are closed.
- After a no, the app never asks again. The page in Settings then says that the iPhone keeps them off, with a button to its settings. Before the question, the page says that the iPhone hasn't asked, with a button to do it now.
- Nothing about notifications reaches our server before the iPhone allows them. A choice made before that stays on the phone.
- Signing out forgets the choice, so the next person starts with all of them on, and the iPhone's own answer stays.

## Why

A comment or an invitation that nobody hears of goes unanswered, and few people look for a switch. The iPhone's question makes sense to someone who has just asked a friend, and means nothing at the first start, where most people say no for good.

## Rejected

- **Asking at the first start or at sign-in.** There is nothing to hear about yet.
- **A page of our own before the iPhone's question.** It is one more thing to answer, just after someone did what they came for.
- **Turning on only invitations.** A person who shares wants to hear of an answer too.

## The cost

- Someone who turned everything off and signs out finds everything on again after signing in, if the iPhone allows it.
- Someone who said yes to the iPhone for surprise dinners, and never chose here, gets the others too.
