// =================================================================
// SLITTING CUTTER TOOL DATA & CALCULATOR LOGIC
// Pure data and calculation logic - UI markup lives in
// Slitting-cutter_Data_Calculator-Pro.html.
//
// =================================================================
// TUNABLE PARAMETERS (Safe baseline values for allround slitting saws)
// -----------------------------------------------------------------
// - Z_SCALING_CAP (96) : Allows saw blades up to 96 teeth to scale
//     linearly by baseZ / z without losing chip load proportion.
// - CHIP_THINNING_MAX (2.5) : Upper cap on RCTF feed boost when ae < 50%.
// - FZ_TABLE_FACTOR_HM / _HSS : Table lookup factor (0.90 HM / 0.95 HSS).
// - FZ_SAFETY_FACTOR_HM / _HSS : Runtime safety factor (0.85 HM / 0.90 HSS).
// - VF_LIMIT_WARNING (8000 mm/min) / F_REV_LIMIT_WARNING (3.0 mm/rev)
// - hssSawMaterials (8 canonical keys, excludes ~60 HRC)
// - carbideSawMaterials / indexableMaterials (9 canonical keys)
// - ldCorrection : Overhang L/D ratio penalties on Vc & fz.
// - maxFactorByTool : Independent upper chip-load multiplier by tool type
//     and material applied to the unedited fz table for the informational
//     "Theoretical Max Feed (Edge Limit)" row only (never alters programmed
//     feeds or shifts when #fzInitial is edited manually).
// =================================================================

const K_1000 = 1000;
const PI = Math.PI;

const Z_SCALING_CAP = 96;
const VF_LIMIT_WARNING = 8000;
const F_REV_LIMIT_WARNING = 3.0;
const CHIP_THINNING_MAX = 2.5;

const FZ_TABLE_FACTOR_HM   = 0.90;
const FZ_TABLE_FACTOR_HSS  = 0.95;
const FZ_SAFETY_FACTOR_HM  = 0.85;
const FZ_SAFETY_FACTOR_HSS = 0.90;

const parseValue = (id, defaultValue = 0) => {
    const value = parseFloat(String(document.getElementById(id).value).replace(',', '.'));
    return isNaN(value) ? defaultValue : value;
};

const formatDecimal = (num, fixed) => {
    const s = num.toFixed(fixed);
    return s.includes('.') ? s.replace(/0+$/, '').replace(/\.$/, '') : s;
};

/**
 * Radial Chip Thinning Factor (RCTF) relative to 100% slotting baseline:
 * - For ae >= 50%, cutter reaches centerline so hex = fz (factor = 1.0).
 * - For ae < 50%, RCTF = 1 / (2 * sqrt(r * (1 - r))), capped at 2.5x.
 */
function getChipThinningFactor(aePercent) {
    const r = aePercent / 100;
    if (r <= 0 || r >= 1) return 1.0;
    if (r >= 0.5) return 1.0;

    const sinKappaEff = 2 * Math.sqrt(r * (1 - r));
    const factor = 1.0 / sinKappaEff;
    return Math.min(factor, CHIP_THINNING_MAX);
}

// =================================================================
// 1. MATERIAL DATA (100% slotting baseline per tool type)
// =================================================================

