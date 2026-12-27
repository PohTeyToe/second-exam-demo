"""Offline adapter for the pinned HUD arithmetic recipe and its optional patch."""
import argparse
import ast
from collections import Counter
import copy
import functools
import json
import os
import random
import re
import shlex
import sys
from types import SimpleNamespace

SEEDS = range(100)
LIMIT = 100_000
SWEEP_LIMIT = 2048


def patched_source(source, patch, filename="train.py"):
    """Apply the checked-in unified diff, rejecting any mismatch in the source."""
    folder = "cookbooks/fireworks-rl-training/"
    header = f"--- a/{folder}{filename}\n+++ b/{folder}{filename}\n"
    hunks = patch.split(header, 1)[1].split("--- a/", 1)[0]
    lines = source.splitlines(keepends=True)
    output = []
    cursor = 0
    for line in hunks.splitlines(keepends=True):
        if line.startswith("@@"):
            start = int(re.match(r"@@ -(\d+)", line)[1]) - 1
            output.extend(lines[cursor:start])
            cursor = start
            continue
        if line[0] in " -":
            if lines[cursor] != line[1:]:
                raise ValueError("Patch context differs")
            cursor += 1
        if line[0] in " +":
            output.append(line[1:])
    return "".join(output + lines[cursor:])


def select(source, name, names, env):
    items = []
    for node in ast.parse(source).body:
        key = node.targets[0].id if isinstance(node, ast.Assign) else getattr(node, "name", "")
        if key in names:
            items.append(ast.get_source_segment(source, node))
    if len(items) != len(names):
        raise ValueError(name)
    code = "from __future__ import annotations\n" + "\n".join(items)
    exec(compile(code, name, "exec"), env)


def multiply(*, a, b):
    # Replace model task packaging only. Order matters, so 3×4 differs from 4×3.
    return SimpleNamespace(slug=f"{a}x{b}", pair=(a, b), args=dict(a=a, b=b))


multiply.env = None


def recipe(train, taskset):
    env = dict(Counter=Counter, random=random, argparse=argparse, os=os,
               multiply=multiply, LocalRuntime=lambda _: None)
    select(taskset, "hud/taskset.py", {"Taskset"}, env)
    select(train, "hud/train.py", {
        "DEFAULT_BASE_MODEL", "DEFAULT_TOKENIZER_MODEL", "DEFAULT_RENDERER", "SERVERLESS_URL",
        "make_taskset", "split_taskset", "resolve_rollout_source", "parse_args", "validate_args"
    }, env)
    return SimpleNamespace(**env)


def arguments(module, command):
    old = sys.argv
    try:
        sys.argv = shlex.split(command.replace("\\\n", " "))[2:]
        args = module.parse_args()
        module.validate_args(args)
        return args
    finally:
        sys.argv = old


def install(train, taskset, readme, diff):
    global hud, patched, short, resume, default, sizes, commands, capacity, log_lines, log_text
    hud = recipe(train, taskset)
    patched = recipe(patched_source(train, diff), taskset)
    examples = re.findall(r"```bash\n(uv run train\.py.*?)\n```", readme, flags=re.S)
    commands = [next(x for x in examples if flag in x)
                for flag in ("--require-update", "--resume-from")]
    short, resume = (arguments(hud, cmd) for cmd in commands)
    default = arguments(hud, next(x for x in examples if x == "uv run train.py"))
    large = arguments(hud, next(x for x in examples if "--eval-before" in x)).eval_tasks
    base = default.eval_tasks
    sizes = [base, base+1, base*2, base*4, large]
    capacity = default.tasks_per_step + large
    log_lines = [i for i, line in enumerate(train.splitlines(), 1)
                 if "held-out tasks" in line and 'f"' in line]
    template = train.splitlines()[log_lines[-1]-1].strip().removeprefix('f"').removesuffix(r'\n"')
    log_text = template.replace("{eval_reward:.3f}", "...").replace("{len(eval_taskset)}", str(resume.eval_tasks))
    sweep.cache_clear()


def draw(template, seed, practice, exam, pool):
    args = copy.copy(template)
    args.seed, args.tasks_per_step, args.eval_tasks = seed, practice, exam
    implementation = hud
    if pool is not None:
        implementation = patched
        args.pool_size = pool
    training, test, _ = implementation.resolve_rollout_source(args)
    train_pairs = [task.pair for task in training]
    test_pairs = [task.pair for task in test]
    if not set(train_pairs).isdisjoint(test_pairs):
        raise AssertionError("Overlap within one split")
    return train_pairs, test_pairs


