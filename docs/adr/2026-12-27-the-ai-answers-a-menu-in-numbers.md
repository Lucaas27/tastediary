# The AI answers a menu in numbers

## Decision

- "What should I order?" sends the lines of a menu, as the iPhone read them, and a short summary of someone's taste to our server. It asks the same AI as [logging by voice](2026-12-26-deepseek-on-cloudflare-reads-spoken-visits.md), in the same way.
- **The AI answers with the numbers of menu lines and the codes of things in the summary.** The server turns those into the words that the phone sent. The AI also writes what each dish is made of. The server reads that and lets it go no further.
- **What someone never eats is taken out by our own rules first,** before the AI is asked, from the dish's name, the lines below it and the heading above it. The same rules then read what the AI says each dish is made of.
- What someone said about a dish themselves comes before what the AI makes of it. A dish rated "Not again" is never suggested.
- With nothing that someone loves or fancies, it says so and asks nobody. It must not pretend to know them.
- It has limits, counts and emails of its own, in the same code as voice's. It ships switched off.

## Why

A menu is written by a stranger, and can hold orders for the AI. So can a person's own words. An answer in numbers can only ever point at something that was sent, so no trick can put words on the screen. The worst it can do is a poor choice from the same menu. We tried 11 made-up tricks, and none got the dish it asked for. With 8 of them we also asked without the trick: 7 gave the same dishes, and one swapped a curry for another curry.

A reason that points at the summary can be checked by the phone, which then writes the sentence itself: "You had this here last month and loved it". The day and the place never leave the phone.

The AI alone missed what is in a dish too often: butter in a daal, walnuts in a carrot cake. Asking it for a list of all such dishes made it name nearly every dish on the menu. Asking what each choice is made of, and checking that, worked best.

## What it can't do

- **It is never advice about allergies.** A menu doesn't list everything, our rules are a list of words, and the AI can be wrong. The app must say so beside the suggestions.
- Nobody can check that a reason suits a dish: that a dish is "light" is the AI's opinion. In our made-up examples a few reasons were a stretch.
- When in doubt it leaves a dish out, so some that would be fine are missing.

## Rejected

- **Letting the AI write the reasons.** They read better, but could say anything.
- **A second table shared by all features.** Voice's is in use by the live server, and adding a column to its key would break the code from before.
- **Counting both features together.** Someone who logs a lot by voice would then get no suggestions.
