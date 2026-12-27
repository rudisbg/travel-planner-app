import type { ReactNode } from 'react'

/** A title on the page itself, above one or more boxes. */
export const Heading = ({ children }: { children: ReactNode }) => <h2 className="heading">{children}</h2>
