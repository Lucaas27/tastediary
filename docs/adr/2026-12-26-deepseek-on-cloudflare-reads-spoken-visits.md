# DeepSeek on Cloudflare reads spoken visits

## Decision

- "Log a visit by voice" sends the words that the iPhone heard to our server, which asks an AI to turn them into the fields of the form. Nothing is saved until the person checks the form and taps Save.
- The AI is DeepSeek V4.1 Flash, **run by Cloudflare on its own computers** (Workers AI). DeepSeek the company gets nothing.
- It needs an account. Anyone may ask whether it is on, and that answer says nothing else.
- **It is off on the live server** until the owner publishes the words about it on the privacy page. The test server has it on, with small limits.
- When anything goes wrong, the ordinary form opens with the words in the note. There is no second try and no other AI to fall back on.

## What is sent

The words, in up to two versions, the names of up to 40 places nearby or of the one that was chosen, and the day. Names of places nearby show roughly where someone is.

Never the recording, the people or dishes in the diary, what is on the form already, the position, or who is asking. The server turns down a request with anything else in it, so that a mistake in the app shows at once. The list of common dishes that helps with spelling is the same for everyone.

Neither the words, the places nor the answer are kept or logged, by us or in Cloudflare's gateway. `server/test/voice.test.ts` looks for them in every log, error, email and table.

## The answer isn't trusted

What someone says can hold orders for the AI, and so can the name of a place. So the server checks every field: a place only from the list that was sent, a score from 1 to 10, a day in the last year, and so on (`server/src/voice-visit.ts`). The worst that a trick can do is to fill in the trickster's own form wrongly.

## Limits

| | Live, once it is on | Test server |
|---|---|---|
| Each person | 20 a day, about 3 a minute | The same |
| Everyone together, times | 1,000 a day | 100 a day |
| Everyone together, money | $10 a month | $0.50 a month |

- Days and months are in UTC. The numbers are in `server/cloudflare.config.ts`, so changing them takes a merge and no new version of the app. 0 in any of them switches it off for everyone.
- **A call is counted before the AI is asked, at the most it can cost, and put right afterwards** from what the answer says it used. Looking and counting are one statement in the database. So however many ask at once, no limit is passed. A counter that was only raised afterwards would let all of them through.
- A call that failed still counts, unless Cloudflare turned it down before asking the AI.
- We get one email when everyone together has used four fifths of a day or a month, and one a day when the credit has run out.
- The credit is paid in advance and doesn't top itself up. That is the last limit, also if ours had a mistake.

## Why this one

Tests came before any code. The free models on Cloudflare got too many visits wrong or made things up. This one did well enough, usually answers in under a second and a half, and costs less than $0.20 for 1,000 visits. `npm run try-voice` in `server/` tries made-up visits, and costs about a cent. Run it before and after changing the model or a word of its instructions.

Only `server/src/ai.ts` talks to an AI, with the model's name in one place, so another model or feature can use it.

## Rejected

- **DeepSeek's own service.** It keeps what it gets in China. The model is the same.
- **Apple's AI on the phone.** Nothing would leave the phone, which would be best. It got nearly all of the visits wrong. Try it again with a newer iOS.
- **Another company's model.** A good one was slower and dearer, and one more company would read people's words.
- **Counting in a Durable Object or in the gateway's own spending limit.** The database can already do it in one step, and the gateway can't count for each person.
