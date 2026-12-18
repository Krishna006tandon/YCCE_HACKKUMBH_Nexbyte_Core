"""Offline command-line access to the exact local API analysis pipeline."""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from engine.api import analyze_bytes
from engine.ingest import MAX_INPUT_BYTES, InputValidationError


def _analyze(args: argparse.Namespace) -> int:
    input_path = args.input
    if not input_path.is_file():
        print(f"Input file does not exist: {input_path}", file=sys.stderr)
        return 2
    if input_path.stat().st_size > MAX_INPUT_BYTES:
        print("Input exceeds the 25 MiB limit", file=sys.stderr)
        return 2
    copy_number_path = args.copy_number
    if copy_number_path is not None and (
        not copy_number_path.is_file()
        or copy_number_path.stat().st_size > MAX_INPUT_BYTES
    ):
        print("Copy-number sidecar is missing or exceeds the 25 MiB limit", file=sys.stderr)
        return 2
    selection_factors: dict[str, float] = {}
    try:
        for item in args.selection_factor:
            clone_id, raw_factor = item.split("=", 1)
            if not clone_id.strip() or clone_id.strip() in selection_factors:
                raise ValueError
            selection_factors[clone_id.strip()] = float(raw_factor)
    except ValueError:
        print("Selection factors must use unique CLONE_ID=NUMBER values", file=sys.stderr)
        return 2
    try:
        raw_bytes = input_path.read_bytes()
        result = analyze_bytes(
            raw_bytes,
            input_path.name,
            args.sample,
            args.build,
            args.purity,
            args.territory,
            args.data_dir,
            run_id="local-cli",
            copy_number_bytes=copy_number_path.read_bytes() if copy_number_path else None,
            copy_number_filename=copy_number_path.name if copy_number_path else None,
            disease_context=args.disease,
            selection_factors=selection_factors,
        )
    except InputValidationError as error:
        print(f"Input error: {error}", file=sys.stderr)
        return 2
    output = json.dumps(result, indent=2, allow_nan=False) + "\n"
    if args.out:
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(output, encoding="utf-8")
    else:
        print(output, end="")
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    analyze = commands.add_parser("analyze", help="analyze one local MAF or VCF")
    analyze.add_argument("--input", type=Path, required=True)
    analyze.add_argument("--sample", required=True)
    analyze.add_argument("--build", choices=("GRCh37", "GRCh38"))
    analyze.add_argument("--territory", choices=("exome", "genome"))
    analyze.add_argument("--purity", type=float)
    analyze.add_argument("--data-dir", type=Path)
    analyze.add_argument("--out", type=Path)
    analyze.add_argument("--copy-number", type=Path)
    analyze.add_argument("--disease", help="Exact disease label for CIViC evidence matching")
    analyze.add_argument(
        "--selection-factor",
        action="append",
        default=[],
        metavar="CLONE_ID=NUMBER",
        help="User-defined hypothetical relative selection factor; may be repeated",
    )
    analyze.set_defaults(handler=_analyze)
    args = parser.parse_args(argv)
    return args.handler(args)


if __name__ == "__main__":
    raise SystemExit(main())
