# The phone hears, and finds the place and people itself

## Decision

- Speech becomes words on the iPhone, with Apple's two recognisers from iOS 26 at once: dictation, which is told the names to expect, and the newer one where it exists. Both versions of the words are sent.
- The server's AI only sorts the words into fields. The phone decides which place, which person in the diary and which day was meant, in `app/src/phone-match.ts`, by how names sound.
- When someone says another town, the phone looks for the place there too (`app/src/spoken-town.ts` and `app/src/other-town.ts`). It loads that area as "Change area" does, and compares all its names itself. Only the name that is found or chosen is ever sent, so there it asks first and sends after.
- A name of a town counts only where a location is said: after "in", "near" or "went to", or right after a name that exists in that town.
- An answer only adds to the form or changes what was mentioned. What someone changed by hand after speaking wins.
- Someone says yes to it on each phone, and that choice stays there. Signing out forgets it.

## Why

Sound is more private than words, and no recording can leak if there is none. The names of people in a diary would help the AI, but the promise is that they aren't sent.

Each recogniser mishears different words. On 118 made-up visits, the phone found the place by itself in 101, and in one it found a wrong one. When it isn't sure, it asks.

The privacy page promises no more than the names of places nearby or the chosen one, so a list from another town would break it. Such a list has up to twenty thousand names, which also fit ordinary words by chance. So a name needs a closer match there than nearby, and part of a name, such as "Kiln" for "Kiln House", is never enough.

## Rejected

- **Asking the AI which town was meant.** It would take a second call, and the phone has the lists already.

- **Sending the sound to a recogniser on a server.** It isn't needed, and it would be a recording.
- **Apple's older recogniser, for iPhones before iOS 26.** It can send sound to Apple, and it needs a second permission.
- **An AI on the phone.** Few iPhones have Apple's.

## The cost

- Only the nine map squares around the middle of a town are searched, about 9 km across. In London that leaves out the outer parts, unless someone names the area, as in "in Brixton".
- Areas that the app's lists don't have, such as Covent Garden, aren't understood.
- iPhones below iOS 26 don't get a microphone.
- A simulated iPhone can't listen. In development, `EXPO_PUBLIC_PRETEND_SPEECH="Kiln House last night"` stands in for it. It is never in a build for people.
