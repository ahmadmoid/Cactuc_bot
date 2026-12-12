import asyncio
import secrets
import time
import random
import re
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Dict, Any
from urllib.parse import quote

from fastapi import FastAPI, Header, HTTPException, Request
from fastapi.responses import HTMLResponse
from fastapi.staticfiles import StaticFiles
from aiogram import Bot
from aiogram.types import Update

from . import db
from .config import settings
from .auth import validate_init_data
from .bot import build_dispatcher, configure_webhook
from . import game as rules


HERE = Path(__file__).resolve().parent
dp = build_dispatcher()
bot = None
bot_lock = asyncio.Lock()

# Live game rooms are memory-only. No match history is written to the database.
GAMES: Dict[str, Dict[str, Any]] = {}
ROOMS: Dict[str, Dict[str, Any]] = {}

# Typing race rooms are also memory-only.
TYPE_ROOMS: Dict[str, Dict[str, Any]] = {}
TYPE_SENTENCES = [
    "در دل کوهستان های بلند هرات مردی با امید و اراده به سوی آینده قدم برمی داشت",
    "گاهی یک تصمیم کوچک می تواند مسیر زندگی انسان را برای همیشه تغییر دهد",
    "دوستان واقعی در روزهای سخت شناخته می شوند نه در روزهای خوش و آسان",
    "آموختن دانش راهی روشن برای ساختن آینده بهتر و رسیدن به آرزوها است",
    "آرامش واقعی زمانی به دست می آید که انسان با خودش و دیگران صادق باشد",
    "هر صبح فرصتی تازه است تا اشتباهات گذشته را جبران کنیم و بهتر شویم",
    "در شب های پرستاره صدای باد از میان درختان خاطرات دور را زنده می کرد",
    "کسی که برای رسیدن به هدف تلاش می کند از شکست های کوچک نمی ترسد",
    "زندگی مانند یک سفر طولانی است که هر قدم آن تجربه تازه ای به ما می آموزد",
    "در میان دشواری ها امید مانند چراغی روشن راه انسان را نشان می دهد",
    "برای رسیدن به موفقیت باید صبور بود و هر روز قدمی به جلو برداشت",
    "ارزش انسان به مهربانی و رفتار او است نه به دارایی و جایگاه اجتماعی",
    "گاهی سکوت بهترین پاسخ برای کسانی است که حقیقت را نمی خواهند بشنوند",
    "یک قلب مهربان می تواند حتی در تاریک ترین روزها امید را زنده نگه دارد",
    "هرگز اجازه نده ترس از شکست تو را از آغاز یک راه تازه باز دارد",
    "دانایی زمانی ارزشمند است که در رفتار و کردار انسان دیده شود",
    "در هوای سرد زمستان صدای باران آرام آرام بر پنجره خانه می کوبید",
    "انسان با تلاش پیوسته می تواند از دشوارترین مسیرها نیز عبور کند",
    "بهترین خاطره ها از لحظه هایی ساخته می شوند که در کنار دوستان هستیم",
    "برای ساختن فردایی روشن باید از امروز با اراده و امید شروع کنیم",
]


@asynccontextmanager
async def lifespan(app: FastAPI):
    global bot
    db.init_db()
    if settings.bot_token:
        bot = Bot(settings.bot_token)
        await configure_webhook(bot)
    yield
    if bot:
        await bot.session.close()


app = FastAPI(title="CACTUC", lifespan=lifespan)
app.mount("/static", StaticFiles(directory=HERE / "static"), name="static")


@app.get("/health")
async def health():
    return {
        "ok": True,
        "service": "cactuc",
        "bot_webhook": bool(settings.bot_token),
    }


@app.get("/", response_class=HTMLResponse)
async def home():
    return (HERE / "static" / "index.html").read_text(encoding="utf-8")


def telegram_user(request: Request):
    user = validate_init_data(
        request.headers.get("X-Telegram-Init-Data", "")
    )
    if not user:
        raise HTTPException(
            401,
            "لطفاً مینی‌اپ را از داخل تلگرام باز کن.",
        )
    return user


def telegram_display_name(user, profile=None):
    """Use the Telegram account name; no manual profile registration is required."""
    if profile and profile.get("display_name"):
        return profile["display_name"]
    parts = [str(user.get("first_name") or "").strip(),
             str(user.get("last_name") or "").strip()]
    name = " ".join(part for part in parts if part).strip()
    if not name:
        name = str(user.get("username") or "بازیکن").strip()
    return name[:32] or "بازیکن"


