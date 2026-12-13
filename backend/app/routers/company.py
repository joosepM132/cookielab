"""Ettevõttepõhised analüüsid. Kõik andmed loetakse kasutaja JWT-ga (RLS kehtib)."""
from __future__ import annotations

import asyncio
from collections import defaultdict
from datetime import date

import numpy as np
from fastapi import APIRouter, Depends, HTTPException

from ..core import breakeven as be
from ..core import statistics as st
from ..core.montecarlo import DemandSpec, PortfolioItem, simulate_portfolio
from ..deps import require_token
from ..schemas import CompareIn
from ..services.supa import Supa, require_company

router = APIRouter(prefix="/api/companies/{cid}", tags=["ettevõte"])

CRITERIA = ["taste", "texture", "appearance", "size", "value_for_money", "overall"]
CRITERIA_LABELS = {"taste": "Maitse", "texture": "Tekstuur", "appearance": "Välimus",
                   "size": "Suurus", "value_for_money": "Hinna ja kvaliteedi suhe", "overall": "Üldine rahulolu"}


def f(x) -> float:
    return float(x) if x is not None else 0.0


async def load(db: Supa, cid: str, *tables: str) -> dict[str, list[dict]]:
    order = {"events": "event_date", "simulations": "created_at.desc", "feedback": "created_at"}
    results = await asyncio.gather(*[
        db.select(t, company_id=f"eq.{cid}", **({"order": order[t]} if t in order else {}))
        for t in tables])
    return dict(zip(tables, results))


def recipe_costs(recipes: list[dict], ingredients: list[dict]) -> dict[str, float]:
    """Retseptiversiooni id -> ühiku omahind."""
    ing = defaultdict(float)
    for i in ingredients:
        ing[i["recipe_version_id"]] += f(i["cost"])
    return {r["id"]: be.unit_cost(ing[r["id"]], f(r["energy_cost_batch"]), f(r["other_cost_batch"]),
                                  r["batch_yield"], f(r["packaging_cost_unit"])) for r in recipes}


def current_costs(products, recipes, ingredients) -> dict[str, float | None]:
    rc = recipe_costs(recipes, ingredients)
    cur = {}
    for r in sorted(recipes, key=lambda r: r["version_no"]):
        if r["is_current"] or r["product_id"] not in cur:
            cur[r["product_id"]] = rc[r["id"]]
    return {p["id"]: cur.get(p["id"]) for p in products}


def event_fixed(e: dict) -> float:
    return f(e["participation_fee"]) + f(e["transport_cost"]) + f(e["other_fixed_costs"])


def product_ratings(products, feedback, m: float) -> tuple[list[dict], float]:
    all_overall = [x["overall"] for x in feedback]
    global_mean = float(np.mean(all_overall)) if all_overall else 0.0
    out = []
    for p in products:
        vals = [x["overall"] for x in feedback if x["product_id"] == p["id"]]
        d = st.describe(vals)
        out.append({
            "product_id": p["id"], "name": p["name"], "n": d["n"], "mean": d["mean"],
            "bayes": st.bayesian_average(d["n"], d["mean"], m, global_mean) if all_overall else None,
            "low_data": d["low_data"],
        })
    return out, global_mean


# ---------------- Dashboard ----------------

