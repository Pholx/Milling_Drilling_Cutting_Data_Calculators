// =================================================================
// DYNAMIC MILLING TOOL DATA & CALCULATOR LOGIC
// Pure data and calculation helpers - UI markup lives in
// Milling_Data_Calculator-Pro.html.
//
// =================================================================
// TUNABLE PARAMETERS (Safe baseline values for allround HM end mills)
// -----------------------------------------------------------------
// - toolData[mat].trochoidal : Surface speed Vc [m/min], 4-flute baseline
//     ae_percent [% of D], and base fz_table [mm/z] by diameter [1-20 mm].
// - toolTypeFactors : Standard (1.00) vs Roughing/Corncob (fz 1.38x, Vc 1.15x).
// - fluteFactorByZ : Feed per tooth multiplier normalized to z=4 (1.00).
// - fluteAeCorrection : Recommended ae multiplier by flute count z.
// - rampDefaults : Default/min/max helical ramp angle & feed reduction divisor.
// - HSM_BOOST / CHIP_THINNING_CAP : Thermal overload feed boost (1.55x) and
//     max overall chip thinning multiplier cap (3.5x) for allround end mills.
// - FINISH_FZ_FACTOR : Multiplier on base fz × fluteFactor for finishing pass.
// - toolData[mat].trochoidal.maxFactor : Independent upper chip-load ceiling
//     multiplier applied to the unedited fz_table for the informational
//     "Theoretical Max Feed (Edge Limit)" row only (never alters programmed
//     feeds or shifts when #fzInitial is edited manually).
// =================================================================

const K_1000 = 1000;
const PI = Math.PI;
const HSM_BOOST = 1.55;
const CHIP_THINNING_CAP = 3.5;
const FINISH_FZ_FACTOR = 1.0;

