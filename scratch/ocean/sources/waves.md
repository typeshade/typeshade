# Ocean wave sources (checked 2026-12-08)

Status key. VERIFIED: value seen in the text of a page or PDF fetched in this session. UNVERIFIED: not seen in fetched text. DERIVED: my own arithmetic, shown.
"Fetched" PDFs were converted with `pdftotext`. Hosts that refused the fetch (403 or no DNS): data-ww3.ifremer.fr, sleet.larc.nasa.gov, pure.mpg.de (Bouws 1985), apps.dtic.mil, erdc-library, core.ac.uk, studio.m-anage.com (redirect, not followed).
Units are SI throughout: U10 in m/s, g = 9.81 m/s^2, F in m, omega in rad/s, k in rad/m, h in m.

## 1. JONSWAP (Hasselmann et al. 1973)

Citation: Hasselmann, K. et al. (1973), "Measurements of wind-wave growth and swell decay during the Joint North Sea Wave Project (JONSWAP)", Ergänzungsheft zur Deutschen Hydrographischen Zeitschrift, Reihe A (8°), Nr. 12.
URL fetched (scanned report, OCR text layer): https://airsea.ucsd.edu/wp-content/uploads/sites/10/2019/10/Jonswap-Hasselmann1973.pdf

Formula (frequency form, f in Hz; the report writes the peak frequency as f_m):
- E(f) = alpha g^2 (2 pi)^-4 f^-5 exp(-1.25 (f_m/f)^4) gamma^r, r = exp(-(f - f_m)^2 / (2 sigma^2 f_m^2)).
- Angular form: S(omega) = alpha g^2 omega^-5 exp(-1.25 (omega_p/omega)^4) gamma^r, r = exp(-(omega - omega_p)^2 / (2 sigma^2 omega_p^2)). DERIVED from E(f) with S(omega) = E(f)/(2 pi).
- x = g X / U10^2 (dimensionless fetch). Dimensionless peak frequency: f_m U10 / g = 3.5 x^-0.33.
- alpha = 0.076 x^-0.22 = 0.076 (U10^2 / (F g))^0.22.
- omega_p = 2 pi f_m = 22 (g^2 / (U10 F))^(1/3). DERIVED: 2 pi * 3.5 = 21.99 and 22 (g/U10) x^-1/3 = 22 (g^2/(U10 F))^(1/3). The same 22 form appears in the secondary source (item 2c).
- gamma = 3.3, sigma_a = 0.07 (f <= f_m), sigma_b = 0.09 (f > f_m).

Status: VERIFIED. Quotes from the report:
- "fm = 3.5 X- O. 33 (2.4.3)" and "IY. = 0.076 ;C- . O 22 (2.4.4)" (OCR of alpha = 0.076 x^-0.22).
- "'Y = 3.3, 0'. = 9.07, O'b = 0.09. (2.4.5)" (OCR error: "9.07" is sigma_a = 0.07; the 0.07 is not legible in the OCR line. Secondary sources below give 0.07.)
- "denoting the appropriate variables by x g:1,/uio' f = jU10/g" (x = gX/U10^2, scaled with U10).
- "the velocity U 10 at 10 m height above the surface". So U10 is the wind speed at 10 m.
- Report glossary: "U10 wind velocity at 10 meters height above the sea surface".
- Fetch X is the distance along the measurement profile from shore ("fetch dependence", x = g X / U10^2); the report's own caveat: "an exponent of -0.4 is a better approximation to the average slope of our alpha distribution" and the alpha line (2.4.4) "is based on dynamical scaling considerations".
- gamma, sigma_a, sigma_b are the mean values of scattered data: "A clear trend of the shape parameters with fetch is not discernible".

Secondary corroboration (VERIFIED text):
- Arc Blanc, arXiv:2503.03326, https://arxiv.org/pdf/2503.03326 : "alpha = 0.076 (U^2/(F g))^0.22 ... gamma = 3.3 ... sigma = 0.07 omega <= omega_p, 0.09 omega > omega_p", with U in m/s and F in m.
- SIMO docs, https://sima.sintef.no/docs/latest/simo/modelling/environment/waves/Jonswap.html : "Default values: beta = 1.25, sigma_a = 0.07, sigma_b = 0.09".
- wavespectra source (raw GitHub, construct/frequency.py (wavespectra)): defaults `alpha=0.0081, gamma=3.3, sigma_a=0.07, sigma_b=0.09`. Note: its alpha default 0.0081 is the Pierson-Moskowitz constant, not the fetch-limited 0.076 x^-0.22. Sources differ on alpha: the fetch form (JONSWAP) and the fixed form (software default).

## 2. Directional spreading

