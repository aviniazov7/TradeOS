// The only user-facing name for this feature. Change it here.
// Routes, Firestore collections and data keys are not derived from it.
export const GUIDANCE_FEATURE_NAME = 'ליווי מקצועי';

export const GUIDANCE_COUPON_DESCRIPTION =
  `מימשו את הקוד וקבלו גישה מלאה: ${GUIDANCE_FEATURE_NAME} בעברית, סנכרון בורסות, מעקב ארנקים והתראות חכמות.`;

export const GUIDANCE_CHAT_WELCOME =
  `אני TradeAI: ${GUIDANCE_FEATURE_NAME} למסחר שלך. אפשר לשאול אותי על העסקאות שלך, למשל איפה אתה מפסיד הכי הרבה או מה השתנה החודש, לצרף צילום של גרף לניתוח, לבקש בדיקה של הסיכון והתוכנית, או לשאול על כל מושג במסחר ובשיטת ויקוף.`;

// Identity line shared by the chat prompts, so the model uses the same name.
export const GUIDANCE_WYCKOFF_IDENTITY =
  `אתה TradeAI: ${GUIDANCE_FEATURE_NAME} למסחר, ומומחה לשיטת ויקוף (Wyckoff).`;

export const GUIDANCE_COACH_IDENTITY =
  `אתה נותן ${GUIDANCE_FEATURE_NAME} ומנתח את היומן של הסוחר וכותב לו דו"ח קצר וחד בעברית.`;
