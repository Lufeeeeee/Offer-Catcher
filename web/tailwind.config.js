/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        paper: '#f5f6f8',
        ink: '#191b20',
        muted: '#676b76',
        line: '#e7e8eb',
        accent: '#5157d9',
        coach: '#287a5b',
        'surface-2': '#fafafb',
        track: '#eceef2',
        'line-2': '#d5d7de',
        'ink-2': '#303239',
        'ink-disabled': '#d9dbe0',
        'text-subtle': '#5f636e',
        'accent-soft': '#f6f6fd',
        'accent-line': '#e2e3f7',
        'coach-soft': '#eef7f0',
        'coach-line': '#dcebe3',
        'coach-ink': '#1d5e47',
        danger: '#a74e4e',
        'danger-strong': '#842f2b',
        'danger-soft': '#f9eeee',
        'danger-line': '#e8cfcf',
        warn: '#72491b',
        'warn-soft': '#fffcf6',
        'warn-line': '#ead8bc',
      },
      fontFamily: {
        sans: ['Inter Variable', 'Noto Sans SC Variable', 'PingFang SC', 'HarmonyOS Sans SC', 'MiSans', 'Segoe UI', 'Microsoft YaHei UI', 'Microsoft YaHei', 'sans-serif'],
        display: ['Space Grotesk Variable', 'Inter Variable', 'Noto Sans SC Variable', 'PingFang SC', 'Microsoft YaHei', 'sans-serif'],
      },
      fontSize: {
        '3xs': ['10px', { lineHeight: '1.4' }],
        '2xs': ['11px', { lineHeight: '1.5' }],
        chat: ['13px', { lineHeight: '1.75' }],
      },
      borderRadius: {
        panel: '24px',
        card: '20px',
        inset: '16px',
        control: '12px',
      },
      maxWidth: {
        app: '1440px',
      },
      boxShadow: {
        card: '0 1px 2px rgba(16, 24, 40, 0.02), 0 12px 40px rgba(16, 24, 40, 0.04)',
        float: '0 20px 60px rgba(25, 27, 32, 0.12)',
        accent: '0 8px 24px rgba(81, 87, 217, 0.22)',
      },
    },
  },
  plugins: [],
}
