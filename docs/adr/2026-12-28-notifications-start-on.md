# Notifications start on

## Decision

- Every kind of notification counts as on for whoever never chose. Whoever chose keeps exactly that, also when all are off. If what the phone kept is damaged, all are off, because it may have held a no. Lucas chose this.
- The iPhone asks for permission only once ever, so the app waits for a reason. The first is a saved visit: it asks once whatever shows about that visit is closed, with an account or without. From then on there is a diary to remind them of. Someone who already had visits, and was never asked, is asked after the next one. Lucas chose this too, later the same day.
- It also asks right after someone shares for the first time: they said yes to a table or a list, invited someone, or asked someone. That is for whoever turned the weekly reminder and their month off, or shares before logging anything.
- It also asks when someone opens "Your table" with somebody at it, or a list with other people in it. That reaches people who shared before they had this version. An accepted list invitation leads to that same page.
- **The weekly reminder** starts on as well, with a switch of its own and no message about it in the diary. For someone who had turned every notification off before it existed, it starts off. So it does if what they chose is damaged, or if they had no account and had turned off surprise dinners, the only switch they could see.
- **The notification about each month** starts on in the same way, with its own switch, and off for whoever the weekly reminder started off for. The iPhone's question after a saved visit is for either of the two, so it is asked unless both are off.
- It never asks at the first start or at sign-in, nor over a sheet of ours or the iPhone's own share sheet. `whenNoSheet` in `app/src/ui/sheet.tsx` waits until they are closed.
- After a no, the app never asks again. The page in Settings then says that the iPhone keeps them off, with a button to its settings. Before the question, the page says that the iPhone hasn't asked, with a button to do it now.
- Nothing about notifications reaches our server before the iPhone allows them. A choice made before that stays on the phone.
- Signing out forgets the choices, and when the reminder comes, so the next person starts with all of them on, and the iPhone's own answer stays.

## Why

A comment or an invitation that nobody hears of goes unanswered, and few people look for a switch. The iPhone's question makes sense to someone who has just asked a friend, and means nothing at the first start, where most people say no for good.

At first it asked only once someone shared. People who log alone would then never have been asked, and they are the ones with nobody else to bring them back to their diary. The weekly reminder is for them.

## Rejected

- **Asking at the first start or at sign-in.** There is nothing to hear about yet.
- **A page of our own before the iPhone's question.** It is one more thing to answer, just after someone did what they came for.
- **A reminder that is off until someone says yes,** offered by a line in the diary. Lucas saw it and said no: the first screen is for the diary.
- **Turning on only invitations.** A person who shares wants to hear of an answer too.

## The cost

- Someone who turned everything off and signs out finds everything on again after signing in, if the iPhone allows it.
- Someone who says no after their first visit isn't asked again when they share. Before, the first question came with an invitation to hear about, which is a better reason to say yes.
- Someone who said yes to the iPhone for surprise dinners, and never chose here, gets the others too.
