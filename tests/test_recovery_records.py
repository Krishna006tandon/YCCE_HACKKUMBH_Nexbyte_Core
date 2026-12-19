from unittest.mock import Mock

from engine.ingest import InputValidationError
from eval.recovery_records import rebuild, digest


def test_reference_and_duplicate_filters_precede_gene_and_sbs_features():
    row = dict(ncbiBuild="GRCh37", sampleId="A", chr="1", startPosition=3, endPosition=3,
               referenceAllele="G", variantAllele="A", variantType="SNP", entrezGeneId=1)
    ref = Mock()
    ref.sequence.side_effect = ["TGT", "TGT", "TCT", InputValidationError("unknown")]
    rows = [row, row, dict(row, sampleId="B"), dict(row, chr="23"), dict(row, ncbiBuild="GRCh38"),
            dict(row, referenceAllele="-"), dict(row, variantAllele="N")]
    spectra, genes, qc = rebuild(rows, ref, {"1": "TEST"})
    assert spectra == {"A": {"A[C>T]A": 1}}
    assert genes == {"A": {"1"}}
    assert qc == dict(validatedSbs=1, duplicate=1, refMismatch=1, unsupportedContigOrSequence=1,
                      otherBuild=1, uncheckableRef=1, invalidSnp=1)
    ref.sequence.assert_any_call("1", 2, 4)


def test_cache_identity_ignores_order_but_detects_row_change():
    rows = [{"a": 1}, {"b": 2}]
    assert digest(rows) == digest(rows[::-1])
    assert digest(rows) != digest(rows + rows[:1])
