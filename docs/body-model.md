# Quick fit body model

The Quick fit path asks for height, weight, the department the shopper usually buys from and (optionally) an age range, plus two shape pickers. It turns those into the six measurements the app uses (plus thigh), each with a ± range. In the app the wording is: **"Estimated from people with your height and weight. You can refine any number."** Every number is tagged "estimated" until the shopper types their own, which is then tagged "measured" and never changed.

- Fit script: `scripts/fit-body.mjs` (Node, no dependencies). Run: `node scripts/fit-body.mjs <folder with the two ANSUR II CSVs>`.
- Output: `data/body-coeffs.js` (`Vybe.bodyCoeffs`), generated, do not edit by hand.
- Estimator: `js/body-estimate.js` (`Vybe.bodyEstimate.estimate`), pure; tests in `tests/body.test.mjs`.

## Data
ANSUR II public release (US Army, 2012; public domain), from https://tools.openlab.psu.edu/publicData/ (see `docs/ASSETS.md`). The CSVs stay outside the repo.

| | Rows used | Age range | Mean age |
|---|---|---|---|
| Men (`ANSUR_II_MALE_Public.csv`) | 4,082 | 17–58 | 30.2 |
| Women (`ANSUR_II_FEMALE_Public.csv`) | 1,986 | 17–58 | 28.9 |

No rows were dropped (every row has every column used). Headers are lowercased because the two files differ in case (`subjectid` vs `SubjectId`), and the files are read as latin-1 (the male file has one line with a non-ASCII character; all needed columns are plain numbers).

**Units, checked by the script against the data (it aborts if they look wrong):** lengths are in mm (median stature 1,755 mm men / 1,626 mm women) and `weightkg` is kg × 10 (median 846 / 668). Both are converted to cm and kg.

## Column mapping
| App key | ANSUR II column | Note |
|---|---|---|
| height (input) | `stature` | mm → cm |
| weight (input) | `weightkg` | kg × 10 → kg |
| age (input) | `age` | years |
| chest | `chestcircumference` | at nipple / bust-point level |
| waist | `waistcircumference` | **at the navel (omphalion)**, not the natural (narrowest) waist that size charts use. See limitations. |
| hip | `buttockcircumference` | maximum buttock circumference |
| shoulder | `biacromialbreadth` | straight distance acromion to acromion. Sample means 41.6 cm (men) / 36.5 cm (women) sit at the scale of the app's shoulder (TEST_SHOPPER 42 cm at 170 cm; MEAS 36–54). `bideltoidbreadth` (across the deltoid muscles: 51 cm men, 45 cm women) is much wider than that, so it was not used. |
| inseam | `crotchheight` | floor to crotch, standing, used as inseam **with no offset**. It reads somewhat longer than a garment inseam. |
| thigh | `thighcircumference` | upper thigh at the gluteal furrow. Not in the app's MEAS list; clamped to 40–85 cm. |

## Method
For each sex separately, each target is fitted by ordinary least squares on

`[1, height cm, weight kg, BMI, age years]`

- Height and weight carry most of the information. BMI (`weight / height²`) lets girth grow faster than linearly with weight at a fixed height (a short heavy person is broader than a straight line in weight predicts), and it is cheap to explain. Age captures the slow shift of weight from limbs to trunk.
- Five numbers per target, so the model cannot overfit 2,000–4,000 people; the CV RMSE below is within 0.01 cm of the training residual SD.
- Each target stores its coefficients and its residual SD (the "±").
- The script also stores the correlation of the residuals between targets (`residualCorr`). The estimator uses it in two places: (1) the stomach picker's side effect on chest and hips, and (2) keeping the other numbers consistent when the shopper types one they know.

Solved by Gaussian elimination on standardized columns (numerically stable), then mapped back to raw units.

## 5-fold cross-validation
Deterministic shuffle, 5 folds, errors in cm on the held-out fold. "SD in sample" is the spread before using height and weight, for comparison.

| Sex | Target | n | Mean (cm) | SD in sample | Residual SD | CV MAE | CV RMSE |
|---|---|---|---|---|---|---|---|
| men | chest | 4082 | 105.87 | 8.74 | 3.06 | 2.41 | 3.06 |
| men | waist | 4082 | 94.06 | 11.17 | 4.05 | 3.21 | 4.05 |
| men | hip | 4082 | 101.95 | 7.67 | 2.56 | 2.02 | 2.57 |
| men | shoulder | 4082 | 41.57 | 1.92 | 1.44 | 1.13 | 1.44 |
| men | inseam | 4082 | 84.59 | 4.65 | 2.34 | 1.84 | 2.34 |
| men | thigh | 4082 | 62.51 | 5.85 | 2.11 | 1.66 | 2.11 |
| women | chest | 1986 | 94.69 | 8.27 | 4.12 | 3.26 | 4.13 |
| women | waist | 1986 | 86.09 | 9.99 | 4.74 | 3.71 | 4.74 |
| women | hip | 1986 | 102.12 | 7.59 | 2.91 | 2.29 | 2.91 |
| women | shoulder | 1986 | 36.53 | 1.83 | 1.46 | 1.14 | 1.47 |
| women | inseam | 1986 | 78.23 | 4.46 | 2.33 | 1.88 | 2.34 |
| women | thigh | 1986 | 61.61 | 5.58 | 2.25 | 1.77 | 2.26 |

