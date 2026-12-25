import type { ReactNode } from "react"
import ReactMarkdown from "react-markdown"
import rehypeSanitize from "rehype-sanitize"
import remarkGfm from "remark-gfm"

/** Text written by the model. It is untrusted, so it is sanitised, and its images and links are left out. */
export default function Markdown({ text }: { text: string }) {
  return (
    <div className="space-y-2.5 break-words [&_code]:font-mono [&_code]:text-[0.92em] [&_li]:my-1 [&_ol]:list-decimal [&_ol]:pl-5 [&_pre]:overflow-x-auto [&_pre]:rounded-lg [&_pre]:border [&_pre]:bg-subtle [&_pre]:p-3 [&_strong]:font-semibold [&_table]:block [&_table]:overflow-x-auto [&_td]:border [&_td]:px-2 [&_td]:py-1 [&_th]:border [&_th]:px-2 [&_th]:py-1 [&_ul]:list-disc [&_ul]:pl-5">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeSanitize]}
        components={{ a: ({ children }) => <>{children}</>, img: () => null, h1: H, h2: H, h3: H }}
      >
        {text}
      </ReactMarkdown>
    </div>
  )
}

const H = ({ children }: { children?: ReactNode }) => <p className="font-semibold">{children}</p>
