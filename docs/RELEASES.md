# שחרור גרסאות — TradeOS

המסמך הזה קובע מתי מותר לקדם קוד, ואיך רושמים את השחרור. `docs/VERSIONING.md` נשאר ההסבר להבדל בין `APP_VERSION` (גרסת המוצר, ידנית) לבין `CACHE_NAME` (קאש של ה-Service Worker, עולה לבד בכל דחיפה ל-`main`). אם יש סתירה לגבי אישור — המסמך הזה גובר.

מקור האמת לגרסה הנוכחית הוא `APP_VERSION` ב-`src/utils/constants.js`, והתג האחרון `vX.Y.Z` עם ה-GitHub Release שלו. `package.json` עומד על `0.0.0` וזה לא מספר המוצר. לא פותחים `1.0.0` חדש: המספור ממשיך מהגרסה שכבר רשומה שם.

## זרימה

```
PR של פיצ'ר  →  dev  →  בדיקה ב-staging  →  PR ‏dev→main (merge commit)  →  תג vX.Y.Z
```

1. ענף פיצ'ר נפתח מ-`dev`. ה-PR נכנס ל-`dev` רק אחרי שאברהם כותב במפורש **מזג**.
2. אחרי המיזוג ל-`dev` בודקים ב-staging. ערוץ `dev` וה-Worker ‏`trade-os-staging` חולקים את Firestore של הפרודקשן. לא שומרים נתונים אמיתיים בבדיקה, ולא לוחצים שמירה על תוכנית או על מפתח בורסה.
3. שחרור הוא PR מ-`dev` אל `main` עם **merge commit**, לא squash. הוא רץ רק אחרי שאברהם כותב במפורש **מזגי לפרוד**. המילה «תקין» אינה אישור, לא ל-`dev` ולא לפרודקשן.
4. אסור `force push`. לא ל-`dev`, לא ל-`main`, ולא לענף של השחרור.

דחיפה ל-`main` מפעילה את הפרודקשן: Hosting, ה-Worker ‏`trade-os`, וגם את `tradeos-alerts`. `scripts/bump-version.mjs` מעלה רק את `CACHE_NAME`. הוא לא נוגע ב-`APP_VERSION`.

## מספור

הפורמט הוא `MAJOR.MINOR.PATCH`. המספר הבא יוצא מה-`APP_VERSION` הנוכחי, לא ממספר קבוע במסמך הזה.

| | מתי | דוגמה (לא הגרסה הנוכחית) |
|--|--|--|
| **PATCH** | תיקון באג בלבד | `X.Y.Z` → `X.Y.(Z+1)`, למשל `2.3.0` → `2.3.1` |
| **MINOR** | פיצ'ר חדש, או שינוי תואם לאחור | `X.Y.Z` → `X.(Y+1).0`, למשל `2.3.0` → `2.4.0` |
| **MAJOR** | שבירה: חוזה API או MCP, מודל נתונים שדורש מיגרציה, או הסרת פיצ'ר | `X.Y.Z` → `(X+1).0.0`, למשל `2.3.0` → `3.0.0` |

את המספר מעלים רק בתוך שחרור שאושר. PR רגיל ל-`dev` לא משנה את `APP_VERSION`, לא את `package.json`, ולא יוצר תג.

## מתי משחררים

אחרי שמנה מצטברת ב-`dev` ונבדקה ב-staging. באג דחוף יכול לצאת לבד כ-PATCH.

מציעים שחרור כשממתינים 3 PR משמעותיים או יותר, או פיצ'ר שהמשתמש רואה. לא משחררים סמוך לשבת, לחג, או מאוחר בלילה לפי שעון ישראל, אלא אם התקלה דחופה ואברהם אישר את הדחיפות בנפרד.

## לפני השחרור

