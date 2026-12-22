// =================================================================
// BALL NOSE 3D TOOL DATA & CALCULATOR LOGIC
// Covers full-radius solid carbide ball-nose end mills (R = D/2)
// with simultaneous 3-zone slope output (no slope dropdown needed):
//   1. Flat Floor (0° — Tip): 0.55x dead-center protection, no Vc bonus
//   2. 3D Contour (15°–45°, calculated at 30°)
//   3. Steep / Vertical Wall (60°–90°, calculated at 90° / full D)
//
// Features:
//   - Effective active diameter (D_eff) RPM per surface angle zone
//   - D_eff-proportional base fz scaling (protects small ball contact)
//   - Combined axial (ap/R) + radial (ae/D_eff) chip thinning
//   - Material-scaled shallow-ap Vc bonus (disabled at 0° flat tip)
//   - High-ae / full-slot damping (ae > 70%)
//   - Finishing Feed (80%) for each of the 3 zones
//   - Theoretical scallop (cusp) height & coupled ap/ae hints
//
// =================================================================
// TUNABLE PARAMETERS (Safe baseline values for allround HM ball mills)
// -----------------------------------------------------------------
// - CHIP_THINNING_MAX (3.5) : Upper cap on combined ACTF * RCTF boost.
// - FINISH_FACTOR (0.80) : Feed multiplier for finishing pass preset.
// - VF_LIMIT_WARNING (8000 mm/min) : Machine feed verification warning.
// - SHALLOW_AP_BONUS_FULL_RATIO (0.15) : ap/R <= 0.15 gets full material
//     shallowVcBonusMax (when ae <= SHALLOW_BONUS_MAX_AE, slope > 0°).
// - SHALLOW_AP_BONUS_ZERO_RATIO (0.50) : ap/R >= 0.50 gets 0% Vc bonus.
// - SHALLOW_BONUS_MAX_AE (65%) : No shallow Vc bonus above 65% ae.
// - HIGH_AE_START (70%) / HIGH_AE_MIN_FACTOR (0.85) : Linear reduction
//     on both Vc and fz from 1.00x at 70% ae down to 0.85x at 100% ae.
// - BALL_CENTER_CUT_FACTOR (0.55) : Feed reduction at β = 0° (flat tip
//     cutting where center Vc = 0). Shallow Vc bonus disabled at 0°.
// - CONTOUR_CALC_ANGLE_DEG (30) : Representative angle for 15°–45° zone.
// - toolData[mat] : Vc [m/min], z_base, fz_table [1-25 mm], plus
//     shallowVcBonusMax, apScale, and aeScale for material adaptation.
// - toolData[mat].maxFactor : Independent upper chip-load ceiling multiplier
//     applied to the unedited fz_table for the informational "Theoretical Max
//     Feed (0° / 30° / 90°)" row only (never alters programmed feeds or shifts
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

const BALL_CENTER_CUT_FACTOR = 0.55;
const CONTOUR_CALC_ANGLE_DEG = 30;

