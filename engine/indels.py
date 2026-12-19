"""Conservative ID83 refitting for verified simple GRCh37 indels."""
from collections import Counter
import csv
import hashlib
import io
import os
from pathlib import Path

import numpy as np
from scipy.optimize import nnls

from engine.ingest import Hg19, InputValidationError

FILENAME = "COSMIC_v3.4_ID_GRCh37.txt"
SHA256 = "aa53aafb8a629c8d8df5908df0a9e5d6bda09425a01b0bb37d838f2dc4a20224"
SOURCE = "COSMIC v3.4 ID GRCh37 via SigProfilerAssignment v1.1.5"
BASES = set("ACGT")
MIN_FIT = 50  # Operational abstention rule, not a validated accuracy threshold.


def load_matrix(path):
    raw = path.read_bytes()
    if hashlib.sha256(raw).hexdigest() != SHA256:
        raise ValueError("ID83 matrix SHA-256 mismatch")
    header, *rows = csv.reader(io.StringIO(raw.decode("utf8")), delimiter="\t")
    channels = [r[0] for r in rows]
    matrix = np.array([r[1:] for r in rows], dtype=float)
    if (matrix.shape != (83, 23) or len(set(channels)) != 83 or len(set(header[1:])) != 23
            or not np.isfinite(matrix).all() or (matrix < 0).any()
            or not np.allclose(matrix.sum(axis=0), 1, rtol=0, atol=1e-6)):
        raise ValueError("Invalid ID83 matrix")
    return channels, header[1:], matrix


def normalize(v, genome):
    """Return the leftmost anchor and rotated event. Limit shifts and reject ambiguity."""
    chrom, pos, ref, alt = v["chrom"], v["pos"], v["ref"], v["alt"]
    if not 1 <= max(len(ref), len(alt)) <= 51 or v.get("filter") not in (None, ".", "PASS"):
        raise ValueError("filtered or oversized")
    if "-" in (ref, alt):
        # MAF deletion spans the removed bases. Insertion names the two flanking bases.
        end = v.get("mafEnd")
        if ref == "-" and end == pos + 1:
            kind, motif, anchor = "Ins", alt, pos
        elif alt == "-" and end == pos + len(ref) - 1:
            kind, motif, anchor = "Del", ref, pos - 1
        else:
            raise ValueError("ambiguous MAF coordinates")
    elif (len(ref) != len(alt) and min(len(ref), len(alt)) == 1 and ref[0] == alt[0]
          and "mafEnd" not in v):
        # Only minimal left-padded VCF alleles. Check the shared anchor too.
        if genome.sequence(chrom, pos, pos) != ref[0]:
            raise ValueError("anchor mismatch")
        kind, motif, anchor = ("Del", ref[1:], pos) if len(ref) > 1 else ("Ins", alt[1:], pos)
    else:
        raise ValueError("unsupported allele representation")
    if not 1 <= len(motif) <= 50 or not set(motif) <= BASES:
        raise ValueError("invalid motif")
    if kind == "Del" and genome.sequence(chrom, anchor + 1, anchor + len(motif)) != motif:
        raise ValueError("deleted sequence mismatch")
    for _ in range(101):
        if genome.sequence(chrom, anchor, anchor) != motif[-1]:
            return chrom, anchor, kind, motif
        motif = motif[-1] + motif[:-1]
        anchor -= 1
    raise ValueError("normalization exceeds 100 shifts")


def channel(event, genome):
    """At the leftmost representation all exact copies and partial overlap lie to the right."""
    chrom, anchor, kind, motif = event
    n = len(motif)
    start = anchor + 1 + (n if kind == "Del" else 0)
    right = genome.sequence(chrom, start, start + 5*n - 1)
    repeats = 0
    while repeats < 5 and right.startswith(motif, repeats*n):
        repeats += 1
    if n == 1:
        base = "C" if motif in "CG" else "T"
        return f"1:{kind}:{base}:{repeats}"
    if kind == "Del" and not repeats:
        overlap = 0
        for a, b in zip(motif, right):
            if a != b:
                break
            overlap += 1
        if overlap:
            return f"{min(n, 5)}:Del:M:{min(overlap, 5)}"
    return f"{min(n, 5)}:{kind}:R:{repeats}"


def unavailable(reason):
    return dict(status="unavailable", counts=[], weights=[], limitations=[reason])


def fit(counts, matrix_data, skipped):
    channels, names, matrix = matrix_data
    if not counts or not set(counts).issubset(channels):
        return unavailable("No supported reference-verified ID83 events")
    y = np.array([counts.get(k, 0) for k in channels], dtype=float)
    limits = [f"Excluded {skipped} unsupported, duplicate or unverifiable events"] if skipped else []
    result = dict(status="partial", sourceVersion=SOURCE, limitations=limits, weights=[],
                  counts=[dict(channel=k, count=int(n)) for k, n in zip(channels, y)],
                  method="ID83 context classification", reconstructionCosine=None)
    if y.sum() < MIN_FIT:
        limits.append(f"ID83 counts only. Fewer than {MIN_FIT} verified events, refit withheld")
        return result
    try:
        w, _ = nnls(matrix, y, maxiter=1000)
    except RuntimeError:
        limits.append("ID83 NNLS failed to converge")
        return result
    if not np.isfinite(w).all() or w.sum() <= 0:
        limits.append("ID83 fit has no finite positive activity")
        return result
    fitted = matrix @ w
    result.update(method="ID83 classification and nonnegative least squares across all 23 signatures",
                  status="partial" if skipped else "computed",
                  weights=[dict(signature=k, fraction=float(x/w.sum()), estimatedCount=float(x))
                           for k, x in zip(names, w) if x > 0],
                  reconstructionCosine=float(np.clip(y @ fitted / (np.linalg.norm(y)*np.linalg.norm(fitted)), 0, 1)))
    limits.append("Research-only fit. No exome opportunity correction or validated activity accuracy")
    return result


def is_candidate(v):
    ref, alt = v.get("ref"), v.get("alt")
    return bool(ref and alt and ("-" in (ref, alt) or len(ref) != len(alt)))


def analyze(variants, config):
    rows = [v for v in variants if is_candidate(v)]
    if not rows:
        return unavailable("No indel candidates in this input")
    if config.get("genomeBuild") != "GRCh37" or config.get("territory") not in ("exome", "genome"):
        return unavailable("ID83 requires GRCh37 and declared exome or genome territory")
    data = Path(config.get("dataDir") or os.environ.get("MED03_DATA_DIR", "."))
    try:
        matrix = load_matrix(Path(os.environ.get("MED03_ID83_FILE") or data / FILENAME))
        genome = Hg19(Path(os.environ.get("MED03_HG19_2BIT") or data / "hg19.2bit"))
    except (OSError, ImportError, ValueError):
        return unavailable("ID83 requires the pinned COSMIC ID matrix, hg19.2bit and twobitreader")
    seen, counts = set(), Counter()
    try:
        for v in rows:
            try:
                key = normalize(v, genome)
                if key not in seen:
                    counts[channel(key, genome)] += 1
                    seen.add(key)
            except (InputValidationError, ValueError):
                continue
    finally:
        genome.close()
    if not counts:
        return unavailable(f"No verified ID83 events. Excluded all {len(rows)} unsupported or unverifiable candidates")
    return fit(counts, matrix, len(rows) - sum(counts.values()))
