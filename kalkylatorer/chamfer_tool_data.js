// =================================================================
// CHAMFER MILLING TOOL DATA & CALCULATOR LOGIC
// Pure data and calculation helpers - UI logic lives in
// Chamfer_Data_Calculator-Pro.html.
//
// =================================================================
// TUNABLE PARAMETERS (Safe baseline values for solid carbide chamfer mills)
// -----------------------------------------------------------------
// - CHIP_THINNING_MAX : Upper cap (2.50x) on Prod-mode feed boost for stability
//     across single-pass and multi-pass radial stepovers.
// - FINISH_FACTOR : Feed reduction factor (0.75x) for Finish pass quality.
// - toolData[mat].vc : Surface cutting speed [m/min] at effective D_eff.
// - toolData[mat].z_base : Default flute count (3 for aluminum, 4 for steel).
// - toolData[mat].fz_table : Base fz [mm/z] indexed by effective diameter D_eff.
// - toolData[mat].maxFactor : Independent upper chip-load multiplier applied
//     to unedited table fz × chip_thinning for the informational "Theoretical
//     Max Feed (Edge Limit)" row only (never alters Finish/Std/Prod outputs
//     or shifts when #fzBase is edited manually).
// =================================================================

const K_1000 = 1000;
const PI = Math.PI;
const CHIP_THINNING_MAX = 2.50;
const FINISH_FACTOR = 0.75;

// Canonical 9-material order (Soft -> Hard)
const toolData = {
    'nonferrous': {
        z_base: 3,
        name: 'Aluminum / Copper (< 400 N/mm²)',
        vc: 600,
        maxFactor: 1.25,
        fz_table: { 0: 0.000, 1: 0.020, 2: 0.040, 3: 0.060, 4: 0.080, 5: 0.100, 6: 0.120, 8: 0.150, 10: 0.180, 12: 0.200, 16: 0.250, 20: 0.300 }
    },
    'cast_iron': {
        z_base: 4,
        name: 'Cast Iron (180–250 HB / ~700 N/mm²)',
        vc: 100,
        maxFactor: 1.45,
        fz_table: { 0: 0.000, 1: 0.008, 2: 0.015, 3: 0.021, 4: 0.027, 5: 0.033, 6: 0.040, 8: 0.052, 10: 0.062, 12: 0.072, 16: 0.090, 20: 0.108 }
    },
    'soft_steel': {
        z_base: 4,
        name: 'Steel: Soft (< 1080 N/mm²)',
        vc: 150,
        maxFactor: 1.40,
        fz_table: { 0: 0.000, 1: 0.010, 2: 0.018, 3: 0.025, 4: 0.033, 5: 0.041, 6: 0.049, 8: 0.062, 10: 0.075, 12: 0.087, 16: 0.108, 20: 0.128 }
    },
    'stainless_austenitic': {
        z_base: 4,
        name: 'Stainless: Austenitic (< 850 N/mm²)',
        vc: 90,
        maxFactor: 1.30,
        fz_table: { 0: 0.000, 1: 0.009, 2: 0.016, 3: 0.022, 4: 0.028, 5: 0.035, 6: 0.042, 8: 0.053, 10: 0.064, 12: 0.074, 16: 0.092, 20: 0.109 }
    },
    'powder_steel': {
        z_base: 4,
        name: 'Powder Steel (~250 HB / ~850 N/mm²)',
        vc: 100,
        maxFactor: 1.35,
        fz_table: { 0: 0.000, 1: 0.009, 2: 0.016, 3: 0.022, 4: 0.029, 5: 0.035, 6: 0.042, 8: 0.052, 10: 0.062, 12: 0.072, 16: 0.090, 20: 0.107 }
    },
    'hard_steel': {
        z_base: 4,
        name: 'Steel: Hard (> 1080 N/mm² / ~35 HRC)',
        vc: 95,
        maxFactor: 1.30,
        fz_table: { 0: 0.000, 1: 0.009, 2: 0.016, 3: 0.023, 4: 0.030, 5: 0.036, 6: 0.043, 8: 0.054, 10: 0.065, 12: 0.075, 16: 0.094, 20: 0.112 }
    },
    'toolox_44': {
        z_base: 4,
        name: 'Toolox 44 (~45 HRC / ~1450 N/mm²)',
        vc: 80,
        maxFactor: 1.25,
        fz_table: { 0: 0.000, 1: 0.008, 2: 0.015, 3: 0.021, 4: 0.027, 5: 0.032, 6: 0.038, 8: 0.048, 10: 0.057, 12: 0.065, 16: 0.082, 20: 0.098 }
    },
    'steel_50hrc': {
        z_base: 4,
        name: 'Hardened Steel (~50 HRC)',
        vc: 50,
        maxFactor: 1.20,
        fz_table: { 0: 0.000, 1: 0.006, 2: 0.011, 3: 0.015, 4: 0.019, 5: 0.023, 6: 0.027, 8: 0.033, 10: 0.038, 12: 0.045, 16: 0.055, 20: 0.065 }
    },
    'steel_60hrc': {
        z_base: 4,
        name: 'Hardened Steel (~60 HRC)',
        vc: 30,
        maxFactor: 1.15,
        fz_table: { 0: 0.000, 1: 0.005, 2: 0.008, 3: 0.011, 4: 0.014, 5: 0.017, 6: 0.019, 8: 0.024, 10: 0.028, 12: 0.033, 16: 0.041, 20: 0.048 }
    }
};

// =================================================================
// 2. HELPER FUNCTIONS
// =================================================================

