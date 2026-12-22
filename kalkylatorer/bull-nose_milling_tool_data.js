// =================================================================
// HIGH-FEED / BULL NOSE MILLING TOOL DATA & CALCULATOR LOGIC
// Covers corner-radius solid carbide end mills (0 < R < D/2) for
// shallow axial cuts (ap < R) and wide radial stepovers with:
//   - Effective active diameter (D_eff) RPM
//   - Combined axial (ap/R) + radial (ae/D_eff) chip thinning
//   - Material-scaled shallow-ap Vc bonus (high-feed effect)
//   - High-ae / full-slot damping (ae > 70%)
//   - Flat-floor width (D - 2R) & cusp height calculation
//   - Coupled, material-aware ap/ae guidance hints (read-only text)
//
// =================================================================
// TUNABLE PARAMETERS (Safe baseline values for allround HM end mills)
// -----------------------------------------------------------------
// - CHIP_THINNING_MAX (3.5) : Upper cap on combined ACTF * RCTF boost.
// - FINISH_FACTOR (0.80) : Feed multiplier for finishing pass preset.
// - VF_LIMIT_WARNING (8000 mm/min) : Machine feed verification warning.
// - SHALLOW_AP_BONUS_FULL_RATIO (0.15) : ap/R <= 0.15 gets full material
//     shallowVcBonusMax (when ae <= SHALLOW_BONUS_MAX_AE).
// - SHALLOW_AP_BONUS_ZERO_RATIO (0.50) : ap/R >= 0.50 gets 0% Vc bonus.
// - SHALLOW_BONUS_MAX_AE (65%) : No shallow Vc bonus above 65% ae.
// - HIGH_AE_START (70%) / HIGH_AE_MIN_FACTOR (0.85) : Linear reduction
//     on both Vc and fz from 1.00x at 70% ae down to 0.85x at 100% ae.
// - toolData[mat] : Vc [m/min], z_base, fz_table [1-25 mm], plus
//     shallowVcBonusMax, apScale, and aeScale for material adaptation.
// - toolData[mat].maxFactor : Independent upper chip-load ceiling multiplier
//     applied to the unedited fz_table for the informational "Theoretical Max
//     Feed (Edge Limit)" row only (never alters programmed feeds or shifts
//     when #fzInitial is edited manually).
// =================================================================

const K_1000 = 1000;
const PI = Math.PI;
const CHIP_THINNING_MAX = 3.5;
const FINISH_FACTOR = 0.80;
const VF_LIMIT_WARNING = 8000;

const SHALLOW_AP_BONUS_FULL_RATIO = 0.15;
const SHALLOW_AP_BONUS_ZERO_RATIO = 0.50;
const SHALLOW_BONUS_MAX_AE = 65;

const HIGH_AE_START = 70;
const HIGH_AE_MIN_FACTOR = 0.85;

