"""Validated local MAF and VCF ingestion."""

from __future__ import annotations

import csv
import hashlib
from functools import lru_cache
import io
import os
import re
from pathlib import Path
from typing import Any


MAX_INPUT_BYTES = 25 * 1024 * 1024
_BUILDS = {
    "37": "GRCh37",
    "GRCH37": "GRCh37",
    "HG19": "GRCh37",
    "38": "GRCh38",
    "GRCH38": "GRCh38",
    "HG38": "GRCh38",
}
_BASES = frozenset("ACGT")


class InputValidationError(ValueError):
    """Raised when an input cannot be interpreted without guessing."""


def _normalize_build(value: str | None) -> str | None:
    if value is None or not value.strip():
        return None
    normalized = _BUILDS.get(value.strip().upper())
    if normalized is None:
        raise InputValidationError(f"Unsupported genome build: {value.strip()}")
    return normalized


def _chromosome(value: str) -> str:
    chromosome = value.strip()
    if chromosome.lower().startswith("chr"):
        chromosome = chromosome[3:]
    return chromosome


def _parse_integer(value: str | None, field: str) -> int | None:
    if value is None or value.strip() in {"", ".", "NA", "N/A"}:
        return None
    try:
        parsed = int(value)
    except ValueError:
        raise InputValidationError(f"Invalid integer in {field}") from None
    if parsed < 0:
        raise InputValidationError(f"Negative value in {field}")
    return parsed


def _parse_fraction(value: str | None, field: str) -> float | None:
    if value is None or value.strip() in {"", ".", "NA", "N/A"}:
        return None
    try:
        parsed = float(value)
    except ValueError:
        raise InputValidationError(f"Invalid fraction in {field}") from None
    if not 0 <= parsed <= 1:
        raise InputValidationError(f"Fraction outside [0, 1] in {field}")
    return parsed


