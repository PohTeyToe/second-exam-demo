"""Verify source integrity, recorded data, both CLI paths and the pasteable test."""
from argparse import Namespace
from contextlib import redirect_stdout, redirect_stderr
from io import StringIO
import hashlib
import json
from pathlib import Path
import sys
from unittest.mock import patch

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root))
import splits

for name, expected in json.loads((root/'hud/hashes.json').read_text()).items():
    assert hashlib.sha256((root/'hud'/name).read_bytes()).hexdigest() == expected
splits.install(*( (root/p).read_text() for p in ("hud/train.py","hud/taskset.py","hud/README.md","pool.diff") ))
data = splits.recording()
recorded = root/"examples.json"
encoded = json.dumps(data, indent=2)+"\n"
if "--record" in sys.argv:
    recorded.write_text(encoded)
assert recorded.read_text()==encoded
assert (splits.short.steps, splits.short.tasks_per_step, splits.short.eval_tasks)==(1,2,4)
assert splits.short.require_update
assert splits.resume.resume_from=="<account>/<run-id>/state-0005"
assert (splits.resume.tasks_per_step,splits.resume.eval_tasks,splits.resume.seed)==(8,16,0)
assert data["limit"]==splits.LIMIT and data["sweepLimit"]==splits.SWEEP_LIMIT

# Directly call HUD's original generation and split functions independently of
# the two run adapter, recording all ordered pairs, positions and seed ranges.
def rows(practice, exam, seed, capacity):
    source = splits.hud.make_taskset(count=capacity or practice+exam,seed=seed,
                                     a=(1000,9999),b=(1000,9999))
    training, test = splits.hud.split_taskset(source,train_count=practice,eval_count=exam,seed=seed)
    return [t.pair for t in training], [t.pair for t in test]


def check(row):
    p, n = row["practice"], row["exam"]
    assert row["pool"] == max(136, p+max(128,n))
    q, m = (2,4) if row["quick"] else (p,16)
    assert (row["startPractice"],row["startExam"])==(q,m)
    for name, capacity in (("original",None), ("fixed", row["pool"])):
        result = row[name]
        counts = []
        for seed in [*range(100), int(row["seed"])]:
            old, before = rows(q,m,seed,capacity)
            new, after = rows(p,n,seed,capacity)
            assert set(old).isdisjoint(before) and set(new).isdisjoint(after)
            counts.append(len(set(old) & set(after)))
            if capacity:
                assert old == new[:q] and not counts[-1]
        assert result["repeated"] == counts.pop()
        assert result["stats"] == dict(first=0,last=99,high=max(counts),low=min(counts),
                                        mean=sum(counts)/len(counts),clean=counts.count(0))
        assert result["lastTest"] == after[-1]
        if capacity or max(q+m,p+n)>136:
            assert "fromPositions" not in result
        else:
            earlier = old+before
            assert result["fromPositions"]==[
                earlier.index(pair)+1 if pair in earlier else None for pair in new+after]
        for i,x,j,y in result["samples"]:
            assert old[i-1]==x and after[j-1]==y and (x==y)==bool(result["repeated"])
            if result["repeated"] and "fromPositions" in result:
                assert result["fromPositions"][p+j-1]==i


for case in [data["quick"],*data["presets"]]:
    check(case)
    print(case["startPractice"],case["exam"],case["original"]["repeated"],case["original"]["stats"])
assert [(r["exam"],r["original"]["repeated"]) for r in data["presets"]]==[(16,0),(17,4),(32,6),(64,8),(128,8)]
assert data["quick"]["original"]["repeated"]==2
assert data["quick"]["original"]["samples"][1] == (2,(1603,7721),3,(1603,7721))
assert [(i,j) for i,_,j,_ in data["presets"][1]["original"]["samples"]]==[(3,7),(6,8),(7,1),(8,5)]
assert data["quick"]["original"]["stats"]["mean"]==1.46
assert data["presets"][1]["original"]["stats"]["mean"]==2.19
assert data["presets"][-1]["original"]["stats"]["mean"]==7.55
for s,p,n in [(42,8,128),(42,5,44),(-17,5,21),(4,1,1),(3,12,150)]:
    check(splits.run(False,s,p,n))
full_train, full_test = rows(8,128,0,136)
for n in range(16,129):
    fixed = splits.run(False,0,8,n,False)["fixed"]
    assert fixed["repeated"]==0 and fixed["lastTest"]==full_test[n-1]
    assert rows(8,n,0,136)==(full_train,full_test[:n])
for p,n in [(0,128),(8,0),(8,100001)]:
    try:
        splits.run(False,0,p,n)
    except ValueError:
        continue
    raise AssertionError("invalid request accepted")

