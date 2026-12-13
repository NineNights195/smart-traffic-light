import type { ReactNode } from 'react'

interface SectionHeadingProps {
  className: string
  eyebrow: string
  title: string
  titleId?: string
  children: ReactNode
}

export function SectionHeading({ className, eyebrow, title, titleId, children }: SectionHeadingProps) {
  return (
    <div className={className}>
      <div>
        <span className="eyebrow">{eyebrow}</span>
        <h2 id={titleId}>{title}</h2>
      </div>
      {children}
    </div>
  )
}
