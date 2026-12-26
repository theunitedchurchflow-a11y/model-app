import { blank, closing, readLambda } from "./csharp"
import { filterWords, spoken, split, testWords, valueWords } from "./words"

/** Cuts a piece of C# into parts, and says what each one means to someone who has not seen it before. */

export interface Part {
  text: string
  /** Nothing for brackets and spaces between the parts. */
  say?: string
  /** The name of this bit of the language, to look up. */
  term?: string
}

interface Rule {
  at: RegExp
  term: string
  say: string | ((m: RegExpExecArray, all: string) => string)
}

/** What the methods do that handlers call most, whatever they are called on. */
const METHODS: Record<string, string> = {
  AnyAsync: "Asks: is there at least one? The answer is true or false. The database stops at the first match, so this is a cheap question.",
  Any: "Is there at least one in this list? The answer is true or false.",
  All: "Do all of them pass this test? The answer is true or false.",
  GetByIdAsync: "Looks up one row by its key. This is the fastest question there is. When there is no such row you get null.",
  FindAsync: "Looks up one row by its key. If it was loaded earlier in this request, the database is not even asked.",
  FirstOrDefaultAsync: "Gives the first row that matches, or null when there is none.",
  FirstOrDefault: "Gives the first one that matches, or null when there is none.",
  SingleOrDefaultAsync: "Gives the one row that matches, or null. It throws an error when there are two or more.",
  ToListAsync: "Now the question really goes to the database, and the rows come back as a list. Everything before it only prepared the question.",
  ToList: "Makes a list out of it, now.",
  ToArray: "Makes a fixed list out of it, now.",
  ToHashSet: "Makes a set: every value once, and looking one up is instant.",
  ToDictionary: "Makes a lookup table, like a phone book: give it a key and it hands you the value at once.",
  CountAsync: "Asks how many rows there are. Only the number comes back.",
  AddAsync: "Notes that this is a new row. It is not saved until SaveChangesAsync.",
  AddRangeAsync: "Notes that these are new rows. They are not saved until SaveChangesAsync.",
  UpdateAsync: "Notes that this row changed. It is not saved until SaveChangesAsync.",
  UpdateRangeAsync: "Notes that these rows changed. They are not saved until SaveChangesAsync.",
  DeleteAsync: "Notes that this row must go. It is not deleted until SaveChangesAsync.",
  DeleteRangeAsync: "Notes that these rows must go. They are not deleted until SaveChangesAsync.",
  SaveChangesAsync: "Sends everything that was noted to the database, all at once. If one change fails, none of them happens.",
  GetAllAsync: "Asks for the rows of this table.",
  GetAllByPredicate: "Asks for every row that passes the test between the brackets. “Predicate” is another word for such a test.",
  Select: "Turns each item into something else, one by one. For example each user into only their name.",
  SelectMany: "Each item holds a list. This puts all those lists together into one.",
  Where: "Keeps only the items that pass the test.",
  Except: "Leaves out everything that is also in the other list. What stays is what is missing.",
  Distinct: "Leaves out repeated values.",
  Concat: "Puts another list behind this one.",
  Contains: "Is this value in the list? The answer is true or false.",
  GroupBy: "Puts items with the same value together in groups.",
  OrderBy: "Sorts from small to large.",
  OrderByDescending: "Sorts from large to small.",
  Include: "Also brings the related rows, such as the department of each employee.",
  ThenInclude: "Goes one level deeper than the Include before it.",
  AsNoTracking: "Says: I only look at these rows, I will not change them. That is quicker.",
  Validate: "Runs all rules for this request, and gives back a list of what is wrong.",
  ValidateAsync: "Runs all rules for this request, and gives back a list of what is wrong.",
  FailedResponse: "Makes an answer that says it did not work. Between the brackets is the kind of error.",
  SuccessfulResponse: "Makes an answer that says it worked.",
  AddError: "Puts a message in the answer, so that the person knows what is wrong.",
  AddErrors: "Puts these messages in the answer, so that the person knows what is wrong.",
  Record: "Writes down who changed what, for the history.",
  GetValueOrDefault: "Gives the value, or an empty one when nothing was filled in.",
  ToLower: "Makes all letters small, so that “Lagos” and “lagos” count as the same.",
  Trim: "Takes away spaces at the start and the end.",
  Send: "Hands the request to MediatR, which finds the class that handles it.",
  TryGetValue: "Looks something up. It says whether it was there, and puts it in the variable after “out”.",
  WhenAll: "Waits until all of these are ready. They run at the same time.",
  Clone: "Makes a copy, so that the old values can still be compared after the change.",
  Join: "Puts all texts behind each other, with this mark in between.",
  Add: "Puts one more in the list.",
  Remove: "Takes this one out of the list.",
  RuleFor: "Starts a rule for one field of the request.",
  NotEmpty: "The field must be filled in.",
  NotNull: "The field must be there.",
  MaximumLength: "The text may not be longer than this.",
  WithMessage: "What the person sees when the rule is broken.",
  Must: "The value must pass this test of your own.",
}

