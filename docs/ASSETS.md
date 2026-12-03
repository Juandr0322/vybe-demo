# Third-party assets and data

## ANSUR II anthropometric survey (2012)
- **What:** body measurements of 4,082 men and 1,986 women in the US Army, published as two CSV files.
- **Source:** https://tools.openlab.psu.edu/publicData/ANSUR_II_MALE_Public.csv and https://tools.openlab.psu.edu/publicData/ANSUR_II_FEMALE_Public.csv (Penn State OPEN Design Lab mirror of the US Army Natick Soldier RD&E Center release).
- **License:** public domain (a work of the US Government).
- **Use here:** `scripts/fit-body.mjs` fits the Quick fit model; only the fitted coefficients ship, in `data/body-coeffs.js`. The CSVs are **not** in the repo and must not be committed.
- **Caveat:** a military sample. It is not representative of US civilians (younger, fitter, ages 17–58). See `docs/body-model.md`.

## three.js r160
- **What:** 3D rendering library, plus `OrbitControls`.
- **Where:** vendored in `vendor/three/` (`three.module.js`, `OrbitControls.js`, `LICENSE`); on file:// the page loads the same version from the jsDelivr CDN.
- **License:** MIT, copyright 2010–2023 three.js authors. The license text is in `vendor/three/LICENSE`.
