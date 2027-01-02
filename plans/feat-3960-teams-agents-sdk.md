# Teams bridge on the Microsoft 365 Agents SDK (#3960)

`botbuilder` is archived, so its `domutils` 3 and `zod` 3 will never be updated. Microsoft's named successor is `@microsoft/agents-hosting`.

- `src/auth.ts`: map the existing environment variables to the SDK's settings, and decide whether a verified token belongs to the channel.
- `src/app.ts`: the HTTP routes. `adapter.process` does not authenticate, so `authorizeRequest` and the channel check run before it.
- `src/bot.ts`: what happens to an authenticated message and to a push.
- The SDK reads environment variables of its own, so the settings are passed as its only connection.
- The channel check exists because the SDK alone is looser than `botbuilder` was: it accepts tokens from other Microsoft issuers and tokens without a `serviceurl` claim. Replies carry the bot's credentials to `activity.serviceUrl`, so both must match.
- Not carried over: `botbuilder` also compared the signing key's `endorsements` with the activity's `channelId`. The SDK does not expose the key.
- Verify by running the old and the new bridge against the same fake Microsoft endpoints and comparing status codes and outgoing requests.
