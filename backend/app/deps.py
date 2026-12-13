from fastapi import Header, HTTPException


def bearer(authorization: str | None) -> str | None:
    if authorization and authorization.lower().startswith("bearer "):
        return authorization[7:].strip()
    return None


async def optional_token(authorization: str | None = Header(None)) -> str | None:
    return bearer(authorization)


async def require_token(authorization: str | None = Header(None)) -> str:
    token = bearer(authorization)
    if not token:
        raise HTTPException(401, "Logi sisse.")
    return token
