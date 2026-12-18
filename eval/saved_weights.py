"""Offline aggregate audit. Read two CSV members only. Never run ZIP code."""
import csv
import hashlib
import io
import json
import math
import statistics
import sys
import zipfile


def normalized(stream):
    rows = csv.reader(stream)
    columns = next(rows, [])[1:]
    if not columns or "" in columns or len(set(columns)) != len(columns):
        raise ValueError("Invalid signature header")
    samples = {}
    for row in rows:
        if len(row) != len(columns) + 1 or not row[0] or row[0] in samples:
            raise ValueError("Invalid row or repeated sample")
        try:
            values = list(map(float, row[1:]))
        except ValueError:
            raise ValueError("Non-numeric weight") from None
        length = math.hypot(*values)
        if not 0 < length < math.inf or min(values) < 0:
            raise ValueError("Invalid weight vector")
        samples[row[0]] = dict(zip(columns, (x / length for x in values)))
    return samples, set(columns)


def compare(truth, fitted):
    a, columns = normalized(truth)
    b, other = normalized(fitted)
    if not a or a.keys() != b.keys() or columns != other:
        raise ValueError("Unmatched axes or empty tables")
    scores = [math.fsum(row[k] * b[sample][k] for k in columns)
              for sample, row in a.items()]
    return dict(scope="saved synthetic tables only", n=len(scores),
                signatures=len(columns), mean=statistics.mean(scores),
                median=statistics.median(scores), minimum=min(scores),
                at_least_0_90=sum(s >= .90 for s in scores))


if __name__ == "__main__":
    with open(sys.argv[1], "rb") as source:
        digest = hashlib.sha256()
        for block in iter(lambda: source.read(1048576), b""):
            digest.update(block)
        with zipfile.ZipFile(source) as archive:
            def table(name):
                return io.TextIOWrapper(archive.open("results/" + name + ".csv"),
                                        encoding="utf-8-sig", newline="")
            with table("synthetic_truth_fractions") as truth, table("benchmark/activities") as fit:
                print(json.dumps(dict(sha256=digest.hexdigest(), **compare(truth, fit)), indent=2))
