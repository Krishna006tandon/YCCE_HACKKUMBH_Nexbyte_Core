"""Locked, offline M07 comparison. Only aggregate metrics leave the evaluator."""
import argparse
from collections import Counter
from itertools import product
import json
from pathlib import Path

import numpy as np

from engine.pathways import _load_network
from engine.signatures import _load_reference, fit_counts
from eval import recovery_cohort as c
from eval.recovery_records import prepare


def rank_pathways(hits, labels):
    """Rank recurrent memberships by training-only standardized prevalence contrast."""
    total = Counter(p for sample in hits for p in sample)
    positive = Counter(p for sample, y in zip(hits, labels) if y for p in sample)
    prevalence = float(np.mean(labels))

    def strength(p):
        n = total[p]
        return abs(positive[p] - n * prevalence) / np.sqrt(n * (1 - n / len(labels)))

    candidates = [p for p, n in total.items() if 5 <= n <= len(labels) - 5]
    return sorted(candidates, key=lambda p: (-strength(p), p))[:40]


def features(data, ids, train_size, training_labels, spectra, genes, symbols):
    _, memberships, _, _ = _load_network(str(data.resolve()))
    hits = []
    baseline = []
    for sample in ids:
        altered = {symbols[g] for g in genes[sample]}
        baseline.append([float(g in altered) for g in c.CANONICAL_GENES])
        row = Counter()
        for g in sorted(genes[sample]):
            paths = memberships.get(g, ())
            for path in paths:
                row[path] += 1 / np.sqrt(len(paths))
        hits.append(row)
    ranked = rank_pathways(hits[:train_size], training_labels)
    if len(ranked) < 40:
        raise ValueError("Insufficient recurrent training pathways")
    _, names, _ = _load_reference(data)
    weights = []
    for sample in ids:
        result = fit_counts(spectra[sample], dict(genomeBuild="GRCh37", territory="exome",
                                                 dataDir=data, modelSelectionPenalty=1., maxSignatures=10))
        if result["status"] == "unavailable":
            raise ValueError("Unavailable sample fit on locked cohort")
        w = {r["signature"]: r["fraction"] for r in result["weights"]}
        weights.append([w.get(n, 0.) for n in names])
    paths = np.array([[row[p] for p in ranked] for row in hits])
    burden = np.log1p([[sum(spectra[i].values())] for i in ids])
    blocks = dict(genes=np.asarray(baseline), signatures=np.sqrt(weights), burden=burden,
                  binary=(paths > 0).astype(float), degree=np.log1p(paths))
    return blocks, ranked


def designs():
    yield "genes", [("genes", 10, 1.)]
    yield "signatures", [("signatures", 86, 1.)]
    yield "burden", [("burden", 1, 1.)]
    for path, width in product(("binary", "degree"), (10, 40)):
        yield "reactome", [(path, width, 1.)]
        for scale, use_burden in product((0.25, 1.), (False, True)):
            spec = [("genes", 10, 1.), ("signatures", 86, scale), (path, width, 1.)]
            if use_burden:
                spec.append(("burden", 1, scale))
            yield "combined", spec


def transform(blocks, spec, fit, target):
    a, b = [], []
    for name, n, scale in spec:
        x = blocks[name][:, :n]
        left, right, _ = c._standardize_fit(x[fit], x[target])
        a.append(scale * left)
        b.append(scale * right)
    return np.column_stack(a), np.column_stack(b)


def select(blocks, labels, train, dev):
    chosen = {}
    trace = []
    for model, spec in designs():
        x, z = transform(blocks, spec, train, dev)
        trace.append(dict(model=model, blocks=spec, devAUROCByC={}))
        for value in c.C_GRID:
            w, intercept = c._fit_logistic(x, labels[train], value)
            auc = c._sigmoid_auc(labels[dev], c._predict(z, w, intercept))
            trace[-1]["devAUROCByC"][str(value)] = auc
            if model not in chosen or auc > chosen[model]["devAUROC"] + 1e-12:
                chosen[model] = dict(model=model, blocks=spec, C=value, devAUROC=auc)
    return chosen, trace


def metrics(labels, predictions):
    auc = {name: c._sigmoid_auc(labels, p) for name, p in predictions.items()}
    rng = np.random.default_rng(c.SPLIT_SEED)
    groups = [np.flatnonzero(labels == y) for y in (0, 1)]
    deltas = []
    for _ in range(2000):
        indices = np.concatenate([rng.choice(g, size=len(g)) for g in groups])
        deltas.append(c._sigmoid_auc(labels[indices], predictions["combined"][indices])
                      - c._sigmoid_auc(labels[indices], predictions["genes"][indices]))
    return dict(models={k: dict(auroc=v, delta=v-auc["genes"]) for k, v in auc.items()},
                pairedStratifiedBootstrap95=np.quantile(deltas, [0.025, 0.975]).tolist())


def run(data, original, additional, genome, development_only=False):
    splits, labels, counts, genes, symbols, report = prepare(data, original, additional, genome)
    indices, ids = {}, []
    for name, members in splits.items():
        if development_only and name not in ("train", "development"):
            continue
        indices[name] = np.arange(len(ids), len(ids) + len(members))
        ids.extend(members)
    if len(ids) != len(set(ids)):
        raise ValueError("Sample overlap")
    y = np.array([int(labels[i] == "lobular") for i in ids])
    train, dev = indices["train"], indices["development"]
    blocks, ranked = features(data, ids, len(train), y[train], counts, genes, symbols)
    fit = np.concatenate([train, dev])
    chosen, trace = select({k: v[fit] for k, v in blocks.items()}, y[fit], train, dev)
    report.update(seed=c.SPLIT_SEED, canonicalGenes=c.CANONICAL_GENES, selected=chosen,
                  rankedTrainingPathways=ranked, developmentCandidates=trace)
    if development_only:
        return report
    for name in ("additional", "exploratory"):
        test = indices[name]
        predictions = {}
        for model, params in chosen.items():
            x, z = transform(blocks, params["blocks"], fit, test)
            w, intercept = c._fit_logistic(x, y[fit], params["C"])
            predictions[model] = c._predict(z, w, intercept)
        report[name] = metrics(y[test], predictions)
    return report


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    for flag in ("data-dir", "original", "additional", "genome", "out"):
        cli.add_argument("--" + flag, required=True, type=Path)
    cli.add_argument("--development-only", action="store_true")
    args = cli.parse_args()
    result = run(args.data_dir, args.original, args.additional, args.genome, args.development_only)
    args.out.write_text(json.dumps(result, indent=2, allow_nan=False) + "\n", encoding="utf8")
    print(json.dumps(result["selected"] if args.development_only else result["additional"]))
