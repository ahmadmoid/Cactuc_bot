import asyncio
import secrets
import time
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
# Live rooms are intentionally memory-only. Profiles/preferences persist; match history never does.
GAMES: Dict[str, Dict[str, Any]] = {}
ROOMS: Dict[str, Dict[str, Any]] = {}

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
    return {"ok": True, "service": "cactuc", "bot_webhook": bool(settings.bot_token)}

@app.get("/", response_class=HTMLResponse)
async def home():
    return (HERE / "static" / "index.html").read_text(encoding="utf-8")

def telegram_user(request: Request):
    user = validate_init_data(request.headers.get("X-Telegram-Init-Data", ""))
    if not user:
        raise HTTPException(401, "لطفاً مینی‌اپ را از داخل تلگرام باز کن.")
    return user

def current_user(request: Request, require_profile=True):
    user = telegram_user(request)
    profile = db.get_profile(user["id"])
    if require_profile and not profile:
        raise HTTPException(403, "ابتدا پروفایل خود را بساز.")
    return user, profile



# Rock-Paper-Scissors rooms are isolated from the Nah Ragak game state.
RPS_ROOMS: Dict[str, Dict[str, Any]] = {}
RPS_CHOICES = {"rock", "paper", "scissors"}
RPS_PENALTIES = [
    "برای برنده یک لقب خنده‌دار انتخاب کن! 😂",
    "با سه ایموجی حالت الانت را نشان بده.",
    "یک جوک کوتاه تعریف کن.",
    "یک شعر دوخطی درباره شکستت بساز.",
    "برای قهرمان این دور یک شعار تشویقی بنویس.",
    "تا دور بعد خودت را «استاد قیچی» صدا کن! ✂️",
    "یک جمله خیلی رسمی برای عذرخواهی از سنگ بنویس.",
]

def rps_outcome(a, b):
    if a == b:
        return 0
    if (a, b) in {("rock", "scissors"), ("scissors", "paper"), ("paper", "rock")}:
        return 1
    return -1

def rps_resolve(room):
    if room["phase"] != "choosing":
        return
    players = room["players"]
    now = time.time()
    if any(p["choice"] is None for p in players) and now < room["deadline"]:
        return
    scores = []
    for i, p in enumerate(players):
        if p["choice"] is None:
            scores.append(-999)
        else:
            scores.append(sum(rps_outcome(p["choice"], q["choice"]) for j, q in enumerate(players)
                              if i != j and q["choice"] is not None))
    valid_scores = [v for v in scores if v != -999]
    high = max(valid_scores) if valid_scores else 0
    low = min(valid_scores) if valid_scores else 0
    for i, p in enumerate(players):
        p["round_result"] = ("بدون انتخاب" if p["choice"] is None else
                             "برنده" if scores[i] == high and high > 0 else
                             "بازنده" if scores[i] == low and (low < high or p["choice"] is None) else
                             "مساوی")
        if p["round_result"] == "برنده":
            p["score"] += 3
        if p["round_result"] in {"بازنده", "بدون انتخاب"}:
            p["penalty"] = secrets.choice(RPS_PENALTIES)
        else:
            p["penalty"] = None
    room["phase"] = "result"
    room["resolved_at"] = now

def rps_public(room, user_id):
    rps_resolve(room)
    is_result = room["phase"] == "result"
    me = next((p for p in room["players"] if p["id"] == user_id), None)
    return {
        "code": room["code"], "phase": room["phase"], "round": room["round"],
        "deadline": room.get("deadline"), "host": room["host"] == user_id,
        "my_name": me["name"] if me else "",
        "my_penalty_done": bool(me.get("penalty_done")) if me else False,
        "invite_url": (f"https://t.me/{settings.bot_username}?start=rps_{room['code']}" if settings.bot_username else ""),
        "players": [{
            "name": p["name"], "avatar": p.get("avatar", ""),
            "score": p["score"], "submitted": p["choice"] is not None,
            "choice": p["choice"] if is_result else None,
            "result": p.get("round_result") if is_result else None,
            "penalty": p.get("penalty") if is_result and p["id"] == user_id else None,
            "penalty_done": p.get("penalty_done", False)
        } for p in room["players"]],
        "my_choice": me["choice"] if me else None,
        "my_penalty": me.get("penalty") if is_result and me else None,
        "min_players": 2, "max_players": 10
    }

def rps_member(code, user_id):
    room = RPS_ROOMS.get(code.upper())
    if not room:
        raise HTTPException(404, "اتاق سنگ‌کاغذ‌قیچی پیدا نشد؛ شاید سرور دوباره راه‌اندازی شده باشد.")
    if not any(p["id"] == user_id for p in room["players"]):
        raise HTTPException(403, "عضو این اتاق نیستی؛ از لینک دعوت وارد شو.")
    return room



