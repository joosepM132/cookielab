from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from . import config
from .routers import company, electricity, simulation

app = FastAPI(title="CookieLab API", version="1.0.0",
              description="Monte Carlo riskianalüüs, optimeerimine ja statistika väikeettevõtetele.")

# Lubatud on CORS_ORIGINS ja selle projekti Verceli eelvaate-aadressid (cookielab-*.vercel.app)
app.add_middleware(CORSMiddleware, allow_origins=config.CORS_ORIGINS,
                   allow_origin_regex=r"https://cookielab[a-z0-9-]*\.vercel\.app", allow_credentials=True,
                   allow_methods=["*"], allow_headers=["*"])

app.include_router(simulation.router)
app.include_router(company.router)
app.include_router(electricity.router)


@app.get("/api/health")
def health():
    return {"status": "ok", "supabase_configured": bool(config.SUPABASE_URL and config.SUPABASE_ANON_KEY)}
