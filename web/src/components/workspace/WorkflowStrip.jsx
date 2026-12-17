import { AlertTriangle, Check, ChevronRight, Loader2, Minus } from 'lucide-react'

const stateText = { running: '进行中', done: '已完成', error: '未完成', skipped: '已停止' }
export default function WorkflowStrip({ workflow }) {
  if (!workflow?.steps?.length) return null
  return <ol aria-label="本次执行步骤" className="desk-workflow">
    {workflow.steps.map(({ key, label, status, detail }, i) => {
      const Icon = status === 'running' ? Loader2 : status === 'error' ? AlertTriangle : status === 'skipped' ? Minus : Check
      return <li key={key} className={`desk-workflow-step is-${status}`}>
        {i > 0 && <ChevronRight size={12} aria-hidden="true" className="desk-workflow-sep" />}
        <Icon aria-hidden="true" size={13} className={status === 'running' ? 'desk-spin' : undefined} />
        <span className="desk-workflow-label">{label}</span>
        {detail && <span className="desk-workflow-detail" title={detail}>{detail}</span>}
        <span className="sr-only">：{stateText[status]}</span>
      </li>
    })}
  </ol>
}
