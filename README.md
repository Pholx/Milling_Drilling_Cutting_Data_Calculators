# Cutting Data PRO

A web-based cutting data calculator for metal machining. The app works as a PWA (Progressive Web App), can be installed on mobile, tablet and desktop – and works fully offline after the first visit.

## Calculators

| Calculator | Description |
|------------|-------------|
| **Face Milling** | Face milling with kappa angle or round inserts. Chip thinning-based fz calculation. |
| **Drilling** | Drilling with HM/HSS, diameter-dependent feed (Fd), L/D correction, coolant method and pecking recommendation. |
| **Reaming** | Reaming with HM/HSS, through-tool coolant, auto-recommended tooth count and pre-drill allowance (1-40 mm). |
| **Dynamic Milling** | Dynamic/trochoidal milling with ramping, roughing/standard tools and flute-adjusted radial engagement. |
| **High-Feed / Bull Nose** | Corner-radius (torus) HM end mills for shallow `ap` and wide stepovers with `D_eff` RPM, axial/radial chip thinning, shallow-`ap` `Vc` bonus, high-`ae` damping, and flat-floor limit (`D − 2R`). |
| **Ball Nose 3D** | Full-radius ball-nose HM end mills with simultaneous 3-zone slope output (`Flat 0°`, `3D Contour 15°–45°`, `Steep Wall 60°–90°`), `D_eff`-scaled `fz`, `0.55×` tip protection, finishing feeds, and cusp height. |
| **Chamfer** | Chamfer milling based on effective diameter (D_eff), multi-pass radial stepover, optional tool reach check, chip thinning, and finish/std/prod feeds. |
| **Helical Chamfer** | Helical interpolation chamfering. Auto-detects tool engagement based on path radius to find the optimal "Sweet Spot" feed rate. |
| **T-Slot Milling** | T-slot milling with full slotting or side milling, HM/HSS/indexable tools and L/D correction. |
| **Slitting Cutter** | Slitting with HSS saw blades, solid carbide saws or indexable insert cutters. RCTF chip thinning and L/D correction. |

## Usage

Open the app: **https://pholx.github.io/Milling_Drilling_Cutting_Data_Calculators/**

### Install as app

- **Android (Chrome):** Menu (⋮) → Add to Home screen
- **iPhone/iPad (Safari):** Share icon → Add to Home Screen
- **Desktop (Chrome/Edge):** Click the install icon in the address bar

After the first visit, the app works fully offline.

## How each calculator works

This section explains what each calculator takes into account, how the equations work, and why the result is what it is.

### Common principles

All calculators share the same core equations:

    N  = (Vc × 1000) / (π × D)      Spindle speed [rpm]
    Vf = N × fz × z                  Feed rate [mm/min]

Where:
- **Vc** = cutting speed [m/min] – determined by material and tool type
- **D** = tool diameter [mm]
- **fz** = feed per tooth [mm/z] – determined by tool, diameter, and material
- **z** = number of teeth / flutes

All calculators use **conservative values** calibrated against the lower half of recommended ranges from leading manufacturers (Sandvik Coromant, Kennametal, Iscar, Tungaloy, Seco, Erasteel, Hoffmann Group, ZPS, APT, Cutwel, etc.), while maintaining sufficient chip load to cut cleanly without rubbing or work-hardening.

**Anti-rubbing guard:** All calculators warn when the resulting chip thickness or feed per tooth drops below typical edge-radius limits where rubbing and premature wear can occur.

**Theoretical Max Feed (Edge Limit):** All 10 calculators display an independent upper feed ceiling at the bottom of the details box (`orange`, switching to `red` with a warning if manual `fz`/`hm` overrides exceed it). Calibrated against manufacturer upper catalog limits (Sandvik Coromant, Walter, Gühring, Fraisa, Harvey Tool, Moldino, Dormer) from the unedited material tables, it never shifts when user inputs are edited and never alters any programmed cutting-data output.

