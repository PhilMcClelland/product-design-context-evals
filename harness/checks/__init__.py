"""Checks a condition can run as a stage (harness/stages/check.py), in the mode its config declares (check_modes):
measure (run and record, never touch the build) or gate (on failure, resume the builder once with the findings, re-check,
record before and after). Each module here provides:

  skip(repo, spec) -> str | None             a reason this check doesn't apply here (recorded; the stage skips cleanly)
  run(repo, spec) -> {"pass", "findings", "output"}   read-only: never writes to the workspace; a check that couldn't
                                             run says so with "harness_error" (recorded, never a pass, never resumed on)
  resume_message(result, spec) -> str        the fixed message a gate resumes the builder with (findings only)
"""
import importlib


def get(name: str):
    return importlib.import_module(f"checks.{name}")
