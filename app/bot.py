from aiogram import Bot, Dispatcher, F
from aiogram.filters import CommandStart, Command
from aiogram.filters.command import CommandObject
from aiogram.types import (Message, ReplyKeyboardMarkup, KeyboardButton,
                           InlineKeyboardMarkup, InlineKeyboardButton, WebAppInfo,
                           Update)
from aiogram.fsm.state import State, StatesGroup
from aiogram.fsm.context import FSMContext
from aiogram.fsm.storage.memory import MemoryStorage
from .config import settings
from . import db

class ProfileForm(StatesGroup):
    display_name = State()

def menu():
    return ReplyKeyboardMarkup(keyboard=[
        [KeyboardButton(text="🎮 شروع بازی")],
        [KeyboardButton(text="ℹ️ درباره ربات"), KeyboardButton(text="📖 راهنمای ربات")]
    ], resize_keyboard=True)

def miniapp_button(room_code=None):
    if not settings.public_base_url:
        return None
    url = settings.public_base_url
    if room_code:
        url += f"?room={room_code}"
    return InlineKeyboardMarkup(inline_keyboard=[[
        InlineKeyboardButton(text="🌵 باز کردن مینی‌اپ Cactuc", web_app=WebAppInfo(url=url))
    ]])

def build_dispatcher():
    dp = Dispatcher(storage=MemoryStorage())

    @dp.message(CommandStart())
    async def start(message: Message, state: FSMContext, command: CommandObject):
        args = (command.args or "").strip()
        profile = db.get_profile(message.from_user.id)
        if not profile:
            await state.set_state(ProfileForm.display_name)
            await message.answer("🌵 به Cactuc خوش آمدی!\nبرای ورود، نام نمایشی خودت را بفرست:")
            if args.startswith("join_"):
                await state.update_data(join_room=args[5:])
            return
        await message.answer(f"خوش آمدی {profile['display_name']} 🌵", reply_markup=menu())
        kb = miniapp_button(args[5:] if args.startswith("join_") else None)
        if kb:
            await message.answer("برای ورود به بازی Cactuc:", reply_markup=kb)

    @dp.message(ProfileForm.display_name)
    async def save_profile(message: Message, state: FSMContext):
        name = (message.text or "").strip()
        if not name or len(name) > 32:
            await message.answer("نام باید بین ۱ تا ۳۲ حرف باشد. دوباره بفرست:")
            return
        data = await state.get_data()
        db.create_profile(message.from_user.id, name)
        await state.clear()
        await message.answer(f"پروفایلت ساخته شد، {name}! 🌵", reply_markup=menu())
        kb = miniapp_button(data.get("join_room"))
        if kb:
            await message.answer("برای باز کردن بازی:", reply_markup=kb)

    @dp.message(F.text == "🎮 شروع بازی")
    async def start_game(message: Message):
        if not db.get_profile(message.from_user.id):
            await message.answer("ابتدا /start را بزن و پروفایلت را بساز.")
            return
        kb = miniapp_button()
        if kb:
            await message.answer("مینی‌اپ Cactuc را باز کن:", reply_markup=kb)
        else:
            await message.answer("آدرس مینی‌اپ هنوز در تنظیمات سرور ثبت نشده است.")

    @dp.message(F.text == "ℹ️ درباره ربات")
    async def about(message: Message):
        await message.answer(settings.about_text, reply_markup=menu())

    @dp.message(F.text == "📖 راهنمای ربات")
    async def guide(message: Message):
        await message.answer(
            "راهنمای Cactuc 🌵\n۱) پروفایل بساز.\n۲) شروع بازی را بزن.\n۳) بازی با ربات یا دوست را انتخاب کن.\n"
            "۴) هر نفر ۹ مهره دارد و مهره‌ها نوبتی روی تخته گذاشته می‌شوند.\n"
            "۵) با ساختن قطار، یک مهره حریف را به گردوی وسط می‌فرستی.\n"
            "۶) پس از گذاشتن ۱۸ مهره، فقط حرکت خانه‌به‌خانه و کشویی مجاز است.",
            reply_markup=menu())

    @dp.message(Command("menu"))
    async def show_menu(message: Message):
        if db.get_profile(message.from_user.id):
            await message.answer("منوی اصلی:", reply_markup=menu())
        else:
            await message.answer("برای شروع /start را بزن و پروفایل بساز.")

    return dp

async def configure_webhook(bot: Bot):
    if not settings.public_base_url:
        raise RuntimeError("PUBLIC_BASE_URL environment variable is missing")
    secret = settings.webhook_secret or None
    await bot.set_webhook(
        url=f"{settings.public_base_url}/telegram/webhook",
        secret_token=secret,
        allowed_updates=["message"],
        drop_pending_updates=False,
    )
