/** Words a beginner may not know. In explanations they are written `[[key]]` or `[[key|shown text]]`. */
export const GLOSSARY = {
  database: { term: "Database", meaning: "An organised store of information that programs can search and change safely." },
  table: { term: "Table", meaning: "One list in a database, like a sheet in a spreadsheet. Each table holds one kind of thing." },
  row: { term: "Row (record)", meaning: "One item in a table, such as one employee." },
  column: { term: "Column", meaning: "One fact that is stored about every row, such as a name or a price." },
  model: { term: "Model (entity)", meaning: "A class in code that describes one table. Each object of the class is one row." },
  "primary-key": { term: "Primary key (PK)", meaning: "The column that identifies a row. It is never empty and never repeated." },
  "foreign-key": { term: "Foreign key (FK)", meaning: "A column that stores the key of a row in another table. This is how rows are connected." },
  "composite-key": { term: "Composite key", meaning: "A key made of two or more columns. Only the combination has to be unique." },
  junction: { term: "Junction table", meaning: "A table between two others. Each of its rows links one record from each side." },
  null: { term: "NULL", meaning: "No value at all. It is different from zero and from empty text." },
  unique: { term: "Unique", meaning: "A rule that no two rows may hold the same value in this column." },
  parent: { term: "Parent (principal)", meaning: "The table that is pointed to. It can exist without the other." },
  child: { term: "Child (dependent)", meaning: "The table that holds the foreign key. It points to the parent." },
  navigation: { term: "Navigation property", meaning: "A property in code that takes you from one object to a related one. It is not a column." },
  orm: { term: "ORM", meaning: "A library that turns table rows into objects and back, such as EF Core, TypeORM or Prisma." },
  join: { term: "JOIN", meaning: "A query that puts rows of two tables side by side where their columns match." },
  eager: { term: "Eager loading", meaning: "Fetching related records at the same time as the main ones." },
  lazy: { term: "Lazy loading", meaning: "Fetching related records only at the moment the code first uses them." },
  cascade: { term: "Cascade", meaning: "Deleting a parent also deletes its children." },
  restrict: { term: "Restrict", meaning: "A parent cannot be deleted while children still point to it." },
  "set-null": { term: "Set null", meaning: "Deleting a parent empties the foreign key of its children, which stay." },
  integrity: { term: "Referential integrity", meaning: "The promise that every foreign key points to a row that really exists." },
  index: { term: "Index", meaning: "A sorted lookup, like the index of a book, that lets the database find rows quickly." },
  migration: { term: "Migration", meaning: "A script that changes the structure of a database from one version to the next." },
  normalization: { term: "Normalization", meaning: "Arranging tables so that every fact is stored in one place only." },
  cardinality: { term: "Cardinality", meaning: "How many rows on one side can be linked to a row on the other: one or many." },
} as const

export type GlossaryKey = keyof typeof GLOSSARY
export const isGlossaryKey = (key: string): key is GlossaryKey => Object.hasOwn(GLOSSARY, key)
