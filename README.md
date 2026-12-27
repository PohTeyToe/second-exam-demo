# The second exam

An independent experiment with HUD’s Fireworks arithmetic cookbook. Growing a test on resume can put earlier practice questions on the new test. Each run still keeps its own practice and test questions separate.

Serve this directory with `python3 -m http.server 5311 --bind 127.0.0.1` and open [the local page](http://127.0.0.1:5311/). All computation and assets stay local. No account or build step is required.

## What happens

The opening pairs two separate README examples. The short run has two training tasks and four evaluation tasks. The resume example uses the defaults of eight and sixteen. At seed zero both earlier questions appear in the later test. The README does not prescribe this sequence. Its printed resume path is a placeholder. A successful one-step run would save `final-state`.

The printer is an illustration. Each slip shows an actual ordered pair and its position. The matching stripes encode the two operands as narrow and wide bars. These marks belong only to the illustration.

Choose **Grow the test** and watch what happens when only the test size changes. At seed zero, growing the test from sixteen to seventeen questions brings back four of the eight earlier practice questions. Scrolling to the experiment also shows that comparison. With reduced motion it stays there until you choose the next size. Pause stops both the printer and automatic growth.

Try another seed, a different practice count or a custom test size. Each column gives the repeat count at the selected seed with a summary for seeds 0–99 underneath. **Use fixed pool** switches the example pair to the proposed change. Expand the reproduction details for the number of seeds with no repeats.

## What runs

- The worker reads the original Python sources and selects the Taskset class, argument parser, validator, arithmetic generator, splitter and source resolver. It parses the original README commands. A lightweight replacement for `multiply` records the ordered operands, and runtime creation does nothing. Repeats require both operands to match in order.
- The page opens on a saved result from `examples.json`. While Python loads, the saved presets support playback, direct selection and the fixed-pool switch. Once ready, Python checks the opening counts and computes each selected seed live. Ranges and means for the presets use saved sweeps over seeds 0–99. Custom sweeps run locally for pools up to 2,048. Larger pools show the selected seed alone. The browser limits the pool to 100,000 questions, including the first split. It accepts signed integer seeds and positive integer counts.
- The restart is hypothetical. No checkpoint, model, optimizer, hosted service or scoring code runs. The result says nothing about scores. HUD’s published before-and-after result used one split within one run.

## Proposed change

The worker applies [the diff](pool.diff) in memory to a second copy of the pinned source. For generated tasks, supply the same `--pool-size` on both runs. With the flag omitted, the original draw stays intact. A pool of 136 covers all the presets at the default practice count. Each edit starts a separate comparison. Larger custom inputs may need a larger pool from the first run.

Keep the generation environment, seed, operand ranges and pool size fixed. Keep or increase the practice count. The earlier training prefix then stays outside the next test. Increasing the practice count can still move earlier test items into training. The first draw changes, so a new pool cannot repair an old checkpoint.

To use the suggestion in the pinned HUD checkout, apply the diff at the repository root and paste [the regression](regression.py) into `cookbooks/fireworks-rl-training/test_train.py`. The test needs the cookbook’s usual test environment. It makes no model request.

## Verification

From this directory, use Python 3.12 for the numerical checks. The browser suite expects the local server above, Playwright available to Node and all three browser engines installed.

```sh
python3.12 -B tests/recompute.py
HUD_TEST_IMAGES=../shots-final node tests/browser.cjs
```

The first command verifies the source hashes and every saved example, checks positions and counts against direct calls to the generation and split functions, and exercises the patch and regression with the local task recorder. Add `--record` to regenerate the saved data. This does not run the full SDK suite.

The second command checks desktop and touch layouts in Chromium, Firefox and WebKit in sequence. Omit `HUD_TEST_IMAGES` to skip screenshots. The test browser uses an in-memory clipboard.

## Sources

The unmodified [cookbook](https://github.com/hud-evals/hud-python/tree/f920d5b42632ca645523221aa0fddff2c144423a/cookbooks/fireworks-rl-training) files train.py and README.md and [Taskset](https://github.com/hud-evals/hud-python/blob/f920d5b42632ca645523221aa0fddff2c144423a/hud/eval/taskset.py) are under hud/ with [HUD’s license](hud/LICENSE) and hashes.

The local runtime is from the [Pyodide 0.27.7 release](https://registry.npmjs.org/pyodide/-/pyodide-0.27.7.tgz), unmodified. [Pyodide source](https://github.com/pyodide/pyodide/tree/0.27.7) and [MPL 2.0](runtime/LICENSE). It includes [CPython 3.12.7](https://github.com/python/cpython/tree/v3.12.7) under its [license](runtime/PYTHON-LICENSE).

The local Latin fonts are [Sora variable](https://registry.npmjs.org/@fontsource-variable/sora/-/sora-6.0.1.tgz) and [IBM Plex Mono 600](https://registry.npmjs.org/@fontsource/ibm-plex-mono/-/ibm-plex-mono-6.0.1.tgz). Both are unmodified WOFF2 assets from Fontsource under the SIL Open Font License 1.1. See [Sora’s license](fonts/sora-OFL.txt) and [IBM Plex Mono’s license](fonts/ibm-plex-mono-OFL.txt).
