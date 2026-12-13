import os
from pathlib import Path

from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parent.parent / ".env")

SUPABASE_URL = os.getenv("SUPABASE_URL", "").strip().rstrip("/").removesuffix("/rest/v1")
# Avalik võti: uus "publishable key" (sb_publishable_...) või vana "anon" võti
SUPABASE_ANON_KEY = os.getenv("SUPABASE_PUBLISHABLE_KEY") or os.getenv("SUPABASE_ANON_KEY", "")
# Salajane võti: uus "secret key" (sb_secret_...) või vana "service_role" võti.
# Kasutatakse AINULT elektrihindade vahemällu kirjutamiseks.
SUPABASE_SERVICE_KEY = os.getenv("SUPABASE_SECRET_KEY") or os.getenv("SUPABASE_SERVICE_ROLE_KEY", "")
CORS_ORIGINS = [o.strip() for o in os.getenv("CORS_ORIGINS", "http://localhost:5173").split(",") if o.strip()]
ELERING_URL = os.getenv("ELERING_URL", "https://dashboard.elering.ee/api/nps/price")
