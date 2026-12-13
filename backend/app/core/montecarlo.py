"""Monte Carlo simulatsioon ühe toote ja ühe müügiürituse jaoks.

Mudel (vt README "Matemaatika"):
    D_i ~ jaotus(a, m, b)              nõudlus i-ndas stsenaariumis (täisarv >= 0)
    S_i = min(Q, D_i)                  müüdud kogus
    pi_i = p*S_i + s*(Q - S_i) - c*Q - F

kus p = müügihind, c = ühiku omahind, F = püsikulud, s = müümata toote jääkväärtus.
"""
from __future__ import annotations

import secrets
from dataclasses import dataclass, field

import numpy as np
from scipy import stats

DISTRIBUTIONS = ("triangular", "normal", "poisson", "empirical")
MAX_SIMULATIONS = 100_000
MIN_SIMULATIONS = 100


@dataclass
class DemandSpec:
    distribution: str = "triangular"
    low: float = 0.0       # pessimistlik (a)
    mode: float = 0.0      # kõige tõenäolisem (m)
    high: float = 0.0      # optimistlik (b)
    samples: list[float] = field(default_factory=list)  # empiiriline jaotus

    def validate(self) -> None:
        if self.distribution not in DISTRIBUTIONS:
            raise ValueError(f"Tundmatu jaotus: {self.distribution}")
        if self.distribution == "empirical":
            if len(self.samples) < 3:
                raise ValueError("Empiirilise jaotuse jaoks on vaja vähemalt 3 varasemat müügitulemust.")
            if any(x < 0 for x in self.samples):
                raise ValueError("Varasemad müügikogused ei saa olla negatiivsed.")
            return
        if self.distribution == "poisson":
            if self.mode < 0:
                raise ValueError("Keskmine nõudlus ei saa olla negatiivne.")
            return
        if min(self.low, self.mode, self.high) < 0:
            raise ValueError("Nõudlus ei saa olla negatiivne.")
        if not (self.low <= self.mode <= self.high):
            raise ValueError("Peab kehtima: pessimistlik ≤ tõenäolisem ≤ optimistlik nõudlus.")


def make_rng(seed: int | None) -> tuple[np.random.Generator, int]:
    """Tagastab generaatori ja kasutatud seemne (et tulemust saaks korrata)."""
    if seed is None:
        seed = secrets.randbelow(2**31 - 1)
    return np.random.default_rng(seed), int(seed)


def sample_demand(spec: DemandSpec, n: int, rng: np.random.Generator) -> np.ndarray:
    """Genereerib n täisarvulist nõudlusstsenaariumi."""
    spec.validate()
    d = spec.distribution
    if d == "triangular":
        if spec.high == spec.low:
            raw = np.full(n, float(spec.mode))
        else:
            raw = rng.triangular(spec.low, spec.mode, spec.high, size=n)
    elif d == "normal":
        # PERT-tüüpi hinnang: sigma = (b - a) / 6, kärbitud nulli juures
        sigma = (spec.high - spec.low) / 6
        if sigma == 0:
            raw = np.full(n, float(spec.mode))
        else:
            a = (0 - spec.mode) / sigma
            raw = stats.truncnorm.rvs(a, np.inf, loc=spec.mode, scale=sigma, size=n, random_state=rng)
    elif d == "poisson":
        raw = rng.poisson(spec.mode, size=n).astype(float)
    else:  # empirical
        raw = rng.choice(np.asarray(spec.samples, dtype=float), size=n, replace=True)
    return np.clip(np.rint(raw), 0, None).astype(np.int64)


def demand_pdf(spec: DemandSpec, xs: np.ndarray) -> np.ndarray | None:
    """Teoreetiline tihedus graafiku jaoks (empiirilisel puudub)."""
    if spec.distribution == "triangular" and spec.high > spec.low:
        c = (spec.mode - spec.low) / (spec.high - spec.low)
        return stats.triang.pdf(xs, c, loc=spec.low, scale=spec.high - spec.low)
    if spec.distribution == "normal" and spec.high > spec.low:
        sigma = (spec.high - spec.low) / 6
        return stats.truncnorm.pdf(xs, (0 - spec.mode) / sigma, np.inf, loc=spec.mode, scale=sigma)
    if spec.distribution == "poisson":
        return stats.poisson.pmf(np.rint(xs), spec.mode)
    return None


@dataclass
class Economics:
    price: float          # p
    unit_cost: float      # c
    fixed_costs: float    # F
    salvage: float = 0.0  # s

    def validate(self) -> None:
        if self.price <= 0:
            raise ValueError("Müügihind peab olema positiivne.")
        if self.unit_cost < 0 or self.fixed_costs < 0 or self.salvage < 0:
            raise ValueError("Kulud ja jääkväärtus ei saa olla negatiivsed.")
        if self.salvage >= self.price:
            raise ValueError("Jääkväärtus peab olema müügihinnast väiksem.")


def profits(q: int, demand: np.ndarray, eco: Economics) -> tuple[np.ndarray, np.ndarray]:
    sold = np.minimum(q, demand)
    profit = eco.price * sold + eco.salvage * (q - sold) - eco.unit_cost * q - eco.fixed_costs
    return profit, sold


