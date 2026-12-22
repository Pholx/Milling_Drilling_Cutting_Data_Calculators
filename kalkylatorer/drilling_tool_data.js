// =================================================================
// DRILLING TOOL DATA FOR DRILLING CALCULATOR PRO
// Pure data - no DOM manipulation.
// All calculation and UI logic is in Drilling_Data_Calculator-Pro.html.
//
// =================================================================
// TUNABLE PARAMETERS (Safe baseline values for allround HM & HSS drills)
// -----------------------------------------------------------------
// - FdTableHM_Original / FdTableHSS : Base feed per rev Fd [mm/rev] by
//     diameter D [0.5-25 mm] and drill length L/D [5xD-15xD].
// - curveAdjustmentPoints : Smooth feed reduction on solid carbide (HM)
//     drills from D2 (0.90) to D18+ (0.70, max 30% reduction) to limit
//     thrust force and spindle torque on larger drills. (Not applied to HSS.)
// - materialDataHM / materialDataHSS : Surface speed Vc_safe [m/min] and
//     material feed multiplier Fm. HSS excludes steel_60hrc.
// - lengthFactors : Base Vc multiplier for drill deflection at longer L/D.
// - coolantFactors : Additional Vc & Fd multipliers for through-coolant vs
//     external flood cooling on HM drills (capped at -36% combined Fd).
// - peckFactors / peckLengthFactors : Peck depth range as multiples of D.
// - materialDataHM/HSS[key].maxFactor & maxHeadroomByLength : Independent
//     upper feed multiplier at 5xD (with excess margin above 1.0 damped at
//     deeper L/D) used ONLY for the informational "Theoretical Max Feed
//     (Edge Limit)" row; never alters programmed Fn or Vf.
// =================================================================

// 1. Base feed table Fd - Solid Carbide (HM) [mm/rev]
const FdTableHM_Original = [
    { D: 0.5,  '5xD': 0.040, '8xD': 0.037, '12xD': 0.034, '15xD': 0.032 },
    { D: 1.0,  '5xD': 0.055, '8xD': 0.051, '12xD': 0.047, '15xD': 0.044 },
    { D: 2.0,  '5xD': 0.075, '8xD': 0.070, '12xD': 0.065, '15xD': 0.060 },
    { D: 2.5,  '5xD': 0.090, '8xD': 0.084, '12xD': 0.077, '15xD': 0.072 },
    { D: 3.0,  '5xD': 0.100, '8xD': 0.093, '12xD': 0.086, '15xD': 0.080 },
    { D: 4.0,  '5xD': 0.110, '8xD': 0.102, '12xD': 0.095, '15xD': 0.088 },
    { D: 5.0,  '5xD': 0.140, '8xD': 0.130, '12xD': 0.120, '15xD': 0.112 },
    { D: 6.0,  '5xD': 0.160, '8xD': 0.149, '12xD': 0.138, '15xD': 0.128 },
    { D: 8.0,  '5xD': 0.210, '8xD': 0.195, '12xD': 0.181, '15xD': 0.168 },
    { D: 10.0, '5xD': 0.270, '8xD': 0.251, '12xD': 0.232, '15xD': 0.216 },
    { D: 12.0, '5xD': 0.300, '8xD': 0.279, '12xD': 0.258, '15xD': 0.240 },
    { D: 14.0, '5xD': 0.330, '8xD': 0.307, '12xD': 0.284, '15xD': 0.264 },
    { D: 16.0, '5xD': 0.350, '8xD': 0.326, '12xD': 0.301, '15xD': 0.280 },
    { D: 18.0, '5xD': 0.370, '8xD': 0.344, '12xD': 0.318, '15xD': 0.296 },
    { D: 20.0, '5xD': 0.400, '8xD': 0.372, '12xD': 0.344, '15xD': 0.320 },
    { D: 22.0, '5xD': 0.420, '8xD': 0.391, '12xD': 0.361, '15xD': 0.336 },
    { D: 25.0, '5xD': 0.460, '8xD': 0.428, '12xD': 0.396, '15xD': 0.368 }
];