// =================================================================
// 1. MATERIAL DATA (Canonical 9-material order: Soft -> Hard)
// =================================================================
const toolData = {
    'nonferrous': {
        z_base: 4,
        name: 'Aluminum / Copper (< 400 N/mm²)',
        trochoidal: {
            vc: 450, ae_percent: 15, maxFactor: 1.45,
            fz_table: { 1: 0.006, 2: 0.012, 3: 0.018, 4: 0.024, 5: 0.030, 6: 0.038, 8: 0.050, 10: 0.061, 12: 0.070, 16: 0.093, 20: 0.116 }
        }
    },
    'cast_iron': {
        z_base: 4,
        name: 'Cast Iron (180–250 HB / ~700 N/mm²)',
        trochoidal: {
            vc: 140, ae_percent: 12, maxFactor: 1.75,
            fz_table: { 1: 0.0025, 2: 0.0045, 3: 0.0075, 4: 0.011, 5: 0.013, 6: 0.017, 8: 0.023, 10: 0.029, 12: 0.034, 16: 0.046, 20: 0.058 }
        }
    },
    'soft_steel': {
        z_base: 4,
        name: 'Steel: Soft (< 1080 N/mm²)',
        trochoidal: {
            vc: 160, ae_percent: 12, maxFactor: 1.80,
            fz_table: { 1: 0.002, 2: 0.004, 3: 0.007, 4: 0.010, 5: 0.012, 6: 0.016, 8: 0.022, 10: 0.028, 12: 0.032, 16: 0.044, 20: 0.055 }
        }
    },
    'stainless_austenitic': {
        z_base: 4,
        name: 'Stainless: Austenitic (< 850 N/mm²)',
        trochoidal: {
            vc: 95, ae_percent: 10, maxFactor: 1.65,
            fz_table: { 1: 0.002, 2: 0.004, 3: 0.006, 4: 0.0085, 5: 0.0105, 6: 0.0135, 8: 0.0185, 10: 0.023, 12: 0.027, 16: 0.036, 20: 0.045 }
        }
    },
    'powder_steel': {
        z_base: 4,
        name: 'Powder Steel (~250 HB / ~850 N/mm²)',
        trochoidal: {
            vc: 120, ae_percent: 10, maxFactor: 1.60,
            fz_table: { 1: 0.002, 2: 0.004, 3: 0.0065, 4: 0.0095, 5: 0.0115, 6: 0.015, 8: 0.021, 10: 0.0265, 12: 0.031, 16: 0.042, 20: 0.0525 }
        }
    },
    'hard_steel': {
        z_base: 4,
        name: 'Steel: Hard (> 1080 N/mm² / ~35 HRC)',
        trochoidal: {
            vc: 110, ae_percent: 10, maxFactor: 1.60,
            fz_table: { 1: 0.002, 2: 0.004, 3: 0.0065, 4: 0.009, 5: 0.011, 6: 0.0145, 8: 0.020, 10: 0.0255, 12: 0.030, 16: 0.041, 20: 0.051 }
        }
    },
    'toolox_44': {
        z_base: 4,
        name: 'Toolox 44 (~45 HRC / ~1450 N/mm²)',
        trochoidal: {
            vc: 100, ae_percent: 10, maxFactor: 1.50,
            fz_table: { 1: 0.002, 2: 0.004, 3: 0.006, 4: 0.009, 5: 0.011, 6: 0.014, 8: 0.020, 10: 0.025, 12: 0.030, 16: 0.040, 20: 0.050 }
        }
    },
    'steel_50hrc': {
        z_base: 4,
        name: 'Hardened Steel (~50 HRC)',
        trochoidal: {
            vc: 80, ae_percent: 6, maxFactor: 1.35,
            fz_table: { 1: 0.0015, 2: 0.003, 3: 0.005, 4: 0.007, 5: 0.008, 6: 0.010, 8: 0.013, 10: 0.016, 12: 0.020, 16: 0.027, 20: 0.033 }
        }
    },
    'steel_60hrc': {
        z_base: 4,
        name: 'Hardened Steel (~60 HRC)',
        trochoidal: {
            vc: 50, ae_percent: 4, maxFactor: 1.30,
            fz_table: { 1: 0.0015, 2: 0.0028, 3: 0.004, 4: 0.005, 5: 0.0065, 6: 0.0075, 8: 0.010, 10: 0.0125, 12: 0.015, 16: 0.020, 20: 0.025 }
        }
    }
};

// =================================================================
// 2. TOOL TYPE FACTORS
// Roughing (corncob) end mills break chips cleanly and tolerate higher load/speed.
// =================================================================
const toolTypeFactors = {
    standard: { fz: 1.00, vc: 1.00, label: 'Standard' },
    roughing: { fz: 1.38, vc: 1.15, label: 'Roughing' }
};

// =================================================================
// 3. FLUTE FACTOR (Normalized to z = 4 -> 1.00)
// =================================================================
const fluteFactorByZ = {
    1:  1.50,
    2:  1.25,
    3:  1.10,
    4:  1.00,
    5:  0.95,
    6:  0.90,
    8:  0.80,
    10: 0.75,
    12: 0.70
};

function getFluteFactor(z) {
    if (fluteFactorByZ[z] !== undefined) return fluteFactorByZ[z];
    if (z <= 1) return 1.50;
    if (z >= 12) return 0.70;

    const keys = Object.keys(fluteFactorByZ).map(Number).sort((a, b) => a - b);
    for (let i = 0; i < keys.length - 1; i++) {
        if (z > keys[i] && z < keys[i + 1]) {
            const ratio = (z - keys[i]) / (keys[i + 1] - keys[i]);
            return fluteFactorByZ[keys[i]] + ratio * (fluteFactorByZ[keys[i + 1]] - fluteFactorByZ[keys[i]]);
        }
    }
    return 1.0;
}

// =================================================================
// 4. FLUTE CORRECTION FOR RADIAL ENGAGEMENT (ae)
// More flutes put more edges into the same arc, requiring lower ae.
// =================================================================
const fluteAeCorrection = {
    1:  1.50,
    2:  1.30,
    3:  1.15,
    4:  1.00,
    5:  0.85,
    6:  0.75,
    7:  0.65,
    8:  0.55,
    9:  0.50,
    10: 0.45,
    12: 0.40
};

