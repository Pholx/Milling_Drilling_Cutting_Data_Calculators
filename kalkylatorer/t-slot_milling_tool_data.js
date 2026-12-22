// =================================================================
// T-SLOT MILLING TOOL DATA & CALCULATOR LOGIC
// Pure data and calculation logic - UI markup lives in
// T-slot_Milling_Data_Calculator-Pro.html.
//
// =================================================================
// TUNABLE PARAMETERS (Safe baseline values for allround T-slot cutters)
// -----------------------------------------------------------------
// - FULL_SLOT_FACTOR (0.80) : Reduces fz by 20% in Full Slotting mode.
// - CHIP_THINNING_MAX (2.0) : Upper cap on RCTF feed boost in Side Milling.
// - Z_SCALING_CAP (12) : Max tooth count denominator when scaling fz.
// - FZ_TABLE_FACTOR_HM / _HSS : Table lookup factor (0.90 HM / 0.95 HSS).
// - FZ_SAFETY_FACTOR_HM / _HSS : Runtime safety factor (0.85 HM / 0.90 HSS).
// - hssSolidMaterials (8 canonical keys, excludes ~60 HRC)
// - hmSolidMaterials / hmIndexableMaterials (9 canonical keys)
// - ldCorrection / ldCorrectionFullSlot : L/D overhang Vc & fz penalties.
// - maxFactorByTool : Independent upper chip-load multiplier by tool type
//     and material applied to the unedited fz_table for the informational
//     "Theoretical Max Feed (Edge Limit)" row only (never alters programmed
//     feeds or shifts when #fzInitial is edited manually).
// =================================================================

const K_1000 = 1000;
const PI = Math.PI;

const AE_REFERENCE = 15;
const AE_REFERENCE_RATIO = AE_REFERENCE / 100;
const AE_REFERENCE_RCTF = Math.sqrt(AE_REFERENCE_RATIO * (1 - AE_REFERENCE_RATIO));

const FULL_SLOT_FACTOR = 0.80;
const Z_SCALING_CAP = 12;
const VF_LIMIT_WARNING = 8000;
const CHIP_THINNING_MAX = 2.0;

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
 * Computes radial chip thinning multiplier normalized to the 15% ae table baseline.
 * Capped at CHIP_THINNING_MAX (2.0x) to protect narrow cutter necks.
 */
function getChipThinningFactor(aePercent) {
    let r = aePercent / 100;
    if (r <= 0) return 1.0;
    if (r > 0.5) r = 0.5;
    const factor = AE_REFERENCE_RCTF / Math.sqrt(r * (1 - r));
    return Math.min(factor, CHIP_THINNING_MAX);
}

