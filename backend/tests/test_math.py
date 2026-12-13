from datetime import datetime, timedelta, timezone

import numpy as np
import pytest

from app.core import breakeven, electricity, statistics
from app.core.montecarlo import (DemandSpec, Economics, PortfolioItem, Sweep, make_rng,
                                 pareto_front, profits, sample_demand, simulate_portfolio,
                                 summarize)
from app.core.optimizer import Constraints, optimize

ECO = Economics(price=2.0, unit_cost=0.8, fixed_costs=15.0)


def demand(n=20_000, seed=1, spec=DemandSpec("triangular", 40, 80, 140)):
    rng, _ = make_rng(seed)
    return sample_demand(spec, n, rng)


# ---------- Monte Carlo ----------

def test_seed_reproducible():
    assert np.array_equal(demand(seed=7), demand(seed=7))
    assert not np.array_equal(demand(seed=7), demand(seed=8))


def test_triangular_bounds_and_mean():
    d = demand()
    assert d.min() >= 40 and d.max() <= 140
    assert abs(d.mean() - (40 + 80 + 140) / 3) < 1.0


def test_profit_formula_single_case():
    p, sold = profits(100, np.array([60, 150]), Economics(2.0, 0.8, 15.0, salvage=0.3))
    # 60 müüdud: 2*60 + 0.3*40 - 0.8*100 - 15 = 37
    assert p[0] == pytest.approx(37.0)
    # välja müüdud: 2*100 - 80 - 15 = 105
    assert p[1] == pytest.approx(105.0)
    assert sold.tolist() == [60, 100]


def test_zero_demand_gives_full_loss():
    d = np.zeros(1000, dtype=np.int64)
    p, sold = profits(50, d, ECO)
    s = summarize(p, sold, d, 50, target=0)
    assert s["p_loss"] == 1.0
    assert s["expected_profit"] == pytest.approx(-0.8 * 50 - 15)
    assert s["mean_unsold"] == 50
    assert s["p_sellout"] == 0.0


def test_var_cvar_relation():
    d = demand()
    p, sold = profits(100, d, ECO)
    s = summarize(p, sold, d, 100, target=50)
    assert s["cvar"] >= s["var"]
    assert s["p5"] <= s["median_profit"] <= s["p95"]


def test_sweep_matches_bruteforce():
    d = demand(5000, seed=3)
    eco = Economics(2.5, 0.9, 12.0, salvage=0.2)
    sw = Sweep(d, eco)
    for q in [0, 1, 40, 77, 100, 139, 200]:
        p, _ = profits(q, d, eco)
        qa = np.array([float(q)])
        assert sw.expected_profit(qa)[0] == pytest.approx(p.mean())
        assert sw.prob_below(qa, 0.0)[0] == pytest.approx(np.mean(p < 0))
        assert sw.prob_below(qa, 30.0)[0] == pytest.approx(np.mean(p < 30))
        assert sw.std_profit(qa)[0] == pytest.approx(p.std(ddof=1), rel=1e-6, abs=1e-9)


def test_invalid_inputs():
    with pytest.raises(ValueError):
        DemandSpec("triangular", 50, 20, 100).validate()
    with pytest.raises(ValueError):
        DemandSpec("triangular", -1, 0, 10).validate()
    with pytest.raises(ValueError):
        Economics(0, 1, 1).validate()
    with pytest.raises(ValueError):
        Economics(1, 1, 1, salvage=2).validate()
    with pytest.raises(ValueError):
        DemandSpec("empirical", samples=[1, 2]).validate()


def test_degenerate_triangular():
    rng, _ = make_rng(1)
    d = sample_demand(DemandSpec("triangular", 30, 30, 30), 100, rng)
    assert (d == 30).all()


def test_other_distributions():
    rng, _ = make_rng(2)
    for spec in [DemandSpec("normal", 40, 80, 140), DemandSpec("poisson", 0, 80, 0),
                 DemandSpec("empirical", samples=[60, 70, 95, 110])]:
        d = sample_demand(spec, 5000, rng)
        assert (d >= 0).all()
        assert 60 < d.mean() < 100


