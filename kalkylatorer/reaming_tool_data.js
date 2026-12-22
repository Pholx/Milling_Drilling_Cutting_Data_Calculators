// =================================================================
// REAMING TOOL DATA & HELPERS FOR REAMING CALCULATOR PRO
// Pure data and calculation helpers - no DOM rendering.
// All UI logic lives in Reaming_Data_Calculator-Pro.html.
//
// =================================================================
// TUNABLE PARAMETERS (Safe baseline values for allround HSS & HM reamers)
// -----------------------------------------------------------------
// - VC_SAFETY_FACTOR_HM / _HSS : Global Vc multipliers (0.85 HM / 0.90 HSS).
// - FZ_SAFETY_FACTOR_HM / _HSS : Global fz multipliers (0.85 HM / 0.90 HSS).
// - materialDataHSS / materialDataHM : Material Vc [m/min], feed multiplier
//     Fm, and reference Vc range. HSS excludes steel_60hrc.
// - fzTableHSS / fzTableHM : Base feed per tooth fz [mm/z] by diameter D.
// - getRecommendedTeeth(D) : Default flute count z by reamer diameter.
// - getAllowance(D, mat) : Pre-drill undersize range [mm] (40% smaller for
//     tough/hardened materials to avoid excessive radial cutting pressure).
// - materialDataHSS/HM[key].maxFactor : Independent upper feed multiplier
//     used ONLY for the informational "Theoretical Max Feed (Edge Limit)"
//     row; never alters programmed fz, fn, or Vf.
// =================================================================

const K_1000 = 1000;
const PI = Math.PI;

// Safety factors applied to table Vc and fz values for allround tool longevity
const VC_SAFETY_FACTOR_HM  = 0.85;
const VC_SAFETY_FACTOR_HSS = 0.90;
const FZ_SAFETY_FACTOR_HM  = 0.85;
const FZ_SAFETY_FACTOR_HSS = 0.90;

// =================================================================
// 1. MATERIAL DATA - HSS REAMERS (Canonical 8 materials, excludes ~60 HRC)
// =================================================================
const materialDataHSS = {
    'nonferrous': {
        name: 'Aluminum / Copper (< 400 N/mm²)',
        Fm: 1.60,
        Vc: 25,
        vcRange: '20–30 m/min',
        maxFactor: 1.25
    },
    'cast_iron': {
        name: 'Cast Iron (180–250 HB / ~700 N/mm²)',
        Fm: 0.85,
        Vc: 15,
        vcRange: '15–20 m/min',
        maxFactor: 1.45
    },
    'soft_steel': {
        name: 'Steel: Soft (< 1080 N/mm²)',
        Fm: 1.00,
        Vc: 15,
        vcRange: '15–18 m/min',
        maxFactor: 1.25
    },
    'stainless_austenitic': {
        name: 'Stainless: Austenitic (< 850 N/mm²)',
        Fm: 0.80,
        Vc: 8,
        vcRange: '6–8 m/min',
        maxFactor: 1.20
    },
    'powder_steel': {
        name: 'Powder Steel (~250 HB / ~850 N/mm²)',
        Fm: 0.80,
        Vc: 11,
        vcRange: '9–13 m/min',
        maxFactor: 1.20
    },
    'hard_steel': {
        name: 'Steel: Hard (> 1080 N/mm² / ~35 HRC)',
        Fm: 0.85,
        Vc: 12,
        vcRange: '12–14 m/min',
        maxFactor: 1.20
    },
    'toolox_44': {
        name: 'Toolox 44 (~45 HRC / ~1450 N/mm²)',
        Fm: 0.70,
        Vc: 6,
        vcRange: '5–7 m/min',
        maxFactor: 1.18
    },
    'steel_50hrc': {
        name: 'Hardened Steel (~50 HRC)',
        Fm: 0.62,
        Vc: 5,
        vcRange: '4–6 m/min',
        maxFactor: 1.15
    }
};

// =================================================================
// 2. MATERIAL DATA - HM (CARBIDE) REAMERS (Canonical 9 materials)
// =================================================================
const materialDataHM = {
    'nonferrous': {
        name: 'Aluminum / Copper (< 400 N/mm²)',
        Fm: 1.60,
        Vc: 180,
        vcRange: '150–200 m/min',
        maxFactor: 1.35
    },
    'cast_iron': {
        name: 'Cast Iron (180–250 HB / ~700 N/mm²)',
        Fm: 0.85,
        Vc: 50,
        vcRange: '40–60 m/min',
        maxFactor: 1.65
    },
    'soft_steel': {
        name: 'Steel: Soft (< 1080 N/mm²)',
        Fm: 1.00,
        Vc: 45,
        vcRange: '40–60 m/min',
        maxFactor: 1.35
    },
    'stainless_austenitic': {
        name: 'Stainless: Austenitic (< 850 N/mm²)',
        Fm: 0.80,
        Vc: 25,
        vcRange: '20–40 m/min',
        maxFactor: 1.25
    },
    'powder_steel': {
        name: 'Powder Steel (~250 HB / ~850 N/mm²)',
        Fm: 0.80,
        Vc: 30,
        vcRange: '25–35 m/min',
        maxFactor: 1.30
    },
    'hard_steel': {
        name: 'Steel: Hard (> 1080 N/mm² / ~35 HRC)',
        Fm: 0.85,
        Vc: 25,
        vcRange: '20–30 m/min',
        maxFactor: 1.30
    },
    'toolox_44': {
        name: 'Toolox 44 (~45 HRC / ~1450 N/mm²)',
        Fm: 0.70,
        Vc: 20,
        vcRange: '15–25 m/min',
        maxFactor: 1.25
    },
    'steel_50hrc': {
        name: 'Hardened Steel (~50 HRC)',
        Fm: 0.62,
        Vc: 16,
        vcRange: '14–18 m/min',
        maxFactor: 1.20
    },
    'steel_60hrc': {
        name: 'Hardened Steel (~60 HRC)',
        Fm: 0.55,
        Vc: 12,
        vcRange: '10–15 m/min',
        maxFactor: 1.15
    }
};

