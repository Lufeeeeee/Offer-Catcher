import { useState } from 'react'
import { Check, Copy } from 'lucide-react'
import { parseBlocks, parseInline } from '../../lib/markdownLite.js'

function copyText(text) {
  try {
    if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(text)
    const area = document.createElement('textarea')
    area.value = text
    document.body.appendChild(area)
    area.select()
    document.execCommand('copy')
    area.remove()
  } catch { /* ignore */ }
  return Promise.resolve()
}

function Inline({ text }) {
  return parseInline(text).map((token, index) => {
    if (token.type === 'code') return <code key={index} className="md-inline-code">{token.text}</code>
    if (token.type === 'strong') return <strong key={index}><Inline text={token.text} /></strong>
    if (token.type === 'em') return <em key={index}><Inline text={token.text} /></em>
    if (token.type === 'del') return <del key={index}><Inline text={token.text} /></del>
    if (token.type === 'link') return <a key={index} href={token.href} target="_blank" rel="noreferrer noopener">{token.text}</a>
    return <span key={index}>{token.text}</span>
  })
}

function CodeBlock({ lang, text }) {
  const [copied, setCopied] = useState(false)
  return <div className="md-code">
    <div className="md-code-head">
      <span>{lang || 'code'}</span>
      <button type="button" onClick={() => { copyText(text); setCopied(true); setTimeout(() => setCopied(false), 1200) }} aria-label="复制代码">
        {copied ? <Check size={13} /> : <Copy size={13} />}{copied ? '已复制' : '复制'}
      </button>
    </div>
    <pre><code>{text}</code></pre>
  </div>
}

export default function MarkdownLite({ text }) {
  const blocks = parseBlocks(text)
  return <div className="md-body">
    {blocks.map((block, index) => {
      if (block.type === 'code') return <CodeBlock key={index} lang={block.lang} text={block.text} />
      if (block.type === 'heading') {
        const level = Math.min(4, block.level)
        const Tag = `h${level + 2}`
        return <Tag key={index} className={`md-heading md-h${level}`}><Inline text={block.text} /></Tag>
      }
      if (block.type === 'hr') return <hr key={index} className="md-hr" />
      if (block.type === 'quote') return <blockquote key={index} className="md-quote"><Inline text={block.text} /></blockquote>
      if (block.type === 'list') {
        const Tag = block.ordered ? 'ol' : 'ul'
        return <Tag key={index} className={`md-list ${block.ordered ? 'md-ol' : 'md-ul'}`}>
          {block.items.map((item, i) => <li key={i}><Inline text={item} /></li>)}
        </Tag>
      }
      if (block.type === 'table') return <div key={index} className="md-table-wrap">
        <table className="md-table">
          <thead><tr>{block.headers.map((cell, i) => <th key={i} style={{ textAlign: block.align[i] || 'left' }}><Inline text={cell} /></th>)}</tr></thead>
          <tbody>{block.rows.map((row, r) => <tr key={r}>{row.map((cell, i) => <td key={i} style={{ textAlign: block.align[i] || 'left' }}><Inline text={cell} /></td>)}</tr>)}</tbody>
        </table>
      </div>
      return <p key={index} className="md-paragraph"><Inline text={block.text} /></p>
    })}
  </div>
}