def current_user(request: Request, require_profile=True):
    user = telegram_user(request)
    profile = db.get_profile(user["id"])
    # Create a default profile from the Telegram account name on first use.
    # This preserves the existing profile/preferences system without a gate.
    if require_profile and not profile:
        db.create_profile(user["id"], telegram_display_name(user))
        profile = db.get_profile(user["id"])
    return user, profile


# =========================
# Persian Typing Race helpers
# =========================

def type_clean(value: str) -> str:
    value = str(value or "")
    value = value.replace("ي", "ی").replace("ك", "ک")
    value = value.replace("\u0640", "")
    value = re.sub(r"\s+", " ", value)
    return value.strip()


def type_cleanup():
    now = time.time()
    expired_codes = []

    for code, room in TYPE_ROOMS.items():
        if room["phase"] == "waiting" and now >= room["expires_at"]:
            expired_codes.append(code)
        elif room["phase"] in ("finished", "tournament_finished") and now >= room["expires_at"]:
            expired_codes.append(code)

    for code in expired_codes:
        TYPE_ROOMS.pop(code, None)


def type_finish(room: Dict[str, Any]):
    if room["phase"] in ("finished", "tournament_finished"):
        return

    ordered = sorted(
        room["players"].values(),
        key=lambda player: (
            player.get("round_score", 0),
            player.get("wpm", 0),
            player.get("accuracy", 0),
        ),
        reverse=True,
    )
    round_rows = []
    for place, player in enumerate(ordered, start=1):
        player["place"] = place
        player["total_score"] = player.get("total_score", 0) + player.get("round_score", 0)
        player["total_words"] = player.get("total_words", 0) + player.get("round_words", 0)
        player["total_chars"] = player.get("total_chars", 0) + player.get("round_chars", 0)
        player["wpm_sum"] = player.get("wpm_sum", 0) + player.get("wpm", 0)
        player["rounds_played"] = player.get("rounds_played", 0) + 1
        round_rows.append({
            "name": player["name"],
            "photo_url": player.get("photo_url", ""),
            "round_score": player.get("round_score", 0),
            "round_words": player.get("round_words", 0),
            "round_chars": player.get("round_chars", 0),
            "wpm": player.get("wpm", 0),
            "accuracy": player.get("accuracy", 100),
            "place": place,
        })

    room.setdefault("round_history", []).append({
        "round_number": room.get("round_number", 1),
        "results": round_rows,
    })
    room["phase"] = "finished"
    room["finished_at"] = time.time()
    room["expires_at"] = time.time() + 180

def type_get_member(code: str, user_id: int):
    type_cleanup()
    room = TYPE_ROOMS.get(code.upper())

    if not room:
        raise HTTPException(
            404,
            "اتاق تایپ پیدا نشد یا زمان آن تمام شده است",
        )

    if str(user_id) not in room["players"]:
        raise HTTPException(403, "شما عضو این اتاق نیستید")

    if room["phase"] == "playing" and time.time() >= room["deadline"]:
        type_finish(room)

    return room


def type_state(room: Dict[str, Any], user_id: int):
    now = time.time()
    if room["phase"] == "playing" and now >= room["deadline"]:
        type_finish(room)

    players = []
    for uid, player in room["players"].items():
        rounds_played = max(1, player.get("rounds_played", 0))
        players.append({
            "name": player["name"],
            "photo_url": player.get("photo_url", ""),
            "is_me": str(uid) == str(user_id),
            "progress": player.get("progress", 0),
            "wpm": player.get("wpm", 0),
            "accuracy": player.get("accuracy", 100),
            "finished": player.get("finished", False),
            "place": player.get("place"),
            "round_score": player.get("round_score", 0),
            "round_words": player.get("round_words", 0),
            "round_chars": player.get("round_chars", 0),
            "total_score": player.get("total_score", 0),
            "total_words": player.get("total_words", 0),
            "total_chars": player.get("total_chars", 0),
            "total_wpm": int(player.get("wpm_sum", 0) / rounds_played),
        })

    if room["phase"] in ("finished", "tournament_finished"):
        players.sort(key=lambda player: (
            -player["total_score"], -player["total_wpm"], -player["total_chars"]
        ))
    else:
        players.sort(key=lambda player: (-player["progress"], -player["wpm"]))

    remaining = 0
    if room["phase"] == "playing":
        remaining = max(0, int(room["deadline"] - now + 0.999))

    my_player = room["players"].get(str(user_id), {})
    final_results = sorted(players, key=lambda player: (
        -player["total_score"], -player["total_wpm"], -player["total_chars"]
    ))
    return {
        "code": room["code"],
        "phase": room["phase"],
        "host": room["host"],
        "sentence": room["sentence"],
        "started_at": room["started_at"],
        "deadline": room["deadline"],
        "expires_at": room["expires_at"],
        "my_name": my_player.get("name", ""),
        "players": players,
        "invite_url": room["invite_url"],
        "remaining": remaining,
        "round_number": room.get("round_number", 1),
        "rounds_total": 6,
        "round_history": room.get("round_history", []),
        "final_results": final_results if room["phase"] == "tournament_finished" else [],
    }


