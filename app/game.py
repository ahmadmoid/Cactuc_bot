"""Rules engine for the requested 9-vs-9 Herati Nah-Ragak / Nine Men's Morris variant."""
from copy import deepcopy

# 24 points: three nested squares, connected by the four midpoints.
RINGS = [
    [(0,0),(3,0),(6,0),(6,3),(6,6),(3,6),(0,6),(0,3)],
    [(1,1),(3,1),(5,1),(5,3),(5,5),(3,5),(1,5),(1,3)],
    [(2,2),(3,2),(4,2),(4,3),(4,4),(3,4),(2,4),(2,3)],
]
POINTS = [p for ring in RINGS for p in ring]
INDEX = {p:i for i,p in enumerate(POINTS)}
ADJ = {i:set() for i in range(24)}
for r in range(3):
    offset = r*8
    for j in range(8):
        ADJ[offset+j].add(offset+((j+1)%8))
        ADJ[offset+j].add(offset+((j-1)%8))
for j in (1,3,5,7):
    ADJ[j].add(8+j); ADJ[8+j].add(j)
    ADJ[8+j].add(16+j); ADJ[16+j].add(8+j)

MILLS = []
for r in range(3):
    o = r*8
    for j in (0,2,4,6):
        MILLS.append((o+j, o+((j+1)%8), o+((j+2)%8)))
for j in (1,3,5,7):
    MILLS.append((j, 8+j, 16+j))

def new_game(player_names=None):
    return {
        "board": [None]*24,
        "placed": [0,0],
        "turn": 0,
        "phase": "placing",
        "pending_capture": False,
        "winner": None,
        "message": "نوبت سبز: مهره اول را بگذار.",
        "names": player_names or ["سبز", "آبی"],
        "last_move": None,
    }

def count(board, player):
    return sum(1 for x in board if x == player)

def is_mill(board, point, player):
    return any(point in m and all(board[x] == player for x in m) for m in MILLS)

def mills_for(board, player):
    return [m for m in MILLS if all(board[x] == player for x in m)]

def removable_points(board, opponent):
    pieces = [i for i,x in enumerate(board) if x == opponent]
    outside = [i for i in pieces if not is_mill(board, i, opponent)]
    return outside if outside else pieces

def legal_moves(state, player=None):
    player = state["turn"] if player is None else player
    board = state["board"]
    if state["phase"] == "finished" or state["pending_capture"]:
        return []
    if state["phase"] == "placing":
        return [i for i,x in enumerate(board) if x is None] if state["placed"][player] < 9 else []
    moves = []
    for src,x in enumerate(board):
        if x == player:
            for dst in ADJ[src]:
                if board[dst] is None:
                    moves.append((src,dst))
    return moves

def _finish_if_needed(state):
    if state["phase"] != "moving":
        return
    for p in (0,1):
        if count(state["board"], p) < 3:
            state["phase"] = "finished"
            state["winner"] = 1-p
            state["message"] = f"{state['names'][1-p]} برنده شد!"
            return
    if not legal_moves(state, state["turn"]):
        state["phase"] = "finished"
        state["winner"] = 1-state["turn"]
        state["message"] = f"{state['names'][1-state['turn']]} برنده شد؛ حریف راه حرکت ندارد."

def _switch_turn(state):
    state["turn"] = 1-state["turn"]
    if state["phase"] == "placing":
        if state["placed"][0] == 9 and state["placed"][1] == 9:
            state["phase"] = "moving"
            state["message"] = "هر ۱۸ مهره روی تخته است؛ حالا نوبت حرکت کشویی است."
        else:
            state["message"] = f"نوبت {state['names'][state['turn']]} است؛ یک مهره بگذار."
    else:
        state["message"] = f"نوبت {state['names'][state['turn']]} است."

