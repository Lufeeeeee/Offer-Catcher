// 技能提取（纯函数，可单测）：ASCII 技能用词边界匹配，避免 JavaScript→Java、MongoDB/Django→Go 误识别；中文技能用子串匹配
const TECH_KEYWORDS = [
  'React', 'Vue', 'Angular', 'TypeScript', 'JavaScript', 'Node.js', 'Next.js', 'Webpack', 'Vite',
  'Java', 'Spring', 'SpringBoot', 'MyBatis', 'Python', 'Django', 'Flask', 'Go', 'Golang', 'C++', 'C#', 'Rust',
  'Redis', 'MySQL', 'PostgreSQL', 'MongoDB', 'Kafka', 'RabbitMQ', 'RocketMQ', 'Elasticsearch',
  'Docker', 'Kubernetes', 'K8s', 'Linux', 'Nginx', 'Git', 'CI/CD', 'Jenkins',
  '微服务', '分布式', '高并发', '限流', '缓存', '消息队列', '机器学习', '深度学习', 'PyTorch', 'TensorFlow',
  'HTML', 'CSS', 'Tailwind', '小程序', 'Flutter', 'React Native', 'SQL', 'Lua', 'gRPC', 'Dubbo',
  '办公软件', 'Office', 'Excel', 'Word', 'PowerPoint', 'WPS',
]

export function extractSkills(lines, fullText) {
  const found = new Set()
  for (const keyword of TECH_KEYWORDS) {
    const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const re = /[A-Za-z]/.test(keyword)
      ? new RegExp(`(?<![A-Za-z0-9])${escaped}(?![A-Za-z0-9])`, 'i')
      : new RegExp(escaped, 'i')
    if (re.test(fullText)) found.add(keyword)
  }
  if (lines?.length) {
    for (const line of lines) {
      for (const part of line.split(/[、,，;；/|·\s]+/)) {
        // 剥离「熟练掌握/使用」等前缀、「专业技能/办公技能」等标签前缀、短括号等级标注（如「(中级)」）与「能力/经验」等后缀
        const token = part
          .replace(/[:：。]/g, '')
          .replace(/[（(][^）)]{0,10}[）)]/g, '')
          .replace(/^(熟练|精通|掌握|了解|熟悉|具备|使用|运用|能够|可以|专业技能|办公技能|核心技能|技术技能)+/g, '')
          .replace(/(能力|以上|经验|等)$/g, '')
          .trim()
        if (token && token.length >= 2 && token.length <= 16 && !/^等/.test(token) && !/(熟练|精通|掌握|了解|熟悉|具备|能力|以上|经验)/.test(token)) found.add(token)
      }
    }
  }
  return [...found].slice(0, 12)
}