### 2a. Mitsuyasu et al. 1975, cos^2s(theta/2)
Citation: Mitsuyasu, H., Tasai, F., Suhara, T., Mizuno, S., Ohkusu, M., Honda, T., Rikiishi, K. (1975), "Observations of the directional spectrum of ocean waves using a cloverleaf buoy", J. Phys. Oceanogr. 5(4), 750-760 (reference [30] of the page below).
URL fetched (secondary): Watanabe et al., arXiv:2505.13132, https://arxiv.org/pdf/2505.13132 (section 4.1).

- G(f, theta) = G0 cos^(2s(f))((theta - theta0)/2), theta0 = dominant direction.
- s(f) = s_max (f/f_p)^5 for f <= f_p; s(f) = s_max (f/f_p)^-2.5 for f > f_p. Peak frequency in that paper: f_p = (1.05 T_s)^-1.
- Normalisation: G0 = [ integral from -pi to pi of cos^(2s)((theta - theta0)/2) dtheta ]^-1. Closed form with the Gamma function: not legible in a fetched page.
- Status: VERIFIED for the s(f) shape (exponents 5 and -2.5), f_p and the numerical normalisation integral. UNVERIFIED for s_max = 11.5 (U10/c_p)^-2.5: seen only in a web search snippet, no fetched page shows it. Tried: arXiv:2505.13132 (gives s_max as a free parameter), CETN-I-28 (blocked), dtic ADA591687 (403), Goda ICCE paper (scanned, no text).
- The JONSWAP report (item 1) also states: "the directional distribution may be modeled by cos2 theta (theta_s ~ 30 deg) near the peak ... changing gradually to ... uniform half-plane radiation (theta_s ~ 43 deg) at high frequencies" and used a frequency-independent cos^2 spread for source terms.

### 2b. Hasselmann, Dunckel, Ewing 1980
Citation: Hasselmann, D. E., Dunckel, M., Ewing, J. A. (1980), "Directional wave spectra observed during JONSWAP 1973", J. Phys. Oceanogr. 10, 1264-1280 (citation from memory of the title; not seen on a fetched page).
Status: UNVERIFIED. Search snippet only gave "s = 6.97 (f/fp)^4.06" (not fetched, cut off). The wave-age term and the f > 1.05 f_p branch were not seen. Tried: arXiv:2505.13132, ICCE papers (scanned), Young et al. 1996 (blocked).
Secondary (VERIFIED): Arc Blanc (arXiv:2503.03326) says it follows "Hasselmann [28]" spreading factor s_p with a Gamma-function normalisation, but the formula text is garbled in extraction.

### 2c. Donelan, Hamilton, Hui 1985 sech^2, and Banner 1990
Citations: Donelan, M. A., Hamilton, J., Hui, W. H. (1985), "Directional spectra of wind-generated waves", Phil. Trans. R. Soc. Lond. A 315, 509-562. Banner, M. L. (1990), "Equilibrium spectra of wind waves", J. Phys. Oceanogr. 20, 966-984 (Banner citation from memory; the Arc Blanc text cites "Banner (1990)" only).
URL fetched (secondary only): https://arxiv.org/pdf/2503.03326 (Arc Blanc, eqs. 8-12). The primary papers were not reachable.

