import { buildExample, type ExampleSpec } from "../../engine/examples/dsl"
import type { Cell, ProjectDoc } from "../../engine/types"

type Rows = Record<string, Cell[][]>

/** A small model with fixed records, so that lesson text can name them. */
function lessonModel(spec: ExampleSpec, rows: Rows, positions: ProjectDoc["positions"] = {}): () => ProjectDoc {
  return () => {
    const doc = buildExample(spec)
    const records = Object.fromEntries(
      Object.entries(rows).map(([name, list]) => {
        const { attributes } = doc.entities.find((e) => e.name === name)!
        return [name, list.map((cells, i) => ({ id: `${name}-${i + 1}`, values: Object.fromEntries(attributes.map((a, c) => [a.id, cells[c] ?? null])) }))]
      }),
    )
    return { ...doc, records, positions }
  }
}

const DEPARTMENT = { columns: ["Id int pk", "Name string(80)"] }
const EMPLOYEE = { columns: ["Id int pk", "Name string(100)", "DepartmentId int"] }
const DEPARTMENTS: Cell[][] = [
  [1, "Engineering"],
  [2, "Finance"],
  [3, "Marketing"],
]
const EMPLOYEES: Cell[][] = [
  [1, "Ada", 1],
  [2, "Ravi", 2],
  [3, "Mei", 1],
  [4, "Tom", 1],
]
const works = { from: "Department", type: "one-to-many" as const, to: "Employee", fk: ["DepartmentId"] }

export const books = lessonModel(
  { models: { Book: { columns: ["Id int pk", "Title string(120)", "Author string(100)", "Year int"] } }, links: [] },
  {
    Book: [
      [1, "Things Fall Apart", "Chinua Achebe", 1958],
      [2, "Beloved", "Toni Morrison", 1987],
      [3, "Kokoro", "Natsume Soseki", 1914],
    ],
  },
)

export const customers = lessonModel(
  { models: { Customer: { columns: ["Id int pk", "Name string(100)", "City string(80) null"] } }, links: [] },
  {
    Customer: [
      [1, "Amina", "Lagos"],
      [2, "Jonas", "Oslo"],
      [3, "Lucia", null],
      [4, "Kenji", "Osaka"],
    ],
  },
)

export const product = lessonModel(
  { models: { Product: { columns: ["Id int pk", "Name string(120)"] } }, links: [] },
  {
    Product: [
      [1, "Desk lamp"],
      [2, "Notebook"],
    ],
  },
)

export const repeatedKeys = lessonModel(
  { models: { Student: { columns: ["Id int pk", "Name string(100)"] } }, links: [] },
  {
    Student: [
      [1, "Maria"],
      [2, "Omar"],
      [2, "Omar"],
      [3, "Yuki"],
    ],
  },
)

export const company = lessonModel({ models: { Department: DEPARTMENT, Employee: EMPLOYEE }, links: [works] }, { Department: DEPARTMENTS, Employee: EMPLOYEES })

export const lostEmployee = lessonModel(
  { models: { Department: DEPARTMENT, Employee: EMPLOYEE }, links: [works] },
  {
    Department: DEPARTMENTS,
    Employee: [
      [1, "Ada", 1],
      [2, "Ravi", 9],
      [3, "Mei", 1],
    ],
  },
)

export const apart = lessonModel({ models: { Department: DEPARTMENT, Employee: { columns: ["Id int pk", "Name string(100)"] } }, links: [] }, {})

export const passports = lessonModel(
  {
    models: { Citizen: { columns: ["Id int pk", "Name string(100)"] }, Passport: { columns: ["Id int pk", "Number string(20)", "CitizenId int unique"] } },
    links: [{ from: "Citizen", type: "one-to-one", to: "Passport", fk: ["CitizenId"], onDelete: "cascade" }],
  },
  {
    Citizen: [
      [1, "Amina"],
      [2, "Jonas"],
      [3, "Lucia"],
    ],
    Passport: [
      [1, "A1029", 1],
      [2, "N8841", 2],
    ],
  },
)

/** The one-to-one is claimed, but nothing in the table enforces it. */
export const looseDesk = (): ProjectDoc => {
  const doc = lessonModel(
    {
      models: { Employee: { columns: ["Id int pk", "Name string(100)"] }, Desk: { columns: ["Id int pk", "Room string(20)", "EmployeeId int unique"] } },
      links: [{ from: "Employee", type: "one-to-one", to: "Desk", fk: ["EmployeeId"] }],
    },
    {
      Employee: [
        [1, "Ada"],
        [2, "Ravi"],
      ],
      Desk: [
        [1, "2.14", 1],
        [2, "2.15", 2],
      ],
    },
  )()
  return { ...doc, entities: doc.entities.map((e) => ({ ...e, attributes: e.attributes.map((a) => (a.name === "EmployeeId" ? { ...a, unique: false } : a)) })) }
}

