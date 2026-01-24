import type { ReactNode } from "react";

export const metadata = {
  title: "Productivity App",
  description: "Google Calendar and Tasks integration",
};

type RootLayoutProps = {
  children: ReactNode;
};

export default function RootLayout({ children }: RootLayoutProps) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