**Safety margins** are applied in two steps where applicable:
1. A **table lookup factor** (0.90–0.95) applied when reading the raw fz table
2. A **runtime safety factor** (0.85–0.90) applied to the final fz

For HM tools in T-slot and slitting cutters the combined reduction is ~23%, for HSS ~15%. This keeps every value in the safe lower half of the recommended range.

---

### Face Milling

**Takes into account:** Material group, cutter diameter, number of inserts, insert geometry (fixed lead angle κ or round inserts), radial engagement ae, desired chip thickness hm, machine max RPM.

**Core idea:** The user specifies the desired chip thickness (hm), and the calculator works out the feed per tooth needed to achieve it while ensuring maximum chip thickness (`hex`) never exceeds `hm`.

**Equations:**

    u  = ae / 100
    radialFactor = 1.0                       (when ae ≥ 50%)
    radialFactor = 2 × √(u × (1 − u))        (when ae < 50%)
    sin(κ_eff)   = sin(κ)                    (kappa inserts)
    sin(κ_eff)   = √(ap/R × (2 − ap/R))      (round inserts, ap ≤ R; else 1)
    K            = sin(κ_eff) × radialFactor Chip thinning factor
    fz           = hm / K                    Feed per tooth
    Vf           = round(fz × Z × n)         Feed rate

**Why:** When radial engagement ae is below 50% of cutter diameter (or lead angle κ < 90°), the maximum chip thickness becomes thinner than the feed per tooth. The chip thinning factor K compensates for this so the insert maintains the desired chip thickness without overloading the edge.

**Result:** Low ae → thin chip → higher fz allowed. High ae (≥ 50%) → full theoretical chip thickness → radial factor locked at 1.0.

---

### Drilling

**Takes into account:** Tool material (HM/HSS), workpiece material, drill length (L/D), coolant method, drill diameter, machine max RPM.

**Core idea:** Drilling uses a **feed per revolution (Fn)**, not feed per tooth. The feed is adjusted by a diameter factor Fd (larger drills take more feed) and a material factor Fm (machinability).

**Equations:**

    Fd_base  = interpolated from table based on diameter (HM includes Curve Adjustment up to -30% from D18+)
    Fd       = Fd_base × coolantFd         (HM only)
    Fn       = Fm × Fd                     Feed per revolution [mm/rev]
    Vc_eff   = Vc_safe × lengthFactor × coolantVc
    n        = (Vc_eff × 1000) / (π × D)
    Vf       = Fn × n                      Feed rate [mm/min]

**Why:**
- **Fd (diameter factor)** captures that larger drills need more feed per revolution. Values are interpolated from a table calibrated for allround carbide and HSS drills.
- **Curve adjustment** (HM only) smoothly reduces Fd for larger carbide drills (max 30% reduction from D18 upward) to protect spindle torque and carbide corners.
- **Length factor** reduces Vc for longer drills (5xD → 100%, 8xD → 85%, 12xD → 70%, 15xD → 60%) to prevent deflection and vibration.
- **Coolant factor** (HM only) reduces Vc and Fd at deeper L/D ratios and when drilling without through-coolant channels (balanced to max -36% combined Fd reduction at 15xD so the drill keeps cutting cleanly during pecking).
- **Fm (material factor)** accounts for machinability differences between materials.

**Pecking recommendation:** For HSS, for HM without through-coolant, and for deep through-coolant holes (12xD–15xD on standard flood pressure), the calculator recommends a peck depth range based on material and L/D. For through-coolant HM at 5xD–8xD, pecking is unnecessary ("Through").

**Result:** A safe combination of spindle speed and feed rate, with the correct Fd factor for the diameter and the correct Vc reduction for the drill length and cooling method.

---

### Reaming

**Takes into account:** Tool material (HM/HSS), workpiece material, internal coolant (yes/no), reamer diameter, number of teeth, machine max RPM.

