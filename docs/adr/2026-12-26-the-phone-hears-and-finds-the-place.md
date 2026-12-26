# The phone hears, and finds the place and people itself

## Decision

- Speech becomes words on the iPhone, with Apple's two recognisers from iOS 26 at once: dictation, which is told the names to expect, and the newer one where it exists. Both versions of the words are sent.
- The server's AI only sorts the words into fields. The phone decides which place, which person in the diary and which day was meant, in `app/src/phone-match.ts`, by how names sound.
- An answer only adds to the form or changes what was mentioned. What someone changed by hand after speaking wins.
- Someone says yes to it on each phone, and that choice stays there. Signing out forgets it.

## Why

Sound is more private than words, and no recording can leak if there is none. The names of people in a diary would help the AI, but the promise is that they aren't sent.

Each recogniser mishears different words. On 118 made-up visits, the phone found the place by itself in 101, and in one it found a wrong one. When it isn't sure, it asks.

## Rejected

- **Sending the sound to a recogniser on a server.** It isn't needed, and it would be a recording.
- **Apple's older recogniser, for iPhones before iOS 26.** It can send sound to Apple, and it needs a second permission.
- **An AI on the phone.** Few iPhones have Apple's.

## The cost

- iPhones below iOS 26 don't get a microphone.
- A simulated iPhone can't listen. In development, `EXPO_PUBLIC_PRETEND_SPEECH="Kiln House last night"` stands in for it. It is never in a build for people.
