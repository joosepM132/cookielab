from __future__ import annotations

import time

import numpy as np
from fastapi import APIRouter, Depends, HTTPException

from ..core import breakeven as be
from ..core.montecarlo import (DemandSpec, Economics, Sweep, cdf_points, demand_histogram,
                               histogram, make_rng, newsvendor_quantity, pareto_front, profits,
                               q_grid, sample_demand, sensitivity_grid, summarize)
from ..core.optimizer import STRATEGY_LABELS, Constraints, feasible_range, optimize_all
from ..deps import optional_token
from ..schemas import BreakevenIn, SimulationIn
from ..services.supa import Supa, require_company

router = APIRouter(prefix="/api", tags=["simulatsioon"])


def run_simulation(body: SimulationIn) -> dict:
    t0 = time.perf_counter()
    spec = DemandSpec(**body.demand.model_dump())
    eco = Economics(body.price, body.unit_cost, body.fixed_costs, body.salvage)
    eco.validate()
    cons = Constraints(budget=body.budget, capacity=body.capacity,
                       target_profit=body.target_profit, max_loss_probability=body.max_loss_probability)
    cons.validate()

    rng, seed = make_rng(body.seed)
    demand = sample_demand(spec, body.n_simulations, rng)

    # 1) kasutaja valitud tootmiskogus
    prof, sold = profits(body.quantity, demand, eco)
    summary = summarize(prof, sold, demand, body.quantity, body.target_profit)

    # 2) optimeerimine kõigi kolme strateegiaga samadel stsenaariumidel
    strategies = optimize_all(demand, eco, cons)
    chosen = strategies[body.strategy]
    recommended = None
    if chosen["feasible"]:
        rp, rs = profits(chosen["q"], demand, eco)
        recommended = summarize(rp, rs, demand, chosen["q"], body.target_profit)

    # 3) graafikute andmed
    lo, hi, _ = feasible_range(int(demand.max()), eco, Constraints())
    hi = max(hi, body.quantity, int(np.quantile(demand, 0.999)))
    grid = q_grid(0, hi)
    sweep = Sweep(demand, eco)
    curve = sweep.table(grid, body.target_profit)
    front = pareto_front(np.asarray(curve["p_loss"]), np.asarray(curve["expected_profit"]))

    heat_q = chosen["q"] if chosen["feasible"] else body.quantity
    return {
        "seed": seed,
        "n_simulations": body.n_simulations,
        "elapsed_ms": round((time.perf_counter() - t0) * 1000, 1),
        "summary": summary,
        "strategies": strategies,
        "strategy": body.strategy,
        "strategy_label": STRATEGY_LABELS[body.strategy],
        "recommended": recommended,
        "newsvendor": newsvendor_quantity(demand, eco),
        "charts": {
            "profit_hist": histogram(prof),
            "recommended_profit_hist": histogram(profits(heat_q, demand, eco)[0]),
            "demand_hist": demand_histogram(demand, spec),
            "cdf": cdf_points(prof),
            "curve": curve,
            "pareto": front,
            "heatmap": sensitivity_grid(demand, eco, heat_q),
        },
    }


@router.post("/simulate")
async def simulate(body: SimulationIn, token: str | None = Depends(optional_token)):
    try:
        result = run_simulation(body)
    except ValueError as e:
        raise HTTPException(422, str(e))

    if body.save:
        if not token or not body.company_id:
            raise HTTPException(401, "Simulatsiooni salvestamiseks logi sisse ja vali ettevõte.")
        db = Supa(token)
        await require_company(db, body.company_id)
        rec = result["recommended"]
        row = {
            "company_id": body.company_id,
            "event_id": body.event_id,
            "product_id": body.product_id,
            "name": body.name or "Simulatsioon",
            "inputs": body.model_dump(exclude={"save", "company_id", "name"}),
            "results": {
                "summary": result["summary"],
                "recommended": rec,
                "strategies": result["strategies"],
                "newsvendor": result["newsvendor"],
            },
            "seed": result["seed"],
            "n_simulations": body.n_simulations,
            "strategy": body.strategy,
            "recommended_q": result["strategies"][body.strategy].get("q"),
        }
        saved = await db.insert("simulations", row)
        result["saved_id"] = saved[0]["id"] if saved else None
    return result


@router.post("/breakeven")
async def breakeven(body: BreakevenIn):
    try:
        return be.event_breakeven(body.fixed_costs, [be.EventLine(**l.model_dump()) for l in body.lines])
    except ValueError as e:
        raise HTTPException(422, str(e))
