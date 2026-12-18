// Inspection of submitted records; no model-based clinical inference.
export const MAX_FILE_SIZE = 25 * 1024 * 1024;
export const SBS_TYPES = ["C>A", "C>G", "C>T", "T>A", "T>C", "T>G"];
export const VARIANT_TYPES = ["SNV", "Insertion/deletion", "Multi-base substitution", "Other / complex"];
export const AF_BINS = ["0–<10%", "10–<20%", "20–<30%", "30–<40%", "40–<50%", "50–<60%", "60–<70%", "70–<80%", "80–<90%", "90–100%"];
const BASE = /^[ACGT]$/;
const DNA = /^[ACGTN]+$/;
const COMPLEMENT = { A: "T", T: "A", C: "G", G: "C" };

export function fileFormat(name) {
  return name.split(".").pop().toLowerCase();
}
export function formatBytes(bytes) {
  if (bytes < 1024) return bytes + " B";
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
  return (bytes / (1024 * 1024)).toFixed(1) + " MB";
}
export const formatCount = (n) => n == null ? "—" : n.toLocaleString("en-IN");
export const percent = (n, d) => d ? (100 * n / d).toFixed(1) + "%" : "—";
function number(value) {
  if (value == null || String(value).trim() === "" || value === ".") return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : null;
}
function ratio(alt, depth) {
  const a = number(alt), d = number(depth);
  return a != null && d != null && d > 0 && a <= d ? a / d : null;
}
function sbsType(ref, alt) {
  if (!BASE.test(ref) || !BASE.test(alt) || ref === alt) return null;
  if (ref === "A" || ref === "G") return COMPLEMENT[ref] + ">" + COMPLEMENT[alt];
  return ref + ">" + alt;
}
function variantType(ref, alt, sbs) {
  if (sbs) return "SNV";
  if ((ref === "-" && DNA.test(alt)) || (alt === "-" && DNA.test(ref)) ||
      (DNA.test(ref) && DNA.test(alt) && ref.length !== alt.length)) return "Insertion/deletion";
  if (DNA.test(ref) && DNA.test(alt) && ref !== alt && ref.length === alt.length && ref.length > 1) return "Multi-base substitution";
  return "Other / complex";
}
function ranked(map) {
  return Array.from(map, ([name, count]) => ({name, count})).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, undefined, {numeric:true}));
}

