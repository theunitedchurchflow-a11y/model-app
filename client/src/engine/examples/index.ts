import type { ProjectDoc } from "../types"
import { buildExample, type ExampleSpec } from "./dsl"

export interface Example {
  id: string
  name: string
  description: string
  /** What this project is good for learning. */
  teaches: string[]
  models: number
  build: () => ProjectDoc
}

const SCHOOL: ExampleSpec = {
  models: {
    Department: { about: "A subject area of the school.", columns: ["Id int pk", "Name string(80) unique"] },
    Teacher: { about: "Works in one department.", columns: ["Id int pk", "Name string(100)", "Email string(120) unique", "DepartmentId int"] },
    Course: { about: "Taught by one teacher, taken by many students.", columns: ["Id int pk", "Title string(120)", "Credits int", "TeacherId int null"] },
    Student: { columns: ["Id int pk", "Name string(100)", "Email string(120) unique"] },
    StudentCourse: {
      about: "Junction table: one row for each student on a course.",
      columns: ["StudentId int pk", "CourseId int pk", "EnrolledOn date", "Grade string(2) null"],
    },
  },
  links: [
    { from: "Department", type: "one-to-many", to: "Teacher", fk: ["DepartmentId"] },
    { from: "Teacher", type: "one-to-many", to: "Course", fk: ["TeacherId"], onDelete: "set-null" },
    { from: "Student", type: "one-to-many", to: "StudentCourse", fk: ["StudentId"], onDelete: "cascade" },
    { from: "Course", type: "one-to-many", to: "StudentCourse", fk: ["CourseId"], onDelete: "cascade" },
  ],
}

const ECOMMERCE: ExampleSpec = {
  models: {
    Customer: { columns: ["Id int pk", "Name string(100)", "Email string(120) unique"] },
    Order: { about: "Placed by one customer.", columns: ["Id int pk", "OrderedOn date", "Status string(20)", "CustomerId int"] },
    OrderItem: {
      about: "One product on one order, with the price paid at the time.",
      columns: ["Id int pk", "OrderId int", "ProductId int", "Quantity int", "UnitPrice decimal"],
      unique: [["OrderId", "ProductId"]],
    },
    Product: { columns: ["Id int pk", "Name string(120)", "Price decimal", "CategoryId int"] },
    Category: { about: "A category may sit inside another category.", columns: ["Id int pk", "Name string(80)", "ParentCategoryId int null"] },
    Payment: { about: "Each order is paid once.", columns: ["Id int pk", "Amount decimal", "Method string(30)", "PaidAt datetime", "OrderId int unique"] },
  },
  links: [
    { from: "Order", type: "many-to-one", to: "Customer", fk: ["CustomerId"] },
    { from: "Order", type: "one-to-many", to: "OrderItem", fk: ["OrderId"], onDelete: "cascade" },
    { from: "Product", type: "one-to-many", to: "OrderItem", fk: ["ProductId"] },
    { from: "Category", type: "one-to-many", to: "Product", fk: ["CategoryId"] },
    { from: "Category", type: "one-to-many", to: "Category", fk: ["ParentCategoryId"], onDelete: "set-null" },
    { from: "Order", type: "one-to-one", to: "Payment", fk: ["OrderId"], onDelete: "cascade" },
  ],
  junctions: ["OrderItem"],
}

const HOSPITAL: ExampleSpec = {
  models: {
    Patient: { columns: ["Id int pk", "Name string(100)", "DateOfBirth date"] },
    Doctor: { columns: ["Id int pk", "Name string(100)", "Specialty string(80)"] },
    Appointment: {
      about: "Connects a patient and a doctor at a time. A covering doctor is optional.",
      columns: ["Id int pk", "StartsAt datetime", "Status string(20)", "PatientId int", "DoctorId int", "CoveringDoctorId int null"],
    },
    Prescription: { about: "Written during at most one appointment.", columns: ["AppointmentId int pk", "Medicine string(120)", "Dosage string(80)"] },
  },
  links: [
    { from: "Patient", type: "one-to-many", to: "Appointment", fk: ["PatientId"] },
    { from: "Doctor", type: "one-to-many", to: "Appointment", fk: ["DoctorId"] },
    { from: "Doctor", type: "one-to-many", to: "Appointment", fk: ["CoveringDoctorId"], onDelete: "set-null" },
    { from: "Appointment", type: "one-to-one", to: "Prescription", fk: ["AppointmentId"], onDelete: "cascade" },
  ],
}