// Canonical 9-material order (Soft -> Hard)
const toolData = {
    'nonferrous': {
        z_base: 3,
        name: 'Aluminum / Copper (< 400 N/mm²)',
        vc: 400,
        shallowVcBonusMax: 0.25,
        apScale: 1.25,
        aeScale: 1.15,
        maxFactor: 1.65,
        fz_table: { 1: 0.008, 2: 0.015, 3: 0.022, 4: 0.030, 6: 0.044, 8: 0.058, 10: 0.072, 12: 0.085, 16: 0.110, 20: 0.135, 25: 0.160 }
    },
    'cast_iron': {
        z_base: 4,
        name: 'Cast Iron (180–250 HB / ~700 N/mm²)',
        vc: 135,
        shallowVcBonusMax: 0.20,
        apScale: 1.00,
        aeScale: 1.00,
        maxFactor: 1.75,
        fz_table: { 1: 0.005, 2: 0.010, 3: 0.015, 4: 0.020, 6: 0.030, 8: 0.040, 10: 0.050, 12: 0.060, 16: 0.078, 20: 0.095, 25: 0.115 }
    },
    'soft_steel': {
        z_base: 4,
        name: 'Steel: Soft (< 1080 N/mm²)',
        vc: 150,
        shallowVcBonusMax: 0.20,
        apScale: 1.00,
        aeScale: 1.00,
        maxFactor: 1.75,
        fz_table: { 1: 0.005, 2: 0.010, 3: 0.015, 4: 0.020, 6: 0.030, 8: 0.038, 10: 0.048, 12: 0.056, 16: 0.072, 20: 0.088, 25: 0.105 }
    },
    'stainless_austenitic': {
        z_base: 4,
        name: 'Stainless: Austenitic (< 850 N/mm²)',
        vc: 85,
        shallowVcBonusMax: 0.12,
        apScale: 0.85,
        aeScale: 0.80,
        maxFactor: 1.60,
        fz_table: { 1: 0.004, 2: 0.008, 3: 0.012, 4: 0.016, 6: 0.024, 8: 0.032, 10: 0.040, 12: 0.048, 16: 0.062, 20: 0.076, 25: 0.090 }
    },
    'powder_steel': {
        z_base: 4,
        name: 'Powder Steel (~250 HB / ~850 N/mm²)',
        vc: 110,
        shallowVcBonusMax: 0.15,
        apScale: 0.90,
        aeScale: 0.90,
        maxFactor: 1.60,
        fz_table: { 1: 0.0045, 2: 0.009, 3: 0.013, 4: 0.018, 6: 0.027, 8: 0.035, 10: 0.044, 12: 0.052, 16: 0.067, 20: 0.082, 25: 0.098 }
    },
    'hard_steel': {
        z_base: 4,
        name: 'Steel: Hard (> 1080 N/mm² / ~35 HRC)',
        vc: 100,
        shallowVcBonusMax: 0.15,
        apScale: 0.85,
        aeScale: 0.85,
        maxFactor: 1.55,
        fz_table: { 1: 0.0045, 2: 0.009, 3: 0.013, 4: 0.017, 6: 0.026, 8: 0.034, 10: 0.042, 12: 0.050, 16: 0.064, 20: 0.078, 25: 0.094 }
    },
    'toolox_44': {
        z_base: 4,
        name: 'Toolox 44 (~45 HRC / ~1450 N/mm²)',
        vc: 85,
        shallowVcBonusMax: 0.12,
        apScale: 0.75,
        aeScale: 0.75,
        maxFactor: 1.45,
        fz_table: { 1: 0.004, 2: 0.008, 3: 0.012, 4: 0.016, 6: 0.024, 8: 0.031, 10: 0.038, 12: 0.046, 16: 0.059, 20: 0.072, 25: 0.086 }
    },
    'steel_50hrc': {
        z_base: 4,
        name: 'Hardened Steel (~50 HRC)',
        vc: 65,
        shallowVcBonusMax: 0.10,
        apScale: 0.55,
        aeScale: 0.60,
        maxFactor: 1.35,
        fz_table: { 1: 0.003, 2: 0.006, 3: 0.009, 4: 0.012, 6: 0.018, 8: 0.024, 10: 0.030, 12: 0.036, 16: 0.046, 20: 0.056, 25: 0.068 }
    },
    'steel_60hrc': {
        z_base: 4,
        name: 'Hardened Steel (~60 HRC)',
        vc: 40,
        shallowVcBonusMax: 0.08,
        apScale: 0.40,
        aeScale: 0.50,
        maxFactor: 1.30,
        fz_table: { 1: 0.0025, 2: 0.005, 3: 0.007, 4: 0.009, 6: 0.014, 8: 0.018, 10: 0.023, 12: 0.028, 16: 0.036, 20: 0.044, 25: 0.052 }
    }
};

// =================================================================
// HELPER FUNCTIONS
// =================================================================
const parseValue = (id, defaultValue = 0) => {
    const el = document.getElementById(id);
    if (!el) return defaultValue;
    const val = parseFloat(String(el.value).replace(',', '.'));
    return isNaN(val) ? defaultValue : val;
};

const formatDecimal = (num, fixed) => {
    const s = num.toFixed(fixed);
    return s.includes('.') ? s.replace(/0+$/, '').replace(/\.$/, '') : s;
};

const createResultLine = (label, value, className = '', tooltip = '') => {
    const tt = tooltip ? `<span class="tooltip" data-tooltip="${tooltip}" tabindex="0">?</span>` : '';
    return `
        <div class="result-line">
            <strong>${label}${tt}</strong>
            <span class="value ${className}">${value}</span>
        </div>
    `;
};

