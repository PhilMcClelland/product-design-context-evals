# Test validation

One folder per protocol version and release candidate; every round is kept. Run with `harness/validate_tests.py`.


## Lessons from v1.2 (2026-12-19)
- Prove a timing fix by forcing the race, not by repeats: five passes can't tell a 1-in-23 flake from none. (B1: a slowed mock API made rc2 fail 4/4 and rc3 pass 3/3.)
- Diagnose before fixing: the first proposed fix (wait longer after the press) watched for a confirm that never came.

## Freezing rule (registered 2026-12-22)
A test version freezes only after it has been re-scored on builds it wasn't developed on, with the gap to a by-eye check on those builds written into its acceptance file. Triage v1.1 scored 23/24 on its development builds and 10/24 on new builds a person completed 24/24.