def type_response(room: Dict[str, Any], user_id: int):
    return {"state": type_state(room, user_id)}

@app.post("/api/type/rooms")
async def type_create_room(request: Request):
    user, profile = current_user(request, require_profile=False)
    type_cleanup()

    code = secrets.token_hex(3).upper()
    while code in TYPE_ROOMS:
        code = secrets.token_hex(3).upper()

    user_id = str(user["id"])
    invite_url = ""
    if settings.bot_username:
        invite_url = (
            f"https://t.me/{settings.bot_username}?start=type_{code}"
        )

    room = {
        "code": code,
        "host": user_id,
        "phase": "waiting",
        "round_number": 1,
        "round_history": [],
        "sentence": "",
        "started_at": None,
        "deadline": None,
        "expires_at": time.time() + 300,
        "invite_url": invite_url,
        "players": {
            user_id: {
                "name": (profile or {}).get("display_name") or user.get("first_name") or "بازیکن مهمان",
                "photo_url": user.get("photo_url", ""),
                "progress": 0,
                "wpm": 0,
                "accuracy": 100,
                "finished": False,
                "place": None,
                "typed": "",
                "round_score": 0, "round_words": 0, "round_chars": 0,
                "total_score": 0, "total_words": 0, "total_chars": 0,
                "wpm_sum": 0, "rounds_played": 0,
            }
        },
    }

    TYPE_ROOMS[code] = room
    return type_response(room, user["id"])


@app.post("/api/type/rooms/{code}/join")
async def type_join_room(code: str, request: Request):
    user, profile = current_user(request, require_profile=False)
    type_cleanup()

    room = TYPE_ROOMS.get(code.upper())
    if not room:
        raise HTTPException(
            404,
            "اتاق پیدا نشد یا زمان آن تمام شده است",
        )

    user_id = str(user["id"])

    if user_id in room["players"]:
        return type_response(room, user["id"])

    if room["phase"] != "waiting":
        raise HTTPException(
            409,
            "مسابقه شروع شده است و ورود بازیکن جدید ممکن نیست",
        )

    if len(room["players"]) >= 10:
        raise HTTPException(409, "ظرفیت اتاق تکمیل شده است")

    room["players"][user_id] = {
        "name": (profile or {}).get("display_name") or user.get("first_name") or "بازیکن مهمان",
        "photo_url": user.get("photo_url", ""),
        "progress": 0,
        "wpm": 0,
        "accuracy": 100,
        "finished": False,
        "place": None,
        "typed": "",
        "round_score": 0, "round_words": 0, "round_chars": 0,
        "total_score": 0, "total_words": 0, "total_chars": 0,
        "wpm_sum": 0, "rounds_played": 0,
    }

    return type_response(room, user["id"])


@app.get("/api/type/rooms/{code}")
async def type_room_state(code: str, request: Request):
    user, _ = current_user(request, require_profile=False)
    room = type_get_member(code, user["id"])
    return type_response(room, user["id"])


@app.post("/api/type/rooms/{code}/start")
async def type_start_room(code: str, request: Request):
    user, _ = current_user(request, require_profile=False)
    room = type_get_member(code, user["id"])

    if room["host"] != str(user["id"]):
        raise HTTPException(
            403,
            "فقط میزبان می تواند مسابقه را شروع کند",
        )

    if room["phase"] != "waiting":
        raise HTTPException(409, "این مسابقه قبلاً شروع شده است")

    if len(room["players"]) < 2:
        raise HTTPException(
            409,
            "برای شروع مسابقه حداقل دو بازیکن لازم است",
        )

    # Avoid repeating a sentence until the list has been used.
    used = room.get("used_sentences", [])
    available = [sentence for sentence in TYPE_SENTENCES if sentence not in used]
    if not available:
        used = []
        available = TYPE_SENTENCES[:]

    sentence = random.choice(available)
    used.append(sentence)
    room["used_sentences"] = used

    room["sentence"] = sentence
    room["phase"] = "playing"
    room["round_number"] = 1
    room["started_at"] = time.time() + 6  # synchronized 6-second ready countdown
    room["deadline"] = room["started_at"] + 20
    room["expires_at"] = room["deadline"] + 30

    return type_response(room, user["id"])


