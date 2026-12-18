// Local input inspection only. Does not infer clinical results.
export const MAX_FILE_SIZE = 25 * 1024 * 1024;
export const SBS_TYPES = ["C>A", "C>G", "C>T", "T>A", "T>C", "T>G"];
const COMPLEMENT = { A: "T", T: "A", C: "G", G: "C" };
const BASE = /^[ACGT]$/i;

export function fileFormat(name) {
  return name.split(".").pop().toLowerCase();
}

export function formatBytes(bytes) {
  if (bytes < 1024) return bytes + " B";
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
  return (bytes / (1024 * 1024)).toFixed(1) + " MB";
}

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
  let r = ref.toUpperCase(), a = alt.toUpperCase();
  if (r === a) return null;
  if (r === "A" || r === "G") {
    r = COMPLEMENT[r];
    a = COMPLEMENT[a];
  }
  return r + ">" + a;
}

export function parseMutationText(text, format) {
  if (!["maf", "vcf"].includes(format)) throw new Error("Select a .maf or .vcf file.");
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/);
  const required = format === "maf"
    ? ["Chromosome", "Start_Position", "Reference_Allele", "Tumor_Seq_Allele2"]
    : ["#CHROM", "POS", "ID", "REF", "ALT", "QUAL", "FILTER", "INFO"];
  const headerIndex = lines.findIndex((line) => {
    const columns = line.split("\t");
    return format === "vcf" ? columns[0] === "#CHROM" : required.every((c) => columns.includes(c));
  });
  if (headerIndex < 0) throw new Error("Mutation header not found. Use a tab-separated " + format.toUpperCase() + " file.");
  const columns = lines[headerIndex].split("\t");
  if (!required.every((c) => columns.includes(c))) throw new Error("Required mutation columns are missing.");
  const columnIndex = Object.fromEntries(columns.map((c, i) => [c, i]));
  const counts = Object.fromEntries(SBS_TYPES.map((t) => [t, 0]));
  const genes = new Set();
  const chromosomes = new Set();
  const rows = [];
  let total = 0, skipped = 0, snv = 0, withVaf = 0;
  let lowVaf = 0;
  const sample = format === "vcf" && columns.length > 9 ? columns[9] : null;

  for (let i = headerIndex + 1; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim() || line.startsWith("#")) continue;
    const values = line.split("\t");
    const get = (key) => values[columnIndex[key]]?.trim() || "";
    if (required.some((c) => columnIndex[c] >= values.length)) { skipped++; continue; }
    const maf = format === "maf";
    const chromosome = get(maf ? "Chromosome" : "#CHROM");
    const position = number(get(maf ? "Start_Position" : "POS"));
    const ref = get(maf ? "Reference_Allele" : "REF").toUpperCase();
    const alt = get(maf ? "Tumor_Seq_Allele2" : "ALT").toUpperCase();
    if (!chromosome || position === null || !Number.isSafeInteger(position) || position < 1 || !ref || !alt) {
      skipped++; continue;
    }
    total++;
    chromosomes.add(chromosome);
    const gene = maf && !["", ".", "Unknown"].includes(get("Hugo_Symbol")) ? get("Hugo_Symbol") : null;
    if (gene) genes.add(gene);
    const type = sbsType(ref, alt);
    if (type) { snv++; counts[type]++; }
    let vaf = null;
    if (maf) {
      let depth = number(get("t_depth"));
      const refN = number(get("t_ref_count")), altN = number(get("t_alt_count"));
      if (depth == null && refN != null && altN != null) depth = refN + altN;
      vaf = ratio(altN, depth);
    } else if (sample && !alt.includes(",")) {
      const formatKeys = get("FORMAT").split(":");
      const sampleVals = get(sample).split(":");
      const ad = sampleVals[formatKeys.indexOf("AD")]?.split(",");
      if (ad?.length === 2) {
        const nums = ad.map(number);
        if (nums.every((n) => n !== null)) vaf = ratio(nums[1], nums[0] + nums[1]);
      }
      if (vaf === null) {
        const af = number(sampleVals[formatKeys.indexOf("AF")]);
        if (af !== null && af <= 1) vaf = af;
      }
    }
    if (vaf !== null) {
      withVaf++;
      if (vaf < 0.1) lowVaf++;
    }
    if (rows.length < 1000) rows.push({ id: i, gene, chromosome, position, ref, alt, type, vaf });
  }
  if (!total) throw new Error("No readable mutation records found after the header.");
  return {
    format, total, skipped, rows, snv, counts, withVaf, lowVaf,
    genes: format === "maf" && columns.includes("Hugo_Symbol") ? genes.size : null,
    chromosomes: chromosomes.size, sample,
  };
}
