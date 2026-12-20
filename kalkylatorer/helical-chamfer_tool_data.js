// =================================================================
// HELICAL CHAMFER TOOL DATA & CALCULATOR LOGIC
// Pure data and calculation helpers - UI markup lives in
// Helical-Chamfer_Data_Calculator-Pro.html.
//
// =================================================================
// TUNABLE PARAMETERS (Safe baseline values for allround HM chamfer mills)
// -----------------------------------------------------------------
// - RCTF_MAX : Maximum radial chip thinning multiplier (4.0x).
// - f_scale floor (0.30) : Prevents excessive feed drop when cutting close
//     to the chamfer mill tip.
// - toolData[mat].helical :
//     * vc       : Surface speed [m/min] at max engagement diameter D_engagement.
//     * fz_table : Nominal base feed per tooth [mm/z] by tool diameter D.
//     * consFactor / aggFactor : Center-feed multipliers for Conservative
//       and Aggressive presets.
// =================================================================

const K_1000 = 1000;
const PI = Math.PI;
const RCTF_MAX = 4.0;

// Canonical 9-material order (Soft -> Hard)
const toolData = {
    'nonferrous': {
        name: 'Aluminum / Copper (< 400 N/mm²)',
        helical: { vc: 350, fz_table: { 1: 0.012, 2: 0.024, 3: 0.036, 4: 0.048, 5: 0.060, 6: 0.076, 8: 0.100, 10: 0.122, 12: 0.140, 16: 0.186, 20: 0.232 }, consFactor: 0.85, aggFactor: 1.20 }
    },
    'cast_iron': {
        name: 'Cast Iron (180–250 HB / ~700 N/mm²)',
        helical: { vc: 120, fz_table: { 1: 0.005, 2: 0.010, 3: 0.016, 4: 0.022, 5: 0.028, 6: 0.036, 8: 0.050, 10: 0.062, 12: 0.072, 16: 0.095, 20: 0.118 }, consFactor: 0.90, aggFactor: 1.15 }
    },
    'soft_steel': {
        name: 'Steel: Soft (< 1080 N/mm²)',
        helical: { vc: 140, fz_table: { 1: 0.005, 2: 0.010, 3: 0.016, 4: 0.022, 5: 0.028, 6: 0.035, 8: 0.048, 10: 0.059, 12: 0.070, 16: 0.092, 20: 0.114 }, consFactor: 0.90, aggFactor: 1.15 }
    },
    'stainless_austenitic': {
        name: 'Stainless: Austenitic (< 850 N/mm²)',
        helical: { vc: 80,  fz_table: { 1: 0.004, 2: 0.009, 3: 0.014, 4: 0.019, 5: 0.024, 6: 0.031, 8: 0.042, 10: 0.052, 12: 0.062, 16: 0.082, 20: 0.101 }, consFactor: 0.90, aggFactor: 1.10 }
    },
    'powder_steel': {
        name: 'Powder Steel (~250 HB / ~850 N/mm²)',
        helical: { vc: 100, fz_table: { 1: 0.005, 2: 0.009, 3: 0.015, 4: 0.021, 5: 0.026, 6: 0.033, 8: 0.045, 10: 0.056, 12: 0.066, 16: 0.087, 20: 0.108 }, consFactor: 0.90, aggFactor: 1.10 }
    },
    'hard_steel': {
        name: 'Steel: Hard (> 1080 N/mm² / ~35 HRC)',
        helical: { vc: 105, fz_table: { 1: 0.005, 2: 0.009, 3: 0.014, 4: 0.020, 5: 0.025, 6: 0.032, 8: 0.044, 10: 0.054, 12: 0.064, 16: 0.085, 20: 0.105 }, consFactor: 0.90, aggFactor: 1.12 }
    },
    'toolox_44': {
        name: 'Toolox 44 (~45 HRC / ~1450 N/mm²)',
        helical: { vc: 90,  fz_table: { 1: 0.004, 2: 0.008, 3: 0.014, 4: 0.019, 5: 0.024, 6: 0.030, 8: 0.041, 10: 0.051, 12: 0.060, 16: 0.080, 20: 0.098 }, consFactor: 0.90, aggFactor: 1.10 }
    },
    'steel_50hrc': {
        name: 'Hardened Steel (~50 HRC)',
        helical: { vc: 70,  fz_table: { 1: 0.004, 2: 0.008, 3: 0.013, 4: 0.018, 5: 0.022, 6: 0.028, 8: 0.038, 10: 0.048, 12: 0.056, 16: 0.075, 20: 0.092 }, consFactor: 0.90, aggFactor: 1.05 }
    },
    'steel_60hrc': {
        name: 'Hardened Steel (~60 HRC)',
        helical: { vc: 45,  fz_table: { 1: 0.003, 2: 0.006, 3: 0.009, 4: 0.013, 5: 0.016, 6: 0.020, 8: 0.027, 10: 0.034, 12: 0.040, 16: 0.052, 20: 0.064 }, consFactor: 0.90, aggFactor: 1.05 }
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
            <strong>${label}${tt}</strong> <span class="value ${className}">${value}</span>
        </div>
    `;
};

const createDetailLine = (label, value, unit, tooltip = '') => {
    const tt = tooltip ? `<span class="tooltip" data-tooltip="${tooltip}" tabindex="0">?</span>` : '';
    return `
        <p><strong>${label}${tt}</strong> <span>${value}${unit ? ' <sub>' + unit + '</sub>' : ''}</span></p>
    `;
};

let userEdited = { vc: false, fz: false, z: false };

function getFzDefault(fz_table, D) {
    const keys = Object.keys(fz_table).map(Number).sort((a, b) => a - b);
    if (keys.length === 0) return 0.01;
    if (fz_table[D] !== undefined) return fz_table[D];
    if (D <= keys[0]) return fz_table[keys[0]];
    if (D >= keys[keys.length - 1]) return fz_table[keys[keys.length - 1]];
    for (let i = 0; i < keys.length - 1; i++) {
        if (D > keys[i] && D < keys[i + 1]) {
            return fz_table[keys[i]] + (D - keys[i]) * (fz_table[keys[i + 1]] - fz_table[keys[i]]) / (keys[i + 1] - keys[i]);
        }
    }
    return fz_table[keys[0]];
}

/** Two-way synchronization between Helical Ramp Angle and Z-Pitch per revolution. */
function syncRamping(source) {
    const R_path = parseValue('pathRadius');
    if (R_path <= 0) return;

    const C_path = 2 * PI * R_path;

    if (source === 'angle') {
        const angle = parseValue('rampAngle');
        if (angle > 0 && angle <= 45) {
            const pitch = C_path * Math.tan(angle * PI / 180);
            document.getElementById('zPitch').value = formatDecimal(pitch, 3);
        }
    } else if (source === 'pitch') {
        const pitch = parseValue('zPitch');
        if (pitch > 0) {
            const angle = Math.atan(pitch / C_path) * 180 / PI;
            document.getElementById('rampAngle').value = formatDecimal(angle, 2);
        }
    }
}

function updateStandardValues() {
    const mat = document.getElementById('material').value;
    const D = parseValue('diameter');
    const data = toolData[mat]?.helical;

    if (data && D > 0) {
        if (!userEdited.vc) document.getElementById('vc').value = data.vc;
        if (!userEdited.fz) document.getElementById('fzInitial').value = formatDecimal(getFzDefault(data.fz_table, D), 4);
    }
    syncRamping('pitch');
    calculate();
}

/** Returns material-recommended helical ramp angle range [deg]. */
function getRecommendedRampRange(material) {
    if (material === 'nonferrous') return { min: 2.0, max: 6.0 };
    if (material === 'steel_50hrc' || material === 'steel_60hrc') return { min: 1.0, max: 2.5 };
    return { min: 1.5, max: 3.5 };
}

/** Updates read-only dynamic helper texts under Path Radius, Z-Pitch, and Ramp Angle. */
function updateHelicalHints(material, D_tool, D_hole, D_pre, R_path) {
    const pathHintEl = document.getElementById('pathRadiusHint');
    const pitchHintEl = document.getElementById('zPitchHint');
    const angleHintEl = document.getElementById('rampAngleHint');

    if (pathHintEl) {
        if (D_tool <= 0 || D_hole <= 0 || D_pre < 0 || D_pre >= D_hole) {
            pathHintEl.textContent = 'Enter valid tool Ø, final chamfer Ø, and pre-drilled hole Ø.';
        } else {
            const R_min = Math.max(0.1, (D_hole - D_tool) / 2);
            const R_max = D_pre / 2;
            const chamferWidth = (D_hole - D_pre) / 2;
            if (R_min > R_max + 1e-9) {
                const minTool = D_hole - D_pre;
                pathHintEl.textContent = `No valid R_path: Ø${formatDecimal(D_tool, 1)} tool cannot bridge Ø${formatDecimal(D_pre, 1)} → Ø${formatDecimal(D_hole, 1)} mm (need tool Ø ≥ ${formatDecimal(minTool, 1)} mm).`;
            } else {
                const mid = (R_min + R_max) / 2;
                pathHintEl.textContent = `Valid R_path range: ${formatDecimal(R_min, 2)} – ${formatDecimal(R_max, 2)} mm (midpoint: ${formatDecimal(mid, 2)} mm · chamfer width: ${formatDecimal(chamferWidth, 2)} mm/side).`;
            }
        }
    }

    const r = getRecommendedRampRange(material);
    if (pitchHintEl) {
        if (R_path > 0) {
            const C_path = 2 * PI * R_path;
            const minPitch = C_path * Math.tan(r.min * PI / 180);
            const maxPitch = C_path * Math.tan(r.max * PI / 180);
            pitchHintEl.textContent = `Recommended Z-pitch at R_path = ${formatDecimal(R_path, 2)} mm: ${formatDecimal(minPitch, 2)} – ${formatDecimal(maxPitch, 2)} mm/rev (${formatDecimal(r.min, 1)}°–${formatDecimal(r.max, 1)}°).`;
        } else {
            pitchHintEl.textContent = 'Enter a positive path radius R_path to see recommended Z-pitch.';
        }
    }

    if (angleHintEl) {
        angleHintEl.textContent = `Recommended ramp angle: ${formatDecimal(r.min, 1)}° – ${formatDecimal(r.max, 1)}° (synced two-way with Z-Pitch).`;
    }
}

// =================================================================
// MAIN CALCULATION - v6 (Engagement-based RPM + Ramp Compensation)
// =================================================================
function calculate() {
    const D_tool = parseValue('diameter');
    const z = Math.round(parseValue('z', 0));
    const D_hole = parseValue('holeDiameter');
    const R_path = parseValue('pathRadius');
    const D_pre = parseValue('preDrillDiameter');
    const angle = parseValue('chamferAngle', 45);
    const Vc = parseValue('vc');
    const fz_base = parseValue('fzInitial');
    const maxRpm = parseValue('maxRpm');
    const pitch = parseValue('zPitch');
    const rampAngle = parseValue('rampAngle');

    const resultsBox = document.getElementById('results');
    updateHelicalHints(document.getElementById('material').value, D_tool, D_hole, D_pre, R_path);

    if (D_tool <= 0 || Vc <= 0 || z < 1 || z > 12 || fz_base <= 0 || D_hole <= 0 || R_path <= 0) {
        resultsBox.classList.remove('ready');
        resultsBox.innerHTML = '<p style="color:var(--text-light);text-align:center;padding:20px 0;">Please enter valid positive numbers (flutes z: 1–12).</p>';
        return;
    }

    if (pitch <= 0 || rampAngle <= 0 || rampAngle > 45) {
        resultsBox.classList.remove('ready');
        resultsBox.innerHTML = '<p class="warning-text" style="text-align:center;">Please enter a valid positive Z-pitch and ramp angle (0.1°–45°).</p>';
        return;
    }

    if (D_pre < 0) {
        resultsBox.classList.remove('ready');
        resultsBox.innerHTML = '<p class="warning-text" style="text-align:center;">Error: Pre-drilled hole diameter cannot be negative.</p>';
        return;
    }

    if (D_pre >= D_hole) {
        resultsBox.classList.remove('ready');
        resultsBox.innerHTML = '<p class="warning-text" style="text-align:center;">Error: Pre-drilled hole diameter must be smaller than the final chamfer outer diameter.</p>';
        return;
    }

    const R_h = D_hole / 2;
    const R_p = D_pre / 2;
    const R_c = R_path;

    // Geometric Guard 1: Verify chamfer tip clears the pre-drilled edge
    if (R_c > R_p) {
        resultsBox.classList.remove('ready');
        resultsBox.innerHTML = `<p class="warning-text" style="text-align:center; font-size:1.05rem;">
            <strong>Crash Warning!</strong><br>
            Path radius (R<sub>path</sub>) is too large.<br>
            The chamfer mill tip cannot reach inside the pre-drilled hole edge and will leave an uncut step.<br>
            <em>Max allowed path radius = ${formatDecimal(R_p, 2)} mm.</em>
        </p>`;
        return;
    }

    // Geometric Guard 2: Verify tool outer diameter reaches the chamfer outer edge
    const r_top = R_h - R_c;
    if (r_top * 2 > D_tool) {
        resultsBox.classList.remove('ready');
        resultsBox.innerHTML = `<p class="warning-text" style="text-align:center; font-size:1.05rem;">
            <strong>Crash Warning!</strong><br>
            Tool diameter is too small.<br>
            To reach Ø${D_hole} mm with a path radius of ${R_c} mm, the tool must be at least Ø${formatDecimal(r_top * 2, 1)} mm.<br>
            <em>Increase tool diameter or increase path radius.</em>
        </p>`;
        return;
    }

    resultsBox.classList.add('ready');

    // 1. Engagement radii, average engagement diameter, and theoretical Z-depth
    const r_bottom = r_top - (R_h - R_p);
    const D_eff = r_top + r_bottom;
    const Z_cs = r_top / Math.tan(angle * PI / 180);

    // Effective size scaling with 0.30 floor so heavy tools cutting near the tip don't rub
    const f_scale = Math.max(0.30, D_eff / Math.min(D_tool, 20));

    // 2. Radial & axial chip thinning
    const ae = R_h - R_p;
    let rctf = 1.0;
    if (ae < D_eff / 2) {
        rctf = Math.min(D_eff / (2 * Math.sqrt(ae * (D_eff - ae))), RCTF_MAX);
    }
    // Axial thinning for angled cone edge relative to radial feed: ACTF = 1 / cos(half_angle)
    const actf = 1 / Math.cos(angle * PI / 180);

    // 3. Helical ramp compensation (path stretch + axial thrust load)
    const rampRad = rampAngle * PI / 180;
    const pathLengthComp = 1 / Math.cos(rampRad);
    const axialLoadExtra = 1 + (Math.sin(rampRad) * 0.35);
    const rampReduction = pathLengthComp * axialLoadExtra;

    const fz_eff = (fz_base * f_scale * rctf * actf) / rampReduction;

    // 4. Spindle speed from max engagement diameter (outer edge of chamfer)
    const D_engagement = r_top * 2;
    let n = (Vc * K_1000) / (PI * D_engagement);
    let n_capped = false;
    if (maxRpm > 0 && n > maxRpm) {
        n = maxRpm;
        n_capped = true;
    }
    const N_Result = Math.round(n);
    const actualVc_at_cut = (N_Result * PI * D_engagement) / K_1000;

    // 5. Circular tool-center feed compensation
    const Vf_contour = Math.round(N_Result * fz_eff * z);
    const compFactor = (R_c * 2) / D_hole;
    const Vf_center = Math.round(Vf_contour * compFactor);

    const matData = toolData[document.getElementById('material').value]?.helical;
    let Vf_center_conservative = Math.round(Vf_center * (matData?.consFactor ?? 0.90));
    let Vf_center_aggressive = Math.round(Vf_center * (matData?.aggFactor ?? 1.15));

    if (Vf_center_aggressive > Vf_contour) Vf_center_aggressive = Math.round(Vf_contour);
    if (Vf_center_conservative > Vf_center_aggressive) Vf_center_conservative = Vf_center_aggressive;

    // Actual vertical Z-axis drop rate during 3D helical interpolation (Vf_center * sin(rampAngle))
    const Vf_z_conservative = Vf_center_conservative * Math.sin(rampRad);
    const Vf_z_aggressive   = Vf_center_aggressive * Math.sin(rampRad);
    const Vf_z_display = (Vf_z_conservative.toFixed(1) === Vf_z_aggressive.toFixed(1))
        ? formatDecimal(Vf_z_conservative, 1)
        : `${formatDecimal(Vf_z_conservative, 1)} – ${formatDecimal(Vf_z_aggressive, 1)}`;

    // 6. Anti-rubbing guard on actual perpendicular chip thickness at the edge
    const hm_cut = fz_eff / (rctf * actf);
    const rubbingWarning = hm_cut < 0.008
        ? `<p class="rubbing-warning">⚠️ Rubbing risk: Very thin chip at the cutting edge (${formatDecimal(hm_cut, 4)} mm) — risk of rubbing and work-hardening. Adjust Path Radius or increase base f<sub>z</sub>.</p>`
        : '';

    // 7. Render results HTML
    let resultHTML = '<h2>Results</h2>';
    resultHTML += createResultLine(
        'Required Z-Depth (Theoretical Tip) [mm]:',
        formatDecimal(Z_cs, 3),
        'ramp-value',
        'Vertical Z-depth from surface for a razor-sharp pointed tip to form the chamfer.'
    );
    resultHTML += createResultLine(
        'Spindle Speed N [rpm]:',
        `${N_Result.toLocaleString('en')}${n_capped ? ' *' : ''}`,
        n_capped ? 'capped' : '',
        'Calculated spindle speed based on outer engagement diameter. Red text = limited by Max RPM.'
    );
    resultHTML += createResultLine(
        'Programmed Feed – Conservative [mm/min]:',
        Vf_center_conservative.toLocaleString('en'),
        'ramp-value',
        'Safe center-line X/Y programmed feed rate for rigid finishing and long tool life.'
    );
    resultHTML += createResultLine(
        'Programmed Feed – Aggressive [mm/min]:',
        Vf_center_aggressive.toLocaleString('en'),
        'ramp-value',
        'Higher center-line X/Y programmed feed rate for faster cycle time on rigid setups.'
    );
    resultHTML += createResultLine(
        'Z-Axis Drop Rate (Vf_z) [mm/min]:',
        Vf_z_display,
        '',
        'Actual vertical Z-axis plunge rate during helical interpolation (Vf_center × sin(α)).'
    );

    resultHTML += '<div class="details-box">';
    resultHTML += createDetailLine('Engagement Ø (max at surface):', formatDecimal(D_engagement, 2), 'mm', 'Maximum cutting diameter on the chamfer cone at the hole outer diameter.');
    resultHTML += createDetailLine('Auto D<sub>eff</sub> (Avg Engagement):', formatDecimal(D_eff, 2), 'mm', 'Average active cutting diameter across the chamfer face.');
    resultHTML += createDetailLine('Effective Size Factor (D<sub>eff</sub> / D):', `× ${formatDecimal(f_scale, 2)}`, '', 'Feed reduction factor when cutting close to the tool tip (floored at 0.30).');
    resultHTML += createDetailLine('Base fz:', formatDecimal(fz_base, 4), 'mm/z', 'Baseline feed per tooth for nominal tool diameter.');
    resultHTML += createDetailLine('Radial Thinning (RCTF):', `× ${formatDecimal(rctf, 2)}`, '', 'Radial chip thinning boost when cut width ae is under half of D_eff.');
    resultHTML += createDetailLine(`Axial Thinning (${angle}°):`, `× ${formatDecimal(actf, 2)}`, '', 'Axial chip thinning compensation (1 / cos(angle)) for angled cutting edges.');
    resultHTML += createDetailLine('Ramp Comp (path + axial):', `÷ ${formatDecimal(rampReduction, 2)}`, '', 'Feed reduction dividing out helical path lengthening and axial thrust.');
    resultHTML += createDetailLine('Programmed fz:', formatDecimal(fz_eff, 3), 'mm/z', 'Compensated perimeter feed per tooth before circular center reduction.');
    resultHTML += createDetailLine('Circular Comp Factor:', `× ${formatDecimal(compFactor, 3)}`, '', 'Ratio reducing outer edge feed to tool-center CAM feed (2 × R_path / Hole Ø).');
    resultHTML += createDetailLine('Actual Max Vc (at cut):', formatDecimal(actualVc_at_cut, 0), 'm/min', 'Actual cutting speed at outer engagement diameter after Max RPM cap.');
    resultHTML += '</div>';

    if (n_capped) resultHTML += '<p class="warning-text">* Spindle speed limited by machine max RPM</p>';
    if (rubbingWarning) resultHTML += rubbingWarning;

    resultsBox.innerHTML = resultHTML;
}

// =================================================================
// EVENT LISTENERS
// =================================================================
function setupEventListeners() {
    ['vc', 'fzInitial', 'maxRpm', 'z', 'chamferAngle', 'holeDiameter', 'pathRadius', 'preDrillDiameter'].forEach(id => {
        const el = document.getElementById(id);
        if (el) {
            el.addEventListener('input', () => {
                if (id === 'vc') userEdited.vc = true;
                if (id === 'fzInitial') userEdited.fz = true;
                if (id === 'z') userEdited.z = true;

                // Keep Z-pitch locked and recalculate ramp angle if pathRadius changes
                if (id === 'pathRadius') {
                    syncRamping('pitch');
                }

                calculate();
            });
        }
    });

    document.getElementById('diameter').addEventListener('input', () => {
        updateStandardValues();
    });

    document.getElementById('rampAngle').addEventListener('input', () => {
        syncRamping('angle');
        calculate();
    });

    document.getElementById('zPitch').addEventListener('input', () => {
        syncRamping('pitch');
        calculate();
    });

    document.getElementById('material').addEventListener('change', () => {
        userEdited.vc = false;
        userEdited.fz = false;
        updateStandardValues();
    });
}