@router.get("/dashboard")
async def dashboard(cid: str, token: str = Depends(require_token)):
    db = Supa(token)
    company = await require_company(db, cid)
    d = await load(db, cid, "products", "recipe_versions", "ingredients", "events", "event_products",
                   "sales", "expenses", "feedback", "simulations")
    m = f(company["settings"].get("bayes_m", 5)) or 5
    costs = current_costs(d["products"], d["recipe_versions"], d["ingredients"])
    ep_cost = {(x["event_id"], x["product_id"]): f(x["unit_cost"]) for x in d["event_products"]}
    names = {p["id"]: p["name"] for p in d["products"]}

    revenue = sum(f(s["revenue"]) for s in d["sales"])
    expenses = sum(f(x["amount"]) for x in d["expenses"])
    sold = sum(s["sold_qty"] for s in d["sales"])
    profit = revenue - expenses

    # toote kasum = käive - omahind * toodetud kogus (ka müümata jäänud)
    per_product = defaultdict(lambda: {"revenue": 0.0, "cost": 0.0, "sold": 0})
    for s in d["sales"]:
        c = ep_cost.get((s["event_id"], s["product_id"]), costs.get(s["product_id"]) or 0.0)
        pp = per_product[s["product_id"]]
        pp["revenue"] += f(s["revenue"])
        pp["cost"] += c * s["produced_qty"]
        pp["sold"] += s["sold_qty"]
    product_profit = [{"product_id": k, "name": names.get(k, "?"), "profit": v["revenue"] - v["cost"],
                       "revenue": v["revenue"], "sold": v["sold"]} for k, v in per_product.items()]
    product_profit.sort(key=lambda x: -x["profit"])

    ratings, global_mean = product_ratings([p for p in d["products"] if not p["archived"]], d["feedback"], m)
    rated = [r for r in ratings if r["n"] > 0]
    top_rated = max(rated, key=lambda r: r["bayes"]) if rated else None

    today = date.today().isoformat()
    upcoming = []
    for e in d["events"]:
        if e["status"] == "planned" and e["event_date"] >= today:
            lines = [x for x in d["event_products"] if x["event_id"] == e["id"]]
            upcoming.append({"id": e["id"], "name": e["name"], "event_date": e["event_date"],
                             "capital": event_fixed(e) + sum(f(x["unit_cost"]) * x["planned_quantity"] for x in lines),
                             "products": len(lines), "is_demo": e["is_demo"]})

    series = []
    cum = 0.0
    for e in d["events"]:
        if e["status"] != "done":
            continue
        rev = sum(f(s["revenue"]) for s in d["sales"] if s["event_id"] == e["id"])
        exp = sum(f(x["amount"]) for x in d["expenses"] if x["event_id"] == e["id"])
        cum += rev - exp
        series.append({"date": e["event_date"], "name": e["name"], "revenue": rev, "expenses": exp,
                       "profit": rev - exp, "cumulative_profit": cum})

    return {
        "company": company["name"],
        "has_demo": any(p["is_demo"] for p in d["products"]) or any(e["is_demo"] for e in d["events"]),
        "kpi": {
            "revenue": revenue, "expenses": expenses, "profit": profit, "sold_units": sold,
            "profit_per_unit": profit / sold if sold else None,
            "avg_rating": global_mean if d["feedback"] else None,
            "feedback_count": len(d["feedback"]),
            "products": len([p for p in d["products"] if not p["archived"]]),
        },
        "most_profitable": product_profit[0] if product_profit else None,
        "top_rated": top_rated,
        "product_profit": product_profit,
        "ratings": ratings,
        "upcoming": upcoming[:5],
        "simulations": [{k: s[k] for k in ("id", "name", "created_at", "recommended_q", "strategy", "n_simulations")}
                        | {"expected_profit": (s["results"].get("summary") or {}).get("expected_profit"),
                           "p_loss": (s["results"].get("summary") or {}).get("p_loss")}
                        for s in d["simulations"][:5]],
        "series": series,
    }


# ---------------- Tagasiside ----------------

@router.get("/feedback/stats")
async def feedback_stats(cid: str, product_id: str | None = None, recipe_version_id: str | None = None,
                         token: str = Depends(require_token)):
    db = Supa(token)
    company = await require_company(db, cid)
    d = await load(db, cid, "products", "feedback", "recipe_versions")
    m = f(company["settings"].get("bayes_m", 5)) or 5
    ratings, global_mean = product_ratings(d["products"], d["feedback"], m)
    ratings.sort(key=lambda r: (r["bayes"] is None, -(r["bayes"] or 0)))

    rows = d["feedback"]
    if product_id:
        rows = [x for x in rows if x["product_id"] == product_id]
    if recipe_version_id:
        rows = [x for x in rows if x["recipe_version_id"] == recipe_version_id]
    criteria = {c: st.describe([x[c] for x in rows]) | {"label": CRITERIA_LABELS[c]} for c in CRITERIA}
    buy = [x["would_buy_again"] for x in rows if x["would_buy_again"] is not None]

    versions = []
    if product_id:
        for r in sorted((r for r in d["recipe_versions"] if r["product_id"] == product_id), key=lambda r: r["version_no"]):
            vals = [x["overall"] for x in d["feedback"] if x["recipe_version_id"] == r["id"]]
            ds = st.describe(vals)
            versions.append({"id": r["id"], "version_no": r["version_no"], "notes": r["notes"],
                             "n": ds["n"], "mean": ds["mean"], "ci": ds["ci"],
                             "bayes": st.bayesian_average(ds["n"], ds["mean"], m, global_mean)})
    return {
        "global_mean": global_mean,
        "bayes_m": m,
        "ratings": ratings,
        "criteria": criteria,
        "n": len(rows),
        "would_buy_again": {"yes": sum(buy), "n": len(buy), "share": sum(buy) / len(buy) if buy else None},
        "comments": [{"comment": x["comment"], "overall": x["overall"], "created_at": x["created_at"],
                      "product_id": x["product_id"]} for x in reversed(rows) if x.get("comment")][:30],
        "versions": versions,
    }