// 1a. HSS SLITTING SAW (Canonical 8 materials, excludes ~60 HRC)
const hssSawMaterials = {
    'nonferrous':           { vc: 150, fz: { 10: 0.021, 20: 0.029, 32: 0.036, 40: 0.039, 50: 0.043, 63: 0.048, 80: 0.053, 100: 0.059, 125: 0.064, 150: 0.070 } },
    'cast_iron':            { vc: 22,  fz: { 10: 0.014, 20: 0.020, 32: 0.026, 40: 0.029, 50: 0.031, 63: 0.034, 80: 0.037, 100: 0.040, 125: 0.044, 150: 0.047 } },
    'soft_steel':           { vc: 30,  fz: { 10: 0.010, 20: 0.014, 32: 0.018, 40: 0.020, 50: 0.022, 63: 0.024, 80: 0.026, 100: 0.029, 125: 0.031, 150: 0.034 } },
    'stainless_austenitic': { vc: 15,  fz: { 10: 0.009, 20: 0.014, 32: 0.017, 40: 0.019, 50: 0.020, 63: 0.022, 80: 0.025, 100: 0.027, 125: 0.029, 150: 0.031 } },
    'powder_steel':         { vc: 25,  fz: { 10: 0.008, 20: 0.012, 32: 0.015, 40: 0.017, 50: 0.019, 63: 0.020, 80: 0.022, 100: 0.024, 125: 0.026, 150: 0.028 } },
    'hard_steel':           { vc: 25,  fz: { 10: 0.008, 20: 0.011, 32: 0.014, 40: 0.016, 50: 0.018, 63: 0.019, 80: 0.021, 100: 0.022, 125: 0.024, 150: 0.026 } },
    'toolox_44':            { vc: 15,  fz: { 10: 0.006, 20: 0.009, 32: 0.011, 40: 0.013, 50: 0.014, 63: 0.014, 80: 0.016, 100: 0.018, 125: 0.019, 150: 0.021 } },
    'steel_50hrc':          { vc: 12,  fz: { 10: 0.005, 20: 0.006, 32: 0.008, 40: 0.010, 50: 0.010, 63: 0.011, 80: 0.012, 100: 0.014, 125: 0.014, 150: 0.016 } }
};

// 1b. SOLID CARBIDE SAW (Canonical 9 materials)
const carbideSawMaterials = {
    'nonferrous':           { vc: 400, fz: { 10: 0.016, 20: 0.023, 32: 0.029, 40: 0.032, 50: 0.034, 63: 0.036, 80: 0.043, 100: 0.048, 125: 0.053, 150: 0.058 } },
    'cast_iron':            { vc: 95,  fz: { 10: 0.010, 20: 0.015, 32: 0.016, 40: 0.020, 50: 0.020, 63: 0.020, 80: 0.025, 100: 0.026, 125: 0.030, 150: 0.033 } },
    'soft_steel':           { vc: 100, fz: { 10: 0.008, 20: 0.011, 32: 0.015, 40: 0.016, 50: 0.016, 63: 0.018, 80: 0.020, 100: 0.021, 125: 0.023, 150: 0.025 } },
    'stainless_austenitic': { vc: 70,  fz: { 10: 0.005, 20: 0.008, 32: 0.010, 40: 0.011, 50: 0.011, 63: 0.014, 80: 0.015, 100: 0.016, 125: 0.016, 150: 0.020 } },
    'powder_steel':         { vc: 90,  fz: { 10: 0.007, 20: 0.010, 32: 0.012, 40: 0.014, 50: 0.015, 63: 0.016, 80: 0.017, 100: 0.018, 125: 0.020, 150: 0.022 } },
    'hard_steel':           { vc: 85,  fz: { 10: 0.007, 20: 0.010, 32: 0.011, 40: 0.013, 50: 0.015, 63: 0.015, 80: 0.016, 100: 0.016, 125: 0.018, 150: 0.020 } },
    'toolox_44':            { vc: 70,  fz: { 10: 0.005, 20: 0.008, 32: 0.010, 40: 0.010, 50: 0.010, 63: 0.012, 80: 0.013, 100: 0.015, 125: 0.016, 150: 0.016 } },
    'steel_50hrc':          { vc: 55,  fz: { 10: 0.004, 20: 0.005, 32: 0.007, 40: 0.008, 50: 0.008, 63: 0.010, 80: 0.010, 100: 0.010, 125: 0.011, 150: 0.013 } },
    'steel_60hrc':          { vc: 30,  fz: { 10: 0.004, 20: 0.005, 32: 0.005, 40: 0.005, 50: 0.007, 63: 0.007, 80: 0.007, 100: 0.009, 125: 0.011, 150: 0.011 } }
};

