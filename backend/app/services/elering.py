"""Eleringi börsihinna API (https://dashboard.elering.ee/assets/api-doc.html).

GET /api/nps/price?start=<ISO UTC>&end=<ISO UTC>
Vastus: {"success": true, "data": {"ee": [{"timestamp": <unix s>, "price": <EUR/MWh>}, ...], "fi": [...], ...}}
"""
from __future__ import annotations

import logging
from datetime import datetime, timedelta, timezone

import httpx

from .. import config
from ..core.electricity import PricePoint
from .supa import Supa

log = logging.getLogger(__name__)


class EleringError(Exception):
    pass


def _iso(dt: datetime) -> str:
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z")


async def fetch_from_api(start: datetime, end: datetime, area: str = "ee") -> list[PricePoint]:
    try:
        async with httpx.AsyncClient(timeout=10) as client:
            r = await client.get(config.ELERING_URL, params={"start": _iso(start), "end": _iso(end)})
        r.raise_for_status()
        body = r.json()
    except (httpx.HTTPError, ValueError) as e:
        raise EleringError(f"Eleringi API ei vasta: {e}") from e
    if not body.get("success"):
        raise EleringError("Eleringi API tagastas vea.")
    rows = body.get("data", {}).get(area, [])
    return [PricePoint(datetime.fromtimestamp(x["timestamp"], tz=timezone.utc), float(x["price"])) for x in rows]


async def get_prices(start: datetime, end: datetime, token: str | None, area: str = "ee") -> tuple[list[PricePoint], str]:
    """Hinnad ajavahemikule. Esmalt vaadatakse andmebaasi vahemälu, puudumisel küsitakse API-st.

    Tagastab (hinnad, allikas), kus allikas on 'cache' või 'api'.
    """
    # Päringuvahemik laiendatakse tunni võrra, et ka osaliselt kattuv esimene intervall tuleks kaasa
    q_start = start - timedelta(hours=1)
    try:
        cached = await Supa(token).query("electricity_prices", [
            ("select", "ts,price_eur_mwh"), ("area", f"eq.{area}"),
            ("ts", f"gte.{_iso(q_start)}"), ("ts", f"lt.{_iso(end)}"), ("order", "ts")])
        points = [PricePoint(datetime.fromisoformat(r["ts"]), float(r["price_eur_mwh"])) for r in cached]
        if points and points[0].ts <= start and _covers(points, end):
            return points, "cache"
    except Exception as e:  # vahemälu viga ei tohi takistada API kasutamist
        log.warning("Elektrihindade vahemälu lugemine ebaõnnestus: %s", e)

    points = await fetch_from_api(q_start, end, area)
    if not points:
        raise EleringError("Valitud ajavahemiku kohta hindu ei leitud (tulevikuhinnad avaldatakse eelmisel päeval).")
    if config.SUPABASE_SERVICE_KEY:
        try:
            await Supa(service=True).insert(
                "electricity_prices",
                [{"area": area, "ts": p.ts.isoformat(), "price_eur_mwh": p.price_mwh} for p in points],
                upsert=True)
        except Exception as e:
            log.warning("Elektrihindade salvestamine ebaõnnestus: %s", e)
    return points, "api"


def _covers(points: list[PricePoint], end: datetime) -> bool:
    step = points[1].ts - points[0].ts if len(points) > 1 else timedelta(hours=1)
    if points[-1].ts + step < end:
        return False
    return all(b.ts - a.ts <= step for a, b in zip(points, points[1:]))