def compare(quick, seed, practice, exam, pool, details=True):
    first = short if quick else default
    count = first.tasks_per_step if quick else practice
    old, before = draw(first, seed, count, first.eval_tasks, pool)
    new, test = draw(resume, seed, practice, exam, pool)
    positions = {pair: n for n, pair in enumerate(test, 1)}
    hits = [(n, pair, positions[pair], pair) for n, pair in enumerate(old, 1) if pair in positions]
    result = dict(repeated=len(hits), samples=hits[:8] or [(1, old[0], 1, test[0])],
                  samePractice=old == new[:count])
    if details:
        # Absolute positions in the two shuffled decks. A newly drawn card
        # has no position in the first run. Large decks use proportional bands.
        if pool is None and max(len(old)+len(before), len(new)+len(test)) <= capacity:
            prior = {pair: n for n, pair in enumerate(old + before, 1)}
            result["fromPositions"] = [prior.get(pair) for pair in new + test]
        result["lastTest"] = test[-1]
    return result


@functools.lru_cache(maxsize=256)
def sweep(quick, practice, exam, pool):
    counts = [compare(quick, s, practice, exam, pool, details=False)["repeated"] for s in SEEDS]
    return dict(low=min(counts), high=max(counts), mean=sum(counts)/len(counts),
                clean=counts.count(0), first=SEEDS.start, last=SEEDS.stop-1)


def run(quick, seed, practice, exam, stats=True):
    if min(practice, exam) < 1 or practice + max(exam, default.eval_tasks) > LIMIT:
        raise ValueError("size")
    if quick and (practice, exam) != (resume.tasks_per_step, resume.eval_tasks):
        raise ValueError("README settings")
    # Reserve enough slots for both runs, unchanged for the full slider range.
    pool = max(capacity, practice + max(sizes[-1], exam))
    if pool > LIMIT:
        pool = LIMIT
    original = compare(quick, seed, practice, exam, None)
    fixed = compare(quick, seed, practice, exam, pool)
    if fixed["repeated"] or not fixed["samePractice"]:
        raise AssertionError("Fixed pool lost its prefix")
    if stats and pool <= SWEEP_LIMIT:
        original["stats"] = sweep(quick, practice, exam, None)
        fixed["stats"] = sweep(quick, practice, exam, pool)
    return dict(quick=quick, seed=str(seed), practice=practice, exam=exam, pool=pool,
                startPractice=short.tasks_per_step if quick else practice,
                startExam=short.eval_tasks if quick else default.eval_tasks,
                original=original, fixed=fixed)


def no_second_shuffle():
    # Test a separate alternative on the sample's default operand ranges.
    # Take the train and eval slices straight from HUD's ordered sample.
    def pairs(seed, n):
        return [t.pair for t in hud.make_taskset(
            count=n, seed=seed, a=(default.min_a, default.max_a), b=(default.min_b, default.max_b)
        )]
    p = default.tasks_per_step
    cases = [(short.tasks_per_step, short.eval_tasks, resume.tasks_per_step, resume.eval_tasks)]
    cases += [(p, default.eval_tasks, p, size) for size in sizes]
    counts = []
    for seed in SEEDS:
        for old, before, new, after in cases:
            train = pairs(seed, old + before)[:old]
            evaluation = pairs(seed, new + after)[new:]
            counts.append(len(set(train).intersection(evaluation)))
    return dict(first=SEEDS.start, last=SEEDS.stop-1, high=max(counts))


def recording():
    p, s = default.tasks_per_step, default.seed
    return dict(quick=run(True, s, resume.tasks_per_step, resume.eval_tasks),
                presets=[run(False, s, p, size) for size in sizes],
                commands=commands, limit=LIMIT, sweepLimit=SWEEP_LIMIT,
                log=dict(text=log_text, lines=log_lines), noReshuffle=no_second_shuffle())


def calculate(raw):
    request = json.loads(raw)
    return json.dumps(run(request['quick'], int(request['seed']),
                          request['practice'], request['exam'], request['stats']))
