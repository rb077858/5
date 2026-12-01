// solver.js - סקריפט לחילוץ התוכן והתרגילים מיחידת הלימוד והורדתם כקובץ
(function() {
    const title = document.title || "logical-connectors-unit";
    // חילוץ כל הטקסט הנראה לעין בצורה נקייה
    const bodyText = document.body.innerText;
    
    // איסוף שדות קלט / בחירות קיימות בדף (אם יש)
    const inputs = Array.from(document.querySelectorAll('input, select, textarea')).map((el, idx) => ({
        index: idx + 1,
        type: el.type || el.tagName.toLowerCase(),
        value: el.value,
        checked: el.checked || false
    }));

    const output = [
        "=========================================",
        "כותרת היחידה: " + title,
        "תאריך חילוץ: " + new Date().toLocaleString('he-IL'),
        "=========================================",
        "",
        "--- תוכן העמוד המלא ---",
        bodyText,
        "",
        "--- נתוני שדות ותשובות (אם קיימים) ---",
        JSON.stringify(inputs, null, 2)
    ].join("\n");

    // יצירת קובץ להורדה אוטומטית
    const blob = new Blob([output], { type: "text/plain;charset=utf-8" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "unit-summary-for-gemini.txt";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    console.log("%c✅ הקובץ 'unit-summary-for-gemini.txt' ירד בהצלחה! כעת ניתן להעלות אותו ל-Gemini.", "color: #10b981; font-size: 14px; font-weight: bold;");
})();
