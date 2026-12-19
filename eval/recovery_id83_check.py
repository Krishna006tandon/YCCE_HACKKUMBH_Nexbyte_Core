"""Optional, offline differential check against SigProfilerMatrixGenerator 1.6.0."""
import argparse
from collections import Counter
import csv
from importlib.metadata import version
from pathlib import Path
import random
import tempfile
from types import SimpleNamespace

from engine.indels import normalize, channel, load_matrix

SEED = 8308


class Sequence:
    def __init__(self, bases):
        self.bases = bases

    def sequence(self, chrom, start, end):
        if not 1 <= start <= end <= len(self.bases):
            raise ValueError("Outside fixture")
        return self.bases[start-1:end]


def fixtures(channels):
    """Deterministic exact-repeat, saturation and deletion-overlap examples."""
    for label in channels:
        length, kind, group, count = label.split(":")
        k = int(count)
        n = 6 if length == "5" else int(length)
        motif = group if n == 1 else "A" * (n-1) + "C"
        right = motif[:k] if group == "M" else motif * k
        left = "G" * 60
        ref, alt = ("G" + motif, "G") if kind == "Del" else ("G", "G" + motif)
        yield left + ref[1:] + right + "G"*300, len(left), ref, alt, label


def random_cases():
    rng = random.Random(SEED)
    for _ in range(2000):
        n = rng.choice((1, 2, 3, 4, 5, 6, 7, 12, 25, 50))
        motif = "".join(rng.choices("ACGT", k=n))
        left = "".join(rng.choices("ACGT", k=160))
        right = motif * rng.choice((0, 0, 0, 1, 2, 5, 7)) + "".join(rng.choices("ACGT", k=400))
        ref, alt = left[-1] + motif, left[-1]
        if rng.randrange(2):
            ref, alt = alt, ref
        yield left + ref[1:] + right, len(left), ref, alt, None


def check(matrix_path, upstream=None):
    if version("SigProfilerMatrixGenerator") != "1.6.0":
        raise ValueError("Use SigProfilerMatrixGenerator 1.6.0 in an isolated validation environment")
    from SigProfilerMatrixGenerator.scripts.MutationMatrixGenerator import catalogue_generator_INDEL_single
    labels, _, _ = load_matrix(matrix_path)
    cases = list(fixtures(labels)) + list(random_cases())
    excluded = 0
    if upstream:
        # Koh ID89/476 labels are a different taxonomy. Only reuse the input alleles.
        with upstream.open(encoding="utf8") as handle:
            for row in csv.DictReader(handle, delimiter="\t"):
                if row["id89"] == "Complex":
                    try:
                        normalize(dict(chrom="1", pos=int(row["position"]), ref=row["reference"],
                                       alt=row["alternate"]), Sequence(row["sequence"]))
                    except ValueError:
                        excluded += 1
                        continue
                    raise ValueError("Complex event incorrectly accepted")
                cases.append(("G"*160 + row["sequence"] + "T"*350, int(row["position"])+160,
                              row["reference"], row["alternate"], None))
    segments, lines, predicted = [], [], {}
    offset = 0
    for i, (bases, pos, ref, alt, expected) in enumerate(cases):
        genome = Sequence(bases)
        event = normalize(dict(chrom="1", pos=pos, ref=ref, alt=alt), genome)
        result = channel(event, genome)
        if result not in labels or (expected and result != expected):
            raise ValueError(f"Unexpected classification for fixture {i}: {result} vs {expected}")
        _, anchor, kind, motif = event
        base = bases[anchor-1]
        r, a = (base + motif, base) if kind == "Del" else (base, base + motif)
        # Verify the left-shifted edit creates exactly the same alternate haplotype.
        if (bases[pos-1:pos-1+len(ref)] != ref or bases[anchor-1:anchor-1+len(r)] != r
                or bases[:pos-1] + alt + bases[pos-1+len(ref):] != bases[:anchor-1] + a + bases[anchor-1+len(r):]):
            raise ValueError(f"Normalization error in fixture {i}")
        predicted[result, str(i)] = 1
        lines.append([str(i), "1", offset + anchor, r, a])
        segments.append(bases)
        offset += len(bases)
    # The upstream routine increments .at[channel, sample]. Sparse counters
    # retain all increments without allocating dense auxiliary strand matrices.
    matrices = {name: SimpleNamespace(at=Counter()) for name in ("ID", "simple", "tsb", "complete")}
    with tempfile.TemporaryDirectory() as tmp:
        directory = str(Path(tmp).resolve()) + "/"
        (Path(tmp) / "1.txt").write_bytes("".join(segments).encode("ascii"))
        matrices, skipped, analyzed = catalogue_generator_INDEL_single(
            matrices, lines, "1", directory, directory, [], None, directory, "M08",
            directory, False, "GRCh37", {}, True, True, False, None, False, False,
            {ord(b): ("N", b) for b in "ACGT"}, None, False, False, directory + "log.txt")
        if skipped or analyzed != len(lines) or matrices["ID"].at != predicted:
            differences = set(predicted) ^ set(matrices["ID"].at)
            raise ValueError(f"Upstream discrepancy: {skipped} skipped, {len(differences)} differing keys")
    print(f"{analyzed} exact matched events across {len(labels)} ID83 channels, {skipped} skipped, {excluded} complex exclusions")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--matrix", type=Path, required=True)
    parser.add_argument("--upstream", type=Path)
    args = parser.parse_args()
    check(args.matrix, args.upstream)