def test_pareto_front():
    risk = np.array([0.1, 0.2, 0.05, 0.3])
    ev = np.array([10, 20, 5, 15])
    assert set(pareto_front(risk, ev)) == {0, 1, 2}


def test_portfolio():
    items = [PortfolioItem("A", 50, 2.0, 0.8, DemandSpec("triangular", 20, 40, 60)),
             PortfolioItem("B", 30, 3.0, 1.0, DemandSpec("triangular", 10, 25, 40))]
    r = simulate_portfolio(items, 20, 5000, seed=1)
    assert r["seed"] == 1
    assert r["summary"]["expected_profit"] == pytest.approx(
        sum(i["expected_contribution"] for i in r["items"]) - 20, rel=1e-9)


# ---------- Optimeerimine ----------

def test_aggressive_near_newsvendor():
    d = demand()
    r = optimize(d, ECO, Constraints(), "aggressive")
    ratio = (2.0 - 0.8) / 2.0
    assert r["feasible"]
    assert abs(r["q"] - np.quantile(d, ratio)) <= 2


def test_balanced_respects_risk():
    d = demand()
    r = optimize(d, ECO, Constraints(max_loss_probability=0.02), "balanced")
    assert r["feasible"] and r["p_loss"] <= 0.02
    agg = optimize(d, ECO, Constraints(), "aggressive")
    assert r["expected_profit"] <= agg["expected_profit"] + 1e-9


def test_conservative_minimizes_risk_with_target():
    d = demand()
    r = optimize(d, ECO, Constraints(target_profit=40), "conservative")
    assert r["feasible"] and r["expected_profit"] >= 40
    sw = Sweep(d, ECO)
    qs = np.arange(0, d.max() + 1, dtype=float)
    ok = sw.expected_profit(qs) >= 40
    assert r["p_loss"] == pytest.approx(sw.prob_below(qs, 0)[ok].min())


def test_impossible_target():
    r = optimize(demand(), ECO, Constraints(target_profit=10_000), "conservative")
    assert not r["feasible"] and "10000.00" in r["reason"]


def test_budget_and_capacity():
    d = demand()
    r = optimize(d, ECO, Constraints(budget=15 + 0.8 * 50), "aggressive")
    assert r["q"] <= 50
    r = optimize(d, ECO, Constraints(capacity=30), "aggressive")
    assert r["q"] <= 30
    r = optimize(d, ECO, Constraints(budget=10), "aggressive")
    assert not r["feasible"]


def test_zero_demand_optimum_is_zero():
    d = np.zeros(1000, dtype=np.int64)
    r = optimize(d, ECO, Constraints(), "aggressive")
    assert r["q"] == 0


# ---------- Statistika ----------

def test_describe_basic():
    s = statistics.describe([8, 9, 7, 10, 6, 8])
    assert s["n"] == 6 and s["median"] == 8
    assert s["mean"] == pytest.approx(8.0)
    assert s["ci"][0] < 8 < s["ci"][1]
    assert not s["low_data"]
    assert s["distribution"]["8"] == 2


def test_describe_low_data_and_empty():
    assert statistics.describe([10])["low_data"]
    assert statistics.describe([10])["ci"] is None
    assert statistics.describe([])["mean"] is None


def test_bayesian_average():
    # üks 10-punktine hinnang ei tohi tõsta toodet 9.5 keskmisega toote kohale
    single = statistics.bayesian_average(1, 10.0, m=5, global_mean=7.0)
    many = statistics.bayesian_average(40, 9.5, m=5, global_mean=7.0)
    assert single == pytest.approx((10 + 35) / 6)
    assert many > single
    assert statistics.bayesian_average(0, None, 5, 7.0) == 7.0


