# Scores come only from people you share with

## Decision

- Another person's score for a place comes only from someone you share meals, scores or a list with. The app shows no average from public lists, in "Where should I eat?" or anywhere else.
- A place without such a score says "We don’t know of a score yet".
- Public lists stay as they are. Whoever opens one still sees the scores in it.
- The server keeps `POST /public/places/scores` for older versions of the app. It goes once nobody uses them, and what the privacy page says about that average goes with it.

## Why

A score helps when you know whose taste it is. An average of strangers says little, and needed at least three of them at one place before it said anything.

## The cost

- Someone with an empty diary who shares with nobody gets no ideas until they pick a kind of place. The screen says so.
