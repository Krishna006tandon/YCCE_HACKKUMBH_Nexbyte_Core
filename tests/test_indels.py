"""ID83 classification, normalization, refitting and optional pinned local integration."""
import json
import math
import os
from pathlib import Path

import numpy as np
import pytest

from engine import indels
from engine.api import analyze_bytes
from engine.ingest import Hg19
from eval.recovery_id83_check import Sequence, fixtures
from eval import recovery_cohort as cohort
from eval.recovery_records import OLD, SOURCES, digest, ROOT


def taxonomy():
    for kind in ("Del", "Ins"):
        for base in ("C", "T"):
            for k in range(6):
                yield f"1:{kind}:{base}:{k}"
        for n in range(2, 6):
            for k in range(6):
                yield f"{n}:{kind}:R:{k}"
    for n in range(2, 6):
        for k in range(1, 6 if n == 5 else n):
            yield f"{n}:Del:M:{k}"


def test_all_83_classes_including_saturation_and_microhomology():
    labels = list(taxonomy())
    assert len(set(labels)) == 83
    for bases, pos, ref, alt, expected in fixtures(labels):
        genome = Sequence(bases)
        key = indels.normalize(dict(chrom="1", pos=pos, ref=ref, alt=alt), genome)
        assert indels.channel(key, genome) == expected


def test_left_shift_and_equivalent_maf_vcf():
    genome = Sequence("GACACACT" + "A"*50)
    def norm(pos, ref, alt, **extra):
        return indels.normalize(dict(chrom="1", pos=pos, ref=ref, alt=alt, **extra), genome)
    deletion = norm(1, "GAC", "G")
    assert norm(4, "ACA", "A") == norm(4, "AC", "-", mafEnd=5) == deletion
    assert indels.channel(deletion, genome) == "2:Del:R:2"
    assert norm(1, "G", "GAC") == norm(3, "-", "AC", mafEnd=4)
    for row in [(1, "TAC", "T"), (1, "GAT", "G"), (1, "GA", "TCG"), (1, "-", "AC"),
                (1, "G", "G" + "C"*51), (1, "G", "<DEL>")]:
        with pytest.raises(ValueError):
            norm(*row)
    with pytest.raises(ValueError):
        norm(1, "GAC", "G", filter="LowQual")


def test_id83_sparse_invalid_and_unavailable(tmp_path, monkeypatch):
    matrix = (["1:Del:T:0", "1:Del:C:0"], ["one", "two"], np.eye(2))
    sparse = indels.fit({"1:Del:T:0": 49}, matrix, 0)
    assert sparse["status"] == "partial" and not sparse["weights"]
    fit = indels.fit({"1:Del:T:0": 90, "1:Del:C:0": 10}, matrix, 2)
    assert fit["status"] == "partial"
    assert [r["fraction"] for r in fit["weights"]] == pytest.approx([.9, .1])
    monkeypatch.setenv("MED03_ID83_FILE", str(tmp_path / "bad"))
    (tmp_path / "bad").write_bytes(b"unverified")
    with pytest.raises(ValueError, match="SHA-256"):
        indels.load_matrix(tmp_path / "bad")
    for build, territory in [("GRCh37", "exome"), ("GRCh38", "genome"), ("GRCh37", None)]:
        result = indels.analyze([dict(ref="CA", alt="C")], dict(genomeBuild=build, territory=territory))
        assert result["status"] == "unavailable" and result["counts"] == []


def test_canonical_duplicates_and_insertion_homopolymer(monkeypatch):
    genome = Sequence("GAAAAAG" + "T"*50)
    genome.close = lambda: None
    monkeypatch.setattr(indels, "Hg19", lambda path: genome)
    monkeypatch.setattr(indels, "load_matrix", lambda path: (["1:Ins:T:5"], ["fixture"], np.ones((1, 1))))
    rows = [dict(chrom="1", pos=1, ref="G", alt="GA"), dict(chrom="1", pos=4, ref="A", alt="AA")]
    result = indels.analyze(rows, dict(genomeBuild="GRCh37", territory="genome"))
    assert result["counts"] == [{"channel": "1:Ins:T:5", "count": 1}]
    assert "Excluded 1" in result["limitations"][0]