- `npm test` עובר.
- staging נבדק על מה שנכנס מאז השחרור הקודם.
- אין סודות ב-diff.
- שינוי כללי Firestore, מיגרציה, או כתיבה לנתוני פרודקשן מסומנים בנפרד ודורשים אישור נפרד מאברהם. אישור השחרור לא מכסה אותם.
- ניהול עסק: לפרסם קודם את כללי `users/{uid}/businessEntries` לפרודקשן, ורק אחרי שהפרסום הצליח להפוך את `BUSINESS_LEDGER_FIRESTORE_ENABLED` ב-`src/services/businessLedgerStore.js` ל-`true`. כל עוד הדגל `false` העמוד נשאר על דמו ולא קורא ולא כותב ל-Firestore. אסור להדליק את הדגל לפני פרסום הכללים.
- מחברת: לפרסם קודם את כללי `users/{uid}/notebookEntries` לפרודקשן (אישור נפרד מאברהם), ורק אחרי שהפרסום הצליח להפוך את `NOTEBOOK_FIRESTORE_ENABLED` ב-`src/services/notebookStore.js` ל-`true`. כל עוד הדגל `false` העמוד נשאר על דמו ולא קורא ולא כותב ל-Firestore. אסור להדליק את הדגל לפני פרסום הכללים.
- סודות ה-Worker לא השתנו, או שהשינוי רשום במפורש.
- תוכנית חזרה: `git revert` של ה-merge commit על `main` (בלי force push), ואז Rollback ל-release הקודם ב-Firebase Hosting. ה-Worker חוזר לפריסה של הקומיט הקודם על `main`. `CACHE_NAME` שכבר עלה לא מורידים ידנית.

## אחרי השחרור

1. תג `vX.Y.Z` על ה-merge commit ב-`main`. לא יוצרים תג לפני שהמיזוג אושר.
2. GitHub Release עם הערות קצרות באנגלית, כמו כל מה שנכתב בריפו, עם מספרי ה-PR. סשן ענן של Claude לא יכול ליצור Release (403), אז אברהם מפרסם בעצמו, מקישור שממלא את התג ואת הקומיט: `https://github.com/aviniazov7/TradeOS/releases/new?tag=vX.Y.Z&target=<sha>&title=vX.Y.Z`.
3. רשומה ב-`CHANGELOG.md`. מה שהיה תחת `Unreleased` עובר לגרסה, ו-`Unreleased` מתרוקן.
4. שורה חדשה בראש הטבלה «שחרורים קודמים» במסמך הזה, לכל שחרור.

## תבנית הערות שחרור

```markdown
## New
- What the user can do now (#NNN)

## Better
- What works better (#NNN)

## Changed
- What the user has to know, such as limits of a plan (#NNN)

## Security
- What is safer (#NNN)
```

כותבים רק את הכותרות שיש בהן משהו. האישור, הבדיקות, שינויים בכללי Firestore ובסודות, והדרך חזרה נרשמים ב-PR של השחרור מ-`dev` ל-`main`.

## שחרורים קודמים

השורה העליונה היא השחרור האחרון. תגיות `git` קיימות מ-`v2.3.0`. לפני כן המיזוגים מ-`dev` ל-`main` יצאו בלי תג, ו-`APP_VERSION` נשאר `2.2.1` עד #655.

