import os
from dataclasses import dataclass

@dataclass(frozen=True)
class Settings:
    bot_token: str = os.getenv("BOT_TOKEN", "")
    bot_username: str = os.getenv("BOT_USERNAME", "").lstrip("@")
    public_base_url: str = os.getenv("PUBLIC_BASE_URL", "").rstrip("/")
    about_text: str = os.getenv("ABOUT_TEXT", "به Cactuc خوش آمدید؛ خانه بازی نه‌رگک هراتی.")
    data_dir: str = os.getenv("DATA_DIR", "./data")

settings = Settings()
