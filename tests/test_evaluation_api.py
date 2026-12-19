import json

from engine import api


def test_reviewed_aggregate_endpoint_is_identical_to_m07():
    result = api.evaluation()
    assert result["sourceCommit"] == "35f695ff3f87341d559ce6eafca5a2de03ed15e3"
    for name in ("lift", "stress", "unseen"):
        assert result[name] == json.loads((api._AGGREGATES / (name+".json")).read_bytes())
    assert result["lift"]["split"]["additional"]["n"] == 646
    assert result["lift"]["split"]["exploratory"]["n"] == 50
    assert result["stress"]["syntheticOnly"] and result["unseen"]["syntheticOnly"]


def test_missing_or_changed_aggregate_abstains_without_echoing_file(monkeypatch, tmp_path):
    original = api._AGGREGATES
    monkeypatch.setattr(api, "_AGGREGATES", tmp_path)
    assert api.evaluation().status_code == 503
    for name in api._AGGREGATE_SHA:
        file = name+".json"
        raw = (original / file).read_text().replace("\n", "\r\n").encode()
        (tmp_path / file).write_bytes(raw)
    assert api.evaluation()["status"] == "computed"
    (tmp_path / "unseen.json").write_text('{"sampleId":"sensitive"}')
    result = api.evaluation()
    assert result.status_code == 503
    assert b"sensitive" not in result.body and b"lift" not in result.body