// =================================================================
// 1. HSS T-SLOT CUTTER (Canonical 8 materials, excludes ~60 HRC)
// =================================================================
const hssSolidMaterials = {
    'nonferrous': {
        z_base: 6, name: 'Aluminum / Copper (< 400 N/mm²)',
        tslot_full: { vc: 90,  fz_table: { 10: 0.081, 12: 0.102, 16: 0.136, 20: 0.169, 25: 0.190, 30: 0.217, 40: 0.244, 50: 0.271, 60: 0.298, 80: 0.339, 100: 0.373, 125: 0.407, 150: 0.433 } },
        tslot_side: { vc: 110, fz_table: { 10: 0.097, 12: 0.121, 16: 0.155, 20: 0.193, 25: 0.217, 30: 0.242, 40: 0.266, 50: 0.290, 60: 0.314, 80: 0.362, 100: 0.401, 125: 0.435, 150: 0.464 } }
    },
    'cast_iron': {
        z_base: 6, name: 'Cast Iron (180–250 HB / ~700 N/mm²)',
        tslot_full: { vc: 25,  fz_table: { 10: 0.031, 12: 0.038, 16: 0.046, 20: 0.059, 25: 0.067, 30: 0.070, 40: 0.077, 50: 0.086, 60: 0.092, 80: 0.102, 100: 0.109, 125: 0.116, 150: 0.121 } },
        tslot_side: { vc: 30,  fz_table: { 10: 0.042, 12: 0.050, 16: 0.064, 20: 0.078, 25: 0.086, 30: 0.095, 40: 0.106, 50: 0.117, 60: 0.126, 80: 0.139, 100: 0.150, 125: 0.159, 150: 0.167 } }
    },
    'soft_steel': {
        z_base: 6, name: 'Steel: Soft (< 1080 N/mm²)',
        tslot_full: { vc: 20,  fz_table: { 10: 0.033, 12: 0.040, 16: 0.048, 20: 0.062, 25: 0.070, 30: 0.074, 40: 0.081, 50: 0.090, 60: 0.097, 80: 0.105, 100: 0.114, 125: 0.121, 150: 0.127 } },
        tslot_side: { vc: 30,  fz_table: { 10: 0.044, 12: 0.052, 16: 0.067, 20: 0.081, 25: 0.090, 30: 0.099, 40: 0.110, 50: 0.121, 60: 0.131, 80: 0.145, 100: 0.157, 125: 0.166, 150: 0.174 } }
    },
    'stainless_austenitic': {
        z_base: 6, name: 'Stainless: Austenitic (< 850 N/mm²)',
        tslot_full: { vc: 14,  fz_table: { 10: 0.025, 12: 0.030, 16: 0.036, 20: 0.046, 25: 0.053, 30: 0.056, 40: 0.061, 50: 0.067, 60: 0.073, 80: 0.080, 100: 0.085, 125: 0.091, 150: 0.094 } },
        tslot_side: { vc: 18,  fz_table: { 10: 0.033, 12: 0.039, 16: 0.050, 20: 0.061, 25: 0.070, 30: 0.074, 40: 0.083, 50: 0.091, 60: 0.099, 80: 0.109, 100: 0.117, 125: 0.124, 150: 0.130 } }
    },
    'powder_steel': {
        z_base: 6, name: 'Powder Steel (~250 HB / ~850 N/mm²)',
        tslot_full: { vc: 16,  fz_table: { 10: 0.030, 12: 0.036, 16: 0.043, 20: 0.056, 25: 0.063, 30: 0.067, 40: 0.073, 50: 0.081, 60: 0.087, 80: 0.095, 100: 0.103, 125: 0.109, 150: 0.114 } },
        tslot_side: { vc: 24,  fz_table: { 10: 0.040, 12: 0.047, 16: 0.060, 20: 0.074, 25: 0.082, 30: 0.090, 40: 0.100, 50: 0.110, 60: 0.118, 80: 0.131, 100: 0.141, 125: 0.149, 150: 0.156 } }
    },
    'hard_steel': {
        z_base: 6, name: 'Steel: Hard (> 1080 N/mm² / ~35 HRC)',
        tslot_full: { vc: 16,  fz_table: { 10: 0.029, 12: 0.035, 16: 0.042, 20: 0.054, 25: 0.061, 30: 0.065, 40: 0.071, 50: 0.079, 60: 0.085, 80: 0.093, 100: 0.100, 125: 0.106, 150: 0.111 } },
        tslot_side: { vc: 24,  fz_table: { 10: 0.039, 12: 0.046, 16: 0.059, 20: 0.072, 25: 0.079, 30: 0.087, 40: 0.097, 50: 0.107, 60: 0.115, 80: 0.128, 100: 0.138, 125: 0.146, 150: 0.153 } }
    },
    'toolox_44': {
        z_base: 6, name: 'Toolox 44 (~45 HRC / ~1450 N/mm²)',
        tslot_full: { vc: 10,  fz_table: { 10: 0.023, 12: 0.029, 16: 0.036, 20: 0.046, 25: 0.050, 30: 0.056, 40: 0.062, 50: 0.070, 60: 0.075, 80: 0.082, 100: 0.090, 125: 0.094, 150: 0.099 } },
        tslot_side: { vc: 14,  fz_table: { 10: 0.032, 12: 0.038, 16: 0.050, 20: 0.061, 25: 0.066, 30: 0.073, 40: 0.084, 50: 0.092, 60: 0.099, 80: 0.110, 100: 0.119, 125: 0.125, 150: 0.131 } }
    },
    'steel_50hrc': {
        z_base: 6, name: 'Hardened Steel (~50 HRC)',
        tslot_full: { vc: 8,   fz_table: { 10: 0.016, 12: 0.017, 16: 0.023, 20: 0.029, 25: 0.033, 30: 0.036, 40: 0.041, 50: 0.046, 60: 0.048, 80: 0.056, 100: 0.061, 125: 0.065, 150: 0.070 } },
        tslot_side: { vc: 12,  fz_table: { 10: 0.023, 12: 0.028, 16: 0.035, 20: 0.044, 25: 0.050, 30: 0.055, 40: 0.061, 50: 0.070, 60: 0.075, 80: 0.084, 100: 0.092, 125: 0.098, 150: 0.104 } }
    }
};

