import os
from dataclasses import dataclass

@dataclass(frozen=True)
class Settings:
    bot_token: str = os.getenv("BOT_TOKEN", "").strip()
    bot_username: str = os.getenv("BOT_USERNAME", "").strip().lstrip("@")
    public_base_url: str = os.getenv("PUBLIC_BASE_URL", "").strip().rstrip("/")
    about_text: str = os.getenv("ABOUT_TEXT", "کاکتوس؛ خانه بازی نه‌رگک هراتی در تلگرام 🌵")
    data_dir: str = os.getenv("DATA_DIR", "./data")
    webhook_secret: str = os.getenv("WEBHOOK_SECRET", "").strip()
    admin_id: int = int(os.getenv("ADMIN_ID") or "8545093827")

settings = Settings()
