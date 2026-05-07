import type { Metadata } from 'next';
import { Inspector } from 'react-dev-inspector';
import './globals.css';

export const metadata: Metadata = {
  title: 'TRPG 跑团桌面',
  description: '导入地图、创建角色、在网格上移动棋子，开始你的桌面跑团冒险',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const isDev = process.env.COZE_PROJECT_ENV === 'DEV';

  return (
    <html lang="zh-CN" className="dark">
      <body className={`antialiased bg-slate-950`}>
        {isDev && <Inspector />}
        {children}
      </body>
    </html>
  );
}