export function parseMutationText(text, format, selection = null) {
  if (!["maf", "vcf"].includes(format)) throw new Error("Choose a .maf or .vcf file.");
  const maf = format === "maf";
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/);
  const required = maf
    ? ["Chromosome", "Start_Position", "Reference_Allele", "Tumor_Seq_Allele2"]
    : ["#CHROM", "POS", "ID", "REF", "ALT", "QUAL", "FILTER", "INFO"];
  const headerIndex = lines.findIndex((line) => {
    const columns = line.split("\t");
    return maf ? required.every((c) => columns.includes(c)) : columns[0] === "#CHROM";
  });
  if (headerIndex < 0) throw new Error("Mutation header not found. Use a tab-separated " + format.toUpperCase() + " file.");
  const columns = lines[headerIndex].split("\t");
  if (!required.every((c) => columns.includes(c))) throw new Error("Required mutation columns are missing.");
  const index = Object.fromEntries(columns.map((c, i) => [c, i]));
  const samples = new Set(maf ? [] : columns.slice(9).filter(Boolean));
  const sample = maf ? (selection ?? "") : (samples.has(selection) ? selection : [...samples][0] || "");
  const counts = Object.fromEntries(SBS_TYPES.map((t) => [t, 0]));
  const types = Object.fromEntries(VARIANT_TYPES.map((t) => [t, 0]));
  const genes = new Map(), chromosomes = new Map();
  const bins = Array(10).fill(0);
  const rows = [];
  let total = 0, skipped = 0, outOfScope = 0, snv = 0, withVaf = 0, lowVaf = 0, annotated = 0;
  const add = (map, key) => map.set(key, (map.get(key) || 0) + 1);

  for (let i = headerIndex + 1; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim() || line.startsWith("#")) continue;
    const values = line.split("\t");
    const get = (key) => values[index[key]]?.trim() || "";
    const rowSample = maf ? get("Tumor_Sample_Barcode") : sample;
    if (maf && rowSample && rowSample !== ".") samples.add(rowSample);
    if (maf && sample && rowSample !== sample) { outOfScope++; continue; }
    if (required.some((c) => index[c] >= values.length)) { skipped++; continue; }
    const chromosome = get(maf ? "Chromosome" : "#CHROM").replace(/^chr/i, "");
    const position = number(get(maf ? "Start_Position" : "POS"));
    const ref = get(maf ? "Reference_Allele" : "REF").toUpperCase();
    const alt = get(maf ? "Tumor_Seq_Allele2" : "ALT").toUpperCase();
    if (!chromosome || chromosome === "." || position === null || !Number.isSafeInteger(position) || position < 1 || !ref || !alt || ref === "." || alt === ".") {
      skipped++; continue;
    }
    total++;
    add(chromosomes, chromosome);
    const symbol = get("Hugo_Symbol");
    const gene = maf && !["", ".", "unknown", "na"].includes(symbol.toLowerCase()) ? symbol : null;
    if (gene) { add(genes, gene); annotated++; }
    const type = sbsType(ref, alt);
    const category = variantType(ref, alt, type);
    types[category]++;
    if (type) { snv++; counts[type]++; }
    let vaf = null;
    if (maf) {
      let depth = number(get("t_depth"));
      const refN = number(get("t_ref_count")), altN = number(get("t_alt_count"));
      if (depth == null && refN != null && altN != null) depth = refN + altN;
      vaf = ratio(altN, depth);
    } else if (sample && !alt.includes(",")) {
      const keys = get("FORMAT").split(":");
      const vals = get(sample).split(":");
      const ad = vals[keys.indexOf("AD")]?.split(",");
      if (ad?.length === 2) {
        const nums = ad.map(number);
        if (nums.every((n) => n != null)) vaf = ratio(nums[1], nums[0] + nums[1]);
      }
      if (vaf === null) {
        const af = number(vals[keys.indexOf("AF")]);
        if (af != null && af <= 1) vaf = af;
      }
    }
    if (vaf !== null) {
      withVaf++;
      if (vaf < 0.1) lowVaf++;
      bins[Math.min(9, Math.floor(vaf * 10))]++;
    }
    // Preview is capped; aggregates cover all readable in-scope rows.
    if (rows.length < 1000) rows.push({id:i, gene, chromosome, position, ref, alt, type, category, vaf});
  }
  if (!total) throw new Error("No readable mutation records found in the selected scope.");
  return {
    format, total, skipped, outOfScope, rows, snv, counts, types, withVaf, lowVaf, bins, annotated,
    genes: maf && columns.includes("Hugo_Symbol") ? genes.size : null,
    topGenes: ranked(genes).slice(0, 15), chromosomes: chromosomes.size,
    chromosomeCounts: ranked(chromosomes), samples:[...samples], sample,
    headerFields: columns.length,
    scope: maf ? (sample ? "Selected MAF sample" : "All MAF records") : (sample ? "VCF records; selected sample AF" : "VCF records; no sample columns")
  };
}

export async function fingerprint(buffer) {
  if (!globalThis.crypto?.subtle) return null;
  try {
    const hash = await globalThis.crypto.subtle.digest("SHA-256", buffer);
    return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, "0")).join("");
  } catch { return null; }
}

export function exportInspection(data, hash) {
  const lines = [
    "# ClonalForecaster | Input inspection", "", "Generated: " + new Date().toISOString(),
    "Format: " + data.format.toUpperCase(), "Scope: " + data.scope,
    "Readable records: " + data.total, "Skipped in-scope rows: " + data.skipped,
    "Excluded by MAF sample selection: " + data.outOfScope,
    "Chromosomes / contigs: " + data.chromosomes, "Gene-annotated rows: " + data.annotated,
    "Allele-fraction records: " + data.withVaf, "SHA-256: " + (hash || "Unavailable"),
    "", "## Variant record classes", ...Object.entries(data.types).map(([k,v]) => "- " + k + ": " + v),
    "", "## Six single-base substitution classes", ...SBS_TYPES.map(k => "- " + k + ": " + data.counts[k]),
    "", "## Scope and limitations",
    "Counts are record-level input inspection, not unique mutations, signature assignments or clinical predictions.",
    "VCF records are not filtered by genotype; allele fractions are taken from the selected sample only.",
    "MAF may contain multiple samples. This export contains input inspection only, not the separate local engine results.",
    "No sample identifiers or individual variant records are included in this report. Treat genomic summaries and fingerprints as sensitive.",
    "This file is an inspection summary only. The local research engine must be run separately for supported scientific modules."
  ];
  const url = URL.createObjectURL(new Blob([lines.join("\n") + "\n"], {type:"text/markdown"}));
  const a = document.createElement("a");
  a.href = url;
  a.download = "clonalforecaster_input_inspection.md";
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
