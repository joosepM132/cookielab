from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


class DemandIn(BaseModel):
    distribution: Literal["triangular", "normal", "poisson", "empirical"] = "triangular"
    low: float = Field(0, ge=0)
    mode: float = Field(0, ge=0)
    high: float = Field(0, ge=0)
    samples: list[float] = []


class SimulationIn(BaseModel):
    name: str | None = None
    quantity: int = Field(..., ge=0, le=1_000_000)
    price: float = Field(..., gt=0)
    unit_cost: float = Field(..., ge=0)
    fixed_costs: float = Field(0, ge=0)
    salvage: float = Field(0, ge=0)
    demand: DemandIn
    n_simulations: int = Field(10_000, ge=100, le=100_000)
    seed: int | None = Field(None, ge=0, le=2**31 - 1)
    target_profit: float = 0
    max_loss_probability: float = Field(0.2, ge=0, le=1)
    budget: float | None = Field(None, ge=0)
    capacity: int | None = Field(None, ge=0)
    strategy: Literal["conservative", "balanced", "aggressive"] = "balanced"
    save: bool = False
    company_id: str | None = None
    event_id: str | None = None
    product_id: str | None = None


class BreakevenLine(BaseModel):
    name: str
    price: float = Field(..., ge=0)
    unit_cost: float = Field(..., ge=0)
    quantity: int = Field(..., ge=0)


class BreakevenIn(BaseModel):
    fixed_costs: float = Field(0, ge=0)
    lines: list[BreakevenLine]


class GroupSel(BaseModel):
    product_id: str
    recipe_version_id: str | None = None
    label: str | None = None


class CompareIn(BaseModel):
    a: GroupSel
    b: GroupSel
    criterion: Literal["overall", "taste", "texture", "appearance", "size", "value_for_money"] = "overall"


class TariffIn(BaseModel):
    package: Literal["spot", "fixed"] = "spot"
    fixed_price: float = Field(0, ge=0)
    seller_margin: float = Field(0, ge=0)
    network_day: float = Field(0, ge=0)
    network_night: float = Field(0, ge=0)
    renewable_fee: float = Field(0, ge=0)
    excise: float = Field(0, ge=0)
    vat: float = Field(0.24, ge=0, le=1)


class ElectricityIn(BaseModel):
    start: datetime                       # kohalik aeg (Europe/Tallinn), kui ajavöönd puudub
    duration_h: float = Field(..., gt=0, le=48)
    power_kw: float | None = Field(None, ge=0, le=50)
    energy_kwh: float | None = Field(None, ge=0, le=500)
    tariff: TariffIn = TariffIn()
