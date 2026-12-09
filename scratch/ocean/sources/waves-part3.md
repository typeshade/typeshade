# Sources read in part 3 (2026-12-09)

"Read" means a sub-agent saw the value in the text of a fetched page. Status words: read primary, read secondary, not reachable.

## Spreading function

| Item | Value | Page read | Status |
| --- | --- | --- | --- |
| Donelan, Hamilton and Hui 1985, Phil. Trans. R. Soc. A 315:509-562 | the paper itself | Ifremer BIB PDF returned HTTP 403 | not reachable |
| Banner 1990, J. Phys. Oceanogr. 20:966-984 | the paper itself | AMS PDF returned HTTP 403 | not reachable |
| D = 0.5 beta sech^2(beta theta), normalisation 1/tanh(beta pi) | eqs (8) and (12) | Arc Blanc, arXiv:2503.03326, section 3.1.2, https://arxiv.org/pdf/2503.03326 | read secondary |
| beta = 2.61 r^1.3 (r < 0.95); 2.28 r^-1.3 (0.95 <= r < 1.6); 10^eps (r >= 1.6) | eqs (9), (10): eps = 0.8393 exp(-0.567 ln(r^2)) - 0.4 | the same | read secondary |
| the same three ranges and the Banner branch `10.^(-0.4+0.8393*exp(-0.567*log(wn.^2)))` | WAFO `spreading.m` | https://github.com/wafo-project/wafo/blob/master/wafo/spec/spreading.m, through a fetch summary | read secondary, second source; agrees with the first |
| Range of the Donelan data | f/fp up to about 1.6; Banner argued beta does not stay constant above it | search snippets of secondary papers | not read in full |
| Elfouhaily et al. 1997, JGR 102(C7):15781-15796, eq (57): Delta(k) = tanh(a0 + ap (c/cp)^2.5 + am (cm/c)^2.5), a0 = ln2/4, cm = 0.23 m/s | the form | https://archimer.ifremer.fr/doc/00091/20226/17877.pdf, OCR text | read primary, OCR noisy; ap and am not legible |

Checks made here, not read: both secondary sources print the exponent as ln(r^2), not (ln r)^2. With ln(r^2) the Banner branch gives 1.24 at r = 1.6, and the Donelan branch gives 2.28 x 1.6^-1.3 = 1.24. With (ln r)^2 it would give 2.19, a jump. The continuity supports the ln(r^2) reading.
Disagreement between the sources: WAFO cites Donelan 1985 as "Vol A315, pp 387-407". The pages 509-562 come from the brief. Not resolved. No effect on the formula.

## Skewness, kurtosis and slope statistics

| Item | Value | Page read | Status |
| --- | --- | --- | --- |
| Longuet-Higgins 1963; Forristall 2000; Cox and Munk 1954 (original) | the papers | data-ww3.ifremer.fr PDFs returned HTTP 403 | not reachable |
| Skewness S = 3<zeta1^2 zeta2>, of first order in steepness; kurtosis K raw, (K-3)/24 in eq 3.1, so excess = K - 3; "typical nonlinear irregular sea": S = 0.30, K = 3.1; target S = 0.2, K = 3.0; steepness eps = kp Hm0 / 2 = 0.10 to 0.20 | Cambridge core-reader page of a JFM paper on the nonlinear Gaussian model; title and authors not seen (first 100000 of 165463 characters read) | https://www.cambridge.org/core/product/393397D904CC892AE4301D661110B9AE/core-reader | read secondary; source not identified |
| Gram-Charlier form of the slope density (eq 9); Cox-Munk kurtosis C40 0.23, C22 0.12, C04 0.40 (paper's notation, "a very coarse estimation"); Bréon and Henriot C40 0.4, C22 0.12, C04 0.3 | as quoted | arXiv:2210.05456, https://arxiv.org/pdf/2210.05456 | read secondary |
| IASI fits, wind 12 m/s: C12 -0.11, C30 -0.39, C40 0.00; 8 m/s: C12 -0.03, C30 -0.12, C40 0.32; mss at 10 m/s: 3.23e-2 upwind, 2.20e-2 crosswind | Table 1 | the same | read secondary; the paper puts x upwind, so C12 and C30 are the along-wind skewness terms |
| Tessendorf, Simulating Ocean Water, 2004 notes, section 4.6: choppy waves are "sharply peaked at their tops, and flattened at the bottoms"; the notes give no skewness number | text | https://jtessen.people.clemson.edu/reports/papers_files/coursenotes2004.pdf | read primary |
| A Gaussian linear surface has skewness 0 and excess kurtosis 0 | not stated on a page read | | statistics, not a source |
