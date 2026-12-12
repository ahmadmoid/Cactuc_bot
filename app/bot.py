from aiogram import Bot, Dispatcher, F
from aiogram.filters import CommandStart, Command
from aiogram.filters.command import CommandObject
from aiogram.types import Message, ReplyKeyboardMarkup, KeyboardButton, InlineKeyboardMarkup, InlineKeyboardButton, WebAppInfo
from aiogram.fsm.storage.memory import MemoryStorage
from .config import settings
from . import db

def menu():
    return ReplyKeyboardMarkup(keyboard=[
        [KeyboardButton(text="🎮 شروع بازی")],
        [KeyboardButton(text="ℹ️ درباره ربات"), KeyboardButton(text="📖 راهنمای ربات")]
    ], resize_keyboard=True)

def miniapp_button(room_code=None):
    if not settings.public_base_url:
        return None
    url = settings.public_base_url + (f"/?room={room_code}" if room_code else "/")
    return InlineKeyboardMarkup(inline_keyboard=[[InlineKeyboardButton(text=("🤝 قبول دعوت و ورود به بازی" if room_code else "🌵 باز کردن مینی‌اپ Cactuc"), web_app=WebAppInfo(url=url))]])

def rps_miniapp_button(room_code):
    if not settings.public_base_url:
        return None
    url = settings.public_base_url + f"/static/rps/index.html?room={room_code}"
    return InlineKeyboardMarkup(inline_keyboard=[[
        InlineKeyboardButton(text="✊ ورود به اتاق سنگ‌کاغذ‌قیچی", web_app=WebAppInfo(url=url))
    ]])

def build_dispatcher():
    dp = Dispatcher(storage=MemoryStorage())

    @dp.message(CommandStart())
    async def start(message: Message, command: CommandObject):
        args = (command.args or "").strip()
        profile = db.get_profile(message.from_user.id)
        welcome = (f"خوش برگشتی {profile['display_name']} 🌵❤️" if profile else
                   "به خانواده کاکتوس خوش آمدی 🌵❤️\nبرای ساخت پروفایل و ورود به بازی، مینی‌اپ را باز کن.")
        await message.answer(welcome, reply_markup=menu())
        if args.startswith("rps_"):
            kb = rps_miniapp_button(args[4:])
            if kb:
                await message.answer("دوستت تو را به مسابقه سنگ‌کاغذ‌قیچی دعوت کرده است! ✊", reply_markup=kb)
            return
        kb = miniapp_button(args[5:] if args.startswith("join_") else None)
        if kb:
            await message.answer("از اینجا وارد بازی شو:", reply_markup=kb)

    @dp.message(F.text == "🎮 شروع بازی")
    async def start_game(message: Message):
        kb = miniapp_button()
        if kb:
            await message.answer("به میدان بازی کاکتوس خوش آمدی 🌵❤️", reply_markup=kb)
        else:
            await message.answer("آدرس مینی‌اپ هنوز در تنظیمات سرور ثبت نشده است.")

    @dp.message(F.text == "ℹ️ درباره ربات")
    async def about(message: Message):
        await message.answer(settings.about_text, reply_markup=menu())

    @dp.message(F.text == "📖 راهنمای ربات")
    async def guide(message: Message):
        await message.answer("راهنمای Cactuc 🌵\n۱) داخل مینی‌اپ پروفایل خود را فقط یک‌بار بساز.\n۲) بازی با ربات یا دوست را انتخاب کن.\n۳) هر نفر ۹ مهره دارد؛ مهره‌ها یکی‌یکی و نوبتی گذاشته می‌شوند.\n۴) با ساختن قطار، یک مهره حریف به گردوی وسط می‌رود.\n۵) پس از گذاشتن ۱۸ مهره، حرکت فقط خانه‌به‌خانه و کشویی است.", reply_markup=menu())

    @dp.message(Command("menu"))
    async def show_menu(message: Message):
        await message.answer("منوی اصلی کاکتوس 🌵❤️", reply_markup=menu())

    return dp

async def configure_webhook(bot: Bot):
    if not settings.public_base_url:
        raise RuntimeError("PUBLIC_BASE_URL environment variable is missing")
    await bot.set_webhook(url=f"{settings.public_base_url}/telegram/webhook",
        secret_token=settings.webhook_secret or None, allowed_updates=["message"], drop_pending_updates=False)