// =================================================================
// 2. SOLID CARBIDE T-SLOT CUTTER (Canonical 9 materials)
// =================================================================
const hmSolidMaterials = {
    'nonferrous': {
        z_base: 8, name: 'Aluminum / Copper (< 400 N/mm²)',
        tslot_full: { vc: 500, fz_table: { 10: 0.073, 12: 0.091, 16: 0.121, 20: 0.151, 25: 0.169, 30: 0.194, 40: 0.218, 50: 0.242, 60: 0.266, 80: 0.303, 100: 0.333, 125: 0.363, 150: 0.387 } },
        tslot_side: { vc: 700, fz_table: { 10: 0.080, 12: 0.100, 16: 0.128, 20: 0.160, 25: 0.180, 30: 0.200, 40: 0.220, 50: 0.240, 60: 0.260, 80: 0.300, 100: 0.332, 125: 0.360, 150: 0.384 } }
    },
    'cast_iron': {
        z_base: 8, name: 'Cast Iron (180–250 HB / ~700 N/mm²)',
        tslot_full: { vc: 120, fz_table: { 10: 0.040, 12: 0.048, 16: 0.061, 20: 0.076, 25: 0.085, 30: 0.090, 40: 0.100, 50: 0.110, 60: 0.119, 80: 0.130, 100: 0.140, 125: 0.149, 150: 0.155 } },
        tslot_side: { vc: 145, fz_table: { 10: 0.050, 12: 0.060, 16: 0.076, 20: 0.093, 25: 0.103, 30: 0.113, 40: 0.126, 50: 0.139, 60: 0.149, 80: 0.166, 100: 0.179, 125: 0.189, 150: 0.199 } }
    },
    'soft_steel': {
        z_base: 8, name: 'Steel: Soft (< 1080 N/mm²)',
        tslot_full: { vc: 85,  fz_table: { 10: 0.035, 12: 0.042, 16: 0.052, 20: 0.065, 25: 0.074, 30: 0.079, 40: 0.087, 50: 0.096, 60: 0.103, 80: 0.113, 100: 0.122, 125: 0.129, 150: 0.135 } },
        tslot_side: { vc: 130, fz_table: { 10: 0.043, 12: 0.052, 16: 0.066, 20: 0.081, 25: 0.089, 30: 0.098, 40: 0.110, 50: 0.121, 60: 0.130, 80: 0.144, 100: 0.156, 125: 0.164, 150: 0.173 } }
    },
    'stainless_austenitic': {
        z_base: 8, name: 'Stainless: Austenitic (< 850 N/mm²)',
        tslot_full: { vc: 60,  fz_table: { 10: 0.026, 12: 0.031, 16: 0.039, 20: 0.050, 25: 0.056, 30: 0.059, 40: 0.065, 50: 0.072, 60: 0.077, 80: 0.085, 100: 0.091, 125: 0.097, 150: 0.102 } },
        tslot_side: { vc: 90,  fz_table: { 10: 0.033, 12: 0.039, 16: 0.050, 20: 0.060, 25: 0.068, 30: 0.074, 40: 0.082, 50: 0.091, 60: 0.098, 80: 0.108, 100: 0.117, 125: 0.123, 150: 0.130 } }
    },
    'powder_steel': {
        z_base: 8, name: 'Powder Steel (~250 HB / ~850 N/mm²)',
        tslot_full: { vc: 72,  fz_table: { 10: 0.031, 12: 0.037, 16: 0.047, 20: 0.059, 25: 0.067, 30: 0.071, 40: 0.078, 50: 0.086, 60: 0.092, 80: 0.102, 100: 0.110, 125: 0.117, 150: 0.123 } },
        tslot_side: { vc: 110, fz_table: { 10: 0.039, 12: 0.047, 16: 0.060, 20: 0.072, 25: 0.080, 30: 0.088, 40: 0.099, 50: 0.109, 60: 0.117, 80: 0.130, 100: 0.140, 125: 0.148, 150: 0.156 } }
    },
    'hard_steel': {
        z_base: 8, name: 'Steel: Hard (> 1080 N/mm² / ~35 HRC)',
        tslot_full: { vc: 70,  fz_table: { 10: 0.030, 12: 0.036, 16: 0.046, 20: 0.057, 25: 0.065, 30: 0.069, 40: 0.076, 50: 0.084, 60: 0.090, 80: 0.099, 100: 0.106, 125: 0.113, 150: 0.119 } },
        tslot_side: { vc: 105, fz_table: { 10: 0.038, 12: 0.046, 16: 0.058, 20: 0.070, 25: 0.078, 30: 0.086, 40: 0.096, 50: 0.106, 60: 0.114, 80: 0.126, 100: 0.136, 125: 0.144, 150: 0.151 } }
    },
    'toolox_44': {
        z_base: 8, name: 'Toolox 44 (~45 HRC / ~1450 N/mm²)',
        tslot_full: { vc: 60,  fz_table: { 10: 0.025, 12: 0.030, 16: 0.039, 20: 0.048, 25: 0.052, 30: 0.059, 40: 0.065, 50: 0.074, 60: 0.080, 80: 0.088, 100: 0.096, 125: 0.101, 150: 0.106 } },
        tslot_side: { vc: 80,  fz_table: { 10: 0.032, 12: 0.038, 16: 0.049, 20: 0.060, 25: 0.064, 30: 0.072, 40: 0.084, 50: 0.092, 60: 0.099, 80: 0.110, 100: 0.118, 125: 0.124, 150: 0.130 } }
    },
    'steel_50hrc': {
        z_base: 8, name: 'Hardened Steel (~50 HRC)',
        tslot_full: { vc: 55,  fz_table: { 10: 0.016, 12: 0.019, 16: 0.025, 20: 0.031, 25: 0.035, 30: 0.039, 40: 0.044, 50: 0.048, 60: 0.052, 80: 0.059, 100: 0.065, 125: 0.070, 150: 0.074 } },
        tslot_side: { vc: 70,  fz_table: { 10: 0.023, 12: 0.028, 16: 0.034, 20: 0.043, 25: 0.049, 30: 0.055, 40: 0.060, 50: 0.069, 60: 0.075, 80: 0.084, 100: 0.091, 125: 0.097, 150: 0.103 } }
    },
    'steel_60hrc': {
        z_base: 8, name: 'Hardened Steel (~60 HRC)',
        tslot_full: { vc: 30,  fz_table: { 10: 0.010, 12: 0.012, 16: 0.016, 20: 0.021, 25: 0.022, 30: 0.025, 40: 0.028, 50: 0.031, 60: 0.034, 80: 0.039, 100: 0.042, 125: 0.045, 150: 0.048 } },
        tslot_side: { vc: 38,  fz_table: { 10: 0.014, 12: 0.017, 16: 0.022, 20: 0.027, 25: 0.031, 30: 0.034, 40: 0.038, 50: 0.044, 60: 0.047, 80: 0.052, 100: 0.057, 125: 0.060, 150: 0.064 } }
    }
};

