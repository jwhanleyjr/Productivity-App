import "./globals.css";

export const metadata = {
  title: "Productivity Prototype",
  description: "Prototype UI with Google OAuth scaffolding.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