// 2. Curve adjustment points (HM only; linear interpolation, max 30% reduction at D >= 18 mm)
const curveAdjustmentPoints = [
    { D: 2.0,  factor: 0.90 },
    { D: 3.0,  factor: 0.88 },
    { D: 6.0,  factor: 0.82 },
    { D: 8.0,  factor: 0.78 },
    { D: 12.0, factor: 0.74 },
    { D: 18.0, factor: 0.70 }
];

// 3. Material data for Solid Carbide (HM) - Canonical 9-material order (Soft -> Hard)
const materialDataHM = {
    'nonferrous':           { name: 'Aluminum / Copper (< 400 N/mm²)',         Fm: 1.40, Vc_safe: 200, maxFactor: 1.50 },
    'cast_iron':            { name: 'Cast Iron (180–250 HB / ~700 N/mm²)',    Fm: 0.85, Vc_safe: 70,  maxFactor: 1.65 },
    'soft_steel':           { name: 'Steel: Soft (< 1080 N/mm²)',              Fm: 1.00, Vc_safe: 80,  maxFactor: 1.65 },
    'stainless_austenitic': { name: 'Stainless: Austenitic (< 850 N/mm²)',     Fm: 0.85, Vc_safe: 40,  maxFactor: 1.45 },
    'powder_steel':         { name: 'Powder Steel (~250 HB / ~850 N/mm²)',     Fm: 0.85, Vc_safe: 50,  maxFactor: 1.50 },
    'hard_steel':           { name: 'Steel: Hard (> 1080 N/mm² / ~35 HRC)',    Fm: 0.90, Vc_safe: 55,  maxFactor: 1.45 },
    'toolox_44':            { name: 'Toolox 44 (~45 HRC / ~1450 N/mm²)',       Fm: 0.77, Vc_safe: 20,  maxFactor: 1.25 },
    'steel_50hrc':          { name: 'Hardened Steel (~50 HRC)',                Fm: 0.70, Vc_safe: 15,  maxFactor: 1.20 },
    'steel_60hrc':          { name: 'Hardened Steel (~60 HRC)',                Fm: 0.60, Vc_safe: 10,  maxFactor: 1.15 }
};

// 4. Material data for High-Speed Steel (HSS) - Canonical 8 materials (excludes ~60 HRC)
const materialDataHSS = {
    'nonferrous':           { name: 'Aluminum / Copper (< 400 N/mm²)',         Fm: 1.30, Vc_safe: 60,  maxFactor: 1.30 },
    'cast_iron':            { name: 'Cast Iron (180–250 HB / ~700 N/mm²)',    Fm: 0.80, Vc_safe: 25,  maxFactor: 1.35 },
    'soft_steel':           { name: 'Steel: Soft (< 1080 N/mm²)',              Fm: 1.00, Vc_safe: 20,  maxFactor: 1.35 },
    'stainless_austenitic': { name: 'Stainless: Austenitic (< 850 N/mm²)',     Fm: 0.80, Vc_safe: 10,  maxFactor: 1.25 },
    'powder_steel':         { name: 'Powder Steel (~250 HB / ~850 N/mm²)',     Fm: 0.80, Vc_safe: 14,  maxFactor: 1.25 },
    'hard_steel':           { name: 'Steel: Hard (> 1080 N/mm² / ~35 HRC)',    Fm: 0.90, Vc_safe: 15,  maxFactor: 1.25 },
    'toolox_44':            { name: 'Toolox 44 (~45 HRC / ~1450 N/mm²)',       Fm: 0.70, Vc_safe: 10,  maxFactor: 1.18 },
    'steel_50hrc':          { name: 'Hardened Steel (~50 HRC)',                Fm: 0.65, Vc_safe: 7,   maxFactor: 1.15 }
};

