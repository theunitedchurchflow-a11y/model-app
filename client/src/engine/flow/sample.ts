import type { CodeFile } from "./csharp"

/** A small project to look at without having one. Some of it is slow on purpose. */
export const SAMPLE: CodeFile[] = [
  {
    path: "Example/Domain/Department.cs",
    text: `public class Department
{
    public Guid Id { get; set; }
    public string Name { get; set; } = default!;
    public ICollection<Employee> Employees { get; set; } = [];
    public ICollection<Meeting> Meetings { get; set; } = [];
}`,
  },
  {
    path: "Example/Domain/Employee.cs",
    text: `public class Employee
{
    public Guid Id { get; set; }
    public string Name { get; set; } = default!;
    public string Email { get; set; } = default!;
    public Guid DepartmentId { get; set; }
    public Department? Department { get; set; }
}

public class Meeting
{
    public Guid Id { get; set; }
    public string Title { get; set; } = default!;
    public Guid DepartmentId { get; set; }
    public Department? Department { get; set; }
}`,
  },
  {
    path: "Example/Persistence/AppDbContext.cs",
    text: `public class AppDbContext : DbContext
{
    public DbSet<Employee> Employees { get; set; }
    public DbSet<Department> Departments { get; set; }
    public DbSet<Meeting> Meetings { get; set; }
}`,
  },
  {
    path: "Example/Persistence/Repositories.cs",
    text: `public class Repository<TEntity>(AppDbContext context) : IRepository<TEntity> where TEntity : class
{
    protected readonly AppDbContext _context = context;

    public async Task<bool> AnyAsync(Expression<Func<TEntity, bool>> predicate, CancellationToken cancellationToken = default)
    {
        return await _context.Set<TEntity>().AnyAsync(predicate, cancellationToken);
    }

    public async Task<TEntity?> GetByIdAsync(Guid id)
    {
        return await _context.Set<TEntity>().FindAsync(id);
    }

    public async Task AddAsync(TEntity entity, CancellationToken cancellationToken = default)
    {
        await _context.Set<TEntity>().AddAsync(entity, cancellationToken);
    }
}

public class EmployeeRepository(AppDbContext context) : Repository<Employee>(context), IEmployeeRepository
{
    public async Task<List<Employee>> GetByDepartmentAsync(Guid departmentId)
    {
        return await _context.Employees
            .Where(e => e.DepartmentId == departmentId)
            .Include(e => e.Department)
            .ToListAsync();
    }
}

public class DepartmentRepository(AppDbContext context) : Repository<Department>(context), IDepartmentRepository
{
    public async Task<List<Department>> GetWithEverythingAsync()
    {
        return await _context.Departments
            .Include(d => d.Employees)
            .Include(d => d.Meetings)
            .ToListAsync();
    }
}

public class UnitOfWork(AppDbContext context) : IUnitOfWork
{
    public IEmployeeRepository EmployeeRepository => new EmployeeRepository(context);
    public IDepartmentRepository DepartmentRepository => new DepartmentRepository(context);

    public async Task SaveChangesAsync(CancellationToken cancellationToken = default)
    {
        await context.SaveChangesAsync(cancellationToken);
    }
}`,
  },
  {
    path: "Example/Api/EmployeeController.cs",
    text: `[Route("api/employees")]
public class EmployeeController(IMediator mediator) : ControllerBase
{
    [HttpPost]
    public async Task<IActionResult> CreateEmployee(CreateEmployeeCommand command)
    {
        var response = await mediator.Send(command);
        return Ok(response);
    }

    [HttpGet]
    public async Task<IActionResult> FetchEmployees([FromQuery] FetchEmployeesQuery query)
    {
        var response = await mediator.Send(query);
        return Ok(response);
    }

    [HttpPost("move")]
    public async Task<IActionResult> MoveEmployees(MoveEmployeesCommand command)
    {
        var response = await mediator.Send(command);
        return Ok(response);
    }
}`,
  },
  {
    path: "Example/Application/Features/Employees/Commands/CreateEmployee.cs",
    text: `public class CreateEmployeeCommand : IRequest<OperationResponse<Guid>>
{
    public string Name { get; set; } = default!;
    public string Email { get; set; } = default!;
    public Guid DepartmentId { get; set; }
}

public class CreateEmployeeCommandValidator : AbstractValidator<CreateEmployeeCommand>
{
    public CreateEmployeeCommandValidator()
    {
        RuleFor(x => x.Name).NotEmpty().MaximumLength(100);
        RuleFor(x => x.Email).NotEmpty();
        RuleFor(x => x.DepartmentId).NotEmpty();
    }
}

public class CreateEmployeeCommandHandler(IUnitOfWork unitOfWork, IValidator<CreateEmployeeCommand> validator)
    : IRequestHandler<CreateEmployeeCommand, OperationResponse<Guid>>
{
    public async Task<OperationResponse<Guid>> Handle(CreateEmployeeCommand request, CancellationToken cancellationToken)
    {
        var validationResult = validator.Validate(request);
        if (!validationResult.IsValid)
            return OperationResponse<Guid>.FailedResponse(StatusCode.BadRequest);

        var departmentExists = await unitOfWork.DepartmentRepository.AnyAsync(d => d.Id == request.DepartmentId, cancellationToken);
        if (!departmentExists)
            return OperationResponse<Guid>.FailedResponse(StatusCode.NotFound);

        var employeeExists = await unitOfWork.EmployeeRepository.AnyAsync(e => e.Email.ToLower() == request.Email.ToLower(), cancellationToken);
        if (employeeExists)
            return OperationResponse<Guid>.FailedResponse(StatusCode.Conflict);

        var employee = new Employee
        {
            Name = request.Name,
            Email = request.Email,
            DepartmentId = request.DepartmentId
        };
        await unitOfWork.EmployeeRepository.AddAsync(employee, cancellationToken);
        await unitOfWork.SaveChangesAsync(cancellationToken);
        return OperationResponse<Guid>.SuccessfulResponse(employee.Id);
    }
}`,
  },
  {
    path: "Example/Application/Features/Employees/Commands/MoveEmployees.cs",
    text: `public class MoveEmployeesCommand : IRequest<OperationResponse>
{
    public List<Guid> EmployeeIds { get; set; } = [];
    public Guid DepartmentId { get; set; }
}

public class MoveEmployeesCommandHandler(IUnitOfWork unitOfWork) : IRequestHandler<MoveEmployeesCommand, OperationResponse>
{
    public async Task<OperationResponse> Handle(MoveEmployeesCommand request, CancellationToken cancellationToken)
    {
        foreach (var id in request.EmployeeIds)
        {
            var employee = await unitOfWork.EmployeeRepository.GetByIdAsync(id);
            if (employee is null)
                return OperationResponse.FailedResponse(StatusCode.NotFound);
            employee.DepartmentId = request.DepartmentId;
            await unitOfWork.SaveChangesAsync(cancellationToken);
        }
        return OperationResponse.SuccessfulResponse();
    }
}`,
  },
  {
    path: "Example/Application/Features/Employees/Queries/FetchEmployees.cs",
    text: `public class FetchEmployeesQuery : IRequest<OperationResponse<List<EmployeeDto>>>
{
    public Guid DepartmentId { get; set; }
}

public class FetchEmployeesQueryHandler(IUnitOfWork unitOfWork) : IRequestHandler<FetchEmployeesQuery, OperationResponse<List<EmployeeDto>>>
{
    public async Task<OperationResponse<List<EmployeeDto>>> Handle(FetchEmployeesQuery request, CancellationToken cancellationToken)
    {
        var employees = await unitOfWork.EmployeeRepository.GetByDepartmentAsync(request.DepartmentId);
        var result = employees.Select(e => new EmployeeDto { Id = e.Id, Name = e.Name, DepartmentName = e.Department!.Name }).ToList();
        return OperationResponse<List<EmployeeDto>>.SuccessfulResponse(result);
    }
}`,
  },
]