const createDetailLine = (label, value, unit, tooltip = '', valueClass = '') => {
    const tt = tooltip ? `<span class="tooltip" data-tooltip="${tooltip}" tabindex="0">?</span>` : '';
    const cls = valueClass ? ` class="${valueClass}"` : '';
    return `
        <p>
            <strong>${label}${tt}</strong>
            <span${cls}>${value}${unit ? ' <sub>' + unit + '</sub>' : ''}</span>
        </p>
    `;
};

/** Linearly interpolates base fz from the table for any nominal diameter D. */
function getFzDefault(fz_table, D) {
    const keys = Object.keys(fz_table).map(Number).sort((a, b) => a - b);
    if (keys.length === 0) return 0.02;
    if (fz_table[D] !== undefined) return fz_table[D];
    if (D <= keys[0]) return fz_table[keys[0]];
    if (D >= keys[keys.length - 1]) return fz_table[keys[keys.length - 1]];

    for (let i = 0; i < keys.length - 1; i++) {
        const d1 = keys[i];
        const d2 = keys[i + 1];
        if (D > d1 && D < d2) {
            return fz_table[d1] + (D - d1) * (fz_table[d2] - fz_table[d1]) / (d2 - d1);
        }
    }
    return fz_table[keys[0]];
}

// =================================================================
// STATE TRACKING & UI HELPERS
// =================================================================
let userEdited = { vc: false, fz: false, z: false, r: false };

function populateMaterialOptions() {
    const select = document.getElementById('material');
    select.innerHTML = '';
    for (const key in toolData) {
        if (!Object.prototype.hasOwnProperty.call(toolData, key)) continue;
        select.options.add(new Option(toolData[key].name, key));
    }
    if (toolData.soft_steel) {
        select.value = 'soft_steel';
    }
}

/** Keeps default corner radius R valid (< D/2) when diameter changes. */
function syncDefaultCornerRadius(D) {
    const rInput = document.getElementById('cornerRadius');
    if (!rInput || userEdited.r || D <= 0) return;
    const currentR = parseValue('cornerRadius');
    if (currentR <= 0 || currentR >= D / 2) {
        const defaultR = D >= 8 ? 1.0 : Math.max(0.2, Math.round((D * 0.125) * 10) / 10);
        rInput.value = formatDecimal(Math.min(defaultR, Math.max(0.1, D / 2 - 0.1)), 2);
    }
}

/** Updates read-only recommended ap hint based on material, R, and current ae. */
function updateApHint(material, D, R, aePercent) {
    const hintEl = document.getElementById('apHint');
    if (!hintEl) return;
    const data = toolData[material];

    if (D > 0 && R >= D / 2 - 1e-9) {
        hintEl.textContent = 'R = D/2 is a full-radius ball nose — use the Ball Nose 3D calculator.';
        return;
    }

    if (!data || D <= 0 || R <= 0 || aePercent <= 0 || aePercent > 100) {
        hintEl.textContent = 'Enter valid tool diameter D, radius R, and radial engagement ae.';
        return;
    }

    let minMult, maxMult, zoneNote;
    if (aePercent <= 40) {
        minMult = 0.20; maxMult = 0.40;
        zoneNote = 'shallow high-feed zone';
    } else if (aePercent <= 65) {
        minMult = 0.15; maxMult = 0.30;
        zoneNote = 'classic high-feed bull nose';
    } else {
        minMult = 0.10; maxMult = 0.20;
        zoneNote = 'high engagement arc — keep shallow';
    }

    const minAp = Math.min(R, Math.max(0.03, R * minMult * data.apScale));
    const maxAp = Math.min(R, Math.max(minAp, R * maxMult * data.apScale));

    hintEl.textContent = `Recommended ap for R${formatDecimal(R, 2)} at ${formatDecimal(aePercent, 0)}% ae: ${formatDecimal(minAp, 2)} – ${formatDecimal(maxAp, 2)} mm (${zoneNote}).`;
}