**Core idea:** Reaming is a finishing operation. Cutting speeds are significantly lower than for drilling (about 50% for HSS, higher for carbide). The calculator also recommends the pre-drill hole size and the reaming allowance.

**Equations:**

    Vc_eff   = Vc_base × coolantVcFactor × vcSafety
    n        = (Vc_eff × 1000) / (π × D)
    fz_eff   = fz_base × fzSafety × coolantFzFactor × Fm
    fn       = fz_eff × z                  Feed per revolution [mm/rev]
    Vf       = n × fn

**Why:**
- **Vc values** are calibrated against Clarkson-Osborn, Sandvik, Tungaloy, Hoffmann and Cutwel for allround reamers.
- **Coolant bonus** (internal coolant): ×1.10 on Vc, ×1.05 on fz. Internal coolant improves chip evacuation and allows slightly higher values.
- **Safety factors** (HM: 0.85, HSS: 0.90) keep values conservative.
- **fz per tooth** is interpolated from a diameter-based table, scaled by material machinability (Fm) and multiplied by the number of teeth.

**Pre-drill allowance:** Based on Sandvik Coromant guidelines, the calculator recommends a pre-drill hole range (min–max) so the reamer removes the correct amount of material (reduced by ×0.6 for tough materials). Too little allowance causes rubbing and wear; too much causes chatter.

**Aluminum warning:** When aluminum is selected, an extra note is shown recommending high cutting speed, generous feed and kerosene or high-pressure coolant to prevent built-up edge (BUE) in the first millimeters of the hole.

**Result:** Spindle speed, feed rate, pre-drill hole range and reaming allowance – all in one view.

---

### Dynamic Milling (Trochoidal)

**Takes into account:** Material, cutter diameter, tool type (standard/roughing), number of flutes, radial engagement ae, ramping angle, machine max RPM.

**Core idea:** Dynamic milling uses low radial engagement (often 4–15% of D) with high feed rates. Chip thinning compensation with HSM thermal boost is essential. The calculator also provides separate feeds for roughing, finishing and helical ramping.

**Equations:**

    RCTF         = D / (2 × √(ae × (D − ae)))   (applies when ae < 50% of D)
    ChipThinning = min(RCTF × 1.55, 3.5)        (includes HSM thermal boost)
    fz_adj       = fz_base × toolFactor × fluteFactor
    fz_korr      = fz_adj × ChipThinning
    hm           = fz_korr × (2 × √(ae × (D − ae)) / D)
    Vf_normal    = n × fz_korr × z
    Vf_ramp      = Vf_normal / rampFactor

**Why:**
- **Chip thinning + HSM boost**: low ae → thin chip and cool cutting arc → higher fz needed to cut cleanly and avoid rubbing (capped at 3.5×).
- **Tool type factor**: roughing (corncob) end mills can take 38% higher chip load and run 15% faster because the serrated edges break the chip.
- **Flute factor**: fewer flutes → higher fz per tooth (each tooth has more room). More flutes → lower fz.
- **Flute-corrected ae**: the calculator adjusts the recommended radial engagement based on flute count. More flutes require lower engagement to keep heat and cutting forces in check.
- **Ramp feed factor**: ramping at a steeper angle requires a lower feed to keep the tool load reasonable.

**Result:** Four feed rates (roughing, finishing, ramp, plus spindle speed) so the user can plan a complete trochoidal operation.

---

### High-Feed / Bull Nose

**Takes into account:** Material, nominal diameter D, corner radius R (`0 < R < D/2`), flute count z, axial depth ap, radial engagement ae, cutting speed, base fz, machine max RPM.

**Core idea:** Shallow cuts on corner-radius (torus) end mills (`ap < R`) shrink the active cutting diameter (`D_eff`), thin the chip both axially (`ap/R`) and radially (`ae/D_eff`), and allow a material-scaled shallow-`ap` `Vc` bonus (`+8%` to `+25%` when `ap < 0.5×R` and `ae ≤ 65%`). Above `70%` `ae`, both `Vc` and `fz` smoothly taper down to `0.85×` at `100%` full slot. Flat-floor width (`D − 2R`) defines the zero-cusp stepover limit, with theoretical cusp height calculated whenever `ae > D − 2R`.