// 1c. INDEXABLE INSERT CUTTER (Canonical 9 materials)
const indexableMaterials = {
    'nonferrous':           { vc: 600, fz: { 50: 0.113, 63: 0.123, 80: 0.145, 100: 0.168, 125: 0.190, 150: 0.213 } },
    'cast_iron':            { vc: 140, fz: { 50: 0.080, 63: 0.088, 80: 0.104, 100: 0.120, 125: 0.134, 150: 0.150 } },
    'soft_steel':           { vc: 145, fz: { 50: 0.068, 63: 0.073, 80: 0.088, 100: 0.100, 125: 0.113, 150: 0.126 } },
    'stainless_austenitic': { vc: 100, fz: { 50: 0.061, 63: 0.066, 80: 0.078, 100: 0.089, 125: 0.100, 150: 0.111 } },
    'powder_steel':         { vc: 130, fz: { 50: 0.058, 63: 0.064, 80: 0.077, 100: 0.088, 125: 0.100, 150: 0.112 } },
    'hard_steel':           { vc: 130, fz: { 50: 0.055, 63: 0.061, 80: 0.073, 100: 0.083, 125: 0.094, 150: 0.105 } },
    'toolox_44':            { vc: 85,  fz: { 50: 0.043, 63: 0.046, 80: 0.055, 100: 0.063, 125: 0.071, 150: 0.080 } },
    'steel_50hrc':          { vc: 65,  fz: { 50: 0.033, 63: 0.036, 80: 0.043, 100: 0.050, 125: 0.058, 150: 0.063 } },
    'steel_60hrc':          { vc: 40,  fz: { 50: 0.020, 63: 0.023, 80: 0.026, 100: 0.031, 125: 0.035, 150: 0.039 } }
};

// Canonical display names for all 9 materials
const materialNames = {
    'nonferrous':           'Aluminum / Copper (< 400 N/mm²)',
    'cast_iron':            'Cast Iron (180–250 HB / ~700 N/mm²)',
    'soft_steel':           'Steel: Soft (< 1080 N/mm²)',
    'stainless_austenitic': 'Stainless: Austenitic (< 850 N/mm²)',
    'powder_steel':         'Powder Steel (~250 HB / ~850 N/mm²)',
    'hard_steel':           'Steel: Hard (> 1080 N/mm² / ~35 HRC)',
    'toolox_44':            'Toolox 44 (~45 HRC / ~1450 N/mm²)',
    'steel_50hrc':          'Hardened Steel (~50 HRC)',
    'steel_60hrc':          'Hardened Steel (~60 HRC)'
};

// =================================================================
// 2. TOOL TYPE REGISTRY (No maxRpm override - managed globally by theme.js)
// =================================================================
const toolTypeRegistry = {
    hss_saw: {
        name: 'HSS Slitting Saw',
        badge: 'HSS',
        baseZ: 48,
        factorHM: false,
        aeRange: { min: 5, max: 25, default: 15, hint: 'Recommended ae for HSS slitting saws: 5–25% of D.' },
        defaults: { overhang: 30, diameter: 63 },
        materials: hssSawMaterials
    },
    carbide_saw: {
        name: 'Solid Carbide Saw',
        badge: 'HM',
        baseZ: 48,
        factorHM: true,
        aeRange: { min: 5, max: 25, default: 15, hint: 'Recommended ae for solid carbide saws: 5–25% of D.' },
        defaults: { overhang: 30, diameter: 63 },
        materials: carbideSawMaterials
    },
    indexable: {
        name: 'Indexable Insert Cutter',
        badge: 'HM',
        baseZ: 8,
        factorHM: true,
        aeRange: { min: 8, max: 30, default: 20, hint: 'Recommended ae for indexable cutters: 8–30% of D.' },
        defaults: { overhang: 40, diameter: 63 },
        materials: indexableMaterials
    }
};

