"""Degree-normalized Reactome gene-pathway membership propagation."""

from __future__ import annotations

import csv
import os
from functools import lru_cache
from pathlib import Path
from typing import Any


REACTOME_FILENAME = "NCBI2Reactome_Homo_sapiens_All_Levels.txt"
GENE_INFO_FILENAME = "Homo_sapiens_gene_info_taxid9606.tsv"
SOURCE_VERSION = "Reactome current; NCBI2Reactome server Last-Modified 2026-12-15"
MAX_PATHWAYS = 20
MAX_NETWORK_GENES_PER_PATHWAY = 10
_PROPAGATION_WEIGHT = 0.5


class PathwayReferenceError(ValueError):
    """Raised when local Reactome or human gene mapping files are invalid."""


def _normalize_symbol(value: str) -> str:
    return value.strip().upper()


@lru_cache(maxsize=4)
def _load_network(
    data_directory: str,
) -> tuple[
    dict[str, set[str]],
    dict[str, set[str]],
    dict[str, str],
    dict[str, dict[str, str]],
]:
    data_dir = Path(data_directory)
    gene_path = data_dir / GENE_INFO_FILENAME
    reactome_path = data_dir / REACTOME_FILENAME
    if not gene_path.is_file():
        raise PathwayReferenceError(f"Local human gene mapping is missing: {gene_path.name}")
    if not reactome_path.is_file():
        raise PathwayReferenceError(f"Local human Reactome mapping is missing: {reactome_path.name}")

    aliases: dict[str, set[str]] = {}
    official_symbols: dict[str, str] = {}
    with gene_path.open("r", encoding="utf-8-sig", newline="") as gene_file:
        rows = csv.reader(gene_file, delimiter="\t")
        header = next(rows, None)
        if header is None or len(header) < 14:
            raise PathwayReferenceError("NCBI gene_info header is missing or malformed")
        for line_number, row in enumerate(rows, start=2):
            if len(row) != len(header):
                raise PathwayReferenceError(f"NCBI gene_info row {line_number} has the wrong number of columns")
            if row[0] != "9606":
                continue
            gene_id = row[1]
            symbol = row[2]
            if not gene_id.isdigit() or not symbol or symbol == "-":
                continue
            official_symbols[gene_id] = symbol
            candidates = [symbol, row[10], *row[5].split("|")]
            for candidate in candidates:
                normalized = _normalize_symbol(candidate)
                if normalized and normalized != "-":
                    aliases.setdefault(normalized, set()).add(gene_id)

    gene_to_pathways: dict[str, set[str]] = {}
    pathway_to_genes: dict[str, set[str]] = {}
    pathway_metadata: dict[str, dict[str, str]] = {}
    with reactome_path.open("r", encoding="utf-8-sig", newline="") as mapping_file:
        rows = csv.reader(mapping_file, delimiter="\t")
        for line_number, row in enumerate(rows, start=1):
            if len(row) != 6:
                raise PathwayReferenceError(f"Reactome mapping row {line_number} does not have six fields")
            gene_id, pathway_id, url, name, evidence_code, species = row
            if species != "Homo sapiens":
                continue
            if gene_id not in official_symbols or not pathway_id:
                continue
            gene_to_pathways.setdefault(gene_id, set()).add(pathway_id)
            pathway_to_genes.setdefault(pathway_id, set()).add(gene_id)
            pathway_metadata[pathway_id] = {
                "name": name,
                "url": url,
                "evidenceCode": evidence_code,
            }
    if not gene_to_pathways or not pathway_to_genes:
        raise PathwayReferenceError("Reactome reference has no mappable human gene-pathway memberships")
    return aliases, gene_to_pathways, official_symbols, {
        "pathwayToGenes": pathway_to_genes,
        "pathwayMetadata": pathway_metadata,
    }


def _unavailable(limitation: str) -> dict[str, Any]:
    return {
        "status": "unavailable",
        "method": None,
        "sourceVersion": None,
        "limitations": [limitation],
        "items": [],
        "edges": [],
    }