**Equations:**

    D_eff  = (D − 2R) + 2√(ap × (2R − ap))          (ap < R; else D)
    ACTF   = 1 / √(ap/R × (2 − ap/R))               (axial chip thinning)
    RCTF   = 1 / (2√(r × (1 − r)))                  (when r = ae/D_eff < 0.5)
    CTF    = min(ACTF × RCTF, 3.5)
    Vc_eff = Vc × shallowVcBonus × highAeFactor
    N      = (Vc_eff × 1000) / (π × D_eff)
    Vf     = N × (fz_base × highAeFactor × CTF) × z (Finishing = 80%)
    cusp   = R − √(R² − (max(0, ae − (D − 2R)) / 2)²)

---

### Ball Nose 3D

**Takes into account:** Material, ball-nose diameter D (`R = D/2`), flute count z, axial depth ap, radial stepover ae, cutting speed, base fz, machine max RPM.

**Core idea:** Instead of a single RPM/feed or a manual slope dropdown, the calculator outputs **3 surface slope zones simultaneously** — each with `N`, `Programmed Vf`, and `Finishing Vf (80%)`:
1. **Flat Floor (0° — Tip):** `0.55×` dead-center feed protection, shallow-`ap` `Vc` bonus disabled.
2. **3D Contour (15°–45°, calculated at 30°):** Sweet-spot zone for angled 3D surfaces and tilted finishing.
3. **Steep / Vertical Wall (60°–90°, full Ø):** Safe full-diameter RPM to prevent burning the outer edges.

**Equations:**

    D_eff  = D × sin(min(90°, β + arccos(1 − ap/R))) (β = 0°, 30°; full D at 90°)
    ACTF   = 1 / sin(θ_max)                          (axial chip thinning)
    RCTF   = 1 / (2√(r × (1 − r)))                   (when r = ae/D_eff < 0.5)
    CTF    = min(ACTF × RCTF, 3.5)
    fz_adj = fz_base × ballDeffScale × centerCutFactor × highAeFactor
    Vc_eff = Vc × shallowVcBonus × highAeFactor      (bonus disabled at β = 0°)
    N      = (Vc_eff × 1000) / (π × D_eff)
    Vf     = N × (fz_adj × CTF) × z                  (Finishing = 80%)
    cusp   = R − √(R² − (ae / 2)²)

---

### Chamfer

**Takes into account:** Material, tool included angle (θ), desired chamfer width, extra Z depth, optional number of radial passes, optional nominal tool diameter (reach check), cutting speed, base fz, number of flutes, machine max RPM.

**Core idea:** The calculator uses the **effective diameter at engagement (D_eff)** – the largest diameter of the tool actually in contact with the material – instead of the tool's nominal tip diameter (which is assumed to be pointed, D_tip = 0). Multi-pass radial stepover (`ae = chamfer_size / passes`) at final Z-depth lowers radial load and increases geometric chip thinning on roughing **Prod** passes (capped at `2.50×`).

**Equations:**

    Z_req        = chamfer_size / tan(θ/2)      Z-depth for the chamfer width
    Z_total      = Z_req + extra_Z              Total Z-depth
    D_eff        = 2 × Z_total × tan(θ/2)       Effective diameter at surface
    ae           = chamfer_size / passes        Radial stepover per pass
    sin(κ_rad)   = 2 × √(r × (1 − r))           (r = ae / D_eff < 0.5; else 1.0)
    radialFactor = 1 / sin(κ_rad)
    axialFactor  = 1 / cos(θ/2)
    ChipThinning = min(radialFactor × axialFactor × sizeFactor, 2.50)
    Vf_finish    = n × fz_bas × 0.75 × z
    Vf_std       = n × fz_bas × z
    Vf_prod      = n × fz_bas × ChipThinning × z
    hm_prod      = fz_prod × sin(κ_rad) × cos(θ/2)