// =================================================================
// 3. INDEXABLE INSERT T-SLOT CUTTER (Canonical 9 materials)
// =================================================================
const hmIndexableMaterials = {
    'nonferrous': {
        z_base: 5, name: 'Aluminum / Copper (< 400 N/mm²)',
        tslot_full: { vc: 500, fz_table: { 10: 0.083, 12: 0.097, 16: 0.125, 20: 0.153, 25: 0.170, 30: 0.188, 40: 0.209, 50: 0.225, 60: 0.241, 80: 0.265, 100: 0.283, 125: 0.304, 150: 0.320 } },
        tslot_side: { vc: 650, fz_table: { 10: 0.098, 12: 0.114, 16: 0.148, 20: 0.180, 25: 0.200, 30: 0.220, 40: 0.245, 50: 0.264, 60: 0.285, 80: 0.311, 100: 0.334, 125: 0.356, 150: 0.376 } }
    },
    'cast_iron': {
        z_base: 5, name: 'Cast Iron (180–250 HB / ~700 N/mm²)',
        tslot_full: { vc: 130, fz_table: { 10: 0.048, 12: 0.057, 16: 0.073, 20: 0.089, 25: 0.100, 30: 0.110, 40: 0.121, 50: 0.131, 60: 0.142, 80: 0.153, 100: 0.165, 125: 0.177, 150: 0.186 } },
        tslot_side: { vc: 150, fz_table: { 10: 0.058, 12: 0.066, 16: 0.086, 20: 0.104, 25: 0.116, 30: 0.128, 40: 0.141, 50: 0.154, 60: 0.165, 80: 0.180, 100: 0.194, 125: 0.208, 150: 0.219 } }
    },
    'soft_steel': {
        z_base: 5, name: 'Steel: Soft (< 1080 N/mm²)',
        tslot_full: { vc: 110, fz_table: { 10: 0.042, 12: 0.048, 16: 0.063, 20: 0.077, 25: 0.085, 30: 0.094, 40: 0.104, 50: 0.113, 60: 0.121, 80: 0.131, 100: 0.142, 125: 0.152, 150: 0.161 } },
        tslot_side: { vc: 130, fz_table: { 10: 0.049, 12: 0.058, 16: 0.074, 20: 0.090, 25: 0.100, 30: 0.110, 40: 0.123, 50: 0.133, 60: 0.141, 80: 0.155, 100: 0.166, 125: 0.179, 150: 0.189 } }
    },
    'stainless_austenitic': {
        z_base: 5, name: 'Stainless: Austenitic (< 850 N/mm²)',
        tslot_full: { vc: 85,  fz_table: { 10: 0.032, 12: 0.037, 16: 0.046, 20: 0.057, 25: 0.065, 30: 0.070, 40: 0.078, 50: 0.084, 60: 0.091, 80: 0.100, 100: 0.107, 125: 0.113, 150: 0.121 } },
        tslot_side: { vc: 100, fz_table: { 10: 0.037, 12: 0.044, 16: 0.056, 20: 0.070, 25: 0.078, 30: 0.085, 40: 0.094, 50: 0.101, 60: 0.109, 80: 0.120, 100: 0.128, 125: 0.138, 150: 0.145 } }
    },
    'powder_steel': {
        z_base: 5, name: 'Powder Steel (~250 HB / ~850 N/mm²)',
        tslot_full: { vc: 95,  fz_table: { 10: 0.038, 12: 0.043, 16: 0.056, 20: 0.068, 25: 0.076, 30: 0.083, 40: 0.093, 50: 0.100, 60: 0.108, 80: 0.118, 100: 0.127, 125: 0.135, 150: 0.143 } },
        tslot_side: { vc: 115, fz_table: { 10: 0.043, 12: 0.051, 16: 0.066, 20: 0.080, 25: 0.089, 30: 0.098, 40: 0.109, 50: 0.118, 60: 0.126, 80: 0.138, 100: 0.148, 125: 0.158, 150: 0.167 } }
    },
    'hard_steel': {
        z_base: 5, name: 'Steel: Hard (> 1080 N/mm² / ~35 HRC)',
        tslot_full: { vc: 95,  fz_table: { 10: 0.036, 12: 0.040, 16: 0.054, 20: 0.064, 25: 0.072, 30: 0.079, 40: 0.089, 50: 0.095, 60: 0.103, 80: 0.112, 100: 0.121, 125: 0.128, 150: 0.136 } },
        tslot_side: { vc: 110, fz_table: { 10: 0.041, 12: 0.049, 16: 0.063, 20: 0.076, 25: 0.085, 30: 0.093, 40: 0.104, 50: 0.113, 60: 0.121, 80: 0.131, 100: 0.141, 125: 0.151, 150: 0.159 } }
    },
    'toolox_44': {
        z_base: 5, name: 'Toolox 44 (~45 HRC / ~1450 N/mm²)',
        tslot_full: { vc: 75,  fz_table: { 10: 0.030, 12: 0.035, 16: 0.045, 20: 0.055, 25: 0.060, 30: 0.068, 40: 0.075, 50: 0.080, 60: 0.087, 80: 0.095, 100: 0.102, 125: 0.110, 150: 0.115 } },
        tslot_side: { vc: 85,  fz_table: { 10: 0.035, 12: 0.041, 16: 0.053, 20: 0.065, 25: 0.073, 30: 0.080, 40: 0.088, 50: 0.095, 60: 0.102, 80: 0.112, 100: 0.119, 125: 0.129, 150: 0.136 } }
    },
    'steel_50hrc': {
        z_base: 5, name: 'Hardened Steel (~50 HRC)',
        tslot_full: { vc: 50,  fz_table: { 10: 0.018, 12: 0.022, 16: 0.028, 20: 0.035, 25: 0.038, 30: 0.042, 40: 0.047, 50: 0.050, 60: 0.053, 80: 0.058, 100: 0.063, 125: 0.068, 150: 0.072 } },
        tslot_side: { vc: 60,  fz_table: { 10: 0.021, 12: 0.025, 16: 0.034, 20: 0.041, 25: 0.045, 30: 0.049, 40: 0.055, 50: 0.060, 60: 0.064, 80: 0.070, 100: 0.076, 125: 0.080, 150: 0.084 } }
    },
    'steel_60hrc': {
        z_base: 5, name: 'Hardened Steel (~60 HRC)',
        tslot_full: { vc: 25,  fz_table: { 10: 0.012, 12: 0.013, 16: 0.017, 20: 0.022, 25: 0.023, 30: 0.025, 40: 0.028, 50: 0.030, 60: 0.033, 80: 0.035, 100: 0.038, 125: 0.042, 150: 0.043 } },
        tslot_side: { vc: 32,  fz_table: { 10: 0.014, 12: 0.015, 16: 0.020, 20: 0.025, 25: 0.028, 30: 0.029, 40: 0.034, 50: 0.036, 60: 0.038, 80: 0.042, 100: 0.045, 125: 0.049, 150: 0.050 } }
    }
};