@app.post("/api/rps/rooms")
async def rps_create_room(request: Request):
    user, profile = current_user(request)
    code = secrets.token_hex(3).upper()
    while code in RPS_ROOMS:
        code = secrets.token_hex(3).upper()
    room = {
        "code": code, "host": user["id"], "phase": "waiting", "round": 0,
        "deadline": None, "players": [{
            "id": user["id"], "name": profile["display_name"],
            "avatar": user.get("photo_url", ""), "score": 0, "choice": None,
            "round_result": None, "penalty": None, "penalty_done": False
        }]
    }
    RPS_ROOMS[code] = room
    invite = f"https://t.me/{settings.bot_username}?start=rps_{code}" if settings.bot_username else ""
    return {"state": rps_public(room, user["id"]), "invite_url": invite}

@app.post("/api/rps/rooms/{code}/join")
async def rps_join_room(code: str, request: Request):
    user, profile = current_user(request)
    room = RPS_ROOMS.get(code.upper())
    if not room:
        raise HTTPException(404, "اتاق پیدا نشد یا سرور دوباره راه‌اندازی شده است.")
    existing = next((p for p in room["players"] if p["id"] == user["id"]), None)
    if not existing:
        if room["phase"] != "waiting":
            raise HTTPException(409, "این مسابقه شروع شده؛ از میزبان بخواه اتاق تازه بسازد.")
        if len(room["players"]) >= 10:
            raise HTTPException(409, "ظرفیت اتاق ۱۰ نفر است و تکمیل شده.")
        room["players"].append({
            "id": user["id"], "name": profile["display_name"],
            "avatar": user.get("photo_url", ""), "score": 0, "choice": None,
            "round_result": None, "penalty": None, "penalty_done": False
        })
    return {"state": rps_public(room, user["id"])}

@app.get("/api/rps/rooms/{code}")
async def rps_room_state(code: str, request: Request):
    user, _ = current_user(request)
    room = rps_member(code, user["id"])
    return {"state": rps_public(room, user["id"])}

@app.post("/api/rps/rooms/{code}/start")
async def rps_start_round(code: str, request: Request):
    user, _ = current_user(request)
    room = rps_member(code, user["id"])
    if room["host"] != user["id"]:
        raise HTTPException(403, "فقط میزبان می‌تواند دور بازی را شروع کند.")
    if len(room["players"]) < 2:
        raise HTTPException(409, "برای شروع حداقل دو بازیکن لازم است.")
    if room["phase"] == "choosing":
        raise HTTPException(409, "این دور در حال اجراست.")
    room["round"] += 1
    room["phase"] = "choosing"
    room["deadline"] = time.time() + 15
    for p in room["players"]:
        p["choice"] = None
        p["round_result"] = None
        p["penalty"] = None
        p["penalty_done"] = False
    return {"state": rps_public(room, user["id"])}

@app.post("/api/rps/rooms/{code}/choose")
async def rps_choose(code: str, request: Request):
    user, _ = current_user(request)
    room = rps_member(code, user["id"])
    data = await request.json()
    choice = data.get("choice")
    if choice not in RPS_CHOICES:
        raise HTTPException(400, "انتخاب معتبر نیست.")
    if room["phase"] != "choosing":
        raise HTTPException(409, "اکنون زمان انتخاب نیست.")
    if time.time() >= room["deadline"]:
        rps_resolve(room)
        raise HTTPException(409, "زمان انتخاب تمام شده است.")
    player = next(p for p in room["players"] if p["id"] == user["id"])
    if player["choice"] is not None:
        raise HTTPException(409, "انتخابت قبلاً قفل شده است.")
    player["choice"] = choice
    rps_resolve(room)
    return {"state": rps_public(room, user["id"])}

@app.post("/api/rps/rooms/{code}/next")
async def rps_next_round(code: str, request: Request):
    user, _ = current_user(request)
    room = rps_member(code, user["id"])
    if room["host"] != user["id"]:
        raise HTTPException(403, "فقط میزبان می‌تواند دور بعد را شروع کند.")
    rps_resolve(room)
    if room["phase"] != "result":
        raise HTTPException(409, "هنوز نتیجه دور قبلی آماده نیست.")
    room["phase"] = "waiting"
    return {"state": rps_public(room, user["id"])}