@app.post("/api/type/rooms/{code}/progress")
async def type_progress(code: str, request: Request):
    user, _ = current_user(request, require_profile=False)
    room = type_get_member(code, user["id"])

    if room["phase"] != "playing":
        return type_response(room, user["id"])

    if time.time() >= room["deadline"]:
        type_finish(room)
        return type_response(room, user["id"])

    user_id = str(user["id"])
    player = room["players"][user_id]
    if player.get("finished"):
        return type_response(room, user["id"])

    data = await request.json()
    typed = type_clean(data.get("typed", ""))
    target = type_clean(room["sentence"])
    typed = typed[:len(target)]
    correct = sum(1 for index, char in enumerate(typed) if index < len(target) and char == target[index])
    words = len([word for word in typed.split(" ") if word])
    elapsed = max(1, time.time() - room["started_at"])
    wpm = int((words / elapsed) * 60)
    accuracy = int((correct / max(1, len(typed))) * 100)
    progress = int((correct / max(1, len(target))) * 100)

    player["typed"] = typed
    player["progress"] = min(100, progress)
    player["wpm"] = max(0, wpm)
    player["accuracy"] = min(100, accuracy)
    player["round_words"] = words
    player["round_chars"] = correct
    player["round_score"] = correct

    # Completing the sentence does not end the round. The shared 20-second
    # deadline is authoritative for every player in the room.
    player["finished"] = False

    return type_response(room, user["id"])



@app.post("/api/type/rooms/{code}/next")
async def type_next_round(code: str, request: Request):
    user, _ = current_user(request, require_profile=False)
    room = type_get_member(code, user["id"])
    if room["host"] != str(user["id"]):
        raise HTTPException(403, "فقط میزبان می‌تواند مرحله بعد را شروع کند")
    if room["phase"] != "finished":
        raise HTTPException(409, "مرحله فعلی هنوز تمام نشده است")

    if room.get("round_number", 1) >= 6:
        room["phase"] = "tournament_finished"
        room["finished_at"] = time.time()
        room["expires_at"] = time.time() + 600
        return type_response(room, user["id"])

    used = room.get("used_sentences", [])
    available = [sentence for sentence in TYPE_SENTENCES if sentence not in used]
    if not available:
        used = []
        available = TYPE_SENTENCES[:]
    sentence = random.choice(available)
    used.append(sentence)
    room["used_sentences"] = used

    now = time.time() + 6
    room["round_number"] = room.get("round_number", 1) + 1
    room["sentence"] = sentence
    room["phase"] = "playing"
    room["started_at"] = now
    room["deadline"] = now + 20
    room["expires_at"] = room["deadline"] + 180
    for player in room["players"].values():
        player.update({
            "progress": 0, "wpm": 0, "accuracy": 100,
            "finished": False, "place": None, "typed": "",
            "round_score": 0, "round_words": 0, "round_chars": 0,
        })
    return type_response(room, user["id"])


# =========================
# Existing Cactuc application
# =========================

@app.post("/telegram/webhook")
async def telegram_webhook(
    request: Request,
    x_telegram_bot_api_secret_token: str = Header(default=""),
):
    if not bot:
        raise HTTPException(503, "Bot is not configured")

    if settings.webhook_secret and not secrets.compare_digest(
        x_telegram_bot_api_secret_token,
        settings.webhook_secret,
    ):
        raise HTTPException(403, "Invalid webhook secret")

    update = Update.model_validate(
        await request.json(),
        context={"bot": bot},
    )
    async with bot_lock:
        await dp.feed_update(bot, update)
    return {"ok": True}


@app.get("/api/me")
async def me(request: Request):
    user, profile = current_user(request, require_profile=True)
    return {
        "profile": profile,
        "display_name": telegram_display_name(user, profile),
        "preferences": db.get_preferences(user["id"]),
        "photo_url": user.get("photo_url", ""),
        "admin": int(user["id"]) == settings.admin_id,
        "admin_id": settings.admin_id,
        "bot_username": settings.bot_username,
    }