@router.post("/feedback/compare")
async def feedback_compare(cid: str, body: CompareIn, token: str = Depends(require_token)):
    db = Supa(token)
    await require_company(db, cid)
    rows = await db.select("feedback", company_id=f"eq.{cid}")

    def pick(g):
        return [x[body.criterion] for x in rows if x["product_id"] == g.product_id
                and (g.recipe_version_id is None or x["recipe_version_id"] == g.recipe_version_id)]
    res = st.compare_groups(pick(body.a), pick(body.b))
    res["criterion"] = CRITERIA_LABELS[body.criterion]
    return res


# ---------------- Üritused ----------------

def event_items(lines, names) -> list[PortfolioItem]:
    items = []
    for x in lines:
        lo, mo, hi = x["demand_low"], x["demand_mode"], x["demand_high"]
        if hi == 0:
            continue
        items.append(PortfolioItem(names.get(x["product_id"], "?"), x["planned_quantity"], f(x["sale_price"]),
                                   f(x["unit_cost"]), DemandSpec("triangular", lo, mo, hi), f(x["salvage_value"])))
    return items


def analyze_event(e, lines, names, n, seed) -> dict:
    fixed = event_fixed(e)
    bk = be.event_breakeven(fixed, [be.EventLine(names.get(x["product_id"], "?"), f(x["sale_price"]),
                                                 f(x["unit_cost"]), x["planned_quantity"]) for x in lines])
    items = event_items(lines, names)
    sim = simulate_portfolio(items, fixed, n, seed) if items else None
    return {"event": e, "breakeven": bk, "simulation": sim,
            "missing_demand": len(items) < len(lines)}


@router.get("/events/{eid}/analysis")
async def event_analysis(cid: str, eid: str, n: int = 10_000, seed: int = 12345,
                         token: str = Depends(require_token)):
    if not 100 <= n <= 100_000:
        raise HTTPException(422, "Simulatsioonide arv peab olema 100–100 000.")
    db = Supa(token)
    await require_company(db, cid)
    events, lines, products = await asyncio.gather(
        db.select("events", id=f"eq.{eid}", company_id=f"eq.{cid}"),
        db.select("event_products", event_id=f"eq.{eid}"),
        db.select("products", company_id=f"eq.{cid}", select="id,name"))
    if not events:
        raise HTTPException(404, "Üritust ei leitud.")
    try:
        return analyze_event(events[0], lines, {p["id"]: p["name"] for p in products}, n, seed)
    except ValueError as e:
        raise HTTPException(422, str(e))


@router.get("/events/compare")
async def events_compare(cid: str, n: int = 5000, seed: int = 12345, include_done: bool = False,
                         token: str = Depends(require_token)):
    db = Supa(token)
    await require_company(db, cid)
    d = await load(db, cid, "events", "event_products", "products")
    names = {p["id"]: p["name"] for p in d["products"]}
    out = []
    for e in d["events"]:
        if e["status"] == "cancelled" or (e["status"] == "done" and not include_done):
            continue
        lines = [x for x in d["event_products"] if x["event_id"] == e["id"]]
        if not lines:
            continue
        try:
            a = analyze_event(e, lines, names, n, seed)
        except ValueError:
            continue
        sim = a["simulation"]
        out.append({
            "id": e["id"], "name": e["name"], "event_date": e["event_date"], "is_demo": e["is_demo"],
            "capital": a["breakeven"]["required_capital"],
            "break_even_units": a["breakeven"]["break_even_units"],
            "min_sell_share": a["breakeven"]["min_sell_share"],
            "roi_max": a["breakeven"]["roi_max"],
            "expected_profit": sim["summary"]["expected_profit"] if sim else None,
            "p_loss": sim["summary"]["p_loss"] if sim else None,
            "expected_roi": (sim["summary"]["expected_profit"] / a["breakeven"]["required_capital"]
                             if sim and a["breakeven"]["required_capital"] > 0 else None),
            "optimal": [{"name": i["name"], "planned": i["quantity"], "optimal_q": i["optimal_q"]}
                        for i in sim["items"]] if sim else [],
        })
    return {"events": out, "n_simulations": n, "seed": seed}


# ---------------- Ajalugu: simulatsioon vs tegelikkus ----------------

