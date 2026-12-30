# Optics constants for the ocean renderer (checked 2026-12-08)

Bands: R 680 nm, G 550 nm, B 440 nm. Where a table lacks them, 450 / 650 are given and marked.
Status VERIFIED = value seen in text returned by a fetch (or by a search result, marked "snippet").
DERIVED = my arithmetic from a verified value. Citations not marked "(seen)" come from memory, not from a fetched page.
Hosts blocked in this session (not fetched): nrel.gov, rredc.nrel.gov, sleet.larc.nasa.gov, hal-insu (bot wall), agupubs.
PDFs that returned binary were converted with pdftotext; scanned-image PDFs (Smith & Baker 1981, Morel 2009) could not be read.

## 1. Refractive index, Fresnel, Schlick
- n(T, lambda) pure water = 1.31405 - 2.02e-6 T^2 + (15.868 - 0.00423 T)/lambda - 4382/lambda^2 + 1.1455e6/lambda^3 (T in C, lambda in nm; fit 200-1100 nm). Page says near-surface seawater is 1.33-1.35.
  DERIVED: n(550 nm, 20 C) = 1.3343. Use n = 1.33-1.34 (1.334 at 550).
  Source (seen): Ocean Optics Web Book, "Water", https://www.oceanopticsbook.info/view/optical-constituents-of-the-ocean/water . The page did not name the author of Eq. 2 in the text returned. VERIFIED.
- Fresnel, theta_t from n1 sin(theta_i) = n2 sin(theta_t):
  Rs = ((n1 cos ti - n2 cos tt)/(n1 cos ti + n2 cos tt))^2 ; Rp = ((n2 cos ti - n1 cos tt)/(n2 cos ti + n1 cos tt))^2 ; R = (Rs + Rp)/2 unpolarised.
  Normal incidence R0 = ((n1 - n2)/(n1 + n2))^2. DERIVED: n2/n1 = 1.33 -> R0 = 0.0201; 1.334 -> 0.0204; 1.34 -> 0.0211.
  URL fetched: https://en.wikipedia.org/wiki/Fresnel_equations (pointer only). VERIFIED. Primary text (Born & Wolf; Hecht) not fetched.
- Schlick: R(theta) = R0 + (1 - R0)(1 - cos theta)^5, R0 as above.
  Schlick, C. (1994) "An Inexpensive BRDF Model for Physically-based Rendering", Computer Graphics Forum 13(3), 233-246, doi:10.1111/1467-8659.1330233. URL fetched: https://en.wikipedia.org/wiki/Schlick%27s_approximation . VERIFIED (via Wikipedia, not the paper).

## 2. Pure water a_w and b_w
- a_w (Pope & Fry 1997; omlc table, units 1/cm in file). URL fetched: https://omlc.org/spectra/water/data/pope97.txt . The fetched text gave header and rows only, no author line. VERIFIED rows (1/cm -> 1/m x100):
  | nm | file 1/cm | 1/m |
  | 440 | 0.0000635 | 0.00635 |
  | 450 | 0.0000922 | 0.00922 |
  | 550 | 0.000565 | 0.0565 |
  | 650 | 0.0034 | 0.34 |
  | 680 | 0.00465 | 0.465 |
  Citation (memory): Pope, R. M. and Fry, E. S. (1997) "Absorption spectrum (380-700 nm) of pure water. II. Integrating cavity measurements", Applied Optics 36(33), 8710-8723.
