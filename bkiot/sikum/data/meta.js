/* מאגר הסיכומים: הגדרת המסכתות. כל קובץ נתונים מוסיף דפים בעזרת SIKUM.add */
window.SIKUM = {
  books: {
    taanit: {
      id: "taanit",
      name: "תענית",
      seder: "סדר מועד",
      first: 2,
      last: 31,
      lastOnlyA: true, // הדף האחרון (לא) הוא עמוד א בלבד
      perakim: [
        { n: 1, he: "ראשון", name: "מאימתי", from: 2, to: 15 },
        { n: 2, he: "שני", name: "סדר תעניות כיצד", from: 15, to: 18 },
        { n: 3, he: "שלישי", name: "סדר תעניות אלו", from: 18, to: 26 },
        { n: 4, he: "רביעי", name: "בשלשה פרקים", from: 26, to: 31 }
      ],
      dafim: {},
      notebook: {}
    }
  },
  add(id, dafim) {
    Object.assign(this.books[id].dafim, dafim);
  },
  addNotebook(id, dafim) {
    Object.assign(this.books[id].notebook, dafim);
  }
};