// =================================================================
// 2b. THEORETICAL MAX FEED MULTIPLIERS (Blade / Insert Edge Limit)
// =================================================================
const maxFactorByTool = {
    hss_saw: {
        nonferrous: 1.30, cast_iron: 1.30, soft_steel: 1.40,
        stainless_austenitic: 1.20, powder_steel: 1.25, hard_steel: 1.25,
        toolox_44: 1.20, steel_50hrc: 1.15
    },
    carbide_saw: {
        nonferrous: 1.65, cast_iron: 1.65, soft_steel: 1.65,
        stainless_austenitic: 1.50, powder_steel: 1.50, hard_steel: 1.50,
        toolox_44: 1.40, steel_50hrc: 1.30, steel_60hrc: 1.25
    },
    indexable: {
        nonferrous: 1.55, cast_iron: 1.60, soft_steel: 1.60,
        stainless_austenitic: 1.45, powder_steel: 1.45, hard_steel: 1.45,
        toolox_44: 1.35, steel_50hrc: 1.25, steel_60hrc: 1.20
    }
};

// =================================================================
// 3. L/D RATIO CORRECTION
// =================================================================
const ldCorrection = {
    'mild': { vc: 0.75, fz: 0.90 },
    '5xD':  { vc: 0.40, fz: 0.70 },
    '8xD':  { vc: 0.20, fz: 0.40 },
    '12xD': { vc: 0.15, fz: 0.30 },
    '15xD': { vc: 0.10, fz: 0.20 }
};

function getLdTier(ratio) {
    if (ratio <= 2.5) return null;
    if (ratio <= 4)   return 'mild';
    if (ratio <= 6)   return '5xD';
    if (ratio <= 8)   return '8xD';
    if (ratio <= 12)  return '12xD';
    return '15xD';
}

// =================================================================
// 4. STATE TRACKING
// =================================================================
let userEdited = { vc: false, fz: false, z: false, ae: false, overhang: false };

function getCurrentToolType() {
    return document.getElementById('toolType').value;
}

function getCurrentToolTypeData() {
    return toolTypeRegistry[getCurrentToolType()];
}

function updateToolBadge() {
    const badge = document.getElementById('toolBadge');
    if (!badge) return;
    const tt = getCurrentToolTypeData();
    badge.textContent = tt.badge;
    badge.className = `tool-badge tool-${tt.badge.toLowerCase()}`;
}

// =================================================================
// 5. DYNAMIC MATERIAL DROPDOWN (Preserves selection across tool switches)
// =================================================================
function generateMaterialOptions(preferredKey) {
    const select = document.getElementById('material');
    const prevKey = preferredKey || select.value || 'soft_steel';
    const tt = getCurrentToolTypeData();
    const materials = tt.materials;

    select.innerHTML = '';
    for (const key in materials) {
        if (Object.prototype.hasOwnProperty.call(materials, key)) {
            select.options.add(new Option(materialNames[key] || key, key));
        }
    }

    if (Object.prototype.hasOwnProperty.call(materials, prevKey)) {
        select.value = prevKey;
    } else if (Object.prototype.hasOwnProperty.call(materials, 'soft_steel')) {
        select.value = 'soft_steel';
    }
}

// =================================================================
// 6. FEED PER TOOTH INTERPOLATION
// =================================================================
function getFzDefault(fz_table, D) {
    const keys = Object.keys(fz_table).map(Number).sort((a, b) => a - b);
    if (keys.length === 0) return 0.01;

    if (fz_table[D] !== undefined) return fz_table[D];
    if (D <= keys[0]) return fz_table[keys[0]];
    if (D >= keys[keys.length - 1]) return fz_table[keys[keys.length - 1]];

    for (let i = 0; i < keys.length - 1; i++) {
        const D1 = keys[i];
        const D2 = keys[i + 1];
        if (D > D1 && D < D2) {
            const fz1 = fz_table[D1];
            const fz2 = fz_table[D2];
            return fz1 + (D - D1) * (fz2 - fz1) / (D2 - D1);
        }
    }
    return fz_table[keys[0]];
}

