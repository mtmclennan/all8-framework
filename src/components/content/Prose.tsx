import Link from "next/link";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

/**
 * Markdown from validated content. Raw HTML is not rendered (react-markdown
 * drops it by default), so content cannot inject markup or scripts.
 */
export function Prose({ markdown, className = "" }: { markdown: string; className?: string }) {
  return (
    <div className={`prose prose-neutral max-w-none prose-headings:font-[family-name:var(--font-heading)] prose-a:text-[var(--color-brand-strong)] ${className}`}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          a: ({ href = "", children }) =>
            href.startsWith("/") ? <Link href={href}>{children}</Link> : <a href={href} rel="noopener">{children}</a>,
          table: ({ children }) => (
            <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Table">
              <table>{children}</table>
            </div>
          ),
        }}
      >
        {markdown}
      </ReactMarkdown>
    </div>
  );
}
