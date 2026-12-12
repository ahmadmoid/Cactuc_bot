import sqlite3
from pathlib import Path
from .config import settings

def _db_path():
    p = Path(settings.data_dir)
    p.mkdir(parents=True, exist_ok=True)
    return p / "cactuc.sqlite3"

def connect():
    conn = sqlite3.connect(_db_path(), timeout=20)
    conn.row_factory = sqlite3.Row
    return conn

def init_db():
    with connect() as c:
        c.execute("""CREATE TABLE IF NOT EXISTS profiles (
            user_id INTEGER PRIMARY KEY,
            display_name TEXT NOT NULL,
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        )""")
        c.execute("""CREATE TABLE IF NOT EXISTS preferences (
            user_id INTEGER PRIMARY KEY,
            board_theme TEXT NOT NULL DEFAULT 'wood',
            piece_theme TEXT NOT NULL DEFAULT 'green_blue',
            music_enabled INTEGER NOT NULL DEFAULT 1,
            FOREIGN KEY(user_id) REFERENCES profiles(user_id)
        )""")
        c.commit()

def get_profile(user_id):
    with connect() as c:
        row = c.execute("SELECT user_id, display_name FROM profiles WHERE user_id=?", (int(user_id),)).fetchone()
        return dict(row) if row else None

def create_profile(user_id, display_name):
    with connect() as c:
        c.execute("INSERT INTO profiles(user_id, display_name) VALUES(?, ?) "
                  "ON CONFLICT(user_id) DO UPDATE SET display_name=excluded.display_name",
                  (int(user_id), display_name))
        c.execute("INSERT OR IGNORE INTO preferences(user_id) VALUES(?)", (int(user_id),))
        c.commit()

def get_preferences(user_id):
    with connect() as c:
        row = c.execute("SELECT board_theme, piece_theme, music_enabled FROM preferences WHERE user_id=?",
                        (int(user_id),)).fetchone()
        if not row:
            return {"board_theme": "wood", "piece_theme": "green_blue", "music_enabled": True}
        return {"board_theme": row["board_theme"], "piece_theme": row["piece_theme"],
                "music_enabled": bool(row["music_enabled"])}

def save_preferences(user_id, board_theme, piece_theme, music_enabled):
    allowed_boards = {"wood", "onyx", "emerald"}
    allowed_pieces = {"green_blue", "gold_silver", "red_white"}
    if board_theme not in allowed_boards or piece_theme not in allowed_pieces:
        raise ValueError("Invalid preference")
    with connect() as c:
        c.execute("INSERT OR IGNORE INTO preferences(user_id) VALUES(?)", (int(user_id),))
        c.execute("""UPDATE preferences SET board_theme=?, piece_theme=?, music_enabled=?
                     WHERE user_id=?""",
                  (board_theme, piece_theme, int(bool(music_enabled)), int(user_id)))
        c.commit()
