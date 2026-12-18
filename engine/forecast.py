"""Deterministic, user-assumption-driven relative clonal scenarios."""

from __future__ import annotations

import math
from typing import Any


def analyze(
    clone_result: dict[str, Any],
    evidence_result: dict[str, Any],
    config: dict[str, Any],
) -> dict[str, Any]:
    del evidence_result
    factors = config.get("selectionFactors")
    nodes = clone_result.get("nodes", [])
    if clone_result.get("status") == "unavailable" or not nodes:
        return {
            "status": "unavailable",
            "method": None,
            "limitations": ["A measured clone result is required before simulating relative fractions."],
            "assumptions": [],
            "scenarios": [],
        }
    if not isinstance(factors, dict) or not factors:
        return {
            "status": "unavailable",
            "method": None,
            "limitations": ["Enter at least one explicit clone-specific selection factor to run a scenario."],
            "assumptions": [],
            "scenarios": [],
        }
    clone_ids = {node["id"] for node in nodes}
    unknown = sorted(set(factors) - clone_ids)
    if unknown:
        return {
            "status": "unavailable",
            "method": None,
            "limitations": ["Selection factors reference unknown clone IDs: " + ", ".join(unknown)],
            "assumptions": [],
            "scenarios": [],
        }
    numeric_factors: dict[str, float] = {}
    for clone_id, factor in factors.items():
        if (
            not isinstance(factor, (int, float))
            or not math.isfinite(factor)
            or factor <= 0
            or factor > 10
        ):
            return {
                "status": "unavailable",
                "method": None,
                "limitations": [
                    f"Selection factor for {clone_id} must be a finite number in (0, 10]."
                ],
                "assumptions": [],
                "scenarios": [],
            }
        numeric_factors[clone_id] = float(factor)

    raw = [float(node["prevalence"]) for node in nodes]
    if any(not math.isfinite(value) or value < 0 for value in raw) or sum(raw) <= 0:
        return {
            "status": "unavailable",
            "method": None,
            "limitations": ["Clone fractions cannot be normalized into positive finite relative fractions."],
            "assumptions": [],
            "scenarios": [],
        }
    total = sum(raw)
    initial = [value / total for value in raw]
    timepoints = [0, 1, 2, 3, 4, 5]
    series = [{"cloneId": node["id"], "values": []} for node in nodes]
    for timepoint in timepoints:
        weights = [
            fraction * math.exp(
                timepoint * math.log(numeric_factors.get(node["id"], 1.0))
            )
            for node, fraction in zip(nodes, initial)
        ]
        denominator = sum(weights)
        for index, weight in enumerate(weights):
            series[index]["values"].append(weight / denominator)
    for position in range(len(timepoints)):
        if not math.isclose(
            sum(row["values"][position] for row in series), 1.0, rel_tol=0.0, abs_tol=1e-10
        ):
            raise ArithmeticError("Scenario fractions failed normalization")

    assumptions = [
        "Relative selection factors are user-defined hypothetical multipliers per arbitrary time step, not drug effects.",
        "Unspecified clone factors are held at 1.0; populations are normalized exclusive relative fractions.",
        "Starting proportions are normalized measured cluster fractions; VAF proxies or nested CCF clusters are not absolute cell fractions.",
        "The scenario is a deterministic illustration, not a clinical prediction or treatment recommendation.",
    ]
    return {
        "status": "partial",
        "method": "deterministic relative-fitness update with per-step normalization",
        "limitations": [
            "No longitudinal measurements or validated drug-response model are used."
        ],
        "assumptions": assumptions,
        "scenarios": [
            {
                "name": "User-defined differential selection",
                "timepoints": timepoints,
                "series": series,
                "units": "relative_fraction",
                "assumptions": assumptions,
            }
        ],
    }