function getFluteAeCorrection(z) {
    if (fluteAeCorrection[z] !== undefined) return fluteAeCorrection[z];
    if (z <= 1) return 1.50;
    if (z >= 12) return 0.40;

    const keys = Object.keys(fluteAeCorrection).map(Number).sort((a, b) => a - b);
    for (let i = 0; i < keys.length - 1; i++) {
        if (z > keys[i] && z < keys[i + 1]) {
            const ratio = (z - keys[i]) / (keys[i + 1] - keys[i]);
            return fluteAeCorrection[keys[i]] + ratio * (fluteAeCorrection[keys[i + 1]] - fluteAeCorrection[keys[i]]);
        }
    }
    return 1.0;
}

function getRecommendedAe(material, z) {
    const baseAe = toolData[material]?.trochoidal?.ae_percent;
    if (baseAe === undefined) return null;
    return baseAe * getFluteAeCorrection(z);
}

// =================================================================
// 5. RAMPING DATA & AE HINTS (Canonical 9 materials)
// =================================================================
const rampDefaults = {
    'nonferrous':           { defaultAngle: 5.0, baseFactor: 1.5,  minAngle: 2.0, maxAngle: 10.0 },
    'cast_iron':            { defaultAngle: 2.0, baseFactor: 1.8,  minAngle: 1.0, maxAngle: 5.0 },
    'soft_steel':           { defaultAngle: 2.0, baseFactor: 1.8,  minAngle: 1.0, maxAngle: 5.0 },
    'stainless_austenitic': { defaultAngle: 1.5, baseFactor: 2.0,  minAngle: 1.0, maxAngle: 3.0 },
    'powder_steel':         { defaultAngle: 2.0, baseFactor: 1.85, minAngle: 1.0, maxAngle: 3.0 },
    'hard_steel':           { defaultAngle: 2.0, baseFactor: 1.85, minAngle: 1.0, maxAngle: 3.0 },
    'toolox_44':            { defaultAngle: 2.0, baseFactor: 1.9,  minAngle: 1.0, maxAngle: 3.0 },
    'steel_50hrc':          { defaultAngle: 1.5, baseFactor: 2.25, minAngle: 1.0, maxAngle: 3.0 },
    'steel_60hrc':          { defaultAngle: 1.0, baseFactor: 2.7,  minAngle: 1.0, maxAngle: 2.0 }
};

const aeHints = {
    'nonferrous':           'Aluminum / Copper — higher radial engagement supported due to low cutting forces.',
    'cast_iron':            'Cast iron — clean short-chipping cut at moderate engagement.',
    'soft_steel':           'Trochoidal strategy — low radial engagement keeps heat and tool load controlled.',
    'stainless_austenitic': 'Austenitic stainless — steady engagement and compensated feed prevent work-hardening.',
    'powder_steel':         'Powder steel (annealed/soft) — moderate engagement balances abrasion and productivity.',
    'hard_steel':           'Alloy / harder steel — moderate engagement maintains steady chip load without excess heat.',
    'toolox_44':            'Toolox 44 — controlled stepover balances tool life and MRR.',
    'steel_50hrc':          'Hardened steel (~50 HRC) — low engagement minimizes heat and edge chipping.',
    'steel_60hrc':          'Hardened steel (~60 HRC) — very low radial engagement is required for tool survival.'
};

