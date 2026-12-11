"""
 Creates the FastAPI application.
 Defines a GET endpoint at /health.
 Returns a JSON response with status ok.
"""
from app.api.protected import router as protected_router
from fastapi import FastAPI

from app.api.auth import router as auth_router


app = FastAPI()

app.include_router(auth_router)
app.include_router(protected_router)

@app.get("/health")
def health_check():
    return {"status": "ok"}
