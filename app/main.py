import asyncio
from contextlib import asynccontextmanager
from pathlib import Path
from fastapi import FastAPI
from fastapi.responses import HTMLResponse
from fastapi.staticfiles import StaticFiles
from . import db
from .config import settings
from .bot import run_bot

HERE = Path(__file__).resolve().parent

@asynccontextmanager
async def lifespan(app: FastAPI):
    db.init_db()
    task = asyncio.create_task(run_bot()) if settings.bot_token else None
    yield
    if task:
        task.cancel()
        try:
            await task
        except asyncio.CancelledError:
            pass

app = FastAPI(title="Cactuc", lifespan=lifespan)
app.mount("/static", StaticFiles(directory=HERE / "static"), name="static")

@app.get("/health")
async def health():
    return {"ok": True, "service": "cactuc"}

@app.get("/", response_class=HTMLResponse)
async def home():
    return (HERE / "static" / "index.html").read_text(encoding="utf-8")