# The printed test uses only the two selected functions and task.args.
# Use the actual patched CLI parser without bringing in the training service.
class Args:
    @staticmethod
    def setattr(obj,key,value):
        assert obj is sys and key=="argv"
        sys.argv=value

scope={}
exec((root/"regression.py").read_text(),scope)
with patch.dict(sys.modules, train=splits.patched), patch.object(sys,"argv",[]):
    scope["test_growing_exam"](Args())
baseline = splits.arguments(splits.patched, "uv run train.py")
assert baseline.pool_size is None
assert [t.pair for t in splits.patched.resolve_rollout_source(baseline)[0]]==rows(8,16,0,None)[0]
# The cookbook's test_default_rollout_source_has_disjoint_evaluation_tasks
# constructs a Namespace without the new option, bypassing the CLI.
legacy = Namespace(taskset=None, tasks_file=None, env_path=None, tasks_per_step=5,
                   eval_tasks=3, seed=0, calibrate=False, min_a=10, max_a=99,
                   min_b=10, max_b=99)
def legacy_pairs(module):
    return [[task.pair for task in part] for part in module.resolve_rollout_source(legacy)[:2]]
assert legacy_pairs(splits.patched) == legacy_pairs(splits.hud)
def invalid_flag(flags, message):
    err = StringIO()
    try:
        with redirect_stderr(err):
            splits.arguments(splits.patched, "uv run train.py " + flags)
    except SystemExit as exc:
        assert message in str(exc) + err.getvalue()
    else:
        raise AssertionError("accepted " + flags)


for n in [-5, 0, 23]:
    invalid_flag(f"--pool-size {n}", "--pool-size must be at least 24")
for flag in ("--tasks-file tasks.py --env-path env.py", "--taskset demo"):
    invalid_flag(flag + " --pool-size 136", "not allowed with argument")
invalid_flag("--pool-size 7 --calibrate", "at least 8")
calibration = splits.arguments(splits.patched, "uv run train.py --pool-size 8 --calibrate")
assert [len(x) for x in splits.patched.resolve_rollout_source(calibration)[:2]] == [8, 0]
help_text = StringIO()
with redirect_stdout(help_text):
    try:
        splits.arguments(splits.patched, "uv run train.py --help")
    except SystemExit as exc:
        assert exc.code == 0
assert "if omitted, train plus eval count" in " ".join(help_text.getvalue().split())
# Verify each line link and the quoted output, with only the score elided.
lines = (root/"hud/train.py").read_text().splitlines()
assert data["quick"]["exam"] == splits.resume.eval_tasks == 16
assert data["log"] == dict(lines=[409,587,675], text=f"Evaluation reward=... on {data['quick']['exam']} held-out tasks")
assert all("held-out tasks" in lines[i-1] for i in data["log"]["lines"])
assert data["noReshuffle"] == dict(first=0,last=99,high=0)
assert [r["original"]["stats"]["clean"] for r in data["presets"]] == [100,8,0,0,0]
assert [(200*r["original"]["repeated"]+r["exam"])//(2*r["exam"])
        for r in data["presets"]] == [0,24,19,13,6]

# Both provided-list branches use the same ordered input. Stub only I/O and
# runtime construction, as the cookbook's own hosted/local source test does.
def check_lists():
    module = splits.hud
    dataset = module.make_taskset(count=136, seed=0, a=(1000,9999), b=(1000,9999))
    for task in dataset:
        task.env, task.verifier = "arithmetic", None
    env = module.resolve_rollout_source.__globals__
    with (patch.object(module.Taskset,"from_file",return_value=dataset),
          patch.object(module.Taskset,"from_api",return_value=dataset),
          patch.dict(env, HudTask=type(next(iter(dataset))), HUDRuntime=lambda _: None,
                     Path=Path, load_environment=lambda _: None)):
        for flag in ("--tasks-file tasks.py --env-path env.py", "--taskset demo"):
            args = splits.arguments(module, "uv run train.py " + flag)
            for seed in range(100):
                for row in [data["quick"],*data["presets"]]:
                    train, _ = splits.draw(args,seed,row["startPractice"],row["startExam"],None)
                    new, test = splits.draw(args,seed,row["practice"],row["exam"],None)
                    assert train == new[:len(train)] and set(train).isdisjoint(test)
            print(flag, "unchanged ordered list, zero repeats across all cases and seeds 0–99")


check_lists()
print("Generated tasks without second shuffle:", data["noReshuffle"])
print("All recorded results, independent sweeps, patch and regression checks passed.")