**Why:**
- **D_eff matters** because a 90° pointed tool engaged 1 mm into the material has an effective diameter of 2 mm at the surface, not 10 mm or 20 mm like a catalog diameter. Chip thinning and spindle speed must be based on the real cutting diameter.
- **Extra Z depth** increases D_eff → higher base fz and smoother cutting on a sturdier part of the cone.
- **Three feed rates** are provided: a conservative "finish" feed (75% of base), a standard feed for internal work, and a productive "prod" feed with exact geometric radial/axial chip thinning (capped at 2.50×) for open contours and multi-pass roughing.

**Result:** A targeted cutting speed and three feed rates for different finish requirements, all based on the actual engagement geometry rather than the tool's nominal size.

---

### Helical Chamfer

**Takes into account:** Tool diameter, pre-drill hole diameter, final chamfer diameter, tool path radius, Z-pitch, ramp angle. 

**Core idea:** In helical chamfering, each 360° revolution removes a radial slice determined by Z-pitch and cone angle. The calculator solves the exact **2-circle Law-of-Cosines internal contact arc (ψ)** to compute true tool-center chip thickness (`hm`), engagement-based RPM, radial/axial chip thinning, wrap-angle damping, and volumetric ramp load.

**Equations:**

    Z_req          = r_top / tan(θ/2)                   Z-depth required to reach final diameter
    D_engagement   = r_top × 2                          Max tool diameter cutting the surface
    N              = (Vc × 1000) / (π × D_engagement)   Engagement-based RPM
    ae_turn        = min(R_h − R_p, pitch × tan(θ/2))   Radial slice per 360° turn
    cos(ψ)         = (R_prev² − R_path² − r_top²) / (2 × R_path × r_top)
    RCTF           = min(1 / sin(min(90°, ψ)), 2.5)     Radial Chip Thinning Factor
    ACTF           = 1 / cos(θ/2)                       Axial Chip Thinning Factor
    wrapFactor     = 1 − ((ψ − 90°) / 90°) × 0.25       (when ψ > 90°; else 1.0)
    Ramp_reduction = (1 / cos(rampRad)) × (1 + sin(rampRad) × 0.35)
    fz_center      = (fz_base × f_scale × RCTF × ACTF × wrapFactor) / Ramp_reduction
    hm_actual      = fz_center × sin(min(90°, ψ)) × cos(θ/2)
    Vf_z           = Vf_center × sin(rampRad)           Vertical Z-axis helical drop rate

**Why:**
- **Engagement-based RPM:** Instead of calculating RPM from the nominal tool diameter, the RPM is based exactly on the outermost point of the tool currently cutting the material, ensuring proper cutting speeds.
- **Exact Tool-Center Chip Thickness:** Successive teeth translate the tool center by `fz_center`, so true perpendicular chip thickness depends on the exact 2-circle contact arc `ψ` and cone half-angle without double-penalizing feed via a separate circular scaling factor.
- **Tip Size Scaling & Wrap-Angle Damping:** Cutting closer to the tool tip reduces `fz_base` via `f_scale` (floored at `0.35`), while tight path radii with `ψ > 90°` smoothly damp feed down to `0.75×` at `180°`.
- **Volumetric Ramp compensation:** Steeper helical angles mean a larger physical plunge path per revolution. The 3D chip volume increases, which automatically triggers a feed rate reduction to protect the tool.
- **Crash Detection:** If the path radius forces the tool outside its nominal diameter, or causes the tip to miss the pre-drilled hole (leaving an uncut step), the calculator automatically throws a geometric crash error.
- **Input Validation:** Enforces flute count (`z` 1–12), non-negative pre-drilled hole diameter, positive Z-pitch, and ramp angles within `0.1°–45°`.

