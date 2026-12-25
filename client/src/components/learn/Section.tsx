import type { LessonSection } from "../../content/lessons/types"
import { RichText } from "../shared/RichText"
import { CodeDemo } from "./CodeDemo"
import { DataDemo, DiagramDemo, QueryDemo, StepsDemo } from "./Demos"

export function Section({ section: s }: { section: LessonSection }) {
  if (s.kind === "text" || s.kind === "example")
    return (
      <section className={s.kind === "example" ? "border-l-2 border-key py-0.5 pl-5" : ""}>
        {s.title && <h2 className="mb-2 text-lg font-semibold tracking-tight">{s.title}</h2>}
        <div className="max-w-[68ch] space-y-3 text-[15.5px] leading-relaxed">
          {s.body.map((p) => (
            <p key={p}>
              <RichText text={p} />
            </p>
          ))}
        </div>
      </section>
    )
  return (
    <figure className="space-y-2.5">
      {s.kind === "diagram" && <DiagramDemo model={s.model} {...(s.height ? { height: s.height } : {})} />}
      {s.kind === "data" && <DataDemo model={s.model} />}
      {s.kind === "query" && <QueryDemo model={s.model} />}
      {s.kind === "steps" && <StepsDemo model={s.model} />}
      {s.kind === "code" && <CodeDemo model={s.model} target={s.target} file={s.file} />}
      <figcaption className="text-fg-muted">{s.caption}</figcaption>
    </figure>
  )
}