const wholeType = String.raw`(?:<(?:[\w\s,.?[\]()]|<[^<>]*>)*>)?`

const RULES: Rule[] = [
  { at: /\/\/[^\n]*/y, term: "Comment", say: "A note for people. The computer skips it." },
  {
    at: /\bif\s*\((?=\s*[\s\S])/y,
    term: "if",
    say: (_, all) => {
      const open = all.indexOf("(")
      const test = all.slice(open + 1, closing(blank(all), open))
      return `Only does what comes next when ${testWords(test)}.`
    },
  },
  { at: /\belse\b/y, term: "else", say: "Otherwise: when the test above was not true." },
  {
    at: /\bforeach\s*\(\s*(?:var|[\w<>?,\s]+?)\s+(\w+)\s+in\b/y,
    term: "foreach",
    say: (m) => `Takes the items one by one. Each time, the current one is called “${m[1]}”.`,
  },
  { at: /\bnew\s*\(\s*\)/y, term: "new()", say: "Makes an empty one of the type that is expected here." },
  { at: new RegExp(`\\bnew\\s+(\\w+)${wholeType}`, "y"), term: "new", say: (m) => `Makes a new ${m[1]}. Between the brackets are its values.` },
  { at: /\bnew\b(?=\s*[({[])/y, term: "new", say: "Makes a new thing. The type is not repeated, because it is clear from where it is used." },
  {
    at: /\bnameof\((?:\w+\.)*(\w+)\)/y,
    term: "nameof",
    say: (m) => `Just the word “${m[1]}”. Written like this, it changes along when someone renames the field.`,
  },
  { at: /\bawait\b/y, term: "await", say: "Waits for the answer. Meanwhile the server can help someone else, so nobody stands still." },
  { at: /\basync\b/y, term: "async", say: "This method has places where it waits for something, such as the database." },
  { at: /\bvar\s+(\w+)\s*(?==[^=>])/y, term: "var", say: (m) => `Keeps the result under the name “${m[1]}”. “var” means: work out the type yourself.` },
  {
    at: new RegExp(
      String.raw`\b(?!return\b|throw\b|await\b|new\b|else\b|in\b|is\b|out\b|public\b|private\b|protected\b|static\b|case\b)([A-Za-z_]\w*${wholeType}\??)\s+(\w+)\s*(?==[^=>])`,
      "y",
    ),
    term: "variable",
    say: (m) => `Keeps the result under the name “${m[2]}”. ${m[1]} is the kind of value it holds.`,
  },
  { at: /\breturn\b/y, term: "return", say: "Stops this method here, and gives back what follows." },
  { at: /\bthrow\b/y, term: "throw", say: "Stops with an error. Whoever called this has to deal with it." },
  { at: /\bis\s+not\s+null\b|!=\s*null\b/y, term: "is not null", say: "Is there something? “null” means nothing at all." },
  { at: /\bis\s+null\b|==\s*null\b/y, term: "is null", say: "Is there nothing? “null” means nothing at all: the row was not found, or the field is empty." },
  { at: /\bout\s+var\s+(\w+)/y, term: "out var", say: (m) => `A second result comes back here, under the name “${m[1]}”.` },
  {
    at: /\bcancellationToken\b/iy,
    term: "cancellation token",
    say: "A stop signal. When someone closes the page, it tells the database that the answer is not needed any more.",
  },
  {
    at: /(?<![\w.])_?(?:unitOfWork|uow)\b/iy,
    term: "unit of work",
    say: "The one door to all tables. Everything you ask through it shares one connection, and is saved together at the end.",
  },
  {
    at: /\.(\w+)Repository\b/y,
    term: "repository",
    say: (m) => `The part that knows how to find and keep ${split(m[1]).toLowerCase()} rows. The handler does not have to know any SQL.`,
  },
  { at: /(?<![\w.])_?\w*context\b/iy, term: "database context", say: "Entity Framework’s way into the database. Each table is a property on it." },
  { at: /(?<![\w.])_?validator\b/iy, term: "validator", say: "The class with the rules for this request. It is handed to the handler from outside." },
  { at: /(?<![\w.])_?mediator\b/iy, term: "MediatR", say: "The messenger: give it a request, and it finds the handler." },
  {
    at: /(?<![\w.])(?:request|command|query)\??\.((?:\w+\??\.)*\w+)(?![\w(])/y,
    term: "the request",
    say: (m) => `${valueWords(`request.${m[1]}`)[0].toUpperCase()}${valueWords(`request.${m[1]}`).slice(1)}, from the app.`,
  },
  { at: /(?<![\w.])(?:request|command|query)\b(?!\s*[.(])/y, term: "the request", say: "Everything that the app sent along." },
  { at: /\b(?:StatusCodes?|HttpStatusCode)\.(\w+)/y, term: "status code", say: (m) => `The number that tells the app how it went. ${split(m[1])}.` },
  {
    at: new RegExp(String.raw`\bErrors\.(\w+)${wholeType}`, "y"),
    term: "error text",
    say: (m) => `Writes the message for you: ${spoken(m[1].replace(/^Return/, ""))}.`,
  },
  {
    at: /\bOperationResponse(?:<[^<>]*(?:<[^<>]*>)?[^<>]*>)?/y,
    term: "the answer",
    say: "The envelope that every answer comes in: did it work, what is the result, and what went wrong.",
  },
  {
    at: new RegExp(String.raw`\bIRequestHandler<([\w.]+)[^{]*`, "y"),
    term: "IRequestHandler",
    say: (m) =>
      `A promise to MediatR: “I am the one who handles ${m[1]}”. This is how the right class is found. What comes after the comma is the kind of answer.`,
  },
  {
    at: new RegExp(String.raw`\bI[A-Z]\w+${wholeType}\s+\w+(?=\s*[,)])`, "y"),
    term: "dependency injection",
    say: (m) =>
      `Asks for a helper: ${spoken(m[0].replace(/^I/, "").replace(/[<\s][\s\S]*$/, ""))}. ASP.NET hands it over when the class is made, so the class never has to build it.`,
  },
  {
    at: /\bpublic\s+(?:sealed\s+)?(?:class|record)\s+(\w+)/y,
    term: "class",
    say: (m) => `The name of this class is ${m[1]}. “public” means that the rest of the project may use it.`,
  },
  {
    at: /\[Http(Get|Post|Put|Patch|Delete)[^\]]*\]/y,
    term: "route",
    say: (m) =>
      `This method answers ${m[1].toUpperCase()} requests. ${{ Get: "GET only asks for something.", Post: "POST makes something new.", Put: "PUT changes something.", Patch: "PATCH changes a part of something.", Delete: "DELETE removes something." }[m[1]]}`,
  },
  { at: /\[Authorize[^\]]*\]/y, term: "Authorize", say: "Only people who are signed in, and have the role that is named here, get past this line." },
  { at: /\[ProducesResponseType[^\n]*\]/y, term: "documentation", say: "Only for the documentation (Swagger): which answers can come back." },
  {
    at: /\[From(Query|Body|Route)\]/y,
    term: "where it comes from",
    say: (m) => `The values come from the ${{ Query: "address, after the question mark", Body: "body of the request", Route: "path of the address" }[m[1]]}.`,
  },
  { at: /\{\s*get;\s*(?:set|init);\s*\}/y, term: "get; set;", say: "The value can be read and filled in." },
  { at: /\bTask(?:<(?:[^<>]|<[^<>]*(?:<[^<>]*>)?[^<>]*>)*>)?/y, term: "Task", say: "A promise: the result comes later. Use await to get it." },
  { at: /\?\?=/y, term: "??=", say: "Only fills it in when it is still empty." },
  { at: /\?\?/y, term: "??", say: "If the left side is null, takes the right side instead." },
  { at: /\?\.(?=\w)/y, term: "?.", say: "Only goes on when there is something. Otherwise the result is null, without an error." },
  {
    at: /\s\?\s/y,
    term: "? :",
    say: "A short if: when the test before the question mark is true, takes what comes first, otherwise what comes after the colon.",
  },
  { at: /&&/y, term: "&&", say: "And: both sides must be true. When the left one is not, the right one is not even looked at." },
  { at: /\|\|/y, term: "||", say: "Or: one true side is enough. When the left one is true, the right one is not even looked at." },
  { at: /\[\s*\.\./y, term: "[.. ]", say: "Makes a new list with all items of the one that follows." },
  { at: /=\s*\[\s*\]/y, term: "[ ]", say: "Starts with an empty list." },
  { at: /\$"(?:\\.|[^"\\])*"/y, term: "$ text", say: "Text with values in it. What is between { } is filled in." },
  { at: /!(?=\.|,|\)|;|$)/y, term: "!", say: "Tells the compiler: I am sure this is not null. It changes nothing when the program runs." },
  { at: /!(?=[\w(])/y, term: "!", say: "Not: turns true into false, and false into true." },
]

const LAMBDA = /(?<![\w.])(?:\(\s*\w+\s*\)|\w+)\s*=>\s*/y

/** The text of a lambda from `at` up to the comma or bracket that ends it. */
function lambdaEnd(masked: string, at: number): number {
  for (let i = at; i < masked.length; i++) {
    if ("([{".includes(masked[i])) i = closing(masked, i)
    else if (/[,)\]};]/.test(masked[i])) return i
  }
  return masked.length
}

export function explain(code: string): Part[] {
  const masked = blank(code)
  const parts: Part[] = []
  let rest = ""
  const flush = () => {
    if (rest) parts.push({ text: rest })
    rest = ""
  }
  for (let i = 0; i < code.length;) {
    // Inside a word, nothing starts.
    const isInside = /\w/.test(code[i]) && i > 0 && /\w/.test(code[i - 1])
    if (!isInside) {
      LAMBDA.lastIndex = i
      const lambda = LAMBDA.exec(masked)
      if (lambda) {
        const end = lambdaEnd(masked, i + lambda[0].length)
        const text = code.slice(i, end).trimEnd()
        const { param = "x", body = "" } = readLambda(text) ?? {}
        const isTest = /[=!<>]=|&&|\|\||\.(?:Contains|StartsWith|Equals)\(|\s[<>]\s/.test(body) && !/^(?:new\b|\{)/.test(body) && body.length < 400
        flush()
        if (isTest) {
          parts.push({
            text,
            term: "lambda",
            say: `A small test that is done for each row. The row is called “${param}”, and => reads as “such that”. Here: ${filterWords(text)}.`,
          })
          i += text.length
        } else if (/^\w+!?(?:\.\w+!?)+$/.test(body)) {
          parts.push({
            text,
            term: "lambda",
            say: `For each one, called “${param}”: take its ${body.replace(/!/g, "").split(".").slice(1).join(" ")}. Read => as “gives”.`,
          })
          i += text.length
        } else {
          parts.push({ text: code.slice(i, i + lambda[0].length), term: "lambda", say: `For each one, called “${param}”, does what comes after the arrow.` })
          i += lambda[0].length
        }
        continue
      }
      const call = /\.(\w+)(?=\s*(?:<[^()]*?>)?\s*\()/y
      call.lastIndex = i
      const method = call.exec(code)
      const known = method && !method[1].endsWith("Repository") ? (METHODS[method[1]] ?? METHODS[method[1].replace(/Async$/, "")]) : undefined
      if (method && known) {
        flush()
        parts.push({ text: method[0], term: method[1], say: known })
        i += method[0].length
        continue
      }
      if (method && !method[1].endsWith("Repository")) {
        flush()
        const name = spoken(method[1].replace(/Async$/, ""))
        parts.push({
          text: method[0],
          term: "method",
          say: `Runs a method of your own project: “${name}”.${method[1].endsWith("Async") ? " “Async” in the name means that you wait for it with await." : ""}`,
        })
        i += method[0].length
        continue
      }
      const found = RULES.map((r) => {
        r.at.lastIndex = i
        return { rule: r, m: r.at.exec(code) }
      }).find((f) => f.m)
      if (found?.m) {
        const { rule, m } = found
        flush()
        parts.push({ text: m[0], term: rule.term, say: typeof rule.say === "string" ? rule.say : rule.say(m, code.slice(i)) })
        i += m[0].length
        continue
      }
      if (code[i] === '"') {
        const end = masked.indexOf('"', i + 1) + 1 || code.length
        rest += code.slice(i, end)
        i = end
        continue
      }
    }
    rest += code[i++]
  }
  flush()
  return parts
}
