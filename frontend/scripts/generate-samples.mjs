// Deterministic synthetic-data generator for the curated sample datasets in
// frontend/public/samples/. Re-run with `node scripts/generate-samples.mjs`
// to regenerate identical files (seeded RNG — no external data, no network).
//
// Each dataset is sized (500-600 rows) and built from a hidden per-row
// "risk"/signal factor driving several noisy columns at once, so models
// have genuine-but-imperfect signal to find — not a single column that
// trivially solves it (except hospital_readmission.csv, which intentionally
// includes one: see the comment there).

import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT_DIR = join(__dirname, "..", "public", "samples");

// ── Seeded RNG ─────────────────────────────────────────────────────────────────

function mulberry32(seed) {
  let a = seed;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rand = mulberry32(20260812);
const uniform = (a, b) => a + rand() * (b - a);
const uniformInt = (a, b) => Math.floor(uniform(a, b + 1));
function gaussian(mean = 0, std = 1) {
  const u1 = Math.max(rand(), 1e-9);
  const u2 = rand();
  const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  return mean + z * std;
}
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
function choice(arr, weights) {
  if (!weights) return arr[Math.floor(rand() * arr.length)];
  const total = weights.reduce((a, b) => a + b, 0);
  let r = rand() * total;
  for (let i = 0; i < arr.length; i++) {
    r -= weights[i];
    if (r <= 0) return arr[i];
  }
  return arr[arr.length - 1];
}

function toCSV(rows, columns) {
  const header = columns.join(",");
  const body = rows
    .map((row) => columns.map((c) => row[c]).join(","))
    .join("\n");
  return `${header}\n${body}\n`;
}

// ── 1. Bank loan default (classification, ~85/15 imbalance) ────────────────────
// Tests the baseline-comparison flag: majority-class guessing already scores
// ~85%, so a model has to clear that bar meaningfully, not just approach it.

function genBankLoanDefault(n = 600) {
  const rows = [];
  for (let i = 0; i < n; i++) {
    const risk = clamp(gaussian(0, 1), -3, 3);
    const credit_score = Math.round(clamp(720 - risk * 80 + gaussian(0, 25), 300, 850));
    const employment_years = Math.round(clamp(8 - risk * 3 + gaussian(0, 3), 0, 40));
    const debt_to_income = Number(clamp(0.25 + risk * 0.08 + gaussian(0, 0.05), 0.05, 0.65).toFixed(3));
    const late_payments_12mo = Math.round(clamp(risk * 1.5 + gaussian(0, 1), 0, 6));
    const existing_loans = Math.round(clamp(1.5 + risk * 0.5 + gaussian(0, 1), 0, 5));
    const income = Math.round(clamp(70000 - risk * 15000 + gaussian(0, 20000), 25000, 180000));
    const loan_amount = Math.round(clamp(15000 + risk * 3000 + gaussian(0, 8000), 1000, 50000));
    const age = Math.round(clamp(42 + gaussian(0, 12), 22, 70));
    const defaultScore = risk * 1.2 + gaussian(0, 0.8);
    const default_ = defaultScore > 1.35 ? 1 : 0;
    rows.push({
      age, income, credit_score, loan_amount, employment_years,
      debt_to_income, existing_loans, late_payments_12mo, default: default_,
    });
  }
  return rows;
}

// ── 2. Hospital readmission (classification, intentional leakage column) ───────
// follow_up_call_scheduled is a near-duplicate of the target: in the source
// system it gets set AFTER a patient returns, so it accidentally encodes the
// outcome — a real, common leakage pattern. It exists to prove the
// deterministic leakage detector (backend/app/services/leakage.py) actually
// fires, not just to look plausible.

function genHospitalReadmission(n = 500) {
  const diagnoses = ["cardiac", "diabetes", "respiratory", "orthopedic", "other"];
  const dischargeTo = ["home", "skilled_nursing", "rehab", "home_health"];
  const rows = [];
  for (let i = 0; i < n; i++) {
    const risk = clamp(gaussian(0, 1), -3, 3);
    const age = Math.round(clamp(58 + gaussian(0, 18), 18, 95));
    const num_procedures = Math.round(clamp(2 + risk * 0.8 + gaussian(0, 1.2), 0, 8));
    const length_of_stay_days = Math.round(clamp(5 + risk * 2 + gaussian(0, 2.5), 1, 21));
    const num_medications = Math.round(clamp(8 + risk * 2.5 + gaussian(0, 3), 1, 20));
    const prior_admissions_1yr = Math.round(clamp(0.8 + risk * 0.7 + gaussian(0, 0.8), 0, 5));
    const diagnosis_category = choice(diagnoses, [0.25, 0.2, 0.2, 0.2, 0.15]);
    const discharge_to = choice(dischargeTo, [0.55, 0.15, 0.15, 0.15]);
    const readmitScore = risk * 1.1 + gaussian(0, 0.9);
    const readmitted_30d = readmitScore > 1.1 ? 1 : 0;
    // Leakage column: near-exact copy of target (tiny random flip so it isn't
    // literally identical) — needs to clear the detector's 0.97 threshold.
    const follow_up_call_scheduled = rand() < 0.006 ? 1 - readmitted_30d : readmitted_30d;
    rows.push({
      age, num_procedures, length_of_stay_days, num_medications, prior_admissions_1yr,
      diagnosis_category, discharge_to, follow_up_call_scheduled, readmitted_30d,
    });
  }
  return rows;
}

// ── 3. Real estate prices (regression) ──────────────────────────────────────────

function genRealEstatePrices(n = 550) {
  const rows = [];
  for (let i = 0; i < n; i++) {
    const sqft = Math.round(clamp(gaussian(2000, 750), 600, 4500));
    const bedrooms = Math.round(clamp(sqft / 650 + gaussian(0, 0.6), 1, 6));
    const bathrooms = Math.round(clamp(bedrooms * 0.75 + gaussian(0, 0.5), 1, 4));
    const lot_size_sqft = Math.round(clamp(sqft * 1.8 + gaussian(0, 2500), 2000, 20000));
    const year_built = Math.round(clamp(1990 + gaussian(0, 22), 1950, 2023));
    const garage_spaces = Math.round(clamp(gaussian(1.4, 0.9), 0, 3));
    const distance_to_city_km = Number(clamp(gaussian(12, 9), 0.5, 40).toFixed(1));
    const school_rating = Math.round(clamp(gaussian(6.5, 2), 1, 10));
    const price = Math.round(
      clamp(
        40000 +
          sqft * 185 +
          bedrooms * 4000 +
          bathrooms * 6000 +
          (year_built - 1950) * 550 -
          distance_to_city_km * 2200 +
          school_rating * 9000 +
          garage_spaces * 5000 +
          gaussian(0, 35000),
        120000,
        950000
      )
    );
    rows.push({
      sqft, bedrooms, bathrooms, lot_size_sqft, year_built,
      garage_spaces, distance_to_city_km, school_rating, price_usd: price,
    });
  }
  return rows;
}

// ── 4. Employee attrition (classification, moderate imbalance) ─────────────────

function genEmployeeAttrition(n = 600) {
  const bands = ["low", "medium", "high"];
  const departments = ["sales", "engineering", "support", "marketing", "hr"];
  const rows = [];
  for (let i = 0; i < n; i++) {
    const risk = clamp(gaussian(0, 1), -3, 3);
    const satisfaction_score = Number(clamp(0.65 - risk * 0.15 + gaussian(0, 0.12), 0.05, 1).toFixed(2));
    const years_at_company = Math.round(clamp(4 - risk * 1.2 + gaussian(0, 2.5), 0, 20));
    const monthly_hours = Math.round(clamp(190 + risk * 20 + gaussian(0, 20), 120, 310));
    const num_projects = Math.round(clamp(4 + risk * 0.8 + gaussian(0, 1.3), 1, 8));
    const last_evaluation_score = Number(clamp(0.68 - risk * 0.08 + gaussian(0, 0.12), 0.1, 1).toFixed(2));
    const salary_band = choice(bands, [0.35, 0.45, 0.2]);
    const promoted_last_5yrs = risk < -0.4 && rand() < 0.35 ? 1 : 0;
    const department = choice(departments, [0.25, 0.3, 0.2, 0.15, 0.1]);
    const leaveScore = risk * 1.0 - promoted_last_5yrs * 0.6 + gaussian(0, 0.85);
    const left_company = leaveScore > 0.95 ? 1 : 0;
    rows.push({
      satisfaction_score, years_at_company, monthly_hours, num_projects,
      last_evaluation_score, salary_band, promoted_last_5yrs, department, left_company,
    });
  }
  return rows;
}

// ── Write ────────────────────────────────────────────────────────────────────

const datasets = [
  {
    file: "bank_loan_default.csv",
    rows: genBankLoanDefault(),
    columns: ["age", "income", "credit_score", "loan_amount", "employment_years", "debt_to_income", "existing_loans", "late_payments_12mo", "default"],
  },
  {
    file: "hospital_readmission.csv",
    rows: genHospitalReadmission(),
    columns: ["age", "num_procedures", "length_of_stay_days", "num_medications", "prior_admissions_1yr", "diagnosis_category", "discharge_to", "follow_up_call_scheduled", "readmitted_30d"],
  },
  {
    file: "real_estate_prices.csv",
    rows: genRealEstatePrices(),
    columns: ["sqft", "bedrooms", "bathrooms", "lot_size_sqft", "year_built", "garage_spaces", "distance_to_city_km", "school_rating", "price_usd"],
  },
  {
    file: "employee_attrition.csv",
    rows: genEmployeeAttrition(),
    columns: ["satisfaction_score", "years_at_company", "monthly_hours", "num_projects", "last_evaluation_score", "salary_band", "promoted_last_5yrs", "department", "left_company"],
  },
];

for (const { file, rows, columns } of datasets) {
  writeFileSync(join(OUT_DIR, file), toCSV(rows, columns));
  console.log(`wrote ${file}: ${rows.length} rows`);
}