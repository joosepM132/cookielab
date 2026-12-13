"""Õhuke klient Supabase'i REST (PostgREST) API jaoks.

Päringud tehakse kasutaja enda JWT-ga, seega kehtivad andmebaasi RLS-reeglid:
backend ei näe kunagi rohkem andmeid kui kasutaja ise.
"""
from __future__ import annotations

from typing import Any

import httpx
from fastapi import HTTPException

from .. import config


class Supa:
    def __init__(self, token: str | None = None, service: bool = False):
        if not config.SUPABASE_URL or not config.SUPABASE_ANON_KEY:
            raise HTTPException(500, "Supabase ei ole seadistatud (vaata backend/.env).")
        key = config.SUPABASE_SERVICE_KEY if service else config.SUPABASE_ANON_KEY
        self.headers = {"apikey": key}
        if service:
            # Vanad võtmed on JWT-d ja käivad ka Authorization päisesse. Uus sb_secret_ võti
            # ei ole JWT – selle puhul piisab apikey päisest.
            if not key.startswith("sb_"):
                self.headers["Authorization"] = f"Bearer {key}"
        elif token:
            self.headers["Authorization"] = f"Bearer {token}"  # kasutaja JWT -> RLS kehtib
        self.base = f"{config.SUPABASE_URL}/rest/v1"

    async def _request(self, method: str, path: str, **kw) -> Any:
        async with httpx.AsyncClient(timeout=15) as client:
            r = await client.request(method, f"{self.base}/{path}", headers={**self.headers, **kw.pop("headers", {})}, **kw)
        if r.status_code == 401:
            raise HTTPException(401, "Sessioon on aegunud, logi uuesti sisse.")
        if r.status_code >= 400:
            try:
                msg = r.json().get("message", r.text)
            except ValueError:
                msg = r.text
            raise HTTPException(400 if r.status_code < 500 else 502, f"Andmebaasi viga: {msg}")
        return r.json() if r.content else None

    async def select(self, table: str, **params: str) -> list[dict]:
        params.setdefault("select", "*")
        return await self._request("GET", table, params=params)

    async def query(self, table: str, params: list[tuple[str, str]]) -> list[dict]:
        """Kui sama veergu on vaja filtreerida mitu korda (nt ts >= a ja ts < b)."""
        return await self._request("GET", table, params=params)

    async def insert(self, table: str, rows: dict | list[dict], upsert: bool = False) -> list[dict]:
        prefer = "return=representation"
        if upsert:
            prefer += ",resolution=merge-duplicates"
        return await self._request("POST", table, json=rows, headers={"Prefer": prefer})


async def require_company(db: Supa, company_id: str) -> dict:
    rows = await db.select("companies", id=f"eq.{company_id}", select="id,name,settings")
    if not rows:
        raise HTTPException(403, "Sul puudub ligipääs sellele ettevõttele.")
    return rows[0]
