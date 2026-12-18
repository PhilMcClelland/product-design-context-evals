"""Build stages: one module per stage, each declaring INPUTS and OUTPUTS (keys of the run's state) and a
run(state, params, stage_dir) -> {output: value}. See harness/pipeline.py and README.md here."""