def place(state, point):
    if state["phase"] != "placing" or state["pending_capture"]:
        raise ValueError("اکنون زمان گذاشتن مهره نیست.")
    p = state["turn"]
    if not isinstance(point, int) or not 0 <= point < 24 or state["board"][point] is not None:
        raise ValueError("این خانه خالی نیست.")
    if state["placed"][p] >= 9:
        raise ValueError("هر بازیکن فقط ۹ مهره دارد.")
    state["board"][point] = p
    state["placed"][p] += 1
    state["last_move"] = {"type":"place","to":point,"player":p}
    if is_mill(state["board"], point, p):
        state["pending_capture"] = True
        state["message"] = f"قطار ساختی! یک مهره {state['names'][1-p]} را بسوزان."
    else:
        _switch_turn(state)
    return state

def move(state, src, dst):
    if state["phase"] != "moving" or state["pending_capture"]:
        raise ValueError("اکنون زمان حرکت نیست.")
    p = state["turn"]
    if not isinstance(src,int) or not isinstance(dst,int) or not (0 <= src < 24 and 0 <= dst < 24):
        raise ValueError("خانه نامعتبر است.")
    if state["board"][src] != p:
        raise ValueError("این مهره متعلق به تو نیست.")
    if state["board"][dst] is not None:
        raise ValueError("خانه مقصد پر است.")
    if dst not in ADJ[src]:
        raise ValueError("حرکت باید خانه‌به‌خانه و کشویی باشد؛ پرش مجاز نیست.")
    state["board"][src] = None
    state["board"][dst] = p
    state["last_move"] = {"type":"move","from":src,"to":dst,"player":p}
    if is_mill(state["board"], dst, p):
        state["pending_capture"] = True
        state["message"] = f"قطار ساختی! یک مهره {state['names'][1-p]} را بسوزان."
    else:
        _switch_turn(state)
        _finish_if_needed(state)
    return state

def capture(state, point):
    if not state["pending_capture"]:
        raise ValueError("اکنون نوبت سوزاندن مهره نیست.")
    p = state["turn"]
    enemy = 1-p
    allowed = removable_points(state["board"], enemy)
    if point not in allowed:
        raise ValueError("طبق قانون، اول باید مهره‌ای بیرون از قطار را بسوزانی.")
    state["board"][point] = None
    state["pending_capture"] = False
    state["last_move"] = {"type":"capture","at":point,"player":p}
    if state["phase"] == "placing":
        _switch_turn(state)
    else:
        _switch_turn(state)
        _finish_if_needed(state)
    return state

def apply_action(state, action):
    s = deepcopy(state)
    kind = action.get("type")
    if kind == "place":
        return place(s, int(action["to"]))
    if kind == "move":
        return move(s, int(action["from"]), int(action["to"]))
    if kind == "capture":
        return capture(s, int(action["at"]))
    raise ValueError("نوع حرکت ناشناخته است.")

def choose_ai_action(state):
    """Simple tactical opponent: finish a mill, otherwise block a human mill, else choose a legal move."""
    import random
    p = state["turn"]
    enemy = 1-p
    if state["pending_capture"]:
        choices = removable_points(state["board"], enemy)
        # Prefer removing a piece that is part of a potential two-piece mill.
        return {"type":"capture","at":random.choice(choices)}
    if state["phase"] == "placing":
        options = legal_moves(state, p)
        for i in options:
            b = state["board"][:]; b[i] = p
            if is_mill(b, i, p):
                return {"type":"place","to":i}
        # Block an immediate human mill where possible.
        for i in options:
            b = state["board"][:]; b[i] = enemy
            if is_mill(b, i, enemy):
                return {"type":"place","to":i}
        return {"type":"place","to":random.choice(options)}
    options = legal_moves(state, p)
    if not options:
        return None
    for src,dst in options:
        b = state["board"][:]; b[src]=None; b[dst]=p
        if is_mill(b,dst,p):
            return {"type":"move","from":src,"to":dst}
    # Avoid moving out of an existing mill if another safe move exists.
    safe = []
    for src,dst in options:
        b = state["board"][:]; b[src]=None; b[dst]=p
        if not is_mill(state["board"], src, p) or is_mill(b,dst,p):
            safe.append((src,dst))
    src,dst = random.choice(safe or options)
    return {"type":"move","from":src,"to":dst}