/** Updates read-only recommended ae hint based on material, D, R, and current ap. */
function updateAeHint(material, D, R, ap, aePercent) {
    const hintEl = document.getElementById('aeHint');
    if (!hintEl) return;
    const data = toolData[material];

    if (D > 0 && R >= D / 2 - 1e-9) {
        hintEl.textContent = 'R = D/2 is a full-radius ball nose — use the Ball Nose 3D calculator.';
        return;
    }

    if (!data || D <= 0 || R <= 0 || ap <= 0) {
        hintEl.textContent = 'Enter radial engagement between 1% and 100% of cutter diameter.';
        return;
    }

    const flatWidth = Math.max(0, D - 2 * R);
    const flatPct = (flatWidth / D) * 100;
    const activeAeMm = (aePercent > 0 && aePercent <= 100) ? D * aePercent / 100 : null;
    const activeStr = activeAeMm !== null
        ? `Stepover: ${formatDecimal(activeAeMm, 2)} mm. `
        : '';

    let minPct, maxPct;
    if (ap <= 0.30 * R) {
        minPct = 35; maxPct = 65;
    } else if (ap <= R) {
        minPct = 25; maxPct = 50;
    } else {
        minPct = 10; maxPct = 30;
    }

    const scaledMax = Math.round(maxPct * data.aeScale);
    const flatCap = Math.max(25, Math.min(75, Math.round(flatPct)));
    maxPct = Math.max(8, Math.min(flatCap, scaledMax));
    minPct = Math.max(5, Math.min(maxPct - 5, Math.round(minPct * data.aeScale)));

    const minMm = D * minPct / 100;
    const maxMm = D * maxPct / 100;
    hintEl.textContent = `${activeStr}Optimal ae at ap=${formatDecimal(ap, 2)} mm: ${minPct}–${maxPct}% (${formatDecimal(minMm, 2)}–${formatDecimal(maxMm, 2)} mm). Flat floor max (0 cusp): ${formatDecimal(flatWidth, 2)} mm (${formatDecimal(flatPct, 0)}%).`;
}

function updateStandardValues() {
    const mat = document.getElementById('material').value;
    const D = parseValue('diameter');
    const data = toolData[mat];

    syncDefaultCornerRadius(D);

    if (data && D > 0) {
        if (!userEdited.vc) document.getElementById('vc').value = data.vc;
        if (!userEdited.fz) document.getElementById('fzInitial').value = formatDecimal(getFzDefault(data.fz_table, D), 4);
        if (!userEdited.z) document.getElementById('z').value = data.z_base;
    }

    calculate();
}