- b_w pure seawater, Morel (1974): b_w = 0.00288 m^-1 at 500 nm (fresh water 0.00222), lambda^-4.32 law. VERIFIED (IOCCG Report 3 text, pdftotext of https://www.ioccg.org/reports/report3.pdf , section 2.7.7).
  DERIVED b_w = 0.00288 (500/lambda)^4.32 [1/m]: 440 -> 0.00500; 450 -> 0.00454; 550 -> 0.00191; 650 -> 0.000927; 680 -> 0.000763.
  Disagreement (seen, same page): Shifrin (1988) at 546 nm, 20 C: 0.00149 fresh, 0.00207 seawater (35 psu); exponent n between 4.05 and 4.35.
  Citation (seen in that text): Morel, A. (1974) "Optical properties of pure water and pure sea water", in Optical Aspects of Oceanography, Jerlov & Nielsen (eds.), Academic Press, ch. 1, pp. 1-24 (search result).
  Smith & Baker 1981 and Zhang 2009: UNVERIFIED (Smith & Baker PDF is a scan).
- Molecular backscatter = half of scattering. VERIFIED: IOCCG text "back-scattering is always 50% of total scattering by water" (same URL). Also Morel & Maritorena 2001 Eq. 4: K_w = a_w + (1/2) b_w (seen).
- Web Book "Physics of Scattering" (https://www.oceanopticsbook.info/view/scattering/physics-scattering): water volume scattering beta(theta) = beta(90)[1 + ((1-delta)/(1+delta)) cos^2 theta], depolarisation delta = 0.039; beta(90, 546 nm) ~ 0.869e-4 1/(m sr) theory vs 0.83e-4 Morel measured. VERIFIED.

## 3. Jerlov water types
- Solonenko & Mobley (2015) "Inherent optical properties of Jerlov water types", Applied Optics 54(17), 5392-5401. URL fetched: https://opg.optica.org/abstract.cfm?URI=ao-54-17-5392 (tables returned by the fetch tool; an abstract page normally holds no tables, so spot-check against the PDF before relying on them). Total a and b, 1/m, types I, IA, IB, II, III (oceanic), 1C, 3C, 5C (coastal; the fetch printed "IC" for 1C). VERIFIED as returned:
  a(lambda):
  | nm | I | IA | IB | II | III | 1C | 3C | 5C |
  | 450 | 0.018 | 0.0221 | 0.0235 | 0.0241 | 0.0388 | 0.105 | 0.154 | 0.297 |
  | 550 | 0.062 | 0.0622 | 0.0623 | 0.0622 | 0.0646 | 0.076 | 0.082 | 0.117 |
  | 650 | 0.334 | 0.334 | 0.334 | 0.334 | 0.336 | 0.344 | 0.346 | n/a |
  | 675 | 0.434 | 0.435 | 0.435 | 0.436 | 0.439 | 0.455 | n/a | n/a |
  b(lambda):
  | nm | I | IA | IB | II | III | 1C | 3C | 5C |
  | 450 | 0.00381 | 0.00631 | 0.0680 | 0.504 | 1.38 | 0.514 | 1.50 | 1.87 |
  | 550 | 0.00170 | 0.00354 | 0.0536 | 0.358 | 0.980 | 0.365 | 1.06 | 1.33 |
  | 650 | 0.000899 | 0.00234 | 0.0450 | 0.270 | 0.737 | 0.274 | 0.800 | n/a |
  | 675 | 0.000782 | 0.00214 | 0.0434 | 0.253 | 0.692 | 0.257 | n/a | n/a |
  (n/a: the tool flagged 5C at 600-700 nm and 3C at 675-700 nm as repeated, suspect entries. 440 is not tabulated; 425 and 450 are. 680 is not tabulated; 675 given.)
  Types 7C and 9C also in the table, not copied.
- Kd(lambda) of Jerlov (1976): UNVERIFIED. Tried: search for the Web Book Jerlov page (not found), DTIC AD1012965 (not fetched). Kd can be built from a, b with item 6.

## 4. Chlorophyll bio-optical models
- Morel & Maritorena (2001) "Bio-optical properties of oceanic waters: A reappraisal", J. Geophys. Res. 106(C4), 7163-7180. Text from pdftotext of https://genius.ucsd.edu/Public/MorelMaritorena/Morel_and_Maritorena_JGR_01.pdf . VERIFIED.
  Kd(lambda) = Kw(lambda) + chi(lambda) Chl^e(lambda) [1/m, Chl in mg m^-3] (their Eqs. 3 and 5: K = Kw + Kbio; Kbio = chi Chl^e). Table 2 rows (Kw 1/m, e, chi):
  | nm | Kw | e | chi |
  | 440 | 0.00885 | 0.67175 | 0.10963 |
  | 450 | 0.01148 | 0.67692 | 0.10165 |
  | 550 | 0.05746 | 0.64927 | 0.04111 |
  | 650 | 0.34052 | 0.67200 | 0.04500 |
  | 680 | 0.46543 | 0.69300 | 0.05050 |
  Paper notes Kd is for the upper layer, and that Eq. 4 Kw = aw + bw/2 underestimates Kw. Chl valid range about 0.02-30 mg m^-3 (seen in the table-1 context, not quoted).
- Web Book "New IOP model, Case 1" (https://oceanopticsbook.info/view/optical-constituents-of-the-ocean/level-2/new-iop-model-case-1-water, by Mobley). VERIFIED:
  a_p = A(lambda) Chl^E(lambda) (A, E in an external file, not fetched). a_y(lambda) = a_y(440) exp[-S(lambda-440)], S = 0.014 /nm, a_y(440) = 0.2 a_p(440).
  c_p(lambda) = c0 Chl^n (lambda/660)^nu, c0 = 0.407, n = 0.795 (Loisel & Morel 1998); b_p = c_p - a_p; nu = 0.5(log10 Chl - 0.3) for 0.02 < Chl < 2, 0 above 2.
  Morel et al. (2002) form: b_p = 0.416 Chl^0.766 (lambda/550)^nu. Classic (Gordon & Morel 1983): b_p(550) = 0.30 Chl^0.62.
  Backscatter fraction: Petzold avg 0.018; classic B_p(550) = 0.01[0.78 - 0.42 log10 Chl].
- Web Book "Commonly used models" (https://oceanopticsbook.info/view/optical-constituents-of-the-ocean/level-2/commonly-used-models-for-iops-and-biogeochemistry), Morel (2008): b_p(550) = (0.15-0.45) Chl^0.62; a_p(440) = 0.052 Chl^0.64; a_p(675) = 0.02 Chl^0.82; Loisel & Morel 1998: b_p(550) = 0.4 Chl^0.76; a_g(440) = 0.2 a_w(440) + 0.06 Chl^0.65. VERIFIED.
- Morel & Maritorena 2001 Eq. 10 (text garbled in conversion): bbp(lambda) = {0.002 + 0.02[0.50 - 0.25 log10 Chl](550 / lambda)} bp(550). VERIFIED as read; check the typeset equation.

## 5. Particle phase function
- Petzold average-particle backscatter fraction B_p = 0.0183 (numerically integrated 90-180 deg). VERIFIED: Mobley, Sundman, Boss (2002) "Phase function effects on oceanic light fields", Applied Optics 41(6), 1035-1050 (seen: misclab.umeoce.maine.edu .../Phase_function_AO2002.pdf, pdftotext). Also Web Book Petzold page, https://oceanopticsbook.info/view/scattering/level-2/the-petzold-phase-functions .
- Henyey-Greenstein: mean cosine of Petzold average = 0.924; HG with g = 0.924 has B = 0.0170; B_HG = (1/(2g))[(1-g^2)/sqrt(1+g^2) - (1-g)] (my reading of garbled Eq. 1). VERIFIED (same Web Book page). Mobley 2002: TTHG with g1 = 0.9809 gives B_p = 0.0183 (Haltrin).
- Fournier-Forand (Mobley 2002 Eqs. 1-3, pdftotext, VERIFIED):
  beta_FF(psi) = 1/(4 pi (1-d)^2 d^nu) * { nu(1-d) - (1-d^nu) + [d(1-d^nu) - nu(1-d)] sin^-2(psi/2) } + (1 - d180^nu)/(16 pi (d180 - 1) d180^nu) * (3 cos^2 psi - 1)
  nu = (3 - mu)/2 ; d = 4/(3 (n-1)^2) sin^2(psi/2) ; d180 = d at psi = 180 deg ; n real index of particles, mu Junge slope.
  B_p = 1 - [1 - d90^(nu+1) - 0.5(1 - d90^nu)] / [(1 - d90) d90^nu], d90 = d at psi = 90 deg.
  Example (n, mu) pairs for given B: Web Book search snippet only: n 1.08, mu 3.483 -> B 0.01. Best (n, mu) fit to Petzold: not read from the figure (UNVERIFIED).
- Pure-water phase function 0.06225 (1 + 0.835 cos^2 psi): the form is NOT in any fetched page (Web Book scattering page: not mentioned). DERIVED check: 1/(4 pi (1 + 0.835/3)) = 0.06226, so it integrates to 1. With delta = 0.039 (Web Book) the same form has k = (1-d)/(1+d) = 0.925 and norm 0.0608. Disagreement: 0.835 corresponds to d about 0.09. UNVERIFIED source for 0.835 (Mobley, "Light and Water", not fetched).

## 6. Deep-water reflectance
- Morel & Maritorena 2001 Eq. 7: R(lambda) = f bb(lambda)/a(lambda), "f set to the oft used value 0.33"; text adds that if bb is not small compared with a, the denominator must include a + bb; f varies with Sun position, Chl, wavelength (Kirk 1984; Gordon 1989; Morel & Gentili 1991). Origin cited: Gordon et al. 1975; Prieur 1976; Morel & Prieur 1977. VERIFIED. Morel & Prieur 1977 itself (Limnol. Oceanogr. 22(4), 709-722) not read.
- Quasi-single-scattering (Gordon 1973): c = a + b = a + bf + bb ~ a + bb = c*. Rrs = [bb/(a+bb)] [beta(psi_sw)/B] [1/(mu_sw + 1)] (nadir view; Web Book Eq. 3 reconstructed from garbled text). VERIFIED: https://oceanopticsbook.info/view/radiative-transfer-theory/level-2/the-quasi-single-scattering-approximation . Page says "near the sea surface Kd depends primarily on a + bb".
- Kd = (a + bb)/mu_d written explicitly: UNVERIFIED (not on that page). Gordon 1973 NASA report (ntrs 19740013946) not fetched.

## 7. Atmosphere
Per-source values (do not mix):
- Bruneton 2017 reference code (demo.cc, https://ebruneton.github.io/precomputed_atmospheric_scattering/atmosphere/demo/demo.cc.html ; fetched). Bruneton, E. (2017) "Precomputed Atmospheric Scattering: a New Implementation" (web page, ebruneton.github.io). VERIFIED:
  Rayleigh: kRayleigh x lambda^-4 -> 5.80e-6 (680), 1.36e-5 (550), 3.31e-5 (440) 1/m (tool-computed); scale height 8000 m.
  Mie: scale height 1200 m; Angstrom beta 5.328e-3, alpha 0; extinction ~4.44e-6 1/m, single-scatter albedo 0.9 so scattering ~4.0e-6 1/m (lambda-independent); g = 0.8 (Cornette-Shanks form in the code, not re-checked).
  Radii: bottom 6,360,000 m; top 6,420,000 m. Sun angular radius 0.00935/2 = 0.004675 rad.
  Ozone cross-section m^2: 1.209e-25 (680), 3.5e-25 (550), 1.582e-26 (440); n_max = 300 DU x 2.687e20/15000 = 5.37e15 /m^3 -> absorption 6.5e-10, 1.88e-9, 8.5e-11 1/m (tool-computed, 10 nm bins). Source comment: Univ. Bremen O3 spectra 2011, 233 K.
- Scratchapixel, https://www.scratchapixel.com/lessons/procedural-generation-virtual-worlds/simulating-sky/simulating-colors-of-the-sky.html (fetched), VERIFIED text, with internal conflicts:
  Rayleigh 5.8e-6 / 13.5e-6 / 33.1e-6 (R/G/B) in text; code betaR red = 3.8e-6 (conflict). H_R = 8 km (code 7994 m). Mie scattering: text 210e-5 (typo), code 21e-6 1/m; H_M = 1.2 km; "Mie extinction ~1.1 x scattering" (= 1/0.9); g = 0.76. Re = 6360 km, Ra = 6420 km.
  P_R = 3/(16 pi)(1 + mu^2). P_M = 3/(8 pi) (1-g^2)(1+mu^2) / ((2+g^2)(1+g^2-2g mu)^1.5) (Cornette-Shanks form). mu = cos angle between light and view.
- Bruneton & Neyret (2008) "Precomputed Atmospheric Scattering", Computer Graphics Forum 27(4), 1079-1086, doi:10.1111/j.1467-8659.2008.01245.x (seen in search). Its own values (beta_R, beta_M = 20e-6?, g = 0.8, H_M = 1.2, radii): UNVERIFIED (hal.inria.fr returned a bot wall). Secondary only: a Chalmers thesis (Bodare & Sandberg, pdftotext of publications.lib.chalmers.se/records/fulltext/203057/203057.pdf) uses beta_M^e = beta_M^s/0.9 "as suggested by Bruneton and Neyret" and Rg = 6360 km, Rt = 6420 km (as its own model). Nishita 1993 and Bucholtz 1995: UNVERIFIED.
- Hillaire 2020: UNVERIFIED (not fetched).

## 8. Sun
- Spectral E_sun (ETR column of ASTM G173, binned by Bruneton from 10 nm bins; comment in demo.cc, VERIFIED): 680 nm 1.474; 550 nm 1.8504; 440 nm 1.91198 W m^-2 nm^-1. Direct ASTM E490 / Thuillier table rows: UNVERIFIED (nrel.gov blocked). E490 snippet: normalised to solar constant 1366.1 W/m^2; 0.41-0.825 um from Neckel & Labs (NREL search snippet only).
- TSI 1360.8 +/- 0.5 W/m^2 (2008 minimum; older value 1365.4 +/- 1.3). Kopp, G. and Lean, J. L. (2011) "A new, lower value of total solar irradiance: Evidence and climate significance", Geophys. Res. Lett. 38, L01706. VERIFIED by search snippet of https://espo.nasa.gov/spade/node/30086 (page not fetched). Wikipedia "Sun": solar constant about 1368 W/m^2 (older), angular size 0.527-0.545 deg (diameter) (fetched).
- Sun angular radius: 0.2666 deg = 4.653 mrad; Bruneton uses 4.675 mrad. DERIVED solid angle pi r^2 = 6.80e-5 sr (r = 4.653 mrad), 6.87e-5 sr (r = 4.675 mrad).
- ASTM G173-03: integrated 900.1 W/m^2 direct (+circumsolar) and 1000.4 W/m^2 hemispherical on a 37 deg tilted surface, AM1.5, cloudless. VERIFIED by search snippets (webstore.ansi.org/standards/astm/astmg17303; slideshare copy). Note: tilted plane, not horizontal.

## 9. Tone mapping
- Narkowicz ACES fit: color = saturate( x (2.51 x + 0.03) / ( x (2.43 x + 0.59) + 0.14 ) ). VERIFIED (https://knarkowicz.wordpress.com/2016/01/06/aces-filmic-tone-mapping-curve/). Post URL date is 2016-01-06 (not 2015). Post: "For the original ACES curve just multiply input (x) by 0.6"; the fit is already pre-exposed, 1 maps to about 0.8.
- Reinhard et al. (2002) "Photographic Tone Reproduction for Digital Images", ACM Trans. Graphics 21(3), 267-276 (seen). pdftotext of https://pages.cs.wisc.edu/~lizhang/courses/cs766-2012f/projects/hdr/Reinhard2002PTR.pdf . VERIFIED: Eq. 3 Ld = L/(1+L); Eq. 4 Ld = L (1 + L/Lwhite^2)/(1+L); Lwhite = smallest luminance mapped to pure white; Eq. 1 log-average Lbar = exp((1/N) sum log(delta + Lw)). Scaling Eq. 2 (L = a/Lbar x Lw) not read.
- sRGB (IEC 61966-2-1:1999, amd. 2003; via https://en.wikipedia.org/wiki/SRGB, VERIFIED): encode: 12.92 L for L <= 0.0031308, else 1.055 L^(1/2.4) - 0.055. Decode: V/12.92 for V <= 0.04045, else ((V+0.055)/1.055)^2.4. The standard itself not fetched.

## 10. Sea-surface albedo
- Jin et al. (2004) "A parameterization of ocean surface albedo", Geophys. Res. Lett. 31, L22301, doi:10.1029/2004GL021180 (first author Z. Jin, from memory; title, journal, DOI seen in search). Search text: albedo depends on solar zenith angle (after Payne 1972), wind speed, cloud/aerosol transmission, chlorophyll. Payne, R. E. (1972) "Albedo of the sea surface", J. Atmos. Sci. 29, 959-970 (journal from memory; title seen in search).
- The number about 0.06 at high sun: UNVERIFIED (sleet.larc.nasa.gov blocked; pure.mpg.de HTTP 403; ntrs Payne link was a signed redirect, not followed).
- Sanity from item 1: Fresnel R0 = 0.02 at normal incidence; sea albedo above R0 comes from foam and sub-surface backscatter.

## 11. Caustics
- Shah, Konttinen, Pattanaik (2007) "Caustics Mapping: An Image-Space Technique for Real-Time Caustics", IEEE TVCG 13(2), 272-280, doi:10.1109/TVCG.2007.32. pdftotext of https://faculty.digipen.edu/~gherron/references/References/LightEffects/Caustics/Caustics-Mapping.pdf . VERIFIED: flux per refractive-grid vertex Phi_i = (1/V)(N_i . L_i) (Eq. 6), V = projected visible area of the object, counted by an occlusion query; caustic map built by splatting points. Related-work text (describing beam tracing, refs [5],[17]): energy of the incident polygon is used for caustic intensity "taking into account the areas of the surface and projected polygons". No inverse-Jacobian statement.
- Guardado & Sanchez-Crespo (2004) "Rendering Water Caustics", GPU Gems ch. 2. Fetched https://developer.nvidia.com/gpugems/gpugems/part-i-natural-effects/chapter-2-rendering-water-caustics . NOT an area-ratio method: brightness = refracted-ray angle to vertical, then line-plane intercept (distance = (planeD - lineP.z)/lineN.z) and a light-map lookup. VERIFIED.
- Wyman & Davis (2006) "Interactive image-space techniques for approximating caustics", Proc. I3D 2006, pp. 153-160, doi:10.1145/1111411.1111439 (Crossref via search). Formula: UNVERIFIED (paper not read).
- Area-ratio / inverse-Jacobian irradiance: E_receiver = E_surface x dA_surface/dA_receiver = E_surface / |det(d x_receiver / d x_surface)|. This is my own statement of the standard geometry, NOT a quote from a fetched source.

## UNVERIFIED list
- Jerlov (1976) Kd(lambda) table (item 3); Solonenko & Mobley a, b tables came from a tool summary of an abstract page, spot-check them.
- Smith & Baker 1981 and Zhang 2009 b_w; Morel 1974 table (only the 500 nm value and exponent seen via IOCCG).
- Pure-water phase function 0.06225 (1 + 0.835 cos^2): source of 0.835 (normalisation checked by arithmetic only).
- Fournier-Forand (n, mu) best fit to Petzold.
- Kd = (a + bb)/mu_d as one stated formula (only c* = a + bb and "Kd depends primarily on a + bb" seen).
- Bruneton & Neyret 2008, Nishita 1993, Bucholtz 1995, Hillaire 2020 own values; ozone per-band values from Bruneton 2017 only.
- ASTM E490 / Thuillier 2003 spectral rows at 440/550/680 (only Bruneton's G173 ETR bins seen); direct vs diffuse split of G173.
- Ocean albedo 0.06 (Payne 1972, Jin 2004 numbers).
- Wyman & Davis 2006 formula; any published inverse-Jacobian statement.
- Reinhard Eq. 2 key scaling; sRGB and Schlick primary texts (Wikipedia only).
- TSI, G173 totals, E490 1366.1: search snippets only, pages not fetched.
- Citations from memory: Pope & Fry journal details, Payne journal details, Jin 2004 author list.
