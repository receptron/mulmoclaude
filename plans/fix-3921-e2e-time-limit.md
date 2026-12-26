# Give the e2e job room to finish (#3921)

Shard 1 of the `e2e` job reaches its time limit after every test has passed, and is
reported as failed. The suite has outgrown the limit.

- Raise `timeout-minutes` of the `e2e` job in `pull_request.yaml` to the value the
  `e2e-live` job already has. The limit only decides when a hanging job is stopped; it
  does not slow a job that finishes.
- Not another shard: #3870 measured that the cap on concurrent jobs sets how long a pull
  request waits, so one more job would lengthen the queue.
- Bring the comments in that job up to date, without figures.

Left for later: making the slowest specs of shard 1 cheaper.
