// =================================================================
// FACE MILLING TOOL DATA
// Pure data - no DOM manipulation.
// All UI logic is in Face_Milling_Data_Calculator-Pro.html.
//
// =================================================================
// TUNABLE PARAMETERS (Safe baseline values for allround carbide inserts)
// -----------------------------------------------------------------
// - materialData[key].vc : Recommended surface cutting speed [m/min].
//     Lower if inserts wear rapidly on the flank or show thermal cracks;
//     raise slightly if built-up edge occurs in gummy steels/aluminum.
// - materialData[key].hm : Desired maximum chip thickness hex [mm].
//     Directly sets fz (= hm / K). Keep >= 0.05 mm for indexable inserts
//     to avoid rubbing against the edge hone.
// - materialData[key].hmMin / hmMax : Typical operating hm window [mm]
//     displayed in the dynamic helper text under #hm.
// - materialData[key].hmLimit : Independent theoretical upper chip thickness
//     limit [mm] before insert edge fracture (used ONLY for the informational
//     "Theoretical Max Feed (Edge Limit)" row; unaffected by manual hm edits
//     and never alters programmed fz or Vf).
// - materialData[key].apMaxRatio : Recommended upper ap/R ratio for round
//     inserts displayed in the dynamic helper text under #ap.
// - kappaRanges / radiusRange : Recommended ae [% of D] per lead angle κ
//     and round insert radius R, plus optMin/optMax and plain-text hint
//     shown under #aePercent.
// =================================================================

// Canonical 9-material order (Soft -> Hard).
// Dropdown options are populated dynamically in this exact order.
const materialData = {
    'nonferrous':           { vc: 600, hm: 0.20, hmMin: 0.12, hmMax: 0.28, hmLimit: 0.35, apMaxRatio: 0.50, name: 'Aluminum / Copper (< 400 N/mm²)' },
    'cast_iron':            { vc: 170, hm: 0.18, hmMin: 0.12, hmMax: 0.25, hmLimit: 0.30, apMaxRatio: 0.40, name: 'Cast Iron (180–250 HB / ~700 N/mm²)' },
    'soft_steel':           { vc: 176, hm: 0.15, hmMin: 0.10, hmMax: 0.20, hmLimit: 0.26, apMaxRatio: 0.40, name: 'Steel: Soft (< 1080 N/mm²)' },
    'stainless_austenitic': { vc: 120, hm: 0.12, hmMin: 0.08, hmMax: 0.16, hmLimit: 0.20, apMaxRatio: 0.35, name: 'Stainless: Austenitic (< 850 N/mm²)' },
    'powder_steel':         { vc: 135, hm: 0.13, hmMin: 0.09, hmMax: 0.18, hmLimit: 0.22, apMaxRatio: 0.35, name: 'Powder Steel (~250 HB / ~850 N/mm²)' },
    'hard_steel':           { vc: 96,  hm: 0.12, hmMin: 0.08, hmMax: 0.16, hmLimit: 0.20, apMaxRatio: 0.35, name: 'Steel: Hard (> 1080 N/mm² / ~35 HRC)' },
    'toolox_44':            { vc: 80,  hm: 0.10, hmMin: 0.07, hmMax: 0.14, hmLimit: 0.17, apMaxRatio: 0.30, name: 'Toolox 44 (~45 HRC / ~1450 N/mm²)' },
    'steel_50hrc':          { vc: 55,  hm: 0.08, hmMin: 0.06, hmMax: 0.11, hmLimit: 0.11, apMaxRatio: 0.25, name: 'Hardened Steel (~50 HRC)' },
    'steel_60hrc':          { vc: 35,  hm: 0.06, hmMin: 0.05, hmMax: 0.08, hmLimit: 0.09, apMaxRatio: 0.20, name: 'Hardened Steel (~60 HRC)' }
};

// Recommended radial engagement (ae) per lead angle κ.
// Sources: ISCAR (Andrei Petrilin), Kyocera (Todd Rucker), Sandvik Coromant.
//   min / max       : warning limits for the given κ [% of D]
//   optMin / optMax : optimal window shown in live mm/percent hint [% of D]
//   default         : auto-filled value when κ is selected [% of D]
//   hint            : short plain-text guidance shown under the ae field
const kappaRanges = {
    '90': {
        min: 50, max: 100, optMin: 50, optMax: 95, default: 95,
        hint: 'High radial engagement recommended — at least 50% to engage the strong part of the insert edge.'
    },
    '75': {
        min: 40, max: 95, optMin: 80, optMax: 90, default: 85,
        hint: '80–90% radial engagement recommended for stable shoulder milling.'
    },
    '45': {
        min: 30, max: 90, optMin: 70, optMax: 80, default: 75,
        hint: '70–80% radial engagement is optimal for chip formation and load distribution.'
    },
    '25': {
        min: 15, max: 50, optMin: 30, optMax: 40, default: 35,
        hint: 'High feed geometry — keep engagement low (30–40%) for best results.'
    },
    '10': {
        min: 40, max: 75, optMin: 50, optMax: 75, default: 65,
        hint: 'High feed geometry (HFM) — run 50–75% radial engagement with shallow axial depth of cut (ap ~0.5–1.5 mm).'
    }
};

// Recommended range for round inserts (R).
const radiusRange = {
    min: 20, max: 70, optMin: 20, optMax: 70, default: 60,
    hint: 'Round inserts handle variable engagement. Keep ap below R/2 for optimal chip thinning and stability.'
};