// =================================================================
// 7. RECOMMENDED NUMBER OF TEETH
// =================================================================
function getRecommendedZ(D, toolType) {
    if (toolType === 'indexable') {
        if (D <= 40) return 6;
        if (D <= 63) return 8;
        if (D <= 100) return 10;
        return 12;
    }
    if (D <= 20) return 32;
    if (D <= 40) return 40;
    if (D <= 63) return 48;
    if (D <= 100) return 64;
    return 80;
}

// =================================================================
// 8. DEFAULT VALUES
// =================================================================
function updateDefaultValues() {
    const tt = getCurrentToolTypeData();
    const toolTypeKey = getCurrentToolType();
    const mat = document.getElementById('material').value;
    const D = parseValue('diameter');

    updateToolBadge();

    if (!userEdited.overhang) {
        document.getElementById('overhang').value = tt.defaults.overhang;
    }

    const matData = tt.materials[mat];
    if (!matData || D <= 0) {
        calculate();
        return;
    }

    if (!userEdited.z) {
        document.getElementById('z').value = getRecommendedZ(D, toolTypeKey);
    }

    if (!userEdited.vc) document.getElementById('vc').value = matData.vc;

    const currentZ = Math.round(parseValue('z', 0));
    const tableFactor = tt.factorHM ? FZ_TABLE_FACTOR_HM : FZ_TABLE_FACTOR_HSS;
    const fz_default_from_table = getFzDefault(matData.fz, D) * tableFactor;
    const baseZ = tt.baseZ;

    if (!userEdited.fz && currentZ >= 1 && currentZ <= 200) {
        const effectiveZ = Math.min(currentZ, Z_SCALING_CAP);
        const scaledFz = fz_default_from_table * (baseZ / effectiveZ);
        document.getElementById('fzInitial').value = formatDecimal(scaledFz, 4);
    }

    if (!userEdited.ae) {
        document.getElementById('aePercent').value = tt.aeRange.default;
    }

    calculate();
}

function updateAeHint(D, aePercent) {
    const hintEl = document.getElementById('aeHint');
    if (!hintEl) return;
    const tt = getCurrentToolTypeData();
    const r = tt.aeRange;

    if (D > 0) {
        const activePrefix = (aePercent > 0 && aePercent <= 100)
            ? `Depth: ${formatDecimal(D * aePercent / 100, 2)} mm. `
            : '';
        const minMm = D * r.min / 100;
        const maxMm = D * r.max / 100;
        hintEl.textContent = `${activePrefix}Recommended for ${tt.name}: ${r.min}–${r.max}% (${formatDecimal(minMm, 2)}–${formatDecimal(maxMm, 2)} mm).`;
    } else {
        hintEl.textContent = r.hint;
    }
}

function updateZHint(D, toolTypeKey) {
    const hintEl = document.getElementById('zHint');
    if (!hintEl) return;
    const tt = toolTypeRegistry[toolTypeKey];

    if (D > 0 && tt) {
        const unitWord = toolTypeKey === 'indexable' ? 'cutter' : 'blade';
        hintEl.textContent = `Typical for Ø${formatDecimal(D, 1)} mm ${tt.name}: ${getRecommendedZ(D, toolTypeKey)} teeth — match your actual ${unitWord}.`;
    } else {
        hintEl.textContent = 'Enter a valid cutter diameter D to see typical tooth count.';
    }
}

function updateOverhangHint(D, L) {
    const hintEl = document.getElementById('overhangHint');
    if (!hintEl) return;

    if (L < 0) {
        hintEl.textContent = 'Tool overhang L cannot be negative.';
        return;
    }

    if (!D || !L || D <= 0) {
        hintEl.textContent = 'Enter tool overhang to see L/D ratio.';
        return;
    }

    const ratio = L / D;
    const tier = getLdTier(ratio);

    if (tier === null) {
        hintEl.textContent = `L/D ratio: ${formatDecimal(ratio, 1)} — rigid setup, no reduction applied.`;
    } else {
        const factor = ldCorrection[tier];
        const vcPct = Math.round(factor.vc * 100);
        const fzPct = Math.round(factor.fz * 100);
        hintEl.textContent = `L/D ratio: ${formatDecimal(ratio, 1)} — Vc to ${vcPct}%, fz to ${fzPct}%.`;
    }
}

