# fix: a settings refusal is not a failed renewal (#3877)

Settings that make the renewal CLI unsafe to launch (another auth selected, or a file that cannot be judged) made `renewTokenViaPty` return the same `false` as a failed launch, so the refresher counted it toward the consecutive-failure cap. Once the cap was hit, repairing the file did nothing until a restart.

- `CredentialsRefreshIo.renewalBlocked()` returns why the CLI must not run, or null. Production wires it to the same settings check `renewTokenViaPty` uses.
- `renewExpired` asks it before the cooldown decision and before the "launching" log. A blocked call leaves the history unchanged: earlier real failures are kept, and nothing new is counted.
- `renewTokenViaPty` keeps its own check, so a file changed between the two reads still cannot launch the CLI.
- Tests: blocked calls past every cooldown launch nothing and do not exhaust the cap; the next call after repair launches; real failures before a blocked call still reach the cap.
