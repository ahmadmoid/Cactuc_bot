import hashlib
import hmac
import json
import time
from urllib.parse import parse_qsl
from .config import settings

def validate_init_data(init_data: str, max_age_seconds: int = 86400):
    """Validate Telegram Mini App initData and return the Telegram user dict."""
    if not settings.bot_token or not init_data:
        return None
    try:
        values = dict(parse_qsl(init_data, keep_blank_values=True))
        received_hash = values.pop("hash", "")
        if not received_hash:
            return None
        data_check = "\n".join(f"{k}={v}" for k,v in sorted(values.items()))
        secret_key = hmac.new(b"WebAppData", settings.bot_token.encode(), hashlib.sha256).digest()
        calculated = hmac.new(secret_key, data_check.encode(), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(calculated, received_hash):
            return None
        auth_date = int(values.get("auth_date", "0"))
        if auth_date <= 0 or time.time() - auth_date > max_age_seconds:
            return None
        user = json.loads(values.get("user", "{}"))
        if not user.get("id"):
            return None
        return user
    except Exception:
        return None