@pytest.mark.skipif(not os.environ.get("M08_CACHE_ROOT") or not os.environ.get("MED03_ID83_FILE"),
                    reason="Requires verified local references and original M07 cache")
def test_pinned_deletions_through_both_formats(monkeypatch):
    root = Path(os.environ["M08_CACHE_ROOT"])
    folder = root / "cohort-api-cache" / OLD
    samples, clinical, patients, rows = [cohort._read_cache(folder / (k+".json.gz")) for k in SOURCES]
    pins = json.loads((ROOT / "DATA_MANIFEST.json").read_text())["m07"]["original"]
    for key, contents in zip(SOURCES, (samples, clinical, patients, rows)):
        assert digest(contents) == pins[key]["contentSha256"]
    labels, _ = cohort._label_samples(sorted({r["sampleId"] for r in clinical}), samples, clinical, patients)
    train = set(cohort._stratified_group_split(sorted(labels), {r["sampleId"]: r["patientId"] for r in samples},
                                               labels, cohort.SPLIT_SEED)["train"])
    path = root / "reference/hg19.2bit"
    monkeypatch.setenv("MED03_HG19_2BIT", str(path))
    genome = Hg19(path)
    maf = ["Chromosome\tStart_Position\tEnd_Position\tReference_Allele\tTumor_Seq_Allele2\tTumor_Sample_Barcode"]
    vcf = ["#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO"]
    seen = set()
    try:
        for row in rows:
            chrom, pos, end = row["chr"], row["startPosition"], row["endPosition"]
            ref = row["referenceAllele"]
            if (row["sampleId"] not in train or row["ncbiBuild"] != "GRCh37" or row["variantType"] != "DEL"
                    or row["variantAllele"] != "-" or len(ref) > 50 or end != pos + len(ref) - 1
                    or str(chrom) not in {str(i) for i in range(1, 23)}):
                continue
            if genome.sequence(chrom, pos, end) != ref:
                continue
            anchor = genome.sequence(chrom, pos-1, pos-1)
            event = indels.normalize(dict(chrom=chrom, pos=pos, ref=ref, alt="-", mafEnd=end), genome)
            if event in seen:
                continue
            seen.add(event)
            maf.append(f"{chrom}\t{pos}\t{end}\t{ref}\t-\tSIM")
            vcf.append(f"{chrom}\t{pos-1}\t.\t{anchor}{ref}\t{anchor}\t.\tPASS\t.")
            if len(seen) == 100:
                break
    finally:
        genome.close()
    assert len(seen) == 100
    results = []
    for suffix, lines in (("maf", maf), ("vcf", vcf)):
        raw = ("\n".join(lines)+"\n").encode()
        result = analyze_bytes(raw, "test."+suffix, "SIM", "GRCh37", territory="exome")["result"]
        assert result["inspection"]["indelCount"] == 100 and result["inspection"]["sbsCount"] == 0
        fit = result["signatures"]["indels"]
        assert len(fit["counts"]) == 83 and sum(r["count"] for r in fit["counts"]) == 100
        assert math.isclose(sum(r["fraction"] for r in fit["weights"]), 1)
        assert 0 < fit["reconstructionCosine"] <= 1
        results.append(fit)
    assert results[0] == results[1]


@pytest.mark.skipif(not os.environ.get("MED03_ID83_FILE"), reason="Requires pinned COSMIC v3.4 ID matrix")
def test_exact_synthetic_id_fit_and_channel_order():
    matrix = indels.load_matrix(Path(os.environ["MED03_ID83_FILE"]))
    labels, names, values = matrix
    assert set(labels) == set(taxonomy())
    truth = np.zeros(len(names))
    truth[[0, 5, 7]] = [450, 300, 250]
    # Noiseless algebraic control only. This does not estimate noisy sample performance.
    fit = indels.fit(dict(reversed(list(zip(labels, values @ truth)))), matrix, 0)
    fitted = {row["signature"]: row["estimatedCount"] for row in fit["weights"]}
    assert np.allclose([fitted.get(k, 0) for k in names], truth, atol=1e-6)