// =================================================================
// MAIN CALCULATION (Bull Nose + Shallow Vc Bonus + High-ae Damping)
// =================================================================
function calculate() {
    const D = parseValue('diameter');
    const R = parseValue('cornerRadius');
    const ap = parseValue('ap');
    const aePercent = parseValue('aePercent');
    const Vc = parseValue('vc');
    const fz_base = parseValue('fzInitial');
    const z = Math.round(parseValue('z', 0));
    const maxRpm = parseValue('maxRpm');
    const material = document.getElementById('material').value;
    const matData = toolData[material];

    const resultsBox = document.getElementById('results');
    updateApHint(material, D, R, aePercent);
    updateAeHint(material, D, R, ap, aePercent);

    if (D <= 0 || Vc <= 0 || fz_base <= 0 || z < 1 || z > 12 || ap <= 0) {
        resultsBox.classList.remove('ready');
        resultsBox.innerHTML = '<p style="color:var(--text-light);text-align:center;padding:20px 0;">Please enter valid positive numbers (flutes z: 1–12).</p>';
        return;
    }

    if (R <= 0) {
        resultsBox.classList.remove('ready');
        resultsBox.innerHTML = '<p class="warning-text" style="text-align:center;">Corner radius R must be greater than 0 and less than D/2.</p>';
        return;
    }

    if (R >= D / 2 - 1e-9) {
        resultsBox.classList.remove('ready');
        resultsBox.innerHTML = '<p class="warning-text" style="text-align:center;">Corner radius R must be less than D/2 for a bull-nose cutter. For full-radius R = D/2, use the Ball Nose 3D calculator.</p>';
        return;
    }

    if (aePercent <= 0 || aePercent > 100) {
        resultsBox.classList.remove('ready');
        resultsBox.innerHTML = '<p class="warning-text" style="text-align:center;">Radial engagement must be between 1% and 100%.</p>';
        return;
    }

    resultsBox.classList.add('ready');

    // 1. Effective active diameter D_eff & axial lead angle κ_eff
    const D_eff = (ap < R)
        ? (D - 2 * R) + 2 * Math.sqrt(ap * (2 * R - ap))
        : D;
    const sinKappaAxial = (ap < R)
        ? Math.sqrt((ap / R) * (2 - ap / R))
        : 1.0;

    // 2. Axial chip thinning from effective contact angle κ_eff
    const actf = 1 / sinKappaAxial;
    const kappaDeg = Math.asin(Math.min(1, sinKappaAxial)) * 180 / PI;

    // 3. Radial chip thinning from stepover ae relative to active D_eff
    const ae_mm = D * aePercent / 100;
    const r_rad = ae_mm / D_eff;
    const sinKappaRadial = (r_rad > 0 && r_rad < 0.5)
        ? 2 * Math.sqrt(r_rad * (1 - r_rad))
        : 1.0;
    const rctf = 1 / sinKappaRadial;

    // 4. Combined chip thinning boost (capped at CHIP_THINNING_MAX)
    const rawCtf = actf * rctf;
    const ctf = Math.min(rawCtf, CHIP_THINNING_MAX);
    const ctfCapped = rawCtf > CHIP_THINNING_MAX;

    // 5. Material-scaled shallow-ap Vc bonus (high-feed effect)
    const maxBonus = matData ? matData.shallowVcBonusMax : 0.15;
    let vcBonusFactor = 1.0;
    if (ap < SHALLOW_AP_BONUS_ZERO_RATIO * R && aePercent <= SHALLOW_BONUS_MAX_AE) {
        const ratio = ap / R;
        const t = ratio <= SHALLOW_AP_BONUS_FULL_RATIO
            ? 1.0
            : (SHALLOW_AP_BONUS_ZERO_RATIO - ratio) / (SHALLOW_AP_BONUS_ZERO_RATIO - SHALLOW_AP_BONUS_FULL_RATIO);
        vcBonusFactor = 1 + maxBonus * Math.max(0, Math.min(1, t));
    }

    // 6. High-ae / full-slot damping above 70% radial engagement (1.00x -> 0.85x)
    let highAeFactor = 1.0;
    if (aePercent > HIGH_AE_START) {
        highAeFactor = 1.0 - ((aePercent - HIGH_AE_START) / (100 - HIGH_AE_START)) * (1.0 - HIGH_AE_MIN_FACTOR);
    }

    // 7. Spindle speed N based on active cutting diameter D_eff
    const vc_effective = Vc * vcBonusFactor * highAeFactor;
    const n_calc = (vc_effective * K_1000) / (PI * D_eff);
    let n = n_calc;
    let n_capped = false;
    let actualVc = vc_effective;
    if (maxRpm > 0 && n > maxRpm) {
        n = maxRpm;
        n_capped = true;
        actualVc = (n * PI * D_eff) / K_1000;
    }
    const N_Result = Math.round(n);

    // 8. Programmed feed per tooth, actual max chip thickness, and feed rates
    const fz_prog = fz_base * highAeFactor * ctf;
    const hm_actual = fz_prog * sinKappaAxial * sinKappaRadial;
    const Vf_prog = Math.round(N_Result * fz_prog * z);
    const Vf_finish = Math.round(N_Result * fz_prog * FINISH_FACTOR * z);
    const F_per_rev = fz_prog * z;

    // 9. Flat-floor width (D - 2R) & theoretical cusp height on flat surfaces
    const flatWidth = Math.max(0, D - 2 * R);
    const flatPct = (flatWidth / D) * 100;
    const overWidth = Math.max(0, ae_mm - flatWidth);
    const h_cusp = overWidth > 0
        ? R - Math.sqrt(Math.max(0, R * R - Math.pow(overWidth / 2, 2)))
        : 0;

    // 10. Safety & shop-floor warnings
    const isHardened = material === 'steel_50hrc' || material === 'steel_60hrc';
    const minHm = isHardened
        ? Math.max(0.002, 0.0014 * D)
        : Math.max(0.0035, 0.002 * D);

    const rubbingWarning = hm_actual < minHm
        ? `<p class="rubbing-warning">⚠️ Rubbing risk: Actual chip thickness h<sub>m</sub> (${formatDecimal(hm_actual, 4)} mm) is very low — risk of rubbing and work-hardening. Increase base f<sub>z</sub>, a<sub>p</sub>, or a<sub>e</sub>.</p>`
        : '';
    const highVfWarning = Vf_prog > VF_LIMIT_WARNING;
    const heavyCutWarning = ap > R && aePercent >= 50;
    const smallTipWarning = D_eff < 0.25 * D;
    const bonusPct = Math.round((vcBonusFactor - 1) * 100);
    const bonusLabel = bonusPct > 0 ? `+${bonusPct}% (× ${formatDecimal(vcBonusFactor, 2)})` : 'None';
    const cuspLabel = h_cusp === 0 ? '0 mm (flat floor)' : `${formatDecimal(h_cusp, 4)} <sub>mm</sub>`;

    // 10b. Independent Theoretical Max Feed (Edge Limit) from unedited material table
    //      Never shifts when the user manually edits #fzInitial; never alters programmed feeds.
    const tableFz = matData ? getFzDefault(matData.fz_table, D) : fz_base;
    const maxFactor = matData?.maxFactor ?? 1.60;
    const fz_prog_max = tableFz * highAeFactor * ctf * maxFactor;
    const hm_max = fz_prog_max * sinKappaAxial * sinKappaRadial;
    const Vf_max = Math.round(N_Result * fz_prog_max * z);
    const exceedsMaxLimit = Vf_prog > Vf_max || hm_actual > hm_max * 1.001;

    // 11. Render results HTML
    let resultHTML = '<h2>Results</h2>';
    resultHTML += createResultLine(
        'Spindle Speed N [rpm]:',
        `${N_Result.toLocaleString('en')}${n_capped ? ' *' : ''}`,
        n_capped ? 'capped' : '',
        'Calculated spindle speed based on active effective diameter D_eff and shallow-ap/high-ae adjustments. Red text = limited by Max RPM.'
    );
    resultHTML += createResultLine(
        'Programmed Feed V<sub>f</sub> [mm/min]:',
        Vf_prog.toLocaleString('en'),
        '',
        'Chip-thinning-compensated feed rate (fz_prog × z × N).'
    );
    resultHTML += createResultLine(
        'Finishing Feed V<sub>f</sub> [mm/min]:',
        Vf_finish.toLocaleString('en'),
        'ramp-value',
        'Conservative finishing feed (80% of programmed feed) for cleaner surface quality.'
    );

    resultHTML += '<div class="details-box">';
    resultHTML += createDetailLine('Effective Ø D<sub>eff</sub>:', formatDecimal(D_eff, 2), 'mm', 'Active cutting diameter contacting the workpiece at axial depth ap.');
    resultHTML += createDetailLine('Lead Angle κ<sub>eff</sub> (Axial):', formatDecimal(kappaDeg, 1), '°', 'Effective axial engagement angle from corner radius R and depth ap.');
    resultHTML += createDetailLine('Base f<sub>z</sub>:', formatDecimal(fz_base, 4), 'mm/z', 'Baseline feed per tooth for nominal tool diameter D.');
    resultHTML += createDetailLine('Shallow-ap V<sub>c</sub> Bonus:', bonusLabel, '', 'Material-scaled Vc increase for shallow axial cuts (ap < 0.5×R, ae ≤ 65%).');
    if (highAeFactor < 1.0) {
        resultHTML += createDetailLine('High-ae / Slot Factor:', `× ${formatDecimal(highAeFactor, 2)}`, '', 'Linear Vc & fz reduction from 1.00x at 70% ae down to 0.85x at 100% full slot.');
    }
    resultHTML += createDetailLine('Axial Thinning (ACTF):', `× ${formatDecimal(actf, 2)}`, '', 'Axial chip thinning compensation from corner radius (ap < R).');
    resultHTML += createDetailLine('Radial Thinning (RCTF):', `× ${formatDecimal(rctf, 2)}`, '', 'Radial chip thinning compensation when ae < 50% of D_eff.');
    resultHTML += createDetailLine('Combined Factor:', `× ${formatDecimal(ctf, 2)}${ctfCapped ? ' (capped)' : ''}`, '', 'Total chip thinning multiplier applied to base fz (max 3.5x).');
    resultHTML += createDetailLine('Programmed f<sub>z</sub>:', formatDecimal(fz_prog, 3), 'mm/z', 'Final compensated feed per tooth entered into CAM.');
    resultHTML += createDetailLine('Actual Chip h<sub>m</sub>:', formatDecimal(hm_actual, 4), 'mm', 'True maximum perpendicular chip thickness sheared by each edge.');
    resultHTML += createDetailLine('Feed per Rev f<sub>n</sub>:', formatDecimal(F_per_rev, 2), 'mm/rev', 'Total linear advance per spindle revolution (fz_prog × z).');
    resultHTML += createDetailLine('Stepover a<sub>e</sub>:', `${formatDecimal(ae_mm, 2)} mm`, `(${formatDecimal(aePercent, 1)}%)`, 'Radial width of cut in mm and % of nominal diameter D.');
    resultHTML += createDetailLine('Flat Floor Max a<sub>e</sub> (0 cusp):', `${formatDecimal(flatWidth, 2)} mm`, `(${formatDecimal(flatPct, 0)}%)`, 'Maximum stepover before corner radii leave cusps on a flat floor (D − 2R).');
    resultHTML += createDetailLine('Cusp Height (flat floor):', cuspLabel, '', 'Theoretical scallop height on a flat surface between adjacent passes.');
    resultHTML += createDetailLine('Actual V<sub>c</sub> (at D<sub>eff</sub>):', formatDecimal(actualVc, 0), 'm/min', 'Actual surface cutting speed at D_eff after shallow bonus, high-ae damping, and Max RPM cap.');
    resultHTML += createDetailLine(
        'Theoretical Max Feed (Edge Limit):',
        `~${Vf_max.toLocaleString('en')} <sub>mm/min</sub> (h<sub>m</sub> ${hm_max.toFixed(3)})`,
        '',
        'Independent upper chip-load ceiling at current RPM before corner-radius chipping, deflection, or flute packing (from unedited material table, unaffected by manual fz edits). Short tool life — for rigid testing only.',
        exceedsMaxLimit ? 'max-limit-exceeded' : 'max-limit-value'
    );
    resultHTML += '</div>';

    if (n_capped) resultHTML += '<p class="warning-text">* Spindle speed limited by machine max RPM</p>';
    if (ctfCapped) resultHTML += `<p class="warning-text">* Combined chip thinning (${formatDecimal(rawCtf, 2)}×) capped at ${CHIP_THINNING_MAX.toFixed(1)}× for edge safety.</p>`;
    if (smallTipWarning) resultHTML += `<p class="warning-text">* Active diameter D<sub>eff</sub> (${formatDecimal(D_eff, 2)} mm) is under 25% of D — cutting close to the slow tool center. Consider a smaller radius or deeper a<sub>p</sub>.</p>`;
    if (heavyCutWarning) resultHTML += '<p class="warning-text">* Heavy cut (a<sub>p</sub> &gt; R with a<sub>e</sub> ≥ 50%) — outside the shallow high-feed bull-nose zone. Reduce a<sub>p</sub> or a<sub>e</sub>, or use Dynamic Milling for deep axial cuts.</p>';
    if (highVfWarning) resultHTML += '<p class="warning-text">* High feed rate — verify that machine acceleration, fixture, and rigidity can handle this feed.</p>';
    if (rubbingWarning) resultHTML += rubbingWarning;
    if (exceedsMaxLimit) {
        resultHTML += `<p class="warning-text">* Programmed feed exceeds the theoretical edge limit (~${Vf_max.toLocaleString('en')} mm/min, h<sub>m</sub> ${hm_max.toFixed(3)} mm) — high risk of corner-radius chipping or flute packing.</p>`;
    }

    resultsBox.innerHTML = resultHTML;
}

// =================================================================
// EVENT LISTENERS (Single clean listener per control)
// =================================================================
function setupEventListeners() {
    ['vc', 'fzInitial', 'z', 'cornerRadius', 'ap', 'aePercent', 'maxRpm'].forEach(id => {
        const el = document.getElementById(id);
        if (!el) return;
        el.addEventListener('input', () => {
            if (id === 'vc') userEdited.vc = true;
            if (id === 'fzInitial') userEdited.fz = true;
            if (id === 'z') userEdited.z = true;
            if (id === 'cornerRadius') userEdited.r = true;
            calculate();
        });
    });

    document.getElementById('diameter').addEventListener('input', updateStandardValues);

    document.getElementById('material').addEventListener('change', () => {
        userEdited.vc = false;
        userEdited.fz = false;
        updateStandardValues();
    });
}
