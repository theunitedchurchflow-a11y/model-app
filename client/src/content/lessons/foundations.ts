import { allValid, model, values } from "./checks"
import { books, company, customers, lostEmployee, product, repeatedKeys } from "./models"
import type { Lesson } from "./types"

export const FOUNDATIONS: Lesson[] = [
  {
    id: "database",
    title: "What is a database?",
    summary: "Where applications keep what they must not forget.",
    minutes: 4,
    sections: [
      {
        kind: "text",
        body: [
          "An application forgets everything when it closes. A [[database]] remembers. It stores information in an organised way, so a program can find it, change it and trust it later.",
          "Most business applications use a **relational database**. It keeps information in [[table|tables]] and records how those tables are related.",
        ],
      },
      {
        kind: "example",
        title: "A library",
        body: [
          "A small library could write every book on one sheet of paper. With ten books that works.",
          "With ten thousand books and three librarians writing at once, it does not. A database lets many people read and write at the same time, answers questions in milliseconds, and refuses entries that make no sense.",
        ],
      },
      { kind: "data", model: books, caption: "A database with one table. Click a row to select it, and double-click a value to change it." },
      {
        kind: "text",
        title: "Why not a spreadsheet?",
        body: [
          "A spreadsheet accepts anything: a word where a year should be, the same book twice, a loan for a member who does not exist. A database has **rules**, and it applies them to every change, no matter which program makes it.",
        ],
      },
    ],
    exercise: {
      mode: "data",
      task: "Add a book, then change its Title to **Dune**.",
      hint: "Choose Add above the table. Then double-click the new row’s Title, type Dune and press Enter.",
      start: books,
      done: (doc) => values(doc, "Book").length > 3 && values(doc, "Book").some((r) => String(r.Title).trim().toLowerCase() === "dune"),
      success: "That is all an application does when you press Save: it adds a row, or changes one.",
    },
    quiz: [
      {
        question: "What does a database do that a running program cannot do alone?",
        options: ["Show information on a screen", "Keep information after the program closes", "Do arithmetic"],
        answer: 1,
        why: "A program’s memory is emptied when it stops. The database keeps the information safely on disk.",
      },
      {
        question: "What does “relational” refer to?",
        options: ["The tables can be related to each other", "It is only for family trees", "It stores one big file"],
        answer: 0,
        why: "Information is split into tables, and the database knows how rows in one table belong to rows in another.",
      },
      {
        question: "Someone types “soon” where a date belongs. What does a database do?",
        options: ["Stores it anyway", "Guesses a date", "Refuses the change"],
        answer: 2,
        why: "Each column has a type. A value that does not fit is rejected, so bad data never gets in.",
      },
    ],
  },
  {
    id: "table",
    title: "What is a table?",
    summary: "One kind of thing, in rows and columns.",
    minutes: 4,
    sections: [
      {
        kind: "text",
        body: [
          "A [[table]] holds **one kind of thing**: customers, or orders, or books, but never a mixture.",
          "Each [[row]] is one of those things. Each [[column]] is one fact about it, and every row has the same columns.",
        ],
      },
      { kind: "data", model: customers, caption: "Four rows, so four customers. Three columns, so three facts about each." },
      {
        kind: "example",
        title: "A phone’s contact list",
        body: [
          "Your contacts are a table. Each person is a row. Name, number and email are the columns. If you do not know someone’s email, that cell is simply empty.",
        ],
      },
      {
        kind: "text",
        title: "Empty is a value too",
        body: [
          "Look at Lucia’s City. It shows [[null|NULL]], which means **“we do not know”** or “there is none”. That is different from the number 0 and from an empty piece of text.",
          "For each column you decide whether NULL is allowed. A name is usually required. A city may not be.",
        ],
      },
    ],
    exercise: {
      mode: "data",
      task: "One customer has no City. Give that customer one.",
      hint: "Look for the grey NULL. Double-click it, type any city and press Enter.",
      start: customers,
      done: (doc) => values(doc, "Customer").length >= 4 && values(doc, "Customer").every((r) => r.City !== null && String(r.City).trim() !== ""),
      success: "You changed one fact about one row. Nothing else in the table moved.",
    },
    quiz: [
      {
        question: "What is one row in a Customer table?",
        options: ["All customers", "One customer", "One fact, such as the city"],
        answer: 1,
        why: "A row is one thing. A column is one fact about every row.",
      },
      {
        question: "You want to store products as well. Where do they go?",
        options: ["In extra rows of Customer", "In extra columns of Customer", "In a table of their own"],
        answer: 2,
        why: "A table holds one kind of thing. A product has a price and a weight, and a customer has neither.",
      },
      {
        question: "What does NULL mean?",
        options: ["Zero", "No value", "An error"],
        answer: 1,
        why: "NULL says that there is no value. Zero is a value, and so is empty text.",
      },
    ],
  },
  {
    id: "model",
    title: "What is a model?",
    summary: "The table, as your code sees it.",
    minutes: 5,
    sections: [
      {
        kind: "text",
        body: [
          "Your code does not work with tables directly. It works with **objects**. A [[model]], also called an **entity**, is a class that describes one table.",
          "The class stands for the table, each property stands for a column, and each object stands for a row.",
        ],
      },
      { kind: "diagram", model: product, caption: "The Product model. Its columns become properties of a class.", height: 220 },
      { kind: "code", model: product, target: "efcore", file: "Product.cs", caption: "The same model as a C# class. Click a marked line to see what it does." },
      {
        kind: "text",
        title: "Who translates?",
        body: [
          "An [[orm|ORM]] does. When you save a Product object, it writes an INSERT statement. When you ask for products, it runs a SELECT and turns the rows back into objects.",
          "EF Core does this for C#. TypeORM and Prisma do it for TypeScript.",
        ],
      },
      {
        kind: "example",
        title: "A form and a filing cabinet",
        body: [
          "The model is the blank form. It says what may be filled in. The table is the drawer that holds the completed forms. Change the form, and the drawer has to change too. That change is called a [[migration]].",
        ],
      },
    ],
    exercise: {
      mode: "model",
      task: "Give Product a new column called **Price**, with the type **decimal**.",
      hint: "Click the Product card, then Add column. Type Price as the name and choose decimal as the type.",
      start: product,
      done: (doc) => Boolean(model(doc, "Product")?.attributes.some((a) => a.name.trim().toLowerCase() === "price" && a.type === "decimal")),
      success: "The class now has a Price property, and the table has a Price column. Decimal is the right type for money, because it never rounds cents away.",
    },
    quiz: [
      {
        question: "A model describes a table. What is one object of that model?",
        options: ["One column", "One row", "The whole database"],
        answer: 1,
        why: "The class is the table, a property is a column, and an object is a row.",
      },
      {
        question: "What does an ORM do?",
        options: ["Draws diagrams", "Makes the database faster", "Translates between objects and rows"],
        answer: 2,
        why: "It writes the SQL for you and turns the results into objects.",
      },
      {
        question: "Which type suits a price?",
        options: ["decimal", "string", "boolean"],
        answer: 0,
        why: "Decimal stores exact amounts. Text cannot be added up, and floating-point numbers can lose cents.",
      },
    ],
  },
  {
    id: "primary-key",
    title: "What is a primary key?",
    summary: "How a row says “this one, and no other”.",
    minutes: 5,
    sections: [
      {
        kind: "text",
        body: [
          "Two students can both be called Omar. To point at one of them, every row needs something that belongs to it alone. That is the [[primary-key|primary key]].",
          "It has three rules. It is **never empty**, **never repeated**, and it **should never change**.",
        ],
      },
      {
        kind: "example",
        title: "A passport number",
        body: [
          "Many people share your name and even your birthday. Nobody shares your passport number. An office asks for the number, not the name, because the number can mean only one person.",
        ],
      },
      {
        kind: "data",
        model: company,
        caption: "Every table has its own Id. Department 1 and Employee 1 are different things, because they are in different tables.",
      },
      {
        kind: "text",
        title: "Why not use the name or the email?",
        body: [
          "Names repeat, and email addresses change. If other tables pointed to an email, changing it would break them. A plain number or a UUID that means nothing never needs to change.",
          "The database usually creates the value for you when a row is added.",
        ],
      },
    ],
    exercise: {
      mode: "data",
      task: "Two rows share the Id **2**, so the database cannot tell them apart. Repair the table without deleting anyone.",
      hint: "Double-click one of the two 2s and type a number that no other row uses, such as 4.",
      start: repeatedKeys,
      done: (doc) => values(doc, "Student").length >= 4 && allValid(doc),
      success: "Every row can be pointed at again. A real database would never have let the second 2 in.",
    },
    quiz: [
      {
        question: "Which of these can be a primary key value?",
        options: ["NULL", "A value another row already has", "A number no other row has"],
        answer: 2,
        why: "A primary key is never empty and never repeated.",
      },
      {
        question: "Why is an email address a poor primary key?",
        options: ["It is too long to store", "People change it, and other tables point to it", "It contains an @ sign"],
        answer: 1,
        why: "When a key changes, everything that points to it has to change as well.",
      },
      {
        question: "Department and Employee both have a row with Id 1. Is that a problem?",
        options: ["No, a key only has to be unique in its own table", "Yes, ids must be unique in the whole database"],
        answer: 0,
        why: "“Employee 1” and “Department 1” are clear, because the table is part of the question.",
      },
    ],
  },
  {
    id: "foreign-key",
    title: "What is a foreign key?",
    summary: "One column that points to a row somewhere else.",
    minutes: 6,
    sections: [
      {
        kind: "text",
        body: [
          "Ada works in Engineering. How does the database know? Ada’s row has a `DepartmentId` of **1**, and Engineering’s `Id` is **1**. That is all there is to it.",
          "`DepartmentId` is a [[foreign-key|foreign key]]: a column that stores the [[primary-key|primary key]] of a row in another table.",
        ],
      },
      {
        kind: "data",
        model: company,
        caption:
          "Click Ada. A line joins her to her department, and the two matching values are coloured. Then click Engineering, and follow it the other way.",
      },
      {
        kind: "example",
        title: "A coat check",
        body: [
          "You hand over your coat and get a ticket with the number 27. The ticket is not the coat. It says where the coat is. A foreign key is that ticket.",
        ],
      },
      {
        kind: "text",
        title: "The database checks it",
        body: [
          "Once a column is declared a foreign key, the database refuses a value that matches nothing. You cannot put someone in department 9 if there is no department 9.",
          "This promise is called [[integrity|referential integrity]]: no pointer ever leads nowhere.",
        ],
      },
    ],
    exercise: {
      mode: "data",
      task: "Move **Ada** from Engineering to **Finance**. You only need to change one value.",
      hint: "Double-click Ada’s DepartmentId and choose Finance.",
      start: company,
      done: (doc) => allValid(doc) && values(doc, "Employee").some((r) => r.Name === "Ada" && r.DepartmentId === 2),
      success: "One number changed, and Ada has moved. Neither department was touched.",
    },
    quiz: [
      {
        question: "What does a foreign key store?",
        options: ["A copy of the related row", "The key of the related row", "The name of the related table"],
        answer: 1,
        why: "It stores only the key. Everything else is looked up when it is needed.",
      },
      {
        question: "An employee’s DepartmentId is 2. Where do you look for the department’s name?",
        options: ["In Employee, in the row with Id 2", "In Department, in the row with Id 2", "In Department, in the second column"],
        answer: 1,
        why: "The foreign key holds a key of Department, so that is where to look.",
      },
      {
        question: "Can two employees have the same DepartmentId?",
        options: ["Yes, they work in the same department", "No, keys must be unique"],
        answer: 0,
        why: "The primary key it points to is unique. The foreign key itself may repeat, and that is what makes “many” possible.",
      },
    ],
  },
  {
    id: "relationships",
    title: "Understanding relationships",
    summary: "Two questions that settle every design.",
    minutes: 6,
    sections: [
      {
        kind: "text",
        body: [
          "A **relationship** says how rows of two tables belong together. To find the right kind, ask two questions, one from each side:",
          "**1.** Can one A have many Bs?",
          "**2.** Can one B have many As?",
        ],
      },
      {
        kind: "text",
        title: "What the answers mean",
        body: [
          "No and no: **one-to-one**. One citizen, one passport.",
          "Yes and no: **one-to-many**. One department, many employees.",
          "Yes and yes: **many-to-many**. Many students, many courses.",
          "This “how many” is called [[cardinality]].",
        ],
      },
      { kind: "diagram", model: company, caption: "The fork stands at the “many” end, and the bars at the “one” end. Click the 1:N label.", height: 300 },
      {
        kind: "text",
        title: "Required or optional",
        body: [
          "There is one more question. **May the link be missing?** If every employee must have a department, the foreign key may not be empty, and the relationship is **required**. If a new employee can wait for one, the foreign key may be [[null|NULL]], and it is **optional**.",
        ],
      },
      {
        kind: "example",
        title: "Ask it out loud",
        body: [
          "“Can one order have many customers?” No. “Can one customer have many orders?” I hope so! That makes it one-to-many, with the customer on the “one” side. Saying it as a sentence catches most design mistakes before they are built.",
        ],
      },
    ],
    exercise: {
      mode: "data",
      task: "Ravi points to a department that does not exist. Repair the link.",
      hint: "Double-click the red DepartmentId and choose a department from the list.",
      start: lostEmployee,
      done: (doc) => values(doc, "Employee").length >= 3 && allValid(doc),
      success: "Every employee leads to a real department again. The database enforces exactly this rule.",
    },
    quiz: [
      {
        question: "One author writes many books, and a book can have several authors. Which kind is it?",
        options: ["One-to-one", "One-to-many", "Many-to-many"],
        answer: 2,
        why: "Both questions are answered with yes, so it is many-to-many.",
      },
      {
        question: "One country has one capital, and a capital belongs to one country. Which kind is it?",
        options: ["One-to-one", "One-to-many", "Many-to-many"],
        answer: 0,
        why: "Both questions are answered with no.",
      },
      {
        question: "What makes a relationship optional?",
        options: ["The parent table is empty", "The foreign key may be NULL", "There is no primary key"],
        answer: 1,
        why: "An empty foreign key means “not linked to anything”. If the column allows it, the link is optional.",
      },
    ],
  },
]
