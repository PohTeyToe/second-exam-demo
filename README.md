# The second exam

An independent first-screen experiment with HUD’s Fireworks arithmetic cookbook. No model, checkpoint, cloud service or account is used. The copier illustrates the repeated questions. The equation, its positions and the total come from the split data.

Serve this directory with `python3 -m http.server 5311 --bind 127.0.0.1` and open [localhost](http://127.0.0.1:5311/). Static files only. Run `python3 -B tests/recompute.py` on Python 3.12 to verify all recorded examples and source hashes. Add `--record` to regenerate the example data. With Playwright available to Node and the site running, `node tests/browser.cjs` exercises the desktop and phone layouts. Set `HUD_TEST_IMAGES` to a directory outside this repo to capture the states.

## What runs

- The immediate example is saved in `examples.json`. Once Python is ready the worker reruns it and all subsequent input locally. It reads the pinned source files, extracts the original Taskset class, make_taskset, split_taskset and resolve_rollout_source, and uses the recipe’s CLI defaults. The adapter records ordered multiplicands instead of constructing model tasks and has an inert runtime. No answers or scores are produced.
- Fresh draw compares the original evaluation size with a resized test at the same seed and training count. Short run starts at the README’s two training and four evaluation tasks and resumes at the selected counts. Fixed list generates one ordered pool large enough for both splits and the full preset slider range. Both calls share it. That comparison starts with a different training draw and cannot repair an older checkpoint. No physical task file is loaded.
- Each split is checked for internal overlap. Only the first training set versus the second test is counted. The drawing cycles through up to eight actual matches. With none it shows the first question from each side for comparison. The signed integer seed and positive counts run in the browser. The demo limits the combined pool to 100,000 items for memory. This limit belongs to the demo.
- HUD’s published before-and-after comparison used a single evaluation set within one run. Changing the split across a simulated resume does not test that result.

## Sources

The unmodified [cookbook](https://github.com/hud-evals/hud-python/tree/f920d5b42632ca645523221aa0fddff2c144423a/cookbooks/fireworks-rl-training) files train.py and README.md and [Taskset](https://github.com/hud-evals/hud-python/blob/f920d5b42632ca645523221aa0fddff2c144423a/hud/eval/taskset.py) are under hud/ with [HUD’s license](hud/LICENSE) and hashes.

The local runtime is from the [Pyodide 0.27.7 release](https://registry.npmjs.org/pyodide/-/pyodide-0.27.7.tgz), unmodified. [Pyodide source](https://github.com/pyodide/pyodide/tree/0.27.7) and [MPL 2.0](runtime/LICENSE). It includes [CPython 3.12.7](https://github.com/python/cpython/tree/v3.12.7) under its [license](runtime/PYTHON-LICENSE).
