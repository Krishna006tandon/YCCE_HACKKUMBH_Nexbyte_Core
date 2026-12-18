import os
import re
import io
import joblib
import pandas as pd
import pdfplumber
from typing import List
from fastapi import FastAPI, UploadFile, File, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

app = FastAPI(title="Med-03 Pharmacogenomics ML API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

MODELS_DIR = os.path.join(os.path.dirname(__file__), "models")

cisplatin_path = os.path.join(MODELS_DIR, "model3_cisplatin_best.pkl")
all_drugs_path = os.path.join(MODELS_DIR, "model3_all_drugs_bundle.pkl")
cosmic_act_path = os.path.join(MODELS_DIR, "model1_cosmic_activities_hq90.csv")
cosmic_stats_path = os.path.join(MODELS_DIR, "model1_cosmic_stats_hq90.csv")

cisplatin_bundle = joblib.load(cisplatin_path) if os.path.exists(cisplatin_path) else None
all_drugs_bundle = joblib.load(all_drugs_path) if os.path.exists(all_drugs_path) else None
cosmic_act_df = pd.read_csv(cosmic_act_path, index_col=0) if os.path.exists(cosmic_act_path) else None
cosmic_stats_df = pd.read_csv(cosmic_stats_path) if os.path.exists(cosmic_stats_path) else None


class PatientInput(BaseModel):
    genes: List[str] = []
    tissues: List[str] = []
    threshold: float = 3.542


@app.get("/health")
def health_check():
    return {
        "status": "ok",
        "cisplatin_model_loaded": cisplatin_bundle is not None,
        "multi_drug_count": len(all_drugs_bundle) if all_drugs_bundle else 0,
        "cosmic_samples_loaded": len(cosmic_stats_df) if cosmic_stats_df is not None else 0,
    }


@app.post("/predict-resistance")
def predict_resistance(payload: PatientInput):
    if not cisplatin_bundle:
        raise HTTPException(status_code=500, detail="model3_cisplatin_best.pkl not found in models/")

    model = cisplatin_bundle["model"]
    feature_cols = cisplatin_bundle["features"]
    row = pd.DataFrame(0, index=[0], columns=feature_cols)

    matched_genes, matched_tissues = [], []
    for g in payload.genes:
        if g in row.columns:
            row[g] = 1
            matched_genes.append(g)
    for t in payload.tissues:
        col = t if t.startswith("TISSUE_") else f"TISSUE_{t}"
        if col in row.columns:
            row[col] = 1
            matched_tissues.append(col)

    pred_ic50 = float(model.predict(row)[0])
    status = "Resistant" if pred_ic50 >= payload.threshold else "Sensitive"

    return {
        "drug": cisplatin_bundle.get("drug", "Cisplatin"),
        "matched_genes": matched_genes,
        "matched_tissues": matched_tissues,
        "predicted_ln_ic50": round(pred_ic50, 3),
        "status": status,
        "threshold_used": payload.threshold,
    }


@app.post("/predict-all-drugs")
def predict_all_drugs(payload: PatientInput):
    if not all_drugs_bundle:
        raise HTTPException(status_code=404, detail="model3_all_drugs_bundle.pkl not found in models/")

    results = []
    for drug, info in all_drugs_bundle.items():
        row = pd.DataFrame(0, index=[0], columns=info["features"])
        for g in payload.genes:
            if g in row.columns:
                row[g] = 1
        for t in payload.tissues:
            col = t if t.startswith("TISSUE_") else f"TISSUE_{t}"
            if col in row.columns:
                row[col] = 1

        pred_ic50 = float(info["model"].predict(row)[0])
        status = "Resistant" if pred_ic50 >= info["threshold"] else "Sensitive"
        results.append({
            "drug": drug,
            "predicted_ln_ic50": round(pred_ic50, 3),
            "status": status,
            "threshold": round(info["threshold"], 3),
            "model_rho": info.get("rho"),
        })

    results.sort(key=lambda x: x["predicted_ln_ic50"])
    return {
        "total_drugs": len(results),
        "top_sensitive": results[:10],
        "top_resistant": results[-10:][::-1],
        "all_drugs": results,
    }


@app.post("/analyze-pdf")
async def analyze_pdf(file: UploadFile = File(...)):
    if not file.filename.lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Only PDF files are supported.")
    if not cisplatin_bundle:
        raise HTTPException(status_code=500, detail="model3_cisplatin_best.pkl not found in models/")

    contents = await file.read()
    full_text = ""
    with pdfplumber.open(io.BytesIO(contents)) as pdf:
        for page in pdf.pages:
            txt = page.extract_text()
            if txt:
                full_text += txt + "\n"

    text_upper = full_text.upper()
    feature_cols = cisplatin_bundle["features"]
    gene_features = [f for f in feature_cols if not f.startswith("TISSUE_")]
    tissue_features = [f for f in feature_cols if f.startswith("TISSUE_")]

    matched_genes = [g for g in gene_features if re.search(r"\b" + re.escape(g.upper()) + r"\b", text_upper)]
    matched_tissues = [t for t in tissue_features if t.replace("TISSUE_", "").upper() in text_upper]

    coord_pattern = r"(chr(?:[1-9]|1[0-9]|2[0-2]|X|Y)):(\d+)\s+([ACGT])>([ACGT])"
    found_coords = re.findall(coord_pattern, full_text, flags=re.IGNORECASE)

    cis_res = predict_resistance(PatientInput(genes=matched_genes, tissues=matched_tissues))

    multi_summary = None
    if all_drugs_bundle:
        md_res = predict_all_drugs(PatientInput(genes=matched_genes, tissues=matched_tissues))
        multi_summary = {
            "total_drugs": md_res["total_drugs"],
            "top_sensitive": md_res["top_sensitive"][:5],
            "top_resistant": md_res["top_resistant"][:5],
        }

    return {
        "input_type": "PDF_REPORT",
        "filename": file.filename,
        "matched_genes": matched_genes,
        "matched_tissues": matched_tissues,
        "cisplatin_prediction": cis_res,
        "multi_drug_summary": multi_summary,
        "genomic_coords_found": len(found_coords),
        "cosmic_sbs96_available": len(found_coords) >= 50,
        "note": (
            "Gene-level Drug Resistance completed from PDF report. "
            "Full SBS96 / COSMIC v3.4 signature analysis requires a VCF/MAF file with genomic coordinates."
        ),
    }


@app.get("/signatures/{sample_id}")
def get_signatures(sample_id: str):
    if cosmic_act_df is None or cosmic_stats_df is None:
        raise HTTPException(status_code=404, detail="Model 1 COSMIC CSV files not found in models/.")
    if sample_id not in cosmic_act_df.index:
        raise HTTPException(status_code=404, detail=f"Sample '{sample_id}' not found.")

    row = cosmic_act_df.loc[sample_id]
    active_sigs = {k: round(float(v), 2) for k, v in row.items() if float(v) > 0}
    stats_row = cosmic_stats_df[cosmic_stats_df.iloc[:, 0] == sample_id]
    cosine_sim = float(stats_row["Cosine Similarity"].values[0]) if not stats_row.empty and "Cosine Similarity" in stats_row.columns else None

    return {
        "sample_id": sample_id,
        "cosine_similarity": cosine_sim,
        "active_signatures": active_sigs,
    }