@app.post("/api/rps/rooms/{code}/penalty")
async def rps_penalty(code: str, request: Request):
    user, _ = current_user(request)
    room = rps_member(code, user["id"])
    if room["phase"] != "result":
        raise HTTPException(409, "هنوز جریمه‌ای برای انجام وجود ندارد.")
    player = next(p for p in room["players"] if p["id"] == user["id"])
    data = await request.json()
    action = data.get("action")
    if action not in {"done", "skip"}:
        raise HTTPException(400, "عملیات معتبر نیست.")
    player["penalty_done"] = True
    player["penalty_skipped"] = action == "skip"
    return {"state": rps_public(room, user["id"])}

@app.post("/telegram/webhook")
async def telegram_webhook(request: Request, x_telegram_bot_api_secret_token: str = Header(default="")):
    if not bot:
        raise HTTPException(503, "Bot is not configured")
    if settings.webhook_secret and not secrets.compare_digest(x_telegram_bot_api_secret_token, settings.webhook_secret):
        raise HTTPException(403, "Invalid webhook secret")
    update = Update.model_validate(await request.json(), context={"bot": bot})
    async with bot_lock:
        await dp.feed_update(bot, update)
    return {"ok": True}

@app.get("/api/me")
async def me(request: Request):
    user, profile = current_user(request, require_profile=False)
    return {"profile": profile, "preferences": db.get_preferences(user["id"]),
            "photo_url": user.get("photo_url", ""), "admin": int(user["id"]) == settings.admin_id,
            "admin_id": settings.admin_id, "bot_username": settings.bot_username}

@app.post("/api/profile")
async def create_profile(request: Request):
    user, existing = current_user(request, require_profile=False)
    data = await request.json()
    name = str(data.get("display_name", "")).strip()
    if not name or len(name) > 32:
        raise HTTPException(400, "نام باید بین ۱ تا ۳۲ حرف باشد.")
    if not existing:
        db.create_profile(user["id"], name)
    return {"profile": db.get_profile(user["id"])}

@app.post("/api/preferences")
async def preferences(request: Request):
    user, _ = current_user(request)
    data = await request.json()
    try:
        db.save_preferences(user["id"], data.get("board_theme", "wood"), data.get("piece_theme", "green_blue"), data.get("music_enabled", True))
    except ValueError as e:
        raise HTTPException(400, str(e))
    return {"ok": True, "preferences": db.get_preferences(user["id"])}

def public_state(state):
    return {
        "board": state["board"], "placed": state["placed"], "turn": state["turn"],
        "phase": state["phase"], "pending_capture": state["pending_capture"],
        "winner": state["winner"], "message": state["message"], "names": state["names"],
        "last_move": state["last_move"],
        "legal_moves": rules.legal_moves(state, state["turn"]) if not state["pending_capture"] else [],
        "capture_options": rules.removable_points(state["board"], 1-state["turn"]) if state["pending_capture"] else [],
        "counts": [rules.count(state["board"], 0), rules.count(state["board"], 1)]
    }

def do_ai_turn(state):
    guard = 0
    while state["turn"] == 1 and state["phase"] != "finished" and guard < 4:
        guard += 1
        action = rules.choose_ai_action(state)
        if not action:
            break
        state = rules.apply_action(state, action)
    return state

@app.post("/api/game/bot/new")
async def bot_new(request: Request):
    user, profile = current_user(request)
    gid = secrets.token_urlsafe(9)
    state = rules.new_game([profile["display_name"], "ربات کاکتوس"])
    GAMES[gid] = {"owner": user["id"], "state": state}
    return {"game_id": gid, "state": public_state(state), "preferences": db.get_preferences(user["id"])}

@app.get("/api/game/bot/{game_id}")
async def bot_state(game_id: str, request: Request):
    user, _ = current_user(request)
    entry = GAMES.get(game_id)
    if not entry or entry["owner"] != user["id"]:
        raise HTTPException(404, "بازی پیدا نشد.")
    return {"state": public_state(entry["state"]), "preferences": db.get_preferences(user["id"])}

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
            # Respond immediately; no artificial waiting delay.
            state = do_ai_turn(state)
        entry["state"] = state
        return {"state": public_state(state)}
    except (ValueError, KeyError, TypeError) as e:
        raise HTTPException(400, str(e))

@app.post("/api/game/bot/{game_id}/restart")
async def bot_restart(game_id: str, request: Request):
    user, profile = current_user(request)
    entry = GAMES.get(game_id)
    if not entry or entry["owner"] != user["id"]:
        raise HTTPException(404, "بازی پیدا نشد.")
    entry["state"] = rules.new_game([profile["display_name"], "ربات کاکتوس"])
    return {"state": public_state(entry["state"])}