@app.post("/api/profile")
async def create_profile(request: Request):
    user, existing = current_user(request, require_profile=False)
    data = await request.json()
    name = str(data.get("display_name", "")).strip()

    if not name or len(name) > 32:
        raise HTTPException(
            400,
            "نام باید بین ۱ تا ۳۲ حرف باشد.",
        )

    if not existing:
        db.create_profile(user["id"], name)

    return {"profile": db.get_profile(user["id"])}


@app.post("/api/preferences")
async def preferences(request: Request):
    user, _ = current_user(request)
    data = await request.json()

    try:
        db.save_preferences(
            user["id"],
            data.get("board_theme", "wood"),
            data.get("piece_theme", "green_blue"),
            data.get("music_enabled", True),
        )
    except ValueError as error:
        raise HTTPException(400, str(error))

    return {
        "ok": True,
        "preferences": db.get_preferences(user["id"]),
    }


def public_state(state):
    return {
        "board": state["board"],
        "placed": state["placed"],
        "turn": state["turn"],
        "phase": state["phase"],
        "pending_capture": state["pending_capture"],
        "winner": state["winner"],
        "message": state["message"],
        "names": state["names"],
        "last_move": state["last_move"],
        "legal_moves": (
            rules.legal_moves(state, state["turn"])
            if not state["pending_capture"] else []
        ),
        "capture_options": (
            rules.removable_points(state["board"], 1 - state["turn"])
            if state["pending_capture"] else []
        ),
        "counts": [
            rules.count(state["board"], 0),
            rules.count(state["board"], 1),
        ],
    }


def do_ai_turn(state):
    guard = 0
    while (
        state["turn"] == 1
        and state["phase"] != "finished"
        and guard < 4
    ):
        guard += 1
        action = rules.choose_ai_action(state)
        if not action:
            break
        state = rules.apply_action(state, action)
    return state


@app.post("/api/game/bot/new")
async def bot_new(request: Request):
    user, profile = current_user(request)
    game_id = secrets.token_urlsafe(9)
    state = rules.new_game([
        profile["display_name"],
        "ربات کاکتوس",
    ])
    GAMES[game_id] = {
        "owner": user["id"],
        "state": state,
    }
    return {
        "game_id": game_id,
        "state": public_state(state),
        "preferences": db.get_preferences(user["id"]),
    }


@app.get("/api/game/bot/{game_id}")
async def bot_state(game_id: str, request: Request):
    user, _ = current_user(request)
    entry = GAMES.get(game_id)

    if not entry or entry["owner"] != user["id"]:
        raise HTTPException(404, "بازی پیدا نشد.")

    return {
        "state": public_state(entry["state"]),
        "preferences": db.get_preferences(user["id"]),
    }


@app.post("/api/game/bot/{game_id}/move")
async def bot_move(game_id: str, request: Request):
    user, _ = current_user(request)
    entry = GAMES.get(game_id)

    if not entry or entry["owner"] != user["id"]:
        raise HTTPException(404, "بازی پیدا نشد.")

    action = await request.json()
    state = entry["state"]

    if state["turn"] != 0 or state["phase"] == "finished":
        raise HTTPException(409, "اکنون نوبت تو نیست.")

    try:
        state = rules.apply_action(state, action)
        if state["turn"] == 1 and state["phase"] != "finished":
            state = do_ai_turn(state)
        entry["state"] = state
        return {"state": public_state(state)}
    except (ValueError, KeyError, TypeError) as error:
        raise HTTPException(400, str(error))


@app.post("/api/game/bot/{game_id}/restart")
async def bot_restart(game_id: str, request: Request):
    user, profile = current_user(request)
    entry = GAMES.get(game_id)

    if not entry or entry["owner"] != user["id"]:
        raise HTTPException(404, "بازی پیدا نشد.")

    entry["state"] = rules.new_game([
        profile["display_name"],
        "ربات کاکتوس",
    ])
    return {"state": public_state(entry["state"])}


