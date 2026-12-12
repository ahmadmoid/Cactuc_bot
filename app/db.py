import sqlite3
from pathlib import Path
from .config import settings

def db_path():
    Path(settings.data_dir).mkdir(parents=True, exist_ok=True)
    return str(Path(settings.data_dir) / "cactuc.sqlite3")

def connect():
    conn = sqlite3.connect(db_path())
    conn.row_factory = sqlite3.Row
    return conn

def init_db():
    with connect() as conn:
        conn.execute("CREATE TABLE IF NOT EXISTS profiles (telegram_id INTEGER PRIMARY KEY, display_name TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)")
        conn.execute("CREATE TABLE IF NOT EXISTS preferences (telegram_id INTEGER PRIMARY KEY, board_theme TEXT NOT NULL DEFAULT 'wood', piece_theme TEXT NOT NULL DEFAULT 'green_blue', music_enabled INTEGER NOT NULL DEFAULT 1, menu_theme TEXT NOT NULL DEFAULT 'auto', FOREIGN KEY (telegram_id) REFERENCES profiles(telegram_id))")

def get_profile(user_id):
    with connect() as conn:
        row = conn.execute("SELECT telegram_id, display_name FROM profiles WHERE telegram_id=?", (user_id,)).fetchone()
        return dict(row) if row else None

def create_profile(user_id, display_name):
    with connect() as conn:
        conn.execute("INSERT INTO profiles(telegram_id, display_name) VALUES(?, ?) ON CONFLICT(telegram_id) DO UPDATE SET display_name=excluded.display_name", (user_id, display_name))
        conn.execute("INSERT OR IGNORE INTO preferences(telegram_id) VALUES(?)", (user_id,))

def get_preferences(user_id):
    with connect() as conn:
        row = conn.execute("SELECT board_theme, piece_theme, music_enabled, menu_theme FROM preferences WHERE telegram_id=?", (user_id,)).fetchone()
        return dict(row) if row else None
