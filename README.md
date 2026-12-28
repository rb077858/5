# 5 · האתר של מחזור ה׳

הבית של מחזור ה׳ בהר עציון לצעירים, בכתובת **[reembir.com/5](https://reembir.com/5)**.
כל המאגר הוא אתר סטטי: אין שלב בנייה, ומה שנכנס לענף `main` עולה לאתר. כל תיקייה היא כתובת באתר.

## מה יש באתר

| תיקייה | כתובת | מה זה |
|---|---|---|
| `index.html` | [reembir.com/5](https://reembir.com/5) | דף הבית: כרטיס לכל אתר וציטוט אקראי |
| [`quotes/`](quotes/) | [reembir.com/5/quotes](https://reembir.com/5/quotes) | ציטוטי השכבה, עם חיפוש והמשחק "מי אמר?". עדכון מייצוא וואטסאפ: [`quotes/README.md`](quotes/README.md) |
| [`luz/`](luz/) | [reembir.com/5/luz](https://reembir.com/5/luz) | מערכת שעות של כיתה ט' עם התראות לפני כל שיעור. הגדרה: [`luz/README.md`](luz/README.md) |
| [`milim/`](milim/) | [reembir.com/5/milim](https://reembir.com/5/milim) | מחזור המלכים במילים. התחרות נסגרה ב‑10.10.26, ונשאר הסיכום: [`milim/README.md`](milim/README.md) |
| [`bkiot/sikum/`](bkiot/sikum/) | [reembir.com/5/bkiot/sikum](https://reembir.com/5/bkiot/sikum) | סיכומי בקיאות במסכת תענית: סיכום מעוצב עם תרשימים, או סיכום למחברת עם מד כמות כתיבה והורדת PDF. פרטים: [`bkiot/sikum/README.md`](bkiot/sikum/README.md) |
| [`mishna/`](mishna/) | [reembir.com/5/mishna](https://reembir.com/5/mishna) | סיכומי משנה: בוחרים סדר, מסכת, פרק ומשנה ומקבלים סיכום שנכתב מראש, ורשימה של כל המשניות מהקצרה לארוכה. פרטים: [`mishna/README.md`](mishna/README.md) |
| [`ofek-solver/`](ofek-solver/) | [reembir.com/5/ofek-solver](https://reembir.com/5/ofek-solver) | מדריך להורדת התוכן של יחידת לימוד דיגיטלית לקובץ ושליחה ל‑Gemini. הפקודה בדף טוענת את `solver.js` ישירות מ‑GitHub. יש גם תוסף לכרום (`extension/`, הוראות ב‑[`extension.html`](ofek-solver/extension.html)): הורדת הקובץ, או הסבר ותשובה לכל שאלה בעזרת מפתח של Gemini, ‏Groq, ‏OpenAI או Claude, תשובות לכל היחידה (גם עמודים שנאספים בזמן המעבר ביניהם), תצוגת "רק תשובות" למורה והעתקה של כל התשובות. בלי מפתח: קובץ של כל היחידה, פרומפט שמבקש מ‑Gemini תשובה בפורמט קבוע, והדבקה של התשובה חזרה בתוסף התוסף רק קורא את העמוד ולא ממלא תשובות |
| [`toranut/`](toranut/) | [reembir.com/5/toranut](https://reembir.com/5/toranut) | תורני ארוחת ערב: ארבעה תורנים לכל ערב, ראשון עד חמישי, עם היום מודגש. **שבוע חדש**: מוסיפים ל‑`toranut/weeks.json` עוד פריט עם `start` (תאריך יום ראשון) וחמש רשימות ב‑`days`. שעת ההגעה לחדר האוכל ב‑`arrive`. רק שם פרטי ואות ראשונה של שם משפחה |
| [`teachers/`](teachers/) | [reembir.com/5/teachers](https://reembir.com/5/teachers) | אנשי הצוות, עם כפתור שיחה וכפתור וואטסאפ. **תמיד רק למאומתים** (קבוע ב‑`account.js` וב‑`firestore.rules`). הרשימה נשמרת רק בשרת (`content/teachers`), לא במאגר, ונערכת בניהול בלשונית "צוות" |
| [`adios/`](adios/) | [reembir.com/5/adios](https://reembir.com/5/adios) | **דף הפניה**: הדפים של אפליקציית אדיוס עברו למאגר משלהם (`rb077858/adios`, בכתובת [reembir.com/adios](https://reembir.com/adios/)). גרסאות ישנות של האפליקציה עדיין פותחות את הכתובת הזו. הכללים בשרת (`ad_users`, `ad_codes`, `ad_invites`) נשארים ב‑`firestore.rules` כאן |
| [`admin/`](admin/) | [reembir.com/5/admin](https://reembir.com/5/admin) | **ניהול מרכזי** (כניסה עם Google, רק למנהל): משתמשים ואימותים, מי נכנס לכל אתר, הציטוטים וטבלת השיאים, ומערכת השעות |

## חלקים משותפים

| קובץ / תיקייה | מה זה |
|---|---|
| [`account/`](account/) | **חשבון אחד לכל האתרים**: הרשמה בשם + טלפון, כניסה מעוד מכשיר, ניהול מכשירים ונעילת דף |
| [`firestore.rules`](firestore.rules) | כללי האבטחה בשרת (פרויקט Firebase ‏`reembir-5`; עד 21.12.2026 האתר עבד מול `luz-class`). מדביקים אותם ב‑Firebase אחרי כל שינוי, או מריצים Actions ← "firebase move" ← rules. שרת ההתראות משתמש בסוד `FIREBASE_SERVICE_ACCOUNT_5` |
| [`.github/workflows/luz-notify.yml`](.github/workflows/luz-notify.yml) | שרת ההתראות של מערכת השעות, רץ ב‑GitHub Actions (`luz/sender/`) |
| `luz/admin/` | דף הפניה: הניהול הישן של מערכת השעות עבר ל‑`admin/` |

## חשבונות והרשאות
- נרשמים פעם אחת ונכנסים לכל האתרים. אין סיסמה: מי שיודע מספר טלפון יכול להיכנס לחשבון שלו.
- יש שלושה סוגי מבקרים: **אורח** (לא נרשם), **משתמש** (נרשם), ו**משתמש מאומת** (המנהל אימת אותו; אחד לכל האתרים).
- לכל אתר בוחרים בניהול (לשונית "אתרים") מי נכנס: כולם, משתמשים, או מאומתים בלבד. משתמש לא מאומת יכול לבקש אימות, והבקשה מופיעה בלשונית "משתמשים".
- הכללים בשרת ([`firestore.rules`](firestore.rules)) שומרים על הציטוטים ועל טבלת השיאים בצד השרת.

## הוספת אתר חדש
1. יוצרים תיקייה חדשה. השם שלה הוא הכתובת: `reembir.com/5/<תיקייה>`.
2. מטמיעים את החשבון המשותף:
   ```html
   <script type="module">
   import { account } from "../account/account.js?v=4";
   const acc = account("שם-האתר");                 // מזהה האתר, כמו בלשונית "אתרים"
   acc.mountChip(document.querySelector("#slot"));  // כפתור "כניסה" / החשבון שלי
   acc.gate();                                       // נועל את הדף למי שאסור לו
   </script>
   ```
3. מוסיפים את האתר לרשימה `SITES` ב‑`admin/admin.js`, כרטיס בדף הבית (`index.html`), ושורה בטבלה כאן.

## כללים לעבודה במאגר
- **לא משנים שם של תיקייה** בלי להשאיר דף הפניה בכתובת הישנה (כמו `luz/admin/`). יש קישורים ששותפו, אפליקציה מותקנת ושירות התראות שתלויים בכתובות.
  במיוחד `luz/` (ההתראות רשומות לכתובת שלה) ו‑`ofek-solver/` (הפקודה שאנשים מדביקים טוענת קובץ לפי הנתיב).
- **`?v=` בקישורים לקבצים**: מעלים את המספר כשמשנים קובץ, כדי שהדפדפנים לא ישתמשו בגרסה הישנה מהמטמון.
- **התוסף לכרום**: אחרי כל שינוי ב‑`ofek-solver/extension/` מעלים את `version` ב‑`manifest.json` ובונים מחדש את ה‑zip שמורידים מהאתר:
  ```bash
  cd ofek-solver && rm -rf /tmp/pkg && mkdir -p /tmp/pkg && cp -r extension /tmp/pkg/ofek-extension \
    && rm -f ofek-extension.zip && (cd /tmp/pkg && zip -qrX "$OLDPWD/ofek-extension.zip" ofek-extension)
  ```
- **פרטיות**: המאגר ציבורי. בלי צ'אטים, מספרי טלפון או שמות מלאים (הציטוטים נשמרים רק בשרת, ו‑`quotes/quotes.json` לא נכנס למאגר).
