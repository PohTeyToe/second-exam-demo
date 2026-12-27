"""Rebuild the immediate first paint and check it against the pinned splitter."""
from pathlib import Path
import hashlib
import json
import re
import sys

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root))
import splits

train = (root/'hud/train.py').read_text()
taskset = (root/'hud/taskset.py').read_text()
recipe = (root/'hud/README.md').read_text()
for filename, checksum in json.loads((root/'hud/hashes.json').read_text()).items():
    assert hashlib.sha256((root/'hud'/filename).read_bytes()).hexdigest() == checksum

splits.install(train,taskset)
practice, first = splits.defaults.tasks_per_step, splits.defaults.eval_tasks
sizes = list(map(int, re.findall(r'--eval-tasks (\d+)', recipe)))
quick, large = sizes
assert quick == 4 and '--tasks-per-step 2' in recipe
assert (practice, first, large) == (8,16,128)

def check(mode, seed, count, size):
    result = splits.run(dict(mode=mode,seed=seed,practice=count,exam=size,capacity=large))
    # Recompute directly from the ordered task objects, independently of the UI adapter.
    def rows(n, m):
        pool = splits.make_taskset(count=n+m, seed=seed, a=(1000,9999), b=(1000,9999))
        return [list(t.pair for t in g) for g in splits.split_taskset(
            pool, train_count=n, eval_count=m, seed=seed)]
    if mode == 'fixed':
        old, exams = rows(count, max(large, size))
        before, new, after = exams[:first], old, exams[:size]
    else:
        old, before = rows(2,quick) if mode == 'quick' else rows(count,first)
        new, after = rows(count,size)
    assert not set(old) & set(before) and not set(new) & set(after)
    assert result['repeated']==len(set(old) & set(after))
    assert result['startExam']==len(before) and result['startPractice']==len(old)
    assert result['exam']==len(after) and result['practice']==len(new)
    for i,x,j,y in result['samples']:
        assert x==old[i-1] and y==after[j-1]
        assert (x == y) == bool(result['repeated'])
    return result

records = {mode:check(mode,0,practice,size) for mode,size in
           [('draw',large),('quick',first),('fixed',large)]}
records['same'] = check('draw',0,practice,first)
assert [r['repeated'] for r in records.values()] == [8,2,0,0]
counts = [check('draw',s,practice,large)['repeated'] for s in range(100)]
assert counts[42]==7 and min(counts)>0 and sum(counts)==755
for size in range(1,large+1):
    check('draw',-17,5,size)
    check('fixed',42,5,size)
out = root/'examples.json'
encoded = json.dumps(records, indent=2)+'\n'
if '--record' in sys.argv:
    out.write_text(encoded)
assert out.read_text() == encoded
print('Recomputed presets', {k:r['repeated'] for k,r in records.items()})
print('Seeds 0..99', len([n for n in counts if n]), sum(counts)/len(counts))