// =================================================================
// 4. TOOL TYPE REGISTRY (No maxRpm override - managed globally by theme.js)
// =================================================================
const toolTypeRegistry = {
    hss_solid: {
        name: 'HSS T-Slot Cutter',
        badge: 'HSS',
        baseZ: 6,
        factorHM: false,
        defaults: { overhang: 30 },
        materials: hssSolidMaterials
    },
    hm_solid: {
        name: 'Solid Carbide T-Slot Cutter',
        badge: 'HM',
        baseZ: 8,
        factorHM: true,
        defaults: { overhang: 30 },
        materials: hmSolidMaterials
    },
    hm_indexable: {
        name: 'Indexable Insert T-Slot Cutter',
        badge: 'HM',
        baseZ: 5,
        factorHM: true,
        defaults: { overhang: 40 },
        materials: hmIndexableMaterials
    }
};

// =================================================================
// 4b. THEORETICAL MAX FEED MULTIPLIERS (Neck & Chip-Packing Limit)
// =================================================================
const maxFactorByTool = {
    hss_solid: {
        nonferrous: 1.30, cast_iron: 1.40, soft_steel: 1.40,
        stainless_austenitic: 1.25, powder_steel: 1.30, hard_steel: 1.30,
        toolox_44: 1.25, steel_50hrc: 1.20
    },
    hm_solid: {
        nonferrous: 1.45, cast_iron: 1.55, soft_steel: 1.55,
        stainless_austenitic: 1.40, powder_steel: 1.45, hard_steel: 1.45,
        toolox_44: 1.35, steel_50hrc: 1.25, steel_60hrc: 1.20
    },
    hm_indexable: {
        nonferrous: 1.45, cast_iron: 1.60, soft_steel: 1.60,
        stainless_austenitic: 1.40, powder_steel: 1.45, hard_steel: 1.45,
        toolox_44: 1.35, steel_50hrc: 1.25, steel_60hrc: 1.20
    }
};

// =================================================================
// 5. L/D RATIO CORRECTION
// =================================================================
const ldCorrection = {
    'mild': { vc: 0.75, fz: 0.90 },
    '5xD':  { vc: 0.40, fz: 0.70 },
    '8xD':  { vc: 0.20, fz: 0.40 },
    '12xD': { vc: 0.15, fz: 0.30 },
    '15xD': { vc: 0.10, fz: 0.20 }
};

