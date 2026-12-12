const tg=window.Telegram?.WebApp;if(tg){tg.ready();tg.expand()}
const $=id=>document.getElementById(id);
$("settings").onclick=()=>{$("home").classList.add("hidden");$("prefs").classList.remove("hidden")};
$("back").onclick=()=>{$("prefs").classList.add("hidden");$("home").classList.remove("hidden")};
$("bot").onclick=()=>{$("message").textContent="حالت بازی با ربات انتخاب شد؛ حریف هوشمند در مرحله بعد اضافه می‌شود."};
$("friend").onclick=()=>{$("message").textContent="حالت بازی با دوست انتخاب شد؛ اتاق و لینک دعوت در مرحله بعد اضافه می‌شود."};
$("save").onclick=()=>{$("message").textContent="پیش‌نمایش تنظیمات انتخاب شد. اتصال ذخیره‌سازی تنظیمات در مرحله بعد انجام می‌شود."};