def analyze(variants: list[dict[str, Any]], config: dict[str, Any]) -> dict[str, Any]:
    """Score altered genes on local Reactome memberships, not protein interactions."""
    data_dir = Path(config.get("dataDir") or os.environ.get("MED03_DATA_DIR", ".")).expanduser()
    try:
        aliases, gene_to_pathways, official_symbols, network = _load_network(str(data_dir.resolve()))
    except PathwayReferenceError as error:
        return _unavailable(str(error))

    direct_counts: dict[str, int] = {}
    unmapped_symbols: set[str] = set()
    ambiguous_symbols: set[str] = set()
    for variant in variants:
        symbol = variant.get("gene")
        if not isinstance(symbol, str) or not symbol.strip():
            continue
        normalized = _normalize_symbol(symbol)
        identifiers = aliases.get(normalized, set())
        if len(identifiers) == 1:
            gene_id = next(iter(identifiers))
            direct_counts[gene_id] = direct_counts.get(gene_id, 0) + 1
        elif len(identifiers) > 1:
            ambiguous_symbols.add(symbol)
        else:
            unmapped_symbols.add(symbol)
    if not direct_counts:
        return _unavailable("No input gene symbols uniquely map to verified human NCBI Gene identifiers")

    pathway_to_genes: dict[str, set[str]] = network["pathwayToGenes"]
    pathway_metadata: dict[str, dict[str, str]] = network["pathwayMetadata"]
    gene_degrees = {gene_id: len(pathways) for gene_id, pathways in gene_to_pathways.items()}
    pathway_degrees = {pathway_id: len(genes) for pathway_id, genes in pathway_to_genes.items()}

    def normalized_edge_weight(gene_id: str, pathway_id: str) -> float:
        denominator = gene_degrees[gene_id] * pathway_degrees[pathway_id]
        return 1.0 / (denominator**0.5) if denominator else 0.0

    direct_pathway_scores: dict[str, float] = {}
    # Stable reduction order keeps CLI and API scores identical across hash seeds.
    for gene_id, count in sorted(direct_counts.items()):
        for pathway_id in gene_to_pathways.get(gene_id, ()):
            direct_pathway_scores[pathway_id] = direct_pathway_scores.get(pathway_id, 0.0) + (
                count * normalized_edge_weight(gene_id, pathway_id)
            )

    propagated_gene_scores: dict[str, float] = {}
    for pathway_id, score in sorted(direct_pathway_scores.items()):
        for gene_id in pathway_to_genes.get(pathway_id, ()):
            propagated_gene_scores[gene_id] = propagated_gene_scores.get(gene_id, 0.0) + (
                score * normalized_edge_weight(gene_id, pathway_id)
            )

    propagated_pathway_scores: dict[str, float] = {}
    for gene_id, score in sorted(propagated_gene_scores.items()):
        for pathway_id in gene_to_pathways.get(gene_id, ()):
            propagated_pathway_scores[pathway_id] = propagated_pathway_scores.get(pathway_id, 0.0) + (
                score * normalized_edge_weight(gene_id, pathway_id)
            )

    combined_scores = {
        pathway_id: direct_pathway_scores.get(pathway_id, 0.0)
        + _PROPAGATION_WEIGHT * propagated_pathway_scores.get(pathway_id, 0.0)
        for pathway_id in direct_pathway_scores
    }
    maximum_score = max(combined_scores.values())
    if maximum_score <= 0:
        return _unavailable("No Reactome pathway membership scores could be propagated")
    ranked_pathways = sorted(combined_scores, key=lambda pathway_id: (-combined_scores[pathway_id], pathway_id))
    selected_pathways = ranked_pathways[:MAX_PATHWAYS]
    direct_gene_ids = set(direct_counts)
    items: list[dict[str, Any]] = []
    edges: list[dict[str, Any]] = []
    for pathway_id in selected_pathways:
        pathway_genes = pathway_to_genes[pathway_id]
        direct_gene_list = sorted(
            (official_symbols[gene_id] for gene_id in pathway_genes if gene_id in direct_gene_ids)
        )
        network_gene_ids = sorted(
            (gene_id for gene_id in pathway_genes if gene_id not in direct_gene_ids),
            key=lambda gene_id: (-propagated_gene_scores.get(gene_id, 0.0), official_symbols[gene_id], gene_id),
        )
        network_genes = [
            official_symbols[gene_id]
            for gene_id in network_gene_ids[:MAX_NETWORK_GENES_PER_PATHWAY]
            if propagated_gene_scores.get(gene_id, 0.0) > 0
        ]
        metadata = pathway_metadata[pathway_id]
        items.append(
            {
                "id": pathway_id,
                "name": metadata["name"],
                "score": combined_scores[pathway_id] / maximum_score,
                "directGenes": direct_gene_list,
                "networkGenes": network_genes,
                "evidenceUrl": metadata["url"],
            }
        )
        edge_gene_ids = direct_gene_ids.intersection(pathway_genes)
        edge_gene_ids.update(
            gene_id
            for gene_id in network_gene_ids[:MAX_NETWORK_GENES_PER_PATHWAY]
            if propagated_gene_scores.get(gene_id, 0.0) > 0
        )
        for gene_id in sorted(edge_gene_ids):
            edges.append(
                {
                    "source": official_symbols[gene_id],
                    "target": pathway_id,
                    "weight": normalized_edge_weight(gene_id, pathway_id),
                    "sourceVersion": SOURCE_VERSION,
                }
            )

    limitations = [
        "Scores use degree-normalized Reactome gene-pathway membership propagation only; no STRING or protein-interaction graph was used.",
        "Pathway associations are research scores, not causal or clinical claims.",
    ]
    if unmapped_symbols:
        limitations.append(f"{len(unmapped_symbols)} input gene symbols did not map to NCBI Gene")
    if ambiguous_symbols:
        limitations.append(f"{len(ambiguous_symbols)} input gene symbols had ambiguous NCBI Gene mappings")
    return {
        "status": "partial" if unmapped_symbols or ambiguous_symbols else "computed",
        "method": "two-hop degree-normalized Reactome gene-pathway membership propagation",
        "sourceVersion": SOURCE_VERSION,
        "limitations": limitations,
        "items": items,
        "edges": edges,
    }
