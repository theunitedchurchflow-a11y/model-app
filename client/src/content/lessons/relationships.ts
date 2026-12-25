import { hasColumn, linkBetween, manyBetween, model } from "./checks"
import { apart, company, looseDesk, managers, noManagers, orders, ordersApart, passports, school, schoolApart } from "./models"
import { isRequired, relationshipType } from "../../engine/model"
import type { Lesson } from "./types"

export const RELATIONSHIPS: Lesson[] = [
  {
    id: "one-to-one",
    title: "One-to-One",
    summary: "One of these for one of those.",
    minutes: 5,
    sections: [
      {
        kind: "text",
        body: [
          "In a **one-to-one** relationship, a row on each side is linked to at most one row on the other. A citizen has one passport, and a passport belongs to one citizen.",
        ],
      },
      { kind: "data", model: passports, caption: "Click a citizen. Lucia has no passport yet, and that is allowed: “one” here means “at most one”." },
      {
        kind: "text",
        title: "What makes it “one”",
        body: [
          "The passport holds the foreign key `CitizenId`, like any other foreign key. One thing is different: the column is [[unique]]. No two passports may name the same citizen.",
          "**Take the unique rule away and this becomes one-to-many.** Nothing else separates the two.",
        ],
      },
      {
        kind: "text",
        title: "Which side holds the key?",
        body: [
          "Put it on the side that **cannot exist without the other**. A citizen can live without a passport, but a passport without a citizen makes no sense. So the passport points to the citizen.",
        ],
      },
      {
        kind: "example",
        title: "When to use it",
        body: [
          "Often one table would do. Split it when some details are optional, private or rarely needed: a user and their settings, an employee and their salary record, an order and its payment.",
        ],
      },
    ],
    exercise: {
      mode: "model",
      task: "Each employee should have one desk, but nothing stops two desks from naming the same employee. Add the missing rule to **Desk**.",
      hint: "Click the Desk card and switch on Unique for EmployeeId.",
      start: looseDesk,
      done: (doc) =>
        Boolean(model(doc, "Desk")?.attributes.some((a) => a.name === "EmployeeId" && a.unique)) && linkBetween(doc, "Employee", "Desk")?.kind === "one-to-one",
      success: "Now the database itself guarantees “one”. No program can break the rule by mistake.",
    },
    quiz: [
      {
        question: "What turns a one-to-many into a one-to-one?",
        options: ["A second foreign key", "A unique rule on the foreign key", "A longer column name"],
        answer: 1,
        why: "If a value may appear only once, only one child can point to each parent.",
      },
      {
        question: "User and UserSettings are one-to-one. Where does the foreign key go?",
        options: ["In UserSettings", "In User", "In both"],
        answer: 0,
        why: "Settings cannot exist without their user, so they hold the pointer.",
      },
      {
        question: "Does every citizen need a passport?",
        options: ["Yes, one means exactly one", "No, the side without the key may have none"],
        answer: 1,
        why: "The foreign key is in Passport. Nothing in Citizen says that a passport must exist.",
      },
    ],
  },
  {
    id: "one-to-many",
    title: "One-to-Many",
    summary: "The relationship you will use most.",
    minutes: 6,
    sections: [
      {
        kind: "text",
        body: [
          "In a **one-to-many** relationship, one row is linked to any number of rows in another table. One department has many employees. Each employee has one department.",
        ],
      },
      {
        kind: "diagram",
        model: company,
        caption: "The fork marks the many side. The key icon is a primary key and the link icon is a foreign key.",
        height: 300,
      },
      {
        kind: "text",
        title: "The foreign key goes on the many side",
        body: [
          "Imagine storing it on the department. You would need a column for each employee: `Employee1Id`, `Employee2Id`, `Employee3Id`… How many are enough?",
          "Now turn it round. Each employee has **one** department, and one value fits in one column. That is why it is always the many side that holds the key.",
        ],
      },
      { kind: "data", model: company, caption: "Click Engineering: three employees light up. Click Marketing: none do. “Many” includes zero." },
      { kind: "steps", model: company, caption: "The same relationship in nine short steps. You get these for every relationship you draw." },
    ],
    exercise: {
      mode: "model",
      task: "Connect the models so that **one department has many employees**.",
      hint: "Drag from the small dot beside Department’s Id onto Employee, or choose Connect. Pick “One department has many employees”.",
      start: apart,
      done: (doc) => linkBetween(doc, "Department", "Employee")?.kind === "one-to-many",
      success: "Look at Employee: it has a new DepartmentId column. That one column is the whole relationship.",
    },
    quiz: [
      {
        question: "One customer has many orders. Which table holds the foreign key?",
        options: ["Customer", "Order", "A third table"],
        answer: 1,
        why: "It belongs on the many side. Each order has one customer, and that fits in one column.",
      },
      { question: "Can a department have no employees at all?", options: ["Yes", "No"], answer: 0, why: "“Many” means any number, and zero is a number." },
      {
        question: "Why not put EmployeeId in Department?",
        options: ["It could remember only one employee", "Ids are not allowed there", "It would be slower"],
        answer: 0,
        why: "One column holds one value, so every other employee would be lost.",
      },
    ],
  },
  {
    id: "many-to-one",
    title: "Many-to-One",
    summary: "The same link, seen from the other side.",
    minutes: 4,
    sections: [
      {
        kind: "text",
        body: [
          "Stand at Customer, and you say “one customer has **many** orders”. Walk over to Order, and you say “many orders belong to **one** customer”.",
          "You did not change anything except where you stand. **Many-to-one is one-to-many, read backwards.** The tables and the foreign key are identical.",
        ],
      },
      {
        kind: "data",
        model: orders,
        caption: "Click an order: it leads to one customer. Click Amina: she leads to two orders. It is the same line both times.",
      },
      {
        kind: "example",
        title: "A mother and her children",
        body: ["“She has three children” and “they have the same mother” describe one family. Which sentence you choose depends on who you are talking about."],
      },
      {
        kind: "text",
        title: "Why it has a name of its own",
        body: [
          "Because code has a side too. In the Order class you write `order.Customer`, a single object. In the Customer class you write `customer.Orders`, a list. ORMs have a word for each: TypeORM calls them `@ManyToOne` and `@OneToMany`.",
        ],
      },
      { kind: "code", model: orders, target: "typeorm", file: "Order.ts", caption: "The Order side, in TypeORM. The decorator is named from where you stand." },
    ],
    exercise: {
      mode: "model",
      task: "Connect the models, starting from the order: **many orders belong to one customer**.",
      hint: "Choose Connect. Set From to Order and To to Customer, then pick “Many orders belong to one customer”.",
      start: ordersApart,
      done: (doc) => {
        const link = linkBetween(doc, "Customer", "Order")
        return link !== undefined && relationshipType(link) === "many-to-one"
      },
      success: "The foreign key went into Order, exactly as it would have from the other side.",
    },
    quiz: [
      {
        question: "Employee to Department is many-to-one. What is Department to Employee?",
        options: ["One-to-many", "Many-to-many", "One-to-one"],
        answer: 0,
        why: "It is the same relationship, read from the other end.",
      },
      {
        question: "Where is the foreign key in a many-to-one from Order to Customer?",
        options: ["In Customer", "In Order", "It moves depending on the direction"],
        answer: 1,
        why: "Reading it differently moves nothing. The key stays on the many side.",
      },
      {
        question: "In the Order class, what does the Customer property hold?",
        options: ["A list of customers", "One customer"],
        answer: 1,
        why: "Each order has one customer, so it is a single object.",
      },
    ],
  },
  {
    id: "many-to-many",
    title: "Many-to-Many",
    summary: "When both sides can have many, a third table helps.",
    minutes: 7,
    sections: [
      {
        kind: "text",
        body: [
          "Maria takes Biology and History. History is taken by Maria and Omar. **Both sides can have many**, so this is a **many-to-many** relationship.",
          "Where should the foreign key go? In Student, there is room for only one course. In Course, there is room for only one student. Neither works.",
        ],
      },
      {
        kind: "text",
        title: "The junction table",
        body: [
          "The answer is a table in between, called a [[junction|junction table]]. Each of its rows says one thing: **this student takes this course**.",
          "It has two foreign keys, one to each side. So a many-to-many is really **two one-to-many relationships** that meet in the middle.",
        ],
      },
      { kind: "diagram", model: school, caption: "The dashed line is how people say it. The two solid lines are how it is stored.", height: 360 },
      { kind: "data", model: school, caption: "Click Maria. The lines go to the junction first, and from there to her courses." },
      {
        kind: "example",
        title: "A guest list",
        body: [
          "People go to many parties, and parties have many guests. The invitations are the junction: each one names one person and one party. An invitation can also carry facts of its own, such as “bringing cake”.",
        ],
      },
      {
        kind: "text",
        title: "Never twice",
        body: [
          "Maria cannot take Biology twice. Making **both foreign keys together** the primary key, a [[composite-key|composite key]], lets the database refuse the repeat.",
        ],
      },
    ],
    exercise: {
      mode: "model",
      task: "Connect the models so that **many students have many courses**.",
      hint: "Choose Connect and pick “Many students have many courses”. Watch what is created between them.",
      start: schoolApart,
      done: (doc) => manyBetween(doc, "Student", "Course"),
      success: "You asked for one relationship and got a table with two foreign keys. That is what many-to-many is.",
    },
    quiz: [
      {
        question: "What does one row of a junction table mean?",
        options: ["One student", "One course", "One link between a student and a course"],
        answer: 2,
        why: "Each row joins exactly one record from each side.",
      },
      { question: "How many foreign keys does a junction table need?", options: ["One", "Two", "None"], answer: 1, why: "One points to each side." },
      {
        question: "You want to store each student’s grade for a course. Where does it go?",
        options: ["In Student", "In Course", "In the junction table"],
        answer: 2,
        why: "The grade belongs to the pair. A student has a different one for each course.",
      },
      {
        question: "How do you take a student off a course?",
        options: ["Delete the student", "Delete the junction row", "Delete the course"],
        answer: 1,
        why: "The link is the row in the middle. Both records stay.",
      },
    ],
  },
  {
    id: "self-referencing",
    title: "Self-Referencing",
    summary: "When a table points to itself.",
    minutes: 5,
    sections: [
      {
        kind: "text",
        body: [
          "Grace manages Ada and Ravi. Grace is also an employee. Would you make a Manager table? Then a manager who is managed by someone would have to be in both.",
          "Instead, let Employee point to **Employee**. The column `ManagerId` stores the `Id` of another row in the same table.",
        ],
      },
      { kind: "diagram", model: managers, caption: "The line leaves the table and comes back to it.", height: 260 },
      { kind: "data", model: managers, caption: "Click Ada. She has a manager above her and someone below her, all in one table." },
      {
        kind: "text",
        title: "Somebody is at the top",
        body: [
          "Grace has no manager, so her `ManagerId` is [[null|NULL]]. The link **has to be optional**. If it were required, you could never add the first employee, because there would be nobody to point to.",
        ],
      },
      {
        kind: "example",
        title: "You have seen these",
        body: [
          "Folders inside folders. Comments that reply to comments. Categories with subcategories. Whenever something contains more of its own kind, a table points to itself.",
        ],
      },
    ],
    exercise: {
      mode: "model",
      task: "Let an employee have a manager who is also an employee. Connect **Employee to itself**, with the role **Manager**, and leave it optional.",
      hint: "Choose Connect, with Employee on both sides. Pick “One employee has many employees”, type Manager as the role, and leave Required off.",
      start: noManagers,
      done: (doc) => {
        const link = linkBetween(doc, "Employee", "Employee")
        return link !== undefined && !isRequired(doc, link) && hasColumn(doc, "Employee", "ManagerId")
      },
      success: "ManagerId points back to Employee.Id. The role gave the column a name that says what it means.",
    },
    quiz: [
      {
        question: "What does ManagerId hold?",
        options: ["The manager’s name", "The Id of another employee", "The Id of a Manager table"],
        answer: 1,
        why: "The manager is a row in the same table, so it holds that row’s Id.",
      },
      {
        question: "Why must ManagerId allow NULL?",
        options: ["The person at the top has no manager", "It makes queries faster", "Foreign keys always allow it"],
        answer: 0,
        why: "Someone is first. A required link would make it impossible to add them.",
      },
      {
        question: "Which of these is self-referencing?",
        options: ["An order and its customer", "A comment and the comment it replies to", "A student and a course"],
        answer: 1,
        why: "Both ends are comments, so the table points to itself.",
      },
    ],
  },
]
