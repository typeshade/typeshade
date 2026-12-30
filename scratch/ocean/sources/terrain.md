# Terrain and coast sources

Checked on 2026-12-08. Method: pages fetched with WebFetch or curl, text read with pdftotext. Status VERIFIED means the value was seen in fetched text. A "secondary" tag means the page is not the original paper. Primary-paper fetches that failed (HTTP 403, Anubis or Cloudflare block): HAL, CORE, Ifremer, USGS pubs, OSTI, Optica, Springer, ACM, ResearchGate.

## 1. Virtual-pipes hydraulic erosion

### 1a. Mei, Decaudin, Hu 2007 (original)

Mei, X., Decaudin, P., Hu, B.-G., 2007. "Fast Hydraulic Erosion Simulation and Visualization on GPU". Proc. 15th Pacific Conference on Computer Graphics and Applications (Pacific Graphics 2007), pp. 47-56. HAL inria-00402079.

Status: UNVERIFIED for every equation and every number of the paper itself.
Tried: hal.science and inria.hal.science (access denied), core.ac.uk 52631892 and 232778113 (Cloudflare block), www-evasion.imag.fr PDF (upstream timeout), ResearchGate (no text), hgpu.org (listing only), web.archive.org (connection reset).
Seen instead: the author slides (https://slidetodoc.com/fast-hydraulic-erosion-simulation-and-visualization-on-gpu/). They give the 5-step cycle only: water increment, water movement (virtual pipe, scaling factor K limiting outflow flux), erosion/deposition ("a classic model from soil science [Julien 85]"), sediment transport (semi-Lagrangian advection, no diffusion), evaporation. The slides carry no equation and no number.

### 1b. Jákó and Tóth 2011 (describes itself as an improved version of Mei et al.)

Jákó, B., Tóth, B., 2011. "Fast Hydraulic and Thermal Erosion on the GPU". CESCG 2011 (15th Central European Seminar on Computer Graphics, non-peer-reviewed).
URL fetched: https://old.cescg.org/CESCG-2011/papers/TUBudapest-Jako-Balazs.pdf
Status: VERIFIED (equations and Table 2 read in the PDF text).
Quote: "Our hydraulic erosion model is an improved version of the method introduced by Mei, Decaudin and Hu [8]."

Per cell (x,y): terrain height b, water height d, suspended sediment s, outflow flux f = (fL,fR,fT,fB), velocity v. Equations use their numbering. Units are SI-like model units (the paper gives no unit table).

1. Rain (Eq 1): d1 = d + dt * r * Kr.
2. Outflow flux (Eq 2): fL(t+dt) = max(0, fL(t) + dt * A * g * dhL / l), and the same for R, T, B.
   dhL (Eq 3) = b + d1 - b(x-1,y) - d1(x-1,y). A is the pipe cross-section area, l the pipe length.
3. Scaling (Eq 4, 5): K = max(1, d1*lx*ly / ((fL+fR+fT+fB)*dt)). Printed form: as shown. The outflow is multiplied by K. The text says f "will be scaled down with an appropriate K factor". Treat the printed form as suspect (see Deviation below).
4. Water height (Eq 6, 7): dV = dt * (sum inflow - sum outflow); d2 = d1 + dV / (lx*ly).
5. Velocity (Eq 8): dWx = 0.5 * (fR(x-1,y) - fL(x,y) + fR(x,y) - fL(x+1,y)). The y component is the same. The paper then divides to get u, v (division step not printed in the extracted text).
6. Capacity (Eq 9, original model): C = Kc * sin(alpha) * |v|.
   Jákó extension (Eq 10): C = Kc * sin(alpha) * |v| * lmax(d1), with lmax(x) = 0 for x <= 0, 1 for x >= Kdmax, 1 - (Kdmax - x)/Kdmax between.
7. Erosion if s < C (Eq 12a-c): b -= dt*R*Ks*(C - s); s1 = s + dt*R*Ks*(C - s); d3 = d2 + dt*R*Ks*(C - s). R is a local hardness (Eq 14 lowers it, Rmin lower limit).
8. Deposition if s > C (Eq 13a-c): b += dt*Kd*(s - C); s1 = s - dt*Kd*(s - C); d3 = d2 - dt*Kd*(s - C).
   Quote: "Equations 12c and 13c were added to improve long-term stability."
9. Transport (Eq 15): s(t+dt)(x,y) = s1(x - u*dt, y - v*dt), linear interpolation (semi-Lagrangian).
10. Evaporation (Eq 16): d(t+dt) = d3 * (1 - Ke * dt).

Parameter table (Table 2 "Allowed ranges and typical values", range then value), all VERIFIED:

| symbol | meaning | range | value |
|---|---|---|---|
| dt | time increment | 0 to 0.05 | 0.02 |
| Kr | rain rate | 0 to 0.05 | 0.012 |
| Ke | evaporation rate | 0 to 0.05 | 0.015 |
| A | pipe cross-section area | 0.1 to 60 | 20 |
| g | gravity | 0.1 to 20 | 9.81 |
| Kc | sediment capacity | 0.1 to 3 | 1 |
| Ks | soil suspension (dissolving) rate | 0.1 to 2 | 0.5 |
| Kd | deposition rate | 0.1 to 3 | 1 |
| Kh | sediment softening rate | 0 to 10 | 5 |
| Kdmax | maximal erosion depth | 0 to 40 | 10 |
| Kt | thermal erosion rate | 0 to 3 | 0.15 |
| Ka | talus-angle tangent coefficient | 0 to 1 | 0.8 |
| Ki | talus-angle tangent bias | 0 to 1 | 0.1 |

Pipe length l and lx, ly: the paper gives no value in the extracted text (UNVERIFIED for l). Stava (1c) uses l = 1 m.

Lower bound of sin(alpha): Jákó states one exists. Quote: "To allow some erosion at nearly flat areas, there is a lower limit for sin(alpha(x,y))." No numeric value is given. Stava 2008 states no bound either (searched the text for min/lower near sin/tilt: none). Number: UNVERIFIED (not published in the two papers read).

Deviation to check: Jákó's Eq 4 prints K = max(1, d1*lx*ly / (sum f * dt)) and multiplies f by K. A scale-down factor must be at most 1, so the printed form looks inverted or mis-extracted. Stava (1c) prints the scale-down explicitly, see below. Use Stava's form until Mei's original is read.

### 1c. Št'ava et al. 2008

Št'ava, O., Beneš, B., Brisbin, M., Křivánek, J., 2008. "Interactive Terrain Modeling Using Hydraulic Erosion". Eurographics/ACM SIGGRAPH Symposium on Computer Animation (SCA 2008).
URL fetched (curl, pdftotext): https://www.cs.purdue.edu/homes/bbenes/papers/Stava08SCA.pdf
Status: VERIFIED.

- Pipe model (adopted from [MDH07]): dP = rho*g*dh; a = dP/(rho*l); "We set l = 1 [m] in our simulations."
- Flux (Eq 1): f(t+dt) = f(t) + dt * C * a, with pipe cross-section "C = l^2" (constant).
- Water height: w(t+dt) = w(t) + (dt/l) * (1/2?) * sum[f_in - f_out]; the extracted text is garbled ("dt/l" with a stray "2"), so the exact factor is UNVERIFIED.
- Non-negative water: Vout = dt * sum f. If Vout > l^2 * w, then f_new = f * (l^2 * w) / Vout. Otherwise f is unchanged. This is the scaling K = min(1, l^2 w / Vout).
- Capacity (Eq 2): Skm = v * Ck * sin(alpha). Quote: "Ck is the sediment capacity constant ... Usual values of Ck ... between 0.0001 for rock and 0.1 for sand." alpha is the terrain tilt angle.
- Dissolution-based erosion constant: "0.0001 <= ck <= 0.01".
- Transport: semi-Lagrangian MacCormack (second order) instead of Mei's semi-Lagrangian.
- Boundaries: free-slip.

## 2. Thermal erosion

### 2a. Musgrave, Kolb, Mace 1989

Musgrave, F.K., Kolb, C.E., Mace, R.S., 1989. "The synthesis and rendering of eroded fractal terrains". ACM SIGGRAPH Computer Graphics 23(3), 41-50. DOI 10.1145/74334.74337.
Status: original text UNVERIFIED (ACM not reachable). Metadata only, from a search listing (history.siggraph.org entry).
Seen instead, Musgrave's own course notes "Procedural Fractal Terrains" (F.K. Musgrave, https://klasses.cs.uchicago.edu/archive/2015/fall/23700-1/final-project/MusgraveTerrain00.pdf), section 2.6, VERIFIED. This describes a slumping filter and gives no number:

    delta = [difference of adjacent samples] / [sample spacing]
    talus_moved = delta - talus_slope
    if (talus_moved > 0) talus_moved *= diffusion_coeff else talus_moved = 0

Quote: "The value of diffusion_coeff should be positive but much less than 1.0". talus_slope is the tangent of the angle of repose (the notes say "slope of 45 degrees" as an example). The 1989 paper's own threshold T and its constant c: UNVERIFIED.

### 2b. Jákó and Tóth 2011 GPU form (same URL as 1b), VERIFIED

- H = max(b - b_i) over the 8 neighbours. Cell area a. Moved volume (Eq 17): dS = a * dt * Kt * R * H / 2. The factor 1/2 prevents oscillation ("This is the maximum, otherwise the algorithm will oscillate").
- The volume goes to the lower neighbours in proportion to their drop, only to neighbours in the set A = { i : b - b_i > 0 and tan(alpha) > R*Ka + Ki }. Here tan(alpha) = (b - b_i)/d, d = distance between the two cells.
- Each cell has 8 virtual pipes for the moving soil, so the terrain update has no write conflict.
- Constants: Kt = 0.15 (range 0 to 3), Ka = 0.8, Ki = 0.1 (Table 2 above). With R = 1 the threshold is tan(alpha) > 0.9.

### 2c. Št'ava 2008 slippage (1c URL), VERIFIED

Talus angle taken as 30 degrees for dry sand. Quote: "for dry sand we take the talus angle of 30 degrees." Eq 5: d_moved = dt * (dh - l*tan(alpha)) if dh > l*tan(alpha), else 0. dh is the height difference of two neighbouring cells and alpha the talus angle. Note: Št'ava uses 30 degrees; item 8 lists 34 degrees for dry sand elsewhere. The sources disagree.

## 3. Ridged multifractal

Musgrave, F.K., 1994/1998. Code `RidgedMultifractal` (comment "FKM 4/94") in `fractal.c`, accompanying "Texturing and Modeling: A Procedural Approach", Ebert, Musgrave, Peachey, Perlin, Worley, Academic Press 1998 (2nd ed.). The Purdue README says the code accompanies Musgrave's chapters.
URLs fetched: https://engineering.purdue.edu/~ebertd/texture/musgrave/README and https://engineering.purdue.edu/~ebertd/texture/musgrave/Cloud/fractal.c
Status: VERIFIED (source code read).

Comment block, verbatim values: "Some good parameter values to start with: H: 0.9, offset: 1, gain: 2". The function signature names the last argument `threshold`; it is the same quantity the comment calls "gain".

Algorithm (units: dimensionless noise, Noise in [-1,1]):

    exponent_array[i] = lacunarity^(-i * H)
    signal = offset - |Noise(p)| ; signal = signal^2 ; result = signal ; weight = 1
    for i = 1 while weight > 0.001 and i < octaves:
        p *= lacunarity
        weight = clamp(signal * gain, 0, 1)
        signal = (offset - |Noise(p)|)^2 * weight
        result += signal * exponent_array[i]

Lacunarity and octaves: the listing gives no default. The course notes (MusgraveTerrain00.pdf, VERIFIED) say lacunarity "in most cases can simply be fixed at 2.0, as Perlin originally did". The notes give no octaves default. Same file `fractal.c`, HybridMultifractal: "H: 0.25, offset: 0.7" (course notes agree: "H: 0.25 offset: 0.7"). Note: the commonly quoted H = 1.0 for ridged did not appear in the two sources read. Do not use it without a source.

## 4. Equilibrium beach profile h = A x^(2/3)

Bruun, P., 1954. "Coast Erosion and the Development of Beach Profiles". Technical Memorandum No. 44, Beach Erosion Board. Dean, R.G., 1977. "Equilibrium Beach Profiles: U.S. Atlantic and Gulf Coasts". Ocean Engineering Report No. 12, University of Delaware. Both as cited in Dean 1991 (reference list read).

Formula: h = A * y^(2/3), h water depth in m, y distance from the shoreline in m, A in m^(1/3).
Sources, all VERIFIED:

- CEM, EM 1110-2-1100 Part III Chapter 3 (30 Apr 2002), Eq III-3-14, https://pdhonline.com/courses/c773/Part-III-Chap_3entire.pdf. Quote: "Comparison of Equation 3-13 with approximately 500 profiles ... a value of 2/3 provided the best overall fit to the data."
- CEM Table III-3-3, "Summary of Recommended A Values (Units of A Parameter are m^1/3)", row D(mm), first columns:

| D50 (mm) | A (m^1/3) |
|---|---|
| 0.10 | 0.063 |
| 0.20 | 0.100 |
| 0.30 | 0.125 |
| 0.40 | 0.145 |
| 0.50 | 0.161 |
| 0.60 | 0.173 |
| 0.70 | 0.185 |
| 0.80 | 0.194 |
| 1.00 | 0.210 |

The table has steps of 0.01 mm. The CEM warns the four decimals do not mean that accuracy. Values derive from Moore (1982) and Dean (1987); the figure is "based on Dean 1978b, values recomputed by Dean, June 2001".
- Dean, R.G., 1991. "Equilibrium Beach Profiles: Characteristics and Applications". Journal of Coastal Research 7(1), 53-84. URL: https://journals.flvc.org/jcr/article/download/78405/75816. Captions: "A(D = 0.2 mm) = 0.1 m^1/3, A(D = 0.6 mm) = 0.20 m^1/3". Another CEM figure caption reads "A(D = 0.3 mm) = 0.12 m^1/3", which differs from the table value 0.125 by rounding.
- Fall-velocity form: Dean (1987) and Moore (1982), as given in Bosboom and Stive, "Coastal Dynamics", section 7.2.2 (TU Delft Open, CC BY-NC-SA), https://geo.libretexts.org/. Quotes: "A = 0.067 w_s^0.44" with w_s in cm/s, and "A = 0.5 w_s^0.44" with w_s in m/s. Same page: "The magnitude of A is seen to vary from 0.079 m^1/3 to 0.398 m^1/3 (Dean, 1977)".
  Check (my arithmetic): 0.5 * (w_cm/100)^0.44 = 0.0659 * w_cm^0.44, so the two forms agree. Kriebel, Kraus, Larson (1991) give a fit for D = 0.1 to 0.4 mm; its coefficients were not readable in the extracted text. UNVERIFIED.

## 5. Depth of closure

Hallermeier, R.J., 1981. "A Profile Zonation for Seasonal Sand Beaches from Wave Climate". Coastal Engineering 4, 253-277 (title and venue VERIFIED in the CEM reference list). Hallermeier, R.J., 1978. "Uses for a Calculated Limit Depth to Beach Erosion". Proc. 16th ICCE, Hamburg, 1493-1512.
Status of the formula: VERIFIED in secondary sources (CEM, and Nicholls et al. 1998 ICCE). The 1981 paper itself was not fetched.

- CEM Eq III-3-9 (https://pdhonline.com/courses/c773/Part-III-Chap_3entire.pdf): h_c = 2.28 He - 68.5 He^2 / (g Te^2). Units: m, with He in m, Te in s, g = 9.81 m/s^2. He and Te are the significant wave height and period "exceeded only 12 hr per year; i.e., 0.14 percent of the time".
- CEM Eq III-3-10: He = Hbar + 5.6 sigma_H (annual mean significant wave height plus 5.6 standard deviations).
- CEM Eq III-3-11: h_c = 2 Hbar + 11 sigma_H (Hallermeier form without the wave period).
- Birkemeier 1985, as the CEM reports it (Eq III-3-12): h_c = 1.57 He. Quote: "Birkemeier (1985) evaluated Hallermeier's relationship using high-quality field measurements from Duck, NC, and found that the following simplified approximation ... provided nearly as good a fit".
- Nicholls, Larson, Capobianco, Birkemeier 1998, "Depth of closure: improving understanding and prediction", ICCE 1998, https://icce-ojs-tamu.tdl.org/icce/article/download/5810/5478/24108: the same Hallermeier formula "d = 2.28 He - 68.5 (He^2/g Te^2)", with t-year He,t, Te,t, referenced to mean low water. VERIFIED.
- The Birkemeier 1985 variant h_c = 1.75 He - 57.9 He^2/(g Te^2) was reported only in a web search summary. The paper PDF (Birkemeier, W.A., 1985, "Field data on seaward limit of profile change", J. Waterway, Port, Coastal and Ocean Eng. 111(3)) did not load (archive wrapper only). UNVERIFIED.

## 6. Beach-face slope against grain size

- Bujan, N., Cox, R., Masselink, G., 2019. "From fine sand to boulders: Examining the relationship between beach-face slope and sediment size". Marine Geology 417, 106012. DOI 10.1016/j.margeo.2019.106012. Fetched: https://researchportal.plymouth.ac.uk/en/publications/from-fine-sand-to-boulders-examining-the-relationship-between-bea/ (bibliographic record only). The fitted function and its coefficients: UNVERIFIED (paper text not reachable; only the dataset size and qualitative trend came from search summaries: 2144 slope and median-size pairs from 78 publications, slope rises steeply from fine sand to medium/coarse sand, then flattens for coarser sediment). Zenodo dataset not fetched.
- Typical natural beach slopes, VERIFIED. Source: Civil Engineering and Development Department, Hong Kong SAR, "Port Works Design Manual" Part 5 (2023), Table 1 "Typical Natural Beach Slopes for Various Sediment Sizes" (secondary; it copies a manual-style table). URL: https://www.cedd.gov.hk/filemanager/eng/content_102/p5_table.pdf. Rows (D50 -> mean beach slope, vertical:horizontal):

| D50 (mm) | slope |
|---|---|
| 0.2 | 1:50 to 1:100 |
| 0.3 | 1:25 to 1:50 |
| 0.5 | 1:20 to 1:40 |
| 5.0 | 1:8 to 1:15 |

Note 1 of the table: "A beach of a given grain size will adopt a flatter slope in an area exposed to severe waves than in an area exposed to moderate waves." The original Shore Protection Manual figure and Sunamura (1984) were not read. UNVERIFIED.

## 7. Wave run-up (Stockdon et al. 2006)

Stockdon, H.F., Holman, R.A., Howd, P.A., Sallenger, A.H., 2006. "Empirical parameterization of setup, swash, and runup". Coastal Engineering 53(7), 573-588. DOI 10.1016/j.coastaleng.2005.12.005 (citation VERIFIED on a USGS listing in search results). Primary PDF fetch: HTTP 403 (Ifremer mirror, USGS pubs). So the formula below is VERIFIED in a secondary source only.
Secondary source fetched: https://marinespecies.org/traits/wiki/Wave_run-up. Quote: "R2 = 1.1 (eta_u + 0.5 sqrt(Sw^2 + Sig^2)), xi >= 0.3; R2 = 0.043 sqrt(HL), xi < 0.3", "eta_u = 0.35 H xi is the wave set-up, Sw = 0.75 H xi is the swash uprush related to incident waves and Sig = 0.06 sqrt(HL) is the additional uprush related to infragravity waves", "The factor 1.1 takes into account the non-Gaussian distribution of run-up events."

In the paper's notation (all lengths in m; H0 deep-water significant wave height, L0 = g T^2 / (2 pi) deep-water wavelength, beta_f foreshore slope, xi0 = beta_f / sqrt(H0/L0)):

- Setup: <eta> = 0.35 * beta_f * sqrt(H0 L0).
- Incident swash: S_inc = 0.75 * beta_f * sqrt(H0 L0).
- Infragravity swash: S_ig = 0.06 * sqrt(H0 L0).
- Total swash: S = sqrt(S_inc^2 + S_ig^2) = sqrt(H0 L0 (0.563 beta_f^2 + 0.004)).
- R2 = 1.1 * ( <eta> + S/2 ) = 1.1 * ( 0.35 beta_f sqrt(H0 L0) + sqrt(H0 L0 (0.563 beta_f^2 + 0.004)) / 2 ).
- Dissipative (xi0 < 0.3): R2 = 0.043 * sqrt(H0 L0).

The 0.563 and 0.004 coefficients agree with the secondary page (0.75^2 = 0.5625, 0.06^2 = 0.0036); a second secondary source (Brinkkemper et al. 2013, from a search summary only, PDF not loadable) gives the same numbers. The reported bias (-17 cm) and rms error (38 cm) came from the USGS abstract summary in search results. Stated range of beach slopes and field sites in the paper: not read.

## 8. Angle of repose

- Dry sand 34 degrees; wet sand 45 degrees; sand water-filled 15 to 30 degrees; granite (as a bulk material) 35 to 40 degrees; natural gravel with sand 25 to 30 degrees; crushed stone gravel 45 degrees. Source: Wikipedia "Angle of repose" table (secondary), https://en.wikipedia.org/wiki/Angle_of_repose, citing Mehta and Barker 1994, Nedderman 1992 and Glover 1995. VERIFIED on the fetched page. Quote: "Sand (dry) 34 degrees".
- Talus debris: "Common angle of repose for average talus debris at the base of a slope = 35-40 degrees from horizontal." Source: W. Taylor, Western Oregon University, lecture notes "Mass Wasting and Hillslope Processes", https://people.wou.edu/~taylors/g322/masswast.pdf. VERIFIED (teaching notes, secondary).
- DoITPoMS (University of Cambridge) TLP, "Angle of repose": "For many granular materials a typical angle of repose will be between 25 and 40 degrees." https://doitpoms.ac.uk/tlplib/granular_materials/repose_angle.php. VERIFIED.
- Dry-sand talus angle used by Št'ava 2008: 30 degrees (2c). Disagreement: 30 degrees (Št'ava) against 34 degrees (Wikipedia table). Carson (1977) and Komar's "about 33 degrees" appeared in search summaries only: UNVERIFIED.

## 9. Albedo and reflectance

### 9a. Wet and dry sand

- Ångström's measurements as cited by Lekner and Dorf. Lekner, J., Dorf, M.C., 1988. "Why some things are darker when wet". Applied Optics 27(7), 1278-1280. Fetched (annotated copy, summarised by the fetch tool): https://fermatslibrary.com/s/why-some-things-are-darker-when-wet. Values: albedo of dry sand 0.182, wet sand 0.091 ("Angstrom's measurements, Table III, as cited"). The paper uses refractive index n = 4/3 for water, interface reflectance R1 = (n1 - 1)^2 / (n1 + 1)^2 at normal incidence, and a reflection probability p = 0.475 for water against Ångström's 0.437. Status: VERIFIED through the fetch tool's summary, not by me reading the paper text. Re-read the PDF before quoting. The original PDF (wgtn.ac.nz) was blocked. The wet/dry ratio is therefore about 0.5 (0.091/0.182 = 0.50). The original is a broadband albedo; the RGB split is not given.
- Twomey, S.A., Bohren, C.F., Mergenthaler, J.L., 1986. "Reflectance and albedo differences between wet and dry surfaces". Applied Optics 25(3), 431-437. Only the abstract and metadata were seen in search results (sand wetted with several liquids, reasonable agreement with a simple theory). No sand reflectance numbers found. UNVERIFIED. Zhang and Voss 2006 (Applied Optics) report that predictions of the Twomey theory did not fully hold in their own measurements (from a search summary). UNVERIFIED.
- USGS/ASTER spectral library quartz or beach sand reflectance: not found, not fetched. UNVERIFIED.

### 9b. Vegetation and rock

- Typical albedos, VERIFIED on the fetched page https://en.wikipedia.org/wiki/Albedo ("Sample albedos"): green grass 0.25, bare soil 0.17, desert sand 0.40, conifer forest (summer) 0.08 and 0.09 to 0.15, deciduous forest 0.15 to 0.18, open ocean 0.06, fresh asphalt 0.04. Same numbers on https://mosaic.colorado.edu/node/5955 ("Desert sand 0.4, Green grass 0.25, Bare soil 0.17"). Both are secondary tables. The original per-row references are not named in the fetched text, and the table does not state a spectral band.
- Bare dark rock (basalt, granite): no published table of broadband albedo was found. Lab "Bond albedo" values in one exoplanet paper (arXiv 2409.04386, seen in a search summary only) range 0.34 to 0.77 for samples with different textures, and do not fit field rock. UNVERIFIED.

## 10. How long wet sand stays visibly wet after swash

No quantitative published time scale for visible surface wetness or surface drying after one swash was found.
Qualitative source fetched: Heiss, J.W., thesis, University of Delaware (Cape Henlopen field study, https://udspace.udel.edu/server/api/core/bitstreams/3c671814-918b-4e0e-8214-a0af60a8faef/content). Its moisture time series show water content rising within seconds of each swash and then falling "more slowly", with deeper sensors lagging by about 40 seconds. It reports no drying time of the surface. Status: UNVERIFIED as a time scale (qualitative only; the thesis title, year and author name were not re-checked on the cover page). Drainage depends on hydraulic conductivity and tide stage (from search summaries of Geng et al. 2017 and others, not read).

## UNVERIFIED list

1. Item 1a: every equation and number of Mei, Decaudin, Hu 2007 (paper not reachable). Use Jákó and Tóth 2011 (1b) and Št'ava 2008 (1c) as read texts. In particular, Mei's own Kc, Ks, Kd, Ke, rain rate, dt, pipe area, pipe length.
2. Item 1b: the printed direction of the factor K in Jákó Eq 4 (looks inverted); pipe length l and the final division from flux to velocity in Jákó.
3. Item 1: numeric lower bound of sin(alpha). Jákó says one exists, gives no number. Št'ava gives none.
4. Item 2a: Musgrave, Kolb, Mace 1989 talus rule and constants (paper not read; course-note version read instead).
5. Item 3: lacunarity and octaves defaults (only "fixed at 2.0" in the course notes; no octaves default). The H = 1.0 variant is unsourced.
6. Item 4: Kriebel, Kraus, Larson 1991 fall-velocity fit; the units of the two Dean (1987) coefficients (cm/s and m/s versions) should be checked against Dean 1987 itself.
7. Item 5: Birkemeier 1985 variant 1.75 He - 57.9 He^2/(g Te^2) (web-search summary only); the Hallermeier 1981 paper itself.
8. Item 6: Bujan et al. 2019 fitted function; Sunamura 1984; the original SPM figure behind the Hong Kong table.
9. Item 7: the primary Stockdon 2006 PDF (formula verified only through marinespecies.org; bias and rms error through a USGS summary); the paper's constants for reflective beaches (xi > 1.25) were not read.
10. Item 9: Twomey 1986 numbers; USGS/ASTER sand reflectance; RGB-band values; albedo of basalt and granite; per-row references of the Wikipedia albedo table; the Lekner and Dorf values were read through a summary, not the paper text.
11. Item 10: any quantitative visible-drying time scale.
