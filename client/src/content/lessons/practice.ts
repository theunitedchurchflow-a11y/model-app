import { allValid, hasColumn, linkBetween, model, values } from "./checks"
import { blogApart, cascadeShop, closingDepartment, company, orders, repeatedFacts, splitOrders } from "./models"
import type { Lesson } from "./types"

export const PRACTICE: Lesson[] = [
  {
    id: "navigation-properties",
    title: "Navigation properties",
    summary: "Walking from one object to another in code.",
    minutes: 6,
    sections: [
      {
        kind: "text",
        body: [
          "In the database, Ada’s row holds a number: `DepartmentId = 1`. In code you would rather write `employee.Department.Name`.",
          "A [[navigation|navigation property]] makes that possible. It is a property that holds the **related object** instead of its key.",
        ],
      },
      {
        kind: "code",
        model: company,
        target: "efcore",
        file: "Employee.cs",
        caption: "Two properties for one relationship: the key, which is a column, and the object, which is not.",
      },
      {
        kind: "text",
        title: "One on each side",
        body: [
          "The many side gets a **reference**: one `Department`. The one side gets a **collection**: a list of `Employees`.",
          "The collection is not stored anywhere. The ORM fills it by looking for employees whose foreign key matches.",
        ],
      },
      { kind: "code", model: company, target: "efcore", file: "Department.cs", caption: "The other side. No new column appears in the Department table." },
      {
        kind: "example",
        title: "An address and a door",
        body: [
          "The foreign key is an address written on paper. The navigation property is the door itself: you open it and you are there. The ORM does the walking.",
        ],
      },
      {
        kind: "text",
        title: "Names come from the column",
        body: [
          "`DepartmentId` gives `Department`. `AuthorId` gives `Author`, even when it points to a User. That is why a good foreign key name matters: it becomes the word you use in code.",
        ],
      },
    ],
    exercise: {
      mode: "model",
      task: "A post is written by a user. Connect **one user to many posts**, with the role **Author**, so that code can say `post.Author`.",
      hint: "Choose Connect, from User to Post. Pick “One user has many posts” and type Author as the role.",
      start: blogApart,
      done: (doc) => linkBetween(doc, "User", "Post") !== undefined && hasColumn(doc, "Post", "AuthorId"),
      success: "The column is AuthorId, so the navigation property is Author. “post.Author” says more than “post.User”.",
    },
    quiz: [
      {
        question: "Is a navigation property a column?",
        options: ["Yes", "No"],
        answer: 1,
        why: "Only the foreign key is stored. The navigation property exists in code.",
      },
      {
        question: "What type is department.Employees?",
        options: ["One employee", "A collection of employees", "A number"],
        answer: 1,
        why: "One department can have many employees, so it is a list.",
      },
      {
        question: "You set employee.Department to another department and save. What changes in the database?",
        options: ["DepartmentId in the employee’s row", "The department’s row", "Both rows"],
        answer: 0,
        why: "The ORM turns the object back into a key and updates that one column.",
      },
    ],
  },
  {
    id: "loading",
    title: "Eager and lazy loading",
    summary: "When related records are fetched, and what it costs.",
    minutes: 7,
    sections: [
      {
        kind: "text",
        body: [
          "You load a customer. Are the orders loaded too? **Usually not.** An ORM fetches only what you ask for, because following every relationship could load half the database.",
        ],
      },
      {
        kind: "text",
        title: "Two ways to get them",
        body: [
          "[[eager|**Eager loading**]] asks for everything at once: “customers, **with** their orders”. In EF Core that is `.Include(c => c.Orders)`.",
          "[[lazy|**Lazy loading**]] waits. The orders are fetched at the moment your code first touches `customer.Orders`.",
        ],
      },
      { kind: "query", model: orders, caption: "Choose Eager loading to see the queries an ORM can run and the objects you get back. Then compare the joins." },
      {
        kind: "example",
        title: "Shopping",
        body: [
          "Eager loading is writing a list and going to the shop once. Lazy loading is going back for each item as you notice it is missing. One missing item is fine. Fifty is a long afternoon.",
        ],
      },
      {
        kind: "text",
        title: "The trap: N + 1 queries",
        body: [
          "Load 100 customers, then loop over them and read `customer.Orders`. With lazy loading that is 1 query for the customers and **100 more** for the orders.",
          "It is quick with test data and slow with real data. When you know you need the related records, load them eagerly.",
        ],
      },
    ],
    exercise: {
      mode: "data",
      task: "Lucia has no orders, so eager loading returns an empty list for her. Give **Lucia** an order.",
      hint: "Add an order, then double-click its CustomerId and choose Lucia.",
      start: orders,
      done: (doc) => allValid(doc) && values(doc, "Order").some((r) => r.CustomerId === 3) && values(doc, "Customer").some((r) => r.Id === 3),
      success: "Lucia now has an order of her own. With LEFT JOIN she was always in the result. Now INNER JOIN finds her too.",
    },
    quiz: [
      {
        question: "You load an employee without Include and read employee.Department. What do you usually get?",
        options: ["The department", "Nothing, because it was not loaded", "An error from the database"],
        answer: 1,
        why: "Without eager or lazy loading, the ORM leaves the property empty.",
      },
      {
        question: "Which causes N + 1 queries?",
        options: ["Lazy loading inside a loop", "Eager loading", "A primary key"],
        answer: 0,
        why: "Each pass through the loop sends another query.",
      },
      {
        question: "You show a list of orders with the customer’s name on each line. What should you use?",
        options: ["Lazy loading", "Eager loading"],
        answer: 1,
        why: "You need every customer, so fetch them together.",
      },
    ],
  },
  {
    id: "normalization",
    title: "Normalization",
    summary: "Store every fact once.",
    minutes: 7,
    sections: [
      { kind: "data", model: repeatedFacts, caption: "Where does Amina live? This table gives two answers." },
      {
        kind: "text",
        body: [
          "Amina moved from Lagos to Abuja. Someone changed one order and missed the other. Now the database contradicts itself, and nobody can tell which row is right.",
          "The cause is that **one fact is stored in several places**. [[normalization|Normalization]] means arranging tables so that this cannot happen.",
        ],
      },
      {
        kind: "text",
        title: "The question to ask",
        body: [
          "For each column, ask: **is this a fact about this row?** The date is a fact about the order. The city is a fact about the customer. It belongs in a Customer table, and the order needs only a foreign key.",
        ],
      },
      { kind: "diagram", model: orders, caption: "The customer is stored once. Orders point to it.", height: 280 },
      {
        kind: "text",
        title: "The three normal forms, in plain words",
        body: [
          "**First:** one value in each cell. No lists such as “red, blue, green”.",
          "**Second:** when a key has two columns, every other column depends on both, not on just one of them.",
          "**Third:** columns depend on the key, and not on each other. A city that follows from the customer does not belong on the order.",
        ],
      },
      {
        kind: "example",
        title: "When a copy is right",
        body: [
          "An order line stores the price **paid**, even though Product has a price too. That is not repetition. The product’s price today and the price paid last March are two different facts.",
        ],
      },
    ],
    exercise: {
      mode: "model",
      task: "Remove the repetition. Connect **one customer to many orders**, then delete **CustomerName** and **CustomerCity** from Order.",
      hint: "Choose Connect, from Customer to Order. Then click Order and use the ⋯ menu of each column to delete it.",
      start: splitOrders,
      done: (doc) =>
        linkBetween(doc, "Customer", "Order") !== undefined &&
        Boolean(model(doc, "Order")) &&
        !hasColumn(doc, "Order", "CustomerName") &&
        !hasColumn(doc, "Order", "CustomerCity"),
      success: "The name and city are now stored once, in Customer. When Amina moves again, one row changes and every order is right.",
    },
    quiz: [
      {
        question: "What is the main danger of storing a fact twice?",
        options: ["It uses too much space", "The copies can disagree", "Queries stop working"],
        answer: 1,
        why: "Space is cheap. Not knowing which copy is true is expensive.",
      },
      {
        question: "A Book table has AuthorName and AuthorBirthday. What should you do?",
        options: ["Move them to an Author table and keep an AuthorId", "Join them into one column", "Leave it as it is"],
        answer: 0,
        why: "A birthday is a fact about the author, not about the book.",
      },
      {
        question: "An order line stores the price that was paid. Is this repetition?",
        options: ["Yes, use the product’s price", "No, it is a different fact from today’s price"],
        answer: 1,
        why: "If the product’s price changes, past orders must not.",
      },
    ],
  },
  {
    id: "deleting",
    title: "Cascade delete and referential integrity",
    summary: "What happens to the children when the parent goes.",
    minutes: 7,
    sections: [
      {
        kind: "text",
        body: [
          "Delete the Finance department, and Ravi’s `DepartmentId` points to nothing. A database never allows that. [[integrity|Referential integrity]] means **every foreign key leads to a real row, or is empty**.",
          "So before the delete, you have to decide what happens to the children.",
        ],
      },
      {
        kind: "text",
        title: "Three rules",
        body: [
          "[[restrict|**Restrict**]] refuses: “this department still has employees.” Nothing is lost by accident.",
          "[[cascade|**Cascade**]] deletes the children too. It suits children that mean nothing alone, such as the lines of an order.",
          "[[set-null|**Set null**]] keeps the children and empties their foreign key. It works only when the link is optional.",
        ],
      },
      {
        kind: "data",
        model: cascadeShop,
        caption: "Delete an order with the bin icon: its lines go too. Then try to delete Jonas, and read why the database refuses.",
      },
      {
        kind: "example",
        title: "A folder and an employee",
        body: [
          "Delete a folder, and you expect the files inside to go. That is cascade. Close a department, and you do not expect the people to be deleted. That is restrict or set null.",
        ],
      },
      {
        kind: "text",
        title: "Cascades can travel",
        body: [
          "If deleting A deletes B, and deleting B deletes C, one click can empty three tables. Before you choose cascade, follow the lines and see how far it reaches. RelateDB warns you when it reaches far.",
        ],
      },
    ],
    exercise: {
      mode: "data",
      task: "The **Archive** department is closing. Delete it **without losing any employees**.",
      hint: "The rule is restrict, so the delete is refused while anyone works there. Move those employees to Engineering first, then delete Archive.",
      start: closingDepartment,
      done: (doc) =>
        values(doc, "Department").length > 0 &&
        !values(doc, "Department").some((r) => r.Name === "Archive") &&
        ["Ada", "Ravi", "Mei"].every((n) => values(doc, "Employee").some((r) => r.Name === n)) &&
        allValid(doc),
      success: "You moved the people first and then closed the department. Restrict made sure you could not forget.",
    },
    quiz: [
      {
        question: "An order is deleted. What should happen to its lines?",
        options: ["Cascade: delete them too", "Set null: keep them without an order", "Nothing"],
        answer: 0,
        why: "A line without its order means nothing.",
      },
      {
        question: "When does set null not work?",
        options: ["When the foreign key is required", "When the parent has no children", "When there are too many rows"],
        answer: 0,
        why: "A required column may not be empty, so there is nothing to set.",
      },
      {
        question: "Which rule is the safest when you are unsure?",
        options: ["Cascade", "Restrict"],
        answer: 1,
        why: "It refuses and changes nothing. You can always relax it later, but deleted rows are gone.",
      },
      {
        question: "What does referential integrity promise?",
        options: ["Tables are never empty", "Every foreign key points to a real row or is empty", "Rows are never deleted"],
        answer: 1,
        why: "It says there are no pointers that lead nowhere. How that is kept depends on the delete rule.",
      },
    ],
  },
]