def summarize(profit: np.ndarray, sold: np.ndarray, demand: np.ndarray, q: int,
              target: float, alpha: float = 0.05) -> dict:
    """Kõik väljundnäitajad tegelike simulatsioonide põhjal."""
    n = profit.size
    q_alpha = float(np.quantile(profit, alpha))
    tail = profit[profit <= q_alpha]
    std = float(profit.std(ddof=1)) if n > 1 else 0.0
    p_loss = float(np.mean(profit < 0))
    return {
        "n": int(n),
        "expected_profit": float(profit.mean()),
        "expected_profit_se": std / np.sqrt(n),
        "median_profit": float(np.median(profit)),
        "std_profit": std,
        "p_loss": p_loss,
        "p_loss_se": float(np.sqrt(p_loss * (1 - p_loss) / n)),
        "p_target": float(np.mean(profit >= target)),
        "p5": float(np.quantile(profit, 0.05)),
        "p95": float(np.quantile(profit, 0.95)),
        "mean_sold": float(sold.mean()),
        "mean_unsold": float((q - sold).mean()),
        "p_sellout": float(np.mean(demand >= q)) if q > 0 else 0.0,
        "expected_lost_sales": float(np.maximum(demand - q, 0).mean()),
        "var": -q_alpha,                      # VaR: kahju, mida ületatakse tõenäosusega alpha
        "cvar": -float(tail.mean()),          # CVaR: keskmine kahju halvimas alpha osas
        "alpha": alpha,
        "min_profit": float(profit.min()),
        "max_profit": float(profit.max()),
    }


