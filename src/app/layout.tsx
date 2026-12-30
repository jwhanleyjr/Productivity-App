import "./globals.css";

export const metadata = {
  title: "Daybook",
  description: "Your daily timeline, open tasks and suggested replies.",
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