/** Linearly interpolates base fz at effective cutting diameter D_eff. */
function getFzFromTable(material, D_eff) {
    const table = toolData[material].fz_table;
    const keys = Object.keys(table).map(Number).sort((a, b) => a - b);

    if (D_eff <= keys[1]) return table[keys[1]];

    for (let i = 1; i < keys.length; i++) {
        const D1 = keys[i];
        const D2 = keys[i + 1];

        if (D_eff === D1) return table[D1];

        if (D_eff > D1 && D_eff < D2) {
            const fz1 = table[D1];
            const fz2 = table[D2];
            return fz1 + (D_eff - D1) * (fz2 - fz1) / (D2 - D1);
        }
    }
    return table[keys[keys.length - 1]];
}

// =================================================================
// 3. CALCULATION LOGIC
// =================================================================

/** Calculates required Z-depth to produce the target chamfer width (pointed tip assumed). */
function calculateRequiredZ(chamfer_size, angle) {
    const radians = (angle / 2) * (PI / 180);
    return chamfer_size / Math.tan(radians);
}

/** Calculates maximum engagement diameter D_eff at the workpiece top edge. */
function calculateDeff(chamfer_size, angle, extraZ) {
    const radians = (angle / 2) * (PI / 180);
    return 2 * chamfer_size + 2 * extraZ * Math.tan(radians);
}

/**
 * Computes exact geometric radial & axial chip thinning multiplier (capped at 2.50x):
 * - Radial part accounts for stepover ae relative to D_eff when ae < 50% of D_eff.
 * - Axial part accounts for the tool's half included angle (1 / cos(angle/2)).
 * - Small stepover damping (ae < 0.8 mm: 0.85x; ae < 1.3 mm: 0.92x) protects tiny tool tips.
 */
function calculateChipThinning(D_eff, ae, angle) {
    if (ae <= 0 || D_eff <= 0) return 1.0;

    // 1. Exact geometric radial chip thinning factor
    const r = ae / D_eff;
    const sinKappaRad = (r > 0 && r < 0.5) ? 2 * Math.sqrt(r * (1 - r)) : 1.0;
    const radial_factor = 1 / sinKappaRad;

    // 2. Axial chip thinning from cone half-angle
    const half_angle_rad = (angle / 2) * (PI / 180);
    const axial_factor = 1 / Math.cos(half_angle_rad);

    // 3. Small-stepover protection factor near fragile tool tip
    let size_factor = 1.0;
    if (ae < 0.8) {
        size_factor = 0.85;
    } else if (ae < 1.3) {
        size_factor = 0.92;
    }

    const total_factor = radial_factor * axial_factor * size_factor;
    return Math.min(total_factor, CHIP_THINNING_MAX);
}

/** Runs geometry, spindle speed, and Finish/Std/Prod feed calculations with optional multi-pass stepover. */
function runCalculations(chamfer_size, angle, extraZ, Vc, fz_bas, z, maxRpm, passes = 1) {
    let isCapped = false;
    let actualVc = Vc;

    // 1. Required Z-depth, total Z-depth, and effective engagement diameter D_eff
    const safePasses = Math.max(1, Math.round(passes || 1));
    const Z_req = calculateRequiredZ(chamfer_size, angle);
    const Z_total = Z_req + extraZ;
    const D_eff = calculateDeff(chamfer_size, angle, extraZ);

    // 2. Radial stepover per pass and geometric chip thinning factor
    const ae = chamfer_size / safePasses;
    const r = D_eff > 0 ? ae / D_eff : 0.5;
    const sinKappaRad = (r > 0 && r < 0.5) ? 2 * Math.sqrt(r * (1 - r)) : 1.0;
    const cosHalfAngle = Math.cos((angle / 2) * (PI / 180));
    const chip_thinning = calculateChipThinning(D_eff, ae, angle);

    // 3. Spindle speed N from D_eff, clamped by Max RPM
    const n_calculated = (Vc * K_1000) / (PI * D_eff);
    let n = n_calculated;

    if (maxRpm > 0 && n_calculated > maxRpm) {
        n = maxRpm;
        isCapped = true;
        actualVc = (n * PI * D_eff) / K_1000;
    }

    // 4. Finish feed (0.75x base feed for crisp burr-free edge quality)
    const fz_finish = fz_bas * FINISH_FACTOR;
    const Vf_finish = Math.round(n * fz_finish * z);

    // 5. Standard feed (uncompensated base feed; good for inside corners/arcs)
    const fz_std = fz_bas;
    const Vf_std = Math.round(n * fz_std * z);

    // 6. Production feed (chip thinning compensated; best for open edges and multi-pass roughing)
    const fz_prod = fz_bas * chip_thinning;
    const Vf_prod = Math.round(n * fz_prod * z);

    // 7. Actual perpendicular chip thicknesses accounting for radial & axial engagement
    const hm_std = fz_std * sinKappaRad * cosHalfAngle;
    const hm_prod = fz_prod * sinKappaRad * cosHalfAngle;

    return {
        D_eff: D_eff,
        Z_req: Z_req,
        Z_total: Z_total,
        passes: safePasses,
        ae: ae,
        chip_thinning: chip_thinning,
        n: n,
        isCapped: isCapped,
        fz_finish: fz_finish,
        Vf_finish: Vf_finish,
        fz_std: fz_std,
        Vf_std: Vf_std,
        fz_prod: fz_prod,
        Vf_prod: Vf_prod,
        hm_std: hm_std,
        hm_prod: hm_prod,
        actualVc: actualVc
    };
}
