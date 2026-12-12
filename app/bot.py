from aiogram import Bot, Dispatcher, F
from aiogram.filters import CommandStart, Command
from aiogram.types import Message, ReplyKeyboardMarkup, KeyboardButton, InlineKeyboardMarkup, InlineKeyboardButton, WebAppInfo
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

def miniapp_button():
    if not settings.public_base_url:
        return None
    return InlineKeyboardMarkup(inline_keyboard=[[
        InlineKeyboardButton(text="🌵 باز کردن مینی‌اپ Cactuc", web_app=WebAppInfo(url=settings.public_base_url))
    ]])

def build_dispatcher():
    dp = Dispatcher(storage=MemoryStorage())

    @dp.message(CommandStart())
    async def start(message: Message, state: FSMContext):
        profile = db.get_profile(message.from_user.id)
        if not profile:
            await state.set_state(ProfileForm.display_name)
            await message.answer("🌵 به Cactuc خوش آمدی!\nبرای ورود، نام نمایشی خودت را بفرست:")
        else:
            await message.answer(f"خوش آمدی {profile['display_name']} 🌵", reply_markup=menu())

    @dp.message(ProfileForm.display_name)
    async def save_profile(message: Message, state: FSMContext):
        name = (message.text or "").strip()
        if not name or len(name) > 32:
            await message.answer("نام باید بین ۱ تا ۳۲ حرف باشد. دوباره بفرست:")
            return
        db.create_profile(message.from_user.id, name)
        await state.clear()
        await message.answer(f"پروفایلت ساخته شد، {name}! 🌵", reply_markup=menu())
        kb = miniapp_button()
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
        await message.answer("راهنمای Cactuc 🌵\n۱) پروفایل بساز.\n۲) شروع بازی را بزن.\n۳) در مینی‌اپ حالت بازی را انتخاب کن.\n۴) قوانین و حرکت‌ها در بازی راهنمایی می‌شوند.", reply_markup=menu())

    @dp.message(Command("menu"))
    async def show_menu(message: Message):
        if db.get_profile(message.from_user.id):
            await message.answer("منوی اصلی:", reply_markup=menu())
        else:
            await message.answer("برای شروع /start را بزن و پروفایل بساز.")

    return dp

async def run_bot():
    if not settings.bot_token:
        raise RuntimeError("BOT_TOKEN environment variable is missing")
    bot = Bot(settings.bot_token)
    await build_dispatcher().start_polling(bot)
