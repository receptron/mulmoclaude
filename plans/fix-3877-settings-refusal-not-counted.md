# fix: a settings refusal is not a failed renewal (#3877)

Settings that make the renewal CLI unsafe to launch (another auth selected, or a file that cannot be judged) made `renewTokenViaPty` return the same `false` as a failed launch, so the refresher counted it toward the consecutive-failure cap. Once the cap was hit, repairing the file did nothing until a restart.

- `renewViaCli` / `renewTokenViaPty` return `"responded" | "failed" | "blocked"`. `"blocked"` means settings forbade the launch and nothing ran.
- The refresher records nothing for `"blocked"`: earlier real failures and the time of the last one stand, so the cap still means billed attempts that failed, and the call after a repair can launch at once.
- The settings are judged once, after node-pty has loaded and with nothing awaited before the launch, so a file changed during the load blocks it too.
- Not covered: a file changed after the CLI has started; the CLI reads it itself.