class Sweep:
    """Kõigi tootmiskoguste kiire hindamine SAMADE nõudlusstsenaariumidega.

    Kuna S = min(Q, D) on Q suhtes monotoonne, saab sorditud nõudluse ja
    prefikssummade abil arvutada E[pi], sd(pi) ja P(pi < x) iga Q jaoks
    täpselt (sama tulemus kui otsene simulatsioon), ilma n*K maatriksita.
    """

    def __init__(self, demand: np.ndarray, eco: Economics):
        self.d = np.sort(demand.astype(np.float64))
        self.n = self.d.size
        self.prefix = np.concatenate([[0.0], np.cumsum(self.d)])
        self.prefix2 = np.concatenate([[0.0], np.cumsum(self.d ** 2)])
        self.eco = eco

    def _sold_moments(self, q: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
        k = np.searchsorted(self.d, q, side="left")  # mitu stsenaariumi D < Q
        rest = self.n - k
        m1 = (self.prefix[k] + q * rest) / self.n
        m2 = (self.prefix2[k] + q ** 2 * rest) / self.n
        return m1, np.maximum(m2 - m1 ** 2, 0.0)

    def expected_profit(self, q: np.ndarray) -> np.ndarray:
        e = self.eco
        m1, _ = self._sold_moments(q)
        return (e.price - e.salvage) * m1 + (e.salvage - e.unit_cost) * q - e.fixed_costs

    def std_profit(self, q: np.ndarray) -> np.ndarray:
        _, var = self._sold_moments(q)
        sd = (self.eco.price - self.eco.salvage) * np.sqrt(var)
        return sd * np.sqrt(self.n / max(self.n - 1, 1))  # valimi standardhälve (ddof=1)

    def prob_below(self, q: np.ndarray, x: float) -> np.ndarray:
        """P(pi < x) iga Q jaoks."""
        e = self.eco
        # pi < x  <=>  S < t,  t = (x - (s - c)Q + F) / (p - s)
        t = (x - (e.salvage - e.unit_cost) * q + e.fixed_costs) / (e.price - e.salvage)
        below = np.searchsorted(self.d, t, side="left") / self.n
        # S <= Q, seega kui Q < t, on kahjum (või eesmärgi mittesaavutamine) kindel
        return np.where(q < t, 1.0, below)

    def table(self, q: np.ndarray, target: float) -> dict:
        q = q.astype(np.float64)
        return {
            "q": q.astype(int).tolist(),
            "expected_profit": self.expected_profit(q).tolist(),
            "std_profit": self.std_profit(q).tolist(),
            "p_loss": self.prob_below(q, 0.0).tolist(),
            "p_target": (1 - self.prob_below(q, target)).tolist(),
        }


def histogram(values: np.ndarray, bins: int = 60) -> dict:
    counts, edges = np.histogram(values, bins=bins)
    centers = (edges[:-1] + edges[1:]) / 2
    return {"x": centers.tolist(), "p": (counts / values.size).tolist(), "width": float(edges[1] - edges[0])}


def demand_histogram(demand: np.ndarray, spec: DemandSpec) -> dict:
    lo, hi = int(demand.min()), int(demand.max())
    if hi - lo <= 200:
        xs = np.arange(lo, hi + 1)
        p = np.bincount(demand - lo, minlength=hi - lo + 1) / demand.size
        width = 1.0
    else:
        h = histogram(demand.astype(float), 80)
        xs, p, width = np.asarray(h["x"]), np.asarray(h["p"]), h["width"]
    pdf = demand_pdf(spec, xs.astype(float))
    return {
        "x": xs.tolist(),
        "p": np.asarray(p).tolist(),
        "theoretical": (pdf * width).tolist() if pdf is not None else None,
    }


def cdf_points(values: np.ndarray, points: int = 101) -> dict:
    probs = np.linspace(0, 1, points)
    return {"x": np.quantile(values, probs).tolist(), "p": probs.tolist()}


def sensitivity_grid(demand: np.ndarray, eco: Economics, q: int,
                     steps: tuple[float, ...] = (-0.3, -0.2, -0.1, 0.0, 0.1, 0.2, 0.3)) -> dict:
    """Oodatav kasum hinna ja nõudluse muutuse korral (tootmiskogus fikseeritud)."""
    z = []
    for dm in steps:  # read: nõudluse muutus
        scaled = np.clip(np.rint(demand * (1 + dm)), 0, None).astype(np.int64)
        row = []
        for pm in steps:  # veerud: hinna muutus
            e2 = Economics(eco.price * (1 + pm), eco.unit_cost, eco.fixed_costs, min(eco.salvage, eco.price * (1 + pm) * 0.99))
            pr, _ = profits(q, scaled, e2)
            row.append(float(pr.mean()))
        z.append(row)
    labels = [f"{int(round(s * 100)):+d}%" for s in steps]
    return {"price_change": labels, "demand_change": labels, "expected_profit": z, "q": q}


def pareto_front(p_loss: np.ndarray, expected: np.ndarray) -> list[int]:
    """Mittedomineeritud punktid: väiksem risk ja suurem oodatav kasum."""
    order = np.lexsort((-expected, p_loss))
    front, best = [], -np.inf
    for i in order:
        if expected[i] > best + 1e-9:
            front.append(int(i))
            best = expected[i]
    return front


def newsvendor_quantity(demand: np.ndarray, eco: Economics) -> dict:
    """Klassikaline uudistemüüja lahend kontrolliks: Q* = F^-1((p - c) / (p - s))."""
    ratio = (eco.price - eco.unit_cost) / (eco.price - eco.salvage)
    if ratio <= 0:
        return {"critical_ratio": ratio, "q": 0}
    return {"critical_ratio": float(ratio), "q": int(np.ceil(np.quantile(demand, min(ratio, 1.0))))}


def q_grid(lo: int, hi: int, max_points: int = 400) -> np.ndarray:
    """Graafiku jaoks hõrendatud ruudustik (optimeerimine ise kasutab kõiki täisarve)."""
    if hi <= lo:
        return np.array([lo])
    step = max(1, int(np.ceil((hi - lo) / max_points)))
    g = np.arange(lo, hi + 1, step)
    if g[-1] != hi:
        g = np.append(g, hi)
    return g


# ---------- Mitme toote (ürituse) simulatsioon ----------

@dataclass
class PortfolioItem:
    name: str
    quantity: int
    price: float
    unit_cost: float
    demand: DemandSpec
    salvage: float = 0.0


def simulate_portfolio(items: list[PortfolioItem], fixed_costs: float, n: int,
                       seed: int | None, target: float = 0.0) -> dict:
    """Ürituse kogukasum, kui iga toote nõudlus on sõltumatu juhuslik suurus.

    Arhitektuur on mitme toote jaoks valmis: iga toote panus arvutatakse eraldi
    ja liidetakse, püsikulud lahutatakse üks kord.
    """
    if not items:
        raise ValueError("Üritusele pole lisatud ühtegi toodet.")
    rng, seed = make_rng(seed)
    total = np.full(n, -float(fixed_costs))
    per_item = []
    for it in items:
        eco = Economics(it.price, it.unit_cost, 0.0, it.salvage)
        eco.validate()
        dem = sample_demand(it.demand, n, rng)
        pr, sold = profits(it.quantity, dem, eco)
        total += pr
        sw = Sweep(dem, eco)
        hi = max(int(dem.max()), it.quantity)
        qs = np.arange(0, hi + 1, dtype=np.float64)
        ev = sw.expected_profit(qs)
        best = int(qs[int(np.argmax(ev))])
        per_item.append({
            "name": it.name,
            "quantity": it.quantity,
            "expected_contribution": float(pr.mean()),
            "mean_sold": float(sold.mean()),
            "p_sellout": float(np.mean(dem >= it.quantity)) if it.quantity > 0 else 0.0,
            "optimal_q": best,
            "optimal_expected_contribution": float(ev.max()),
        })
    return {
        "seed": seed,
        "summary": {
            "n": n,
            "expected_profit": float(total.mean()),
            "median_profit": float(np.median(total)),
            "std_profit": float(total.std(ddof=1)) if n > 1 else 0.0,
            "p_loss": float(np.mean(total < 0)),
            "p_target": float(np.mean(total >= target)),
            "p5": float(np.quantile(total, 0.05)),
            "p95": float(np.quantile(total, 0.95)),
        },
        "items": per_item,
        "histogram": histogram(total, 50),
    }
