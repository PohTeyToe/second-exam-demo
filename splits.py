"""Offline adapter around the unmodified HUD arithmetic recipe in hud/."""
import ast
from collections import Counter
import json
import random
from types import SimpleNamespace


def select(source, filename, names):
    nodes = [n for n in ast.parse(source).body if getattr(n, "name", "") in names]
    if {n.name for n in nodes} != names:
        raise ValueError(filename)
    code = "from __future__ import annotations\n" + "\n".join(
        ast.get_source_segment(source, n) for n in nodes
    )
    exec(compile(code, filename, "exec"), globals())


def multiply(*, a, b):
    # Keep exactly the ordered input pair. No model, answer or grading.
    return SimpleNamespace(slug=f"{a}x{b}", pair=(a, b))


multiply.env = None


def LocalRuntime(_):
    return None


def install(train, taskset):
    select(taskset, "hud/taskset.py", {"Taskset"})
    select(train, "hud/train.py", {"make_taskset", "split_taskset", "resolve_rollout_source"})
    options = {}
    for node in ast.walk(ast.parse(train)):
        if isinstance(node, ast.Call) and getattr(node.func, "attr", "") == "add_argument":
            for kw in node.keywords:
                if kw.arg == "default" and isinstance(kw.value, ast.Constant):
                    options[node.args[0].value[2:].replace("-", "_")] = kw.value.value
    global defaults
    defaults = SimpleNamespace(**options, taskset=None, tasks_file=None, calibrate=False)


def draw(seed, practice, exam):
    args = SimpleNamespace(**vars(defaults))
    args.seed, args.tasks_per_step, args.eval_tasks = seed, practice, exam
    train, test, _ = resolve_rollout_source(args)
    return train, test


def fixed_list(seed, practice, before, after, capacity):
    # A single ordered source, like reusing an unchanged task file with enough rows.
    src = make_taskset(count=practice + max(before, after, capacity), seed=seed,
                       a=(defaults.min_a, defaults.max_a), b=(defaults.min_b, defaults.max_b))
    def take(size):
        return split_taskset(src, train_count=practice, eval_count=size, seed=seed)
    return take(before), take(after)


def run(request):
    seed, practice, exam = [int(request[k]) for k in ('seed', 'practice', 'exam')]
    mode = request['mode']
    start_exam = 4 if mode == 'quick' else defaults.eval_tasks
    start_practice = 2 if mode == 'quick' else practice
    if min(practice, exam) < 1 or practice + max(start_exam, exam) > 100000:
        raise ValueError("size")
    if mode == 'fixed':
        old, new = fixed_list(seed, practice, start_exam, exam, request["capacity"])
    elif mode in ('draw', 'quick'):
        old = draw(seed, start_practice, start_exam)
        new = draw(seed, practice, exam)
    else:
        raise ValueError("mode")
    original, first_test = old
    resumed, next_test = new
    positions = {row.pair: i for i, row in enumerate(next_test, 1)}
    if ({t.pair for t in original}.intersection(t.pair for t in first_test)
            or {t.pair for t in resumed}.intersection(positions)):
        raise AssertionError("within-run overlap")
    matches = []
    for index, task in enumerate(original, 1):
        if task.pair in positions:
            matches.append([index, task.pair, positions[task.pair], task.pair])
    samples = matches[:8] or [[1, next(iter(original)).pair, 1, next(iter(next_test)).pair]]
    return dict(mode=mode, seed=str(seed), practice=len(resumed), exam=len(next_test),
                startPractice=len(original), startExam=len(first_test),
                repeated=len(matches), samples=samples)


def calculate(raw):
    return json.dumps(run(json.loads(raw)))