Typical error is 2–4 cm on girths (about 1–1.5 in), 1.1 cm on shoulders and 1.9 cm on inseam. Shoulder is barely helped by height and weight (1.9 → 1.4 cm): treat it as a weak estimate.

## Estimator (`Vybe.bodyEstimate.estimate(input, ranges)`)
1. **Prediction.** Men's or women's coefficients. "Not sure" averages the two predictions, their SDs and their residual covariances. Age is optional (the sample mean is used when it is missing) and is clamped to the sample's 17–58; the age chips send 24, 37, 52 and 65 (65 is clamped to 58). Height and weight inputs are clamped to 140–210 cm and 38–160 kg before predicting.
2. **Stomach picker** (flatter / average / rounder = −1 / 0 / +1): waist moves ±0.75 SD (roughly the 23rd / 77th percentile at that height and weight). Chest and hips move by the amount ANSUR people with that waist carry on average: ±0.75 × ρ(waist, x) × SD(x). ρ(waist, chest) is 0.11 (men) / 0.34 (women); ρ(waist, hip) is 0.22 / 0.01, so the side effect is at most about 1 cm.
3. **Hips picker** (narrower / average / curvier): hip and thigh each move ±0.75 SD.
4. **A size that fits you well** (optional): for each body dimension the product's chart gives as a `[min, max]` range in inches, the estimate moves halfway to the middle of the range (cm) and its SD shrinks by √2 (halfway is what you get by trusting the chart and the estimate equally). Single numbers such as the jeans' `inseam: 30` are garment lengths, not body ranges, and are ignored.
5. **Numbers the shopper knows** (`locked`) are copied exactly and never moved. The other numbers move to their most likely value given them (Gaussian conditioning on the residual covariance), and their ± shrinks. Example: a woman 170 cm / 68 kg who types a 70 cm waist gets chest 93 → 89 cm.
6. **Clamp** to the app's MEAS ranges (thigh: 40–85 cm), then round to 1 cm like the rest of the profile. Locked numbers are not clamped by the estimator; the UI keeps typed numbers inside the same ranges.

The resulting profile is `{height, chest, waist, hip, shoulder, inseam, thigh, source: 'Quick estimate', measured: [locked keys]}`, all in cm.

## Check against the test shopper
TEST_SHOPPER is `{height 170, chest 92, waist 77, hip 100}`. At 170 cm / 68 kg:

| Sizing | Chest | Waist | Hips | Outside 2 SD of the test shopper |
|---|---|---|---|---|
| Women's | 93 ± 4.1 | 83 ± 4.7 | 101 ± 2.9 | none |
| Not sure | 95 ± 3.6 | 83 ± 4.4 | 97 ± 2.7 | none |
| Men's | 96 ± 3.1 | 83 ± 4.1 | 93 ± 2.6 | **hips** (2.7 SD low) |

The test shopper has a women's shape (hips 100 > chest 92). A man of that height and weight has narrower hips; that is the data, not a bug, and the test pins it rather than hiding it. With the plan's weights (women 65 kg, men 75 kg), women are inside 2 SD everywhere, while men at 75 kg get chest 101 and waist 88 (2.9 and 2.7 SD above): men carry extra weight on the chest and belly.

The waist is about 6 cm above the test shopper for every sizing. Part of that is the navel-vs-natural-waist difference below.

## Limitations
- **Military sample.** ANSUR II measured US Army soldiers: younger, fitter and leaner than US civilians, with an upper age limit of 58 and a weight distribution cut by Army standards. Predictions for heavier, older or very short/tall shoppers are extrapolations; the ± is the sample's, so it understates the real uncertainty for them.
- **Navel waist vs chart waist.** ANSUR's waist is taken at the navel; size charts usually mean the natural (narrowest) waist, which is smaller, especially for women. The estimate therefore leans large on the waist. It is left unadjusted (no reliable public offset), and it is the first number the shopper should refine.
- **Inseam** is crotch height, a little longer than a garment inseam.
- **Not sure** is a simple average of the men's and women's models, not a model of its own.
- The estimate is only as good as height and weight: the ± ranges (1 SD) cover about two thirds of people. The app says "estimated, you can refine" for that reason.