// =================================================================
// 6. HELPER FUNCTIONS
// =================================================================
const parseValue = (id, defaultValue = 0) => {
    const value = parseFloat(String(document.getElementById(id).value).replace(',', '.'));
    return isNaN(value) ? defaultValue : value;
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

// =================================================================
// 7. STANDARD VALUES & RAMPING LOGIC
// =================================================================
const ALL_RAMP_ANGLES = [0.5, 1.0, 1.5, 2.0, 2.5, 3.0, 4.0, 5.0, 7.0, 10.0];

function updateRampAngleOptions(material) {
    const rampData = rampDefaults[material];
    const min = rampData.minAngle;
    const max = rampData.maxAngle;
    const select = document.getElementById('rampAngle');
    const prevAngle = parseValue('rampAngle');

    select.innerHTML = '';
    ALL_RAMP_ANGLES.forEach(angle => {
        if (angle >= min && angle <= max) {
            const valStr = angle.toFixed(1);
            select.appendChild(new Option(`${valStr}°`, valStr));
        }
    });

    if (userEdited.rampAngle && prevAngle >= min && prevAngle <= max) {
        select.value = prevAngle.toFixed(1);
    } else {
        select.value = rampData.defaultAngle.toFixed(1);
        userEdited.rampAngle = false;
    }
}

function updateStandardValues() {
    const mat = document.getElementById('material').value;
    const D = parseValue('diameter');
    const z = parseValue('z', 4);
    const d = toolData[mat]?.trochoidal;

    if (!d || D <= 0) return;

    if (!userEdited.vc) document.getElementById('vc').value = d.vc;
    if (!userEdited.fz) document.getElementById('fzInitial').value = formatDecimal(d.fz_table[D] || 0.032, 4);
    if (!userEdited.z) document.getElementById('z').value = toolData[mat].z_base;
    if (!userEdited.ae) {
        const recAe = getRecommendedAe(mat, z);
        if (recAe !== null) document.getElementById('aePercent').value = formatDecimal(recAe, 1);
    }

    updateRampAngleOptions(mat);
    updateAeHint(mat);
    calculate();
}

/** Updates radial engagement ae whenever flute count changes. */
function onFluteCountChange() {
    const mat = document.getElementById('material').value;
    const z = parseValue('z', 4);
    const recAe = getRecommendedAe(mat, z);
    if (recAe !== null) {
        document.getElementById('aePercent').value = formatDecimal(recAe, 1);
    }
    updateAeHint(mat);
    calculate();
}

// =================================================================
// 8. RAMP FEED DIVISOR CALCULATION
// =================================================================
function calculateRampFactor(material, selectedAngle) {
    const r = rampDefaults[material];
    const diff = selectedAngle - r.defaultAngle;
    const factor = r.baseFactor + diff * 0.15;
    return Math.max(1.3, Math.min(3.5, factor));
}

// =================================================================
// 9. MAIN CALCULATION
// =================================================================
function calculate() {
    const D = parseValue('diameter');
    const Vc = parseValue('vc');
    const fz_initial = parseValue('fzInitial');
    const z = Math.round(parseValue('z', 0));
    const aePercent = parseValue('aePercent');
    const maxRpm = parseValue('maxRpm');
    const material = document.getElementById('material').value;
    const toolType = document.getElementById('toolType').value;
    const selectedRampAngle = parseValue('rampAngle');

    const resultsBox = document.getElementById('results');
    const aeWarningElement = document.getElementById('aeWarning');

    // Keep live helper texts synced even before early returns
    updateZHint(z);
    updateAeHint(material);
    updateRampHint(material, D);

    if (D <= 0 || Vc <= 0 || z < 1 || z > 12 || fz_initial <= 0 || aePercent <= 0) {
        resultsBox.classList.remove('ready');
        resultsBox.innerHTML = '<p style="color:var(--text-light);text-align:center;padding:20px 0;">Please enter valid positive numbers (flutes z: 1–12).</p>';
        aeWarningElement.style.display = 'none';
        return;
    }

    if (aePercent > 100) {
        resultsBox.classList.remove('ready');
        resultsBox.innerHTML = '<p style="color:var(--text-light);text-align:center;padding:20px 0;">Radial engagement must be between 1% and 100%.</p>';
        aeWarningElement.style.display = 'none';
        return;
    }

    resultsBox.classList.add('ready');

    // 1. Apply tool type (Standard/Roughing) and flute count multipliers
    const toolFactors = toolTypeFactors[toolType];
    const fluteFactor = getFluteFactor(z);
    const combinedToolFactor = toolFactors.fz * fluteFactor;

    // 2. Spindle speed N and Max RPM cap
    const vc_effective = Vc * toolFactors.vc;
    let n = (vc_effective * K_1000) / (PI * D);
    let n_capped = false;
    let actualVc = vc_effective;

    if (maxRpm > 0 && n > maxRpm) {
        n = maxRpm;
        n_capped = true;
        actualVc = (n * PI * D) / K_1000;
    }
    const N_Result = Math.round(n);
    const N_Class = n_capped ? 'capped' : '';

    // 3. Radial chip thinning (RCTF) + HSM thermal compensation boost (1.55x)
    const ae_raw = D * aePercent / 100;
    const ae = Math.max(ae_raw, 0.000001);
    const fz_adjusted = fz_initial * combinedToolFactor;

    let chipThinningFactor = 1.0;
    let fz_korr = fz_adjusted;

    if (aePercent >= 50) {
        chipThinningFactor = 1.0;
        aeWarningElement.textContent = 'WARNING: Stepover ae >= 50%. Chip thinning correction is disabled — this is outside the trochoidal operating zone.';
        aeWarningElement.style.display = 'block';
    } else if (ae_raw > 0 && ae_raw < D) {
        // Exact geometric radial chip thinning factor for engagement < 50%
        const exactFactor = D / (2 * Math.sqrt(ae * (D - ae)));

        // Thermal HSM over-feed factor (short arc time keeps edge cooler so thicker
        // programmed feed avoids rubbing without overheating), capped at 3.5x
        const dynamicFactor = exactFactor * HSM_BOOST;
        chipThinningFactor = Math.min(dynamicFactor, CHIP_THINNING_CAP);
        fz_korr = fz_adjusted * chipThinningFactor;
        aeWarningElement.style.display = 'none';
    }

    // Actual geometric max chip thickness hm (capped at fz_korr when ae >= 50%)
    const hm_effective = aePercent >= 50
        ? fz_korr
        : fz_korr * ((2 * Math.sqrt(ae * (D - ae))) / D);
    const Vf_normal = Math.round(n * fz_korr * z);

    // 4. Finishing pass feed (derived from material base fz and flute factor; no chip thinning or roughing boost)
    const fz_finish_korr = Math.max(0.002, fz_initial * fluteFactor * FINISH_FZ_FACTOR);
    const Vf_finish = Math.round(n * fz_finish_korr * z);

    // 5. Helical ramp feed and minimum safe toolpath corner radius (D/2)
    const rampFactor = calculateRampFactor(material, selectedRampAngle);
    const Vf_ramp = Math.round(Vf_normal / rampFactor);
    const R_min_safe = D / 2;

    // 6. Anti-rubbing guard on actual chip thickness hm
    const isHardened = material === 'steel_50hrc' || material === 'steel_60hrc';
    const minHm = isHardened
        ? Math.max(0.0014, 0.0012 * D)
        : Math.max(0.0025, 0.0018 * D);
    const rubbingWarning = hm_effective < minHm
        ? `<p class="rubbing-warning">⚠️ Rubbing risk: Effective chip thickness h<sub>m</sub> (${formatDecimal(hm_effective, 4)} mm) is very low — risk of rubbing and work-hardening. Increase base f<sub>z</sub> or a<sub>e</sub>.</p>`
        : '';

    // 6b. Independent Theoretical Max Feed (Edge Limit) from unedited material table
    //     Never shifts when the user manually edits #fzInitial; never alters programmed feeds.
    const matTroch = toolData[material]?.trochoidal;
    const tableFz = matTroch?.fz_table?.[D] ?? fz_initial;
    const maxFactor = matTroch?.maxFactor ?? 1.60;
    const fz_korr_max = tableFz * combinedToolFactor * maxFactor * chipThinningFactor;
    const hm_max = aePercent >= 50
        ? fz_korr_max
        : fz_korr_max * ((2 * Math.sqrt(ae * (D - ae))) / D);
    const Vf_max = Math.round(n * fz_korr_max * z);
    const exceedsMaxLimit = Vf_normal > Vf_max || hm_effective > hm_max * 1.001;

    // 7. Render results HTML
    let resultHTML = '<h2>Results</h2>';

    resultHTML += createResultLine(
        'Spindle Speed N [rpm]:',
        `${N_Result.toLocaleString('en')}${n_capped ? ' *' : ''}`,
        N_Class,
        'Calculated spindle speed. Red text = limited by Machine Max RPM.'
    );
    resultHTML += createResultLine(
        'Roughing Feed (Straight) [mm/min]:',
        Vf_normal.toLocaleString('en'),
        '',
        'Programmed dynamic roughing feed rate (fz_prog × z × N).'
    );
    resultHTML += createResultLine(
        'Finishing Feed [mm/min]:',
        Vf_finish.toLocaleString('en'),
        '',
        'Conservative finishing pass feed rate for light radial stock.'
    );
    resultHTML += createResultLine(
        `Ramping ${selectedRampAngle.toFixed(1)}° Helical [mm/min]:`,
        Vf_ramp.toLocaleString('en'),
        'ramp-value',
        'Reduced helical entry feed rate at the chosen ramp angle.'
    );

    resultHTML += '<div class="details-box">';
    resultHTML += createDetailLine('Programmed fz:', formatDecimal(fz_korr, 3), 'mm/z', 'Final chip-thinning-compensated feed per tooth entered into CAM.');
    resultHTML += createDetailLine('Effective hm:', formatDecimal(hm_effective, 4), 'mm', 'Actual maximum radial chip thickness sheared by the edge.');
    resultHTML += createDetailLine('Base fz:', formatDecimal(fz_initial, 4), 'mm/z', '4-flute reference feed per tooth before multipliers.');
    resultHTML += createDetailLine('Tool type factor:', `× ${formatDecimal(toolFactors.fz, 2)} (${toolFactors.label})`, '', 'Feed multiplier for standard vs. serrated roughing end mill.');
    resultHTML += createDetailLine('Flute factor:', `× ${formatDecimal(fluteFactor, 2)} (z=${z})`, '', 'Per-tooth feed adjustment relative to a 4-flute baseline.');
    resultHTML += createDetailLine('Chip thinning:', `× ${formatDecimal(chipThinningFactor, 2)}`, '', 'Radial chip thinning + 1.55x HSM boost, capped at 3.5x.');
    resultHTML += createDetailLine('Finishing fz:', formatDecimal(fz_finish_korr, 3), 'mm/z', 'Finishing feed per tooth derived from material base fz and flute factor (no chip thinning or roughing boost).');
    resultHTML += createDetailLine('Stepover ae:', aePercent + ' %', `(${formatDecimal(ae_raw, 2)} mm)`, 'Radial stepover as % of D and actual width in mm.');
    resultHTML += createDetailLine('Toolpath Radius (Min Safe):', '≥ ' + formatDecimal(R_min_safe, 2), 'mm', 'Minimum trochoidal corner/arc radius (>= D/2) to prevent full-width overload.');
    resultHTML += createDetailLine('Ramp Feed Factor:', formatDecimal(rampFactor, 2), '×', 'Divisor reducing straight roughing feed during helical entry.');
    resultHTML += createDetailLine('Cutting Speed Vc:', formatDecimal(actualVc, 0), 'm/min', 'Actual surface speed after tool bonus and Max RPM cap.');
    resultHTML += createDetailLine(
        'Theoretical Max Feed (Edge Limit):',
        `~${Vf_max.toLocaleString('en')} <sub>mm/min</sub> (h<sub>m</sub> ${hm_max.toFixed(3)})`,
        '',
        'Independent upper chip-load ceiling at current RPM before edge chipping, deflection, or flute packing (from unedited material table, unaffected by manual fz edits). Short tool life — for rigid testing only.',
        exceedsMaxLimit ? 'max-limit-exceeded' : 'max-limit-value'
    );
    resultHTML += '</div>';

    if (n_capped) {
        resultHTML += '<p class="warning-text">* Limited by machine max RPM</p>';
    }
    if (rubbingWarning) {
        resultHTML += rubbingWarning;
    }
    if (exceedsMaxLimit) {
        resultHTML += `<p class="warning-text">* Programmed feed exceeds the theoretical edge limit (~${Vf_max.toLocaleString('en')} mm/min, h<sub>m</sub> ${hm_max.toFixed(3)} mm) — high risk of edge chipping, deflection, or flute packing.</p>`;
    }

    resultsBox.innerHTML = resultHTML;
}

// =================================================================
// 10. UI STATE TRACKING & EVENT WIRING
// =================================================================
let userEdited = { vc: false, fz: false, z: false, ae: false, rampAngle: false };

function updateZHint(z) {
    const hintEl = document.getElementById('zHint');
    if (!hintEl) return;
    if (z >= 1 && z <= 12) {
        hintEl.textContent = `Flute factor: ×${formatDecimal(getFluteFactor(z), 2)} (z=${z}) · changing z updates recommended ae automatically.`;
    } else {
        hintEl.textContent = 'Enter a valid flute count (1–12).';
    }
}

function updateAeHint(material) {
    const hintEl = document.getElementById('aeHint');
    if (!hintEl) return;
    const D = parseValue('diameter');
    const z = Math.round(parseValue('z', 0));
    const aePercent = parseValue('aePercent');
    const recAe = (z >= 1 && z <= 12) ? getRecommendedAe(material, z) : null;
    const baseHint = aeHints[material] || '';

    const activePrefix = (D > 0 && aePercent > 0 && aePercent <= 100)
        ? `Stepover: ${formatDecimal(D * aePercent / 100, 2)} mm. `
        : '';
    const recPart = (recAe !== null && D > 0)
        ? `Recommended for ${z} flutes: ${formatDecimal(recAe, 1)}% (${formatDecimal(D * recAe / 100, 2)} mm) · typical ap: ${formatDecimal(D * 1.5, 1)}–${formatDecimal(D * 2, 1)} mm (1.5–2×D). `
        : (recAe !== null ? `Recommended ae for ${z} flutes: ${formatDecimal(recAe, 1)} %. ` : '');

    hintEl.textContent = `${activePrefix}${recPart}${baseHint}`;
}

function updateRampHint(material, D) {
    const hintEl = document.getElementById('rampHint');
    if (!hintEl) return;
    const r = rampDefaults[material];
    if (D > 0 && r) {
        hintEl.textContent = `Recommended helix Ø: ${formatDecimal(D * 1.4, 1)} – ${formatDecimal(D * 1.8, 1)} mm (1.4–1.8×D) · material angle range: ${formatDecimal(r.minAngle, 1)}°–${formatDecimal(r.maxAngle, 1)}°.`;
    } else {
        hintEl.textContent = '';
    }
}

function setupEventListeners() {
    ['vc', 'fzInitial', 'aePercent', 'maxRpm'].forEach(id => {
        const el = document.getElementById(id);
        if (!el) return;
        el.addEventListener('input', () => {
            if (id === 'vc') userEdited.vc = true;
            if (id === 'fzInitial') userEdited.fz = true;
            if (id === 'aePercent') userEdited.ae = true;
            calculate();
        });
    });

    document.getElementById('z').addEventListener('input', () => {
        userEdited.z = true;
        onFluteCountChange();
    });

    document.getElementById('material').addEventListener('change', () => {
        userEdited.vc = false;
        userEdited.fz = false;
        userEdited.ae = false;
        updateStandardValues();
    });
    document.getElementById('diameter').addEventListener('change', updateStandardValues);
    document.getElementById('toolType').addEventListener('change', calculate);
    document.getElementById('rampAngle').addEventListener('change', () => {
        userEdited.rampAngle = true;
        calculate();
    });
}
