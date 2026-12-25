import type { ImportFormat } from "../../engine/import"

/** A small, complete example per format, so nobody has to guess what may be pasted. */
export const IMPORT_SAMPLES: Record<ImportFormat, string> = {
  sql: `CREATE TABLE departments (
  id SERIAL PRIMARY KEY,
  name VARCHAR(80) NOT NULL UNIQUE
);

CREATE TABLE employees (
  id SERIAL PRIMARY KEY,
  full_name VARCHAR(100) NOT NULL,
  hired_on DATE,
  department_id INT NOT NULL REFERENCES departments(id) ON DELETE RESTRICT
);`,
  csharp: `public class Department
{
    public int Id { get; set; }
    public string Name { get; set; } = "";
    public List<Employee> Employees { get; set; } = new();
}

public class Employee
{
    public int Id { get; set; }
    public string FullName { get; set; } = "";
    public int DepartmentId { get; set; }
    public Department Department { get; set; } = null!;
}`,
  typescript: `@Entity()
export class Department {
  @PrimaryGeneratedColumn() id: number;
  @Column() name: string;
  @OneToMany(() => Employee, (e) => e.department) employees: Employee[];
}

@Entity()
export class Employee {
  @PrimaryGeneratedColumn() id: number;
  @Column() fullName: string;
  @Column() departmentId: number;
  @ManyToOne(() => Department, (d) => d.employees) department: Department;
}`,
  json: `{
  "definitions": {
    "Department": {
      "type": "object",
      "required": ["id", "name"],
      "properties": { "id": { "type": "integer" }, "name": { "type": "string" } }
    },
    "Employee": {
      "type": "object",
      "required": ["id", "fullName", "departmentId"],
      "properties": {
        "id": { "type": "integer" },
        "fullName": { "type": "string" },
        "departmentId": { "type": "integer" }
      }
    }
  }
}`,
}
