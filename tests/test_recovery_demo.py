"""Offline M08 controls. The opt-in integration test uses the local M07 data snapshots."""
import csv
import hashlib
import json
import math
import os
from pathlib import Path
from unittest.mock import Mock
import pytest

from engine.api import analyze_bytes
from engine.clones import parse_copy_number_file
from engine.ingest import parse_input
from eval.recovery_demo import SAMPLE, PURITY, MAF, CN, candidates, render, build


def test_candidates_exclude_nontraining_incompatible_and_mismatched_events():
    row = dict(sampleId="train", ncbiBuild="GRCh37", variantType="SNP", chr="1", startPosition=9,
               endPosition=9, referenceAllele="C", variantAllele="G", entrezGeneId=1,
               mutationType="Missense_Mutation", proteinChange="A1G")
    reference = Mock()
    reference.sequence.return_value = "AAAAACAAAAA"
    rows = [row, dict(row, sampleId="test"), dict(row, ncbiBuild="GRCh38"),
            dict(row, referenceAllele="A"), dict(row, proteinChange=""), dict(row, chr="23")]
    assert list(candidates(rows, {"train"}, {"1": "TEST"}, reference)) == [
        ("train", "1", 9, "C", "G", "TEST", 1, "Missense_Mutation", "A1G", "AAAAACAAAAA")]
    reference.sequence.assert_called_with("1", 4, 14)


def test_simulated_sidecar_alignment_and_determinism():
    rows = [(f"donor{i//6}", str(1+i%10), i+10, "C", "T", "TEST", 1, "Missense_Mutation",
             "A1G", "AAAAACAAAAA") for i in range(606)]
    maf, cn, donors = render(rows)
    assert render(reversed(rows)) == (maf, cn, donors)
    assert donors >= 100 and b"donor" not in maf + cn
    annotations = parse_copy_number_file(cn, CN, SAMPLE)
    assert len(annotations) == 600
    for row in csv.DictReader(maf.decode().splitlines(), delimiter="\t"):
        key = (row["Chromosome"], int(row["Start_Position"]), "C", "T")
        total, mult = annotations[key]
        vaf = int(row["t_alt_count"]) / int(row["t_depth"])
        assert round(vaf * (PURITY*total + 2*(1-PURITY)) / (PURITY*mult), 6) in (0.95, 0.5, 0.15)
    with pytest.raises(ValueError):
        render(rows[:599])


@pytest.mark.skipif(not os.environ.get("M08_CACHE_ROOT"), reason="Requires M07 local snapshots")
def test_real_demo_offline(tmp_path, monkeypatch):
    root = Path(os.environ["M08_CACHE_ROOT"])
    data = Path(os.environ["MED03_DATA_DIR"])
    genome = root / "reference/hg19.2bit"
    monkeypatch.setenv("MED03_HG19_2BIT", str(genome))
    build(data, root / "cohort-api-cache", root / "science-m07", genome, tmp_path)
    raw, cn = (tmp_path / MAF).read_bytes(), (tmp_path / CN).read_bytes()
    parsed = parse_input(raw, MAF, SAMPLE, "GRCh37", data_dir=data)
    assert parsed["qc"]["warnings"] == [] and parsed["qc"]["annotationOnly"] == 0
    assert len(parsed["variants"]) == parsed["qc"]["contextualizedSnvs"] == 600
    assert all(v["contextSource"] == "reference" for v in parsed["variants"])
    factors = {"clone-1": 1., "clone-2": 0.9, "clone-3": 1.4}
    for full in (True, False):
        # A second, distinct input keeps one half of the loci and its exact matching rows.
        def subset(content):
            lines = content.splitlines()
            return content if full else b"\n".join(lines[:301]) + b"\n"
        response = analyze_bytes(subset(raw), MAF, SAMPLE, "GRCh37", PURITY, "exome", data,
                                 copy_number_bytes=subset(cn), copy_number_filename=CN,
                                 selection_factors=factors)
        json.dumps(response, allow_nan=False)
        assert response["inputSha256"] == hashlib.sha256(subset(raw)).hexdigest()
        modules = response["result"]
        n = 600 if full else 300
        sig = modules["signatures"]
        assert len(sig["sbs96"]) == 96 and sum(x["count"] for x in sig["sbs96"]) == n
        assert sig["weights"] and 0 < sig["reconstructionCosine"] <= 1
        assert modules["pathways"]["items"] and modules["pathways"]["edges"]
        assert len(modules["clones"]["variantAssignments"]) == n
        nodes = modules["clones"]["nodes"]
        assert [node["prevalence"] for node in nodes] == pytest.approx([0.95, 0.5, 0.15])
        assert all(node["prevalenceType"] == "ccf" for node in nodes)
        series = modules["forecast"]["scenarios"][0]["series"]
        assert series[2]["values"][-1] > series[2]["values"][0]
        for step in range(6):
            assert math.isclose(sum(row["values"][step] for row in series), 1.)
        assert sig["indels"]["status"] == "unavailable"