@app.post("/api/rooms")
async def create_room(request: Request):
    user, profile = current_user(request)
    code = secrets.token_urlsafe(6).replace("-", "").replace("_", "")[:8].upper()
    prefs = db.get_preferences(user["id"])
    state = rules.new_game([profile["display_name"], "بازیکن دوم"])
    ROOMS[code] = {"host": user["id"], "players": [user["id"], None],
        "names": [profile["display_name"], "بازیکن دوم"],
        "avatars": [user.get("photo_url", ""), ""], "settings": {"board_theme": prefs["board_theme"], "piece_theme": prefs["piece_theme"]},
        "state": state, "last_seen": {str(user["id"]): time.time()}, "countdown_started_at": None}
    invite = f"https://t.me/{settings.bot_username}?start=join_{code}" if settings.bot_username else f"{settings.public_base_url}/?room={code}"
    return {"code": code, "invite_url": invite, "share_url": "https://t.me/share/url?url=" + quote(invite, safe="") + "&text=" + quote("دوستت تو را به بازی نه‌رگک کاکتوس دعوت کرده است 🌵", safe=""), "state": public_state(state), "settings": ROOMS[code]["settings"]}

@app.post("/api/rooms/{code}/join")
async def join_room(code: str, request: Request):
    user, profile = current_user(request)
    room = ROOMS.get(code.upper())
    if not room:
        raise HTTPException(404, "اتاق پیدا نشد یا سرور دوباره راه‌اندازی شده است.")
    if user["id"] == room["players"][0]:
        return {"state": public_state(room["state"]), "role": 0, "players": room["names"], "avatars": room["avatars"], "settings": room["settings"], "ready": room["players"][1] is not None}
    if room["players"][1] not in (None, user["id"]):
        raise HTTPException(409, "این اتاق دو بازیکن دارد.")
    room["players"][1] = user["id"]
    room.setdefault("last_seen", {})[str(user["id"])] = time.time()
    room["countdown_started_at"] = time.time()
    room["names"][1] = profile["display_name"]
    room["avatars"][1] = user.get("photo_url", "")
    room["state"]["names"] = room["names"]
    return {"state": public_state(room["state"]), "role": 1, "players": room["names"], "avatars": room["avatars"], "settings": room["settings"], "ready": True, "countdown_started_at": room.get("countdown_started_at")}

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
    now = time.time()
    room.setdefault("last_seen", {})[str(user["id"])] = now
    online = [bool(pid is not None and now - room.get("last_seen", {}).get(str(pid), 0) <= 8) for pid in room["players"]]
    return {"state": public_state(room["state"]), "role": role, "players": room["names"], "avatars": room["avatars"], "settings": room["settings"], "ready": room["players"][1] is not None, "host": room["host"] == user["id"], "online": online, "countdown_started_at": room.get("countdown_started_at")}

@app.post("/api/rooms/{code}/settings")
async def room_settings(code: str, request: Request):
    user, _ = current_user(request)
    room, role = get_room_player(code, user["id"])
    if room["host"] != user["id"]:
        raise HTTPException(403, "فقط میزبان می‌تواند ظاهر مشترک بازی را تغییر دهد.")
    data = await request.json()
    board = data.get("board_theme", "wood")
    pieces = data.get("piece_theme", "green_blue")
    if board not in {"wood", "onyx", "emerald"} or pieces not in {"green_blue", "gold_silver", "red_white"}:
        raise HTTPException(400, "تم انتخابی معتبر نیست.")
    room["settings"] = {"board_theme": board, "piece_theme": pieces}
    return {"settings": room["settings"]}

@app.post("/api/rooms/{code}/restart")
async def room_restart(code: str, request: Request):
    user, _ = current_user(request)
    room, role = get_room_player(code, user["id"])
    if room["players"][1] is None:
        raise HTTPException(409, "بازیکن دوم هنوز وارد نشده است.")
    room["state"] = rules.new_game(room["names"][:])
    room["countdown_started_at"] = time.time()
    return {"state": public_state(room["state"]), "countdown_started_at": room["countdown_started_at"]}

@app.post("/api/rooms/{code}/move")
async def room_move(code: str, request: Request):
    user, _ = current_user(request)
    room, role = get_room_player(code, user["id"])
    if room["players"][1] is None:
        raise HTTPException(409, "هنوز بازیکن دوم وارد اتاق نشده است.")
    state = room["state"]
    if state["turn"] != role or state["phase"] == "finished":
        raise HTTPException(409, "اکنون نوبت تو نیست.")
    action = await request.json()
    try:
        room["state"] = rules.apply_action(state, action)
        return {"state": public_state(room["state"])}
    except (ValueError, KeyError, TypeError) as e:
        raise HTTPException(400, str(e))
