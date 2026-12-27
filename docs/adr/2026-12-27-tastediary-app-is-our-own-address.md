# tastediary.app is our own address

## Decision

- The app, invitation links, the web pages, the reports page and our emails use `tastediary.app`. People write to `hello@tastediary.app`.
- `tastediary.lucasgomes.dev` keeps answering, without redirects, until nobody has a version of the app that uses it. Then it is taken away.
- The files of UK places stay on `workers.dev`. What may not be in an address on our own domain may not be in one here either: see [the earlier decision](2026-12-26-our-own-address-and-what-stays-off-it.md).

## Why

The owner bought the name for the app. The earlier address was part of a personal domain that other projects share, and showed the owner's name to everyone.

## Rejected

- **Taking the earlier address away at once.** Phones update when people like, and until then the app would not reach the account.
- **Redirecting the earlier address.** Some requests lose their body or key on the way.
