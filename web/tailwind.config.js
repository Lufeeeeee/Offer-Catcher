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
      },
      fontFamily: {
        sans: ['Inter Variable', 'Noto Sans SC Variable', 'PingFang SC', 'HarmonyOS Sans SC', 'MiSans', 'Segoe UI', 'Microsoft YaHei UI', 'Microsoft YaHei', 'sans-serif'],
        display: ['Space Grotesk Variable', 'Inter Variable', 'Noto Sans SC Variable', 'PingFang SC', 'Microsoft YaHei', 'sans-serif'],
      },
      boxShadow: {
        card: '0 1px 2px rgba(16, 24, 40, 0.02), 0 12px 40px rgba(16, 24, 40, 0.04)',
        float: '0 20px 60px rgba(25, 27, 32, 0.12)',
      },
    },
  },
  plugins: [],
}
