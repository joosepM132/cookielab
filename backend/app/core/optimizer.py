"""Tootmiskoguse optimeerimine Monte Carlo stsenaariumide põhjal.

Kõiki täisarvulisi tootmiskoguseid Q hinnatakse samadel nõudlusstsenaariumidel
(common random numbers), seega erinevused Q-de vahel ei tulene simulatsioonimürast.
"""
from __future__ import annotations

import math
from dataclasses import dataclass

import numpy as np

from .montecarlo import Economics, Sweep

STRATEGIES = ("conservative", "balanced", "aggressive")
STRATEGY_LABELS = {
    "conservative": "Konservatiivne",
    "balanced": "Tasakaalustatud",
    "aggressive": "Agressiivne",
}


@dataclass
class Constraints:
    budget: float | None = None          # maksimaalne algkapital (c*Q + F)
    capacity: int | None = None          # tootmisvõimekus (tk)
    min_quantity: int = 0
    target_profit: float = 0.0           # minimaalne oodatav kasum
    max_loss_probability: float | None = None  # nt 0.2 = 20%

    def validate(self) -> None:
        if self.budget is not None and self.budget < 0:
            raise ValueError("Eelarve ei saa olla negatiivne.")
        if self.capacity is not None and self.capacity < 0:
            raise ValueError("Tootmisvõimekus ei saa olla negatiivne.")
        if self.min_quantity < 0:
            raise ValueError("Minimaalne kogus ei saa olla negatiivne.")
        if self.max_loss_probability is not None and not (0 <= self.max_loss_probability <= 1):
            raise ValueError("Kahjumirisk peab olema vahemikus 0–100%.")


def feasible_range(demand_max: int, eco: Economics, c: Constraints) -> tuple[int, int, list[str]]:
    """Eelarvest ja võimekusest tulenev lubatud Q vahemik."""
    notes: list[str] = []
    upper = max(int(demand_max), c.min_quantity)  # suurem kogus kui max nõudlus ei too lisatulu
    if c.capacity is not None:
        upper = min(upper, c.capacity)
        if c.capacity < demand_max:
            notes.append(f"Tootmisvõimekus ({c.capacity} tk) piirab kogust.")
    if c.budget is not None:
        if c.budget < eco.fixed_costs:
            return 0, -1, [f"Eelarve ({c.budget:.2f} €) ei kata isegi püsikulusid ({eco.fixed_costs:.2f} €)."]
        if eco.unit_cost > 0:
            by_budget = math.floor((c.budget - eco.fixed_costs) / eco.unit_cost + 1e-9)
            if by_budget < upper:
                notes.append(f"Eelarve lubab toota kuni {by_budget} tk.")
            upper = min(upper, by_budget)
    return c.min_quantity, upper, notes


def optimize(demand: np.ndarray, eco: Economics, c: Constraints, strategy: str) -> dict:
    if strategy not in STRATEGIES:
        raise ValueError(f"Tundmatu strateegia: {strategy}")
    eco.validate()
    c.validate()

    lo, hi, notes = feasible_range(int(demand.max()), eco, c)
    if hi < lo:
        return {"feasible": False, "strategy": strategy, "reason": " ".join(notes) or
                "Eelarve- ja tootmispiirangud ei luba ühtegi tootmiskogust.", "notes": notes}

    sweep = Sweep(demand, eco)
    qs = np.arange(lo, hi + 1, dtype=np.float64)
    ev = sweep.expected_profit(qs)
    pl = sweep.prob_below(qs, 0.0)

    meets_target = ev >= c.target_profit - 1e-9
    if strategy == "aggressive":
        mask = np.ones_like(ev, dtype=bool)
    elif strategy == "conservative":
        mask = meets_target
    else:  # balanced
        risk_ok = pl <= (c.max_loss_probability if c.max_loss_probability is not None else 1.0) + 1e-12
        mask = risk_ok & meets_target

    if not mask.any():
        best_ev_i = int(np.argmax(ev))
        min_risk_i = int(np.argmin(pl))
        if not meets_target.any():
            reason = (f"Ükski lubatud tootmiskogus ei saavuta oodatavat kasumit {c.target_profit:.2f} €. "
                      f"Suurim võimalik oodatav kasum on {ev[best_ev_i]:.2f} € (Q = {int(qs[best_ev_i])}).")
        else:
            limit = (c.max_loss_probability or 0) * 100
            reason = (f"Kahjumiriski piirangut ≤ {limit:.1f}% ei ole võimalik koos kasumieesmärgiga täita. "
                      f"Väikseim saavutatav kahjumirisk on {pl[min_risk_i] * 100:.1f}% (Q = {int(qs[min_risk_i])}).")
        return {"feasible": False, "strategy": strategy, "reason": reason, "notes": notes}

    idx = np.flatnonzero(mask)
    if strategy == "conservative":
        # väikseim kahjumirisk; võrdsuse korral suurem oodatav kasum
        best = idx[np.lexsort((-ev[idx], pl[idx]))[0]]
    else:
        best = idx[int(np.argmax(ev[idx]))]  # argmax võtab võrdsuse korral väiksema Q

    q_best = int(qs[best])
    warnings = []
    if strategy == "aggressive" and ev[best] < c.target_profit:
        warnings.append("Agressiivne strateegia ei saavuta seatud kasumieesmärki.")
    return {
        "feasible": True,
        "strategy": strategy,
        "q": q_best,
        "expected_profit": float(ev[best]),
        "p_loss": float(pl[best]),
        "range": [lo, hi],
        "candidates_evaluated": int(qs.size),
        "notes": notes,
        "warnings": warnings,
    }


def optimize_all(demand: np.ndarray, eco: Economics, c: Constraints) -> dict:
    return {s: optimize(demand, eco, c, s) for s in STRATEGIES}
