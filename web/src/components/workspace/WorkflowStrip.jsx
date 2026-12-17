import { AlertTriangle, Check, ChevronRight, Loader2, Minus } from 'lucide-react'

const stateText = { running: '进行中', done: '已完成', error: '未完成', skipped: '已停止' }
export default function WorkflowStrip({ workflow }) {
  if (!workflow?.steps?.length) return null
  return (
    <ol aria-label="本次执行步骤" className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-text-subtle">
      {workflow.steps.map(({ key, label, status }, i) => {
        const Icon = status === 'running' ? Loader2 : status === 'error' ? AlertTriangle : status === 'skipped' ? Minus : Check
        return <li key={key} className="inline-flex items-center gap-1.5">
          {i > 0 && <ChevronRight size={12} aria-hidden="true" className="text-muted" />}
          <Icon aria-hidden="true" size={13} className={status === 'running' ? 'text-accent motion-safe:animate-spin' : status === 'error' ? 'text-danger' : 'text-coach'} />
          {label}<span className="sr-only">：{stateText[status]}</span>
        </li>
      })}
    </ol>
  )
}
