import { type Editor, useEditorState } from '@tiptap/react'
import {
  Bold,
  Italic,
  List,
  ListOrdered,
  type LucideIcon,
  Redo2,
  Strikethrough,
  TextQuote,
  Underline,
  Undo2,
} from 'lucide-react'

type HeadingLevel = 1 | 2 | 3

export function Toolbar({ editor }: { editor: Editor }) {
  const state = useEditorState({
    editor,
    selector: ({ editor }) => ({
      level: ([1, 2, 3] as const).find((level) => editor.isActive('heading', { level })) ?? 0,
      bold: editor.isActive('bold'),
      italic: editor.isActive('italic'),
      underline: editor.isActive('underline'),
      strike: editor.isActive('strike'),
      bulletList: editor.isActive('bulletList'),
      orderedList: editor.isActive('orderedList'),
      blockquote: editor.isActive('blockquote'),
      canUndo: editor.can().undo(),
      canRedo: editor.can().redo(),
    }),
  })
  const run = () => editor.chain().focus()

  return (
    <div className="toolbar" role="toolbar" aria-label="Formatting">
      <ToolButton label="Undo" icon={Undo2} disabled={!state.canUndo} onClick={() => run().undo().run()} />
      <ToolButton label="Redo" icon={Redo2} disabled={!state.canRedo} onClick={() => run().redo().run()} />
      <hr />
      <select
        aria-label="Text style"
        value={state.level}
        onChange={(event) => {
          const level = Number(event.target.value)
          if (level) run().setHeading({ level: level as HeadingLevel }).run()
          else run().setParagraph().run()
        }}
      >
        <option value={0}>Normal text</option>
        <option value={1}>Heading 1</option>
        <option value={2}>Heading 2</option>
        <option value={3}>Heading 3</option>
      </select>
      <hr />
      <ToolButton label="Bold" icon={Bold} active={state.bold} onClick={() => run().toggleBold().run()} />
      <ToolButton label="Italic" icon={Italic} active={state.italic} onClick={() => run().toggleItalic().run()} />
      <ToolButton label="Underline" icon={Underline} active={state.underline} onClick={() => run().toggleUnderline().run()} />
      <ToolButton label="Strikethrough" icon={Strikethrough} active={state.strike} onClick={() => run().toggleStrike().run()} />
      <hr />
      <ToolButton label="Bulleted list" icon={List} active={state.bulletList} onClick={() => run().toggleBulletList().run()} />
      <ToolButton label="Numbered list" icon={ListOrdered} active={state.orderedList} onClick={() => run().toggleOrderedList().run()} />
      <ToolButton label="Quote" icon={TextQuote} active={state.blockquote} onClick={() => run().toggleBlockquote().run()} />
    </div>
  )
}

function ToolButton(props: {
  label: string
  icon: LucideIcon
  active?: boolean
  disabled?: boolean
  onClick: () => void
}) {
  const Icon = props.icon
  return (
    <button
      type="button"
      className="icon-button"
      aria-label={props.label}
      aria-pressed={props.active}
      title={props.label}
      disabled={props.disabled}
      // Keeps the text selection while the button is clicked.
      onMouseDown={(event) => event.preventDefault()}
      onClick={props.onClick}
    >
      <Icon size={18} aria-hidden="true" />
    </button>
  )
}
