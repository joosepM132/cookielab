from datetime import datetime, timedelta, timezone

from fastapi.testclient import TestClient

from app.core.electricity import PricePoint
from app.main import app
from app.services import elering

client = TestClient(app)

BASE = {
    "quantity": 100, "price": 2.0, "unit_cost": 0.6, "fixed_costs": 20,
    "demand": {"distribution": "triangular", "low": 40, "mode": 80, "high": 140},
    "n_simulations": 10000, "seed": 42, "target_profit": 50, "max_loss_probability": 0.1,
}


def test_health():
    assert client.get("/api/health").json()["status"] == "ok"


def test_simulate_reproducible():
    a = client.post("/api/simulate", json=BASE).json()
    b = client.post("/api/simulate", json=BASE).json()
    assert a["seed"] == 42
    assert a["summary"] == b["summary"]
    assert a["strategies"]["balanced"]["feasible"]
    assert len(a["charts"]["curve"]["q"]) > 10
    assert len(a["charts"]["heatmap"]["expected_profit"]) == 7


def test_simulate_validation_errors():
    bad = {**BASE, "demand": {"distribution": "triangular", "low": 100, "mode": 50, "high": 140}}
    r = client.post("/api/simulate", json=bad)
    assert r.status_code == 422 and "pessimistlik" in r.json()["detail"]
    r = client.post("/api/simulate", json={**BASE, "n_simulations": 200_000})
    assert r.status_code == 422


def test_simulate_infeasible_reported():
    r = client.post("/api/simulate", json={**BASE, "target_profit": 5000, "strategy": "conservative"}).json()
    assert r["strategies"]["conservative"]["feasible"] is False
    assert r["recommended"] is None


def test_simulate_save_requires_login():
    r = client.post("/api/simulate", json={**BASE, "save": True})
    assert r.status_code == 401


def test_breakeven_endpoint():
    r = client.post("/api/breakeven", json={"fixed_costs": 20, "lines": [
        {"name": "A", "price": 2, "unit_cost": 0.5, "quantity": 100}]}).json()
    assert r["min_sell_share"] == 0.35


def test_electricity_cost_with_mocked_api(monkeypatch):
    async def fake(start, end, token, area="ee"):
        t0 = datetime(2026, 12, 14, 8, 0, tzinfo=timezone.utc)
        return [PricePoint(t0 + timedelta(minutes=15 * i), 120.0) for i in range(40)], "api"
    monkeypatch.setattr("app.routers.electricity.get_prices", fake)
    r = client.post("/api/electricity/cost", json={
        "start": "2026-12-14T12:00:00", "duration_h": 1.5, "power_kw": 2.0,
        "tariff": {"package": "spot", "network_day": 0.05, "network_night": 0.03, "vat": 0.24}})
    assert r.status_code == 200
    body = r.json()
    assert abs(body["kwh"] - 3.0) < 1e-9
    assert abs(body["breakdown"]["spot"] - 0.36) < 1e-9


def test_electricity_api_failure(monkeypatch):
    async def broken(start, end, token, area="ee"):
        raise elering.EleringError("Eleringi API ei vasta")
    monkeypatch.setattr("app.routers.electricity.get_prices", broken)
    r = client.post("/api/electricity/cost", json={"start": "2026-12-14T12:00:00", "duration_h": 1, "power_kw": 2})
    assert r.status_code == 502 and "käsitsi" in r.json()["detail"]
    # fikseeritud pakett töötab ka ilma API-ta
    r = client.post("/api/electricity/cost", json={"start": "2026-12-14T12:00:00", "duration_h": 1, "power_kw": 2,
                                                    "tariff": {"package": "fixed", "fixed_price": 0.15}})
    assert r.status_code == 200