const ldCorrectionFullSlot = {
    'mild': { vc: 0.90, fz: 0.95 },
    '5xD':  { vc: 0.80, fz: 0.85 },
    '8xD':  { vc: 0.70, fz: 0.75 },
    '12xD': { vc: 0.60, fz: 0.65 },
    '15xD': { vc: 0.50, fz: 0.55 }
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
// 6. STATE TRACKING
// =================================================================
let userEdited = { vc: false, fz: false, z: false, ae: false, overhang: false };
let savedAeValue = AE_REFERENCE;

function getCurrentMode() {
    return document.querySelector('input[name="calcMode"]:checked').value;
}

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
// 7. DYNAMIC MATERIAL DROPDOWN (Preserves selection across tool switches)
// =================================================================
function generateMaterialOptions(preferredKey) {
    const select = document.getElementById('material');
    const prevKey = preferredKey || select.value || 'soft_steel';
    const tt = getCurrentToolTypeData();
    const materials = tt.materials;

    select.innerHTML = '';
    for (const key in materials) {
        if (Object.prototype.hasOwnProperty.call(materials, key)) {
            select.options.add(new Option(materials[key].name, key));
        }
    }

    if (Object.prototype.hasOwnProperty.call(materials, prevKey)) {
        select.value = prevKey;
    } else if (Object.prototype.hasOwnProperty.call(materials, 'soft_steel')) {
        select.value = 'soft_steel';
    }
}

// =================================================================
// 8. FEED PER TOOTH INTERPOLATION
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
// 9. RECOMMENDED NUMBER OF TEETH
// =================================================================
function getRecommendedZ(D, toolTypeKey) {
    if (toolTypeKey === 'hm_indexable') {
        if (D <= 40) return 4;
        if (D <= 80) return 5;
        if (D <= 120) return 6;
        return 8;
    }
    if (D <= 16) return 6;
    if (D <= 32) return 8;
    return 10;
}

// =================================================================
// 10. DEFAULT VALUES
// =================================================================
function updateDefaultValues() {
    const tt = getCurrentToolTypeData();
    const toolTypeKey = getCurrentToolType();
    const mat = document.getElementById('material').value;
    const D = parseValue('diameter');
    const mode = getCurrentMode();

    updateUIForMode(mode);
    updateToolBadge();

    if (!userEdited.overhang) {
        document.getElementById('overhang').value = tt.defaults.overhang;
    }

    const matData = tt.materials[mat];
    if (!matData || D <= 0) {
        calculate();
        return;
    }

    let currentZ = Math.round(parseValue('z', 0));
    if (!userEdited.z) {
        currentZ = getRecommendedZ(D, toolTypeKey);
        document.getElementById('z').value = currentZ;
    }

    const modeData = matData[mode];
    if (!modeData) {
        calculate();
        return;
    }

    if (!userEdited.vc) document.getElementById('vc').value = modeData.vc;

    const tableFactor = tt.factorHM ? FZ_TABLE_FACTOR_HM : FZ_TABLE_FACTOR_HSS;
    const fz_default_from_table = getFzDefault(modeData.fz_table, D) * tableFactor;
    const baseZ = tt.baseZ;

    if (!userEdited.fz && currentZ >= 1 && currentZ <= 24) {
        const effectiveZ = Math.min(currentZ, Z_SCALING_CAP);
        const scaledFz = fz_default_from_table * (baseZ / effectiveZ);
        document.getElementById('fzInitial').value = formatDecimal(scaledFz, 4);
    }

    calculate();
}

/** Keeps #aePercent visible but disabled/locked at 100% during Full Slotting. */
function updateUIForMode(mode) {
    const isFull = mode === 'tslot_full';

    document.getElementById('headerSubtext').textContent =
        isFull ? 'Full Slotting (100% Radial Engagement)' : 'Side Milling (Low Radial Load)';

    const aeGroup = document.getElementById('aePercentGroup');
    const aeInput = document.getElementById('aePercent');

    if (isFull) {
        if (!aeInput.disabled) {
            const current = parseValue('aePercent');
            if (current > 0 && current < 100) {
                savedAeValue = current;
            }
        }
        aeInput.value = 100;
        aeInput.disabled = true;
        aeGroup.classList.add('disabled');
    } else {
        const wasFull = aeInput.disabled;
        aeInput.disabled = false;
        aeGroup.classList.remove('disabled');
        if (wasFull) {
            aeInput.value = savedAeValue;
        }
    }
}

/** Displays active L/D overhang ratio and reduction percentages beneath #overhang. */
function updateOverhangHint(D, L, mode) {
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
    const isFull = mode === 'tslot_full';

    if (tier === null) {
        hintEl.textContent = `L/D ratio: ${formatDecimal(ratio, 1)} — rigid setup, no reduction applied.`;
    } else {
        const factor = isFull ? ldCorrectionFullSlot[tier] : ldCorrection[tier];
        const vcPct = Math.round(factor.vc * 100);
        const fzPct = Math.round(factor.fz * 100);
        const modeLabel = isFull ? 'Full slotting' : 'Side milling';
        hintEl.textContent = `L/D ratio: ${formatDecimal(ratio, 1)} — ${modeLabel}: Vc to ${vcPct}%, fz to ${fzPct}%.`;
    }
}

/** Displays read-only live width/range guidance under #aePercent. */
function updateAeHint(D, aePercent, mode) {
    const hintEl = document.getElementById('aeHint');
    if (!hintEl) return;

    if (D <= 0) {
        hintEl.textContent = 'Enter a valid cutter diameter D.';
        return;
    }

    if (mode === 'tslot_full') {
        hintEl.textContent = `Full slot width: ${formatDecimal(D, 1)} mm (100% locked) · ${FULL_SLOT_FACTOR.toFixed(2)}× feed safety factor applied.`;
        return;
    }

    const minMm = D * 0.05;
    const maxMm = D * 0.30;
    const activePrefix = (aePercent > 0 && aePercent <= 100)
        ? `Stepover: ${formatDecimal(D * aePercent / 100, 2)} mm. `
        : '';
    const neckWarn = (aePercent > 30 && aePercent <= 100)
        ? ' — high radial load on cutter neck.'
        : '.';
    hintEl.textContent = `${activePrefix}Recommended side-milling range: 5–30% (${formatDecimal(minMm, 2)}–${formatDecimal(maxMm, 2)} mm)${neckWarn}`;
}

/** Displays typical flute count for active diameter and tool type under #z. */
function updateZHint(D, toolTypeKey) {
    const hintEl = document.getElementById('zHint');
    if (!hintEl) return;
    const tt = toolTypeRegistry[toolTypeKey];

    if (D > 0 && tt) {
        hintEl.textContent = `Typical for Ø${formatDecimal(D, 1)} mm ${tt.name}: ${getRecommendedZ(D, toolTypeKey)} flutes — match your actual cutter.`;
    } else {
        hintEl.textContent = 'Enter a valid cutter diameter D to see typical flute count.';
    }
}

// =================================================================
// 11. MAIN CALCULATION
// =================================================================
function calculate() {
    const tt = getCurrentToolTypeData();
    const D = parseValue('diameter');
    const Vc = parseValue('vc');
    const fz_initial = parseValue('fzInitial');
    const z = Math.round(parseValue('z', 0));
    const maxRpmMachine = parseValue('maxRpm');
    const mode = getCurrentMode();
    const aePercent = parseValue('aePercent');
    const L = parseValue('overhang');

    const resultsEl = document.getElementById('results');

    // Keep all helper hints live even before early validation returns
    updateAeHint(D, aePercent, mode);
    updateOverhangHint(D, L, mode);
    updateZHint(D, getCurrentToolType());

    if (D <= 0 || Vc <= 0 || z < 1 || z > 24 || fz_initial <= 0) {
        resultsEl.classList.remove('ready');
        resultsEl.innerHTML = '<p style="color:var(--text-light);text-align:center;padding:20px 0;">Please enter valid positive numbers (flutes z: 1–24).</p>';
        return;
    }

    if (L < 0) {
        resultsEl.classList.remove('ready');
        resultsEl.innerHTML = '<p class="warning-text" style="text-align:center;">Tool overhang L cannot be negative.</p>';
        return;
    }

    if (mode === 'tslot_side' && (aePercent <= 0 || aePercent > 100)) {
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
        if (mode === 'tslot_side') {
            vc_correction = ldCorrection[ld_tier].vc;
            fz_correction = ldCorrection[ld_tier].fz;
        } else {
            vc_correction = ldCorrectionFullSlot[ld_tier].vc;
            fz_correction = ldCorrectionFullSlot[ld_tier].fz;
        }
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

    // 3. Feed per tooth fz with L/D, safety factor, and mode/RCTF adjustment
    let fz_effective = fz_initial * fz_correction * safetyFactor;
    let chipThinningFactor = 1.0;

    if (mode === 'tslot_side' && aePercent > 0) {
        chipThinningFactor = getChipThinningFactor(aePercent);
        fz_effective = fz_effective * chipThinningFactor;
    } else if (mode === 'tslot_full') {
        fz_effective = fz_effective * FULL_SLOT_FACTOR;
    }

    // 4. Actual physical maximum chip thickness hm
    let hm;
    if (mode === 'tslot_full') {
        hm = fz_effective;
    } else {
        const r = Math.min(aePercent / 100, 0.5);
        const sinKappaEff = 2 * Math.sqrt(r * (1 - r));
        hm = fz_effective * sinKappaEff;
    }

    const Vf = Math.round(N_final * fz_effective * z);
    const F_per_rev = fz_effective * z;
    const ae_mm = mode === 'tslot_side' ? D * aePercent / 100 : D;

    let rpmLimitDisplay;
    if (ld_tier) {
        rpmLimitDisplay = `${Math.round(vc_correction * 100)}% (L/D=${formatDecimal(ld_ratio, 1)})`;
    } else if (ld_ratio > 0) {
        rpmLimitDisplay = `None (L/D=${formatDecimal(ld_ratio, 1)})`;
    } else {
        rpmLimitDisplay = '—';
    }

    // 5. High-feed and Anti-Rubbing guards
    const highVfWarning = Vf > VF_LIMIT_WARNING;
    const materialKey = document.getElementById('material').value;
    const isHardened = materialKey === 'steel_50hrc' || materialKey === 'steel_60hrc';
    const minHm = getCurrentToolType() === 'hm_indexable'
        ? ((isHardened || D < 20) ? 0.009 : 0.035)
        : (isHardened ? 0.006 : 0.011);
    const rubbingWarning = hm < minHm
        ? `<p class="rubbing-warning">⚠️ Rubbing risk: Effective chip thickness h<sub>m</sub> (${formatDecimal(hm, 4)} mm) is very low — risk of rubbing and work-hardening. Increase base f<sub>z</sub> or adjust a<sub>e</sub>.</p>`
        : '';

    const coolantNote = (mode === 'tslot_full')
        ? '<p class="warning-text">* Full slotting requires strong chip evacuation — use compressed air blast or direct high-flow coolant into the slot.</p>'
        : '';

    // 5b. Independent Theoretical Max Feed (Edge Limit) from unedited material table
    //     Never shifts when the user manually edits #fzInitial; respects L/D, mode, and Max RPM.
    const toolTypeKey = getCurrentToolType();
    const modeDataForMax = tt.materials[materialKey]?.[mode];
    const tableFactor = tt.factorHM ? FZ_TABLE_FACTOR_HM : FZ_TABLE_FACTOR_HSS;
    const effectiveZForMax = Math.min(z, Z_SCALING_CAP);
    const tableFzBase = modeDataForMax
        ? getFzDefault(modeDataForMax.fz_table, D) * tableFactor * (tt.baseZ / effectiveZForMax)
        : fz_initial;
    const maxFactor = maxFactorByTool[toolTypeKey]?.[materialKey] ?? 1.40;
    let fz_effective_max = tableFzBase * fz_correction * safetyFactor * maxFactor;
    if (mode === 'tslot_side' && aePercent > 0) {
        fz_effective_max *= chipThinningFactor;
    } else if (mode === 'tslot_full') {
        fz_effective_max *= FULL_SLOT_FACTOR;
    }
    let hm_max;
    if (mode === 'tslot_full') {
        hm_max = fz_effective_max;
    } else {
        const rMax = Math.min(aePercent / 100, 0.5);
        hm_max = fz_effective_max * (2 * Math.sqrt(rMax * (1 - rMax)));
    }
    const Vf_max = Math.round(N_final * fz_effective_max * z);
    const exceedsMaxLimit = Vf > Vf_max || hm > hm_max * 1.001;
    const maxLimitWarning = exceedsMaxLimit
        ? `<p class="warning-text">* Programmed feed exceeds the theoretical edge/neck limit (~${Vf_max.toLocaleString('en')} mm/min, h<sub>m</sub> ${hm_max.toFixed(3)} mm) — high risk of neck snap, chatter, or chip packing.</p>`
        : '';

    // 6. Render results card
    resultsEl.innerHTML = `
        <h2>Results</h2>
        <div class="result-line"><strong>Spindle Speed N [rpm]:<span class="tooltip" data-tooltip="Calculated spindle speed after L/D penalty. Red text = limited by Machine Max RPM." tabindex="0">?</span></strong> <span class="value ${capped ? 'capped' : ''}">${Math.round(N_final).toLocaleString('en')}${capped ? ' *' : ''}</span></div>
        <div class="result-line"><strong>Feed Rate V<sub>f</sub> [mm/min]:<span class="tooltip" data-tooltip="Programmed table feed rate (fz_eff × z × N)." tabindex="0">?</span></strong> <span class="value">${Vf.toLocaleString('en')}</span></div>

        <div class="details-box">
            <p><strong>Effective f<sub>z</sub>:<span class="tooltip" data-tooltip="Actual feed per tooth after L/D penalty, safety factor, and RCTF/Full-Slot scaling." tabindex="0">?</span></strong><span>${formatDecimal(fz_effective, 3)} <sub>mm/z</sub></span></p>
            <p><strong>Chip Thickness h<sub>m</sub>:<span class="tooltip" data-tooltip="Actual physical maximum chip thickness sheared by each edge." tabindex="0">?</span></strong><span>${formatDecimal(hm, 4)} <sub>mm</sub></span></p>
            <p><strong>Feed per Rev f<sub>n</sub>:<span class="tooltip" data-tooltip="Total linear advance per spindle revolution (fz_eff × z)." tabindex="0">?</span></strong><span>${formatDecimal(F_per_rev, 2)} <sub>mm/rev</sub></span></p>
            <p style="display:${mode === 'tslot_full' ? 'none' : 'flex'};"><strong>Radial Engagement a<sub>e</sub>:<span class="tooltip" data-tooltip="Radial engagement width in mm and % of D." tabindex="0">?</span></strong><span>${formatDecimal(ae_mm, 3)} <sub>mm</sub> (${aePercent}%)</span></p>
            <p style="display:${mode === 'tslot_full' ? 'none' : 'flex'};"><strong>Chip Thinning (RCTF):<span class="tooltip" data-tooltip="Side-milling radial chip thinning factor normalized to ae = 15% (max 2.0x)." tabindex="0">?</span></strong><span>× ${formatDecimal(chipThinningFactor, 2)}</span></p>
            <p><strong>Safety Factor:<span class="tooltip" data-tooltip="Tool-specific feed safety multiplier (0.90 HSS / 0.85 HM)." tabindex="0">?</span></strong><span>× ${formatDecimal(safetyFactor, 2)}</span></p>
            <p><strong>Cutting Speed Vc:<span class="tooltip" data-tooltip="Actual cutting speed after L/D overhang penalty and Max RPM cap." tabindex="0">?</span></strong><span class="${capped ? 'capped' : ''}">${formatDecimal(actualVc, 0)} <sub>m/min</sub></span></p>
            <p><strong>RPM Limitation (L/D):<span class="tooltip" data-tooltip="Cutting speed percentage retained after overhang L/D reduction." tabindex="0">?</span></strong><span>${rpmLimitDisplay}</span></p>
            <p><strong>Theoretical Max Feed (Edge Limit):<span class="tooltip" data-tooltip="Independent upper chip-load ceiling at current RPM before cutter neck snap, chatter, or chip packing (from unedited material table, unaffected by manual fz edits; includes L/D overhang penalty). Short tool life — for rigid testing only." tabindex="0">?</span></strong><span class="${exceedsMaxLimit ? 'max-limit-exceeded' : 'max-limit-value'}">~${Vf_max.toLocaleString('en')} <sub>mm/min</sub> (h<sub>m</sub> ${hm_max.toFixed(3)})</span></p>
        </div>

        ${capped ? '<p class="warning-text">* Limited by machine max RPM</p>' : ''}
        ${rubbingWarning}
        ${coolantNote}
        ${highVfWarning ? '<p class="warning-text">* High feed rate — verify that machine, fixture, and chip evacuation can handle this feed.</p>' : ''}
        ${maxLimitWarning}
    `;
}

// =================================================================
// 12. EVENT LISTENERS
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
            if (id === 'aePercent') {
                userEdited.ae = true;
                const v = parseValue('aePercent');
                if (v > 0 && v < 100) {
                    savedAeValue = v;
                }
            }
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

    document.querySelectorAll('input[name="calcMode"]').forEach(radio => {
        radio.addEventListener('change', () => {
            userEdited = { vc: userEdited.vc, fz: userEdited.fz, z: false, ae: false, overhang: false };
            updateDefaultValues();
        });
    });

    updateDefaultValues();
});