| תאריך (ישראל) | מיזוג | מה נכנס, לפי היסטוריית git | תג | APP_VERSION |
|--|--|--|--|--|
| 2026-12-27 | [#882](https://github.com/aviniazov7/TradeOS/pull/882) `52f47a1` | #880 עד #881, `94c830a` עד `46f1390` | אין | 2.6.1 |
| 2026-12-27 | [#879](https://github.com/aviniazov7/TradeOS/pull/879) `c55501f` | #878, `183140f` | [v2.6.1](https://github.com/aviniazov7/TradeOS/releases/tag/v2.6.1) | 2.6.1 |
| 2026-12-27 | [#877](https://github.com/aviniazov7/TradeOS/pull/877) `57f9ade` | #874 עד #876, `b0ca798` עד `72c6843` | אין | 2.6.1 |
| 2026-12-26 | [#872](https://github.com/aviniazov7/TradeOS/pull/872) `6586822` | #834 עד #871, `7bdfba5` עד `2dc81d7` | [v2.6.0](https://github.com/aviniazov7/TradeOS/releases/tag/v2.6.0) | 2.6.0 |
| 2026-12-20 | [#833](https://github.com/aviniazov7/TradeOS/pull/833) `02615ef` | #831 עד #832, `ae6c13c` עד `d5a9cb9` | אין | 2.5.0 |
| 2026-12-19 | [#830](https://github.com/aviniazov7/TradeOS/pull/830) `8f9c134` | #827 עד #829, `15f1dc4` עד `ed5fc86` | אין | 2.5.0 |
| 2026-12-16 | [#826](https://github.com/aviniazov7/TradeOS/pull/826) `bbfa97a` | #821 עד #825, `3fe81f5` עד `9414394` | אין | 2.5.0 |
| 2026-12-16 | [#820](https://github.com/aviniazov7/TradeOS/pull/820) `8ebf4d5` | #814 עד #819, `e1791c8` עד `5042fd6` | אין | 2.5.0 |
| 2026-12-15 | [#813](https://github.com/aviniazov7/TradeOS/pull/813) `9975b3a` | #796 עד #812, `87e2c71` עד `0bcc078` | אין | 2.5.0 |
| 2026-12-13 | [#795](https://github.com/aviniazov7/TradeOS/pull/795) `ffd28b4` | #781 עד #794, `1014fad` עד `c808d72` | אין | 2.5.0 |
| 2026-12-12 | [#780](https://github.com/aviniazov7/TradeOS/pull/780) `f00850e` | #775 עד #779, `e93bbcd` עד `fafff6f` | אין | 2.5.0 |
| 2026-12-11 | [#774](https://github.com/aviniazov7/TradeOS/pull/774) `201724b` | #769 עד #773, `e0787e0` עד `2e492a2` | אין | 2.5.0 |
| 2026-12-11 | [#767](https://github.com/aviniazov7/TradeOS/pull/767) `d57b69d` | #762 עד #766, `36b8ceb` עד `c296e29` | אין | 2.5.0 |
| 2026-12-10 | [#760](https://github.com/aviniazov7/TradeOS/pull/760) `6bbaa53` | #713 עד #759 (בלי #719), `f3c639a` עד `a639b33` | [v2.5.0](https://github.com/aviniazov7/TradeOS/releases/tag/v2.5.0) | 2.5.0 |
| 2026-11-19 | [#712](https://github.com/aviniazov7/TradeOS/pull/712) `535697c` | #710 `2725443` | [v2.4.1](https://github.com/aviniazov7/TradeOS/releases/tag/v2.4.1) | 2.4.1 |
| 2026-11-11 | [#709](https://github.com/aviniazov7/TradeOS/pull/709) `298570f` | #704 `9174dcd`, #705 `0360ec9`, #707 `4561f48` | [v2.4.0](https://github.com/aviniazov7/TradeOS/releases/tag/v2.4.0) | 2.4.0 |
| 2026-11-10 | [#703](https://github.com/aviniazov7/TradeOS/pull/703) `74f0a2e` | #701 `571e4e4` | [v2.3.1](https://github.com/aviniazov7/TradeOS/releases/tag/v2.3.1) | 2.3.1 |
| 2026-11-10 | [#698](https://github.com/aviniazov7/TradeOS/pull/698) `7f7cfba` | #657–#697 | [v2.3.0](https://github.com/aviniazov7/TradeOS/releases/tag/v2.3.0) | 2.3.0 |
| 2026-11-09 | [#655](https://github.com/aviniazov7/TradeOS/pull/655) `be50d54` | #643–#654 | אין | 2.2.1 |
| 2026-11-01 | [#642](https://github.com/aviniazov7/TradeOS/pull/642) `a8fe995` | #641 | אין | 2.2.1 |
