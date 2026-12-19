import numpy as np

from eval.recovery_lift import designs, rank_pathways, select, transform


def test_pathway_rank_uses_recurrent_training_contrasts():
    hits = [{"common", "signal" if i < 8 else "other", f"rare{i}", f"mixed{i%2}"} for i in range(16)]
    assert rank_pathways(hits, [1]*8 + [0]*8) == ["other", "signal", "mixed0", "mixed1"]


def test_combined_always_includes_all_blocks_and_burden_is_optional():
    specs = [spec for name, spec in designs() if name == "combined"]
    assert {len(spec) for spec in specs} == {3, 4}
    for spec in specs:
        assert [s[0] for s in spec[:2]] == ["genes", "signatures"]
        assert spec[2][0] in ("binary", "degree")


def test_scaling_and_selection_ignore_evaluation_outliers_and_labels():
    rng = np.random.default_rng(56)
    blocks = {name: rng.normal(size=(32, n)) for name, n in
              zip(("genes", "signatures", "degree", "binary", "burden"), (10, 86, 40, 40, 1))}
    y = np.arange(32) % 2
    train, dev = np.arange(20), np.arange(20, 28)
    selected, trace = select(blocks, y, train, dev)
    for x in blocks.values():
        x[28:] = 1e8
    y[28:] = 1 - y[28:]
    assert select(blocks, y, train, dev) == (selected, trace)
    fit, target = transform(blocks, selected["genes"]["blocks"], train, np.arange(28, 32))
    assert np.allclose(fit.mean(axis=0), 0)
    assert np.all(target > 1e6)
