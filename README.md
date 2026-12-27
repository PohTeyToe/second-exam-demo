# The second exam

An independent experiment with HUD’s Fireworks arithmetic cookbook. Growing a test on resume can put earlier practice questions on the new test when using the built-in arithmetic generator. The same ordered list supplied via `--tasks-file` or `--taskset` keeps the same shuffle when only the evaluation count changes. Each run still keeps its own practice and test questions separate.

Serve this directory with `python3 -m http.server 5311 --bind 127.0.0.1` and open [the local page](http://127.0.0.1:5311/). All computation and assets stay local. No account or build step is required.

## What happens

The opening pairs two separate README examples. The short run has two training tasks and four evaluation tasks. The resume example uses the defaults of eight and sixteen. At seed zero both earlier questions appear in the later test. The line above the button quotes [the final output template](https://github.com/hud-evals/hud-python/blob/f920d5b42632ca645523221aa0fddff2c144423a/cookbooks/fireworks-rl-training/train.py#L675) for the 16-task test on resume. The ellipsis replaces the unmeasured reward. The README does not prescribe this sequence. Its printed resume path is a placeholder. A successful one-step run would save `final-state`.

The two decks represent separate runs. HUD shuffles a deck, uses the first cards for practice and takes the next cards for the test. The opening shows 1603 × 7721 as practice question 2 on the short run and test question 3 on the resumed run. The raised white cards mark their positions. The arrow button reveals the other match.

Choose **Grow the test** or scroll to the experiment. This starts a different comparison, with eight practice cards in both runs. At seed zero, growing the test from sixteen to seventeen cards changes the shuffle. Four earlier practice cards return on the new test. That is 4 of 8 practice cards and 4 of 17 test cards (24% rounded). At 128, the share of the test falls to 6% even though all eight practice cards are back. The yellow cards slide from their first practice positions to their resumed test positions, then turn face up. The test continues growing to 128. Pause stops both the animation and automatic growth. With reduced motion the comparison opens on seventeen and advances by hand.

Try another seed, practice count or test size. The small decks show individual cards through 136 and proportional bands for larger pools. The totals count every repeat. Up to eight matches can be inspected, four at a time. Each column gives the count at the selected seed with a summary for seeds 0–99 underneath. Expand the reproduction details for the number of seeds with no repeats.

Choose **Use fixed pool** to see the proposed change. For the presets both decks now contain the same 136 cards in the same order. The practice cut stays put. The marker at the end of the test moves as the test grows, leaving the unused cards in gray. The two faces show the first practice question and the last question on the resumed test.

## What runs

- The worker reads the original Python sources and selects the Taskset class, argument parser, validator, arithmetic generator, splitter and source resolver. It parses the original README commands. A lightweight replacement for `multiply` records the ordered operands, and runtime creation does nothing. Repeats require both operands to match in order.
- The page opens on a saved result from `examples.json`. While Python loads, the saved presets support playback, direct selection and the fixed-pool switch. Once ready, Python checks the opening counts and computes each selected seed live. Ranges and means for the presets use saved sweeps over seeds 0–99. Custom sweeps run locally for pools up to 2,048. Larger pools show the selected seed alone. The browser limits the pool to 100,000 questions, including the first split. It accepts signed integer seeds and positive integer counts.
- The restart is hypothetical. No checkpoint, model, optimizer, hosted service or scoring code runs. The result says nothing about scores. HUD’s published before-and-after result used one split within one run.

## Two possible changes for generated arithmetic

The worker applies the train.py portion of [the diff](pool.diff) in memory to a second copy of the pinned source. The diff also updates the existing test's hand-built arguments. The new flag is mutually exclusive with supplied lists. Validation checks that the pool covers both slices, or just the training count during calibration. The generator checks the number of possible operand pairs. For generated tasks, supply the same `--pool-size` on both runs. With the flag omitted, the original draw stays intact. A pool of 136 covers all the presets at the default practice count. Each edit starts a separate comparison. Larger custom inputs may need a larger pool from the first run.

Keep the generation environment, seed, operand ranges and pool size fixed. Keep or increase the practice count. The earlier training prefix then stays outside the next test. Increasing the practice count can still move earlier test items into training. The first draw changes, so a new pool cannot repair an old checkpoint.

To use the fixed pool in the pinned HUD checkout, apply the diff at the repository root and paste [the regression](regression.py) into `cookbooks/fireworks-rl-training/test_train.py`. The test needs the cookbook’s usual test environment. It makes no model request.

A second option needs no flag. The generator already uses `random.sample`. Take the train and eval slices from that sample directly and omit the second shuffle for generated tasks. This changes the default draw. In the saved comparisons, that variant gave zero repeats for seeds 0–99. This observation uses the default operand ranges and Python 3.12. A changed sample size need not preserve the same prefix for arbitrary populations and sample sizes.

## Verification

From this directory, use Python 3.12 for the numerical checks. The browser suite expects the local server above, Playwright available to Node and all three browser engines installed.

```sh
python3.12 -B tests/recompute.py
HUD_TEST_IMAGES=../shots-final node tests/browser.cjs chromium
HUD_TEST_IMAGES=../shots-final node tests/browser.cjs firefox
HUD_TEST_IMAGES=../shots-final node tests/browser.cjs webkit
```

The first command verifies the source hashes and every saved example, checks positions and counts against direct calls to the generation and split functions, and exercises the patch and regression with the local task recorder. Add `--record` to regenerate the saved data. This does not run the full SDK suite.

The browser suite checks desktop and touch layouts in each engine. It covers script-free text, blocked WebAssembly and retry, pause and resume, tap sizes, keyboard focus, the license and an unwrapped diff with neutral headers. It compares the card faces, labels, shuffle positions and both ends of each animated path at seventeen with the recorded draws. It also checks the fixed cut and the absence of a reshuffle when the pool stays fixed. Omit `HUD_TEST_IMAGES` to skip screenshots. The test browser uses an in-memory clipboard.

## Sources

The unmodified [cookbook](https://github.com/hud-evals/hud-python/tree/f920d5b42632ca645523221aa0fddff2c144423a/cookbooks/fireworks-rl-training) files train.py and README.md and [Taskset](https://github.com/hud-evals/hud-python/blob/f920d5b42632ca645523221aa0fddff2c144423a/hud/eval/taskset.py) are under hud/ with [HUD’s license](hud/LICENSE.txt) and hashes.

The local runtime is from the [Pyodide 0.27.7 release](https://registry.npmjs.org/pyodide/-/pyodide-0.27.7.tgz), unmodified. [Pyodide source](https://github.com/pyodide/pyodide/tree/0.27.7) and [MPL 2.0](runtime/LICENSE). It includes [CPython 3.12.7](https://github.com/python/cpython/tree/v3.12.7) under its [license](runtime/PYTHON-LICENSE).

The local Latin fonts are [Sora variable](https://registry.npmjs.org/@fontsource-variable/sora/-/sora-6.0.1.tgz) and [IBM Plex Mono 600](https://registry.npmjs.org/@fontsource/ibm-plex-mono/-/ibm-plex-mono-6.0.1.tgz). Both are unmodified WOFF2 assets from Fontsource under the SIL Open Font License 1.1. See [Sora’s license](fonts/sora-OFL.txt) and [IBM Plex Mono’s license](fonts/ibm-plex-mono-OFL.txt).