**Result:** Required Z-depth, Engagement-based RPM, and a mathematically sound tool-center Feed Rate (`Vf Center`, Conservative & Aggressive) verified against true perpendicular chip thickness (`hm`) at the cutting edge.

---

### T-Slot Milling

**Takes into account:** Mode (full slotting or side milling), tool type (HSS, solid carbide, indexable insert), cutter diameter, material, radial engagement (side milling only), tool overhang, cutting speed, base fz, number of flutes, machine max RPM.

**Core idea:** Two completely different cutting situations share the same tool:
- **Full Slotting (ae = 100%)**: the tool is buried in the material, chip evacuation is critical, fz is reduced by 20%, and no chip thinning applies.
- **Side Milling (ae 5–30%)**: the tool cuts on the side, chip thinning applies, and higher feed per tooth is allowed.

**Equations:**

    Side milling:
      factor(ae) = min(√(0.15 × 0.85) / √(r × (1 − r)), 2.0)   RCTF normalized to ae=15%
      fz_eff     = fz_base × fzCorrection × safety × ChipThinning

    Full slotting:
      fz_eff     = fz_base × fzCorrection × safety × 0.80

**Why:**
- **Tool type factor**: HSS, solid carbide and indexable insert cutters have different fz tables because they use different feed strategies (indexable with few inserts → higher fz per tooth above insert edge hones).
- **L/D correction**: overhang >2.5×D reduces Vc and fz. Full slotting uses a milder correction than side milling because the tool is already at full engagement.
- **Full slot factor (0.80)**: 20% reduction to manage chip evacuation and heat in the closed slot.
- **Chip thinning (side milling)**: same principle as face milling. Low ae gives a thinner chip, so fz must be increased.
- **Input validation**: enforces flute count (`z` 1–24), non-negative overhang `L`, and `1–100%` radial engagement in side milling while preserving active `ae` across diameter/material updates.

**Result:** Two different cutting strategies depending on whether the user is cutting a slot or taking a side cut. The tool badge (HM/HSS) updates automatically.

---

### Slitting Cutter

**Takes into account:** Tool type (HSS saw, solid carbide saw, indexable insert cutter), cutter diameter, material, radial engagement ae, tool overhang, cutting speed, base fz, number of teeth, machine max RPM.

**Core idea:** Slitting cutters run at low radial engagement (5–30% of D), which makes chip thinning important. Three tool types share the same equation but use different Vc and fz tables because they have very different tooth counts and tooth geometries.

**Equations:**

    sin(κ_eff)   = 2 × √(r × (1 − r))                 (when r = ae/100 < 0.50)
    ChipThinning = min(1 / sin(κ_eff), 2.5)           RCTF vs 100% slotting baseline
    fz_eff       = fz_base × fzCorrection × safety × ChipThinning
    hm           = fz_eff × sin(κ_eff)                Effective chip thickness
    Vf           = N × fz_eff × z

**Why:**
- **HSS saw blades** have many teeth (32–80+), low fz per tooth, and run at lower cutting speeds.
- **Solid carbide saws** have many teeth (32–80+) and run at higher cutting speeds – sharper, harder, and more brittle.
- **Indexable insert cutters** have few inserts (6–12) and much higher fz per tooth because each tooth does more work.
- **RCTF chip thinning**: radial chip thinning vs a 100% full-slot baseline. The effect is strongest at low ae – going from 15% to 10% engagement gives a larger feed increase than going from 25% to 20%.
- **L/D correction**: long overhang (thin blade + long reach) is especially critical for slitting – the blade deflects easily, so Vc and fz drop sharply above L/D = 2.5.
- **Input validation**: enforces tooth count (`z` 1–200), non-negative overhang `L`, and warns if manual radial engagement exceeds 50% of cutter diameter (arbor/flange clearance limit, with chip thinning disabled).

**Result:** Tool-specific Vc and fz that respect the physical realities of each slitting tool type, with chip thinning, L/D correction and safety margins applied.

---