// Canonical 9-material order (Soft -> Hard)
const toolData = {
    'nonferrous': {
        z_base: 3,
        name: 'Aluminum / Copper (< 400 N/mm²)',
        vc: 400,
        shallowVcBonusMax: 0.25,
        apScale: 1.25,
        aeScale: 1.15,
        maxFactor: 1.55,
        fz_table: { 1: 0.008, 2: 0.015, 3: 0.022, 4: 0.030, 6: 0.044, 8: 0.058, 10: 0.072, 12: 0.085, 16: 0.110, 20: 0.135, 25: 0.160 }
    },
    'cast_iron': {
        z_base: 4,
        name: 'Cast Iron (180–250 HB / ~700 N/mm²)',
        vc: 135,
        shallowVcBonusMax: 0.20,
        apScale: 1.00,
        aeScale: 1.00,
        maxFactor: 1.60,
        fz_table: { 1: 0.005, 2: 0.010, 3: 0.015, 4: 0.020, 6: 0.030, 8: 0.040, 10: 0.050, 12: 0.060, 16: 0.078, 20: 0.095, 25: 0.115 }
    },
    'soft_steel': {
        z_base: 4,
        name: 'Steel: Soft (< 1080 N/mm²)',
        vc: 150,
        shallowVcBonusMax: 0.20,
        apScale: 1.00,
        aeScale: 1.00,
        maxFactor: 1.60,
        fz_table: { 1: 0.005, 2: 0.010, 3: 0.015, 4: 0.020, 6: 0.030, 8: 0.038, 10: 0.048, 12: 0.056, 16: 0.072, 20: 0.088, 25: 0.105 }
    },
    'stainless_austenitic': {
        z_base: 4,
        name: 'Stainless: Austenitic (< 850 N/mm²)',
        vc: 85,
        shallowVcBonusMax: 0.12,
        apScale: 0.85,
        aeScale: 0.80,
        maxFactor: 1.50,
        fz_table: { 1: 0.004, 2: 0.008, 3: 0.012, 4: 0.016, 6: 0.024, 8: 0.032, 10: 0.040, 12: 0.048, 16: 0.062, 20: 0.076, 25: 0.090 }
    },
    'powder_steel': {
        z_base: 4,
        name: 'Powder Steel (~250 HB / ~850 N/mm²)',
        vc: 110,
        shallowVcBonusMax: 0.15,
        apScale: 0.90,
        aeScale: 0.90,
        maxFactor: 1.50,
        fz_table: { 1: 0.0045, 2: 0.009, 3: 0.013, 4: 0.018, 6: 0.027, 8: 0.035, 10: 0.044, 12: 0.052, 16: 0.067, 20: 0.082, 25: 0.098 }
    },
    'hard_steel': {
        z_base: 4,
        name: 'Steel: Hard (> 1080 N/mm² / ~35 HRC)',
        vc: 100,
        shallowVcBonusMax: 0.15,
        apScale: 0.85,
        aeScale: 0.85,
        maxFactor: 1.45,
        fz_table: { 1: 0.0045, 2: 0.009, 3: 0.013, 4: 0.017, 6: 0.026, 8: 0.034, 10: 0.042, 12: 0.050, 16: 0.064, 20: 0.078, 25: 0.094 }
    },
    'toolox_44': {
        z_base: 4,
        name: 'Toolox 44 (~45 HRC / ~1450 N/mm²)',
        vc: 85,
        shallowVcBonusMax: 0.12,
        apScale: 0.75,
        aeScale: 0.75,
        maxFactor: 1.40,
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

/** Linearly interpolates base fz from the table for any diameter D. */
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
let userEdited = { vc: false, fz: false, z: false };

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

/** Updates read-only ball radius hint under diameter input. */
function updateRadiusHint(D) {
    const hintEl = document.getElementById('radiusHint');
    if (!hintEl) return;
    if (D > 0) {
        hintEl.textContent = `Ball radius R = D / 2 = ${formatDecimal(D / 2, 2)} mm.`;
    } else {
        hintEl.textContent = 'Enter a positive ball-nose diameter D.';
    }
}

/** Updates read-only recommended ap hint based on material, R, and current ae. */
function updateApHint(material, D, R, aePercent) {
    const hintEl = document.getElementById('apHint');
    if (!hintEl) return;
    const data = toolData[material];

    if (!data || D <= 0 || R <= 0 || aePercent <= 0 || aePercent > 100) {
        hintEl.textContent = 'Enter valid tool diameter D and radial engagement ae.';
        return;
    }

    let minMult, maxMult, zoneNote;
    if (aePercent <= 20) {
        minMult = 0.05; maxMult = 0.20;
        zoneNote = '3D ball finishing';
    } else {
        minMult = 0.05; maxMult = 0.12;
        zoneNote = 'higher ball stepover — keep shallow';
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

    if (!data || D <= 0 || R <= 0 || ap <= 0) {
        hintEl.textContent = 'Enter radial engagement between 1% and 100% of cutter diameter.';
        return;
    }

    const activeAeMm = (aePercent > 0 && aePercent <= 100) ? D * aePercent / 100 : null;
    const activeStr = activeAeMm !== null
        ? `Stepover: ${formatDecimal(activeAeMm, 2)} mm. `
        : '';

    let minPct = 5;
    let maxPct = ap <= 0.25 * R ? 20 : 15;
    minPct = Math.max(3, Math.round(minPct * data.aeScale));
    maxPct = Math.max(minPct + 2, Math.min(40, Math.round(maxPct * data.aeScale)));

    const minMm = D * minPct / 100;
    const maxMm = D * maxPct / 100;
    hintEl.textContent = `${activeStr}Optimal ae at ap=${formatDecimal(ap, 2)} mm: ${minPct}–${maxPct}% (${formatDecimal(minMm, 2)}–${formatDecimal(maxMm, 2)} mm).`;
}

function updateStandardValues() {
    const mat = document.getElementById('material').value;
    const D = parseValue('diameter');
    const data = toolData[mat];

    updateRadiusHint(D);

    if (data && D > 0) {
        if (!userEdited.vc) document.getElementById('vc').value = data.vc;
        if (!userEdited.fz) document.getElementById('fzInitial').value = formatDecimal(getFzDefault(data.fz_table, D), 4);
        if (!userEdited.z) document.getElementById('z').value = data.z_base;
    }

    calculate();
}

// =================================================================
// ZONE CALCULATION HELPER (Flat 0° / 3D Contour 30° / Steep Wall 90°)
// =================================================================
function computeBallZone(label, shortLabel, slopeDeg, params) {
    const { D, R, ap, aePercent, Vc, fz_base, z, maxRpm, matData, isHardened, highAeFactor } = params;

    // 1. Active cutting diameter D_eff & axial lead angle κ_eff
    let D_eff, sinKappaAxial;
    if (slopeDeg >= 90 || ap >= R) {
        D_eff = D;
        sinKappaAxial = 1.0;
    } else {
        const alphaRad = Math.acos(Math.max(-1, Math.min(1, 1 - ap / R)));
        const thetaMax = Math.min(PI / 2, (slopeDeg * PI / 180) + alphaRad);
        sinKappaAxial = Math.sin(thetaMax);
        D_eff = D * sinKappaAxial;
    }

    // 2. Axial & radial chip thinning relative to active D_eff
    const actf = 1 / sinKappaAxial;
    const ae_mm = D * aePercent / 100;
    const r_rad = ae_mm / D_eff;
    const sinKappaRadial = (r_rad > 0 && r_rad < 0.5)
        ? 2 * Math.sqrt(r_rad * (1 - r_rad))
        : 1.0;
    const rctf = 1 / sinKappaRadial;
    const rawCtf = actf * rctf;
    const ctf = Math.min(rawCtf, CHIP_THINNING_MAX);
    const ctfCapped = rawCtf > CHIP_THINNING_MAX;

    // 3. Shallow-ap Vc bonus (disabled at β = 0° flat tip cutting)
    const maxBonus = matData ? matData.shallowVcBonusMax : 0.15;
    let vcBonusFactor = 1.0;
    if (slopeDeg > 0 && ap < SHALLOW_AP_BONUS_ZERO_RATIO * R && aePercent <= SHALLOW_BONUS_MAX_AE) {
        const ratio = ap / R;
        const t = ratio <= SHALLOW_AP_BONUS_FULL_RATIO
            ? 1.0
            : (SHALLOW_AP_BONUS_ZERO_RATIO - ratio) / (SHALLOW_AP_BONUS_ZERO_RATIO - SHALLOW_AP_BONUS_FULL_RATIO);
        vcBonusFactor = 1 + maxBonus * Math.max(0, Math.min(1, t));
    }

    // 4. Spindle speed N based on active D_eff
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

    // 5. D_eff-scaled fz + dead-center protection factor at β = 0°
    const nominalTableFz = matData ? getFzDefault(matData.fz_table, D) : 0;
    const activeTableFz = matData ? getFzDefault(matData.fz_table, D_eff) : 0;
    const ballDeffScale = nominalTableFz > 0
        ? Math.min(1.0, activeTableFz / nominalTableFz)
        : 1.0;
    const centerCutFactor = slopeDeg === 0 ? BALL_CENTER_CUT_FACTOR : 1.0;

    const fz_prog = fz_base * ballDeffScale * centerCutFactor * highAeFactor * ctf;
    const hm_actual = fz_prog * sinKappaAxial * sinKappaRadial;
    const Vf_prog = Math.round(N_Result * fz_prog * z);
    const Vf_finish = Math.round(N_Result * fz_prog * FINISH_FACTOR * z);

    // 6. Anti-rubbing check scaled to active diameter D_eff
    const minHm = isHardened
        ? Math.max(0.0015, 0.0012 * D_eff)
        : Math.max(0.003, 0.0018 * D_eff);
    const isRubbing = hm_actual < minHm;

    // 6b. Independent Theoretical Max Feed (Edge Limit) from unedited material table
    //     Preserves D_eff scaling and 0.55x flat-tip dead-center protection; never shifts with manual #fzInitial edits.
    const tableFz = nominalTableFz > 0 ? nominalTableFz : fz_base;
    const maxFactor = matData?.maxFactor ?? 1.50;
    const fz_prog_max = tableFz * ballDeffScale * centerCutFactor * highAeFactor * ctf * maxFactor;
    const hm_max = fz_prog_max * sinKappaAxial * sinKappaRadial;
    const Vf_max = Math.round(N_Result * fz_prog_max * z);
    const exceedsMaxLimit = Vf_prog > Vf_max || hm_actual > hm_max * 1.001;

    return {
        label,
        shortLabel,
        slopeDeg,
        D_eff,
        actf,
        rctf,
        rawCtf,
        ctf,
        ctfCapped,
        vcBonusFactor,
        N_Result,
        n_capped,
        actualVc,
        ballDeffScale,
        centerCutFactor,
        fz_prog,
        hm_actual,
        Vf_prog,
        Vf_finish,
        minHm,
        isRubbing,
        fz_prog_max,
        hm_max,
        Vf_max,
        exceedsMaxLimit
    };
}

function renderZoneCard(zone) {
    return `
        <div class="zone-card">
            <div class="zone-card-title">${zone.label}</div>
            ${createResultLine(
                'Spindle Speed N [rpm]:',
                `${zone.N_Result.toLocaleString('en')}${zone.n_capped ? ' *' : ''}`,
                zone.n_capped ? 'capped' : '',
                `Calculated spindle speed for ${zone.label} at active diameter D_eff = ${formatDecimal(zone.D_eff, 2)} mm. Red text = limited by Max RPM.`
            )}
            ${createResultLine(
                'Programmed Feed V<sub>f</sub> [mm/min]:',
                zone.Vf_prog.toLocaleString('en'),
                '',
                `Chip-thinning-compensated feed rate for ${zone.label} (fz_prog × z × N).`
            )}
            ${createResultLine(
                'Finishing Feed V<sub>f</sub> [mm/min]:',
                zone.Vf_finish.toLocaleString('en'),
                'ramp-value',
                `Conservative finishing feed (80% of programmed feed) for ${zone.label}.`
            )}
        </div>
    `;
}

// =================================================================
// MAIN CALCULATION (3 Simultaneous Zones: 0°, 30°, 90°)
// =================================================================
function calculate() {
    const D = parseValue('diameter');
    const R = D > 0 ? D / 2 : 0;
    const ap = parseValue('ap');
    const aePercent = parseValue('aePercent');
    const Vc = parseValue('vc');
    const fz_base = parseValue('fzInitial');
    const z = Math.round(parseValue('z', 0));
    const maxRpm = parseValue('maxRpm');
    const material = document.getElementById('material').value;
    const matData = toolData[material];

    const resultsBox = document.getElementById('results');
    updateRadiusHint(D);
    updateApHint(material, D, R, aePercent);
    updateAeHint(material, D, R, ap, aePercent);

    if (D <= 0 || Vc <= 0 || fz_base <= 0 || z < 1 || z > 12 || ap <= 0) {
        resultsBox.classList.remove('ready');
        resultsBox.innerHTML = '<p style="color:var(--text-light);text-align:center;padding:20px 0;">Please enter valid positive numbers (flutes z: 1–12).</p>';
        return;
    }

    if (aePercent <= 0 || aePercent > 100) {
        resultsBox.classList.remove('ready');
        resultsBox.innerHTML = '<p class="warning-text" style="text-align:center;">Radial engagement must be between 1% and 100%.</p>';
        return;
    }

    resultsBox.classList.add('ready');

    // High-ae / full-slot damping above 70% radial engagement (1.00x -> 0.85x)
    let highAeFactor = 1.0;
    if (aePercent > HIGH_AE_START) {
        highAeFactor = 1.0 - ((aePercent - HIGH_AE_START) / (100 - HIGH_AE_START)) * (1.0 - HIGH_AE_MIN_FACTOR);
    }

    const isHardened = material === 'steel_50hrc' || material === 'steel_60hrc';
    const params = { D, R, ap, aePercent, Vc, fz_base, z, maxRpm, matData, isHardened, highAeFactor };

    const flatZone = computeBallZone('Flat Floor (0° — Tip)', 'Flat 0°', 0, params);
    const contourZone = computeBallZone('3D Contour (15°–45° · calc 30°)', '3D 30°', CONTOUR_CALC_ANGLE_DEG, params);
    const wallZone = computeBallZone('Steep / Vertical Wall (60°–90° · full Ø)', 'Wall 90°', 90, params);
    const zones = [flatZone, contourZone, wallZone];

    // Theoretical scallop (cusp) height for full-radius ball nose
    const ae_mm = D * aePercent / 100;
    const h_cusp = R - Math.sqrt(Math.max(0, R * R - Math.pow(ae_mm / 2, 2)));

    // Render 3 zone cards
    let resultHTML = '<h2>Results — 3 Slope Zones</h2>';
    resultHTML += renderZoneCard(flatZone);
    resultHTML += renderZoneCard(contourZone);
    resultHTML += renderZoneCard(wallZone);

    // Compact comparison details box (0° / 30° / 90°)
    const bonusPct = Math.round((contourZone.vcBonusFactor - 1) * 100);
    const bonusLabel = bonusPct > 0 ? `+${bonusPct}% (× ${formatDecimal(contourZone.vcBonusFactor, 2)})` : 'None';

    resultHTML += '<div class="details-box">';
    resultHTML += createDetailLine('Ball Radius R:', formatDecimal(R, 2), 'mm', 'Full ball nose radius (R = D / 2).');
    resultHTML += createDetailLine('Base f<sub>z</sub> (at full D):', formatDecimal(fz_base, 4), 'mm/z', 'Baseline feed per tooth for nominal tool diameter D.');
    resultHTML += createDetailLine('Effective Ø D<sub>eff</sub> (0° / 30° / 90°):', `${formatDecimal(flatZone.D_eff, 2)} / ${formatDecimal(contourZone.D_eff, 2)} / ${formatDecimal(wallZone.D_eff, 2)}`, 'mm', 'Active cutting diameter at each surface angle zone.');
    resultHTML += createDetailLine('D<sub>eff</sub> f<sub>z</sub> Scale (0° / 30° / 90°):', `× ${formatDecimal(flatZone.ballDeffScale, 2)} / ${formatDecimal(contourZone.ballDeffScale, 2)} / ${formatDecimal(wallZone.ballDeffScale, 2)}`, '', 'Scales base fz proportionally down to active D_eff to protect small tip contact.');
    resultHTML += createDetailLine('Flat Tip Factor (β = 0°):', `× ${formatDecimal(BALL_CENTER_CUT_FACTOR, 2)}`, '', 'Dead-center feed protection applied only in the Flat 0° zone where the ball center has 0 m/min speed.');
    resultHTML += createDetailLine('Shallow-a<sub>p</sub> V<sub>c</sub> Bonus (3D / Wall):', bonusLabel, '', 'Material-scaled Vc increase for shallow axial cuts (ap < 0.5×R, ae ≤ 65%). Disabled at Flat 0°.');
    if (highAeFactor < 1.0) {
        resultHTML += createDetailLine('High-ae / Slot Factor:', `× ${formatDecimal(highAeFactor, 2)}`, '', 'Linear Vc & fz reduction from 1.00x at 70% ae down to 0.85x at 100% full slot.');
    }
    resultHTML += createDetailLine('Combined CTF (0° / 30° / 90°):', `× ${formatDecimal(flatZone.ctf, 2)} / ${formatDecimal(contourZone.ctf, 2)} / ${formatDecimal(wallZone.ctf, 2)}`, '', 'Combined axial × radial chip thinning factor (capped at 3.5x).');
    resultHTML += createDetailLine('Programmed f<sub>z</sub> (0° / 30° / 90°):', `${formatDecimal(flatZone.fz_prog, 3)} / ${formatDecimal(contourZone.fz_prog, 3)} / ${formatDecimal(wallZone.fz_prog, 3)}`, 'mm/z', 'Final compensated feed per tooth per zone.');
    resultHTML += createDetailLine('Actual Chip h<sub>m</sub> (0° / 30° / 90°):', `${formatDecimal(flatZone.hm_actual, 4)} / ${formatDecimal(contourZone.hm_actual, 4)} / ${formatDecimal(wallZone.hm_actual, 4)}`, 'mm', 'True maximum perpendicular chip thickness per edge in each zone.');
    resultHTML += createDetailLine('Actual V<sub>c</sub> (0° / 30° / 90°):', `${formatDecimal(flatZone.actualVc, 0)} / ${formatDecimal(contourZone.actualVc, 0)} / ${formatDecimal(wallZone.actualVc, 0)}`, 'm/min', 'Actual cutting speed at D_eff after shallow bonus, high-ae damping, and Max RPM cap.');
    resultHTML += createDetailLine('Stepover a<sub>e</sub>:', `${formatDecimal(ae_mm, 2)} mm`, `(${formatDecimal(aePercent, 1)}%)`, 'Radial stepover between adjacent 3D passes.');
    resultHTML += createDetailLine('Cusp Height (stepover):', `${formatDecimal(h_cusp, 4)} <sub>mm</sub>`, '', 'Theoretical scallop height left on the part between adjacent ball-nose passes.');
    const anyExceedsMax = zones.some(zn => zn.exceedsMaxLimit);
    resultHTML += createDetailLine(
        'Theoretical Max Feed (0° / 30° / 90°):',
        `~${flatZone.Vf_max.toLocaleString('en')} / ${contourZone.Vf_max.toLocaleString('en')} / ${wallZone.Vf_max.toLocaleString('en')}`,
        'mm/min',
        'Independent upper chip-load ceiling per slope zone at current RPM before ball-edge chipping or deflection (from unedited material table, unaffected by manual fz edits; preserves 0.55x Flat 0° tip protection). Short tool life — for rigid testing only.',
        anyExceedsMax ? 'max-limit-exceeded' : 'max-limit-value'
    );
    resultHTML += '</div>';

    // Deduplicated warnings across all 3 zones
    const cappedZones = zones.filter(zn => zn.n_capped).map(zn => zn.shortLabel);
    if (cappedZones.length > 0) {
        resultHTML += `<p class="warning-text">* Spindle speed limited by machine max RPM (${cappedZones.join(', ')}).</p>`;
    }
    const ctfCappedZones = zones.filter(zn => zn.ctfCapped).map(zn => zn.shortLabel);
    if (ctfCappedZones.length > 0) {
        resultHTML += `<p class="warning-text">* Combined chip thinning capped at ${CHIP_THINNING_MAX.toFixed(1)}× for edge safety (${ctfCappedZones.join(', ')}).</p>`;
    }

    resultHTML += '<p class="warning-text">* Flat Floor (0°): ball tip center has 0 m/min cutting speed — feed is reduced (0.55×) and shallow V<sub>c</sub> bonus is disabled. Tilt 10°–15° if possible and use the 3D Contour zone for best feed and tool life.</p>';

    if (flatZone.D_eff < 0.25 * D) {
        resultHTML += `<p class="warning-text">* Flat active diameter D<sub>eff</sub> (${formatDecimal(flatZone.D_eff, 2)} mm) is under 25% of D — very close to the slow ball center.</p>`;
    }
    if (ap > R && aePercent >= 50) {
        resultHTML += '<p class="warning-text">* Heavy cut (a<sub>p</sub> &gt; R with a<sub>e</sub> ≥ 50%) — outside the 3D finishing zone. Reduce a<sub>p</sub> or a<sub>e</sub>, or rough with Dynamic Milling first.</p>';
    }
    if (zones.some(zn => zn.Vf_prog > VF_LIMIT_WARNING)) {
        resultHTML += '<p class="warning-text">* High feed rate — verify that machine look-ahead, acceleration, and fixture rigidity can handle this feed.</p>';
    }

    const rubbingZones = zones.filter(zn => zn.isRubbing);
    if (rubbingZones.length > 0) {
        const names = rubbingZones.map(zn => zn.shortLabel).join(', ');
        const minFound = Math.min(...rubbingZones.map(zn => zn.hm_actual));
        resultHTML += `<p class="rubbing-warning">⚠️ Rubbing risk (${names}): Actual chip thickness h<sub>m</sub> down to ${formatDecimal(minFound, 4)} mm is very low — risk of rubbing and work-hardening. Increase base f<sub>z</sub>, a<sub>p</sub>, or a<sub>e</sub>.</p>`;
    }
    const exceededZones = zones.filter(zn => zn.exceedsMaxLimit);
    if (exceededZones.length > 0) {
        const names = exceededZones.map(zn => zn.shortLabel).join(', ');
        resultHTML += `<p class="warning-text">* Programmed feed exceeds the theoretical edge limit (${names}) — high risk of ball-edge chipping or deflection.</p>`;
    }

    resultsBox.innerHTML = resultHTML;
}

// =================================================================
// EVENT LISTENERS (Single clean listener per control)
// =================================================================
function setupEventListeners() {
    ['vc', 'fzInitial', 'z', 'ap', 'aePercent', 'maxRpm'].forEach(id => {
        const el = document.getElementById(id);
        if (!el) return;
        el.addEventListener('input', () => {
            if (id === 'vc') userEdited.vc = true;
            if (id === 'fzInitial') userEdited.fz = true;
            if (id === 'z') userEdited.z = true;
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
