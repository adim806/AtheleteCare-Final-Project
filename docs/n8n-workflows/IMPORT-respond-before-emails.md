# n8n — Respond before emails + parallel Gmail

קובץ מוכן לייבוא: `AthleteCare_Triage_respond-before-emails.json`

## מה השתנה (Stage 5 בלבד)

1. **Respond לפני מיילים** — `Respond Urgent` / `Respond Routine` רצים מיד אחרי ניתוב, לפני כל Gmail.
2. **מיילים במקביל** — מ-Respond יוצאים 4 חיצים (urgent) או 2 (routine), לא שרשרת.
3. **ניתוב IF** — `Prepare Triage Route1` → `Is Urgent Route?` (`route === urgent`).  
   ב-JSON שיובא קודם, Prepare היה מפעיל **גם** urgent **וגם** routine בכל ריצה; זה תוקן.

**לא נגעו:** Webhook, Guardrails, Extractor, Agent, Report Writer, Prepare (ביטויים), גוף ה-JSON ב-Respond, תבניות Gmail.

## איך לייבא ב-n8n

1. פתח workflow **AthleteCare — Sports Medicine Triage**.
2. שלוש נקודות (⋮) → **Download** — גיבוי של הגרסה הנוכחית.
3. **Import from File** → בחר `AthleteCare_Triage_respond-before-emails.json`.
   - אם n8n שואל: העדף **Replace** / עדכון אותו workflow (אותו `id`: `pR9QGhITpYVldxFX`).
4. ודא שיש צומת **Is Urgent Route?** בין Prepare ל-Respond.
5. **Publish** (נקודה ירוקה).
6. בדיקה: Executions — Respond לפני Gmail; באתר הדוח מופיע בלי להמתין לכל המיילים.

## אם כבר יש לך `Is Urgent Route?` על הקנבס

אפשר גם ידנית (בלי ייבוא מלא):

- Prepare → Is Urgent Route? (לא ישירות למיילים).
- true → Respond Urgent → 4× Gmail במקביל.
- false → Respond Routine → 2× Gmail במקביל.
- מחק חיבורים: מייל→מייל ומייל אחרון→Respond.

## הערה

אם אחרי ייבוא מופיעים **שני** צמתי IF דומים, מחק את הישן וחבר מחדש לפי הרשימה למעלה.