// 5. Base feed table Fd - HSS (balanced across 5xD-15xD to prevent rubbing at deep L/D)
const FdTableHSS = [
    { D: 0.5,  '5xD': 0.024, '8xD': 0.022, '12xD': 0.019, '15xD': 0.017 },
    { D: 1.0,  '5xD': 0.026, '8xD': 0.023, '12xD': 0.021, '15xD': 0.018 },
    { D: 2.0,  '5xD': 0.036, '8xD': 0.032, '12xD': 0.029, '15xD': 0.025 },
    { D: 2.5,  '5xD': 0.042, '8xD': 0.038, '12xD': 0.034, '15xD': 0.029 },
    { D: 3.0,  '5xD': 0.044, '8xD': 0.040, '12xD': 0.035, '15xD': 0.031 },
    { D: 4.0,  '5xD': 0.048, '8xD': 0.043, '12xD': 0.038, '15xD': 0.034 },
    { D: 5.0,  '5xD': 0.054, '8xD': 0.049, '12xD': 0.043, '15xD': 0.038 },
    { D: 6.0,  '5xD': 0.089, '8xD': 0.080, '12xD': 0.071, '15xD': 0.062 },
    { D: 8.0,  '5xD': 0.119, '8xD': 0.107, '12xD': 0.095, '15xD': 0.083 },
    { D: 10.0, '5xD': 0.137, '8xD': 0.123, '12xD': 0.110, '15xD': 0.096 },
    { D: 12.0, '5xD': 0.167, '8xD': 0.150, '12xD': 0.134, '15xD': 0.117 },
    { D: 14.0, '5xD': 0.184, '8xD': 0.166, '12xD': 0.147, '15xD': 0.129 },
    { D: 16.0, '5xD': 0.196, '8xD': 0.176, '12xD': 0.157, '15xD': 0.137 },
    { D: 18.0, '5xD': 0.208, '8xD': 0.187, '12xD': 0.166, '15xD': 0.146 },
    { D: 20.0, '5xD': 0.220, '8xD': 0.198, '12xD': 0.176, '15xD': 0.154 },
    { D: 22.0, '5xD': 0.226, '8xD': 0.203, '12xD': 0.181, '15xD': 0.158 },
    { D: 25.0, '5xD': 0.226, '8xD': 0.203, '12xD': 0.181, '15xD': 0.158 }
];

// 6. Length factors for cutting speed Vc (accounts for deflection and heat in deeper holes)
const lengthFactors = {
    '5xD':  1.00,
    '8xD':  0.85,
    '12xD': 0.70,
    '15xD': 0.60
};

// 7. Coolant method multipliers (applied on top of L/D factors for HM drills; max -36% combined Fd)
const coolantFactors = {
    'with_channel': {
        Vc: { '5xD': 1.00, '8xD': 1.00, '12xD': 0.95, '15xD': 0.90 },
        Fd: { '5xD': 1.00, '8xD': 1.00, '12xD': 0.95, '15xD': 0.90 }
    },
    'without_channel': {
        Vc: { '5xD': 0.95, '8xD': 0.85, '12xD': 0.75, '15xD': 0.65 },
        Fd: { '5xD': 0.95, '8xD': 0.90, '12xD': 0.85, '15xD': 0.80 }
    }
};

// 8. Peck depth factors (max peck step as a multiple of D, scaled by peckLengthFactors)
const peckFactors = {
    'nonferrous':           1.0,
    'cast_iron':            1.5,
    'soft_steel':           1.0,
    'stainless_austenitic': 0.5,
    'powder_steel':         0.7,
    'hard_steel':           1.0,
    'toolox_44':            0.5,
    'steel_50hrc':          0.4,
    'steel_60hrc':          0.3
};

const peckLengthFactors = {
    '5xD':  1.0,
    '8xD':  0.8,
    '12xD': 0.6,
    '15xD': 0.5
};

// 9. L/D headroom damping for theoretical max feed (scales excess margin above 1.0)
const maxHeadroomByLength = {
    '5xD':  1.00,
    '8xD':  0.85,
    '12xD': 0.70,
    '15xD': 0.60
};