// =================================================================
// 3. FEED PER TOOTH (fz) BASE TABLES
// Calibrated against Sandvik, Iscar, and Cutwel recommendations for allround reamers.
// =================================================================
const fzTableHSS = [
    { D: 1.0,  fz: 0.011 },
    { D: 2.0,  fz: 0.017 },
    { D: 3.0,  fz: 0.022 },
    { D: 4.0,  fz: 0.028 },
    { D: 5.0,  fz: 0.033 },
    { D: 6.0,  fz: 0.039 },
    { D: 8.0,  fz: 0.050 },
    { D: 10.0, fz: 0.060 },
    { D: 12.0, fz: 0.072 },
    { D: 16.0, fz: 0.088 },
    { D: 20.0, fz: 0.105 },
    { D: 25.0, fz: 0.121 },
    { D: 30.0, fz: 0.132 },
    { D: 40.0, fz: 0.154 }
];

const fzTableHM = [
    { D: 1.0,  fz: 0.010 },
    { D: 2.0,  fz: 0.014 },
    { D: 3.0,  fz: 0.019 },
    { D: 4.0,  fz: 0.024 },
    { D: 5.0,  fz: 0.030 },
    { D: 6.0,  fz: 0.036 },
    { D: 8.0,  fz: 0.046 },
    { D: 10.0, fz: 0.054 },
    { D: 12.0, fz: 0.066 },
    { D: 16.0, fz: 0.084 },
    { D: 20.0, fz: 0.096 },
    { D: 25.0, fz: 0.114 },
    { D: 30.0, fz: 0.126 },
    { D: 40.0, fz: 0.144 }
];

// =================================================================
// 4. RECOMMENDED NUMBER OF TEETH (z)
// =================================================================
function getRecommendedTeeth(D) {
    if (D <= 2)  return 4;
    if (D <= 4)  return 5;
    if (D <= 12) return 6;
    if (D <= 30) return 8;
    return 10;
}

// =================================================================
// 5. REAMING ALLOWANCE (PRE-DRILL UNDERSIZE)
// =================================================================
function getAllowance(D, materialKey) {
    const isToughMaterial = [
        'powder_steel',
        'hard_steel',
        'stainless_austenitic',
        'toolox_44',
        'steel_50hrc',
        'steel_60hrc'
    ].includes(materialKey);

    // Baseline allowance for softer materials [mm on diameter]
    let min, max;
    if (D <= 5)       { min = 0.10; max = 0.20; }
    else if (D <= 10) { min = 0.15; max = 0.25; }
    else if (D <= 20) { min = 0.20; max = 0.30; }
    else if (D <= 30) { min = 0.25; max = 0.40; }
    else              { min = 0.35; max = 0.50; }

    // Reduce stock allowance by 40% (0.6x) in tough/hardened steels to prevent edge overload
    if (isToughMaterial) {
        min = Math.max(0.10, Math.round((min * 0.6) * 100) / 100);
        max = Math.max(0.15, Math.round((max * 0.6) * 100) / 100);
    }

    return { min, max };
}

// =================================================================
// 6. INTERPOLATION HELPERS
// =================================================================
function interpolateTable(table, D) {
    const keys = table.map(r => r.D).sort((a, b) => a - b);
    if (D <= keys[0]) return table[0];
    if (D >= keys[keys.length - 1]) return table[table.length - 1];

    for (let i = 0; i < keys.length - 1; i++) {
        const D1 = keys[i];
        const D2 = keys[i + 1];
        if (D >= D1 && D <= D2) {
            const row1 = table.find(r => r.D === D1);
            const row2 = table.find(r => r.D === D2);
            const ratio = (D - D1) / (D2 - D1);
            return {
                D: D,
                fz: row1.fz + ratio * (row2.fz - row1.fz)
            };
        }
    }
    return table[table.length - 1];
}

function getFzFromTable(D, toolType) {
    const table = toolType === 'HM' ? fzTableHM : fzTableHSS;
    return interpolateTable(table, D).fz;
}