Formulas as printed there (r = omega/omega_p):
- D(omega, theta) = Q(omega) (beta/2) sech^2(beta theta), theta in [-pi, pi], measured from the wind direction.
- beta = 2.61 r^1.3 for r < 0.95 (Donelan).
- beta = 2.28 r^-1.3 for 0.95 <= r < 1.6 (Donelan).
- beta = 10^eps for r >= 1.6 (Banner), eps = -0.4 + 0.8393 exp(-0.567 ln(r^2)).
- Normalisation: integral from -pi to pi of D dtheta = 1. Q = 1 / tanh(beta pi). So D = beta sech^2(beta theta) / (2 tanh(beta pi)). DERIVED check: integral of (beta/2) sech^2(beta theta) over [-pi, pi] = tanh(beta pi).
- Arc Blanc drops r < 0.56 "as suggested by C. Horvath" (their choice, not Donelan's).
- Status: VERIFIED as printed in a secondary source. UNVERIFIED against Donelan 1985 or Banner 1990 themselves. Sources agree with the web-search summary of the same paper; no source in conflict found. Not checked: the Caudal and Hauser (1996) wavenumber form (search snippet only: beta = 2.28 (k/kp)^-0.65).
- The wavy documentation page (https://wavebitscientific.github.io/wavy/proc/donelanhamiltonhuidirectionalspreading.html) confirms only "Includes the high-frequency form for beta_s found by Banner (1990)", with no formula.

## 3. Finite depth

Source URL fetched: https://en.wikipedia.org/wiki/Dispersion_(water_waves) . Status: VERIFIED.
- omega^2 = g k tanh(k h). Quote: "The article gives omega^2 = gk tanh(kh)".
- Group velocity: c_g = d omega / d k = 0.5 c_p (1 + 2 k h / sinh(2 k h)), c_p = omega / k. Deep water: c_g = c_p / 2. Shallow water: c_g = c_p.

TMA spectrum (Bouws, Günther, Rosenthal, Vincent 1985): "Similarity of the wind wave spectrum in finite depth water: 1. Spectral form", J. Geophys. Res. 90(C1), 975-986 (citation as printed in the scientimate reference list, https://scientimate.readthedocs.io/en/stable/python_functions/water_wave_properties/tmapsd.html). The paper PDF was not reachable (pure.mpg.de refused).
- S_TMA(omega) = S_JONSWAP(omega) Phi(omega, h). VERIFIED text: "The TMA spectrum is the product of the JONSWAP spectrum and the Kitaigorodskii Depth Attenuation function" (https://www.mdpi.com/2073-4441/12/7/1873/htm).
- Kitaigorodskii et al. 1975, "On Phillips' theory of equilibrium range in the spectra of wind-generated gravity waves", J. Phys. Oceanogr. 5(3), 410-420 (citation as printed in the scientimate page).
- Exact Phi, as implemented in wavespectra (raw GitHub construct/frequency.py (wavespectra), function `tma`, docstring cites Bouws et al. 1985): Phi = tanh(k h)^2 / (1 + 2 k h / sinh(2 k h)), with k from the linear dispersion relation. Status: seen in code only, not in the Kitaigorodskii or Bouws text. Mark as UNVERIFIED against the papers.
- Thompson & Vincent 1983 approximation: with omega_h = omega sqrt(h/g), Phi ~ 0.5 omega_h^2 for omega_h <= 1; Phi ~ 1 - 0.5 (2 - omega_h)^2 for 1 < omega_h < 2; Phi = 1 for omega_h >= 2. Status: UNVERIFIED. The Aeolus Ocean paper (arXiv:2307.06688, eq. 8) prints a two-branch form "..., omega_h <= 1" and "1 - (2 - omega_h)^..., omega_h > 1", but the pdftotext output lost the first branch and the factor 0.5. Search snippets cite "Thompson and Vincent, 1983; Bergdahl, 2009" for this approximation, not fetched. The Coastal Engineering Manual page (https://coastalengineeringmanual.tpub.com/Part-II-Chap1/Part-II-Chap10097.htm) cites only "Thompson and Vincent 1985" for a Hs/Hm0 figure, a different topic.

## 4. Shoaling and depth-limited breaking

Shoaling:
- Ks = H / H0 = sqrt(c_g0 / c_g). Status: UNVERIFIED as text (no fetched page printed it). DERIVED from energy-flux conservation E c_g = const with E proportional to H^2 (constant ray spacing).
- VERIFIED (https://en.wikipedia.org/wiki/Wave_shoaling): "H = K_S H0 ... K_S depends on the local water depth h and the wave frequency f"; Green's law, "H h^(1/4) = constant" for depth less than 1/20 of the local wavelength.

Breaking criteria:
- Miche (1944): Hb/L <= 0.142 tanh(2 pi h_b / L), equivalently k Hb <= 0.88 tanh(k h_b). Deep water limit H/L = 0.142. Shallow limit H/h = 0.88. VERIFIED, https://en.wikipedia.org/wiki/Miche_criterion . Also https://geo.libretexts.org/Bookshelves/Oceanography/Coastal_Dynamics_(Bosboom_and_Stive)/05%3A_Coastal_hydrodynamics/5.02%3A_Wave_transformation/5.2.5%3A_Wave_breaking : "[H/L]max = 0.142 tanh(kh)".
- Solitary-wave value H/h = 0.78: VERIFIED as a number ("Solitary wave theory gives a slightly different value gamma ~ 0.78", same Bosboom and Stive page). That page does not name McCowan. The attribution "McCowan 1894" is UNVERIFIED (search snippet only: "A solitary-wave analysis gives a limit of H/h ~ 0.78"). Citation to confirm: McCowan, J. (1894), "On the highest wave of permanent type", Phil. Mag. 38, 351-358.
- Battjes & Janssen (1978), "Energy loss and set-up due to breaking of random waves", Proc. 16th ICCE, 570-587. VERIFIED (coastalwiki, https://www.coastalwiki.org/traits/Breaker_index): H_m = (0.88/k) tanh(gamma k h / 0.88), eq. A5. Gamma values: VERIFIED on the Bosboom and Stive page: "gamma rises from about 0.6 to 0.8 for spilling breakers to 0.8 to 1.2 for plunging breakers, with an average near 0.8". Note gamma here is the saturation parameter, a different quantity from the regular-wave breaker index (coastalwiki).
- Thornton & Guza (1983), "Transformation of wave height distribution", J. Geophys. Res. 88(C10), 5925-5938. Status: PARTIAL. VERIFIED only that their weighted Rayleigh model "used gamma = 0.42, n = {2, 4}" (Frazer Beach paper text, arXiv:1904.06821, https://arxiv.org/pdf/1904.06821 ; there gamma is the wave-height-to-depth ratio, H = gamma h). A saturated-zone statement "Hrms = 0.42 h" was not seen; do not quote it as the paper's equation. A second source (search snippet) lists TG constants 0.34, 0.32 and 0.42, so 0.42 is one variant.
- Weggel (1972): UNVERIFIED. Only a snippet: "a breaker index of 0.78 in transitional water of constant depth". Not fetched.

## 5. Hs and fully developed sea

- Hs = Hm0 = 4 sqrt(m0), "four times the standard deviation of the surface elevation". VERIFIED, https://en.wikipedia.org/wiki/Significant_wave_height .
- The factor 4.004: VERIFIED. Bosboom and Stive, Table 3.1 (https://geo.libretexts.org/Bookshelves/Oceanography/Coastal_Dynamics_(Bosboom_and_Stive)/03%3A_Ocean_waves/3.04%3A_Short-term_wave_statistics/3.4.4%3A_Short-term_wave_height_distribution): H1/3 = 4.004 sqrt(m0) (narrow band, Rayleigh), Hrms = 2 sqrt(2) sqrt(m0), Hrms/Hs = 0.707. The page text also contains a typo near this table; use the table value. 4.004 = 1.416 * 2 sqrt(2) = 1.416 * 2.828.
- Pierson-Moskowitz (1964), "A proposed spectral form for fully developed wind seas based on the similarity theory of S. A. Kitaigorodskii", J. Geophys. Res. 69(24), 5181-5190 (citation as given in search results; paper not fetched). VERIFIED values from Stewart, Introduction to Physical Oceanography, sec. 16.4 (https://geo.libretexts.org/Bookshelves/Oceanography/Introduction_to_Physical_Oceanography_(Stewart)/16:_Ocean_Waves/16.4:_Ocean-Wave_Spectra):
  - S(omega) = alpha g^2 omega^-5 exp(-beta (omega_0/omega)^4), alpha = 8.1e-3, beta = 0.74, omega_0 = g / U19.5.
  - U19.5 is the speed "at 19.5 m, the height of the anemometers on the weather ships". U19.5 = 1.026 U10 (near-neutral, drag coefficient 1.3e-3).
  - H1/3 = 0.21 U19.5^2 / g ~ 0.22 U10^2 / g.
- DERIVED coefficients with g = 9.81: 0.21/g = 0.0214 s^2/m, 0.22/g = 0.0224 s^2/m. The suggested "Hs = 0.0246 U10^2" is NOT supported: UNVERIFIED and about 10 percent above 0.22/g. (Hs = 0.0246 U10^2 would equal 0.241 U10^2/g.)
- DERIVED consistency: omega_p = omega_0 (4 beta / 5)^(1/4) = 0.877 g/U19.5 = 0.855 g/U10. The Aeolus paper (arXiv:2307.06688) prints "omega_p ~ 0.855 g/U" for a 10 m wind (secondary).
- Alves, Banner & Young (2003), "Revisiting the Pierson-Moskowitz asymptotic limits for fully developed wind waves", J. Phys. Oceanogr. (title seen in Wikipedia's reference list and search results; contents not read). It questions the PM limits.

## 6. Cox & Munk 1954 mean square slope

Citations: Cox, C., Munk, W. (1954), "Measurement of the roughness of the sea surface from photographs of the sun's glitter", J. Opt. Soc. Am. 44(11), 838-850. Also Cox & Munk (1954b) Bull. Scripps Inst. Oceanogr. 6(9) (not read).
URL fetched (original paper, OCR text layer): https://userpages.umbc.edu/~martins/phys650/Cox%20and%20Munk%20Glint%20paper.pdf
Status: VERIFIED against the original. Section 6.3: "recorded at 41 feet above sea level. The regression lines ... have been computed by the method of least squares". W in m/s at 41 ft = 12.5 m.

| Surface | Component | Formula (W in m/s at 12.5 m) | Std dev |
|---|---|---|---|
| clean | crosswind | 0.003 + 1.92e-3 W | +-0.002 |
| clean | upwind | 0.000 + 3.16e-3 W | +-0.004 |
| clean | total | 0.003 + 5.12e-3 W | +-0.004 |
| slick | crosswind | 0.003 + 0.84e-3 W | +-0.002 |
| slick | upwind | 0.005 + 0.78e-3 W | +-0.002 |
| slick | total | 0.008 + 1.56e-3 W | +-0.004 |

OCR renders these as "o-,,2 =0.003+1.92X 10<WL0.002", "o-)2 =0.000+3.16X 10'W4-0.004", "0.003+5.12X 10`W4-0.004", "0.008+ 1.56X 10-3Wh40.004". Correlation r = 0.956, 0.945, 0.986 (clean), 0.78, 0.70, 0.77 (slick). The two are the same fits as the user's values. Notes:
- Clean-water data reach about 14 m/s, slick data about 10 m/s (Hwang 2022, below). Slick sets cover 1.6 to 10.6 m/s (search snippet, UNVERIFIED).
- The paper's slick fit text: "In the presence of slicks the scatter of points is too great to evaluate the dependence on wind speed" for the skewness coefficients. For MSS it gives the regression above.
- 12.5 m to 10 m conversion: factor 0.98 on wind speed (log profile), stated in arXiv:2210.05456 (https://arxiv.org/pdf/2210.05456), which also prints mu = 3.16e-3 U12.5 and mc = 3e-3 + 1.92e-3 U12.5 and says wind was "at 12.5 meters above the surface" for "1-14 m/s". VERIFIED.
- Bréon & Henriot (2006) confirmation: VERIFIED as a statement in arXiv:2210.05456: "the CM results were confirmed by Breon and Henriot (2006) using wave-slope probabilities, retrieved from satellite observations". Hwang (below): the spaceborne optical data "are essentially the same as the C54 clean water results". Bréon, F.-M., Henriot, N. (2006), "Spaceborne observations of ocean glint reflectance and modeling of wave slope distributions", J. Geophys. Res. 111, C06005 (volume from memory; not seen).
- Counter-statement: Hwang says "the C54 clean water data may not represent the true optical limit of the ocean surface roughness", and Wentz (1976) concludes C54 clean data are a lower bound (same Hwang text).

Wavenumber range included:
- No explicit wavenumber cutoff for the clean surface was found. The paper says only that the observer's averaging area must be larger than "the wavelength of the longest ocean swell present", and that individual glitters are "too small to be resolved on the aerial photographs".
- Hwang, P. A. (2022/2023 preprint), "Ocean surface roughness from satellite observations and spectrum modeling of wind waves", arXiv:2204.11591 (https://arxiv.org/pdf/2204.11591): MSS "is mainly contributed by short surface waves because of the k^2 weighting". For the slick data: the artificial slick "suppresses short waves, which are estimated to be less than about 0.3 m in wavelength, and the measured surface roughness is the lowpass MSS ... with an upper cutoff wave number ku about 20 rad/m". VERIFIED text. Convert: 20 rad/m is a wavelength of 2 pi / 20 = 0.31 m (DERIVED).
- The paper's lower wavenumber end ("long gravity waves contribute a minor part") was not found as a sentence. UNVERIFIED.

## 7. Whitecap coverage W(U10)

W is a fraction (0 to 1) unless marked percent. U10 in m/s. Values for U10 = 8, 12, 15, 20 m/s computed with Python (DERIVED); Range column is the validity stated in the fetched source.

Sources and status:
- Monahan & O'Muircheartaigh (1980), "Optimal power-law description of oceanic whitecap coverage dependence on wind speed", J. Phys. Oceanogr. 10(12), 2094-2099. W = 3.84e-6 U10^3.41. VERIFIED in Albert et al. (2016), Atmos. Chem. Phys. 16, 13725-13751, https://acp.copernicus.org/articles/16/13725/2016/acp-16-13725-2016.pdf , eq. 3: "W(U10) = 3.84 x 10^-6 U10^3.41". Also in Tessendorf, Reinhard, Gao (2023), "Whitecap phenomenology for ocean surface simulation", eq. 14 (https://jtessen.people.clemson.edu/reports/papers_files/whitecap_fraction.pdf). Range: built from Monahan (1971) and Toba & Chaen (1973) data; "Most of the wind speed values ... are up to 12 m/s with only 10 % of the data points for winds up to 17 m/s. The range of SST is from 17 to 31 C." "regionally specific" (Albert). A least-squares fit of the same data gives 2.95e-6 U^3.52 (search snippet, UNVERIFIED).
- Monahan (1971), "Oceanic whitecaps", J. Phys. Oceanogr. 1, 139-144. Seen in the PMC table at https://pmc.ncbi.nlm.nih.gov/articles/PMC6209970 : "W = 1.35e-3 U10^3.4, W expressed as a percentage ... U > 7 m/s". As a fraction: 1.35e-5 U10^3.4. Status: VERIFIED as printed there; the 1971 paper itself was not read. The same table lists a "Monahan et al." fit W = 4.5e-6 U10^3.31 (no range given).
- Callaghan et al. (2008), "Relationship of oceanic whitecap coverage to wind speed and wind history", Geophys. Res. Lett. (title from search results). VERIFIED as printed in Albert et al. 2016 eq. 2: W = 3.18e-3 (U10 - 3.70)^3 for 3.70 < U10 <= 11.25 m/s, and W = 4.82e-4 (U10 + 1.98)^3 for 9.25 < U10 <= 23.09 m/s. Search snippet: the branches meet at 10.18 m/s (UNVERIFIED, not seen on a page). Units: Albert prints "where W is expressed in percent" only after its own eq. 1; for eq. 2 the unit is not stated in fetched text. The numbers only make sense as percent (5.1 at 20 m/s), so units are INFERRED percent. The Callaghan 2008 paper PDF was blocked (ifremer 403).
- Stramska & Petelski (2003), "Observations of oceanic whitecaps in the north polar waters of the Atlantic", J. Geophys. Res. 108(C3). Seen in PMC6209970: W = a (U10 - b)^3, all data 4.18e-5 (U10 - 4.93)^3; developed sea 5.0e-5 (U10 - 4.47)^3; undeveloped sea 8.75e-5 (U10 - 6.33)^3. No range or unit stated there. Units INFERRED as fraction (the percent reading gives 0.001 percent at 12 m/s). Albert 2016 also cites "6.33 (Stramska and Petelski, 2003)" as an inception threshold wind speed. The original paper was not fetched.
- Wu: PMC6209970 prints "Wu (1988): W = 1.7e-6 U10^3.75" with no range. Search snippets attribute the 3.75 exponent to Wu (1979) energy-flux reasoning; the table above says 1988. Sources disagree on the year. Wu (1979) paper not fetched. UNVERIFIED for 1979. Albert 2016 cites "Wu, 1988" together with Stramska & Petelski for wind-history effects.
- Albert et al. (2016), satellite fit (optional): W10 = 4.6e-3 U10^2.26 percent and W37 = 3.97e-2 U10^1.59 percent for 2 < U10 <= 20 m/s (eq. 1; VERIFIED).

W at U10 (fractions; Callaghan and Albert in percent as printed):

| Relation | 8 | 12 | 15 | 20 |
|---|---|---|---|---|
| MOM80 3.84e-6 U^3.41 | 0.00461 | 0.0184 | 0.0393 | 0.105 |
| Monahan 1971 1.35e-5 U^3.4 | 0.0159 | 0.0630 | 0.135 | 0.358 |
| Callaghan 2008 branch 1 (percent, 3.70 < U <= 11.25) | 0.253 | out of range | out of range | out of range |
| Callaghan 2008 branch 2 (percent, 9.25 < U <= 23.09) | out of range | 1.32 | 2.36 | 5.12 |
| Callaghan 2008 as fraction (inferred percent / 100) | 0.00253 | 0.0132 | 0.0236 | 0.0512 |
| Stramska & Petelski all | 0.00121 | 0.0148 | 0.0427 | 0.143 |
| Stramska & Petelski developed | 0.00220 | 0.0214 | 0.0584 | 0.187 |
| Stramska & Petelski undeveloped | 0.000408 | 0.0160 | 0.0570 | 0.224 |
| Wu 1.7e-6 U^3.75 | 0.00414 | 0.0189 | 0.0437 | 0.129 |
| Albert W10 (percent) | 0.506 | 1.26 | 2.09 | 4.01 |

Caution: Monahan 1971 at 20 m/s gives 36 percent, far above the other fits; the PMC unit note (percent) was taken as printed.

## 8. Whitecap foam persistence

- Monahan & O'Muircheartaigh constant: "MOM80 had used a constant value for the timescale tau = 3.53 s" (Albert et al. 2016, https://acp.copernicus.org/articles/16/13725/2016/acp-16-13725-2016.pdf , after eq. 4). VERIFIED. Used in the Monahan et al. 1986 spray source function dF/dr = (W/tau) dE/dr. Whether tau is an e-folding time in MOM80/1986: not stated in the fetched text; UNVERIFIED.
- Callaghan, A. H., Deane, G. B., Stokes, M. D., Ward, B. (2012), "Observed variation in the decay time of oceanic whitecap foam", J. Geophys. Res. (author list and volume not seen; only the title and abstract). URL fetched (abstract): https://research.universityofgalway.ie/en/publications/observed-variation-in-the-decay-time-of-oceanic-whitecap-foam-6/ . VERIFIED quotes:
  - "Whitecap foam decay times for individual events varied between 0.2 s to 10.4 s across the entire data set."
  - Effective decay time (area-weighted mean decay time) "varied by a factor of 3.4 between 1.4 s and 4.8 s".
  - "For a given whitecap size within each observation period, the decay times varied between a factor of 2 and 5."
  - "A systematic positive correlation between whitecap foam decay time and maximum whitecap foam patch area was found for each observation period."
  - Largest variation "during unsteady environmental forcing conditions". Data: 552 breaking waves, 3 to 6 frames/s, 10 days in 2008, four observation periods.
  - The abstract does not define "stage A" or "stage B" and gives no e-folding wording. Search snippet from a related conference abstract, "decay constants ranging from 0.5 to 8 seconds" (UNVERIFIED, not fetched).
- Stage A (active, young, bubble plume) vs stage B (residual or passive foam): only the general statement is VERIFIED, in Hwang, arXiv:1906.11202 (https://arxiv.org/pdf/1906.11202): "several whitecap analyses separate the active and passive stages of the surface foam (e.g., Ross and Cardone 1974; Kleiss and Melville 2010)". No decay time for each stage was found.
- Monahan & Zietlow (1969), laboratory foam decay: UNVERIFIED, not found. Search did not return the paper or a quote.
- For simulation use: Tessendorf, Reinhard, Gao (2023) draw a foam half-life T from 4.0 to 8.0 s in simulation tests (Table 1, same whitecap_fraction.pdf, VERIFIED text). This is a model parameter, not a measurement.

## 9. Foam reflectance

- Moore, Voss, Gordon (1998), "Spectral reflectance of whitecaps: instrumentation, calibration, and performance in coastal waters", J. Atmos. Oceanic Technol. 15, 496-509. URL fetched (PDF text): https://web3.physics.miami.edu/~voss/ken/RefPapers/030_MVG_JAOT_1998.pdf . VERIFIED quotes:
  - "Previous authors have used a wavelength-independent foam reflectance of 50%-100% (Payne 1972; Gordon and Jacobs 1977; Maul and Gordon 1975)".
  - "Whitlock's laboratory experiments showed a decrease in reflectance with increasing wavelength beyond approximately 0.8 [um]."
  - "Frouin reported a much larger decrease ... a 40% decrease at 0.87 [um], 50% at 1.02 [um], and 95% at 1.65 [um] relative to the reflectance at 440 nm."
  - "Koepke (1984) established an efficiency factor that accounts for the diminishing reflectance and increase in area of the whitecap as it ages, thus providing a smaller augmentation effect than that of other studies."
  - The same paper's abstract: "the spectral reflectance values tend to equalize with higher reflecting foam from thicker foam layers" in the visible.
- Whitlock, Bartlett, Gurganus (1982), "Sea foam reflectance and influence on optimum wavelength for remote sensing of ocean aerosols", Geophys. Res. Lett. 9, 719-722 (citation from search snippet). Visible reflectance ~55 percent for thick foam: UNVERIFIED. Seen only in a web search summary, not on a fetched page. Tried: the NASA ocean color whitecap page (redirected, not followed), Frouin and Iacobellis 2001 PDF (scanned, no text), Frontiers 2019 (blocked).
- Koepke (1984), "Effective reflectance of oceanic whitecaps", Appl. Opt. 23, 1816-1824. Effective reflectance 0.22 (efficiency factor about 0.4): UNVERIFIED. The 0.22 +- 0.11 figure and the "22 percent" NASA usage appear only in search summaries. The factor 0.4 was not seen anywhere. The efficiency-factor concept is VERIFIED (Moore et al. above).
- Frouin, Schwindling, Deschamps (1996), "Spectral reflectance of sea foam in the visible and near-infrared: in situ measurements and remote sensing implications", J. Geophys. Res. 101(C6), 14361-14371. Near-infrared decrease relative to 440 nm: 40 percent at 0.87 um, 50 percent at 1.02 um, 95 percent at 1.65 um. VERIFIED second-hand (Moore et al. 1998 above). Visible-band absolute values from Frouin 1996: not found, UNVERIFIED. A search snippet says Frouin's decrease is "about 35% at 865 nm" in NASA processing: conflicts with 40% at 0.87 um; both are second-hand, the NASA page was not read.

## 10. Breaking onset geometry

- Tessendorf, J. (2001), "Simulating ocean water", SIGGRAPH course notes. Fetched copy is the 1999-2004 revision: https://jtessen.people.clemson.edu/reports/papers_files/coursenotes2004.pdf (section 4.6 "Choppy waves"). The 2001 edition itself was not fetched, so wording may differ. VERIFIED text of the 1999-2004 revision:
  - Displacement: D(x, t) = sum over k of (-i k/|k|) h~(k, t) exp(i k . x) (eq. 44). Surface point x + lambda D(x, t), height h(x).
  - Jacobian: J(x) = Jxx Jyy - Jxy Jyx (eq. 45) with Jxx = 1 + lambda dDx/dx, Jyy = 1 + lambda dDy/dy, and the off-diagonals from the other derivatives. "When the displacement is zero, the Jacobian is 1."
  - Folding: "The criterion for folding that J < 0 means that J- < 0 and J+ > 0. So the minimum eigenvalue is the actual signal of the onset of folding." J+- = 0.5 (Jxx + Jyy) +- 0.5 sqrt((Jxx - Jyy)^2 + 4 Jxy^2). (Jxy = Jyx by construction.) Foam or spray may be produced where the surface "passes through itself". The text says "a simple and quick test is needed for deciding that the effect is taking place", and gives J < 0. Companion: Tessendorf, Reinhard, Gao (2023) threshold the minimum eigenvalue at a user-chosen lambda_T, set from the CDF to match W (Algorithm 1, VERIFIED).
- Limiting Stokes wave: https://en.wikipedia.org/wiki/Stokes_wave . VERIFIED: "The maximum wave steepness ... is H / lambda = 0.1410633 +- 4e-7" (about one seventh); "the highest waves have a sharp crest with an angle of 120 deg"; "An accurate estimate of the highest wave steepness in deep water (H / lambda ~ 0.142) was already made in 1893 [Michell]". The value ak = 0.443: NOT seen on the page (it is a first-order amplitude quantity: the page says Schwartz found the first-order amplitude peaks before the wave height does). UNVERIFIED. Note: 1/7 = 0.1429 and Michell 0.142 differ slightly from 0.1410633. Sources: pi * 0.1410633 = 0.4432 (DERIVED: ka = pi H/lambda if H = 2a, giving 0.443, matching the user's number, but only as an arithmetic coincidence of the definition; the page warns that ka is not monotonic up to the highest wave).
- Dynamic criterion, downward acceleration -g/2 (Longuet-Higgins 1969, "On wave breaking and the equilibrium spectrum of wind-generated waves", Proc. R. Soc. A 310, 151-159, citation from memory): UNVERIFIED. Only a search summary: "breaking tends to occur when the vertical acceleration approaches the limiting value of g/2", reasoned from the 120 deg crest, and "Another source attributes this observation to Longuet-Higgins 1985"; also "Phillips (1958) proposed a limit of g". Not fetched on a page.
- Kinematic criterion: VERIFIED as an idea on https://en.wikipedia.org/wiki/Miche_criterion : the particle velocity at the crest "cannot be larger than the celerity of the wave, c"; breaking is expected "when this ratio approaches unity". Search summary lists u/c >= 1 (crest particle speed over phase speed); a threshold of exactly 1 versus 0.85 or similar for onset: not verified.
- Local-slope criterion: no fetched source gives a slope threshold. UNVERIFIED.

## 11. Deep and shallow limits

VERIFIED, https://en.wikipedia.org/wiki/Dispersion_(water_waves) : "Deep water corresponds with water depths larger than half the wavelength" (h > L/2). Shallow water: "wavelengths larger than twenty times the water depth" (h < L/20). Group velocity c_g = c_p / 2 in deep water, c_g = c_p in shallow water. The L/20 limit for Green's law also VERIFIED at the Wave shoaling page (item 4).

## UNVERIFIED list

1. Mitsuyasu s_max = 11.5 (U10/c_p)^-2.5 (2a).
2. Closed Gamma-function normalisation of cos^2s (2a).
3. Hasselmann, Dunckel, Ewing 1980: s = 6.97 (f/fp)^4.06 and its full form (2b).
4. Donelan 1985 and Banner 1990 in the primary papers (2c). Only the secondary text (Arc Blanc) was seen.
5. Exact Kitaigorodskii Phi in Kitaigorodskii 1975 and Bouws 1985 (3). The expression was seen only in code.
6. Thompson and Vincent approximation coefficients (3).
7. Ks = sqrt(cg0/cg) as printed text (4). Derived only.
8. McCowan 1894 attribution of 0.78 (4). The number 0.78 is verified, the name is not.
9. Thornton and Guza "Hrms = 0.42 h" form (4). Only gamma = 0.42 in the weighted Rayleigh model was seen.
10. Weggel 1972 values (4).
11. Hs = 0.0246 U10^2: unsupported (5). Verified values are 0.21 U19.5^2/g and 0.22 U10^2/g.
12. Cox-Munk: the lower wavenumber bound or "long gravity waves minor" statement (6). The slick cutoff 20 rad/m is verified.
13. Callaghan 2008 units, branch crossover 10.18 m/s, and its primary paper (7).
14. Stramska and Petelski 2003 units and ranges, Wu 1979 year versus 1988, Monahan 1971 primary paper (7).
15. Monahan and Zietlow 1969 decay (8). Stage A and stage B decay times (8). Whether 3.53 s is an e-folding time (8).
16. Whitlock 1982 visible reflectance 55 percent, Koepke 0.22 and 0.4, Frouin 1996 absolute visible values (9).
17. Longuet-Higgins -g/2 as a primary statement, the kinematic threshold value, any local-slope threshold (10).
18. ak = 0.443 on a fetched page (10).
19. Tessendorf 2001 edition itself (the 1999-2004 revision was read).