const CUSTOMER = { columns: ["Id int pk", "Name string(100)"] }
const ORDER = { columns: ["Id int pk", "OrderedOn date", "CustomerId int"] }
export const orders = lessonModel(
  { models: { Customer: CUSTOMER, Order: ORDER }, links: [{ from: "Order", type: "many-to-one", to: "Customer", fk: ["CustomerId"] }] },
  {
    Customer: [
      [1, "Amina"],
      [2, "Jonas"],
      [3, "Lucia"],
    ],
    Order: [
      [1, "2026-03-02", 1],
      [2, "2026-03-05", 1],
      [3, "2026-03-09", 2],
    ],
  },
)

export const ordersApart = lessonModel({ models: { Order: { columns: ["Id int pk", "OrderedOn date"] }, Customer: CUSTOMER }, links: [] }, {})

export const school = lessonModel(
  {
    models: {
      Student: { columns: ["Id int pk", "Name string(100)"] },
      Enrollment: { columns: ["StudentId int pk", "CourseId int pk"] },
      Course: { columns: ["Id int pk", "Title string(120)"] },
    },
    links: [
      { from: "Student", type: "one-to-many", to: "Enrollment", fk: ["StudentId"], onDelete: "cascade" },
      { from: "Course", type: "one-to-many", to: "Enrollment", fk: ["CourseId"], onDelete: "cascade" },
    ],
  },
  {
    Student: [
      [1, "Maria"],
      [2, "Omar"],
      [3, "Yuki"],
    ],
    Course: [
      [1, "Biology"],
      [2, "History"],
      [3, "Music"],
    ],
    Enrollment: [
      [1, 1],
      [1, 2],
      [2, 2],
      [3, 3],
    ],
  },
  { Student: { x: 0, y: 0 }, Enrollment: { x: 380, y: 100 }, Course: { x: 760, y: 0 } },
)

export const schoolApart = lessonModel(
  { models: { Student: { columns: ["Id int pk", "Name string(100)"] }, Course: { columns: ["Id int pk", "Title string(120)"] } }, links: [] },
  {},
)

export const managers = lessonModel(
  {
    models: { Employee: { columns: ["Id int pk", "Name string(100)", "ManagerId int null"] } },
    links: [{ from: "Employee", type: "one-to-many", to: "Employee", fk: ["ManagerId"], onDelete: "set-null" }],
  },
  {
    Employee: [
      [1, "Grace", null],
      [2, "Ada", 1],
      [3, "Ravi", 1],
      [4, "Mei", 2],
    ],
  },
)

export const noManagers = lessonModel({ models: { Employee: { columns: ["Id int pk", "Name string(100)"] } }, links: [] }, {})

export const blogApart = lessonModel(
  { models: { User: { columns: ["Id int pk", "Name string(100)"] }, Post: { columns: ["Id int pk", "Title string(160)"] } }, links: [] },
  {},
)

/** The customer’s details are repeated on every order. */
export const repeatedFacts = lessonModel(
  { models: { Order: { columns: ["Id int pk", "OrderedOn date", "CustomerName string(100)", "CustomerCity string(80)"] } }, links: [] },
  {
    Order: [
      [1, "2026-03-02", "Amina", "Lagos"],
      [2, "2026-03-05", "Amina", "Abuja"],
      [3, "2026-03-09", "Jonas", "Oslo"],
    ],
  },
)

export const splitOrders = lessonModel(
  {
    models: {
      Order: { columns: ["Id int pk", "OrderedOn date", "CustomerName string(100)", "CustomerCity string(80)"] },
      Customer: { columns: ["Id int pk", "Name string(100)", "City string(80)"] },
    },
    links: [],
  },
  {},
)

export const cascadeShop = lessonModel(
  {
    models: { Customer: CUSTOMER, Order: ORDER, OrderLine: { columns: ["Id int pk", "Item string(80)", "OrderId int"] } },
    links: [
      { from: "Customer", type: "one-to-many", to: "Order", fk: ["CustomerId"] },
      { from: "Order", type: "one-to-many", to: "OrderLine", fk: ["OrderId"], onDelete: "cascade" },
    ],
  },
  {
    Customer: [
      [1, "Amina"],
      [2, "Jonas"],
      [3, "Lucia"],
    ],
    Order: [
      [1, "2026-03-02", 1],
      [2, "2026-03-05", 2],
    ],
    OrderLine: [
      [1, "Desk lamp", 1],
      [2, "Notebook", 1],
      [3, "Pen", 2],
    ],
  },
)

export const closingDepartment = lessonModel(
  { models: { Department: DEPARTMENT, Employee: EMPLOYEE }, links: [works] },
  {
    Department: [
      [1, "Engineering"],
      [2, "Archive"],
    ],
    Employee: [
      [1, "Ada", 1],
      [2, "Ravi", 2],
      [3, "Mei", 2],
    ],
  },
)