// =================================================================
// 9. MAIN CALCULATION
// =================================================================
function calculate() {
    const tt = getCurrentToolTypeData();
    const D = parseValue('diameter');
    const Vc = parseValue('vc');
    const fz_initial = parseValue('fzInitial');
    const z = Math.round(parseValue('z', 0));
    const maxRpmMachine = parseValue('maxRpm');
    const aePercent = parseValue('aePercent');
    const L = parseValue('overhang');

    const resultsEl = document.getElementById('results');

    // Keep all helper hints live even before early validation returns
    updateAeHint(D, aePercent);
    updateOverhangHint(D, L);
    updateZHint(D, getCurrentToolType());

    if (D <= 0 || Vc <= 0 || z < 1 || z > 200 || fz_initial <= 0) {
        resultsEl.classList.remove('ready');
        resultsEl.innerHTML = '<p style="color:var(--text-light);text-align:center;padding:20px 0;">Please enter valid positive numbers (teeth z: 1–200).</p>';
        return;
    }

    if (L < 0) {
        resultsEl.classList.remove('ready');
        resultsEl.innerHTML = '<p class="warning-text" style="text-align:center;">Tool overhang L cannot be negative.</p>';
        return;
    }

    if (aePercent <= 0 || aePercent > 100) {
        resultsEl.classList.remove('ready');
        resultsEl.innerHTML = '<p style="color:var(--text-light);text-align:center;padding:20px 0;">Radial engagement must be between 1% and 100%.</p>';
        return;
    }

    resultsEl.classList.add('ready');

    const safetyFactor = tt.factorHM ? FZ_SAFETY_FACTOR_HM : FZ_SAFETY_FACTOR_HSS;

    // 1. Overhang L/D speed and feed penalties
    const ld_ratio = (D > 0 && L > 0) ? L / D : 0;
    const ld_tier = getLdTier(ld_ratio);

    let vc_correction = 1.0;
    let fz_correction = 1.0;
    if (ld_tier) {
        vc_correction = ldCorrection[ld_tier].vc;
        fz_correction = ldCorrection[ld_tier].fz;
    }

    // 2. Spindle speed N and Max RPM cap
    const vc_effective = Vc * vc_correction;
    const N_calculated = (vc_effective * K_1000) / (PI * D);

    let N_final = N_calculated;
    let capped = false;
    let actualVc = vc_effective;
    if (maxRpmMachine > 0 && N_final > maxRpmMachine) {
        N_final = maxRpmMachine;
        capped = true;
        actualVc = (N_final * PI * D) / K_1000;
    }

    // 3. Feed per tooth fz with L/D penalty, safety factor, and RCTF boost
    let fz_effective = fz_initial * fz_correction * safetyFactor;
    let chipThinningFactor = 1.0;
    if (aePercent > 0) {
        chipThinningFactor = getChipThinningFactor(aePercent);
        fz_effective = fz_effective * chipThinningFactor;
    }

    // 4. Actual physical maximum chip thickness hm
    const r = Math.min(aePercent / 100, 0.5);
    const sinKappaEff = 2 * Math.sqrt(r * (1 - r));
    const hm = fz_effective * sinKappaEff;

    const Vf = Math.round(N_final * fz_effective * z);
    const F_per_rev = fz_effective * z;
    const ae_mm = D * aePercent / 100;

    let rpmLimitDisplay;
    if (ld_tier) {
        rpmLimitDisplay = `${Math.round(vc_correction * 100)}% (L/D=${formatDecimal(ld_ratio, 1)})`;
    } else if (ld_ratio > 0) {
        rpmLimitDisplay = `None (L/D=${formatDecimal(ld_ratio, 1)})`;
    } else {
        rpmLimitDisplay = '—';
    }

    // 5. High-feed, high-ae, and Anti-Rubbing guards
    const highVfWarning = Vf > VF_LIMIT_WARNING;
    const highFRevWarning = F_per_rev > F_REV_LIMIT_WARNING;
    const highAeWarning = aePercent > 50;
    const materialKey = document.getElementById('material').value;
    const isHardened = materialKey === 'steel_50hrc' || materialKey === 'steel_60hrc';
    const minHm = getCurrentToolType() === 'indexable'
        ? (isHardened ? 0.015 : 0.032)
        : (isHardened ? 0.0025 : (D >= 32 ? 0.006 : 0.004));
    const rubbingWarning = hm < minHm
        ? `<p class="rubbing-warning">⚠️ Rubbing risk: Effective chip thickness h<sub>m</sub> (${formatDecimal(hm, 4)} mm) is very low — risk of rubbing and work-hardening. Increase base f<sub>z</sub> or adjust a<sub>e</sub>.</p>`
        : '';

    // 5b. Independent Theoretical Max Feed (Edge Limit) from unedited material table
    //     Never shifts when the user manually edits #fzInitial; respects L/D, RCTF, and Max RPM.
    const toolTypeKey = getCurrentToolType();
    const matDataForMax = tt.materials[materialKey];
    const tableFactor = tt.factorHM ? FZ_TABLE_FACTOR_HM : FZ_TABLE_FACTOR_HSS;
    const effectiveZForMax = Math.min(z, Z_SCALING_CAP);
    const tableFzBase = matDataForMax
        ? getFzDefault(matDataForMax.fz, D) * tableFactor * (tt.baseZ / effectiveZForMax)
        : fz_initial;
    const maxFactor = maxFactorByTool[toolTypeKey]?.[materialKey] ?? 1.40;
    let fz_effective_max = tableFzBase * fz_correction * safetyFactor * maxFactor;
    if (aePercent > 0) {
        fz_effective_max *= chipThinningFactor;
    }
    const hm_max = fz_effective_max * sinKappaEff;
    const hmMaxStr = hm_max < 0.01 ? hm_max.toFixed(4) : hm_max.toFixed(3);
    const Vf_max = Math.round(N_final * fz_effective_max * z);
    const exceedsMaxLimit = Vf > Vf_max || hm > hm_max * 1.001;
    const maxLimitWarning = exceedsMaxLimit
        ? `<p class="warning-text">* Programmed feed exceeds the theoretical blade/edge limit (~${Vf_max.toLocaleString('en')} mm/min, h<sub>m</sub> ${hmMaxStr} mm) — high risk of blade fracture, arbor slip, or gullet chip packing.</p>`
        : '';

    // 6. Render results card
    resultsEl.innerHTML = `
        <h2>Results</h2>
        <div class="result-line"><strong>Spindle Speed N [rpm]:<span class="tooltip" data-tooltip="Calculated spindle speed after L/D penalty. Red text = limited by Machine Max RPM." tabindex="0">?</span></strong> <span class="value ${capped ? 'capped' : ''}">${Math.round(N_final).toLocaleString('en')}${capped ? ' *' : ''}</span></div>
        <div class="result-line"><strong>Feed Rate V<sub>f</sub> [mm/min]:<span class="tooltip" data-tooltip="Programmed table feed rate (fz_eff × z × N)." tabindex="0">?</span></strong> <span class="value">${Vf.toLocaleString('en')}</span></div>

        <div class="details-box">
            <p><strong>Effective f<sub>z</sub>:<span class="tooltip" data-tooltip="Actual feed per tooth after L/D penalty, safety factor, and RCTF boost." tabindex="0">?</span></strong><span>${formatDecimal(fz_effective, 4)} <sub>mm/z</sub></span></p>
            <p><strong>Chip Thickness h<sub>m</sub>:<span class="tooltip" data-tooltip="Actual physical maximum chip thickness sheared by each tooth." tabindex="0">?</span></strong><span>${formatDecimal(hm, 4)} <sub>mm</sub></span></p>
            <p><strong>Feed per Rev f<sub>n</sub>:<span class="tooltip" data-tooltip="Total linear advance per spindle revolution (fz_eff × z)." tabindex="0">?</span></strong><span>${formatDecimal(F_per_rev, 2)} <sub>mm/rev</sub></span></p>
            <p><strong>Radial Engagement a<sub>e</sub>:<span class="tooltip" data-tooltip="Radial engagement width in mm and % of D." tabindex="0">?</span></strong><span>${formatDecimal(ae_mm, 3)} <sub>mm</sub> (${aePercent}%)</span></p>
            <p><strong>Chip Thinning (RCTF):<span class="tooltip" data-tooltip="Radial chip thinning multiplier applied below ae = 50% (capped at 2.5x)." tabindex="0">?</span></strong><span>× ${formatDecimal(chipThinningFactor, 2)}</span></p>
            <p><strong>Safety Factor:<span class="tooltip" data-tooltip="Tool-specific feed safety multiplier (0.90 HSS / 0.85 HM)." tabindex="0">?</span></strong><span>× ${formatDecimal(safetyFactor, 2)}</span></p>
            <p><strong>Cutting Speed Vc:<span class="tooltip" data-tooltip="Actual cutting speed after L/D overhang penalty and Max RPM cap." tabindex="0">?</span></strong><span class="${capped ? 'capped' : ''}">${formatDecimal(actualVc, 0)} <sub>m/min</sub></span></p>
            <p><strong>RPM Limitation (L/D):<span class="tooltip" data-tooltip="Cutting speed percentage retained after overhang L/D reduction." tabindex="0">?</span></strong><span>${rpmLimitDisplay}</span></p>
            <p><strong>Theoretical Max Feed (Edge Limit):<span class="tooltip" data-tooltip="Independent upper chip-load ceiling at current RPM before blade fracture, arbor slip, or chip packing in tooth gullets (from unedited material table, unaffected by manual fz edits; includes L/D overhang penalty). Short tool life — for rigid testing only." tabindex="0">?</span></strong><span class="${exceedsMaxLimit ? 'max-limit-exceeded' : 'max-limit-value'}">~${Vf_max.toLocaleString('en')} <sub>mm/min</sub> (h<sub>m</sub> ${hmMaxStr})</span></p>
        </div>

        ${capped ? '<p class="warning-text">* Limited by machine max RPM</p>' : ''}
        ${rubbingWarning}
        ${highAeWarning ? '<p class="warning-text">* Radial engagement above 50% exceeds cutter radius — verify arbor/flange clearance (chip thinning disabled).</p>' : ''}
        ${highVfWarning ? '<p class="warning-text">* High feed rate — verify that machine, arbor, and chip evacuation can handle this feed.</p>' : ''}
        ${highFRevWarning ? '<p class="warning-text">* High feed per revolution — verify that the saw blade and arbor keyway can handle this chip load.</p>' : ''}
        ${maxLimitWarning}
    `;
}

// =================================================================
// 10. EVENT LISTENERS
// =================================================================
document.addEventListener('DOMContentLoaded', () => {
    generateMaterialOptions('soft_steel');

    ['vc', 'fzInitial', 'z', 'aePercent', 'overhang', 'maxRpm'].forEach(id => {
        const el = document.getElementById(id);
        if (!el) return;
        el.addEventListener('input', () => {
            if (id === 'vc') userEdited.vc = true;
            if (id === 'fzInitial') userEdited.fz = true;
            if (id === 'z') {
                userEdited.z = true;
                if (!userEdited.fz) {
                    updateDefaultValues();
                    return;
                }
            }
            if (id === 'aePercent') userEdited.ae = true;
            if (id === 'overhang') userEdited.overhang = true;

            calculate();
        });
    });

    document.getElementById('toolType').addEventListener('change', () => {
        userEdited = { vc: false, fz: false, z: false, ae: false, overhang: false };
        generateMaterialOptions();
        updateDefaultValues();
    });
    document.getElementById('material').addEventListener('change', () => {
        userEdited.vc = false;
        userEdited.fz = false;
        updateDefaultValues();
    });
    document.getElementById('diameter').addEventListener('input', updateDefaultValues);

    updateDefaultValues();
});
