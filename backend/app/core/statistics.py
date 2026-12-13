"""Klienditagasiside statistiline analüüs."""
from __future__ import annotations

import numpy as np
from scipy import stats

MIN_RELIABLE_N = 5      # alla selle hoiatame kasutajat
SCALE = range(1, 11)    # hinnangud 1–10


def describe(values: list[float], confidence: float = 0.95) -> dict:
    x = np.asarray([v for v in values if v is not None], dtype=float)
    n = int(x.size)
    dist = {str(k): int(np.sum(x == k)) for k in SCALE}
    if n == 0:
        return {"n": 0, "mean": None, "median": None, "std": None, "ci": None,
                "distribution": dist, "low_data": True,
                "message": "Hinnanguid veel ei ole."}
    mean = float(x.mean())
    std = float(x.std(ddof=1)) if n > 1 else None
    ci = None
    if n > 1 and std is not None:
        if std == 0:
            ci = [mean, mean]
        else:
            h = stats.t.ppf((1 + confidence) / 2, n - 1) * std / np.sqrt(n)
            ci = [max(1.0, mean - h), min(10.0, mean + h)]
    low = n < MIN_RELIABLE_N
    return {
        "n": n,
        "mean": mean,
        "median": float(np.median(x)),
        "std": std,
        "ci": ci,
        "confidence": confidence,
        "distribution": dist,
        "low_data": low,
        "message": (f"Ainult {n} hinnangut – tulemus ei ole veel usaldusväärne." if low else None),
    }


def bayesian_average(n: int, mean: float | None, m: float, global_mean: float) -> float:
    """R = (v*r + m*C) / (v + m)."""
    if n == 0 or mean is None:
        return float(global_mean)
    return float((n * mean + m * global_mean) / (n + m))


def compare_groups(a: list[float], b: list[float], seed: int = 42, n_boot: int = 5000,
                   alpha: float = 0.05) -> dict:
    """Kahe grupi (toote või retseptiversiooni) võrdlus.

    Welchi t-test (ei eelda võrdseid dispersioone), Mann-Whitney U (ei eelda
    normaaljaotust) ja bootstrap-usaldusvahemik keskmiste vahele.
    """
    xa, xb = np.asarray(a, float), np.asarray(b, float)
    res: dict = {"n_a": int(xa.size), "n_b": int(xb.size),
                 "mean_a": float(xa.mean()) if xa.size else None,
                 "mean_b": float(xb.mean()) if xb.size else None}
    if xa.size < MIN_RELIABLE_N or xb.size < MIN_RELIABLE_N:
        res.update(sufficient=False, conclusion=(
            f"Võrdlemiseks on vaja vähemalt {MIN_RELIABLE_N} hinnangut mõlemas grupis "
            f"(praegu {xa.size} ja {xb.size}). Järeldusi ei tehta."))
        return res

    diff = float(xa.mean() - xb.mean())
    if np.var(xa) == 0 and np.var(xb) == 0:
        t_p = 0.0 if diff != 0 else 1.0
        t_stat = None
    else:
        t = stats.ttest_ind(xa, xb, equal_var=False)
        t_stat, t_p = float(t.statistic), float(t.pvalue)
    u = stats.mannwhitneyu(xa, xb, alternative="two-sided")

    rng = np.random.default_rng(seed)
    boots = (rng.choice(xa, (n_boot, xa.size)).mean(axis=1)
             - rng.choice(xb, (n_boot, xb.size)).mean(axis=1))
    ci = [float(np.quantile(boots, alpha / 2)), float(np.quantile(boots, 1 - alpha / 2))]

    pooled = np.sqrt(((xa.size - 1) * xa.var(ddof=1) + (xb.size - 1) * xb.var(ddof=1))
                     / (xa.size + xb.size - 2))
    d = float(diff / pooled) if pooled > 0 else None

    significant = t_p < alpha and (ci[0] > 0 or ci[1] < 0)
    if significant:
        better = "A" if diff > 0 else "B"
        conclusion = (f"Grupp {better} on hinnatud kõrgemalt; erinevus on statistiliselt oluline "
                      f"(α = {alpha}). Keskmiste vahe {diff:+.2f} punkti.")
    else:
        conclusion = ("Andmete põhjal ei saa väita, et gruppide hinnangud erinevad "
                      f"(α = {alpha}). Erinevus võib olla juhuslik.")
    res.update(sufficient=True, diff=diff, t_statistic=t_stat, t_pvalue=t_p,
               u_statistic=float(u.statistic), u_pvalue=float(u.pvalue),
               bootstrap_ci=ci, cohens_d=d, significant=bool(significant),
               conclusion=conclusion, alpha=alpha)
    return res