def _context_from_sequence(value: str, ref: str) -> str | None:
    sequence = value.strip().upper()
    if len(sequence) not in {3, 11} or len(sequence) % 2 == 0:
        return None
    if any(base not in _BASES for base in sequence) or sequence[len(sequence) // 2] != ref:
        return None
    if len(sequence) == 11:
        center = len(sequence) // 2
        sequence = sequence[center - 1 : center + 2]
    return sequence


class _IndexedFasta:
    """Small random-access reader for an uncompressed FASTA with a .fai index."""

    def __init__(self, path: Path) -> None:
        self.path = path
        self.index_path = Path(f"{path}.fai")
        if not path.is_file() or not self.index_path.is_file():
            raise InputValidationError(f"Indexed reference unavailable: {path.name} and {self.index_path.name} are required")
        self.entries: dict[str, tuple[int, int, int, int]] = {}
        with self.index_path.open("r", encoding="ascii") as index_file:
            for line_number, line in enumerate(index_file, start=1):
                fields = line.rstrip("\n").split("\t")
                if len(fields) < 5:
                    raise InputValidationError(f"Invalid FASTA index row {line_number}")
                try:
                    self.entries[fields[0]] = tuple(int(value) for value in fields[1:5])  # type: ignore[assignment]
                except ValueError:
                    raise InputValidationError(f"Invalid FASTA index coordinates on row {line_number}") from None
        if not self.entries:
            raise InputValidationError("FASTA index has no contigs")

    def _entry(self, chromosome: str) -> tuple[str, tuple[int, int, int, int]]:
        candidates = (chromosome, f"chr{chromosome}", chromosome.removeprefix("chr"))
        for candidate in candidates:
            if candidate in self.entries:
                return candidate, self.entries[candidate]
        raise InputValidationError(f"Chromosome {chromosome} is absent from the indexed reference")

    def sequence(self, chromosome: str, start: int, end: int) -> str:
        contig, (length, offset, line_bases, line_width) = self._entry(chromosome)
        if start < 1 or end > length or start > end:
            raise InputValidationError(f"Reference context outside contig {contig}")
        sequence = bytearray()
        with self.path.open("rb") as fasta:
            for position in range(start, end + 1):
                zero_based = position - 1
                byte_offset = offset + (zero_based // line_bases) * line_width + zero_based % line_bases
                fasta.seek(byte_offset)
                base = fasta.read(1)
                if not base:
                    raise InputValidationError(f"Truncated FASTA sequence at {contig}:{position}")
                sequence.extend(base)
        try:
            return sequence.decode("ascii").upper()
        except UnicodeDecodeError:
            raise InputValidationError("Reference FASTA contains non-ASCII sequence") from None


HG19_SHA256 = "28d6940801379bf32420e38eb511a3040563df8111fcf256f0f2bcdae2e04a56"


@lru_cache(maxsize=2)
def _verified_digest(path: Path, size: int, modified_ns: int, inode: int) -> str:
    # Cache verification only. Each request needs an independent seekable handle.
    with path.open("rb") as source:
        return hashlib.file_digest(source, "sha256").hexdigest()


class Hg19:
    """Pinned UCSC two-bit reader with 1-based inclusive coordinates."""

    def __init__(self, path: Path):
        path = path.resolve()
        stat = path.stat()
        if _verified_digest(path, stat.st_size, stat.st_mtime_ns, stat.st_ino) != HG19_SHA256:
            raise InputValidationError("hg19.2bit SHA-256 mismatch")
        from twobitreader import TwoBitFile
        self.genome = TwoBitFile(str(path))

    def sequence(self, chromosome: str, start: int, end: int) -> str:
        chrom = _chromosome(chromosome).upper()
        if not re.fullmatch(r"[1-9]|1[0-9]|2[0-2]|X|Y", chrom):
            raise InputValidationError("Unsupported hg19 chromosome")
        contig = self.genome["chr" + chrom]
        if not 1 <= start <= end <= len(contig):
            raise InputValidationError("Outside hg19 chromosome")
        bases = str(contig[start - 1:end]).upper()
        if len(bases) != end - start + 1 or not set(bases) <= _BASES:
            raise InputValidationError("Ambiguous hg19 sequence")
        return bases

    def close(self):
        self.genome.close()


def _reference_for_build(build: str | None, data_dir: Path) -> _IndexedFasta | Hg19 | None:
    if build is None:
        return None
    candidates = {
        "GRCh37": ("GRCh37.fa", "GRCh37.fasta", "hg19.fa", "hg19.fasta"),
        "GRCh38": ("GRCh38.fa", "GRCh38.fasta", "hg38.fa", "hg38.fasta"),
    }[build]
    for candidate in candidates:
        path = data_dir / candidate
        if path.exists() or Path(f"{path}.fai").exists():
            return _IndexedFasta(path)
    if build == "GRCh37":
        path = Path(os.environ.get("MED03_HG19_2BIT") or data_dir / "hg19.2bit")
        if path.is_file():
            return Hg19(path)
    return None


def _infer_build(text: str, suffix: str) -> str | None:
    if suffix == ".vcf":
        for line in text.splitlines():
            if line.startswith("##reference="):
                token = line.split("=", 1)[1]
                match = re.search(r"(?:GRCh)?(37|38)|hg(19|38)", token, re.IGNORECASE)
                if match:
                    return _normalize_build(match.group(0))
        return None

    reader = csv.reader(io.StringIO(text), delimiter="\t")
    header_row: list[str] | None = None
    builds: set[str] = set()
    for row in reader:
        if not row or not any(field.strip() for field in row) or row[0].startswith("#"):
            continue
        if header_row is None:
            header_row = row
            continue
        header = {name.strip().lower(): index for index, name in enumerate(header_row)}
        build_col = _maf_column(header, ("NCBI_Build", "Genome_Build", "Build"))
        if build_col is None:
            return None
        if build_col < len(row) and row[build_col].strip() not in {"", "-", "."}:
            row_build = _normalize_build(row[build_col])
            if row_build:
                builds.add(row_build)
    if len(builds) > 1:
        raise InputValidationError("MAF contains records from multiple genome builds")
    return next(iter(builds), None)


def _unique_warning(warnings: list[str], warning: str) -> None:
    if warning not in warnings:
        warnings.append(warning)


def _base_variant(
    chrom: str,
    pos: int,
    ref: str,
    alt: str,
    sample_id: str,
    gene: str | None,
    protein_change: str | None,
    consequence: str | None,
    filter_value: str | None,
    alt_count: int | None,
    depth: int | None,
    vaf: float | None,
) -> dict[str, Any]:
    return {
        "id": f"{chrom}:{pos}:{ref}>{alt}",
        "chrom": chrom,
        "pos": pos,
        "ref": ref,
        "alt": alt,
        "gene": gene or None,
        "proteinChange": protein_change or None,
        "consequence": consequence or None,
        "context": None,
        "vaf": vaf,
        "altCount": alt_count,
        "depth": depth,
        "totalCopyNumber": None,
        "multiplicity": None,
        "filter": filter_value or None,
        "sampleId": sample_id,
    }


def _maf_column(header: dict[str, int], aliases: tuple[str, ...]) -> int | None:
    for alias in aliases:
        if alias.lower() in header:
            return header[alias.lower()]
    return None


def _parse_maf(
    text: str,
    sample_id: str | None,
    build: str | None,
    reference: _IndexedFasta | Hg19 | None,
    warnings: list[str],
) -> tuple[str, str | None, list[dict[str, Any]], dict[str, int]]:
    reader = csv.reader(io.StringIO(text), delimiter="\t")
    header_row: list[str] | None = None
    rows: list[tuple[int, list[str]]] = []
    for line_number, row in enumerate(reader, start=1):
        if not row or not any(field.strip() for field in row) or row[0].startswith("#"):
            continue
        if header_row is None:
            header_row = row
            continue
        rows.append((line_number, row))
    if header_row is None:
        raise InputValidationError("MAF header is missing")

    header = {name.strip().lower(): index for index, name in enumerate(header_row)}
    required = {
        "chrom": _maf_column(header, ("Chromosome",)),
        "pos": _maf_column(header, ("Start_Position",)),
        "ref": _maf_column(header, ("Reference_Allele",)),
        "alt": _maf_column(header, ("Tumor_Seq_Allele2",)),
    }
    missing = [key for key, index in required.items() if index is None]
    if missing:
        raise InputValidationError(f"MAF is missing required columns: {', '.join(missing)}")
    end_col = _maf_column(header, ("End_Position",))
    sample_col = _maf_column(header, ("Tumor_Sample_Barcode",))
    gene_col = _maf_column(header, ("Hugo_Symbol", "Gene"))
    context_col = _maf_column(header, ("CONTEXT", "Reference_Context"))
    build_col = _maf_column(header, ("NCBI_Build", "Genome_Build", "Build"))
    protein_col = _maf_column(header, ("HGVSp_Short", "Protein_Change", "HGVSp"))
    consequence_col = _maf_column(header, ("Variant_Classification", "Consequence"))
    ref_count_col = _maf_column(header, ("t_ref_count", "Tumor_Ref_Count"))
    alt_count_col = _maf_column(header, ("t_alt_count", "Tumor_Alt_Count"))
    depth_col = _maf_column(header, ("t_depth", "Tumor_Depth"))
    vaf_col = _maf_column(header, ("i_TumorVAF_WU", "t_vaf", "Tumor_VAF"))

    row_builds: set[str] = set()
    for _, row in rows:
        if build_col is not None and build_col < len(row):
            value = row[build_col].strip()
            if value and value not in {"-", "."}:
                row_builds.add(_normalize_build(value) or "")
    if len(row_builds) > 1:
        raise InputValidationError("MAF contains records from multiple genome builds")
    row_build = next(iter(row_builds), None)
    if build and row_build and build != row_build:
        raise InputValidationError(f"Input build {build} conflicts with MAF build {row_build}")
    resolved_build = build or row_build

    samples = {
        row[sample_col].strip()
        for _, row in rows
        if sample_col is not None and sample_col < len(row) and row[sample_col].strip()
    }
    if sample_id is None:
        if len(samples) != 1:
            raise InputValidationError("Select a sample explicitly for a multi-sample MAF")
        sample_id = next(iter(samples))
    if samples and sample_id not in samples:
        raise InputValidationError(f"Selected sample {sample_id} is absent from the MAF")
    if sample_col is None:
        _unique_warning(warnings, "MAF has no tumor sample barcode; sample identity is caller-supplied")

    variants: list[dict[str, Any]] = []
    skipped = 0
    contextualized = 0
    seen: set[str] = set()
    for line_number, row in rows:
        if sample_col is not None and (sample_col >= len(row) or row[sample_col].strip() != sample_id):
            continue
        try:
            values = {key: row[index].strip() if index is not None and index < len(row) else "" for key, index in required.items()}
            chrom = _chromosome(values["chrom"])
            pos = int(values["pos"])
            ref = values["ref"].upper()
            alt = values["alt"].upper()
            if not chrom or pos < 1 or not ref or not alt or alt in {".", "*"}:
                raise InputValidationError("missing or invalid locus/alleles")
            ref_count = _parse_integer(row[ref_count_col] if ref_count_col is not None and ref_count_col < len(row) else None, "t_ref_count")
            alt_count = _parse_integer(row[alt_count_col] if alt_count_col is not None and alt_count_col < len(row) else None, "t_alt_count")
            depth = _parse_integer(row[depth_col] if depth_col is not None and depth_col < len(row) else None, "t_depth")
            if alt_count is not None and ref_count is not None and alt_count + ref_count > 0:
                vaf = alt_count / (alt_count + ref_count)
                if depth is None:
                    depth = alt_count + ref_count
            else:
                vaf = _parse_fraction(row[vaf_col] if vaf_col is not None and vaf_col < len(row) else None, "tumor VAF")
            variant = _base_variant(
                chrom,
                pos,
                ref,
                alt,
                sample_id,
                row[gene_col].strip() if gene_col is not None and gene_col < len(row) else None,
                row[protein_col].strip() if protein_col is not None and protein_col < len(row) else None,
                row[consequence_col].strip() if consequence_col is not None and consequence_col < len(row) else None,
                None,
                alt_count,
                depth,
                vaf,
            )
            if variant["id"] in seen:
                raise InputValidationError("duplicate locus/allele")
            seen.add(variant["id"])
            if "-" in (ref, alt) or len(ref) != len(alt):
                end = row[end_col].strip() if end_col is not None and end_col < len(row) else ""
                variant["mafEnd"] = int(end) if end.isascii() and end.isdigit() and len(end) <= 10 else None
            context_value = row[context_col] if context_col is not None and context_col < len(row) else ""
            context = _context_from_sequence(context_value, ref) if ref in _BASES and alt in _BASES else None
            if context_value and context is None:
                _unique_warning(warnings, f"MAF context failed base/length validation at line {line_number}")
            if reference is not None and ref in _BASES and alt in _BASES:
                try:
                    sequence = reference.sequence(chrom, pos - 1, pos + 1)
                    if sequence[1] != ref:
                        skipped += 1
                        _unique_warning(warnings, f"Reference allele mismatch; skipped MAF record at {chrom}:{pos}")
                        continue
                    if context and context != sequence:
                        _unique_warning(warnings, "MAF annotation disagrees with reference, using reference")
                    context = sequence
                    variant["contextSource"] = "reference"
                except InputValidationError as error:
                    _unique_warning(warnings, f"Reference context unavailable on {chrom} ({error})")
            variant["context"] = context
            if context is not None:
                contextualized += 1
            variants.append(variant)
        except InputValidationError as error:
            skipped += 1
            _unique_warning(warnings, f"Skipped MAF record at line {line_number}: {error}")
        except ValueError:
            skipped += 1
            _unique_warning(warnings, f"Skipped MAF record at line {line_number}: invalid coordinate")
    if not variants:
        raise InputValidationError("No valid variants found for the selected sample")
    if context_col is None and reference is None:
        _unique_warning(warnings, "MAF lacks annotated context and no matching indexed reference is available")
    return sample_id, resolved_build, variants, {
        "inputRecords": len(rows),
        "parsedRecords": len(variants),
        "skippedRecords": skipped,
        "contextualizedSnvs": contextualized,
    }


def _parse_vcf(
    text: str,
    sample_id: str | None,
    build: str | None,
    reference: _IndexedFasta | Hg19 | None,
    warnings: list[str],
) -> tuple[str, str | None, list[dict[str, Any]], dict[str, int]]:
    header_samples: list[str] = []
    records: list[tuple[int, list[str]]] = []
    vcf_reference_build: str | None = None
    for line_number, line in enumerate(text.splitlines(), start=1):
        if line.startswith("##reference="):
            token = line.split("=", 1)[1]
            match = re.search(r"(?:GRCh)?(37|38)|hg(19|38)", token, re.IGNORECASE)
            if match:
                build_token = match.group(0)
                declared = _normalize_build(build_token)
                if vcf_reference_build and declared != vcf_reference_build:
                    raise InputValidationError("VCF contains conflicting reference builds")
                vcf_reference_build = declared
        if line.startswith("#CHROM"):
            columns = line.split("\t")
            if len(columns) < 8:
                raise InputValidationError("VCF column header has fewer than 8 columns")
            header_samples = columns[9:] if len(columns) > 9 else []
            continue
        if line.startswith("#") or not line.strip():
            continue
        records.append((line_number, line.split("\t")))
    if not any(line.startswith("#CHROM") for line in text.splitlines()):
        raise InputValidationError("VCF #CHROM header is missing")
    if build and vcf_reference_build and build != vcf_reference_build:
        raise InputValidationError(f"Input build {build} conflicts with VCF reference {vcf_reference_build}")
    resolved_build = build or vcf_reference_build
    if header_samples:
        if sample_id is None:
            if len(header_samples) != 1:
                raise InputValidationError("Select a sample explicitly for a multi-sample VCF")
            sample_id = header_samples[0]
        if sample_id not in header_samples:
            raise InputValidationError(f"Selected sample {sample_id} is absent from the VCF")
        sample_index = header_samples.index(sample_id)
    else:
        sample_index = -1
        if sample_id is None:
            raise InputValidationError("VCF without sample columns requires an explicit sample identifier")

    variants: list[dict[str, Any]] = []
    skipped = 0
    contextualized = 0
    seen: set[str] = set()
    for line_number, fields in records:
        if len(fields) < 8:
            skipped += 1
            _unique_warning(warnings, f"Skipped malformed VCF record at line {line_number}")
            continue
        chrom, pos_text, _, ref_value, alt_value, _, filter_value, info = fields[:8]
        chrom = _chromosome(chrom)
        try:
            pos = int(pos_text)
            if pos < 1:
                raise ValueError
        except ValueError:
            skipped += 1
            _unique_warning(warnings, f"Skipped VCF record with invalid position at line {line_number}")
            continue
        ref = ref_value.upper()
        alts = alt_value.upper().split(",")
        if not ref or any(not alt or alt in {".", "*"} for alt in alts):
            skipped += 1
            _unique_warning(warnings, f"Skipped VCF record with invalid alleles at line {line_number}")
            continue
        info_values = {}
        for item in info.split(";"):
            if "=" in item:
                key, value = item.split("=", 1)
                info_values[key] = value
        format_keys: list[str] = []
        sample_values: list[str] = []
        if sample_index >= 0:
            if len(fields) <= 9 + sample_index:
                skipped += 1
                _unique_warning(warnings, f"Skipped VCF record missing selected sample at line {line_number}")
                continue
            format_keys = fields[8].split(":") if len(fields) > 8 else []
            sample_values = fields[9 + sample_index].split(":")
        sample_fields = {
            key: sample_values[index] if index < len(sample_values) else ""
            for index, key in enumerate(format_keys)
        }
        genotype = sample_fields.get("GT", "")
        genotype_indices: set[int] = set()
        if genotype and genotype not in {".", "./.", ".|."}:
            for allele in re.split(r"[/|]", genotype):
                if allele.isdigit() and int(allele) > 0:
                    genotype_indices.add(int(allele))
        ad_values = sample_fields.get("AD", "").split(",")
        af_values = sample_fields.get("AF", "").split(",")
        dp_text = sample_fields.get("DP")
        try:
            dp = _parse_integer(dp_text, "FORMAT/DP")
        except InputValidationError:
            dp = None
            _unique_warning(warnings, f"Invalid FORMAT/DP at VCF line {line_number}")

        for alt_index, alt in enumerate(alts, start=1):
            if genotype and genotype not in {".", "./.", ".|."} and alt_index not in genotype_indices:
                continue
            alt_count: int | None = None
            depth = dp
            vaf: float | None = None
            if len(ad_values) > alt_index:
                try:
                    parsed_ad = [_parse_integer(value, "FORMAT/AD") for value in ad_values]
                    alt_count = parsed_ad[alt_index]
                    ad_depth = sum(value for value in parsed_ad if value is not None)
                    if depth is None:
                        depth = ad_depth
                    if ad_depth > 0 and alt_count is not None:
                        vaf = alt_count / ad_depth
                except InputValidationError:
                    _unique_warning(warnings, f"Invalid FORMAT/AD at VCF line {line_number}")
            if vaf is None and len(af_values) >= len(alts):
                try:
                    vaf = _parse_fraction(af_values[alt_index - 1], "FORMAT/AF")
                except InputValidationError:
                    _unique_warning(warnings, f"Invalid FORMAT/AF at VCF line {line_number}")
            has_called_genotype = genotype and genotype not in {".", "./.", ".|."}
            if not has_called_genotype and (
                (alt_count is not None and alt_count == 0) or (alt_count is None and vaf == 0)
            ):
                skipped += 1
                continue
            variant = _base_variant(
                chrom,
                pos,
                ref,
                alt,
                sample_id or "",
                info_values.get("GENE") or info_values.get("SYMBOL"),
                info_values.get("HGVSP") or info_values.get("PROTEIN_CHANGE"),
                info_values.get("CONSEQUENCE"),
                filter_value,
                alt_count,
                depth,
                vaf,
            )
            if variant["id"] in seen:
                skipped += 1
                _unique_warning(warnings, f"Skipped duplicate VCF locus/allele at {variant['id']}")
                continue
            seen.add(variant["id"])
            if len(ref) == len(alt) == 1 and reference is not None:
                try:
                    sequence = reference.sequence(chrom, pos - 1, pos + 1)
                except InputValidationError as error:
                    _unique_warning(warnings, f"Reference context unavailable on {chrom} ({error})")
                    sequence = None
                if sequence is not None and sequence[1] != ref:
                    skipped += 1
                    _unique_warning(warnings, f"Reference allele mismatch; skipped VCF record at {chrom}:{pos}")
                    continue
                variant["context"] = sequence
                if sequence is not None:
                    variant["contextSource"] = "reference"
                contextualized += sequence is not None
            if len(ref) == len(alt) == 1 and variant["context"] is None:
                context_value = info_values.get("CTX") or info_values.get("CONTEXT")
                if context_value:
                    context = _context_from_sequence(context_value, ref)
                    if context is None:
                        _unique_warning(warnings, f"VCF context failed base/length validation at line {line_number}")
                    else:
                        variant["context"] = context
                        contextualized += 1
            variants.append(variant)
        if "AF" in info_values and not ({"AD", "AF"} & sample_fields.keys()):
            _unique_warning(warnings, "INFO/AF was not treated as tumor VAF; use sample FORMAT/AD or FORMAT/AF")
    if not variants:
        raise InputValidationError("No valid variants found for the selected sample")
    if reference is None and not any(variant["context"] for variant in variants):
        _unique_warning(warnings, "VCF has no per-variant context and no matching indexed reference is available")
    return sample_id or "", resolved_build, variants, {
        "inputRecords": len(records),
        "parsedRecords": len(variants),
        "skippedRecords": skipped,
        "contextualizedSnvs": contextualized,
    }


def parse_input(
    raw_bytes: bytes,
    filename: str,
    sample_id: str | None,
    genome_build: str | None = None,
    optional_copy_number: bytes | None = None,
    data_dir: str | Path | None = None,
) -> dict[str, Any]:
    """Parse one selected sample from an uploaded MAF or VCF byte string.

    Context comes only from validated input annotation or a matching local,
    indexed reference. No network access or inferred read counts are used.
    """
    if optional_copy_number is not None:
        raise InputValidationError("Copy-number input is not supported until its local schema is defined")
    if not isinstance(raw_bytes, bytes) or not raw_bytes:
        raise InputValidationError("Input file is empty")
    if len(raw_bytes) > MAX_INPUT_BYTES:
        raise InputValidationError("Input exceeds the 25 MiB limit")
    normalized_build = _normalize_build(genome_build)
    try:
        text = raw_bytes.decode("utf-8-sig")
    except UnicodeDecodeError:
        raise InputValidationError("Input must be UTF-8 text") from None
    suffix = Path(filename).suffix.lower()
    if suffix not in {".maf", ".vcf"}:
        raise InputValidationError("Only .maf and .vcf files are supported")
    warnings: list[str] = []
    reference_dir = Path(data_dir or os.environ.get("MED03_DATA_DIR", ".")).expanduser()
    reference_build = normalized_build or _infer_build(text, suffix)
    try:
        reference = _reference_for_build(reference_build, reference_dir)
    except (ImportError, OSError, InputValidationError) as error:
        reference = None
        _unique_warning(warnings, f"Local reference unavailable ({type(error).__name__}), check index, digest and reader")
    try:
        if suffix == ".maf":
            selected_sample, resolved_build, variants, qc = _parse_maf(
                text, sample_id, normalized_build, reference, warnings
            )
            if resolved_build and reference is None and not any(variant["context"] for variant in variants):
                _unique_warning(warnings, f"No indexed {resolved_build} reference is available for context extraction")
            input_format = "maf"
        else:
            selected_sample, resolved_build, variants, qc = _parse_vcf(
                text, sample_id, normalized_build, reference, warnings
            )
            if resolved_build and reference is None and not any(variant["context"] for variant in variants):
                _unique_warning(warnings, f"No indexed {resolved_build} reference is available for context extraction")
            input_format = "vcf"
    finally:
        if isinstance(reference, Hg19):
            reference.close()
    annotated = sum(1 for v in variants if v["context"] and v.get("contextSource") != "reference")
    if annotated:
        _unique_warning(warnings, f"{annotated} annotation-only contexts checked against input REF but not local sequence")
    return {
        "sampleId": selected_sample,
        "genomeBuild": resolved_build,
        "variants": variants,
        "qc": {
            "format": input_format,
            "annotationOnly": annotated,
            **qc,
            "warnings": warnings,
        },
    }
