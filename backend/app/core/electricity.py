"""Küpsetamise elektrikulu arvutus Eleringi börsihindade põhjal.

Hinnad on Eleringi API-s EUR/MWh ja iga kirje kehtib ajatemplist kuni järgmise
kirjeni (alates 01.10.2025 on samm 15 minutit, varem 60 minutit).
"""
from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

TALLINN = ZoneInfo("Europe/Tallinn")


@dataclass
class Tariff:
    package: str = "spot"                 # spot | fixed
    fixed_price: float = 0.0              # €/kWh ilma KM-ta (fikseeritud pakett)
    seller_margin: float = 0.0            # €/kWh müüja marginaal (börsipakett)
    network_day: float = 0.0              # €/kWh võrgutasu päeval
    network_night: float = 0.0            # €/kWh võrgutasu öösel / nädalavahetusel
    renewable_fee: float = 0.0            # €/kWh taastuvenergia tasu
    excise: float = 0.0                   # €/kWh elektriaktsiis
    vat: float = 0.24                     # käibemaks
    day_start: int = 7
    day_end: int = 22

    def validate(self) -> None:
        if self.package not in ("spot", "fixed"):
            raise ValueError("Elektripakett peab olema 'spot' või 'fixed'.")
        vals = [self.fixed_price, self.seller_margin, self.network_day, self.network_night,
                self.renewable_fee, self.excise, self.vat]
        if any(v < 0 for v in vals):
            raise ValueError("Tariifid ei saa olla negatiivsed.")


@dataclass
class PricePoint:
    ts: datetime        # UTC, intervalli algus
    price_mwh: float


def is_day(ts_utc: datetime, t: Tariff) -> bool:
    local = ts_utc.astimezone(TALLINN)
    return local.weekday() < 5 and t.day_start <= local.hour < t.day_end


def interval_length(prices: list[PricePoint]) -> timedelta:
    if len(prices) >= 2:
        return prices[1].ts - prices[0].ts
    return timedelta(hours=1)


def compute_cost(prices: list[PricePoint], start: datetime, duration_h: float,
                 tariff: Tariff, power_kw: float | None = None,
                 energy_kwh: float | None = None) -> dict:
    tariff.validate()
    if duration_h <= 0:
        raise ValueError("Küpsetamise kestus peab olema positiivne.")
    if energy_kwh is None and power_kw is None:
        raise ValueError("Sisesta ahju võimsus (kW) või mõõdetud energiakulu (kWh).")
    if start.tzinfo is None:
        start = start.replace(tzinfo=TALLINN)
    start = start.astimezone(timezone.utc)
    end = start + timedelta(hours=duration_h)
    if energy_kwh is not None:
        if energy_kwh < 0:
            raise ValueError("Energiakulu ei saa olla negatiivne.")
        power_kw = energy_kwh / duration_h
    if power_kw < 0:
        raise ValueError("Võimsus ei saa olla negatiivne.")

    prices = sorted(prices, key=lambda p: p.ts)
    if tariff.package == "fixed" and not prices:
        # Fikseeritud paketi korral pole börsihindu vaja; päeva/öö võrgutasu jaoks
        # jagame aja siiski 15-minutilisteks lõikudeks.
        t0 = start.replace(minute=start.minute - start.minute % 15, second=0, microsecond=0)
        prices = []
        while t0 < end:
            prices.append(PricePoint(t0, 0.0))
            t0 += timedelta(minutes=15)
    step = interval_length(prices)
    rows, covered = [], 0.0
    for p in prices:
        a, b = max(start, p.ts), min(end, p.ts + step)
        if b <= a:
            continue
        hours = (b - a).total_seconds() / 3600
        covered += hours
        kwh = power_kw * hours
        day = is_day(p.ts, tariff)
        energy_rate = (p.price_mwh / 1000 + tariff.seller_margin) if tariff.package == "spot" else tariff.fixed_price
        rows.append({
            "ts": p.ts.isoformat(),
            "kwh": kwh,
            "price_mwh": p.price_mwh,
            "energy": kwh * energy_rate,
            "network": kwh * (tariff.network_day if day else tariff.network_night),
            "day": day,
        })
    if tariff.package == "spot" and covered + 1e-6 < duration_h:
        raise ValueError("Valitud ajavahemiku kohta puuduvad osaliselt börsihinnad.")

    total_kwh = power_kw * duration_h
    energy = sum(r["energy"] for r in rows) if tariff.package == "spot" else total_kwh * tariff.fixed_price
    spot_only = sum(r["kwh"] * r["price_mwh"] / 1000 for r in rows)
    margin = total_kwh * tariff.seller_margin if tariff.package == "spot" else 0.0
    network = sum(r["network"] for r in rows)
    renewable = total_kwh * tariff.renewable_fee
    excise = total_kwh * tariff.excise
    net = energy + network + renewable + excise
    vat = net * tariff.vat
    return {
        "kwh": total_kwh,
        "breakdown": {
            "spot": spot_only if tariff.package == "spot" else None,
            "seller_margin": margin,
            "energy": energy,
            "network": network,
            "renewable_fee": renewable,
            "excise": excise,
            "vat": vat,
        },
        "total_without_vat": net,
        "total": net + vat,
        "avg_price_kwh": (net + vat) / total_kwh if total_kwh > 0 else None,
        "intervals": rows,
    }