def test_compare_groups():
    rng = np.random.default_rng(0)
    a = np.clip(np.rint(rng.normal(8.5, 1, 40)), 1, 10).tolist()
    b = np.clip(np.rint(rng.normal(6.0, 1, 40)), 1, 10).tolist()
    r = statistics.compare_groups(a, b)
    assert r["significant"] and r["diff"] > 0
    assert statistics.compare_groups([9, 9], [5, 6, 7])["sufficient"] is False
    same = statistics.compare_groups(a, a)
    assert not same["significant"]


# ---------- Tasuvus ----------

def test_unit_cost_and_economics():
    c = breakeven.unit_cost(12.0, 1.5, 0.5, 40, 0.1)
    assert c == pytest.approx(0.45)
    e = breakeven.unit_economics(1.5, c)
    assert e["margin"] == pytest.approx(0.7)
    assert e["markup"] == pytest.approx(1.05 / 0.45)


def test_event_breakeven():
    r = breakeven.event_breakeven(20.0, [breakeven.EventLine("A", 2.0, 0.5, 100)])
    assert r["required_capital"] == 70
    assert r["max_revenue"] == 200 and r["max_profit"] == 130
    assert r["min_sell_share"] == pytest.approx(0.35)
    assert r["break_even_units"] == pytest.approx(35)
    assert r["break_even_units_contribution"] == pytest.approx(20 / 1.5)
    assert r["roi_max"] == pytest.approx(130 / 70)


def test_breakeven_unreachable():
    r = breakeven.event_breakeven(500.0, [breakeven.EventLine("A", 1.0, 0.5, 100)])
    assert not r["break_even_reachable"]


# ---------- Elekter ----------

def _prices(start, n, step_min=15, price=100.0):
    return [electricity.PricePoint(start + timedelta(minutes=step_min * i), price) for i in range(n)]


def test_electricity_spot():
    start = datetime(2026, 12, 14, 10, 0, tzinfo=timezone.utc)  # esmaspäev, 12:00 Tallinnas
    t = electricity.Tariff(network_day=0.05, network_night=0.03, renewable_fee=0.01, excise=0.002, vat=0.24)
    r = electricity.compute_cost(_prices(start, 8), start, 1.0, t, power_kw=2.0)
    assert r["kwh"] == pytest.approx(2.0)
    assert r["breakdown"]["spot"] == pytest.approx(0.2)        # 2 kWh * 0.10 €/kWh
    assert r["breakdown"]["network"] == pytest.approx(0.1)     # päevatariif
    net = 0.2 + 0.1 + 0.02 + 0.004
    assert r["total"] == pytest.approx(net * 1.24)


def test_electricity_partial_interval_and_night():
    start = datetime(2026, 12, 13, 10, 7, tzinfo=timezone.utc)  # pühapäev -> öötariif
    t = electricity.Tariff(network_day=0.05, network_night=0.03, vat=0)
    r = electricity.compute_cost(_prices(datetime(2026, 12, 13, 10, 0, tzinfo=timezone.utc), 8),
                                 start, 0.5, t, energy_kwh=1.0)
    assert sum(x["kwh"] for x in r["intervals"]) == pytest.approx(1.0)
    assert r["breakdown"]["network"] == pytest.approx(0.03)


def test_electricity_missing_prices():
    start = datetime(2026, 12, 14, 10, 0, tzinfo=timezone.utc)
    with pytest.raises(ValueError):
        electricity.compute_cost(_prices(start, 2), start, 2.0, electricity.Tariff(), power_kw=2)


def test_electricity_fixed_package_without_api():
    start = datetime(2026, 12, 14, 10, 0, tzinfo=timezone.utc)
    t = electricity.Tariff(package="fixed", fixed_price=0.15, network_day=0.05, vat=0)
    r = electricity.compute_cost([], start, 2.0, t, power_kw=1.5)
    assert r["breakdown"]["energy"] == pytest.approx(0.45)
    assert r["breakdown"]["network"] == pytest.approx(0.15)