## Technical structure

    .
    |-- index.html                     Start page with calculator list
    |-- manifest.json                  PWA configuration
    |-- service-worker.js              Offline caching (cache-first)
    |-- icon-192.png                   App icon (192×192 px)
    |-- icon-512.png                   App icon (512×512 px)
    |-- README.md                      This file
    |-- kalkylatorer/
        |-- style.css                  Shared styling (light/dark theme)
        |-- theme.js                   Theme switching, modal Escape + SW registration
        |-- *_Data_Calculator-Pro.html Calculator HTML + UI logic
        |-- *_tool_data.js             Data and calculation logic

### Architecture

- **theme.js** handles light/dark theme (`localStorage` `'theme'`), shared machine Max RPM (`localStorage` `'maxRpm'`, default `12000`), centralized `?` tooltip positioning, `#theoryModal` open/close/Escape accessibility, footer `APP_VERSION` rendering, and smart Service Worker updates (auto-reloads when idle or shows a discreet reload button if inputs were edited). The theme is applied to the `html` element before first render to avoid FOUC (flash of unstyled content).
- **service-worker.js** uses a cache-first strategy with network fallback. All resources are cached on the first visit and served offline thereafter with zero external network dependencies.
- **Unified material coverage:** All 10 calculators use the same canonical 9-material list ordered from softest to hardest (`Aluminum / Copper` through `Hardened Steel ~60 HRC`), defaulting to `Steel: Soft (< 1080 N/mm²)`. HSS tool options automatically exclude `Hardened Steel (~60 HRC)` while keeping `Hardened Steel (~50 HRC)`.
- **Each calculator** uses a paired `.html` and `*_tool_data.js` file (`Face Milling` and `Drilling` keep pure data in JS and logic in HTML; `Reaming` and `Chamfer` keep data + pure math helpers in JS; `Dynamic Milling`, `Helical Chamfer`, `T-Slot Milling` and `Slitting Cutter` encapsulate both data and UI updates in JS). Every `*_tool_data.js` starts with a `TUNABLE PARAMETERS` header for quick calibration.

### Cutting data principles

- **Conservative values** – all Vc and fz values are calibrated against the lower half of recommended ranges from leading manufacturers (Sandvik Coromant, Kennametal, Iscar, Tungaloy, Seco, Erasteel, Hoffmann Group, ZPS, APT, Cutwel, etc.).
- **Anti-rubbing protection** – chip loads are balanced above edge-radius limits and backed by runtime warnings if user overrides result in overly thin chips.
- **Theoretical Max Feed (Edge Limit)** – an independent informational upper feed ceiling at current RPM shown in the details box across all 10 calculators (derived from unedited material tables, unaffected by manual `fz`/`hm` edits, and never altering programmed outputs).
- **Safety margins** – most calculators apply multiple safety factors (table factor + runtime safety factor) to ensure stable and safe cutting for allround tools.
- **Chip thinning** – where relevant (face milling, dynamic milling, side milling, chamfer, slitting) compensation is applied for thinner chips at low radial engagement, with a cap to prevent unreasonable values.
- **L/D correction** – longer overhang reduces Vc and fz to avoid deflection and vibration.

## Maintenance

### Update the cache

When you change any file in the cache list (or update the app files) – bump CACHE_NAME in service-worker.js:

    const CACHE_NAME = 'cutting-data-pro-cache-v1.53.0';

This ensures that the users' cached version is cleared and replaced.

### Debug mode

Set DEBUG = true in theme.js and service-worker.js to see logging in the browser console:

- DevTools → Application → Service Workers
- DevTools → Console

### Adding a new calculator

1. Create NewCalculator_Data_Calculator-Pro.html in kalkylatorer/
2. Create NewCalculator_tool_data.js in kalkylatorer/
3. Add both files to urlsToCache in service-worker.js
4. Add a new a-tag with class="calc-item" in index.html
5. Bump CACHE_NAME

## Created by

Pholx