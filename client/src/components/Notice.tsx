import type { ReactNode } from 'react'

export function Notice(props: { title: string; detail: string; children?: ReactNode }) {
  return (
    <main className="notice">
      <h1>{props.title}</h1>
      <p>{props.detail}</p>
      {props.children}
    </main>
  )
}
