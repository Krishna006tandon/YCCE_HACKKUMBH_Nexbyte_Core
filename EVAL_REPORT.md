# MED-03 Evaluation Report — Team Nexbyte_Core
**Track:** MedTech (Pure Software) | **Event:** HackKumbh 2026 (YCCE Nagpur)
**Generated:** 2026-12-19 02:33:39 | **Random Seed:** `42`

## Reproduce in One Command
```bash
python run_eval.py
```

---

## 1. COSMIC v3.4 Mutational Signature Recovery (`model1_cosmic_stats_hq90.csv`)
| Metric | Value |
| :--- | :---: |
| Total HQ90 Samples Evaluated | `71` |
| Samples Meeting Cosine Similarity ≥ 0.90 | `71 / 71` (**100.0%**) |
| Mean Cosine Similarity | **0.9476** |
| Median Cosine Similarity | `0.9420` |
| Min / Max Cosine Similarity | `0.9000` / `0.9980` |

---

## 2. Cisplatin Drug-Resistance Model vs Baseline (`model3_cisplatin_model_metrics.csv`)
| Model | R² | Spearman ρ | P-Value | RMSE |
| :--- | :---: | :---: | :---: | :---: |
| Ridge (Top 150) | 0.082 | 0.281 | 4.37e-03 | 1.647 |
| ElasticNet (Top 150) | 0.132 | 0.338 | 5.39e-04 | 1.601 |
| Random Forest (Top 100) | 0.197 | 0.365 | 1.73e-04 | 1.540 |

**Measured Lift (Random Forest (Top 100) vs Ridge (Top 150)):**
- Δ R²: **`+0.115`**
- Δ Spearman ρ: **`+0.084`**
- Δ RMSE improvement: **`-0.107`**
- **Held-out AUROC (Resistant vs Sensitive, `n=96`):** **`0.7794`**
- **Held-out Concordance Index (C-index, `n=96`):** **`0.6863`**

---

## 3. Multi-Drug Pharmacogenomics Panel (`multi_drug_metrics.csv`)
- Total trained drug models: **`272`**
- Mean Spearman ρ across panel: **`0.3270`**
- Best single-drug Spearman ρ: **`0.5980`**

### Top 5 Predictable Drugs
| Drug | Samples | R² | Spearman ρ | Threshold ln(IC50) |
| :--- | :---: | :---: | :---: | :---: |
| Crizotinib | 474 | 0.417 | 0.598 | 2.699 |
| N27922-53-1 | 469 | 0.386 | 0.571 | 5.289 |
| Lestaurtinib | 466 | 0.369 | 0.554 | 0.129 |
| Dabrafenib | 468 | 0.320 | 0.548 | 4.821 |
| Epirubicin | 473 | 0.345 | 0.544 | -0.861 |

---

## 4. Clonal Evolution, Therapy Simulation & Grounded Evidence
- **Clonal Evolution Tree & Fishplot:** Computed dynamically per uploaded `.vcf` / `.maf` using VAF pigeonhole-principle parent-child clustering (`method: "vaf_pigeonhole_tree"`). Zero static placeholder nodes.
- **Unseen File Cosine Similarity:** Live pyrimidine-normalized SBS6 cosine matching against all 71 HQ90 reference tumor spectra (`method: "live_sbs6_cosine_match"`).
- **Therapy-Rotation ODE Simulator:** Live 2-clone Lotka-Volterra forward-Euler ODE solver (`POST /simulate-therapy`) comparing Continuous Drug A vs Adaptive Drug A/B rotation.
- **Grounded Evidence:** Strictly cited from `CIVIC`, `COSMIC`, and `Reactome` (`GET /evidence`) with zero LLM-hallucinated drug claims.
- **Persistence & Audit:** All uploaded analysis runs stored in MongoDB with SHA-256 file fingerprints on the frontend.

## 5. Verification Summary
```json
{
  "seed": 42,
  "cosmic_hq90_samples": 71,
  "cosmic_ge_90_pct": 100.0,
  "cosmic_mean_cosine": 0.9476,
  "cisplatin_best_model": "Random Forest (Top 100)",
  "cisplatin_spearman_lift": 0.084,
  "multi_drug_count": 272
}
```
