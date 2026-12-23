<div dir="rtl">

# YorTvNew

شاشة رئيسية وشاشة توقف عربيتان لتلفزيونات Android TV وGoogle TV: ساعة الحرم، ومواقيت الصلاة، وأخبار البيت، على صور من وكالة الأنباء السعودية (واس).

![الشاشة نهارًا: ساعة الحرم والمواقيت والطقس وآية اليوم](docs/screens/day.jpg)

كل الأسماء والمهام والأفلام والفرق في هذه الصور مخترعة.

## ما على الشاشة

- **ساعة الحرم**، وتحتها الصلاة القادمة وما بقي لها، واليوم والطوالع، والتواريخ الثلاثة: الهجري والميلادي والهجري الشمسي.
- **المواقيت والطقس والتنبيهات**، ومنها إنذارات المركز الوطني للأرصاد.
- **بطاقة متغيرة**: آية، وحديث، وأذكار، والورد، والمهام، ونجوم الأطفال (بصورة كل طفل أو شخصية يختارها)، ومباريات فرقك، والأفلام والمسلسلات.
- **المناسبات** العامة والعائلية، ومباريات اليوم بنتائجها.
- **الأذان** صوتًا أو فيديو، وبعده الدعاء. وبث الحرم يوم الجمعة وفي التراويح.
- **201 صورة من واس**، منها 61 لليل، تتبدل كل ربع ساعة.

| المساء ومهام البيت | وقت الأذان |
|---|---|
| ![المساء](docs/screens/evening.jpg) | ![الأذان](docs/screens/adhan.jpg) |

| رسالة من الجوال | إنذار أحمر من الأرصاد |
|---|---|
| ![رسالة](docs/screens/message.jpg) | ![إنذار](docs/screens/warning.jpg) |

## التحكم من الجوال برابط واحد

رابط واحد لكل تلفزيونات البيت، تفتحه بالرمز الظاهر في إعدادات التلفزيون. وتختار التلفزيون من القائمة في أعلى الصفحة.

| الريموت | الرئيسية | المهام | نجوم الأطفال |
|---|---|---|---|
| ![الريموت](docs/screens/phone-remote.jpg) | ![الرئيسية](docs/screens/phone-home.jpg) | ![المهام](docs/screens/phone-tasks.jpg) | ![صور الأطفال وشخصياتهم](docs/screens/phone-screens.jpg) |

**ليعمل الرابط نفسه خارج البيت** ركّب [Tailscale](https://tailscale.com) (مجاني للاستعمال الشخصي) مرة واحدة:

1. ثبّت Tailscale على التلفزيون وعلى الجوال، وادخل بالحساب نفسه.
2. في Tailscale على التلفزيون شغّل Subnet routing لشبكة البيت، ثم وافق عليه من لوحة Tailscale في المتصفح.
3. خارج البيت شغّل Tailscale في الجوال، وافتح الرابط الذي تعرفه.

وثبّت عنوان التلفزيون في إعدادات الموجّه (الراوتر) حتى لا يتغير الرابط.

## الخصوصية

أسماء العائلة والمهام والتذكيرات والمناسبات والرسائل والملفات المرفوعة تُحفظ في التلفزيون وحده. لا حساب ولا خادم ولا إحصاءات، ولا نسخة احتياطية خارجه. وإن كان في البيت أكثر من تلفزيون تبادلتها فيما بينها مباشرة.

ولا يخرج من التلفزيون إلا أسئلة عامة:

| يُسأل عنه | المصدر |
|---|---|
| المواقيت والتاريخ والطوالع | تقويم أم القرى، وAladhan |
| الطقس بموقع المدينة التقريبي | المركز الوطني للأرصاد، وOpen-Meteo |
| المباريات وشعاراتها | ESPN، وTheSportsDB |
| الأفلام والمسلسلات التي تتابعها | TVMaze، وTMDB، وWikidata |
| التلاوة وبث الحرم | mp3quran، ومنصة «الأولى» لهيئة الإذاعة والتلفزيون، وYouTube بديلًا |
| الصور والتحديث | هذا المستودع |

ويفحص اختبار مستقل كل طلب يخرج من الشاشة عند كل تعديل، ويفشل إن وجد فيه اسمًا أو مهمة أو رسالة.

## التثبيت

1. نزّل التطبيقين من [آخر إصدار](https://github.com/jolyan20/YorTvNew/releases/latest): `home.apk` للشاشة الرئيسية و`screen.apk` لشاشة التوقف.
2. ثبّتهما على التلفزيون من ذاكرة USB، أو من الكمبيوتر:

<div dir="ltr">

```
adb connect <TV address>
adb install -r screen.apk
adb install -r home.apk
```

</div>

3. افتح YorTvNew، واختر المدينة والفرق. ثم افتح الرابط من الجوال.

بعد ذلك يحدّث التطبيق نفسه من هذا المستودع.

## للمطوّرين

<div dir="ltr">

```
src/        the screen: screen.html, screen.css, screen.js; build.py makes dist/tv.html (one file, about 410 KB)
android/    app = the screensaver, settings, phone control; launcher = the home screen. No libraries.
assets/     fonts, the watch, verses, hadith and the phone page
photos/     the SPA photos; the TV fetches the ones it needs, two are inside the app
tests/      run.sh runs every check in the computer's own Chrome; screens.mjs takes the pictures above
```

</div>

كل دفعة إلى `master` تفحص المشروع وتبني التطبيقين. وللنشر من نسختك أنشئ مفتاح توقيع بـ`.github/tools/make_signing_key.py` وضعه في أسرار المستودع.

## الحقوق

- بُني على [تلفزيونك (UrTV)](https://github.com/tshi-dev/UrTV) (رخصة MIT، في `android/LICENSE-UrTV`)، والشاشة الرئيسية على [tv-home](https://github.com/mihirgupta0900/tv-home) (رخصة MIT، في `android/launcher/LICENSE-tv-home`).
- الصور من [منصة الصور السعودية](https://cc.spa.gov.sa)، واس، برخصة CC BY-SA 4.0. ووجه الساعة من صور King Eliot في ويكيميديا كومنز بالرخصة نفسها. والتفصيل في [docs/PHOTO-CREDITS.md](docs/PHOTO-CREDITS.md).
- الخط ثمانية، وNoto Naskh Arabic للرموز (OFL).

</div>
