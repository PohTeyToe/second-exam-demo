def test_growing_exam(monkeypatch):
    import sys

    import train

    def draw(train_count, eval_count):
        monkeypatch.setattr(
            sys,
            "argv",
            [
                "train.py",
                "--pool-size",
                "136",
                "--tasks-per-step",
                str(train_count),
                "--eval-tasks",
                str(eval_count),
            ],
        )
        args = train.parse_args()
        train.validate_args(args)
        training, evaluation, _ = train.resolve_rollout_source(args)
        return [[(t.args["a"], t.args["b"]) for t in part] for part in (training, evaluation)]

    short, _ = draw(2, 4)
    original, initial = draw(8, 16)
    assert len(initial) == 16
    assert original[:2] == short
    for n in (16, 17, 32, 64, 128):
        training, exam = draw(8, n)
        assert len(exam) == n
        assert training == original
        assert exam[:16] == initial
        assert set(original).isdisjoint(exam)
