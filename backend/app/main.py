"""
 Creates the FastAPI application.
 Defines a GET endpoint at /health.
 Returns a JSON response with status ok.
"""
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.bookings import router as bookings_router
from app.api.events import router as events_router
from app.api.protected import router as protected_router
from app.api.auth import router as auth_router
from app.core.config import settings


app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings.frontend_origin],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router)
app.include_router(protected_router)
app.include_router(events_router)
app.include_router(bookings_router)

@app.get("/health")
def health_check():
    return {"status": "ok"}