const COMPANY: ExampleSpec = {
  models: {
    Department: { columns: ["Id int pk", "Name string(80) unique"] },
    Role: { columns: ["Id int pk", "Title string(80)"] },
    Employee: {
      about: "A manager is simply another employee.",
      columns: ["Id int pk", "Name string(100)", "Email string(120) unique", "DepartmentId int", "RoleId int", "ManagerId int null"],
    },
    EmployeeProfile: {
      about: "Details kept apart from the main employee record.",
      columns: ["Id int pk", "Phone string(30) null", "Address string(160) null", "EmployeeId int unique"],
    },
  },
  links: [
    { from: "Department", type: "one-to-many", to: "Employee", fk: ["DepartmentId"] },
    { from: "Employee", type: "many-to-one", to: "Role", fk: ["RoleId"] },
    { from: "Employee", type: "one-to-many", to: "Employee", fk: ["ManagerId"], onDelete: "set-null" },
    { from: "Employee", type: "one-to-one", to: "EmployeeProfile", fk: ["EmployeeId"], onDelete: "cascade" },
  ],
}

const BLOG: ExampleSpec = {
  models: {
    User: { columns: ["Id int pk", "Username string(60) unique", "Email string(120) unique"] },
    Post: { columns: ["Id int pk", "Title string(160)", "PublishedAt datetime null", "AuthorId int", "CategoryId int null"] },
    Comment: { about: "A comment may reply to another comment.", columns: ["Id int pk", "Body text", "PostId int", "UserId int", "ParentCommentId int null"] },
    Category: { columns: ["Id int pk", "Name string(80) unique"] },
    Tag: { columns: ["Id int pk", "Name string(40) unique"] },
    PostTag: { about: "Junction table: one row for each tag on a post.", columns: ["PostId int pk", "TagId int pk"] },
  },
  links: [
    { from: "User", type: "one-to-many", to: "Post", fk: ["AuthorId"] },
    { from: "Category", type: "one-to-many", to: "Post", fk: ["CategoryId"], onDelete: "set-null" },
    { from: "Post", type: "one-to-many", to: "Comment", fk: ["PostId"], onDelete: "cascade" },
    { from: "User", type: "one-to-many", to: "Comment", fk: ["UserId"] },
    { from: "Comment", type: "one-to-many", to: "Comment", fk: ["ParentCommentId"], onDelete: "set-null" },
    { from: "Post", type: "one-to-many", to: "PostTag", fk: ["PostId"], onDelete: "cascade" },
    { from: "Tag", type: "one-to-many", to: "PostTag", fk: ["TagId"], onDelete: "cascade" },
  ],
}

const example = (id: string, name: string, description: string, teaches: string[], spec: ExampleSpec): Example => ({
  id,
  name,
  description,
  teaches,
  models: Object.keys(spec.models).length,
  build: () => buildExample(spec),
})

export const EXAMPLES: Example[] = [
  example(
    "school",
    "School Management",
    "Students enrol in courses, and teachers belong to departments.",
    ["Many-to-many", "One-to-many", "Optional links"],
    SCHOOL,
  ),
  example(
    "ecommerce",
    "E-commerce",
    "Customers place orders made of products, and each order has one payment.",
    ["Many-to-one", "One-to-one", "Data on a junction"],
    ECOMMERCE,
  ),
  example(
    "hospital",
    "Hospital Management",
    "Patients book appointments with doctors, which may lead to a prescription.",
    ["Two links between the same tables", "Shared primary key"],
    HOSPITAL,
  ),
  example("company", "Company Management", "Employees have a department, a role, a profile and a manager.", ["Self-reference", "One-to-one"], COMPANY),
  example("blog", "Blog Platform", "Users write posts with tags, and comments can reply to comments.", ["Many-to-many", "Reply threads"], BLOG),
]