@router.get("/history")
async def history(cid: str, token: str = Depends(require_token)):
    db = Supa(token)
    await require_company(db, cid)
    d = await load(db, cid, "events", "event_products", "sales", "expenses", "products", "simulations")
    names = {p["id"]: p["name"] for p in d["products"]}
    rows = []
    for e in d["events"]:
        sales = [s for s in d["sales"] if s["event_id"] == e["id"]]
        if not sales:
            continue
        revenue = sum(f(s["revenue"]) for s in sales)
        costs = sum(f(x["amount"]) for x in d["expenses"] if x["event_id"] == e["id"])
        sims = [s for s in d["simulations"] if s["event_id"] == e["id"]]
        sim = sims[0] if sims else None  # uusim
        expected = (sim["results"].get("recommended") or sim["results"].get("summary") or {}).get("expected_profit") if sim else None
        p5 = (sim["results"].get("summary") or {}).get("p5") if sim else None
        p95 = (sim["results"].get("summary") or {}).get("p95") if sim else None
        actual = revenue - costs
        lines = {x["product_id"]: x for x in d["event_products"] if x["event_id"] == e["id"]}
        products = []
        for s in sales:
            ep = lines.get(s["product_id"])
            products.append({
                "name": names.get(s["product_id"], "?"), "produced": s["produced_qty"], "sold": s["sold_qty"],
                "unsold": s["unsold_qty"], "revenue": f(s["revenue"]), "sold_out": s["sold_out"],
                "demand_estimate": [ep["demand_low"], ep["demand_mode"], ep["demand_high"]] if ep else None,
                "within_estimate": (ep["demand_low"] <= s["sold_qty"] <= ep["demand_high"]) if ep else None,
            })
        rows.append({
            "event_id": e["id"], "name": e["name"], "event_date": e["event_date"], "is_demo": e["is_demo"],
            "revenue": revenue, "costs": costs, "actual_profit": actual,
            "simulation": {"id": sim["id"], "name": sim["name"], "expected_profit": expected, "p5": p5, "p95": p95} if sim else None,
            "deviation": actual - expected if expected is not None else None,
            "within_90": (p5 <= actual <= p95) if p5 is not None else None,
            "products": products,
        })

    # Iga toote varasemad müügikogused empiirilise jaotuse jaoks.
    # NB! Kui kõik müüdi ära, oli tegelik nõudlus >= müük (tsenseeritud vaatlus).
    empirical = defaultdict(lambda: {"samples": [], "censored": 0})
    for s in d["sales"]:
        em = empirical[s["product_id"]]
        em["samples"].append(s["sold_qty"])
        em["censored"] += int(s["sold_out"])
    calib = [{"product_id": k, "name": names.get(k, "?"), "samples": v["samples"], "censored": v["censored"],
              "n": len(v["samples"]), "mean": float(np.mean(v["samples"])),
              "usable": len(v["samples"]) >= 3} for k, v in empirical.items()]
    return {"events": rows, "demand_history": calib}


# ---------------- Finantsanalüüs ----------------

@router.get("/finance")
async def finance(cid: str, token: str = Depends(require_token)):
    db = Supa(token)
    await require_company(db, cid)
    d = await load(db, cid, "products", "recipe_versions", "ingredients", "sales", "expenses", "events")
    costs = current_costs(d["products"], d["recipe_versions"], d["ingredients"])
    rc = recipe_costs(d["recipe_versions"], d["ingredients"])
    ev_date = {e["id"]: e["event_date"] for e in d["events"]}

    monthly = defaultdict(lambda: {"revenue": 0.0, "expenses": 0.0})
    for s in d["sales"]:
        monthly[ev_date.get(s["event_id"], s["recorded_at"])[:7]]["revenue"] += f(s["revenue"])
    for x in d["expenses"]:
        monthly[x["spent_on"][:7]]["expenses"] += f(x["amount"])
    months = [{"month": k, **v, "profit": v["revenue"] - v["expenses"]} for k, v in sorted(monthly.items())]

    by_cat = defaultdict(float)
    for x in d["expenses"]:
        by_cat[x["category"]] += f(x["amount"])

    units = []
    for p in d["products"]:
        if p["archived"]:
            continue
        c = costs.get(p["id"])
        econ = be.unit_economics(f(p["sale_price"]), c) if c is not None else None
        hist = [{"version_no": r["version_no"], "unit_cost": rc[r["id"]]}
                for r in sorted(d["recipe_versions"], key=lambda r: r["version_no"]) if r["product_id"] == p["id"]]
        units.append({"product_id": p["id"], "name": p["name"], "price": f(p["sale_price"]),
                      "economics": econ, "cost_history": hist})
    revenue = sum(f(s["revenue"]) for s in d["sales"])
    exp = sum(f(x["amount"]) for x in d["expenses"])
    return {"months": months, "expenses_by_category": dict(by_cat), "units": units,
            "totals": {"revenue": revenue, "expenses": exp, "profit": revenue - exp,
                       "margin": (revenue - exp) / revenue if revenue else None}}
