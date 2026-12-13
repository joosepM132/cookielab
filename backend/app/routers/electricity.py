from __future__ import annotations

from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException

from ..core.electricity import TALLINN, Tariff, compute_cost
from ..deps import optional_token
from ..schemas import ElectricityIn
from ..services.elering import EleringError, get_prices

router = APIRouter(prefix="/api/electricity", tags=["elekter"])


@router.get("/prices")
async def prices(day: str, token: str | None = Depends(optional_token)):
    """Ühe kalendripäeva (Eesti aeg) börsihinnad, €/MWh."""
    try:
        d = datetime.fromisoformat(day).replace(tzinfo=TALLINN)
    except ValueError:
        raise HTTPException(422, "Kuupäev peab olema kujul AAAA-KK-PP.")
    start = d.astimezone(timezone.utc)
    end = (d + timedelta(days=1)).astimezone(timezone.utc)
    try:
        pts, source = await get_prices(start, end, token)
    except EleringError as e:
        raise HTTPException(502, str(e))
    pts = [p for p in pts if start <= p.ts < end]
    return {"source": source, "prices": [{"ts": p.ts.isoformat(), "price_mwh": p.price_mwh} for p in pts]}


@router.post("/cost")
async def cost(body: ElectricityIn, token: str | None = Depends(optional_token)):
    start = body.start if body.start.tzinfo else body.start.replace(tzinfo=TALLINN)
    end = start + timedelta(hours=body.duration_h)
    tariff = Tariff(**body.tariff.model_dump())
    pts, source = [], None
    if tariff.package == "spot":
        try:
            pts, source = await get_prices(start, end, token)
        except EleringError as e:
            raise HTTPException(502, f"{e} Sisesta elektrikulu käsitsi või vali fikseeritud pakett.")
    try:
        result = compute_cost(pts, start, body.duration_h, tariff, body.power_kw, body.energy_kwh)
    except ValueError as e:
        raise HTTPException(422, str(e))
    result["source"] = source
    return result