@app.post("/api/rooms")
async def create_room(request: Request):
    user, profile = current_user(request)
    code = secrets.token_urlsafe(6).replace("-", "").replace("_", "")[:8].upper()
    prefs = db.get_preferences(user["id"])
    state = rules.new_game([
        profile["display_name"],
        "بازیکن دوم",
    ])

    ROOMS[code] = {
        "host": user["id"],
        "players": [user["id"], None],
        "names": [profile["display_name"], "بازیکن دوم"],
        "avatars": [user.get("photo_url", ""), ""],
        "settings": {
            "board_theme": prefs["board_theme"],
            "piece_theme": prefs["piece_theme"],
        },
        "state": state,
    }

    invite = (
        f"https://t.me/{settings.bot_username}?start=join_{code}"
        if settings.bot_username
        else f"{settings.public_base_url.rstrip('/')}/?room={code}"
    )

    return {
        "code": code,
        "invite_url": invite,
        "share_url": (
            "https://t.me/share/url?url="
            + quote(invite, safe="")
            + "&text="
            + quote(
                "دوستت تو را به بازی نه‌رگک کاکتوس دعوت کرده است 🌵",
                safe="",
            )
        ),
        "state": public_state(state),
        "settings": ROOMS[code]["settings"],
    }


@app.post("/api/rooms/{code}/join")
async def join_room(code: str, request: Request):
    user, profile = current_user(request)
    room = ROOMS.get(code.upper())

    if not room:
        raise HTTPException(
            404,
            "اتاق پیدا نشد یا سرور دوباره راه‌اندازی شده است.",
        )

    if user["id"] == room["players"][0]:
        return {
            "state": public_state(room["state"]),
            "role": 0,
            "players": room["names"],
            "avatars": room["avatars"],
            "settings": room["settings"],
            "ready": room["players"][1] is not None,
        }

    if room["players"][1] not in (None, user["id"]):
        raise HTTPException(409, "این اتاق دو بازیکن دارد.")

    room["players"][1] = user["id"]
    room["names"][1] = profile["display_name"]
    room["avatars"][1] = user.get("photo_url", "")
    room["state"]["names"] = room["names"]

    return {
        "state": public_state(room["state"]),
        "role": 1,
        "players": room["names"],
        "avatars": room["avatars"],
        "settings": room["settings"],
        "ready": True,
    }


def get_room_player(code, user_id):
    room = ROOMS.get(code.upper())

    if not room:
        raise HTTPException(404, "اتاق پیدا نشد.")

    if user_id not in room["players"]:
        raise HTTPException(403, "تو عضو این اتاق نیستی.")

    return room, room["players"].index(user_id)


@app.get("/api/rooms/{code}")
async def room_state(code: str, request: Request):
    user, _ = current_user(request)
    room, role = get_room_player(code, user["id"])

    return {
        "state": public_state(room["state"]),
        "role": role,
        "players": room["names"],
        "avatars": room["avatars"],
        "settings": room["settings"],
        "ready": room["players"][1] is not None,
        "host": room["host"] == user["id"],
    }


@app.post("/api/rooms/{code}/settings")
async def room_settings(code: str, request: Request):
    user, _ = current_user(request)
    room, role = get_room_player(code, user["id"])

    if room["host"] != user["id"]:
        raise HTTPException(
            403,
            "فقط میزبان می‌تواند ظاهر مشترک بازی را تغییر دهد.",
        )

    data = await request.json()
    board = data.get("board_theme", "wood")
    pieces = data.get("piece_theme", "green_blue")

    if board not in {"wood", "onyx", "emerald"} or pieces not in {
        "green_blue",
        "gold_silver",
        "red_white",
    }:
        raise HTTPException(400, "تم انتخابی معتبر نیست.")

    room["settings"] = {
        "board_theme": board,
        "piece_theme": pieces,
    }
    return {"settings": room["settings"]}


@app.post("/api/rooms/{code}/restart")
async def room_restart(code: str, request: Request):
    user, _ = current_user(request)
    room, role = get_room_player(code, user["id"])

    if room["players"][1] is None:
        raise HTTPException(409, "بازیکن دوم هنوز وارد نشده است.")

    room["state"] = rules.new_game(room["names"][:])
    return {"state": public_state(room["state"])}


@app.post("/api/rooms/{code}/move")
async def room_move(code: str, request: Request):
    user, _ = current_user(request)
    room, role = get_room_player(code, user["id"])

    if room["players"][1] is None:
        raise HTTPException(
            409,
            "هنوز بازیکن دوم وارد اتاق نشده است.",
        )

    state = room["state"]
    if state["turn"] != role or state["phase"] == "finished":
        raise HTTPException(409, "اکنون نوبت تو نیست.")

    action = await request.json()

    try:
        room["state"] = rules.apply_action(state, action)
        return {"state": public_state(room["state"])}
    except (ValueError, KeyError, TypeError) as error:
        raise HTTPException(400, str(error))
