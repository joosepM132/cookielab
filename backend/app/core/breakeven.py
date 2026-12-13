"""Müügiürituse tasuvusanalüüs ja toote omahinna arvutus."""
from __future__ import annotations

from dataclasses import dataclass


@dataclass
class EventLine:
    name: str
    price: float
    unit_cost: float
    quantity: int


def unit_cost(ingredients_cost: float, energy_cost: float, other_cost: float,
              batch_yield: float, packaging_per_unit: float) -> float:
    """Omahind tk kohta = (tooraine + energia + muu) / partii suurus + pakend."""
    if batch_yield <= 0:
        raise ValueError("Partii suurus peab olema positiivne.")
    return (ingredients_cost + energy_cost + other_cost) / batch_yield + packaging_per_unit


def unit_economics(price: float, cost: float) -> dict:
    profit = price - cost
    return {
        "unit_cost": cost,
        "unit_profit": profit,
        "margin": profit / price if price > 0 else None,      # kasumimarginaal
        "markup": profit / cost if cost > 0 else None,        # juurdehindlus
    }


def event_breakeven(fixed_costs: float, lines: list[EventLine], chart_points: int = 51) -> dict:
    if fixed_costs < 0:
        raise ValueError("Püsikulud ei saa olla negatiivsed.")
    for ln in lines:
        if ln.price < 0 or ln.unit_cost < 0 or ln.quantity < 0:
            raise ValueError(f"Toote '{ln.name}' andmed ei saa olla negatiivsed.")

    production = sum(ln.unit_cost * ln.quantity for ln in lines)
    units = sum(ln.quantity for ln in lines)
    capital = fixed_costs + production
    max_revenue = sum(ln.price * ln.quantity for ln in lines)
    max_profit = max_revenue - capital

    # Kõik tooted on enne üritust valmis tehtud -> kulud on üritusel "uppunud".
    # Tasuvuspunkt: müüa tuleb nii suur osa toodangust, et käive = kogukulud.
    share = capital / max_revenue if max_revenue > 0 else None
    reachable = share is not None and share <= 1
    be_units = share * units if share is not None else None

    # Klassikaline katteanalüüs (toodetakse ainult müüdav kogus): F / kaalutud ühikukate
    margin_total = sum((ln.price - ln.unit_cost) * ln.quantity for ln in lines)
    avg_margin = margin_total / units if units else 0
    be_contribution = fixed_costs / avg_margin if avg_margin > 0 else None

    xs = [i / (chart_points - 1) for i in range(chart_points)]
    chart = {
        "sold_share": [x * 100 for x in xs],
        "units": [x * units for x in xs],
        "revenue": [x * max_revenue for x in xs],
        "cost": [capital for _ in xs],
        "profit": [x * max_revenue - capital for x in xs],
    }
    return {
        "fixed_costs": fixed_costs,
        "production_cost": production,
        "required_capital": capital,
        "total_cost": capital,
        "total_units": units,
        "max_revenue": max_revenue,
        "max_profit": max_profit,
        "roi_max": max_profit / capital if capital > 0 else None,
        "break_even_revenue": capital,
        "break_even_units": be_units,
        "min_sell_share": share,
        "break_even_reachable": reachable,
        "break_even_units_contribution": be_contribution,
        "chart": chart,
    }
